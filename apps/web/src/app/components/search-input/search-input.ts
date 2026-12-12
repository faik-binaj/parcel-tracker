import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';
import { LucideAngularModule } from 'lucide-angular';

/**
 * Search box that reports the term after the user pauses typing, so each keystroke is not a request.
 * Usage: <ui-search-input label="Search" [value]="term()" (searched)="term.set($event)" />
 */
@Component({
  selector: 'ui-search-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule],
  template: `
    <lucide-icon name="search" [size]="16" class="icon"></lucide-icon>
    <input
      type="search"
      autocomplete="off"
      spellcheck="false"
      [attr.aria-label]="label()"
      [placeholder]="placeholder()"
      [value]="text()"
      (input)="onInput($any($event.target).value)"
      (keydown.enter)="flush()"
    />
    @if (text()) {
      <button
        type="button"
        class="clear"
        aria-label="Clear search"
        (click)="clear()"
      >
        <lucide-icon name="x" [size]="14"></lucide-icon>
      </button>
    }
  `,
  styles: [
    `
      :host {
        position: relative;
        display: inline-flex;
        align-items: center;
        width: 320px;
        max-width: 100%;
      }
      .icon {
        position: absolute;
        left: var(--space-3);
        color: var(--color-text-subtle);
        pointer-events: none;
      }
      input {
        width: 100%;
        height: 36px;
        padding: 0 36px;
        font: inherit;
        font-size: 14px;
        color: var(--color-text);
        background: var(--color-surface);
        border: 1px solid var(--color-border-strong);
        border-radius: var(--radius);
        outline: none;
      }
      input::placeholder {
        color: var(--color-text-subtle);
      }
      input:focus {
        border-color: var(--color-primary);
        box-shadow: 0 0 0 3px var(--color-info-bg);
      }
      /* The component has its own clear button. */
      input::-webkit-search-cancel-button {
        display: none;
      }
      .clear {
        position: absolute;
        right: var(--space-2);
        display: inline-flex;
        padding: var(--space-1);
        color: var(--color-text-muted);
        background: none;
        border: none;
        border-radius: var(--radius-sm);
        cursor: pointer;
      }
      .clear:hover {
        color: var(--color-text);
        background: var(--color-page);
      }
    `,
  ],
})
export class SearchInput {
  readonly value = input('');
  readonly label = input.required<string>();
  readonly placeholder = input('');
  readonly debounceMs = input(300);

  readonly searched = output<string>();

  // Follows [value] so a parent can reset it (Clear filters), but keeps what is typed in between.
  protected readonly text = linkedSignal(() => this.value());
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected onInput(value: string): void {
    this.text.set(value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.emit(), this.debounceMs());
  }

  // Enter means "search now".
  protected flush(): void {
    clearTimeout(this.timer);
    this.emit();
  }

  protected clear(): void {
    this.text.set('');
    this.flush();
  }

  private emit(): void {
    this.searched.emit(this.text().trim());
  }
}
