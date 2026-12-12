import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import {
  ActivatedRoute,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { AuthService } from '../../../core/auth/auth';
import { detail, event, provideTestIcons } from '../../../testing/shipments';
import { ShipmentDetail } from './shipment-detail';
import { ShipmentDetailStore } from './shipment-detail.store';

describe('ShipmentDetail', () => {
  let fixture: ComponentFixture<ShipmentDetail>;
  let el: HTMLElement;
  let httpMock: HttpTestingController;
  let params: BehaviorSubject<ReturnType<typeof convertToParamMap>>;

  const ID = '8b1f6c2e-5a4d-4c3b-9e2f-1a0b9c8d7e6f';
  // Local-time values so the expected text does not depend on the machine's timezone.
  const at = (day: number, hour: number, minute: number) =>
    new Date(2026, 11, day, hour, minute).toISOString();

  const lena = detail({
    id: ID,
    tracking_number: 'PT-100234',
    recipient_name: 'Lena Hoffmann',
    address: 'Leopoldstraße 42\n80802 München\nGermany',
    weight_kg: 2.4,
    status: 'EXCEPTION',
    created_at: at(6, 10, 14),
    status_occurred_at: at(9, 13, 12),
    events: [
      event(1, 'PICKED_UP', at(6, 15, 40), 'Tiranë, AL'),
      event(2, 'IN_TRANSIT', at(7, 6, 22), 'Durrës port, AL'),
      event(3, 'OUT_FOR_DELIVERY', at(9, 8, 4), 'München, DE'),
      event(4, 'EXCEPTION', at(9, 13, 12), 'München, DE'),
    ],
  });

  beforeEach(() => {
    localStorage.clear();
    params = new BehaviorSubject(convertToParamMap({ id: ID }));
    TestBed.configureTestingModule({
      imports: [ShipmentDetail],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideTestIcons(),
        { provide: ActivatedRoute, useValue: { paramMap: params } },
      ],
    });
    TestBed.inject(AuthService).login('key_shop_a_dev', {
      id: '1',
      name: 'shop-a',
      created_at: '2026-12-01T10:00:00Z',
    });
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ShipmentDetail);
    el = fixture.nativeElement;
  });

  afterEach(() => httpMock.verify());

  const request = (id = ID) => httpMock.expectOne(`/api/shipments/${id}`);
  const text = (node: Element | null = el) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';

  async function open(shipment = lena): Promise<void> {
    await fixture.whenStable();
    request().flush({ shipment });
    await fixture.whenStable();
  }

  it('always offers a way back to the list', async () => {
    await fixture.whenStable();

    const back = el.querySelector('a.back') as HTMLAnchorElement;
    expect(text(back)).toBe('Shipments');
    expect(back.getAttribute('href')).toBe('/shipments');
    request().flush({ shipment: lena });
  });

  it('requests the shipment named in the URL and shows placeholders meanwhile', async () => {
    await fixture.whenStable();

    expect(el.querySelector('.loading')?.getAttribute('aria-busy')).toBe(
      'true',
    );
    expect(el.querySelectorAll('ui-skeleton').length).toBeGreaterThan(0);
    expect(el.querySelector('h1')).toBeNull();
    request().flush({ shipment: lena });
  });

  describe('with a shipment', () => {
    beforeEach(() => open());

    it('shows the tracking number and the current status', () => {
      expect(text(el.querySelector('h1'))).toBe('PT-100234');
      expect(text(el.querySelector('.current app-status-badge'))).toBe(
        'Exception',
      );
      expect(text(el.querySelector('.since'))).toMatch(
        /^Since 13:12 .* · München, DE$/,
      );
    });

    it('shows the progress with the exception on the stage that was reached', () => {
      const steps = Array.from(el.querySelectorAll('app-status-progress li'));

      expect(steps.map((li) => li.className)).toEqual([
        'done',
        'done',
        'done',
        'exception',
        'upcoming',
      ]);
    });

    it('shows the shipment details, with the address on separate lines', () => {
      const values = Array.from(el.querySelectorAll('dd')).map((dd) =>
        dd.textContent?.trim().replace(/[ \t]+/g, ' '),
      );

      expect(values[0]).toBe('Lena Hoffmann');
      expect(values[1]).toBe('Leopoldstraße 42\n80802 München\nGermany');
      expect(values[2]).toBe('2.4 kg');
      expect(values[3]).toContain('06 Dec 2026, 10:14');
      expect(values[4]).toContain('09 Dec 2026, 13:12');
    });

    it('shows the history oldest first, starting with the creation', () => {
      const statuses = Array.from(
        el.querySelectorAll('app-tracking-history .status'),
      ).map((s) => s.textContent?.trim());

      expect(statuses).toEqual([
        'Created',
        'Picked up',
        'In transit',
        'Out for delivery',
        'Exception',
      ]);
      expect(text(el.querySelector('app-tracking-history header p'))).toBe(
        '5 events · oldest first',
      );
    });

    it('copies the tracking number and confirms it', async () => {
      const writeText = jest.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText },
        configurable: true,
      });
      const copy = el.querySelector('button.copy') as HTMLButtonElement;
      expect(copy.getAttribute('aria-label')).toBe('Copy tracking number');

      copy.click();
      await fixture.whenStable();

      expect(writeText).toHaveBeenCalledWith('PT-100234');
      expect(copy.getAttribute('aria-label')).toBe('Tracking number copied');
    });
  });

  it('a shipment that was just created is waiting for pickup, with one history entry', async () => {
    await open(
      detail({
        id: ID,
        status: 'CREATED',
        created_at: at(9, 13, 12),
        status_occurred_at: at(9, 13, 12),
        events: [],
      }),
    );

    expect(text(el.querySelector('.since'))).toBe(
      'Waiting for the carrier to pick it up',
    );
    expect(
      Array.from(el.querySelectorAll('app-status-progress li')).map(
        (li) => li.className,
      ),
    ).toEqual(['current', 'upcoming', 'upcoming', 'upcoming', 'upcoming']);
    expect(text(el.querySelector('app-tracking-history header p'))).toBe(
      '1 event · oldest first',
    );
  });

  it('shows "not found" for a 404, naming the shop, with a way back', async () => {
    await fixture.whenStable();
    request().flush(
      { error: 'the requested resource could not be found' },
      { status: 404, statusText: 'Not Found' },
    );
    await fixture.whenStable();

    expect(text()).toContain('Shipment not found');
    expect(text()).toContain('We couldn’t find this shipment in Shop A.');
    const back = el.querySelector('a.back-button') as HTMLAnchorElement;
    expect(text(back)).toBe('Back to shipments');
    expect(back.getAttribute('href')).toBe('/shipments');
    expect(el.querySelector('h1')).toBeNull();
  });

  it('shows an error when the connection fails, and Retry loads the shipment', async () => {
    await fixture.whenStable();
    request().error(new ProgressEvent('error'));
    await fixture.whenStable();

    expect(text()).toContain('We couldn’t load this shipment');
    expect(text()).toContain(
      'The connection to the server failed. Try again in a moment.',
    );

    (
      Array.from(el.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Retry'),
      ) as HTMLButtonElement
    ).click();
    await fixture.whenStable();
    request().flush({ shipment: lena });
    await fixture.whenStable();

    expect(text(el.querySelector('h1'))).toBe('PT-100234');
  });

  it('does not blame the connection when the server answered with an error', async () => {
    await fixture.whenStable();
    request().flush({ error: 'boom' }, { status: 500, statusText: 'Error' });
    await fixture.whenStable();

    expect(text()).toContain('Something went wrong on our side.');
    expect(text()).not.toContain('connection to the server failed');
  });

  it('loads the other shipment when the URL changes to another id', async () => {
    await open();

    params.next(convertToParamMap({ id: 'other-id' }));
    await fixture.whenStable();
    expect(el.querySelector('.loading')).not.toBeNull();

    request('other-id').flush({
      shipment: detail({ id: 'other-id', tracking_number: 'PT-999999' }),
    });
    await fixture.whenStable();

    expect(text(el.querySelector('h1'))).toBe('PT-999999');
  });
  describe('live updates', () => {
    const indicator = () => text(el.querySelector('ui-live-indicator'));
    const refresh = () =>
      fixture.debugElement.injector.get(ShipmentDetailStore).refresh();

    const delivered = detail({
      ...lena,
      status: 'DELIVERED',
      status_occurred_at: at(9, 15, 30),
      events: [
        ...lena.events,
        event(5, 'DELIVERED', at(9, 15, 30), 'München, DE'),
      ],
    });

    it('says it is connecting while the shipment loads', async () => {
      await fixture.whenStable();

      expect(indicator()).toBe('Connecting to live updates…');
      request().flush({ shipment: lena });
    });

    it('says it is live once the shipment is shown', async () => {
      await open();

      expect(indicator()).toBe('Live · Updated just now');
    });

    it('shows a new status and marks the new event, without a skeleton in between', async () => {
      await open();

      refresh();
      await fixture.whenStable();
      expect(el.querySelector('.loading')).toBeNull();
      request().flush({ shipment: delivered });
      await fixture.whenStable();

      expect(text(el.querySelector('.current app-status-badge'))).toBe(
        'Delivered',
      );
      const fresh = el.querySelectorAll('app-tracking-history li.new');
      expect(fresh).toHaveLength(1);
      expect(text(fresh[0])).toContain('Delivered New');
    });

    it('keeps the shipment and says updates are paused when a refresh fails', async () => {
      await open();

      refresh();
      request().error(new ProgressEvent('error'));
      await fixture.whenStable();

      expect(text(el.querySelector('h1'))).toBe('PT-100234');
      expect(indicator()).toContain('Live updates paused');
      expect(el.querySelector('[role="alert"]')).toBeNull();
    });

    it('has no indicator on the not-found view', async () => {
      await fixture.whenStable();
      request().flush(
        { error: 'the requested resource could not be found' },
        { status: 404, statusText: 'Not Found' },
      );
      await fixture.whenStable();

      expect(el.querySelector('ui-live-indicator')).toBeNull();
    });
  });
});
