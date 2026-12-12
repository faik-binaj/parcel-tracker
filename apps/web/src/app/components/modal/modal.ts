import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { LucideAngularModule } from 'lucide-angular';

let nextId = 0;

/**
 * Reusable modal dialog: backdrop, titled panel, close button, Escape to close.
 * Usage: <ui-modal heading="New shipment" (closed)="open.set(false)">…</ui-modal>
 */
@Component({
  selector: 'ui-modal',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule],
  host: {
    '(document:keydown.escape)': 'closed.emit()',
    '(click)': 'onBackdropClick($event)',
  },
  template: `
    <div
      class="panel"
      role="dialog"
      aria-modal="true"
      [attr.aria-labelledby]="headingId"
    >
      <header class="head">
        <div>
          <h2 class="heading" [id]="headingId">{{ heading() }}</h2>
          @if (subheading()) {
            <p class="subheading">{{ subheading() }}</p>
          }
        </div>
        <button
          type="button"
          class="close"
          aria-label="Close"
          (click)="closed.emit()"
        >
          <lucide-icon name="x" [size]="18"></lucide-icon>
        </button>
      </header>
      <div class="body">
        <ng-content></ng-content>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        position: fixed;
        inset: 0;
        z-index: 100;
        display: flex;
        align-items: flex-start;
        justify-content: center;
        padding: var(--space-6) var(--space-4);
        overflow-y: auto;
        background: rgba(17, 24, 39, 0.45);
      }
      .panel {
        width: 100%;
        max-width: 640px;
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: var(--radius-lg);
        box-shadow: 0 20px 40px rgba(17, 24, 39, 0.18);
      }
      .head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: var(--space-4);
        padding: var(--space-5) var(--space-5) 0;
      }
      .heading {
        font-size: 20px;
        font-weight: 700;
        letter-spacing: -0.01em;
      }
      .subheading {
        margin-top: var(--space-1);
        font-size: 14px;
        color: var(--color-text-muted);
      }
      .close {
        display: inline-flex;
        padding: var(--space-1);
        color: var(--color-text-muted);
        background: none;
        border: none;
        border-radius: var(--radius-sm);
        cursor: pointer;
      }
      .close:hover {
        color: var(--color-text);
        background: var(--color-page);
      }
      .body {
        padding: var(--space-5);
      }
    `,
  ],
})
export class Modal {
  readonly heading = input.required<string>();
  readonly subheading = input<string>();
  readonly closed = output<void>();

  // Unique per instance so aria-labelledby never points at another modal's heading.
  protected readonly headingId = `ui-modal-heading-${nextId++}`;

  // The host is the backdrop: only a click on it directly closes, not one inside the panel.
  protected onBackdropClick(event: MouseEvent): void {
    if (event.target === event.currentTarget) {
      this.closed.emit();
    }
  }
}
