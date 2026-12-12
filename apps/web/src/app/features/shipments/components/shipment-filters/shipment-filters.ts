import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import {
  MultiSelect,
  SelectOption,
} from '../../../../components/multi-select/multi-select';
import { SearchInput } from '../../../../components/search-input/search-input';
import { ShipmentStatus } from '../../../../core/models/shipment';
import {
  SHIPMENT_STATUSES,
  STATUS_META,
} from '../../../../core/models/shipment-status';

/**
 * Search box and status picker for the shipment list. Holds no state: the parent owns the filters.
 * Usage: <app-shipment-filters [search]="s()" [statuses]="st()" (searchChange)="…" (statusesChange)="…" />
 */
@Component({
  selector: 'app-shipment-filters',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MultiSelect, SearchInput],
  template: `
    <ui-search-input
      label="Search by tracking number"
      placeholder="Search by tracking number"
      [value]="search()"
      (searched)="searchChange.emit($event)"
    />
    <ui-multi-select
      label="Status"
      [options]="options"
      [selected]="statuses()"
      (selectedChange)="statusesChange.emit($event)"
    />
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: var(--space-3);
      }
    `,
  ],
})
export class ShipmentFilters {
  readonly search = input('');
  // Empty means any status.
  readonly statuses = input<ShipmentStatus[]>([]);

  readonly searchChange = output<string>();
  readonly statusesChange = output<ShipmentStatus[]>();

  protected readonly options: SelectOption<ShipmentStatus>[] =
    SHIPMENT_STATUSES.map((status) => ({
      value: status,
      ...STATUS_META[status],
    }));
}
