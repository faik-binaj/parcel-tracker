import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { SearchInput } from '../../../../components/search-input/search-input';
import { ShipmentStatus } from '../../../../core/models/shipment';
import { provideTestIcons } from '../../../../testing/shipments';
import { ShipmentFilters } from './shipment-filters';

describe('ShipmentFilters', () => {
  let fixture: ComponentFixture<ShipmentFilters>;
  let el: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [ShipmentFilters],
      providers: [provideTestIcons()],
    });
    fixture = TestBed.createComponent(ShipmentFilters);
    el = fixture.nativeElement;
    await fixture.whenStable();
  });

  const statusButton = () =>
    el.querySelector('ui-multi-select .trigger') as HTMLButtonElement;
  const labels = () => Array.from(el.querySelectorAll('ui-multi-select label'));
  const box = (label: string) =>
    labels()
      .find((l) => l.textContent?.trim() === label)
      ?.querySelector('input') as HTMLInputElement;

  async function openStatuses(): Promise<void> {
    statusButton().click();
    await fixture.whenStable();
  }

  it('offers every status, in lifecycle order, behind the Status button', async () => {
    expect(statusButton().textContent?.trim()).toBe('Status');

    await openStatuses();

    expect(labels().map((l) => l.textContent?.trim())).toEqual([
      'Select all',
      'Created',
      'Picked up',
      'In transit',
      'Out for delivery',
      'Delivered',
      'Exception',
    ]);
  });

  it('checks the given statuses and shows their count', async () => {
    fixture.componentRef.setInput('statuses', ['IN_TRANSIT', 'EXCEPTION']);
    await fixture.whenStable();
    await openStatuses();

    expect(statusButton().textContent).toContain('2');
    expect(box('In transit').checked).toBe(true);
    expect(box('Exception').checked).toBe(true);
    expect(box('Created').checked).toBe(false);
  });

  it('emits the new list of statuses when Filter is pressed, not on each tick', async () => {
    const emitted: ShipmentStatus[][] = [];
    fixture.componentInstance.statusesChange.subscribe((s) => emitted.push(s));
    fixture.componentRef.setInput('statuses', ['EXCEPTION']);
    await fixture.whenStable();
    await openStatuses();

    box('Created').click();
    await fixture.whenStable();
    expect(emitted).toEqual([]);

    (el.querySelector('ui-multi-select .apply') as HTMLButtonElement).click();
    expect(emitted).toEqual([['CREATED', 'EXCEPTION']]);
  });

  it('passes the search term down and the searched term up', async () => {
    const emitted: string[] = [];
    fixture.componentInstance.searchChange.subscribe((s) => emitted.push(s));
    fixture.componentRef.setInput('search', 'PT-10');
    await fixture.whenStable();

    expect(
      (el.querySelector('input[type=search]') as HTMLInputElement).value,
    ).toBe('PT-10');

    fixture.debugElement
      .query(By.directive(SearchInput))
      .triggerEventHandler('searched', 'PT-2');
    expect(emitted).toEqual(['PT-2']);
  });
});
