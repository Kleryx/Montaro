import { describe, expect, it } from 'vitest';

import { ApiError } from './api';
import { shouldRetry } from './query-client';

describe('shouldRetry', () => {
  it('nu reîncearcă erorile 4xx și reîncearcă o dată restul', () => {
    expect(shouldRetry(0, new ApiError('not_found', 404, 'x'))).toBe(false);
    expect(shouldRetry(0, new ApiError('network_error', 0, 'x'))).toBe(true);
    expect(shouldRetry(1, new ApiError('internal_error', 500, 'x'))).toBe(false);
  });
});
