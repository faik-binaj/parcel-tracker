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
