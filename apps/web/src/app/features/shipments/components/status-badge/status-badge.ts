import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { LucideAngularModule } from 'lucide-angular';
import { ShipmentStatus } from '../../../../core/models/shipment';
import { STATUS_META } from '../../../../core/models/shipment-status';

/**
 * Coloured pill for a shipment status. The icon and label carry the meaning, so colour is never the only cue.
 * Usage: <app-status-badge status="IN_TRANSIT" />
 */
@Component({
  selector: 'app-status-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule],
  host: { '[attr.data-status]': 'status()' },
  template: `
    <lucide-icon [name]="meta().icon" [size]="13"></lucide-icon>
    {{ meta().label }}
  `,
  styles: [
    `
      :host {
        --tone: var(--status-created);
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 3px 10px;
        font-size: 12px;
        font-weight: 600;
        white-space: nowrap;
        color: var(--tone);
        background: color-mix(in srgb, var(--tone) 10%, white);
        border: 1px solid color-mix(in srgb, var(--tone) 30%, white);
        border-radius: 999px;
      }
      :host([data-status='PICKED_UP']) {
        --tone: var(--status-picked-up);
      }
      :host([data-status='IN_TRANSIT']) {
        --tone: var(--status-in-transit);
      }
      :host([data-status='OUT_FOR_DELIVERY']) {
        --tone: var(--status-out-for-delivery);
      }
      :host([data-status='DELIVERED']) {
        --tone: var(--status-delivered);
      }
      :host([data-status='EXCEPTION']) {
        --tone: var(--status-exception);
      }
    `,
  ],
})
export class StatusBadge {
  readonly status = input.required<ShipmentStatus>();

  protected readonly meta = computed(() => STATUS_META[this.status()]);
}
