import { TestBed } from '@angular/core/testing';
import {
  HttpClient,
  HttpErrorResponse,
  provideHttpClient,
  withInterceptors,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { authInterceptor } from './auth-interceptor';
import { AuthService } from './auth';
import { User } from '../models/user';

const shopA: User = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'shop-a',
  created_at: '2026-12-01T10:00:00Z',
};

describe('authInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let auth: AuthService;
  let navigate: jest.Mock;

  beforeEach(() => {
    localStorage.clear();
    navigate = jest.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate } },
      ],
    });
    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
  });

  afterEach(() => httpMock.verify());

  it('adds the stored key as a Bearer token', () => {
    auth.login('key_shop_a_dev', shopA);

    http.get('/api/shipments').subscribe();

    const req = httpMock.expectOne('/api/shipments');
    expect(req.request.headers.get('Authorization')).toBe(
      'Bearer key_shop_a_dev',
    );
    req.flush({});
  });

  it('sends no Authorization header when signed out', () => {
    http.get('/api/shipments').subscribe();

    const req = httpMock.expectOne('/api/shipments');
    expect(req.request.headers.has('Authorization')).toBe(false);
    req.flush({});
  });

  // The login page probes a candidate key while another shop may still be signed in.
  it('keeps an explicit Authorization header instead of the stored key', () => {
    auth.login('key_shop_a_dev', shopA);

    http
      .get('/api/me', { headers: { Authorization: 'Bearer candidate' } })
      .subscribe();

    const req = httpMock.expectOne('/api/me');
    expect(req.request.headers.get('Authorization')).toBe('Bearer candidate');
    req.flush({});
  });

  it('on 401 while signed in: logs out, redirects to login as expired, and rethrows', () => {
    auth.login('key_shop_a_dev', shopA);
    let error: HttpErrorResponse | undefined;

    http.get('/api/shipments').subscribe({ error: (e) => (error = e) });
    httpMock
      .expectOne('/api/shipments')
      .flush({ error: 'nope' }, { status: 401, statusText: 'Unauthorized' });

    expect(auth.isAuthenticated()).toBe(false);
    expect(navigate).toHaveBeenCalledWith(['/login'], {
      queryParams: { expired: 1 },
    });
    expect(error?.status).toBe(401);
  });

  it('on 401 while signed out: leaves it to the caller (the login probe)', () => {
    let error: HttpErrorResponse | undefined;

    http
      .get('/api/me', { headers: { Authorization: 'Bearer wrong' } })
      .subscribe({ error: (e) => (error = e) });
    httpMock
      .expectOne('/api/me')
      .flush({ error: 'nope' }, { status: 401, statusText: 'Unauthorized' });

    expect(navigate).not.toHaveBeenCalled();
    expect(error?.status).toBe(401);
  });

  it.each([400, 404, 500])(
    'a %i response does not end the session',
    (status) => {
      auth.login('key_shop_a_dev', shopA);
      let error: HttpErrorResponse | undefined;

      http.get('/api/shipments').subscribe({ error: (e) => (error = e) });
      httpMock
        .expectOne('/api/shipments')
        .flush({ error: 'x' }, { status, statusText: 'Error' });

      expect(auth.isAuthenticated()).toBe(true);
      expect(navigate).not.toHaveBeenCalled();
      expect(error?.status).toBe(status);
    },
  );
});
