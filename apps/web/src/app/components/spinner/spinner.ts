import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Loading spinner; inherits currentColor so a parent recolors it. Pure-CSS on the
 * host (not a lucide icon) so it paints without waiting for a change-detection tick.
 * Usage: <ui-spinner /> or <ui-spinner [size]="20" />
 */
@Component({
  selector: 'ui-spinner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    'aria-hidden': 'true',
    '[style.width.px]': 'size()',
    '[style.height.px]': 'size()',
  },
  template: '',
  styles: [
    `
      :host {
        display: inline-block;
        box-sizing: border-box;
        border: 2px solid currentColor;
        border-top-color: transparent;
        border-radius: 50%;
        animation: ui-spinner-rotate 0.6s linear infinite;
        flex-shrink: 0;
      }
      @keyframes ui-spinner-rotate {
        to {
          transform: rotate(360deg);
        }
      }
    `,
  ],
})
export class Spinner {
  readonly size = input(16);
}
