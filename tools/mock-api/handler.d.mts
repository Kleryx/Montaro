export interface MockRequest {
  method: string;
  pathname: string;
  search?: string;
  origin: string;
  signedIn?: boolean;
}

export interface MockResponse {
  status: number;
  body: unknown;
  contentType?: string;
}

export function handle(request: MockRequest): MockResponse;
