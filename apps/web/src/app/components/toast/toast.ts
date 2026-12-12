import { ChangeDetectionStrategy, Component, output } from '@angular/core';
import { LucideAngularModule } from 'lucide-angular';

/**
 * Confirmation bar pinned to the bottom of the screen, dismissed by the user.
 * Usage: <ui-toast (dismissed)="toast.set(null)">Saved</ui-toast>
 */
@Component({
  selector: 'ui-toast',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule],
  // role=status so screen readers announce it without stealing focus.
  host: { role: 'status' },
  template: `
    <lucide-icon name="circle-check" [size]="18" class="icon"></lucide-icon>
    <span class="content"><ng-content></ng-content></span>
    <button
      type="button"
      class="dismiss"
      aria-label="Dismiss"
      (click)="dismissed.emit()"
    >
      <lucide-icon name="x" [size]="16"></lucide-icon>
    </button>
  `,
  styles: [
    `
      :host {
        position: fixed;
        left: 50%;
        bottom: var(--space-5);
        z-index: 90;
        transform: translateX(-50%);
        display: flex;
        align-items: center;
        gap: var(--space-3);
        max-width: calc(100vw - 2 * var(--space-4));
        padding: var(--space-3) var(--space-4);
        font-size: 14px;
        color: #ffffff;
        background: #1f2430;
        border-radius: var(--radius);
        box-shadow: 0 10px 24px rgba(17, 24, 39, 0.25);
      }
      .icon {
        color: #4ade80;
        flex-shrink: 0;
      }
      .dismiss {
        display: inline-flex;
        padding: var(--space-1);
        color: #c7cbd4;
        background: none;
        border: none;
        border-radius: var(--radius-sm);
        cursor: pointer;
      }
      .dismiss:hover {
        color: #ffffff;
      }
    `,
  ],
})
export class Toast {
  readonly dismissed = output<void>();
}
