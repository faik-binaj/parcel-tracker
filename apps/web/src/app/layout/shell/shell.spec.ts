import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { AuthService } from '../../core/auth/auth';
import { CreateShipmentDialog } from '../../features/shipments/create-shipment-dialog';
import { provideTestIcons, shipment } from '../../testing/shipments';
import { CONFIRMATION_MS, Shell } from './shell';

describe('Shell', () => {
  let fixture: ComponentFixture<Shell>;
  let el: HTMLElement;
  let httpMock: HttpTestingController;
  let navigate: jest.SpyInstance;
  let dialog: CreateShipmentDialog;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [Shell],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideTestIcons(),
        // 0 keeps the confirmation on screen, so these tests never race its timer.
        { provide: CONFIRMATION_MS, useValue: 0 },
      ],
    });
    TestBed.inject(AuthService).login('key_shop_a_dev', {
      id: '1',
      name: 'shop-a',
      created_at: '2026-12-01T10:00:00Z',
    });
    navigate = jest
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    httpMock = TestBed.inject(HttpTestingController);
    dialog = TestBed.inject(CreateShipmentDialog);
    dialog.reset();
    fixture = TestBed.createComponent(Shell);
    el = fixture.nativeElement;
    await fixture.whenStable();
  });

  afterEach(() => httpMock.verify());

  const buttonWith = (label: string) =>
    Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(label),
    ) as HTMLButtonElement;
  const modal = () => el.querySelector('app-create-shipment-modal');
  const toast = () => el.querySelector('ui-toast');

  it('shows the top bar for the signed-in shop and a place for the page', () => {
    expect(el.querySelector('app-top-bar')?.textContent).toContain('Shop A');
    expect(el.querySelector('router-outlet')).not.toBeNull();
  });

  it.each(['Log out', 'Switch shop'])(
    '"%s" signs out and goes to the login page',
    (label) => {
      buttonWith(label).click();

      expect(TestBed.inject(AuthService).isAuthenticated()).toBe(false);
      expect(navigate).toHaveBeenCalledWith(['/login']);
    },
  );

  describe('new shipment form', () => {
    it('is closed until "New shipment" is clicked', () => {
      expect(modal()).toBeNull();
    });

    it('"New shipment" opens the form for the signed-in shop', async () => {
      buttonWith('New shipment').click();
      await fixture.whenStable();

      expect(modal()?.textContent).toContain(
        'For Shop A. All fields are required.',
      );
    });

    it('opens when a page asks for it, e.g. from an empty list', async () => {
      dialog.open();
      await fixture.whenStable();

      expect(modal()).not.toBeNull();
    });

    it('cancelling closes it, and reopening starts with an empty form', async () => {
      buttonWith('New shipment').click();
      await fixture.whenStable();
      const name = el.querySelector(
        '#shipment-recipientName',
      ) as HTMLInputElement;
      name.value = 'Lena';
      name.dispatchEvent(new Event('input'));

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await fixture.whenStable();
      expect(modal()).toBeNull();

      buttonWith('New shipment').click();
      await fixture.whenStable();
      expect(
        (el.querySelector('#shipment-recipientName') as HTMLInputElement).value,
      ).toBe('');
    });
  });

  describe('after a shipment is created', () => {
    let writeText: jest.Mock;
    const created = shipment(999, { tracking_number: 'PT-100234' });

    beforeEach(async () => {
      writeText = jest.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText },
        configurable: true,
      });

      buttonWith('New shipment').click();
      await fixture.whenStable();
      const set = (id: string, value: string, event = 'input') => {
        const input = el.querySelector(`#shipment-${id}`) as HTMLInputElement;
        input.value = value;
        input.dispatchEvent(new Event(event));
      };
      set('recipientName', 'Lena Hoffmann');
      set('street', 'Leopoldstraße 42');
      set('postalCode', '80802');
      set('city', 'München');
      set('country', 'DE', 'change');
      set('weightKg', '2.4');
      (el.querySelector('form') as HTMLFormElement).dispatchEvent(
        new Event('submit', { cancelable: true }),
      );
      httpMock
        .expectOne((r) => r.method === 'POST' && r.url === '/api/shipments')
        .flush({ shipment: created });
      await fixture.whenStable();
    });

    it('closes the form and opens the new shipment’s page', () => {
      expect(modal()).toBeNull();
      expect(navigate).toHaveBeenCalledWith(['/shipments', created.id]);
    });

    it('confirms with the tracking number', () => {
      expect(toast()?.textContent).toContain('Shipment created');
      expect(toast()?.textContent).toContain('PT-100234');
    });

    it('Copy puts the tracking number on the clipboard', async () => {
      (toast()?.querySelector('.copy') as HTMLElement).click();
      await fixture.whenStable();

      expect(writeText).toHaveBeenCalledWith('PT-100234');
      expect(toast()?.querySelector('.copy')?.textContent).toContain('Copied');
    });

    it('opening the form again removes the old confirmation', async () => {
      buttonWith('New shipment').click();
      await fixture.whenStable();

      expect(modal()).not.toBeNull();
      expect(toast()).toBeNull();
    });

    it('the confirmation can be dismissed', async () => {
      (
        toast()?.querySelector('button[aria-label="Dismiss"]') as HTMLElement
      ).click();
      await fixture.whenStable();

      expect(toast()).toBeNull();
    });

    // Otherwise the next shop to sign in would be shown this shop's tracking number.
    it('is forgotten when the signed-in area is left', () => {
      fixture.destroy();

      expect(dialog.created()).toBeNull();
    });
  });
});

describe('Shell: how long the confirmation stays', () => {
  let fixture: ComponentFixture<Shell>;
  let dialog: CreateShipmentDialog;

  beforeEach(() => {
    jest.useFakeTimers();
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [Shell],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideTestIcons(),
      ],
    });
    dialog = TestBed.inject(CreateShipmentDialog);
    dialog.reset();
    fixture = TestBed.createComponent(Shell);
    // Fake timers stall whenStable() in zoneless tests, so changes are flushed by hand here.
    fixture.detectChanges();
  });

  afterEach(() => jest.useRealTimers());

  const toast = () => fixture.nativeElement.querySelector('ui-toast');

  it('goes away by itself after half a second', () => {
    dialog.confirm(shipment(999, { tracking_number: 'PT-100234' }));
    fixture.detectChanges();
    expect(toast()?.textContent).toContain('PT-100234');

    jest.advanceTimersByTime(499);
    fixture.detectChanges();
    expect(toast()).not.toBeNull();

    jest.advanceTimersByTime(1);
    fixture.detectChanges();
    expect(toast()).toBeNull();
    expect(dialog.created()).toBeNull();
  });

  it('a second confirmation gets its own full time', () => {
    dialog.confirm(shipment(1, { tracking_number: 'PT-100001' }));
    fixture.detectChanges();
    jest.advanceTimersByTime(400);

    // Opening the form removes the first confirmation; creating again shows a new one.
    dialog.open();
    fixture.detectChanges();
    dialog.confirm(shipment(2, { tracking_number: 'PT-100002' }));
    fixture.detectChanges();

    jest.advanceTimersByTime(400);
    fixture.detectChanges();
    expect(toast()?.textContent).toContain('PT-100002');

    jest.advanceTimersByTime(100);
    fixture.detectChanges();
    expect(toast()).toBeNull();
  });
});
