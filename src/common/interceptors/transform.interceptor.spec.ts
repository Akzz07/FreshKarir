import { CallHandler, ExecutionContext } from '@nestjs/common';
import { of } from 'rxjs';
import { ApiResponseEnvelope, TransformInterceptor } from './transform.interceptor';
import { TRACE_ID_HEADER } from '../middleware/trace-id.middleware';

describe('TransformInterceptor', () => {
  let interceptor: TransformInterceptor<unknown>;

  beforeEach(() => {
    interceptor = new TransformInterceptor();
  });

  it('should be defined', () => {
    expect(interceptor).toBeDefined();
  });

  it('should wrap primitive data into the enterprise success envelope', (done) => {
    const mockRequest = {
      headers: { [TRACE_ID_HEADER]: '018e-test-trace-id' },
      traceId: '018e-test-trace-id',
    };
    const mockResponse = {
      statusCode: 200,
    };

    const mockExecutionContext = {
      getType: () => 'http',
      switchToHttp: () => ({
        getRequest: () => mockRequest,
        getResponse: () => mockResponse,
      }),
    } as unknown as ExecutionContext;

    const mockCallHandler: CallHandler = {
      handle: () => of({ name: 'FreshCareer Candidate' }),
    };

    interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
      next: (result) => {
        const envelope = result as ApiResponseEnvelope<{ name: string }>;
        expect(envelope.success).toBe(true);
        expect(envelope.statusCode).toBe(200);
        expect(envelope.message).toBe('Operation successful');
        expect(envelope.data).toEqual({ name: 'FreshCareer Candidate' });
        expect(envelope.meta).toBeDefined();
        expect(envelope.meta.traceId).toBe('018e-test-trace-id');
        expect(typeof envelope.meta.timestamp).toBe('string');
        done();
      },
      error: done.fail,
    });
  });

  it('should preserve custom message and custom meta if returned by handler', (done) => {
    const mockRequest = {
      headers: {},
      traceId: 'custom-trace-123',
    };
    const mockResponse = {
      statusCode: 201,
    };

    const mockExecutionContext = {
      getType: () => 'http',
      switchToHttp: () => ({
        getRequest: () => mockRequest,
        getResponse: () => mockResponse,
      }),
    } as unknown as ExecutionContext;

    const mockCallHandler: CallHandler = {
      handle: () =>
        of({
          message: 'Resume created successfully',
          data: { id: '018e-resume-1' },
          meta: { page: 1, total: 1 },
        }),
    };

    interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
      next: (result) => {
        const envelope = result as ApiResponseEnvelope<{ id: string }>;
        expect(envelope.success).toBe(true);
        expect(envelope.statusCode).toBe(201);
        expect(envelope.message).toBe('Resume created successfully');
        expect(envelope.data).toEqual({ id: '018e-resume-1' });
        expect(envelope.meta.traceId).toBe('custom-trace-123');
        expect(envelope.meta['page']).toBe(1);
        expect(envelope.meta['total']).toBe(1);
        done();
      },
      error: done.fail,
    });
  });

  it('should return undefined for HTTP 204 No Content per RFC 7231', (done) => {
    const mockRequest = {
      headers: {},
    };
    const mockResponse = {
      statusCode: 204,
    };

    const mockExecutionContext = {
      getType: () => 'http',
      switchToHttp: () => ({
        getRequest: () => mockRequest,
        getResponse: () => mockResponse,
      }),
    } as unknown as ExecutionContext;

    const mockCallHandler: CallHandler = {
      handle: () => of(null),
    };

    interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
      next: (result) => {
        expect(result).toBeUndefined();
        done();
      },
      error: done.fail,
    });
  });

  it('should handle null data for standard 200 responses gracefully', (done) => {
    const mockRequest = {
      headers: {},
    };
    const mockResponse = {
      statusCode: 200,
    };

    const mockExecutionContext = {
      getType: () => 'http',
      switchToHttp: () => ({
        getRequest: () => mockRequest,
        getResponse: () => mockResponse,
      }),
    } as unknown as ExecutionContext;

    const mockCallHandler: CallHandler = {
      handle: () => of(null),
    };

    interceptor.intercept(mockExecutionContext, mockCallHandler).subscribe({
      next: (result) => {
        const envelope = result as ApiResponseEnvelope<null>;
        expect(envelope.success).toBe(true);
        expect(envelope.statusCode).toBe(200);
        expect(envelope.data).toBeNull();
        expect(envelope.meta.traceId).toBe('unknown-trace-id');
        done();
      },
      error: done.fail,
    });
  });
});
