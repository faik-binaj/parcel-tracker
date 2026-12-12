import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { LucideAngularModule } from 'lucide-angular';

/**
 * Centered icon, heading and message for "nothing to show": empty, no matches, or failed to load.
 * Usage: <ui-empty-state icon="inbox" heading="No shipments yet">Text <ui-button actions>Create</ui-button></ui-empty-state>
 */
@Component({
  selector: 'ui-empty-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule],
  host: { '[class.error]': "tone() === 'error'" },
  template: `
    <span class="icon">
      <lucide-icon [name]="icon()" [size]="20"></lucide-icon>
    </span>
    <h2>{{ heading() }}</h2>
    <p><ng-content></ng-content></p>
    <div class="actions"><ng-content select="[actions]"></ng-content></div>
  `,
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        align-items: center;
        padding: 96px var(--space-5);
        text-align: center;
      }
      .icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 44px;
        height: 44px;
        margin-bottom: var(--space-4);
        color: var(--color-text-muted);
        background: var(--color-page);
        border-radius: 50%;
      }
      :host(.error) .icon {
        color: var(--color-error);
        background: var(--color-error-bg);
      }
      h2 {
        font-size: 16px;
        font-weight: 600;
      }
      p {
        max-width: 400px;
        margin-top: var(--space-2);
        font-size: 14px;
        line-height: 1.5;
        color: var(--color-text-muted);
      }
      .actions {
        margin-top: var(--space-4);
      }
      .actions:empty {
        display: none;
      }
    `,
  ],
})
export class EmptyState {
  readonly icon = input.required<string>();
  readonly heading = input.required<string>();
  readonly tone = input<'neutral' | 'error'>('neutral');
}
