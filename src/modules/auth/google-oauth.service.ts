import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createPublicKey, JsonWebKey, verify as verifySignature } from 'crypto';

export interface GoogleClientConfig {
  enabled: boolean;
  clientId: string | null;
}

export interface VerifiedGoogleUser {
  providerId: string;
  email: string;
  fullName: string;
  avatarUrl?: string;
}

interface GoogleJwk extends JsonWebKey {
  kid?: string;
  alg?: string;
  use?: string;
  kty: string;
}

interface GoogleCertsResponse {
  keys?: GoogleJwk[];
}

interface GoogleJwtHeader {
  alg?: string;
  kid?: string;
}

interface GoogleIdTokenPayload {
  iss?: string;
  aud?: string | string[];
  azp?: string;
  sub?: string;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
  picture?: string;
  exp?: number;
}

interface GoogleTokenInfoResponse {
  aud?: string;
  azp?: string;
  sub?: string;
  email?: string;
  email_verified?: boolean | string;
  expires_in?: string | number;
  exp?: string | number;
}

interface GoogleUserInfoResponse {
  sub?: string;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
  picture?: string;
}

const GOOGLE_JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_TOKENINFO_URL = 'https://www.googleapis.com/oauth2/v3/tokeninfo';
const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
const GOOGLE_ISSUERS = new Set(['https://accounts.google.com', 'accounts.google.com']);
const DEFAULT_JWKS_TTL_MS = 60 * 60 * 1000;
const NETWORK_TIMEOUT_MS = 8000;

@Injectable()
export class GoogleOAuthService {
  private readonly logger = new Logger(GoogleOAuthService.name);
  private cachedJwks: GoogleJwk[] = [];
  private cachedJwksExpiresAt = 0;

  constructor(private readonly configService: ConfigService) {}

  getClientConfig(): GoogleClientConfig {
    const raw =
      this.configService.get<string>('app.auth.googleClientId') ??
      process.env.GOOGLE_CLIENT_ID ??
      '';
    const clientId = raw.trim();
    return {
      enabled: clientId.length > 0,
      clientId: clientId.length > 0 ? clientId : null,
    };
  }

  /**
   * Verify either a Google OIDC idToken (RS256 against Google JWKS)
   * or an OAuth accessToken (tokeninfo + userinfo with strict client_id/audience check).
   */
  async verifyCredential(input: {
    idToken?: string;
    accessToken?: string;
  }): Promise<VerifiedGoogleUser> {
    const { clientId } = this.getClientConfig();
    if (!clientId) {
      throw new ServiceUnavailableException(
        'Login Google belum dikonfigurasi pada server (GOOGLE_CLIENT_ID belum diisi).',
      );
    }

    const idToken = input.idToken?.trim();
    if (idToken) {
      return this.verifyIdToken(idToken, clientId);
    }

    const accessToken = input.accessToken?.trim();
    if (accessToken) {
      return this.verifyAccessToken(accessToken, clientId);
    }

    throw new BadRequestException('Kredensial Google (idToken atau accessToken) wajib dikirim.');
  }

  private async verifyIdToken(
    idToken: string,
    expectedClientId: string,
  ): Promise<VerifiedGoogleUser> {
    const segments = idToken.split('.');
    const [headerB64, payloadB64, signatureB64] = segments;
    if (segments.length !== 3 || !headerB64 || !payloadB64 || !signatureB64) {
      throw new UnauthorizedException('Format Google ID token tidak valid');
    }
    const header = this.decodeBase64UrlJson<GoogleJwtHeader>(headerB64, 'header');
    if (header.alg !== 'RS256' || !header.kid) {
      throw new UnauthorizedException('Algoritma atau key ID Google token tidak didukung');
    }

    const jwk = await this.findGoogleJwk(header.kid);
    if (!jwk) {
      throw new UnauthorizedException('Kunci publik Google untuk token ini tidak ditemukan');
    }

    let isSignatureValid = false;
    try {
      const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
      isSignatureValid = verifySignature(
        'RSA-SHA256',
        Buffer.from(`${headerB64}.${payloadB64}`, 'utf8'),
        publicKey,
        Buffer.from(signatureB64, 'base64url'),
      );
    } catch {
      isSignatureValid = false;
    }

    if (!isSignatureValid) {
      throw new UnauthorizedException('Signature Google ID token tidak valid');
    }

    const payload = this.decodeBase64UrlJson<GoogleIdTokenPayload>(payloadB64, 'payload');
    if (!payload.iss || !GOOGLE_ISSUERS.has(payload.iss)) {
      throw new UnauthorizedException('Issuer Google token tidak valid');
    }

    const audMatches =
      payload.aud === expectedClientId ||
      (Array.isArray(payload.aud) &&
        payload.aud.includes(expectedClientId) &&
        payload.azp === expectedClientId);
    if (!audMatches) {
      throw new UnauthorizedException('Google token tidak ditujukan untuk aplikasi ini');
    }

    const nowSeconds = Math.floor(Date.now() / 1000);
    if (typeof payload.exp !== 'number' || payload.exp <= nowSeconds) {
      throw new UnauthorizedException('Sesi token Google sudah kedaluwarsa, silakan coba lagi');
    }

    return this.buildVerifiedProfile({
      sub: payload.sub,
      email: payload.email,
      emailVerified: payload.email_verified,
      name: payload.name,
      picture: payload.picture,
    });
  }

  private async verifyAccessToken(
    accessToken: string,
    expectedClientId: string,
  ): Promise<VerifiedGoogleUser> {
    let tokenInfoRes: Response;
    try {
      tokenInfoRes = await fetch(
        `${GOOGLE_TOKENINFO_URL}?access_token=${encodeURIComponent(accessToken)}`,
        {
          method: 'GET',
          signal: AbortSignal.timeout(NETWORK_TIMEOUT_MS),
        },
      );
    } catch (error) {
      this.logger.warn(
        `Gagal menghubungi endpoint tokeninfo Google: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new ServiceUnavailableException(
        'Tidak dapat menghubungi layanan autentikasi Google. Silakan coba lagi.',
      );
    }

    if (!tokenInfoRes.ok) {
      throw new UnauthorizedException('Access token Google tidak valid atau sudah kedaluwarsa');
    }

    const tokenInfo = (await tokenInfoRes.json()) as GoogleTokenInfoResponse;
    const matchesClient = tokenInfo.aud === expectedClientId || tokenInfo.azp === expectedClientId;
    if (!matchesClient) {
      throw new UnauthorizedException(
        'Access token Google tidak cocok dengan Client ID aplikasi ini',
      );
    }

    const expiresIn = Number(tokenInfo.expires_in);
    const exp = Number(tokenInfo.exp);
    const hasValidLifetime =
      (Number.isFinite(expiresIn) && expiresIn > 0) ||
      (Number.isFinite(exp) && exp > Math.floor(Date.now() / 1000));
    if (!hasValidLifetime) {
      throw new UnauthorizedException('Access token Google sudah kedaluwarsa');
    }

    let userInfoRes: Response;
    try {
      userInfoRes = await fetch(GOOGLE_USERINFO_URL, {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
        signal: AbortSignal.timeout(NETWORK_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(
        `Gagal mengambil profil userinfo Google: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new ServiceUnavailableException(
        'Gagal mengambil profil akun Google. Silakan coba lagi.',
      );
    }

    if (!userInfoRes.ok) {
      throw new UnauthorizedException('Gagal memverifikasi profil akun Google');
    }

    const userInfo = (await userInfoRes.json()) as GoogleUserInfoResponse;
    return this.buildVerifiedProfile({
      sub: userInfo.sub ?? tokenInfo.sub,
      email: userInfo.email ?? tokenInfo.email,
      emailVerified: userInfo.email_verified ?? tokenInfo.email_verified,
      name: userInfo.name,
      picture: userInfo.picture,
    });
  }

  private async findGoogleJwk(kid: string): Promise<GoogleJwk | undefined> {
    const now = Date.now();
    if (this.cachedJwks.length > 0 && now < this.cachedJwksExpiresAt) {
      const hit = this.cachedJwks.find((k) => k.kid === kid);
      if (hit) return hit;
    }

    const refreshed = await this.fetchGoogleJwks();
    return refreshed.find((k) => k.kid === kid);
  }

  private async fetchGoogleJwks(): Promise<GoogleJwk[]> {
    let response: Response;
    try {
      response = await fetch(GOOGLE_JWKS_URL, {
        method: 'GET',
        signal: AbortSignal.timeout(NETWORK_TIMEOUT_MS),
      });
    } catch (error) {
      this.logger.warn(
        `Gagal mengambil JWKS Google: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new ServiceUnavailableException(
        'Tidak dapat memverifikasi kunci publik Google. Silakan coba lagi.',
      );
    }

    if (!response.ok) {
      throw new ServiceUnavailableException('Layanan sertifikat Google sedang tidak tersedia');
    }

    const data = (await response.json()) as GoogleCertsResponse;
    const keys = Array.isArray(data.keys) ? data.keys : [];
    const maxAgeMatch = response.headers.get('cache-control')?.match(/max-age=(\d+)/i);
    const ttlMs = maxAgeMatch
      ? Math.max(60_000, Number(maxAgeMatch[1]) * 1000)
      : DEFAULT_JWKS_TTL_MS;

    this.cachedJwks = keys;
    this.cachedJwksExpiresAt = Date.now() + ttlMs;
    return keys;
  }

  private decodeBase64UrlJson<T>(segment: string, label: string): T {
    try {
      const decoded = Buffer.from(segment, 'base64url').toString('utf8');
      return JSON.parse(decoded) as T;
    } catch {
      throw new UnauthorizedException(`Format ${label} Google token tidak valid`);
    }
  }

  private buildVerifiedProfile(raw: {
    sub?: string;
    email?: string;
    emailVerified?: boolean | string;
    name?: string;
    picture?: string;
  }): VerifiedGoogleUser {
    const providerId = raw.sub?.trim();
    const email = raw.email?.toLowerCase().trim();
    const isVerified = raw.emailVerified === true || raw.emailVerified === 'true';

    if (!providerId || !email) {
      throw new UnauthorizedException('Profil Google tidak menyertakan ID atau email pengguna');
    }

    if (!isVerified) {
      throw new UnauthorizedException(
        'Email pada akun Google Anda belum terverifikasi. Gunakan akun Google terverifikasi.',
      );
    }

    const fallbackName = email.split('@')[0] || 'Kandidat FreshCareer';
    const cleanName = (raw.name ?? '').trim().replace(/\s+/g, ' ');
    const fullName = (cleanName.length >= 2 ? cleanName : fallbackName).slice(0, 150);
    const avatarUrl =
      typeof raw.picture === 'string' && raw.picture.startsWith('https://')
        ? raw.picture
        : undefined;

    return {
      providerId,
      email,
      fullName,
      avatarUrl,
    };
  }
}
