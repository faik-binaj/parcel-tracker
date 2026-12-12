import { TestBed } from '@angular/core/testing';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Router } from '@angular/router';
import { ShipmentsApi } from './shipments-api';
import { AuthService } from '../auth/auth';
import { authInterceptor } from '../auth/auth-interceptor';
import { ShipmentResponse } from '../models/shipment';

describe('ShipmentsApi', () => {
  let api: ShipmentsApi;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: Router, useValue: { navigate: jest.fn() } },
      ],
    });
    api = TestBed.inject(ShipmentsApi);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpMock.verify());

  it('create POSTs the body to /api/shipments with the signed-in shop’s key', () => {
    TestBed.inject(AuthService).login('key_shop_a_dev', {
      id: '1',
      name: 'shop-a',
      created_at: '2026-12-01T10:00:00Z',
    });
    const body = {
      recipient_name: 'Lena Hoffmann',
      address: 'Leopoldstraße 42\n80802 München\nGermany',
      weight_kg: 2.4,
    };
    const response: ShipmentResponse = {
      shipment: {
        id: '8b1f6c2e-5a4d-4c3b-9e2f-1a0b9c8d7e6f',
        tracking_number: 'PT-100234',
        status: 'CREATED',
        status_occurred_at: '2026-12-12T10:00:00Z',
        created_at: '2026-12-12T10:00:00Z',
        ...body,
      },
    };
    let result: ShipmentResponse | undefined;

    api.create(body).subscribe((r) => (result = r));

    const req = httpMock.expectOne('/api/shipments');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual(body);
    // The key comes from the interceptor: the service never handles it.
    expect(req.request.headers.get('Authorization')).toBe(
      'Bearer key_shop_a_dev',
    );
    req.flush(response);
    expect(result).toEqual(response);
  });

  describe('list', () => {
    const empty = {
      shipments: [],
      metadata: {
        current_page: 1,
        page_size: 20,
        first_page: 1,
        last_page: 1,
        total_records: 0,
      },
    };
    const listRequest = () =>
      httpMock.expectOne(
        (r) => r.method === 'GET' && r.url === '/api/shipments',
      );

    it('sends only the paging parameters when no filter is set', () => {
      api.list({ statuses: [], search: '', page: 1, pageSize: 20 }).subscribe();

      const req = listRequest();
      expect(req.request.params.keys().sort()).toEqual(['page', 'page_size']);
      expect(req.request.params.get('page')).toBe('1');
      expect(req.request.params.get('page_size')).toBe('20');
      req.flush(empty);
    });

    it('sends the search and the statuses, comma-separated', () => {
      api
        .list({
          statuses: ['IN_TRANSIT', 'EXCEPTION'],
          search: 'PT-10',
          page: 3,
          pageSize: 20,
        })
        .subscribe();

      const req = listRequest();
      expect(req.request.params.get('status')).toBe('IN_TRANSIT,EXCEPTION');
      expect(req.request.params.get('search')).toBe('PT-10');
      expect(req.request.params.get('page')).toBe('3');
      req.flush(empty);
    });

    it('returns the shipments and metadata as the API sent them', () => {
      let result: unknown;

      api
        .list({ statuses: [], search: '', page: 1, pageSize: 20 })
        .subscribe((r) => (result = r));
      listRequest().flush(empty);

      expect(result).toEqual(empty);
    });
  });

  describe('get', () => {
    it('GETs /api/shipments/{id} and returns the shipment with its events', () => {
      const response = {
        shipment: {
          id: '8b1f6c2e-5a4d-4c3b-9e2f-1a0b9c8d7e6f',
          tracking_number: 'PT-100234',
          recipient_name: 'Lena Hoffmann',
          address: 'Leopoldstraße 42',
          weight_kg: 2.4,
          status: 'CREATED',
          status_occurred_at: '2026-12-12T10:00:00Z',
          created_at: '2026-12-12T10:00:00Z',
          events: [],
        },
      };
      let result: unknown;

      api
        .get('8b1f6c2e-5a4d-4c3b-9e2f-1a0b9c8d7e6f')
        .subscribe((r) => (result = r));

      const req = httpMock.expectOne(
        '/api/shipments/8b1f6c2e-5a4d-4c3b-9e2f-1a0b9c8d7e6f',
      );
      expect(req.request.method).toBe('GET');
      req.flush(response);
      expect(result).toEqual(response);
    });

    it('encodes the id so it cannot change the path', () => {
      api.get('a/b?c').subscribe();

      httpMock.expectOne('/api/shipments/a%2Fb%3Fc').flush({});
    });
  });
});
