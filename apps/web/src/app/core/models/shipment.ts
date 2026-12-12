export type ShipmentStatus =
  | 'CREATED'
  | 'PICKED_UP'
  | 'IN_TRANSIT'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'EXCEPTION';

export interface Shipment {
  id: string;
  tracking_number: string;
  recipient_name: string;
  address: string;
  weight_kg: number;
  status: ShipmentStatus;
  status_occurred_at: string;
  created_at: string;
}

export interface ShipmentResponse {
  shipment: Shipment;
}

export interface CreateShipmentRequest {
  recipient_name: string;
  address: string;
  weight_kg: number;
}

// Paging facts from the API; every field is always present, even for an empty list.
export interface Metadata {
  current_page: number;
  page_size: number;
  first_page: number;
  last_page: number;
  total_records: number;
}

export interface ShipmentListResponse {
  shipments: Shipment[];
  metadata: Metadata;
}

export interface ShipmentListQuery {
  // Empty means any status.
  statuses: ShipmentStatus[];
  search: string;
  page: number;
  pageSize: number;
}

// One carrier update. received_at differs from occurred_at because events can arrive late.
export interface ShipmentEvent {
  id: string;
  event_id: string;
  status: ShipmentStatus;
  location: string;
  occurred_at: string;
  received_at: string;
}

// A shipment with its history, oldest first.
export interface ShipmentDetail extends Shipment {
  events: ShipmentEvent[];
}

export interface ShipmentDetailResponse {
  shipment: ShipmentDetail;
}
