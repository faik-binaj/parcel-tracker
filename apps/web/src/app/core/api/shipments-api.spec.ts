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
});
