import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AuthProvider, LedgerEntryType, Prisma, UserRole, UserStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { GoogleOAuthService, GoogleClientConfig } from './google-oauth.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { GoogleAuthDto } from './dto/google-auth.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { VerifyEmailDto } from './dto/verify-email.dto';
import { JwtPayload } from './interfaces/jwt-payload.interface';

const OAUTH_ONLY_PASSWORD_SENTINEL = 'OAUTH_GOOGLE_ONLY';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface LoginResult {
  tokens: AuthTokens;
  user: {
    id: string;
    email: string;
    fullName: string;
    role: UserRole;
  };
}

export interface RegisterResult {
  message: string;
  userId: string;
  email: string;
  autoActivated: boolean;
  requiresEmailVerification: boolean;
  signupCreditsGranted: number;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly googleOAuthService: GoogleOAuthService,
  ) {}

  /**
   * REQ-AIM-001: Register new account with Argon2id password hash,
   * optional staging auto-activation or 24h verification token, initial Profile,
   * CreditAccount, and atomic SIGNUP_GRANT ledger entry in a single ACID transaction.
   */
  async register(
    dto: RegisterDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<RegisterResult> {
    const normalizedEmail = dto.email.toLowerCase().trim();

    const existingUser = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existingUser) {
      throw new ConflictException('Email is already registered in our system');
    }

    const autoActivate =
      this.configService.get<boolean>('app.auth.autoActivateOnRegister', false) === true;
    const signupCredits = this.getSignupBonusCredits();

    // Hash password with Argon2id (memory-hard, resistant to GPU/ASIC attacks)
    const passwordHash = await argon2.hash(dto.password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });

    const verificationTokenRaw = randomBytes(32).toString('hex');
    const verificationTokenHash = this.hashToken(verificationTokenRaw);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours
    const initialStatus = autoActivate ? UserStatus.ACTIVE : UserStatus.PENDING_VERIFICATION;
    const emailVerifiedAt = autoActivate ? new Date() : null;

    const user = await this.prisma.$transaction(async (tx) => {
      const newUser = await tx.user.create({
        data: {
          email: normalizedEmail,
          fullName: dto.fullName.trim(),
          role: UserRole.CANDIDATE,
          status: initialStatus,
          emailVerifiedAt,
          identity: {
            create: {
              passwordHash,
              passwordUpdatedAt: new Date(),
            },
          },
          profile: {
            create: {
              currency: 'IDR',
            },
          },
          creditAccount: {
            create: {
              balance: signupCredits,
              reservedBalance: 0,
              version: 1,
            },
          },
        },
        include: {
          creditAccount: true,
        },
      });

      const creditAccountId = newUser.creditAccount?.id;
      await this.recordSignupGrantLedger(
        tx,
        creditAccountId,
        newUser.id,
        signupCredits,
        'Bonus Kredit Pendaftaran Akun Baru',
      );

      if (!autoActivate) {
        await tx.emailVerification.create({
          data: {
            userId: newUser.id,
            tokenHash: verificationTokenHash,
            expiresAt,
          },
        });
      }

      // Audit log registration
      await tx.auditLog.create({
        data: {
          actorUserId: newUser.id,
          actorRole: UserRole.CANDIDATE,
          action: 'AUTH_REGISTER',
          targetEntity: 'users',
          targetId: newUser.id,
          ipAddress,
          userAgent,
          newState: {
            autoActivated: autoActivate,
            signupCreditsGranted: signupCredits,
          },
        },
      });

      return newUser;
    });

    this.logger.log(
      `User registered successfully: [${user.id}] ${user.email} (autoActivated=${autoActivate}, credits=${signupCredits})`,
    );

    return {
      message: autoActivate
        ? 'Registrasi berhasil! Akun aktif dan siap digunakan.'
        : 'Registration successful. Verification token generated. Please verify your email.',
      userId: user.id,
      email: user.email,
      autoActivated: autoActivate,
      requiresEmailVerification: !autoActivate,
      signupCreditsGranted: signupCredits,
    };
  }

  /**
   * REQ-AIM-001: Verify Email token and activate account
   */
  async verifyEmail(dto: VerifyEmailDto): Promise<{ message: string }> {
    const tokenHash = this.hashToken(dto.token.trim());

    const verification = await this.prisma.emailVerification.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!verification || verification.isUsed) {
      throw new BadRequestException('Invalid or already used verification token');
    }

    if (verification.expiresAt < new Date()) {
      throw new BadRequestException('Verification token has expired');
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.emailVerification.update({
        where: { id: verification.id },
        data: { isUsed: true },
      });

      await tx.user.update({
        where: { id: verification.userId },
        data: {
          status: UserStatus.ACTIVE,
          emailVerifiedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: verification.userId,
          actorRole: verification.user.role,
          action: 'AUTH_EMAIL_VERIFIED',
          targetEntity: 'users',
          targetId: verification.userId,
        },
      });
    });

    return { message: 'Email verified successfully. You may now log in.' };
  }

  /**
   * REQ-AIM-002 & REQ-SAA-001: Login with dual-token generation, SHA-256 hashed refresh token,
   * brute-force lockout tracking, and SOC2 audit logging.
   */
  async login(dto: LoginDto, ipAddress?: string, userAgent?: string): Promise<LoginResult> {
    const normalizedEmail = dto.email.toLowerCase().trim();

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: { identity: true },
    });

    if (!user || !user.identity) {
      await this.recordAuditLog(
        null,
        null,
        'AUTH_LOGIN_FAILED',
        'users',
        null,
        ipAddress,
        userAgent,
        { reason: 'User not found' },
      );
      throw new UnauthorizedException('Invalid email or password');
    }

    // Check account status
    if (user.status === UserStatus.SUSPENDED || user.status === UserStatus.DELETED) {
      throw new UnauthorizedException('Account has been suspended or deactivated');
    }

    if (user.status === UserStatus.PENDING_VERIFICATION) {
      throw new UnauthorizedException(
        'Akun Anda belum diverifikasi. Silakan verifikasi email terlebih dahulu.',
      );
    }

    // Lockout check
    if (user.identity.lockoutUntil && user.identity.lockoutUntil > new Date()) {
      throw new UnauthorizedException(
        `Account temporarily locked due to multiple failed login attempts. Please try again after ${user.identity.lockoutUntil.toISOString()}`,
      );
    }

    // Verify Argon2 password (guard accounts created exclusively via OAuth)
    if (!user.identity.passwordHash || !user.identity.passwordHash.startsWith('$argon2')) {
      await this.recordAuditLog(
        user.id,
        user.role,
        'AUTH_LOGIN_FAILED',
        'users',
        user.id,
        ipAddress,
        userAgent,
        { reason: 'OAuth-only account attempted password login' },
      );
      throw new UnauthorizedException(
        'Akun ini terdaftar menggunakan Google. Silakan masuk dengan tombol Google.',
      );
    }

    const isPasswordValid = await argon2.verify(user.identity.passwordHash, dto.password);

    if (!isPasswordValid) {
      const newFailedAttempts = user.identity.failedAttempts + 1;
      const lockoutUntil =
        newFailedAttempts >= 5
          ? new Date(Date.now() + 30 * 60 * 1000) // 30 minutes lockout
          : null;

      await this.prisma.userIdentity.update({
        where: { id: user.identity.id },
        data: {
          failedAttempts: newFailedAttempts,
          lockoutUntil,
        },
      });

      await this.recordAuditLog(
        user.id,
        user.role,
        'AUTH_LOGIN_FAILED',
        'users',
        user.id,
        ipAddress,
        userAgent,
        { failedAttempts: newFailedAttempts },
      );

      throw new UnauthorizedException('Invalid email or password');
    }

    // Reset failed attempts upon successful authentication
    await this.prisma.userIdentity.update({
      where: { id: user.identity.id },
      data: {
        failedAttempts: 0,
        lockoutUntil: null,
      },
    });

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    // Generate Tokens
    const familyId = randomUUID();
    const tokens = await this.generateTokens(
      user.id,
      user.email,
      user.role,
      familyId,
      ipAddress,
      userAgent,
    );

    await this.recordAuditLog(
      user.id,
      user.role,
      'AUTH_LOGIN_SUCCESS',
      'users',
      user.id,
      ipAddress,
      userAgent,
    );

    return {
      tokens,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
      },
    };
  }

  getGoogleConfig(): GoogleClientConfig {
    return this.googleOAuthService.getClientConfig();
  }

  /**
   * Sign in or auto-register candidate via verified Google OAuth credential,
   * issuing the standard dual JWT + refresh token pair and SIGNUP_GRANT on new accounts.
   */
  async loginWithGoogle(
    dto: GoogleAuthDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<LoginResult> {
    const profile = await this.googleOAuthService.verifyCredential({
      idToken: dto.idToken,
      accessToken: dto.accessToken,
    });

    const identityMatch = await this.prisma.userIdentity?.findFirst?.({
      where: {
        provider: AuthProvider.GOOGLE,
        providerId: profile.providerId,
      },
      include: {
        user: {
          include: { identity: true },
        },
      },
    });

    let user =
      identityMatch?.user ??
      (await this.prisma.user.findUnique({
        where: { email: profile.email },
        include: { identity: true },
      }));

    if (user) {
      if (user.status === UserStatus.SUSPENDED || user.status === UserStatus.DELETED) {
        await this.recordAuditLog(
          user.id,
          user.role,
          'AUTH_GOOGLE_LOGIN_FAILED',
          'users',
          user.id,
          ipAddress,
          userAgent,
          { reason: 'Account suspended or deleted' },
        );
        throw new UnauthorizedException('Account has been suspended or deactivated');
      }

      if (
        user.identity?.provider === AuthProvider.GOOGLE &&
        user.identity.providerId &&
        user.identity.providerId !== profile.providerId
      ) {
        throw new UnauthorizedException('Akun Google tidak cocok dengan identitas terdaftar');
      }

      if (user.identity) {
        await this.prisma.userIdentity.update({
          where: { id: user.identity.id },
          data: {
            failedAttempts: 0,
            lockoutUntil: null,
          },
        });
      } else {
        await this.prisma.userIdentity.create({
          data: {
            userId: user.id,
            provider: AuthProvider.GOOGLE,
            providerId: profile.providerId,
            passwordHash: OAUTH_ONLY_PASSWORD_SENTINEL,
            passwordUpdatedAt: new Date(),
          },
        });
      }

      user = await this.prisma.user.update({
        where: { id: user.id },
        data: {
          lastLoginAt: new Date(),
          avatarUrl: user.avatarUrl ?? profile.avatarUrl,
          status: user.status === UserStatus.PENDING_VERIFICATION ? UserStatus.ACTIVE : user.status,
          emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
        },
        include: { identity: true },
      });
    } else {
      const signupCredits = this.getSignupBonusCredits();
      const created = await this.prisma.$transaction(async (tx) => {
        const newUser = await tx.user.create({
          data: {
            email: profile.email,
            fullName: profile.fullName,
            role: UserRole.CANDIDATE,
            status: UserStatus.ACTIVE,
            emailVerifiedAt: new Date(),
            avatarUrl: profile.avatarUrl,
            lastLoginAt: new Date(),
            identity: {
              create: {
                provider: AuthProvider.GOOGLE,
                providerId: profile.providerId,
                passwordHash: OAUTH_ONLY_PASSWORD_SENTINEL,
                passwordUpdatedAt: new Date(),
              },
            },
            profile: {
              create: {
                currency: 'IDR',
              },
            },
            creditAccount: {
              create: {
                balance: signupCredits,
                reservedBalance: 0,
                version: 1,
              },
            },
          },
          include: {
            identity: true,
            creditAccount: true,
          },
        });

        const creditAccountId = newUser.creditAccount?.id;
        await this.recordSignupGrantLedger(
          tx,
          creditAccountId,
          newUser.id,
          signupCredits,
          'Bonus Kredit Pendaftaran Akun Google',
        );

        await tx.auditLog.create({
          data: {
            actorUserId: newUser.id,
            actorRole: UserRole.CANDIDATE,
            action: 'AUTH_GOOGLE_REGISTER',
            targetEntity: 'users',
            targetId: newUser.id,
            ipAddress,
            userAgent,
            newState: {
              provider: 'GOOGLE',
              signupCreditsGranted: signupCredits,
            },
          },
        });

        return newUser;
      });

      user = created;
      this.logger.log(
        `User registered via Google OAuth: [${user.id}] ${user.email} (credits=${signupCredits})`,
      );
    }

    const familyId = randomUUID();
    const tokens = await this.generateTokens(
      user.id,
      user.email,
      user.role,
      familyId,
      ipAddress,
      userAgent,
    );

    await this.recordAuditLog(
      user.id,
      user.role,
      'AUTH_LOGIN_SUCCESS',
      'users',
      user.id,
      ipAddress,
      userAgent,
      { provider: 'GOOGLE' },
    );

    return {
      tokens,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
      },
    };
  }

  /**
   * REQ-AIM-002: Automatic Refresh Token Rotation & Fraud Reuse Detection
   * If a revoked token is presented, trigger security alert and immediately revoke all family tokens.
   */
  async refreshTokens(
    dto: RefreshTokenDto,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<AuthTokens> {
    const rawToken = dto.refreshToken.trim();
    const tokenHash = this.hashToken(rawToken);

    const tokenRecord = await this.prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: true },
    });

    if (!tokenRecord) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // FRAUD DETECTION: Token Reuse Compromise
    if (tokenRecord.isRevoked) {
      this.logger.error(
        `🚨 SECURITY INCIDENT: Revoked refresh token reuse detected for User [${tokenRecord.userId}], Family [${tokenRecord.familyId}]. Terminating all active sessions!`,
      );

      // Invalidate all tokens for this user family
      await this.prisma.refreshToken.updateMany({
        where: {
          userId: tokenRecord.userId,
          familyId: tokenRecord.familyId,
        },
        data: { isRevoked: true },
      });

      // Record SOC2 incident audit log
      await this.recordAuditLog(
        tokenRecord.userId,
        tokenRecord.user.role,
        'AUTH_TOKEN_REUSE_REVOKED',
        'auth_refresh_tokens',
        tokenRecord.id,
        ipAddress,
        userAgent,
        {
          severity: 'HIGH',
          alert: 'Stolen token replay detected. All family tokens revoked.',
          familyId: tokenRecord.familyId,
        },
      );

      throw new UnauthorizedException(
        'Security compromise detected: Attempt to reuse revoked refresh token. All active sessions have been terminated.',
      );
    }

    // Check expiration
    if (tokenRecord.expiresAt < new Date()) {
      await this.prisma.refreshToken.update({
        where: { id: tokenRecord.id },
        data: { isRevoked: true },
      });
      throw new UnauthorizedException('Refresh token has expired');
    }

    // Check account status
    if (
      tokenRecord.user.status === UserStatus.SUSPENDED ||
      tokenRecord.user.status === UserStatus.DELETED
    ) {
      throw new UnauthorizedException('Account is inactive or suspended');
    }

    // ROTATION: Revoke current token and issue new pair preserving familyId
    await this.prisma.refreshToken.update({
      where: { id: tokenRecord.id },
      data: { isRevoked: true },
    });

    const newTokens = await this.generateTokens(
      tokenRecord.user.id,
      tokenRecord.user.email,
      tokenRecord.user.role,
      tokenRecord.familyId,
      ipAddress,
      userAgent,
    );

    return newTokens;
  }

  /**
   * Logout user by revoking refresh token
   */
  async logout(userId: string, refreshToken?: string): Promise<{ message: string }> {
    if (refreshToken) {
      const tokenHash = this.hashToken(refreshToken.trim());
      await this.prisma.refreshToken.updateMany({
        where: { userId, tokenHash },
        data: { isRevoked: true },
      });
    } else {
      // Invalidate all tokens for user
      await this.prisma.refreshToken.updateMany({
        where: { userId, isRevoked: false },
        data: { isRevoked: true },
      });
    }

    return { message: 'Successfully logged out' };
  }

  // ==========================================
  // HELPER METHODS
  // ==========================================

  private getSignupBonusCredits(): number {
    const rawBonus = this.configService.get<number>('app.auth.signupBonusCredits', 10);
    return Number.isFinite(Number(rawBonus)) && Number(rawBonus) >= 0
      ? Math.floor(Number(rawBonus))
      : 10;
  }

  private async recordSignupGrantLedger(
    tx: Prisma.TransactionClient,
    creditAccountId: string | undefined,
    userId: string,
    signupCredits: number,
    description: string,
  ): Promise<void> {
    if (signupCredits <= 0 || !creditAccountId) {
      return;
    }
    await tx.creditLedgerEntry?.create?.({
      data: {
        accountId: creditAccountId,
        amount: signupCredits,
        balanceAfter: signupCredits,
        entryType: LedgerEntryType.SIGNUP_GRANT,
        idempotencyKey: `signup-grant:${userId}`,
        referenceType: 'SIGNUP_GRANT',
        referenceId: userId,
        description,
      },
    });
  }

  private hashToken(rawToken: string): string {
    return createHash('sha256').update(rawToken).digest('hex');
  }

  private async generateTokens(
    userId: string,
    email: string,
    role: UserRole,
    familyId: string,
    ipAddress?: string,
    userAgent?: string,
  ): Promise<AuthTokens> {
    const payload: JwtPayload = {
      sub: userId,
      email,
      role,
    };

    const accessSecret = this.configService.get<string>(
      'app.jwt.accessSecret',
      process.env.JWT_ACCESS_SECRET ?? '',
    );

    const accessToken = this.jwtService.sign(payload, {
      secret: accessSecret,
      expiresIn: '15m',
    });

    const rawRefreshToken = randomBytes(40).toString('hex');
    const tokenHash = this.hashToken(rawRefreshToken);
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash,
        familyId,
        expiresAt,
        ipAddress,
        userAgent,
      },
    });

    return {
      accessToken,
      refreshToken: rawRefreshToken,
    };
  }

  private async recordAuditLog(
    actorUserId: string | null,
    actorRole: UserRole | null,
    action: string,
    targetEntity: string,
    targetId: string | null,
    ipAddress?: string,
    userAgent?: string,
    newState?: Record<string, unknown>,
  ): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          actorUserId,
          actorRole,
          action,
          targetEntity,
          targetId,
          ipAddress: ipAddress ?? null,
          userAgent: userAgent ?? null,
          newState: newState ? JSON.parse(JSON.stringify(newState)) : undefined,
        },
      });
    } catch (error) {
      this.logger.error('Failed to write audit log', error);
    }
  }
}
