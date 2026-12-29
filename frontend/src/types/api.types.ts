export interface HealthResponse {
  success: boolean;
  message: string;
  environment: string;
}

export interface ApiErrorPayload {
  success: false;
  message: string;
  statusCode: number;
}
