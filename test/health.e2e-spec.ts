import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { TransformInterceptor } from '../src/common/interceptors/transform.interceptor';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { PrismaService } from '../src/infrastructure/database/prisma.service';

describe('Health Monitoring (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env['NODE_ENV'] = 'test';
    process.env['PORT'] = '3000';
    process.env['API_PREFIX'] = 'api/v1';
    process.env['APP_NAME'] = 'FreshCareer-Backend-Test';
    process.env['DATABASE_URL'] =
      'postgresql://freshcareer_user:freshcareer_password@localhost:5432/freshcareer_db';
    process.env['REDIS_URL'] = 'redis://localhost:6379';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({
        $connect: jest.fn().mockResolvedValue(undefined),
        $disconnect: jest.fn().mockResolvedValue(undefined),
        onModuleInit: jest.fn().mockResolvedValue(undefined),
        onModuleDestroy: jest.fn().mockResolvedValue(undefined),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalInterceptors(new TransformInterceptor());
    app.useGlobalFilters(new HttpExceptionFilter());

    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  describe('GET /api/v1/health (Liveness Probe)', () => {
    it('should return 200 with standard enterprise response envelope', async () => {
      const response = await request(app.getHttpServer()).get('/api/v1/health').expect(200);

      // Verify Response Header has x-trace-id
      expect(response.headers['x-trace-id']).toBeDefined();

      // Verify Body matches Enterprise Success Envelope
      expect(response.body).toMatchObject({
        success: true,
        statusCode: 200,
        message: 'Operation successful',
        data: {
          status: 'ok',
          info: {
            app: { status: 'up' },
          },
        },
        meta: {
          traceId: expect.any(String),
          timestamp: expect.any(String),
        },
      });
    });
  });

  describe('GET /api/v1/health/ready (Readiness Probe)', () => {
    it('should return 200 and verify memory indicators', async () => {
      const response = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);

      expect(response.headers['x-trace-id']).toBeDefined();
      expect(response.body.success).toBe(true);
      expect(response.body.statusCode).toBe(200);
      expect(response.body.data.status).toBe('ok');
      expect(response.body.data.info.memory_heap).toBeDefined();
      expect(response.body.data.info.memory_rss).toBeDefined();
      expect(response.body.meta.traceId).toBeDefined();
    });
  });

  describe('Error Handling Envelope (Non-existent endpoint)', () => {
    it('should return 404 formatted in standard error contract', async () => {
      const response = await request(app.getHttpServer())
        .get('/api/v1/non-existent-endpoint')
        .expect(404);

      expect(response.headers['x-trace-id']).toBeDefined();
      expect(response.body).toMatchObject({
        success: false,
        statusCode: 404,
        error: expect.any(String),
        message: expect.any(String),
        errors: expect.any(Array),
        meta: {
          path: '/api/v1/non-existent-endpoint',
          traceId: expect.any(String),
          timestamp: expect.any(String),
        },
      });
    });
  });
});
