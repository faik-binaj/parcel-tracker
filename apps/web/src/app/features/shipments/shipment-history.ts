import { formatDate } from '@angular/common';
import { ShipmentDetail, ShipmentStatus } from '../../core/models/shipment';

// One line of the tracking history as shown on screen.
export interface HistoryEntry {
  key: string;
  status: ShipmentStatus;
  location: string;
  occurredAt: string;
}

// The stages a parcel moves through. EXCEPTION is not one: it can happen at any of them.
export const PROGRESS_STEPS: ShipmentStatus[] = [
  'CREATED',
  'PICKED_UP',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
];

/**
 * The shipment's history, oldest first. Carrier events only start at pickup, so the creation itself is
 * added as the first entry unless the API already sent one.
 */
export function buildHistory(shipment: ShipmentDetail): HistoryEntry[] {
  // The API already sorts events; sorting again keeps the order right if that ever changes.
  const entries: HistoryEntry[] = shipment.events
    .map((event) => ({
      key: event.id,
      status: event.status,
      location: event.location,
      occurredAt: event.occurred_at,
    }))
    .sort(
      (a, b) =>
        // Created is always first, whatever the clocks say: a carrier event cannot come before the shipment exists.
        Number(b.status === 'CREATED') - Number(a.status === 'CREATED') ||
        new Date(a.occurredAt).getTime() - new Date(b.occurredAt).getTime(),
    );
  // Shipments created before the API wrote this event itself have none, so it is added here.
  if (!entries.some((entry) => entry.status === 'CREATED')) {
    entries.unshift({
      key: 'created',
      status: 'CREATED',
      location: '',
      occurredAt: shipment.created_at,
    });
  }
  return entries;
}

/**
 * The stage the parcel is at. For an exception that is the last normal stage it reached,
 * so the progress bar can show where things went wrong.
 */
export function reachedStep(
  shipment: ShipmentDetail,
  history: HistoryEntry[] = buildHistory(shipment),
): ShipmentStatus {
  if (shipment.status !== 'EXCEPTION') {
    return shipment.status;
  }
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].status !== 'EXCEPTION') {
      return history[i].status;
    }
  }
  return 'CREATED';
}

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

// "Since 13:12 today · München": when and where the shipment got its current status.
export function statusSince(
  shipment: ShipmentDetail,
  history: HistoryEntry[],
  now: Date = new Date(),
): string {
  if (shipment.status === 'CREATED') {
    return 'Waiting for the carrier to pick it up';
  }
  const at = new Date(shipment.status_occurred_at);
  const days = Math.round((startOfDay(now) - startOfDay(at)) / 86_400_000);
  const day =
    days === 0
      ? 'today'
      : days === 1
        ? 'yesterday'
        : `on ${formatDate(at, 'dd MMM y', 'en-US')}`;
  const since = `Since ${formatDate(at, 'HH:mm', 'en-US')} ${day}`;
  // The newest entry with the current status is the event that set it.
  const location = [...history]
    .reverse()
    .find((entry) => entry.status === shipment.status)?.location;
  return location ? `${since} · ${location}` : since;
}
