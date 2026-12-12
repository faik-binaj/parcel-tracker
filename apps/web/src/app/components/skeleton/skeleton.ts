import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Grey placeholder bar shown where content is still loading.
 * Usage: <ui-skeleton width="120px" />
 */
@Component({
  selector: 'ui-skeleton',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[style.width]': 'width()',
    '[style.height]': 'height()',
  },
  template: '',
  styles: [
    `
      :host {
        display: block;
        max-width: 100%;
        border-radius: 999px;
        background: var(--color-border);
        animation: pulse 1.4s ease-in-out infinite;
      }
      @keyframes pulse {
        50% {
          opacity: 0.5;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        :host {
          animation: none;
        }
      }
    `,
  ],
})
export class Skeleton {
  readonly width = input('100%');
  readonly height = input('10px');
}
