import { formatDate } from '@angular/common';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SHIPMENT_STATUSES } from '../../../../core/models/shipment-status';
import { provideTestIcons, shipment } from '../../../../testing/shipments';
import { ShipmentsTable } from './shipments-table';

describe('ShipmentsTable', () => {
  let fixture: ComponentFixture<ShipmentsTable>;
  let el: HTMLElement;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ShipmentsTable],
      providers: [provideRouter([]), provideTestIcons()],
    });
    fixture = TestBed.createComponent(ShipmentsTable);
    el = fixture.nativeElement;
  });

  const rows = () => Array.from(el.querySelectorAll('tbody tr'));
  const cells = (row: Element) =>
    Array.from(row.children).map((c) =>
      c.textContent?.replace(/\s+/g, ' ').trim(),
    );

  it('has the five column headings and an unlabelled actions column', async () => {
    await fixture.whenStable();

    expect(
      Array.from(el.querySelectorAll('thead th')).map((th) =>
        th.textContent?.trim(),
      ),
    ).toEqual([
      'Tracking number',
      'Recipient',
      'Status',
      'Created',
      'Last updated',
      'Actions',
    ]);
  });

  it('renders one row per shipment, in the order given', async () => {
    fixture.componentRef.setInput('shipments', [
      shipment(3),
      shipment(1),
      shipment(2),
    ]);
    await fixture.whenStable();

    expect(rows().map((r) => cells(r)[0])).toEqual([
      'PT-100003',
      'PT-100001',
      'PT-100002',
    ]);
  });

  it('shows the recipient, a one-line address, the status and both times', async () => {
    // Local-time values so the expected text does not depend on the machine's timezone.
    const created = new Date(2026, 11, 6, 10, 14);
    const updated = new Date(2026, 11, 9, 12, 40);
    fixture.componentRef.setInput('now', new Date(2026, 11, 9, 13, 12));
    fixture.componentRef.setInput('shipments', [
      shipment(1, {
        recipient_name: 'Lena Hoffmann',
        address: 'Leopoldstraße 42\n80802 München\nGermany',
        status: 'IN_TRANSIT',
        created_at: created.toISOString(),
        status_occurred_at: updated.toISOString(),
      }),
    ]);
    await fixture.whenStable();

    // Each cell stacks a main line over a smaller one.
    const lines = Array.from(rows()[0].children).map((cell) =>
      Array.from(cell.querySelectorAll('.primary, .secondary')).map((line) =>
        line.textContent?.trim(),
      ),
    );
    expect(cells(rows()[0])[0]).toBe('PT-100001');
    expect(lines[1]).toEqual([
      'Lena Hoffmann',
      'Leopoldstraße 42, 80802 München, Germany',
    ]);
    expect(cells(rows()[0])[2]).toBe('In transit');
    expect(lines[3]).toEqual(['06 Dec 2026', '10:14']);
    expect(lines[4]).toEqual([
      '32 min ago',
      formatDate(updated, 'dd MMM, HH:mm', 'en-US'),
    ]);
  });

  it('each row links to its shipment, from the tracking number and from a View button', async () => {
    fixture.componentRef.setInput('shipments', [shipment(7)]);
    await fixture.whenStable();

    const href = '/shipments/00000000-0000-0000-0000-000000000007';
    const tracking = rows()[0].querySelector(
      '.tracking a',
    ) as HTMLAnchorElement;
    const view = rows()[0].querySelector('a.view') as HTMLAnchorElement;
    expect(tracking.getAttribute('href')).toBe(href);
    expect(view.getAttribute('href')).toBe(href);
    expect(view.textContent?.trim()).toBe('View');
    // Twenty identical "View" links would be useless to a screen reader.
    expect(view.getAttribute('aria-label')).toBe('View shipment PT-100007');
  });

  it('shows a labelled badge for every status', async () => {
    fixture.componentRef.setInput(
      'shipments',
      SHIPMENT_STATUSES.map((status, i) => shipment(i + 1, { status })),
    );
    await fixture.whenStable();

    expect(rows().map((r) => cells(r)[2])).toEqual([
      'Created',
      'Picked up',
      'In transit',
      'Out for delivery',
      'Delivered',
      'Exception',
    ]);
  });

  it('while loading, keeps the headings and shows placeholder rows instead of data', async () => {
    fixture.componentRef.setInput('shipments', [shipment(1)]);
    fixture.componentRef.setInput('loading', true);
    await fixture.whenStable();

    expect(el.querySelector('table')?.getAttribute('aria-busy')).toBe('true');
    expect(el.querySelectorAll('thead th')).toHaveLength(6);
    expect(rows()).toHaveLength(10);
    expect(el.querySelectorAll('ui-skeleton').length).toBeGreaterThan(0);
    expect(el.textContent).not.toContain('PT-100001');
  });
  it('highlights the rows whose status just changed, and says so in words', async () => {
    fixture.componentRef.setInput('shipments', [shipment(1), shipment(2)]);
    fixture.componentRef.setInput('changedIds', new Set([shipment(2).id]));
    await fixture.whenStable();

    const [first, second] = rows();
    expect(first.classList).not.toContain('changed');
    expect(first.textContent).not.toContain('status changed');
    expect(second.classList).toContain('changed');
    expect(second.textContent).toContain('status changed');
  });
});
