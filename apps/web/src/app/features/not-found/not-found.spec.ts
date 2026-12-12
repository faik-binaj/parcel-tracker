import { Location } from '@angular/common';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { appRoutes } from '../../app.routes';
import { AuthService } from '../../core/auth/auth';
import { provideTestIcons } from '../../testing/shipments';
import { NotFound } from './not-found';

describe('NotFound', () => {
  let fixture: ComponentFixture<NotFound>;
  let el: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [NotFound],
      providers: [provideRouter([]), provideTestIcons()],
    });
    fixture = TestBed.createComponent(NotFound);
    el = fixture.nativeElement;
    await fixture.whenStable();
  });

  const text = (selector: string) =>
    el.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();

  it('says the page was not found, and that nothing is lost', () => {
    expect(text('.code')).toBe('Error 404');
    expect(text('h1')).toBe('Page not found');
    expect(text('.message')).toBe(
      'This page doesn’t exist or has moved. Your shipments are still where you left them.',
    );
  });

  it('offers the way back to the shipments', () => {
    const link = el.querySelector('a.action') as HTMLAnchorElement;

    expect(link.textContent?.trim()).toBe('Go to shipments');
    expect(link.getAttribute('href')).toBe('/shipments');
  });
});

describe('unknown URLs', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(appRoutes),
        provideTestIcons(),
      ],
    });
  });

  const signIn = () =>
    TestBed.inject(AuthService).login('key_shop_a_dev', {
      id: '1',
      name: 'shop-a',
      created_at: '2026-12-01T10:00:00Z',
    });

  it('show the not-found page inside the shell, and keep the address', async () => {
    signIn();

    const harness = await RouterTestingHarness.create('/no/such/page');

    const el: HTMLElement = harness.routeNativeElement as HTMLElement;
    expect(el.querySelector('app-not-found h1')?.textContent).toBe(
      'Page not found',
    );
    expect(el.querySelector('app-top-bar')).not.toBeNull();
    expect(TestBed.inject(Location).path()).toBe('/no/such/page');
  });

  it('send a signed-out user to the login page first', async () => {
    await RouterTestingHarness.create('/no/such/page');

    expect(TestBed.inject(Router).url).toBe('/login');
  });
});
