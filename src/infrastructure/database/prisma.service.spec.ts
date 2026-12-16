import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from './prisma.service';

describe('PrismaService', () => {
  let service: PrismaService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [PrismaService],
    }).compile();

    service = module.get<PrismaService>(PrismaService);
  });

  afterEach(async () => {
    jest.restoreAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('should call $connect on onModuleInit', async () => {
    const connectSpy = jest
      .spyOn(service, '$connect')
      .mockImplementation(async () => Promise.resolve());

    await service.onModuleInit();

    expect(connectSpy).toHaveBeenCalled();
  });

  it('should propagate error if $connect fails on onModuleInit', async () => {
    const dbError = new Error('Database connection failed');
    jest.spyOn(service, '$connect').mockRejectedValueOnce(dbError);

    await expect(service.onModuleInit()).rejects.toThrow('Database connection failed');
  });

  it('should call $disconnect on onModuleDestroy', async () => {
    const disconnectSpy = jest
      .spyOn(service, '$disconnect')
      .mockImplementation(async () => Promise.resolve());

    await service.onModuleDestroy();

    expect(disconnectSpy).toHaveBeenCalled();
  });
});
