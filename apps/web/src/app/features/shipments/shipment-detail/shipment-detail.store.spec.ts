import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { POLL_INTERVAL_MS } from '../../../core/utils/polling';
import { detail, event } from '../../../testing/shipments';
import { ShipmentDetailStore } from './shipment-detail.store';

describe('ShipmentDetailStore', () => {
  let store: ShipmentDetailStore;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        ShipmentDetailStore,
      ],
    });
    store = TestBed.inject(ShipmentDetailStore);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  const request = (id: string) => httpMock.expectOne(`/api/shipments/${id}`);

  it('makes no request until it is asked to load', () => {
    expect(store.view()).toBe('loading');
    httpMock.expectNone(() => true);
  });

  it('loads the shipment and becomes ready', () => {
    store.load('abc');
    expect(store.view()).toBe('loading');

    request('abc').flush({
      shipment: detail({ tracking_number: 'PT-100234' }),
    });

    expect(store.view()).toBe('ready');
    expect(store.shipment()?.tracking_number).toBe('PT-100234');
  });

  it('a 404 is "not found", not an error', () => {
    store.load('abc');
    request('abc').flush(
      { error: 'the requested resource could not be found' },
      { status: 404, statusText: 'Not Found' },
    );

    expect(store.view()).toBe('not-found');
    expect(store.shipment()).toBeNull();
  });

  it('a server failure is an error', () => {
    store.load('abc');
    request('abc').flush(
      { error: 'boom' },
      { status: 500, statusText: 'Error' },
    );

    expect(store.view()).toBe('error');
    expect(store.offline()).toBe(false);
  });

  it('no answer at all is an error marked offline', () => {
    store.load('abc');
    request('abc').error(new ProgressEvent('error'));

    expect(store.view()).toBe('error');
    expect(store.offline()).toBe(true);
  });

  it('retry repeats the request for the same shipment', () => {
    store.load('abc');
    request('abc').error(new ProgressEvent('error'));

    store.retry();
    expect(store.view()).toBe('loading');

    request('abc').flush({ shipment: detail() });
    expect(store.view()).toBe('ready');
    expect(store.offline()).toBe(false);
  });

  it('loading another shipment cancels the one still in flight', () => {
    store.load('first');
    const stale = request('first');

    store.load('second');

    expect(stale.cancelled).toBe(true);
    request('second').flush({ shipment: detail({ tracking_number: 'PT-2' }) });
    expect(store.shipment()?.tracking_number).toBe('PT-2');
  });

  it('does not keep showing the previous shipment after a failed load', () => {
    store.load('first');
    request('first').flush({ shipment: detail() });

    store.load('second');
    request('second').flush({}, { status: 404, statusText: 'Not Found' });

    expect(store.shipment()).toBeNull();
  });
});

describe('ShipmentDetailStore live updates', () => {
  let store: ShipmentDetailStore;
  let httpMock: HttpTestingController;

  const created = detail({ status: 'CREATED', events: [] });
  const pickedUp = detail({
    status: 'PICKED_UP',
    events: [event(1, 'PICKED_UP', '2026-12-09T11:00:00Z', 'Tiranë')],
  });
  const inTransit = detail({
    status: 'IN_TRANSIT',
    events: [
      event(1, 'PICKED_UP', '2026-12-09T11:00:00Z', 'Tiranë'),
      event(2, 'IN_TRANSIT', '2026-12-09T12:00:00Z', 'Durrës port'),
    ],
  });

  function setup(pollMs = 0): void {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        ShipmentDetailStore,
        { provide: POLL_INTERVAL_MS, useValue: pollMs },
      ],
    });
    store = TestBed.inject(ShipmentDetailStore);
    httpMock = TestBed.inject(HttpTestingController);
  }

  afterEach(() => httpMock.verify());

  const request = () => httpMock.expectOne('/api/shipments/abc');

  function loaded(shipment = created): void {
    store.load('abc');
    request().flush({ shipment });
  }

  it('is "connecting" until the first answer, then "live"', () => {
    setup();
    store.load('abc');
    expect(store.live()).toBe('connecting');
    expect(store.updatedAt()).toBeNull();

    request().flush({ shipment: created });

    expect(store.live()).toBe('live');
    expect(store.updatedAt()).toBeInstanceOf(Date);
  });

  it('a refresh updates the shipment without going back to "loading"', () => {
    setup();
    loaded();

    store.refresh();
    expect(store.view()).toBe('ready');
    expect(store.shipment()?.status).toBe('CREATED');

    request().flush({ shipment: pickedUp });
    expect(store.view()).toBe('ready');
    expect(store.shipment()?.status).toBe('PICKED_UP');
  });

  it('marks the events that arrived with a refresh as new', () => {
    setup();
    loaded(pickedUp);
    expect(store.newEventIds().size).toBe(0);

    store.refresh();
    request().flush({ shipment: inTransit });

    expect([...store.newEventIds()]).toEqual(['e2']);
  });

  it('keeps the marks when a later refresh brings nothing new', () => {
    setup();
    loaded(pickedUp);
    store.refresh();
    request().flush({ shipment: inTransit });

    store.refresh();
    request().flush({ shipment: inTransit });

    expect([...store.newEventIds()]).toEqual(['e2']);
  });

  it('events present on the first load are not new', () => {
    setup();

    loaded(inTransit);

    expect(store.newEventIds().size).toBe(0);
  });

  it('opening another shipment clears the marks', () => {
    setup();
    loaded(pickedUp);
    store.refresh();
    request().flush({ shipment: inTransit });

    store.load('abc');
    request().flush({ shipment: inTransit });

    expect(store.newEventIds().size).toBe(0);
  });

  it('a failed refresh keeps the shipment on screen and pauses live updates', () => {
    setup();
    loaded(pickedUp);
    const updatedAt = store.updatedAt();

    store.refresh();
    request().error(new ProgressEvent('error'));

    expect(store.view()).toBe('ready');
    expect(store.shipment()?.status).toBe('PICKED_UP');
    expect(store.live()).toBe('paused');
    expect(store.updatedAt()).toBe(updatedAt);
  });

  it('goes back to "live" when a later refresh succeeds', () => {
    setup();
    loaded(pickedUp);
    store.refresh();
    request().flush('boom', { status: 500, statusText: 'Server Error' });
    expect(store.live()).toBe('paused');

    store.refresh();
    request().flush({ shipment: inTransit });

    expect(store.live()).toBe('live');
    expect(store.shipment()?.status).toBe('IN_TRANSIT');
  });

  it('a refresh that finds the shipment gone shows "not found"', () => {
    setup();
    loaded();

    store.refresh();
    request().flush(
      { error: 'the requested resource could not be found' },
      { status: 404, statusText: 'Not Found' },
    );

    expect(store.view()).toBe('not-found');
    expect(store.shipment()).toBeNull();
  });

  it('does not refresh while loading, after an error, or when not found', () => {
    setup();
    store.refresh();
    httpMock.expectNone(() => true);

    store.load('abc');
    store.refresh();
    request().flush('boom', { status: 500, statusText: 'Server Error' });
    expect(store.view()).toBe('error');

    store.refresh();
    httpMock.expectNone(() => true);
  });

  it('does not start a second refresh while one is still waiting', () => {
    setup();
    loaded();

    store.refresh();
    store.refresh();

    request().flush({ shipment: pickedUp });
  });

  it('a new load wins over a refresh that is still waiting', () => {
    setup();
    loaded(pickedUp);
    store.refresh();
    const stale = request();

    store.load('abc');
    expect(stale.cancelled).toBe(true);
    request().flush({ shipment: inTransit });

    expect(store.shipment()?.status).toBe('IN_TRANSIT');
    expect(store.newEventIds().size).toBe(0);
  });

  describe('on a timer', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('refreshes by itself every interval once a shipment is shown', () => {
      setup(5000);
      loaded();

      jest.advanceTimersByTime(4999);
      httpMock.expectNone(() => true);

      jest.advanceTimersByTime(1);
      request().flush({ shipment: pickedUp });
      expect(store.shipment()?.status).toBe('PICKED_UP');

      jest.advanceTimersByTime(5000);
      request().flush({ shipment: inTransit });
      expect(store.shipment()?.status).toBe('IN_TRANSIT');
    });

    it('stops when the page goes away', () => {
      setup(5000);
      loaded();

      TestBed.resetTestingModule();
      jest.advanceTimersByTime(20_000);

      httpMock.expectNone(() => true);
    });
  });
});
