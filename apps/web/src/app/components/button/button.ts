import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
} from '@angular/core';
import { Spinner } from '../spinner/spinner';

/**
 * Wraps a native <button> so type/disabled/form-submit keep working.
 * Usage: <ui-button variant="primary" [loading]="busy()">Save</ui-button>
 */
@Component({
  selector: 'ui-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Spinner],
  host: { '[class.ui-button--block]': 'block()' },
  template: `
    <button
      class="btn"
      [class.btn--secondary]="variant() === 'secondary'"
      [class.btn--ghost]="variant() === 'ghost'"
      [class.btn--sm]="size() === 'sm'"
      [type]="type()"
      [disabled]="disabled() || loading()"
    >
      @if (loading()) {
        <ui-spinner [size]="16" />
      }
      <ng-content></ng-content>
    </button>
  `,
  styles: [
    `
      :host {
        display: inline-block;
      }
      :host(.ui-button--block),
      :host(.ui-button--block) .btn {
        display: flex;
        width: 100%;
      }

      .btn {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: var(--space-2);
        padding: 12px var(--space-4);
        font-size: 15px;
        font-weight: 600;
        color: var(--color-on-primary);
        background: var(--color-primary);
        border: 1px solid transparent;
        border-radius: var(--radius);
        cursor: pointer;
        transition:
          background 0.15s,
          border-color 0.15s;
      }
      .btn:hover:not(:disabled) {
        background: var(--color-primary-hover);
      }
      .btn:disabled {
        opacity: 0.65;
        cursor: not-allowed;
      }

      .btn--secondary {
        color: var(--color-text);
        background: var(--color-surface);
        border-color: var(--color-border-strong);
      }
      .btn--secondary:hover:not(:disabled) {
        background: var(--color-page);
      }

      .btn--ghost {
        color: var(--color-primary);
        background: transparent;
      }
      .btn--ghost:hover:not(:disabled) {
        background: var(--color-info-bg);
      }

      .btn--sm {
        padding: 8px var(--space-3);
        font-size: 14px;
      }
    `,
  ],
})
export class Button {
  readonly variant = input<'primary' | 'secondary' | 'ghost'>('primary');
  readonly size = input<'md' | 'sm'>('md');
  readonly type = input<'button' | 'submit'>('button');
  readonly block = input(false, { transform: booleanAttribute });
  readonly disabled = input(false, { transform: booleanAttribute });
  readonly loading = input(false, { transform: booleanAttribute });
}
