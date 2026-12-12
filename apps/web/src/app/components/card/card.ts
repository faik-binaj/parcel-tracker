import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * Reusable surface card: white background, border, rounded corners, padding.
 * Usage: <ui-card>…</ui-card>  or  <ui-card padding="none">…</ui-card>
 */
@Component({
  selector: 'ui-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'ui-card',
    '[class.ui-card--flush]': "padding() === 'none'",
  },
  template: `<ng-content></ng-content>`,
  styles: [
    `
      :host {
        display: block;
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-lg);
        box-shadow: 0 1px 2px rgba(17, 24, 39, 0.04);
        padding: var(--space-6);
      }
      :host(.ui-card--flush) {
        padding: 0;
      }
    `,
  ],
})
export class Card {
  readonly padding = input<'md' | 'none'>('md');
}
