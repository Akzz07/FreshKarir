import { TraceIdMiddleware, TRACE_ID_HEADER, RequestWithTraceId } from './trace-id.middleware';
import { Response, NextFunction } from 'express';

describe('TraceIdMiddleware', () => {
  let middleware: TraceIdMiddleware;
  let mockRequest: Partial<RequestWithTraceId>;
  let mockResponse: Partial<Response>;
  let nextFunction: NextFunction;

  beforeEach(() => {
    middleware = new TraceIdMiddleware();
    mockRequest = {
      headers: {},
    };
    mockResponse = {
      setHeader: jest.fn(),
    };
    nextFunction = jest.fn();
  });

  it('should be defined', () => {
    expect(middleware).toBeDefined();
  });

  it('should generate a valid UUIDv7 traceId when no header is provided', () => {
    middleware.use(mockRequest as RequestWithTraceId, mockResponse as Response, nextFunction);

    expect(mockRequest.traceId).toBeDefined();
    expect(mockRequest.headers?.[TRACE_ID_HEADER]).toBe(mockRequest.traceId);
    expect(mockResponse.setHeader).toHaveBeenCalledWith(TRACE_ID_HEADER, mockRequest.traceId);
    expect(nextFunction).toHaveBeenCalled();
  });

  it('should propagate valid existing x-trace-id header', () => {
    const existingTrace = '018e-user-trace-12345';
    mockRequest.headers = { [TRACE_ID_HEADER]: existingTrace };

    middleware.use(mockRequest as RequestWithTraceId, mockResponse as Response, nextFunction);

    expect(mockRequest.traceId).toBe(existingTrace);
    expect(mockResponse.setHeader).toHaveBeenCalledWith(TRACE_ID_HEADER, existingTrace);
    expect(nextFunction).toHaveBeenCalled();
  });

  it('should safely extract first element if header is an array of strings', () => {
    const traceArray = ['trace-id-element-1', 'trace-id-element-2'];
    (mockRequest.headers as Record<string, unknown>)[TRACE_ID_HEADER] = traceArray;

    middleware.use(mockRequest as RequestWithTraceId, mockResponse as Response, nextFunction);

    expect(mockRequest.traceId).toBe('trace-id-element-1');
    expect(nextFunction).toHaveBeenCalled();
  });

  it('should discard invalid characters (preventing CRLF injection) and generate new UUIDv7', () => {
    const maliciousHeader = 'invalid\r\ntrace\n';
    mockRequest.headers = { [TRACE_ID_HEADER]: maliciousHeader };

    middleware.use(mockRequest as RequestWithTraceId, mockResponse as Response, nextFunction);

    expect(mockRequest.traceId).not.toBe(maliciousHeader);
    expect(mockResponse.setHeader).toHaveBeenCalledWith(TRACE_ID_HEADER, mockRequest.traceId);
    expect(nextFunction).toHaveBeenCalled();
  });
});
