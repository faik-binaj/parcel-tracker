import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';
import { LiveState } from '../../core/utils/polling';
import { relativeTime } from '../../core/utils/relative-time';

/**
 * Tells the user whether what they see is current, so they never have to wonder if a reload is needed.
 * Usage: <ui-live-indicator [state]="store.live()" [updatedAt]="store.updatedAt()" />
 */
@Component({
  selector: 'ui-live-indicator',
  changeDetection: ChangeDetectionStrategy.OnPush,
  // role=status announces a change of state without interrupting; the text itself rarely changes.
  host: { role: 'status', '[class]': 'state()' },
  template: `
    <span class="dot" aria-hidden="true"></span>
    <span>{{ text() }}</span>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
        font-size: 13px;
        color: var(--color-text-muted);
        white-space: nowrap;
      }
      .dot {
        width: 8px;
        height: 8px;
        border-radius: 50%;
        background: var(--color-text-subtle);
      }
      :host(.live) .dot {
        background: var(--status-delivered);
        animation: pulse 2s ease-out infinite;
      }
      :host(.paused) .dot {
        background: var(--status-exception);
      }
      @keyframes pulse {
        0% {
          box-shadow: 0 0 0 0 rgb(22 163 74 / 45%);
        }
        100% {
          box-shadow: 0 0 0 6px rgb(22 163 74 / 0%);
        }
      }
      @media (prefers-reduced-motion: reduce) {
        :host(.live) .dot {
          animation: none;
        }
      }
    `,
  ],
})
export class LiveIndicator {
  readonly state = input.required<LiveState>();
  readonly updatedAt = input<Date | null>(null);
  // The reference for "2 min ago"; an input so the owner decides when it moves on.
  readonly now = input<Date>(new Date());

  protected readonly text = computed(() => {
    const updatedAt = this.updatedAt();
    const ago = updatedAt
      ? relativeTime(updatedAt, this.now()).toLowerCase()
      : '';
    switch (this.state()) {
      case 'connecting':
        return 'Connecting to live updates…';
      case 'live':
        return `Live · Updated ${ago}`;
      case 'paused':
        // The age matters most here: it says how stale the screen is.
        return ago
          ? `Live updates paused · Last updated ${ago}`
          : 'Live updates paused';
    }
  });
}
