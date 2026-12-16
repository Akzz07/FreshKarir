import { ArgumentsHost, BadRequestException, HttpException, HttpStatus } from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter';
import { TRACE_ID_HEADER } from '../middleware/trace-id.middleware';

describe('HttpExceptionFilter', () => {
  let filter: HttpExceptionFilter;
  let mockJson: jest.Mock;
  let mockStatus: jest.Mock;
  let mockResponse: { status: jest.Mock; json: jest.Mock };
  let mockRequest: {
    url: string;
    method: string;
    headers: Record<string, string>;
    traceId?: string;
  };
  let mockArgumentsHost: ArgumentsHost;

  beforeEach(() => {
    filter = new HttpExceptionFilter();
    mockJson = jest.fn();
    mockStatus = jest.fn().mockReturnValue({ json: mockJson });
    mockResponse = {
      status: mockStatus,
      json: mockJson,
    };
    mockRequest = {
      url: '/api/v1/resumes',
      method: 'POST',
      headers: { [TRACE_ID_HEADER]: '018e-error-trace' },
      traceId: '018e-error-trace',
    };
    mockArgumentsHost = {
      getType: () => 'http',
      switchToHttp: () => ({
        getResponse: () => mockResponse,
        getRequest: () => mockRequest,
      }),
    } as unknown as ArgumentsHost;
  });

  it('should be defined', () => {
    expect(filter).toBeDefined();
  });

  it('should standardize BadRequestException with validation errors into the contract envelope', () => {
    const validationErrors = ['email must be a valid email', 'password should not be empty'];
    const exception = new BadRequestException({
      statusCode: 400,
      error: 'Bad Request',
      message: validationErrors,
    });

    filter.catch(exception, mockArgumentsHost);

    expect(mockStatus).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(mockJson).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        statusCode: 400,
        error: 'Bad Request',
        message: 'Validation failed',
        errors: validationErrors,
        meta: expect.objectContaining({
          path: '/api/v1/resumes',
          traceId: '018e-error-trace',
        }),
      }),
    );
  });

  it('should standardize generic HttpException with string message', () => {
    const exception = new HttpException('Forbidden resource', HttpStatus.FORBIDDEN);

    filter.catch(exception, mockArgumentsHost);

    expect(mockStatus).toHaveBeenCalledWith(HttpStatus.FORBIDDEN);
    expect(mockJson).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        statusCode: 403,
        error: 'Http',
        message: 'Forbidden resource',
        errors: [],
        meta: expect.objectContaining({
          path: '/api/v1/resumes',
          traceId: '018e-error-trace',
        }),
      }),
    );
  });

  it('should handle unhandled Error with 500 status code', () => {
    const exception = new Error('Database connection timeout');

    filter.catch(exception, mockArgumentsHost);

    expect(mockStatus).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(mockJson).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        statusCode: 500,
        error: 'Error',
        meta: expect.objectContaining({
          path: '/api/v1/resumes',
          traceId: '018e-error-trace',
        }),
      }),
    );
  });
});
