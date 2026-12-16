export type ApiHttpMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

export type ApiAuthScope = 'PUBLIC' | 'JWT' | 'ADMIN' | 'HMAC_WEBHOOK';

export type ApiModuleId =
  | 'health'
  | 'auth'
  | 'career-profile'
  | 'resumes'
  | 'cv-analysis'
  | 'job-analysis'
  | 'cover-letters'
  | 'applications'
  | 'credits'
  | 'billing'
  | 'ai'
  | 'admin';

export interface ApiFieldSpec {
  readonly name: string;
  readonly location: 'path' | 'query' | 'body' | 'header' | 'multipart';
  readonly type: string;
  readonly required: boolean;
  readonly description: string;
  readonly validation?: string;
}

export interface ApiEndpointDoc {
  readonly id: string;
  readonly module: ApiModuleId;
  readonly method: ApiHttpMethod;
  readonly path: string;
  readonly summary: string;
  readonly description: string;
  readonly auth: ApiAuthScope;
  readonly creditCost?: string;
  readonly rateLimit?: string;
  readonly statusCode: number;
  readonly fields?: readonly ApiFieldSpec[];
  readonly sampleRequest?: Record<string, unknown> | string;
  readonly sampleResponse?: unknown;
  readonly notes?: readonly string[];
}

export interface ApiModuleMeta {
  readonly id: ApiModuleId;
  readonly label: string;
  readonly basePath: string;
  readonly description: string;
}

