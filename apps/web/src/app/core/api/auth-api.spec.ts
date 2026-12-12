import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { AuthApi } from './auth-api';
import { MeResponse } from '../models/user';

describe('AuthApi', () => {
  let api: AuthApi;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    api = TestBed.inject(AuthApi);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('probes GET /api/me with the candidate key and returns the user', () => {
    const response: MeResponse = {
      user: { id: '1', name: 'shop-a', created_at: '2026-12-01T10:00:00Z' },
    };
    let result: MeResponse | undefined;

    api.me('candidate-key').subscribe((r) => (result = r));

    const req = httpMock.expectOne('/api/me');
    expect(req.request.method).toBe('GET');
    expect(req.request.headers.get('Authorization')).toBe(
      'Bearer candidate-key',
    );
    req.flush(response);
    expect(result).toEqual(response);
  });
});
