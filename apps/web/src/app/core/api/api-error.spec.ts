import { HttpErrorResponse } from '@angular/common/http';
import { parseApiError } from './api-error';

describe('parseApiError', () => {
  it('reads a string error as the message', () => {
    const err = new HttpErrorResponse({
      status: 400,
      error: { error: 'body must not be empty' },
    });

    expect(parseApiError(err)).toEqual({
      message: 'body must not be empty',
      fields: {},
      network: false,
    });
  });

  it('reads an object error as per-field messages', () => {
    const err = new HttpErrorResponse({
      status: 422,
      error: { error: { weight_kg: 'must be greater than zero' } },
    });

    expect(parseApiError(err)).toEqual({
      message: null,
      fields: { weight_kg: 'must be greater than zero' },
      network: false,
    });
  });

  it('flags status 0 as a network failure', () => {
    const err = new HttpErrorResponse({
      status: 0,
      error: new ProgressEvent('error'),
    });

    expect(parseApiError(err).network).toBe(true);
  });

  it.each([
    ['an HTML error page', '<html>Bad Gateway</html>'],
    ['an empty body', null],
    ['an unexpected shape', { message: 'nope' }],
    ['non-string field values', { error: { weight_kg: 42 } }],
  ])('returns nothing usable for %s', (_name, body) => {
    const err = new HttpErrorResponse({ status: 502, error: body });

    expect(parseApiError(err)).toEqual({
      message: null,
      fields: {},
      network: false,
    });
  });

  it('returns nothing usable for a non-HTTP error', () => {
    expect(parseApiError(new Error('boom'))).toEqual({
      message: null,
      fields: {},
      network: false,
    });
  });
});
