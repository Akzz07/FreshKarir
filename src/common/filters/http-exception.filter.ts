import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';
import { RequestWithTraceId, TRACE_ID_HEADER } from '../middleware/trace-id.middleware';

export interface ApiErrorMeta {
  readonly timestamp: string;
  readonly path: string;
  readonly traceId: string;
}

export interface ApiErrorEnvelope {
  readonly success: false;
  readonly statusCode: number;
  readonly error: string;
  readonly message: string;
  readonly errors: readonly unknown[];
  readonly meta: ApiErrorMeta;
}

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    if (typeof host.getType === 'function' && host.getType() !== 'http') {
      return;
    }

    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<RequestWithTraceId>();

    if (response.headersSent) {
      this.logger.warn('Headers already sent, skipping HttpExceptionFilter execution');
      return;
    }

    const traceId =
      request.traceId ??
      (typeof request.headers[TRACE_ID_HEADER] === 'string'
        ? request.headers[TRACE_ID_HEADER]
        : 'unknown-trace-id');

    const timestamp = new Date().toISOString();

    // SECURITY: Only expose stack traces in local development or test environment
    const nodeEnv = process.env.NODE_ENV ?? 'development';
    const isLocalOrTest = nodeEnv === 'development' || nodeEnv === 'test';

    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let errorTitle = 'Internal Server Error';
    let message = 'An unexpected internal error occurred';
    let errors: unknown[] = [];

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      const exceptionResponse = exception.getResponse();

      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
        errorTitle = exception.name.replace(/Exception$/, '') || 'Error';
      } else if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
        const resObj = exceptionResponse as Record<string, unknown>;
        errorTitle =
          (resObj.error as string | undefined) ??
          exception.name.replace(/Exception$/, '') ??
          'Error';

        // Handles class-validator message array
        if (Array.isArray(resObj.message)) {
          message = 'Validation failed';
          errors = resObj.message;
        } else if (typeof resObj.message === 'string') {
          message = resObj.message;
        }

        if (Array.isArray(resObj.errors)) {
          errors = resObj.errors;
        }
      }
    } else if (exception instanceof Error) {
      if (isLocalOrTest) {
        message = exception.message;
        errors = [exception.stack].filter(Boolean);
      }
      errorTitle = exception.name || 'Error';
    }

    const errorPayload: ApiErrorEnvelope = {
      success: false,
      statusCode,
      error: errorTitle,
      message,
      errors,
      meta: {
        timestamp,
        path: request.url ?? 'unknown-path',
        traceId,
      },
    };

    if (statusCode >= 500) {
      const logDetails =
        exception instanceof Error
          ? exception.stack
          : typeof exception === 'object'
            ? JSON.stringify(exception)
            : String(exception);

      this.logger.error(
        `[${traceId}] ${request.method} ${request.url} - ${statusCode} - ${message}`,
        logDetails,
      );
    } else {
      this.logger.warn(
        `[${traceId}] ${request.method} ${request.url} - ${statusCode} - ${message}`,
      );
    }

    response.status(statusCode).json(errorPayload);
  }
}
