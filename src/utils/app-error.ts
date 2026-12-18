export interface ErrorDetail {
  path: string;
  message: string;
}

/** An expected failure that is safe to show to the API caller. */
export class AppError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly details?: ErrorDetail[],
  ) {
    super(message);
    this.name = 'AppError';
  }
}
