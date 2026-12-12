import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable } from 'rxjs';
import {
  CreateShipmentRequest,
  ShipmentDetailResponse,
  ShipmentListQuery,
  ShipmentListResponse,
  ShipmentResponse,
} from '../models/shipment';

@Injectable({ providedIn: 'root' })
export class ShipmentsApi {
  private readonly http = inject(HttpClient);
  private readonly base = '/api/shipments';

  create(body: CreateShipmentRequest): Observable<ShipmentResponse> {
    return this.http.post<ShipmentResponse>(this.base, body);
  }

  // The API answers 404 for another shop's shipment exactly as for a missing one.
  get(id: string): Observable<ShipmentDetailResponse> {
    return this.http.get<ShipmentDetailResponse>(
      `${this.base}/${encodeURIComponent(id)}`,
    );
  }

  // Unset filters are left out of the URL: the API treats a missing parameter as "any".
  list(query: ShipmentListQuery): Observable<ShipmentListResponse> {
    let params = new HttpParams()
      .set('page', query.page)
      .set('page_size', query.pageSize);
    if (query.statuses.length > 0) {
      params = params.set('status', query.statuses.join(','));
    }
    if (query.search) {
      params = params.set('search', query.search);
    }
    return this.http.get<ShipmentListResponse>(this.base, { params });
  }
}
