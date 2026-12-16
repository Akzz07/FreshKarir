import { Injectable, NestMiddleware } from '@nestjs/common';
import { Request, Response, NextFunction } from 'express';
import { generateUuidV7 } from '../utils/uuidv7.util';

export const TRACE_ID_HEADER = 'x-trace-id';

export interface RequestWithTraceId extends Request {
  traceId?: string;
}

// Allowlist for incoming trace IDs: alphanumeric, dashes, underscores between 8 and 64 characters
// Prevents CRLF injection, header splitting, and log forging
const TRACE_ID_SAFE_REGEX = /^[a-zA-Z0-9-_]{8,64}$/;

@Injectable()
export class TraceIdMiddleware implements NestMiddleware {
  use(req: RequestWithTraceId, res: Response, next: NextFunction): void {
    const rawHeader = req.headers[TRACE_ID_HEADER] ?? req.headers['x-correlation-id'];

    // In Express, headers can be string | string[] | undefined
    const headerValue = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;

    let traceId: string;
    if (
      typeof headerValue === 'string' &&
      headerValue.trim().length > 0 &&
      TRACE_ID_SAFE_REGEX.test(headerValue.trim())
    ) {
      traceId = headerValue.trim();
    } else {
      traceId = generateUuidV7();
    }

    req.traceId = traceId;
    req.headers[TRACE_ID_HEADER] = traceId;
    res.setHeader(TRACE_ID_HEADER, traceId);

    next();
  }
}
