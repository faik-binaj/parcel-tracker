import { DatePipe } from '@angular/common';
import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideAngularModule } from 'lucide-angular';
import { Skeleton } from '../../../../components/skeleton/skeleton';
import { Shipment } from '../../../../core/models/shipment';
import { RelativeTimePipe } from '../../../../core/utils/relative-time';
import { StatusBadge } from '../status-badge/status-badge';

const SKELETON_ROWS = 10;

/**
 * The shipment rows. With `loading` it keeps the header and shows placeholder rows, so the page does not jump.
 * Usage: <app-shipments-table [shipments]="rows()" [changedIds]="store.changedIds()" />  or  <app-shipments-table loading />
 */
@Component({
  selector: 'app-shipments-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    RouterLink,
    LucideAngularModule,
    RelativeTimePipe,
    Skeleton,
    StatusBadge,
  ],
  templateUrl: './shipments-table.html',
  styleUrl: './shipments-table.scss',
})
export class ShipmentsTable {
  readonly shipments = input<Shipment[]>([]);
  readonly loading = input(false, { transform: booleanAttribute });
  // Shipments whose status changed while the page was open; their rows are highlighted.
  readonly changedIds = input<ReadonlySet<string>>(new Set());

  readonly now = input<Date>(new Date());

  protected readonly skeletonRows = Array.from(
    { length: SKELETON_ROWS },
    (_, i) => i,
  );

  protected addressLine(address: string): string {
    return address
      .split('\n')
      .map((part) => part.trim())
      .filter(Boolean)
      .join(', ');
  }
}
