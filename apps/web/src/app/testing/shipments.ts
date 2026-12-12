import { importProvidersFrom } from '@angular/core';
import { LucideAngularModule } from 'lucide-angular';
import { APP_ICONS } from '../core/icons';
import {
  Shipment,
  ShipmentListResponse,
  ShipmentStatus,
} from '../core/models/shipment';

// Test-only helpers shared by the shipment specs.

export const provideTestIcons = () =>
  importProvidersFrom(LucideAngularModule.pick(APP_ICONS));

export function shipment(
  n: number,
  overrides: Partial<Shipment> = {},
): Shipment {
  return {
    id: `00000000-0000-0000-0000-${String(n).padStart(12, '0')}`,
    tracking_number: `PT-${100000 + n}`,
    recipient_name: `Recipient ${n}`,
    address: 'Leopoldstraße 42\n80802 München\nGermany',
    weight_kg: 2.4,
    status: 'CREATED' as ShipmentStatus,
    status_occurred_at: '2026-12-09T10:00:00Z',
    created_at: '2026-12-09T10:00:00Z',
    ...overrides,
  };
}

// A page of `count` shipments out of `total`, with the metadata the API would send.
export function listResponse(
  count: number,
  total = count,
  page = 1,
  pageSize = 20,
): ShipmentListResponse {
  return {
    shipments: Array.from({ length: count }, (_, i) => shipment(i + 1)),
    metadata: {
      current_page: page,
      page_size: pageSize,
      first_page: 1,
      last_page: Math.max(1, Math.ceil(total / pageSize)),
      total_records: total,
    },
  };
}
