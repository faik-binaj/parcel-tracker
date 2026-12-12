import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { LucideAngularModule } from 'lucide-angular';
import { ShipmentStatus } from '../../../../core/models/shipment';
import { STATUS_META } from '../../../../core/models/shipment-status';
import { PROGRESS_STEPS } from '../../shipment-history';

type StepState = 'done' | 'current' | 'exception' | 'upcoming';

/**
 * The five delivery stages as a progress bar. An exception is shown on the stage the parcel had reached.
 * Usage: <app-status-progress status="EXCEPTION" reached="OUT_FOR_DELIVERY" />
 */
@Component({
  selector: 'app-status-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule],
  template: `
    <ol aria-label="Delivery progress">
      @for (step of steps(); track step.status) {
        <li
          [class]="step.state"
          [attr.aria-current]="
            step.state === 'current' || step.state === 'exception'
              ? 'step'
              : null
          "
        >
          <span class="dot">
            <lucide-icon [name]="step.icon" [size]="14"></lucide-icon>
          </span>
          <span class="label">{{ step.label }}</span>
          @if (step.note) {
            <span class="note">{{ step.note }}</span>
          } @else {
            <!-- Colour alone must not carry the state. -->
            <span class="visually-hidden">{{
              step.state === 'done' ? 'Completed' : 'Not reached yet'
            }}</span>
          }
        </li>
      }
    </ol>
  `,
  styles: [
    `
      ol {
        display: flex;
        margin: 0;
        padding: 0;
        list-style: none;
      }
      li {
        position: relative;
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 2px;
        font-size: 12px;
        text-align: center;
        color: var(--color-text-muted);
      }
      /* The line to the previous stage; blue once this stage has been reached. */
      li:not(:first-child)::before {
        content: '';
        position: absolute;
        top: 14px;
        right: calc(50% + 14px);
        width: calc(100% - 28px);
        height: 2px;
        background: var(--color-border);
      }
      li.done:not(:first-child)::before,
      li.current:not(:first-child)::before,
      li.exception:not(:first-child)::before {
        background: var(--color-primary);
      }
      .dot {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 28px;
        height: 28px;
        margin-bottom: var(--space-2);
        color: var(--color-text-subtle);
        background: var(--color-surface);
        border: 1.5px solid var(--color-border-strong);
        border-radius: 50%;
      }
      .done .dot {
        color: var(--color-on-primary);
        background: var(--color-primary);
        border-color: var(--color-primary);
      }
      .current .dot {
        color: var(--color-primary);
        border-color: var(--color-primary);
        box-shadow: 0 0 0 3px var(--color-info-bg);
      }
      .exception .dot {
        color: var(--status-exception);
        background: #fffbeb;
        border-color: var(--status-exception);
      }
      .done .label,
      .current .label,
      .exception .label {
        font-weight: 600;
        color: var(--color-text);
      }
      .note {
        font-size: 11px;
        font-weight: 600;
      }
      .current .note {
        color: var(--color-primary);
      }
      .exception .note {
        color: var(--status-exception);
      }
      .visually-hidden {
        position: absolute;
        width: 1px;
        height: 1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
      }
    `,
  ],
})
export class StatusProgress {
  readonly status = input.required<ShipmentStatus>();
  // The last normal stage reached; differs from status only for an exception.
  readonly reached = input.required<ShipmentStatus>();

  protected readonly steps = computed(() => {
    const reachedIndex = Math.max(0, PROGRESS_STEPS.indexOf(this.reached()));
    const status = this.status();
    return PROGRESS_STEPS.map((step, index) => {
      const state = this.stateOf(index, reachedIndex, status);
      return {
        status: step,
        label: STATUS_META[step].label,
        state,
        icon:
          state === 'done'
            ? 'check'
            : state === 'exception'
              ? STATUS_META.EXCEPTION.icon
              : STATUS_META[step].icon,
        note:
          state === 'current'
            ? 'Current'
            : state === 'exception'
              ? 'Exception'
              : '',
      };
    });
  });

  private stateOf(
    index: number,
    reachedIndex: number,
    status: ShipmentStatus,
  ): StepState {
    if (index < reachedIndex) {
      return 'done';
    }
    if (index > reachedIndex) {
      return 'upcoming';
    }
    if (status === 'EXCEPTION') {
      return 'exception';
    }
    // Delivered is the end of the line: nothing is "in progress" any more.
    return status === 'DELIVERED' ? 'done' : 'current';
  }
}
