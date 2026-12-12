import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTestIcons } from '../../../../testing/shipments';
import { HistoryEntry } from '../../shipment-history';
import { TrackingHistory } from './tracking-history';

describe('TrackingHistory', () => {
  let fixture: ComponentFixture<TrackingHistory>;
  let el: HTMLElement;

  // Local-time values so the expected text does not depend on the machine's timezone.
  const now = new Date(2026, 11, 9, 13, 12);
  const at = (day: number, hour: number, minute: number) =>
    new Date(2026, 11, day, hour, minute).toISOString();

  async function render(entries: HistoryEntry[]) {
    TestBed.configureTestingModule({
      imports: [TrackingHistory],
      providers: [provideTestIcons()],
    });
    fixture = TestBed.createComponent(TrackingHistory);
    fixture.componentRef.setInput('entries', entries);
    fixture.componentRef.setInput('now', now);
    el = fixture.nativeElement;
    await fixture.whenStable();
  }

  const items = () => Array.from(el.querySelectorAll('li'));
  const text = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();

  const entries: HistoryEntry[] = [
    {
      key: 'created',
      status: 'CREATED',
      location: '',
      occurredAt: at(6, 10, 14),
    },
    {
      key: 'e1',
      status: 'PICKED_UP',
      location: 'Tiranë, AL',
      occurredAt: at(6, 15, 40),
    },
    {
      key: 'e2',
      status: 'EXCEPTION',
      location: 'München, DE',
      occurredAt: at(9, 12, 40),
    },
  ];

  it('counts the events and says they are oldest first', async () => {
    await render(entries);

    expect(text(el.querySelector('header p'))).toBe('3 events · oldest first');
  });

  it('uses the singular for one event', async () => {
    await render(entries.slice(0, 1));

    expect(text(el.querySelector('header p'))).toBe('1 event · oldest first');
  });

  it('lists the events in the order given, with status, place and time', async () => {
    await render(entries);

    expect(items().map((li) => text(li.querySelector('.status')))).toEqual([
      'Created',
      'Picked up',
      'Exception',
    ]);
    expect(text(items()[1].querySelector('.location'))).toBe('Tiranë, AL');
    expect(text(items()[1].querySelector('time'))).toBe(
      '06 Dec 2026, 15:40 · 3 d ago',
    );
    expect(text(items()[2].querySelector('time'))).toBe(
      '09 Dec 2026, 12:40 · 32 min ago',
    );
  });

  it('leaves the place out when an event has none', async () => {
    await render(entries);

    expect(items()[0].querySelector('.location')).toBeNull();
  });

  it('highlights exceptions only', async () => {
    await render(entries);

    expect(items().map((li) => li.classList.contains('exception'))).toEqual([
      false,
      false,
      true,
    ]);
  });
  it('marks no entry as new unless told to', async () => {
    await render(entries);

    expect(el.querySelector('.badge')).toBeNull();
  });

  it('puts a "New" badge on the entries that just arrived', async () => {
    await render(entries);
    fixture.componentRef.setInput('newKeys', new Set(['e2']));
    await fixture.whenStable();

    const marked = items().filter((li) => li.classList.contains('new'));
    expect(marked).toHaveLength(1);
    expect(text(marked[0].querySelector('.status'))).toBe('Exception New');
  });

  it('promises automatic updates only when it is live', async () => {
    await render(entries);
    expect(el.querySelector('.hint')).toBeNull();

    fixture.componentRef.setInput('live', true);
    await fixture.whenStable();

    expect(text(el.querySelector('.hint'))).toBe(
      'New events appear here automatically.',
    );
  });
});
