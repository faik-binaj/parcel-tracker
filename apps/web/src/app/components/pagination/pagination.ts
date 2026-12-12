import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';
import { LucideAngularModule } from 'lucide-angular';

/**
 * Footer for a paged list: "Showing 1–20 of 137", "Page 1 of 7" and previous/next.
 * Usage: <ui-pagination [page]="1" [pageSize]="20" [total]="137" (pageChange)="go($event)" />
 */
@Component({
  selector: 'ui-pagination',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule],
  template: `
    <span class="range">
      Showing <strong>{{ first() }}–{{ last() }}</strong> of {{ total() }}
    </span>
    <span class="pages">Page {{ page() }} of {{ lastPage() }}</span>
    <button
      type="button"
      aria-label="Previous page"
      [disabled]="page() <= 1"
      (click)="pageChange.emit(page() - 1)"
    >
      <lucide-icon name="chevron-left" [size]="16"></lucide-icon>
    </button>
    <button
      type="button"
      aria-label="Next page"
      [disabled]="page() >= lastPage()"
      (click)="pageChange.emit(page() + 1)"
    >
      <lucide-icon name="chevron-right" [size]="16"></lucide-icon>
    </button>
  `,
  styles: [
    `
      :host {
        display: flex;
        align-items: center;
        gap: var(--space-2);
        padding: var(--space-3) var(--space-4);
        font-size: 13px;
        color: var(--color-text-muted);
      }
      .range {
        margin-right: auto;
      }
      .range strong {
        color: var(--color-text);
      }
      .pages {
        margin-right: var(--space-2);
      }
      button {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 32px;
        height: 32px;
        color: var(--color-text);
        background: var(--color-surface);
        border: 1px solid var(--color-border-strong);
        border-radius: var(--radius);
        cursor: pointer;
      }
      button:hover:not(:disabled) {
        background: var(--color-page);
      }
      button:disabled {
        color: var(--color-text-subtle);
        cursor: not-allowed;
      }
      button:focus-visible {
        outline: 2px solid var(--color-primary);
        outline-offset: 2px;
      }
    `,
  ],
})
export class Pagination {
  readonly page = input.required<number>();
  readonly pageSize = input.required<number>();
  readonly total = input.required<number>();

  readonly pageChange = output<number>();

  protected readonly lastPage = computed(() =>
    Math.max(1, Math.ceil(this.total() / this.pageSize())),
  );
  protected readonly first = computed(() =>
    this.total() === 0 ? 0 : (this.page() - 1) * this.pageSize() + 1,
  );
  protected readonly last = computed(() =>
    Math.min(this.page() * this.pageSize(), this.total()),
  );
}
