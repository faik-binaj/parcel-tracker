import { detail, event } from '../../testing/shipments';
import { buildHistory, reachedStep, statusSince } from './shipment-history';

describe('buildHistory', () => {
  it('a shipment with no events has one entry: its creation', () => {
    const history = buildHistory(
      detail({ created_at: '2026-12-06T10:14:00Z', events: [] }),
    );

    expect(history).toEqual([
      {
        key: 'created',
        status: 'CREATED',
        location: '',
        occurredAt: '2026-12-06T10:14:00Z',
      },
    ]);
  });

  it('puts the creation before the carrier events, oldest first', () => {
    const history = buildHistory(
      detail({
        created_at: '2026-12-06T10:14:00Z',
        events: [
          event(1, 'PICKED_UP', '2026-12-06T15:40:00Z', 'Tiranë'),
          event(2, 'IN_TRANSIT', '2026-12-06T19:05:00Z', 'Durrës port'),
        ],
      }),
    );

    expect(history.map((h) => h.status)).toEqual([
      'CREATED',
      'PICKED_UP',
      'IN_TRANSIT',
    ]);
    expect(history[1]).toEqual({
      key: 'e1',
      status: 'PICKED_UP',
      location: 'Tiranë',
      occurredAt: '2026-12-06T15:40:00Z',
    });
  });

  it('does not add a second creation when the API already sent one', () => {
    const history = buildHistory(
      detail({
        events: [
          event(1, 'CREATED', '2026-12-06T10:14:00Z', 'Tiranë warehouse'),
        ],
      }),
    );

    expect(history).toHaveLength(1);
    expect(history[0].location).toBe('Tiranë warehouse');
  });

  it('orders by when things happened even if the events arrive unsorted', () => {
    const history = buildHistory(
      detail({
        created_at: '2026-12-06T10:00:00Z',
        events: [
          event(2, 'IN_TRANSIT', '2026-12-06T19:00:00Z'),
          event(1, 'PICKED_UP', '2026-12-06T15:00:00Z'),
        ],
      }),
    );

    expect(history.map((h) => h.status)).toEqual([
      'CREATED',
      'PICKED_UP',
      'IN_TRANSIT',
    ]);
  });

  it('keeps a creation sent by the API first even when a carrier clock is behind ours', () => {
    const history = buildHistory(
      detail({
        created_at: '2026-12-06T10:00:00Z',
        events: [
          event(1, 'PICKED_UP', '2026-12-06T09:59:58Z'),
          event(0, 'CREATED', '2026-12-06T10:00:00Z'),
          event(2, 'IN_TRANSIT', '2026-12-06T12:00:00Z'),
        ],
      }),
    );

    expect(history.map((h) => h.status)).toEqual([
      'CREATED',
      'PICKED_UP',
      'IN_TRANSIT',
    ]);
  });

  it('keeps the creation first even when a carrier clock is behind ours', () => {
    const history = buildHistory(
      detail({
        created_at: '2026-12-06T10:14:00Z',
        events: [event(1, 'PICKED_UP', '2026-12-06T10:10:00Z')],
      }),
    );

    expect(history.map((h) => h.status)).toEqual(['CREATED', 'PICKED_UP']);
  });
});

describe('reachedStep', () => {
  it('is the current status for a normal shipment', () => {
    expect(reachedStep(detail({ status: 'IN_TRANSIT' }))).toBe('IN_TRANSIT');
    expect(reachedStep(detail({ status: 'DELIVERED' }))).toBe('DELIVERED');
  });

  it('for an exception, is the last normal stage before it', () => {
    const shipment = detail({
      status: 'EXCEPTION',
      events: [
        event(1, 'PICKED_UP', '2026-12-06T15:00:00Z'),
        event(2, 'OUT_FOR_DELIVERY', '2026-12-09T08:04:00Z'),
        event(3, 'EXCEPTION', '2026-12-09T13:12:00Z'),
      ],
    });

    expect(reachedStep(shipment)).toBe('OUT_FOR_DELIVERY');
  });

  it('skips over earlier exceptions too', () => {
    const shipment = detail({
      status: 'EXCEPTION',
      events: [
        event(1, 'IN_TRANSIT', '2026-12-07T06:00:00Z'),
        event(2, 'EXCEPTION', '2026-12-07T08:00:00Z'),
        event(3, 'EXCEPTION', '2026-12-07T09:00:00Z'),
      ],
    });

    expect(reachedStep(shipment)).toBe('IN_TRANSIT');
  });

  it('is "Created" for an exception with nothing before it', () => {
    const shipment = detail({
      status: 'EXCEPTION',
      events: [event(1, 'EXCEPTION', '2026-12-07T08:00:00Z')],
    });

    expect(reachedStep(shipment)).toBe('CREATED');
  });
});

describe('statusSince', () => {
  // Local-time values keep "today" independent of the machine's timezone.
  const now = new Date(2026, 11, 9, 14, 0);
  const at = (day: number, hour: number, minute: number) =>
    new Date(2026, 11, day, hour, minute).toISOString();

  function since(
    status: 'IN_TRANSIT' | 'EXCEPTION' | 'CREATED',
    occurredAt: string,
    location = '',
  ): string {
    const shipment = detail({
      status,
      status_occurred_at: occurredAt,
      events:
        status === 'CREATED' ? [] : [event(1, status, occurredAt, location)],
    });
    return statusSince(shipment, buildHistory(shipment), now);
  }

  it('says a new shipment is waiting for the carrier', () => {
    expect(since('CREATED', at(9, 13, 12))).toBe(
      'Waiting for the carrier to pick it up',
    );
  });

  it('gives the time, "today" and the place', () => {
    expect(since('EXCEPTION', at(9, 13, 12), 'München')).toBe(
      'Since 13:12 today · München',
    );
  });

  it('says "yesterday" for the previous day', () => {
    expect(since('IN_TRANSIT', at(8, 19, 5), 'Bari hub')).toBe(
      'Since 19:05 yesterday · Bari hub',
    );
  });

  it('gives the date for anything older', () => {
    expect(since('IN_TRANSIT', at(3, 8, 41), 'Durrës')).toBe(
      'Since 08:41 on 03 Dec 2026 · Durrës',
    );
  });

  it('leaves the place out when the event has none', () => {
    expect(since('IN_TRANSIT', at(9, 13, 12))).toBe('Since 13:12 today');
  });

  it('uses the place of the newest event with the current status', () => {
    const shipment = detail({
      status: 'IN_TRANSIT',
      status_occurred_at: at(9, 11, 0),
      events: [
        event(1, 'IN_TRANSIT', at(8, 9, 0), 'Durrës port'),
        event(2, 'IN_TRANSIT', at(9, 11, 0), 'Bari hub'),
      ],
    });

    expect(statusSince(shipment, buildHistory(shipment), now)).toBe(
      'Since 11:00 today · Bari hub',
    );
  });
});
