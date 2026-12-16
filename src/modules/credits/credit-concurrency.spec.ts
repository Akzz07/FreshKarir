import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException } from '@nestjs/common';
import { ReservationStatus } from '@prisma/client';
import { PrismaService } from '../../infrastructure/database/prisma.service';
import { CreditAccountService } from './services/credit-account.service';
import { CreditHoldService } from './services/credit-hold.service';

describe('CreditHoldService - Concurrency & Race Condition Stress Test', () => {
  let holdService: CreditHoldService;

  // Akun pengujian dengan saldo 10 kredit dan 0 kredit tertahan
  const testUserId = 'user-race-condition-test';
  const sharedAccountState = {
    id: 'account-race-1',
    userId: testUserId,
    balance: 10,
    reservedBalance: 0,
    version: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const holdsStore = new Map<string, any>();

  // Mutex simulasi Pessimistic Row Lock (PostgreSQL SELECT FOR UPDATE)
  let lockQueue: Promise<void> = Promise.resolve();

  const acquireRowLock = async (): Promise<() => void> => {
    let releaseLock: () => void = () => {};
    const nextLock = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });

    const currentLock = lockQueue;
    lockQueue = lockQueue.then(() => nextLock);

    await currentLock;
    return releaseLock;
  };

  // Mock Prisma Client dengan simulasi isolasi transaksi transaksional
  const mockPrisma: Record<string, any> = {
    creditAccount: {
      findUnique: jest.fn(async ({ where: { userId, id } }: any) => {
        if (userId === testUserId || id === sharedAccountState.id) {
          // Mengembalikan snapshot state saat ini
          return { ...sharedAccountState };
        }
        return null;
      }),
      update: jest.fn(async ({ where: { id }, data }: any) => {
        if (id === sharedAccountState.id) {
          if (data.reservedBalance !== undefined) {
            sharedAccountState.reservedBalance = data.reservedBalance;
          }
          if (data.balance !== undefined) {
            sharedAccountState.balance = data.balance;
          }
          if (data.version !== undefined) {
            sharedAccountState.version = data.version;
          }
          return { ...sharedAccountState };
        }
        return null;
      }),
    },
    creditReservationHold: {
      findUnique: jest.fn(async ({ where: { idempotencyKey } }: any) => {
        return holdsStore.get(idempotencyKey) || null;
      }),
      create: jest.fn(async ({ data }: any) => {
        const hold = {
          id: 'hold-' + Math.random().toString(36).substring(7),
          ...data,
          status: ReservationStatus.ACTIVE,
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        holdsStore.set(data.idempotencyKey, hold);
        return hold;
      }),
    },
    auditLog: {
      create: jest.fn().mockResolvedValue({ id: 'audit-log-1' }),
    },
    $queryRaw: jest.fn(async () => {
      return [{ ...sharedAccountState }];
    }),
    $transaction: jest.fn(async (callback: (tx: any) => Promise<any>) => {
      // Simulasikan perolehan PostgreSQL row-level lock eksklusif
      const unlock = await acquireRowLock();
      try {
        // Beri sedikit jitter acak (1-5ms) untuk menguji kondisi race
        await new Promise((resolve) => setTimeout(resolve, Math.floor(Math.random() * 5) + 1));
        return await callback(mockPrisma);
      } finally {
        unlock();
      }
    }),
  };

  beforeEach(async () => {
    // Reset state sebelum pengujian
    sharedAccountState.balance = 10;
    sharedAccountState.reservedBalance = 0;
    sharedAccountState.version = 1;
    holdsStore.clear();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CreditAccountService,
        CreditHoldService,
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
      ],
    }).compile();

    holdService = module.get<CreditHoldService>(CreditHoldService);
  });

  it('SIMULASI KONKURENSI (5 Request Paralel @ 6 Kredit vs Saldo 10): Tepat 1 Sukses & 4 Gagal (Zero Double-Spending)', async () => {
    const REQUEST_COUNT = 5;
    const HOLD_AMOUNT = 6; // Masing-masing request meminta 6 kredit dari total saldo 10

    // Siapkan 5 request concurrent dengan idempotency key berbeda
    const requests = Array.from({ length: REQUEST_COUNT }, (_, i) => {
      return holdService.createHold(
        testUserId,
        HOLD_AMOUNT,
        `idemp-concurrency-test-${i + 1}`,
        'AI_CV_ANALYSIS',
      );
    });

    // Jalankan seluruh request secara bersamaan (Promise.allSettled)
    const results = await Promise.allSettled(requests);

    const successful = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');

    // VERIFIKASI MATEMATIKA FINANSIAL:
    // 1. Dari 5 request paralel yang masing-masing meminta 6 kredit, HANYA 1 yang boleh berhasil
    expect(successful.length).toBe(1);

    // 2. 4 request sisanya wajib digagalkan dengan aman karena saldo efektif tidak mencukupi
    expect(rejected.length).toBe(4);

    // 3. Pastikan pesan error yang dilempar adalah BadRequestException 'Insufficient available credits'
    for (const rej of rejected) {
      if (rej.status === 'rejected') {
        expect(rej.reason).toBeInstanceOf(BadRequestException);
        expect(rej.reason.message).toContain('Insufficient available credits');
      }
    }

    // 4. Saldo akhir setelah persaingan:
    // Saldo Total: 10
    // Saldo Tertahan (Held): 6
    // Saldo Efektif Tersedia (Available): 4 (10 - 6)
    expect(sharedAccountState.balance).toBe(10);
    expect(sharedAccountState.reservedBalance).toBe(6);

    const availableBalance = sharedAccountState.balance - sharedAccountState.reservedBalance;
    expect(availableBalance).toBe(4);

    // 5. INVARIANT MUTLAK: Saldo tersedia tidak boleh pernah bernilai negatif!
    expect(availableBalance).toBeGreaterThanOrEqual(0);
    expect(holdsStore.size).toBe(1);
  });
});
