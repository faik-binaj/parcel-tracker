import { HttpErrorResponse } from '@angular/common/http';

export interface ApiError {
  // A sentence from the server, when it sent one.
  message: string | null;
  // Per-field messages from a 422, keyed by the API's field names.
  fields: Record<string, string>;
  // True when no response arrived at all (server down, offline).
  network: boolean;
}

// The API always answers errors as { "error": string | { field: message } }; anything else is a proxy or network failure.
export function parseApiError(err: unknown): ApiError {
  const result: ApiError = { message: null, fields: {}, network: false };
  if (!(err instanceof HttpErrorResponse)) {
    return result;
  }
  if (err.status === 0) {
    result.network = true;
    return result;
  }
  const body: unknown = err.error?.error;
  if (typeof body === 'string') {
    result.message = body;
  } else if (body && typeof body === 'object') {
    for (const [field, message] of Object.entries(body)) {
      if (typeof message === 'string') {
        result.fields[field] = message;
      }
    }
  }
  return result;
}
