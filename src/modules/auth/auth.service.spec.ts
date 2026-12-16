import { Test, TestingModule } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { ConflictException, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { AuthProvider, LedgerEntryType, UserRole, UserStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import { AuthService } from './auth.service';
import { GoogleOAuthService } from './google-oauth.service';
import { PrismaService } from '../../infrastructure/database/prisma.service';

describe('AuthService', () => {
  let service: AuthService;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const mockPrisma: Record<string, any> = {
    user: {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    userIdentity: {
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    emailVerification: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    creditLedgerEntry: {
      create: jest.fn(),
    },
    refreshToken: {
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    auditLog: {
      create: jest.fn(),
    },
    $transaction: jest.fn((callback: (tx: any) => any) => callback(mockPrisma)),
  };

  const mockJwtService = {
    sign: jest.fn().mockReturnValue('mock-jwt-access-token'),
  };

  const mockConfigService = {
    get: jest.fn((_key: string, defaultVal?: unknown) => defaultVal || 'mock-jwt-secret'),
  };

  const mockGoogleOAuthService = {
    getClientConfig: jest.fn().mockReturnValue({
      enabled: true,
      clientId: 'test-google-client.apps.googleusercontent.com',
    }),
    verifyCredential: jest.fn(),
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: JwtService, useValue: mockJwtService },
        { provide: ConfigService, useValue: mockConfigService },
        { provide: GoogleOAuthService, useValue: mockGoogleOAuthService },
      ],
    }).compile();

    service = module.get<AuthService>(AuthService);
    jest.clearAllMocks();
  });

  describe('register', () => {
    it('should successfully register candidate and create profile and credit account in a transaction', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce(null);
      mockPrisma.user.create.mockResolvedValueOnce({
        id: 'user-uuid-1',
        email: 'test@freshcareer.id',
        role: UserRole.CANDIDATE,
        status: UserStatus.PENDING_VERIFICATION,
        creditAccount: { id: 'acc-uuid-1' },
      });

      const result = await service.register({
        email: 'test@freshcareer.id',
        password: 'Password123!',
        fullName: 'Test Candidate',
      });

      expect(result.userId).toBe('user-uuid-1');
      expect(result.email).toBe('test@freshcareer.id');
      expect(mockPrisma.$transaction).toHaveBeenCalled();
      expect(mockPrisma.user.create).toHaveBeenCalled();
      expect(mockPrisma.emailVerification.create).toHaveBeenCalled();
      expect(mockPrisma.creditLedgerEntry.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          accountId: 'acc-uuid-1',
          amount: 10,
          balanceAfter: 10,
          entryType: LedgerEntryType.SIGNUP_GRANT,
          idempotencyKey: 'signup-grant:user-uuid-1',
        }),
      });
    });

    it('should auto-activate account and record SIGNUP_GRANT when AUTH_AUTO_ACTIVATE_ON_REGISTER is enabled', async () => {
      mockConfigService.get.mockImplementation((key: string, defaultVal?: unknown) => {
        if (key === 'app.auth.autoActivateOnRegister') return true;
        if (key === 'app.auth.signupBonusCredits') return 15;
        return defaultVal || 'mock-jwt-secret';
      });
      mockPrisma.user.findUnique.mockResolvedValueOnce(null);
      mockPrisma.user.create.mockResolvedValueOnce({
        id: 'user-uuid-2',
        email: 'auto@freshcareer.id',
        role: UserRole.CANDIDATE,
        status: UserStatus.ACTIVE,
        creditAccount: { id: 'acc-uuid-2' },
      });

      const result = await service.register({
        email: 'auto@freshcareer.id',
        password: 'Password123!',
        fullName: 'Auto User',
      });

      expect(result.autoActivated).toBe(true);
      expect(result.requiresEmailVerification).toBe(false);
      expect(result.signupCreditsGranted).toBe(15);
      expect(mockPrisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            status: UserStatus.ACTIVE,
            role: UserRole.CANDIDATE,
            creditAccount: {
              create: { balance: 15, reservedBalance: 0, version: 1 },
            },
          }),
        }),
      );
      expect(mockPrisma.emailVerification.create).not.toHaveBeenCalled();
      expect(mockPrisma.creditLedgerEntry.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          accountId: 'acc-uuid-2',
          amount: 15,
          balanceAfter: 15,
          entryType: LedgerEntryType.SIGNUP_GRANT,
          idempotencyKey: 'signup-grant:user-uuid-2',
        }),
      });

      // Reset mockConfigService implementation
      mockConfigService.get.mockImplementation(
        (_key: string, defaultVal?: unknown) => defaultVal || 'mock-jwt-secret',
      );
    });

    it('should throw ConflictException if email is already registered', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({ id: 'existing-id' });

      await expect(
        service.register({
          email: 'test@freshcareer.id',
          password: 'Password123!',
          fullName: 'Test Candidate',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('login', () => {
    it('should authenticate user and return dual tokens on valid credentials', async () => {
      const passwordHash = await argon2.hash('ValidPass123!');
      const mockUser = {
        id: 'user-uuid-1',
        email: 'candidate@freshcareer.id',
        fullName: 'Candidate One',
        role: UserRole.CANDIDATE,
        status: UserStatus.ACTIVE,
        identity: {
          id: 'identity-1',
          passwordHash,
          failedAttempts: 0,
          lockoutUntil: null,
        },
      };

      mockPrisma.user.findUnique.mockResolvedValueOnce(mockUser);
      mockPrisma.userIdentity.update.mockResolvedValueOnce({});
      mockPrisma.user.update.mockResolvedValueOnce({});
      mockPrisma.refreshToken.create.mockResolvedValueOnce({});

      const result = await service.login({
        email: 'candidate@freshcareer.id',
        password: 'ValidPass123!',
      });

      expect(result.tokens.accessToken).toBe('mock-jwt-access-token');
      expect(result.tokens.refreshToken).toBeDefined();
      expect(result.user.id).toBe('user-uuid-1');
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ action: 'AUTH_LOGIN_SUCCESS' }),
        }),
      );
    });

    it('should throw UnauthorizedException and increment failed attempts on invalid password', async () => {
      const passwordHash = await argon2.hash('CorrectPass123!');
      const mockUser = {
        id: 'user-uuid-1',
        email: 'candidate@freshcareer.id',
        role: UserRole.CANDIDATE,
        status: UserStatus.ACTIVE,
        identity: {
          id: 'identity-1',
          passwordHash,
          failedAttempts: 1,
          lockoutUntil: null,
        },
      };

      mockPrisma.user.findUnique.mockResolvedValueOnce(mockUser);

      await expect(
        service.login({
          email: 'candidate@freshcareer.id',
          password: 'WrongPassword!',
        }),
      ).rejects.toThrow(UnauthorizedException);

      expect(mockPrisma.userIdentity.update).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ failedAttempts: 2 }),
        }),
      );
    });

    it('should reject login for PENDING_VERIFICATION account with UnauthorizedException', async () => {
      const passwordHash = await argon2.hash('ValidPass123!');
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: 'user-pending-1',
        email: 'pending@freshcareer.id',
        role: UserRole.CANDIDATE,
        status: UserStatus.PENDING_VERIFICATION,
        identity: {
          id: 'ident-pending-1',
          passwordHash,
          failedAttempts: 0,
          lockoutUntil: null,
        },
      });

      await expect(
        service.login({
          email: 'pending@freshcareer.id',
          password: 'ValidPass123!',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('refreshTokens (Rotation & Reuse Detection)', () => {
    it('should successfully rotate tokens with same familyId', async () => {
      const mockToken = {
        id: 'token-rec-1',
        userId: 'user-uuid-1',
        familyId: 'family-123',
        isRevoked: false,
        expiresAt: new Date(Date.now() + 1000 * 60 * 60),
        user: {
          id: 'user-uuid-1',
          email: 'test@freshcareer.id',
          role: UserRole.CANDIDATE,
          status: UserStatus.ACTIVE,
        },
      };

      mockPrisma.refreshToken.findUnique.mockResolvedValueOnce(mockToken);
      mockPrisma.refreshToken.update.mockResolvedValueOnce({});
      mockPrisma.refreshToken.create.mockResolvedValueOnce({});

      const result = await service.refreshTokens({ refreshToken: 'valid-refresh-token' });

      expect(result.accessToken).toBe('mock-jwt-access-token');
      expect(result.refreshToken).toBeDefined();
      expect(mockPrisma.refreshToken.update).toHaveBeenCalledWith({
        where: { id: 'token-rec-1' },
        data: { isRevoked: true },
      });
      expect(mockPrisma.refreshToken.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ familyId: 'family-123' }),
        }),
      );
    });

    it('CRITICAL: should trigger fraud detection and revoke all family tokens when revoked token is reused', async () => {
      const revokedToken = {
        id: 'token-stolen',
        userId: 'victim-user-1',
        familyId: 'compromised-family-456',
        isRevoked: true, // Already revoked token!
        expiresAt: new Date(Date.now() + 1000 * 60 * 60),
        user: {
          id: 'victim-user-1',
          email: 'victim@freshcareer.id',
          role: UserRole.CANDIDATE,
          status: UserStatus.ACTIVE,
        },
      };

      mockPrisma.refreshToken.findUnique.mockResolvedValueOnce(revokedToken);

      await expect(service.refreshTokens({ refreshToken: 'stolen-revoked-token' })).rejects.toThrow(
        /Security compromise detected/,
      );

      // Verify all tokens in the family were revoked
      expect(mockPrisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: {
          userId: 'victim-user-1',
          familyId: 'compromised-family-456',
        },
        data: { isRevoked: true },
      });

      // Verify security incident logged to audit trail
      expect(mockPrisma.auditLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            action: 'AUTH_TOKEN_REUSE_REVOKED',
            actorUserId: 'victim-user-1',
          }),
        }),
      );
    });
  });

  describe('verifyEmail', () => {
    it('should activate user and mark token used', async () => {
      const mockVerification = {
        id: 'verif-1',
        userId: 'user-uuid-1',
        isUsed: false,
        expiresAt: new Date(Date.now() + 1000 * 60 * 60),
        user: { role: UserRole.CANDIDATE },
      };

      mockPrisma.emailVerification.findUnique.mockResolvedValueOnce(mockVerification);

      const result = await service.verifyEmail({ token: 'valid-token' });

      expect(result.message).toContain('verified successfully');
      expect(mockPrisma.emailVerification.update).toHaveBeenCalledWith({
        where: { id: 'verif-1' },
        data: { isUsed: true },
      });
      expect(mockPrisma.user.update).toHaveBeenCalledWith({
        where: { id: 'user-uuid-1' },
        data: expect.objectContaining({ status: UserStatus.ACTIVE }),
      });
    });

    it('should throw BadRequestException if token is expired', async () => {
      const mockVerification = {
        id: 'verif-1',
        userId: 'user-uuid-1',
        isUsed: false,
        expiresAt: new Date(Date.now() - 1000 * 60), // Expired
        user: { role: UserRole.CANDIDATE },
      };

      mockPrisma.emailVerification.findUnique.mockResolvedValueOnce(mockVerification);

      await expect(service.verifyEmail({ token: 'expired-token' })).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('loginWithGoogle', () => {
    it('should auto-register a new candidate via Google, grant SIGNUP_GRANT credits, and issue dual tokens', async () => {
      mockGoogleOAuthService.verifyCredential.mockResolvedValueOnce({
        providerId: 'google-sub-123',
        email: 'google.user@gmail.com',
        fullName: 'Google Candidate',
        avatarUrl: 'https://lh3.googleusercontent.com/avatar',
      });
      mockPrisma.userIdentity.findFirst.mockResolvedValueOnce(null);
      mockPrisma.user.findUnique.mockResolvedValueOnce(null);
      mockPrisma.user.create.mockResolvedValueOnce({
        id: 'user-google-1',
        email: 'google.user@gmail.com',
        fullName: 'Google Candidate',
        role: UserRole.CANDIDATE,
        status: UserStatus.ACTIVE,
        creditAccount: { id: 'acc-google-1' },
      });
      mockPrisma.refreshToken.create.mockResolvedValueOnce({});

      const result = await service.loginWithGoogle({
        accessToken: 'ya29.valid_google_token_abc123',
      });

      expect(result.tokens.accessToken).toBe('mock-jwt-access-token');
      expect(result.user).toEqual({
        id: 'user-google-1',
        email: 'google.user@gmail.com',
        fullName: 'Google Candidate',
        role: UserRole.CANDIDATE,
      });
      expect(mockPrisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            email: 'google.user@gmail.com',
            status: UserStatus.ACTIVE,
            identity: {
              create: expect.objectContaining({
                provider: AuthProvider.GOOGLE,
                providerId: 'google-sub-123',
                passwordHash: 'OAUTH_GOOGLE_ONLY',
              }),
            },
          }),
        }),
      );
      expect(mockPrisma.creditLedgerEntry.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          accountId: 'acc-google-1',
          entryType: LedgerEntryType.SIGNUP_GRANT,
          idempotencyKey: 'signup-grant:user-google-1',
        }),
      });
    });

    it('should log in an existing active user via Google without creating duplicate account', async () => {
      const existingUser = {
        id: 'user-existing-1',
        email: 'existing@gmail.com',
        fullName: 'Existing User',
        role: UserRole.CANDIDATE,
        status: UserStatus.ACTIVE,
        avatarUrl: null,
        emailVerifiedAt: new Date(),
        identity: {
          id: 'ident-existing-1',
          provider: AuthProvider.GOOGLE,
          providerId: 'google-sub-existing',
          passwordHash: 'OAUTH_GOOGLE_ONLY',
        },
      };

      mockGoogleOAuthService.verifyCredential.mockResolvedValueOnce({
        providerId: 'google-sub-existing',
        email: 'existing@gmail.com',
        fullName: 'Existing User',
        avatarUrl: 'https://lh3.googleusercontent.com/existing',
      });
      mockPrisma.userIdentity.findFirst.mockResolvedValueOnce({ user: existingUser });
      mockPrisma.userIdentity.update.mockResolvedValueOnce({});
      mockPrisma.user.update.mockResolvedValueOnce(existingUser);
      mockPrisma.refreshToken.create.mockResolvedValueOnce({});

      const result = await service.loginWithGoogle({ idToken: 'eyJhbGciOiJSUzI1NiIs.mock.token' });

      expect(result.user.id).toBe('user-existing-1');
      expect(mockPrisma.user.create).not.toHaveBeenCalled();
      expect(mockPrisma.creditLedgerEntry.create).not.toHaveBeenCalled();
    });

    it('should reject password login cleanly when account is registered via OAuth only', async () => {
      mockPrisma.user.findUnique.mockResolvedValueOnce({
        id: 'oauth-user-1',
        email: 'oauth.only@gmail.com',
        role: UserRole.CANDIDATE,
        status: UserStatus.ACTIVE,
        identity: {
          id: 'ident-oauth-1',
          provider: AuthProvider.GOOGLE,
          passwordHash: 'OAUTH_GOOGLE_ONLY',
          failedAttempts: 0,
          lockoutUntil: null,
        },
      });

      await expect(
        service.login({
          email: 'oauth.only@gmail.com',
          password: 'AnyPassword123!',
        }),
      ).rejects.toThrow(UnauthorizedException);
    });
  });
});
