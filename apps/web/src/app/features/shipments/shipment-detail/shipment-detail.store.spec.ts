import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { detail } from '../../../testing/shipments';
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
