import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';
import { Response } from 'express';
import { RequestWithTraceId, TRACE_ID_HEADER } from '../middleware/trace-id.middleware';

export interface ApiResponseMeta {
  readonly timestamp: string;
  readonly traceId: string;
  readonly [key: string]: unknown;
}

export interface ApiResponseEnvelope<T> {
  readonly success: true;
  readonly statusCode: number;
  readonly message: string;
  readonly data: T;
  readonly meta: ApiResponseMeta;
}

@Injectable()
export class TransformInterceptor<T> implements NestInterceptor<
  T,
  ApiResponseEnvelope<T> | T | undefined
> {
  intercept(
    context: ExecutionContext,
    next: CallHandler<T>,
  ): Observable<ApiResponseEnvelope<T> | T | undefined> {
    // Protocol guard: only handle HTTP requests
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const httpContext = context.switchToHttp();
    const response = httpContext.getResponse<Response>();
    const request = httpContext.getRequest<RequestWithTraceId>();

    return next.handle().pipe(
      map((result: unknown): ApiResponseEnvelope<T> | T | undefined => {
        // RFC 7231: 204 No Content must not include a message-body
        const statusCode = response.statusCode ?? 200;
        if (statusCode === 204) {
          return undefined;
        }

        // If headers already sent (e.g. streaming, SSE, download) pass through unchanged
        if (response.headersSent) {
          return result as T;
        }

        const traceId =
          request.traceId ??
          (typeof request.headers[TRACE_ID_HEADER] === 'string'
            ? request.headers[TRACE_ID_HEADER]
            : 'unknown-trace-id');

        const timestamp = new Date().toISOString();

        // If controller explicitly returns structured data with custom message/meta
        if (
          result !== null &&
          typeof result === 'object' &&
          !Array.isArray(result) &&
          'data' in result
        ) {
          const typedResult = result as {
            message?: string;
            data: T;
            meta?: Record<string, unknown>;
          };

          return {
            success: true,
            statusCode,
            message: typedResult.message ?? 'Operation successful',
            data: typedResult.data,
            meta: {
              timestamp,
              traceId,
              ...(typedResult.meta ?? {}),
            },
          };
        }

        return {
          success: true,
          statusCode,
          message: 'Operation successful',
          data: (result ?? null) as T,
          meta: {
            timestamp,
            traceId,
          },
        };
      }),
    );
  }
}
