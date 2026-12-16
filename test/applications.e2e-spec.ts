import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { ApplicationStage, Prisma, UserRole, UserStatus } from '@prisma/client';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import { PrismaService } from '../src/infrastructure/database/prisma.service';

describe('ApplicationsModule Kanban Tracker (e2e)', () => {
  let app: INestApplication;
  let jwtService: JwtService;

  const userA = {
    id: 'user-apps-a',
    email: 'candidate.a@freshcareer.id',
    fullName: 'Candidate A',
    role: UserRole.CANDIDATE,
    status: UserStatus.ACTIVE,
  };

  const userB = {
    id: 'user-apps-b',
    email: 'candidate.b@freshcareer.id',
    fullName: 'Candidate B',
    role: UserRole.CANDIDATE,
    status: UserStatus.ACTIVE,
  };

  const memoryApplications = new Map<string, any>();

  const mockPrisma: Record<string, any> = {
    $connect: jest.fn().mockResolvedValue(undefined),
    $disconnect: jest.fn().mockResolvedValue(undefined),
    onModuleInit: jest.fn().mockResolvedValue(undefined),
    onModuleDestroy: jest.fn().mockResolvedValue(undefined),

    user: {
      findUnique: jest.fn(({ where: { id } }: any) => {
        if (id === userA.id) return Promise.resolve(userA);
        if (id === userB.id) return Promise.resolve(userB);
        return Promise.resolve(null);
      }),
    },

    jobApplication: {
      findMany: jest.fn(({ where }: any) => {
        const list = Array.from(memoryApplications.values())
          .filter((item) => (!where?.userId ? true : item.userId === where.userId))
          .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
        return Promise.resolve(list.map((item) => ({ ...item })));
      }),
      findFirst: jest.fn(({ where }: any) => {
        for (const item of memoryApplications.values()) {
          if (
            (!where?.id || item.id === where.id) &&
            (!where?.userId || item.userId === where.userId)
          ) {
            return Promise.resolve({ ...item });
          }
        }
        return Promise.resolve(null);
      }),
      create: jest.fn(({ data }: any) => {
        const id = `app-${Math.random().toString(36).substring(2, 9)}`;
        const now = new Date(Date.now() + memoryApplications.size);
        const record = {
          id,
          ...data,
          matchScore:
            data.matchScore instanceof Prisma.Decimal
              ? data.matchScore
              : new Prisma.Decimal(data.matchScore ?? 4.0),
          createdAt: now,
          updatedAt: now,
        };
        memoryApplications.set(id, record);
        return Promise.resolve({ ...record });
      }),
      update: jest.fn(({ where: { id }, data }: any) => {
        const existing = memoryApplications.get(id);
        if (!existing) return Promise.resolve(null);
        Object.assign(existing, data, { updatedAt: new Date(Date.now() + 10) });
        return Promise.resolve({ ...existing });
      }),
      delete: jest.fn(({ where: { id } }: any) => {
        const existing = memoryApplications.get(id);
        memoryApplications.delete(id);
        return Promise.resolve(existing);
      }),
    },
  };

  let tokenA = '';
  let tokenB = '';

  beforeAll(async () => {
    process.env['NODE_ENV'] = 'test';
    process.env['JWT_ACCESS_SECRET'] = 'enterprise_super_secret_jwt_access_token_key_123';
    process.env['JWT_REFRESH_SECRET'] = 'enterprise_super_secret_jwt_refresh_token_key_456';
    process.env['DATABASE_URL'] =
      'postgresql://freshcareer_user:freshcareer_password@localhost:5432/freshcareer_db';
    process.env['REDIS_URL'] = 'redis://localhost:6379';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrisma)
      .compile();

    app = moduleFixture.createNestApplication();
    jwtService = moduleFixture.get<JwtService>(JwtService);

    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    app.useGlobalInterceptors(new TransformInterceptor());
    app.useGlobalFilters(new HttpExceptionFilter());

    await app.init();

    tokenA = jwtService.sign(
      { sub: userA.id, email: userA.email, role: userA.role },
      { secret: process.env['JWT_ACCESS_SECRET'] },
    );
    tokenB = jwtService.sign(
      { sub: userB.id, email: userB.email, role: userB.role },
      { secret: process.env['JWT_ACCESS_SECRET'] },
    );
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  describe('Kanban Application Tracker CRUD & User Isolation', () => {
    let createdAppId = '';

    it('1. Rejects unauthenticated access with 401', async () => {
      await request(app.getHttpServer()).get('/api/v1/applications').expect(401);
    });

    it('2. POST /api/v1/applications creates SAVED card for Candidate A', async () => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/applications')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          company: 'Arunika Bank',
          position: 'Junior Data Analyst',
          location: 'Jakarta Selatan',
          salaryRange: 'Rp7.000.000 - Rp9.000.000',
          matchScore: 4.6,
          decision: 'Strong Apply',
          stage: ApplicationStage.SAVED,
        })
        .expect(201);

      expect(res.body.data.company).toBe('Arunika Bank');
      expect(res.body.data.matchScore).toBe(4.6);
      expect(res.body.data.stage).toBe(ApplicationStage.SAVED);
      expect(res.body.data.appliedDate).toBeNull();
      createdAppId = res.body.data.id;
    });

    it('3. PATCH /api/v1/applications/:id/stage transitions SAVED -> INTERVIEW and auto-fills appliedDate', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/api/v1/applications/${createdAppId}/stage`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ stage: ApplicationStage.INTERVIEW })
        .expect(200);

      expect(res.body.data.stage).toBe(ApplicationStage.INTERVIEW);
      expect(res.body.data.appliedDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    });

    it('4. PATCH /api/v1/applications/:id updates notes & rejects invalid payload', async () => {
      await request(app.getHttpServer())
        .patch(`/api/v1/applications/${createdAppId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ matchScore: 9.9, unexpectedField: 'hack' })
        .expect(400);

      const res = await request(app.getHttpServer())
        .patch(`/api/v1/applications/${createdAppId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          notes: 'Siapkan portfolio Tableau',
          interviewDate: '2026-12-15 (User Tech)',
        })
        .expect(200);

      expect(res.body.data.notes).toBe('Siapkan portfolio Tableau');
      expect(res.body.data.interviewDate).toBe('2026-12-15 (User Tech)');
    });

    it('5. GET /api/v1/applications returns funnel metrics & enforces cross-user isolation', async () => {
      const resA = await request(app.getHttpServer())
        .get('/api/v1/applications')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(resA.body.data.items).toHaveLength(1);
      expect(resA.body.data.funnel.totalInterview).toBe(1);
      expect(resA.body.data.funnel.interviewRate).toBe(100);

      const resB = await request(app.getHttpServer())
        .get('/api/v1/applications')
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(200);

      expect(resB.body.data.items).toEqual([]);

      await request(app.getHttpServer())
        .patch(`/api/v1/applications/${createdAppId}/stage`)
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ stage: ApplicationStage.OFFER })
        .expect(404);

      await request(app.getHttpServer())
        .delete(`/api/v1/applications/${createdAppId}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(404);
    });

    it('6. DELETE /api/v1/applications/:id removes card for owner Candidate A', async () => {
      await request(app.getHttpServer())
        .delete(`/api/v1/applications/${createdAppId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      const afterRes = await request(app.getHttpServer())
        .get('/api/v1/applications')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(afterRes.body.data.items).toEqual([]);
    });
  });
});
