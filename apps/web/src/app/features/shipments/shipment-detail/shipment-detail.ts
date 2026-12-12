import { DatePipe, DecimalPipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { LucideAngularModule } from 'lucide-angular';
import { Button } from '../../../components/button/button';
import { Card } from '../../../components/card/card';
import { EmptyState } from '../../../components/empty-state/empty-state';
import { LiveIndicator } from '../../../components/live-indicator/live-indicator';
import { Skeleton } from '../../../components/skeleton/skeleton';
import { AuthService } from '../../../core/auth/auth';
import { RelativeTimePipe } from '../../../core/utils/relative-time';
import { StatusBadge } from '../components/status-badge/status-badge';
import { StatusProgress } from '../components/status-progress/status-progress';
import { TrackingHistory } from '../components/tracking-history/tracking-history';
import { buildHistory, reachedStep, statusSince } from '../shipment-history';
import { ShipmentDetailStore } from './shipment-detail.store';

// The page only wires things together: state lives in the store, markup in the child components.
@Component({
  selector: 'app-shipment-detail',
  imports: [
    DatePipe,
    DecimalPipe,
    RouterLink,
    LucideAngularModule,
    Button,
    Card,
    EmptyState,
    LiveIndicator,
    Skeleton,
    RelativeTimePipe,
    StatusBadge,
    StatusProgress,
    TrackingHistory,
  ],
  providers: [ShipmentDetailStore],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './shipment-detail.html',
  styleUrl: './shipment-detail.scss',
})
export class ShipmentDetail {
  protected readonly auth = inject(AuthService);
  protected readonly store = inject(ShipmentDetailStore);

  protected readonly copied = signal(false);
  // Moves on with every refresh, so "3 min ago" stays true without a timer of its own.
  protected readonly now = computed(() => this.store.checkedAt() ?? new Date());

  protected readonly history = computed(() => {
    const shipment = this.store.shipment();
    return shipment ? buildHistory(shipment) : [];
  });
  protected readonly reached = computed(() => {
    const shipment = this.store.shipment();
    return shipment ? reachedStep(shipment, this.history()) : 'CREATED';
  });
  protected readonly since = computed(() => {
    const shipment = this.store.shipment();
    return shipment ? statusSince(shipment, this.history(), this.now()) : '';
  });

  constructor() {
    // The same component instance is reused when going from one shipment straight to another.
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed())
      .subscribe((params) => {
        this.copied.set(false);
        this.store.load(params.get('id') ?? '');
      });
  }

  protected async copyTrackingNumber(): Promise<void> {
    const shipment = this.store.shipment();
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
}
