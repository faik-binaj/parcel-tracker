import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { LucideAngularModule } from 'lucide-angular';
import { STATUS_META } from '../../../../core/models/shipment-status';
import { RelativeTimePipe } from '../../../../core/utils/relative-time';
import { HistoryEntry } from '../../shipment-history';

/**
 * The shipment's events as a timeline, in the order given (oldest first). Exceptions stand out.
 * Usage: <app-tracking-history [entries]="history()" />
 */
@Component({
  selector: 'app-tracking-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, LucideAngularModule, RelativeTimePipe],
  template: `
    <header>
      <h2>Tracking history</h2>
      <p>{{ summary() }}</p>
    </header>
    <ol>
      @for (entry of rows(); track entry.key) {
        <li [class.exception]="entry.status === 'EXCEPTION'">
          <span class="dot">
            <lucide-icon [name]="entry.icon" [size]="12"></lucide-icon>
          </span>
          <div class="body">
            <div class="what">
              <span class="status">{{ entry.label }}</span>
              @if (entry.location) {
                <span class="location">
                  <lucide-icon name="map-pin" [size]="12"></lucide-icon>
                  {{ entry.location }}
                </span>
              }
            </div>
            <time [attr.datetime]="entry.occurredAt">
              {{ entry.occurredAt | date: 'dd MMM y, HH:mm' }} ·
              {{ entry.occurredAt | relativeTime: now() }}
            </time>
          </div>
        </li>
      }
    </ol>
  `,
  styles: [
    `
      h2 {
        font-size: 15px;
        font-weight: 600;
      }
      header p {
        margin-top: 2px;
        font-size: 12px;
        color: var(--color-text-muted);
      }
      ol {
        margin: var(--space-4) 0 0;
        padding: 0;
        list-style: none;
      }
      li {
        position: relative;
        display: flex;
        gap: var(--space-3);
        padding-bottom: var(--space-4);
      }
      li:last-child {
        padding-bottom: 0;
      }
      /* The line joining one event to the next. */
      li:not(:last-child)::before {
        content: '';
        position: absolute;
        top: 24px;
        bottom: 0;
        left: 11px;
        width: 2px;
        background: var(--color-border);
      }
      .dot {
        flex-shrink: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 24px;
        height: 24px;
        color: var(--color-primary);
        background: var(--color-info-bg);
        border-radius: 50%;
      }
      .body {
        flex: 1;
        display: flex;
        justify-content: space-between;
        gap: var(--space-4);
        min-width: 0;
        padding-top: 2px;
      }
      .what {
        display: flex;
        flex-direction: column;
        gap: 2px;
      }
      .status {
        font-size: 14px;
        font-weight: 600;
      }
      .location {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        font-size: 13px;
        color: var(--color-text-muted);
      }
      time {
        flex-shrink: 0;
        font-size: 12px;
        color: var(--color-text-muted);
      }
      .exception .dot {
        color: var(--status-exception);
        background: #fef3c7;
      }
      .exception .body {
        margin-top: -6px;
        padding: var(--space-2) var(--space-3);
        background: #fffbeb;
        border: 1px solid #fcd34d;
        border-radius: var(--radius);
      }
      .exception .status {
        color: #92400e;
      }
    `,
  ],
})
export class TrackingHistory {
  readonly entries = input.required<HistoryEntry[]>();
  // The reference for "3 d ago"; an input so tests can fix it.
  readonly now = input<Date>(new Date());

  protected readonly rows = computed(() =>
    this.entries().map((entry) => ({ ...entry, ...STATUS_META[entry.status] })),
  );
  protected readonly summary = computed(() => {
    const count = this.entries().length;
    return `${count} ${count === 1 ? 'event' : 'events'} · oldest first`;
  });
}
