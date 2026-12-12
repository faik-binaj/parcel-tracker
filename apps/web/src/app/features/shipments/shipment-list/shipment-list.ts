import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { LucideAngularModule } from 'lucide-angular';
import { Button } from '../../../components/button/button';
import { Card } from '../../../components/card/card';
import { EmptyState } from '../../../components/empty-state/empty-state';
import { Pagination } from '../../../components/pagination/pagination';
import { Toast } from '../../../components/toast/toast';
import { AuthService } from '../../../core/auth/auth';
import { Shipment } from '../../../core/models/shipment';
import { STATUS_META } from '../../../core/models/shipment-status';
import { TopBar } from '../../../layout/top-bar/top-bar';
import { ShipmentFilters } from '../components/shipment-filters/shipment-filters';
import { ShipmentsTable } from '../components/shipments-table/shipments-table';
import { CreateShipmentModal } from '../create-shipment-modal/create-shipment-modal';
import { PAGE_SIZE, ShipmentListStore } from './shipment-list.store';

// The page only wires things together: state lives in the store, markup in the child components.
@Component({
  selector: 'app-shipment-list',
  imports: [
    LucideAngularModule,
    Button,
    Card,
    EmptyState,
    Pagination,
    Toast,
    TopBar,
    ShipmentFilters,
    ShipmentsTable,
    CreateShipmentModal,
  ],
  providers: [ShipmentListStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shipment-list.html',
  styleUrl: './shipment-list.scss',
})
export class ShipmentList {
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(ShipmentListStore);
  private readonly router = inject(Router);

  protected readonly pageSize = PAGE_SIZE;
  protected readonly creating = signal(false);
  protected readonly createdShipment = signal<Shipment | null>(null);
  protected readonly copied = signal(false);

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

  // A confirmation for the previous shipment would be misleading next to a new form.
  protected openCreate(): void {
    this.createdShipment.set(null);
    this.creating.set(true);
  }

  protected onCreated(shipment: Shipment): void {
    this.creating.set(false);
    this.copied.set(false);
    this.createdShipment.set(shipment);
    // The list is newest first, so the new shipment is at the top of page one.
    this.store.loadFirstPage();
  }

  protected async copyTrackingNumber(): Promise<void> {
    const shipment = this.createdShipment();
    if (!shipment) {
      return;
    }
    try {
      await navigator.clipboard.writeText(shipment.tracking_number);
      this.copied.set(true);
    } catch {
      // Clipboard access can be denied; the number stays visible to copy by hand.
    }
  }

  // Switching shop is signing out and choosing again: there is one key per session.
  protected logout(): void {
    this.auth.logout();
    this.router.navigate(['/login']);
  }
}
