import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { listResponse } from '../../../testing/shipments';
import { LIST_MIN_LOADING_MS, ShipmentListStore } from './shipment-list.store';

describe('ShipmentListStore', () => {
  let store: ShipmentListStore;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        ShipmentListStore,
        // No minimum loading time here, so answers apply as soon as they are flushed.
        { provide: LIST_MIN_LOADING_MS, useValue: 0 },
      ],
    });
    store = TestBed.inject(ShipmentListStore);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  const request = (): TestRequest =>
    httpMock.expectOne((r) => r.method === 'GET' && r.url === '/api/shipments');
  const param = (req: TestRequest, name: string) =>
    req.request.params.get(name);

  // Puts the store in the "ready" view with one full page out of `total`.
  function loaded(total = 137): void {
    store.load();
    request().flush(listResponse(20, total));
  }

  it('makes no request until it is asked to load', () => {
    expect(store.view()).toBe('loading');
    httpMock.expectNone(() => true);
  });

  it('loads the first page of 20 without filters', () => {
    store.load();

    const req = request();
    expect(param(req, 'page')).toBe('1');
    expect(param(req, 'page_size')).toBe('20');
    expect(req.request.params.has('status')).toBe(false);
    expect(req.request.params.has('search')).toBe(false);
    expect(store.view()).toBe('loading');

    req.flush(listResponse(20, 137));
    expect(store.view()).toBe('ready');
    expect(store.shipments()).toHaveLength(20);
    expect(store.total()).toBe(137);
  });

  describe('which view to show', () => {
    it('"empty" when the shop has no shipments at all', () => {
      store.load();
      request().flush(listResponse(0));

      expect(store.view()).toBe('empty');
      expect(store.hasFilters()).toBe(false);
    });

    it('"no-results" when filters are set and nothing matches', () => {
      store.setStatuses(['EXCEPTION']);
      request().flush(listResponse(0));

      expect(store.view()).toBe('no-results');
    });

    it('"error" when the server answers with a failure', () => {
      store.load();
      request().flush({ error: 'boom' }, { status: 500, statusText: 'Error' });

      expect(store.view()).toBe('error');
      expect(store.offline()).toBe(false);
    });

    it('"error" and offline when no answer arrives', () => {
      store.load();
      request().error(new ProgressEvent('error'));

      expect(store.view()).toBe('error');
      expect(store.offline()).toBe(true);
    });

    it('"loading" again while a new page is on its way', () => {
      loaded();

      store.goToPage(2);

      expect(store.view()).toBe('loading');
      request().flush(listResponse(20, 137, 2));
      expect(store.view()).toBe('ready');
    });
  });

  describe('filters', () => {
    it('setStatuses requests that status from page 1', () => {
      loaded();
      store.goToPage(4);
      request().flush(listResponse(20, 137, 4));

      store.setStatuses(['IN_TRANSIT']);

      const req = request();
      expect(param(req, 'status')).toBe('IN_TRANSIT');
      expect(param(req, 'page')).toBe('1');
      expect(store.page()).toBe(1);
      req.flush(listResponse(3));
    });

    it('several statuses are sent as one comma-separated parameter', () => {
      store.setStatuses(['IN_TRANSIT', 'EXCEPTION']);

      const req = request();
      expect(param(req, 'status')).toBe('IN_TRANSIT,EXCEPTION');
      expect(store.statuses()).toEqual(['IN_TRANSIT', 'EXCEPTION']);
      expect(store.hasFilters()).toBe(true);
      req.flush(listResponse(4));
    });

    it('deselecting every status removes the parameter', () => {
      store.setStatuses(['EXCEPTION']);
      request().flush(listResponse(1));

      store.setStatuses([]);

      const req = request();
      expect(req.request.params.has('status')).toBe(false);
      expect(store.hasFilters()).toBe(false);
      req.flush(listResponse(20, 137));
    });

    it('setSearch trims the term and requests it from page 1', () => {
      loaded();
      store.goToPage(2);
      request().flush(listResponse(20, 137, 2));

      store.setSearch('  PT-10  ');

      const req = request();
      expect(param(req, 'search')).toBe('PT-10');
      expect(param(req, 'page')).toBe('1');
      expect(store.search()).toBe('PT-10');
      req.flush(listResponse(1));
    });

    it('status and search are sent together', () => {
      store.setStatuses(['EXCEPTION']);
      request().flush(listResponse(2));

      store.setSearch('PT-A');

      const req = request();
      expect(param(req, 'status')).toBe('EXCEPTION');
      expect(param(req, 'search')).toBe('PT-A');
      req.flush(listResponse(1));
    });

    it('setting the same value again does not request anything', () => {
      store.setStatuses(['DELIVERED']);
      request().flush(listResponse(2));

      store.setStatuses(['DELIVERED']);
      store.setSearch('   ');

      httpMock.expectNone(() => true);
    });

    it('the same statuses in another order do not request anything', () => {
      store.setStatuses(['DELIVERED', 'EXCEPTION']);
      request().flush(listResponse(2));

      store.setStatuses(['EXCEPTION', 'DELIVERED']);

      httpMock.expectNone(() => true);
    });

    it('clearFilters removes both filters and reloads', () => {
      store.setStatuses(['EXCEPTION']);
      request().flush(listResponse(0));
      store.setSearch('PT-A-9X');
      request().flush(listResponse(0));

      store.clearFilters();

      const req = request();
      expect(req.request.params.has('status')).toBe(false);
      expect(req.request.params.has('search')).toBe(false);
      expect(store.hasFilters()).toBe(false);
      req.flush(listResponse(20, 137));
      expect(store.view()).toBe('ready');
    });

    it('clearFilters does nothing when no filter is set', () => {
      loaded();

      store.clearFilters();

      httpMock.expectNone(() => true);
    });
  });

  describe('paging', () => {
    it('goToPage requests that page and keeps the filters', () => {
      store.setStatuses(['DELIVERED']);
      request().flush(listResponse(20, 60));

      store.goToPage(3);

      const req = request();
      expect(param(req, 'page')).toBe('3');
      expect(param(req, 'status')).toBe('DELIVERED');
      req.flush(listResponse(20, 60, 3));
      expect(store.page()).toBe(3);
    });

    it('ignores the current page and pages below 1', () => {
      loaded();

      store.goToPage(1);
      store.goToPage(0);

      httpMock.expectNone(() => true);
    });

    // E.g. page 7 was open and the list shrank: show the real last page, not "no shipments yet".
    it('falls back to the last page when the requested page is past the end', () => {
      loaded();
      store.goToPage(7);
      request().flush({
        shipments: [],
        metadata: listResponse(0, 45, 7).metadata,
      });

      const retry = request();
      expect(param(retry, 'page')).toBe('3');
      retry.flush(listResponse(5, 45, 3));

      expect(store.page()).toBe(3);
      expect(store.view()).toBe('ready');
    });
  });

  it('load repeats the request for the current filters and page (Retry)', () => {
    store.setStatuses(['IN_TRANSIT']);
    request().flush({ error: 'boom' }, { status: 500, statusText: 'Error' });
    expect(store.view()).toBe('error');

    store.load();

    const req = request();
    expect(param(req, 'status')).toBe('IN_TRANSIT');
    req.flush(listResponse(4));
    expect(store.view()).toBe('ready');
  });

  // Fast filter changes: only the newest answer may fill the table.
  it('a newer request cancels the one still in flight', () => {
    store.setStatuses(['CREATED']);
    const stale = request();

    store.setStatuses(['DELIVERED']);

    expect(stale.cancelled).toBe(true);
    request().flush(listResponse(2));
    expect(store.shipments()).toHaveLength(2);
    expect(store.statuses()).toEqual(['DELIVERED']);
  });
});

describe('ShipmentListStore minimum loading time', () => {
  let store: ShipmentListStore;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    jest.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        ShipmentListStore,
      ],
    });
    store = TestBed.inject(ShipmentListStore);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    jest.useRealTimers();
  });

  const request = (): TestRequest =>
    httpMock.expectOne((r) => r.method === 'GET' && r.url === '/api/shipments');

  it('defaults to 400 ms', () => {
    expect(TestBed.inject(LIST_MIN_LOADING_MS)).toBe(400);
  });

  it('keeps showing "loading" for 400 ms when the answer arrives sooner', () => {
    store.load();
    request().flush(listResponse(3));

    jest.advanceTimersByTime(399);
    expect(store.view()).toBe('loading');

    jest.advanceTimersByTime(1);
    expect(store.view()).toBe('ready');
    expect(store.shipments()).toHaveLength(3);
  });

  it('sends the request immediately, not after the wait', () => {
    store.setStatuses(['EXCEPTION']);

    request().flush(listResponse(0));
    jest.advanceTimersByTime(400);
    expect(store.view()).toBe('no-results');
  });

  it('adds nothing when the answer itself takes longer than 400 ms', () => {
    store.load();
    const req = request();
    jest.advanceTimersByTime(900);
    expect(store.view()).toBe('loading');

    req.flush(listResponse(3));

    expect(store.view()).toBe('ready');
  });

  it('holds an error back for the same time, so Retry does not flash', () => {
    store.load();
    request().error(new ProgressEvent('error'));

    jest.advanceTimersByTime(399);
    expect(store.view()).toBe('loading');

    jest.advanceTimersByTime(1);
    expect(store.view()).toBe('error');
  });

  it('a filter change during the wait discards the earlier answer', () => {
    store.setStatuses(['CREATED']);
    request().flush(listResponse(5));
    jest.advanceTimersByTime(200);

    store.setStatuses(['DELIVERED']);
    request().flush(listResponse(2));
    jest.advanceTimersByTime(399);
    expect(store.view()).toBe('loading');

    jest.advanceTimersByTime(1);
    expect(store.shipments()).toHaveLength(2);
  });
});
