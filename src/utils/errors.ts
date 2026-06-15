export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function badRequest(message: string, details?: unknown): AppError {
  return new AppError(400, 'BAD_REQUEST', message, details);
}

export function unauthorized(message = 'Authentication is required.', details?: unknown): AppError {
  return new AppError(401, 'UNAUTHORIZED', message, details);
}

export function forbidden(message = 'You do not have access to this resource.', details?: unknown): AppError {
  return new AppError(403, 'FORBIDDEN', message, details);
}

export function usageLimitExceeded(message: string, details?: unknown): AppError {
  return new AppError(402, 'USAGE_LIMIT_EXCEEDED', message, details);
}

export function notFound(message: string, details?: unknown): AppError {
  return new AppError(404, 'NOT_FOUND', message, details);
}

export function tooManyRequests(message: string, details?: unknown): AppError {
  return new AppError(429, 'RATE_LIMITED', message, details);
}

export function failedDependency(message: string, details?: unknown): AppError {
  return new AppError(424, 'FAILED_DEPENDENCY', message, details);
}
