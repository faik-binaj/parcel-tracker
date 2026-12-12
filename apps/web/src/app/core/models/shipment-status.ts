import { ShipmentStatus } from './shipment';

export interface StatusMeta {
  label: string;
  // A registered lucide icon name.
  icon: string;
}

// In lifecycle order, which is also the order of the filter chips.
export const SHIPMENT_STATUSES: ShipmentStatus[] = [
  'CREATED',
  'PICKED_UP',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'EXCEPTION',
];

export const STATUS_META: Record<ShipmentStatus, StatusMeta> = {
  CREATED: { label: 'Created', icon: 'package' },
  PICKED_UP: { label: 'Picked up', icon: 'upload' },
  IN_TRANSIT: { label: 'In transit', icon: 'truck' },
  OUT_FOR_DELIVERY: { label: 'Out for delivery', icon: 'map-pin' },
  DELIVERED: { label: 'Delivered', icon: 'circle-check' },
  EXCEPTION: { label: 'Exception', icon: 'triangle-alert' },
};
