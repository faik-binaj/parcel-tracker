import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { LucideAngularModule } from 'lucide-angular';
import { Button } from '../../../components/button/button';
import { Card } from '../../../components/card/card';
import { EmptyState } from '../../../components/empty-state/empty-state';
import { LiveIndicator } from '../../../components/live-indicator/live-indicator';
import { Pagination } from '../../../components/pagination/pagination';
import { AuthService } from '../../../core/auth/auth';
import { STATUS_META } from '../../../core/models/shipment-status';
import { ShipmentFilters } from '../components/shipment-filters/shipment-filters';
import { ShipmentsTable } from '../components/shipments-table/shipments-table';
import { CreateShipmentDialog } from '../create-shipment-dialog';
import { PAGE_SIZE, ShipmentListStore } from './shipment-list.store';

// The page only wires things together: state lives in the store, markup in the child components.
@Component({
  selector: 'app-shipment-list',
  imports: [
    LucideAngularModule,
    Button,
    Card,
    EmptyState,
    LiveIndicator,
    Pagination,
    ShipmentFilters,
    ShipmentsTable,
  ],
  providers: [ShipmentListStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shipment-list.html',
  styleUrl: './shipment-list.scss',
})
export class ShipmentList {
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(ShipmentListStore);
  protected readonly dialog = inject(CreateShipmentDialog);

  protected readonly pageSize = PAGE_SIZE;
  // Moves on with every refresh, so "3 min ago" stays true without a timer of its own.
  protected readonly now = computed(() => this.store.checkedAt() ?? new Date());

  protected readonly resultCount = computed(() => {
    const total = this.store.total();
    return total === 1 ? '1 result' : `${total} results`;
  });

  // Names the filters that produced nothing, so the user knows which one to change.
  protected readonly noResultsMessage = computed(() => {
    const search = this.store.search();
    const labels = this.store.statuses().map((s) => STATUS_META[s].label);
    if (labels.length === 0) {
      return `Nothing matches “${search}”. Try another tracking number.`;
    }
    // "Created", "Created or Exception", "Created, Delivered or Exception".
    const statuses =
      labels.length === 1
        ? labels[0]
        : `${labels.slice(0, -1).join(', ')} or ${labels[labels.length - 1]}`;
    if (search) {
      return `Nothing matches “${search}” with the status ${statuses}. Try another tracking number or status.`;
    }
    return `No shipments have the status ${statuses}. Try another status.`;
  });

  constructor() {
    this.store.load();
  }
}
