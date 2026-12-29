export interface ApiSuccessResponse<T = unknown> {
  success: true;
  message: string;
  data?: T;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
  statusCode: number;
  stack?: string;
}

export interface HealthCheckResponse {
  success: true;
  message: string;
  environment: string;
}
