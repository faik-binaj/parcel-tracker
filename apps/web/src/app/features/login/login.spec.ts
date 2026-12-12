import { ComponentFixture, TestBed } from '@angular/core/testing';
import { importProvidersFrom } from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { ActivatedRoute, Router, convertToParamMap } from '@angular/router';
import {
  ChevronRight,
  CircleX,
  Eye,
  EyeOff,
  Info,
  LucideAngularModule,
  Package,
  Store,
} from 'lucide-angular';
import { Login } from './login';
import { AuthService } from '../../core/auth/auth';
import { authInterceptor } from '../../core/auth/auth-interceptor';
import { MeResponse } from '../../core/models/user';

// Mirrors MIN_LOADING_MS in login.ts: the result is held back until this has elapsed.
const MIN_LOADING_MS = 650;

const shopAResponse: MeResponse = {
  user: {
    id: '11111111-1111-1111-1111-111111111111',
    name: 'shop-a',
    created_at: '2026-12-01T10:00:00Z',
  },
};

describe('Login', () => {
  let fixture: ComponentFixture<Login>;
  let el: HTMLElement;
  let httpMock: HttpTestingController;
  let auth: AuthService;
  let navigate: jest.Mock;

  async function setup(queryParams: Record<string, string> = {}) {
    navigate = jest.fn();
    TestBed.configureTestingModule({
      imports: [Login],
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        importProvidersFrom(
          LucideAngularModule.pick({
            Package,
            Store,
            ChevronRight,
            Eye,
            EyeOff,
            Info,
            CircleX,
          }),
        ),
        { provide: Router, useValue: { navigate } },
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: { queryParamMap: convertToParamMap(queryParams) },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(Login);
    el = fixture.nativeElement;
    httpMock = TestBed.inject(HttpTestingController);
    auth = TestBed.inject(AuthService);
    await render();
  }

  // Explicit change detection instead of whenStable(): the zoneless scheduler waits on
  // timers, which are faked here, so whenStable() would never resolve.
  async function render() {
    fixture.detectChanges();
  }

  async function finishMinimumDelay() {
    await jest.advanceTimersByTimeAsync(MIN_LOADING_MS);
    await render();
  }

  const shopButtons = () =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('button.shop'));
  const submitButton = () =>
    el.querySelector<HTMLButtonElement>(
      'ui-button button',
    ) as HTMLButtonElement;
  const errorText = () => el.querySelector('.error')?.textContent?.trim();

  async function typeKey(value: string) {
    const input = el.querySelector<HTMLInputElement>(
      '#apiKey',
    ) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await render();
  }

  async function submit() {
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(
      new Event('submit', { cancelable: true }),
    );
    await render();
  }

  beforeEach(() => {
    localStorage.clear();
    jest.useFakeTimers();
  });

  afterEach(() => {
    httpMock.verify();
    jest.useRealTimers();
  });

  it('shows both shops, the key field and the hint', async () => {
    await setup();

    expect(shopButtons().map((b) => b.textContent)).toEqual([
      expect.stringContaining('Shop A'),
      expect.stringContaining('Shop B'),
    ]);
    expect(el.querySelector('#apiKey')).not.toBeNull();
    expect(el.querySelector('.hint')?.textContent).toContain(
      'Your key decides which shop you sign in to.',
    );
    expect(el.querySelector('.banner')).toBeNull();
    expect(submitButton().textContent).toContain('Continue');
  });

  it('shows the session-expired banner when redirected with ?expired=1', async () => {
    await setup({ expired: '1' });

    expect(el.querySelector('.banner')?.textContent).toContain(
      'Your session expired. Sign in again to continue.',
    );
  });

  it('picking a shop checks its key, then signs in and opens the shipments', async () => {
    await setup();

    shopButtons()[0].click();
    await render();

    const req = httpMock.expectOne('/api/me');
    expect(req.request.headers.get('Authorization')).toBe(
      'Bearer key_shop_a_dev',
    );
    expect(submitButton().textContent).toContain('Checking key…');
    expect(submitButton().disabled).toBe(true);
    expect(shopButtons().every((b) => b.disabled)).toBe(true);
    expect(shopButtons()[0].textContent).toContain('Signing in…');
    expect(shopButtons()[1].textContent).not.toContain('Signing in…');

    req.flush(shopAResponse);
    await finishMinimumDelay();

    expect(auth.apiKey()).toBe('key_shop_a_dev');
    expect(auth.user()).toEqual(shopAResponse.user);
    expect(navigate).toHaveBeenCalledWith(['/shipments']);
  });

  it('holds the result for the minimum loading time, so the spinner does not flash', async () => {
    await setup();
    await typeKey('key_shop_a_dev');
    await submit();
    httpMock.expectOne('/api/me').flush(shopAResponse);

    await jest.advanceTimersByTimeAsync(MIN_LOADING_MS - 1);
    expect(navigate).not.toHaveBeenCalled();
    expect(auth.isAuthenticated()).toBe(false);

    await jest.advanceTimersByTimeAsync(1);
    expect(navigate).toHaveBeenCalledWith(['/shipments']);
  });

  it('a typed key is trimmed before it is checked', async () => {
    await setup();
    await typeKey('  key_shop_b_dev  ');
    await submit();

    const req = httpMock.expectOne('/api/me');
    expect(req.request.headers.get('Authorization')).toBe(
      'Bearer key_shop_b_dev',
    );
    req.flush(shopAResponse);
    await finishMinimumDelay();

    expect(auth.apiKey()).toBe('key_shop_b_dev');
  });

  it('a rejected key shows "Invalid API key" and does not sign in', async () => {
    await setup();
    await typeKey('wrong-key');
    await submit();

    httpMock
      .expectOne('/api/me')
      .flush({ error: 'nope' }, { status: 401, statusText: 'Unauthorized' });
    await finishMinimumDelay();

    expect(errorText()).toBe('Invalid API key. Check it and try again.');
    expect(el.querySelector('.pw--invalid')).not.toBeNull();
    expect(el.querySelector('.hint')).toBeNull();
    expect(auth.isAuthenticated()).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
    expect(submitButton().disabled).toBe(false);
    expect(submitButton().textContent).toContain('Continue');
  });

  // A 500 or a dropped connection says nothing about the key, so it must not be blamed.
  it.each([
    ['a server error', { status: 500, statusText: 'Server Error' }],
    ['no connection', { status: 0, statusText: 'Unknown Error' }],
  ])('%s shows a generic message, not "invalid key"', async (_name, opts) => {
    await setup();
    await typeKey('key_shop_a_dev');
    await submit();

    httpMock.expectOne('/api/me').flush(null, opts);
    await finishMinimumDelay();

    expect(errorText()).toBe('Something went wrong. Please try again.');
    expect(el.querySelector('.pw--invalid')).toBeNull();
    expect(auth.isAuthenticated()).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it.each(['', '   '])(
    'an empty key (%p) is rejected without calling the API',
    async (value) => {
      await setup();
      await typeKey(value);
      await submit();

      httpMock.expectNone('/api/me');
      expect(errorText()).toBe('Invalid API key. Check it and try again.');
    },
  );

  it('ignores a second attempt while one is in flight', async () => {
    await setup();
    await typeKey('key_shop_a_dev');
    await submit();
    await submit();

    const requests = httpMock.match('/api/me');
    expect(requests).toHaveLength(1);
    requests[0].flush(shopAResponse);
    await finishMinimumDelay();
  });

  it('a new attempt clears the previous error and the expired banner', async () => {
    await setup({ expired: '1' });
    await typeKey('wrong-key');
    await submit();
    httpMock
      .expectOne('/api/me')
      .flush({ error: 'nope' }, { status: 401, statusText: 'Unauthorized' });
    await finishMinimumDelay();
    expect(errorText()).toBeDefined();

    await typeKey('key_shop_a_dev');
    await submit();

    expect(errorText()).toBeUndefined();
    expect(el.querySelector('.banner')).toBeNull();
    httpMock.expectOne('/api/me').flush(shopAResponse);
    await finishMinimumDelay();
  });
});
