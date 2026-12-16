import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import {
  BadRequestException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { createSign, generateKeyPairSync } from 'crypto';
import { GoogleOAuthService } from './google-oauth.service';

describe('GoogleOAuthService', () => {
  const testClientId = '1234567890-test.apps.googleusercontent.com';
  let service: GoogleOAuthService;
  let originalFetch: typeof global.fetch;

  const mockConfigService = {
    get: jest.fn((key: string, defaultVal?: unknown) => {
      if (key === 'app.auth.googleClientId') return testClientId;
      return defaultVal;
    }),
  };

  function signGoogleJwt(
    payload: Record<string, unknown>,
    privateKeyPem: string,
    kid = 'test-kid-1',
    alg = 'RS256',
  ): string {
    const header = Buffer.from(JSON.stringify({ alg, typ: 'JWT', kid })).toString('base64url');
    const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const signer = createSign('RSA-SHA256');
    signer.update(`${header}.${body}`);
    signer.end();
    const signature = signer.sign(privateKeyPem).toString('base64url');
    return `${header}.${body}.${signature}`;
  }

  beforeEach(async () => {
    originalFetch = global.fetch;
    const module: TestingModule = await Test.createTestingModule({
      providers: [GoogleOAuthService, { provide: ConfigService, useValue: mockConfigService }],
    }).compile();

    service = module.get<GoogleOAuthService>(GoogleOAuthService);
    jest.clearAllMocks();
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('returns enabled client config when GOOGLE_CLIENT_ID is set', () => {
    expect(service.getClientConfig()).toEqual({
      enabled: true,
      clientId: testClientId,
    });
  });

  it('throws ServiceUnavailableException when GOOGLE_CLIENT_ID is missing', async () => {
    mockConfigService.get.mockReturnValueOnce('');
    const prevEnv = process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_ID;

    await expect(service.verifyCredential({ idToken: 'a'.repeat(30) })).rejects.toThrow(
      ServiceUnavailableException,
    );

    if (prevEnv !== undefined) {
      process.env.GOOGLE_CLIENT_ID = prevEnv;
    }
  });

  it('throws BadRequestException when neither idToken nor accessToken is provided', async () => {
    await expect(service.verifyCredential({})).rejects.toThrow(BadRequestException);
  });

  it('verifies a valid RS256 Google idToken against JWKS and extracts normalized profile', async () => {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = publicKey.export({ format: 'jwk' });
    const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

    const now = Math.floor(Date.now() / 1000);
    const idToken = signGoogleJwt(
      {
        iss: 'https://accounts.google.com',
        aud: testClientId,
        sub: 'google-sub-999',
        email: 'Budi.Santoso@gmail.com',
        email_verified: true,
        name: 'Budi Santoso',
        picture: 'https://lh3.googleusercontent.com/a/test-avatar',
        exp: now + 3600,
      },
      privatePem,
    );

    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      headers: new Headers({ 'cache-control': 'public, max-age=3600' }),
      json: async () => ({
        keys: [{ ...jwk, kid: 'test-kid-1', alg: 'RS256', use: 'sig' }],
      }),
    } as Response);

    const profile = await service.verifyCredential({ idToken });
    expect(profile).toEqual({
      providerId: 'google-sub-999',
      email: 'budi.santoso@gmail.com',
      fullName: 'Budi Santoso',
      avatarUrl: 'https://lh3.googleusercontent.com/a/test-avatar',
    });
  });

  it('rejects Google idToken with wrong audience or expired timestamp', async () => {
    const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const jwk = publicKey.export({ format: 'jwk' });
    const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();

    const now = Math.floor(Date.now() / 1000);
    const wrongAudToken = signGoogleJwt(
      {
        iss: 'https://accounts.google.com',
        aud: 'wrong-other-app.apps.googleusercontent.com',
        sub: 'google-sub-999',
        email: 'user@gmail.com',
        email_verified: true,
        exp: now + 3600,
      },
      privatePem,
    );

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      headers: new Headers(),
      json: async () => ({
        keys: [{ ...jwk, kid: 'test-kid-1', alg: 'RS256', use: 'sig' }],
      }),
    } as Response);

    await expect(service.verifyCredential({ idToken: wrongAudToken })).rejects.toThrow(
      UnauthorizedException,
    );

    const expiredToken = signGoogleJwt(
      {
        iss: 'https://accounts.google.com',
        aud: testClientId,
        sub: 'google-sub-999',
        email: 'user@gmail.com',
        email_verified: true,
        exp: now - 60,
      },
      privatePem,
    );

    await expect(service.verifyCredential({ idToken: expiredToken })).rejects.toThrow(
      UnauthorizedException,
    );
  });

  it('verifies a valid Google accessToken via tokeninfo + userinfo and rejects mismatched azp', async () => {
    global.fetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          aud: testClientId,
          azp: testClientId,
          expires_in: '3599',
          email_verified: 'true',
        }),
      } as Response)
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          sub: 'google-sub-access-1',
          email: 'Siti.Aminah@gmail.com',
          email_verified: true,
          name: 'Siti Aminah',
          picture: 'https://lh3.googleusercontent.com/a/siti',
        }),
      } as Response);

    const profile = await service.verifyCredential({
      accessToken: 'ya29.valid_google_access_token_123456',
    });

    expect(profile).toEqual({
      providerId: 'google-sub-access-1',
      email: 'siti.aminah@gmail.com',
      fullName: 'Siti Aminah',
      avatarUrl: 'https://lh3.googleusercontent.com/a/siti',
    });

    // Reject confused-deputy access token issued for a different client ID
    global.fetch = jest.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        aud: 'another-client.apps.googleusercontent.com',
        azp: 'another-client.apps.googleusercontent.com',
        expires_in: '3599',
        email_verified: 'true',
      }),
    } as Response);

    await expect(
      service.verifyCredential({ accessToken: 'ya29.other_app_access_token_123456' }),
    ).rejects.toThrow(UnauthorizedException);
  });
});
