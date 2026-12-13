import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  model,
  signal,
} from '@angular/core';
import { LucideAngularModule } from 'lucide-angular';

/**
 * Reusable secret/password input with an active show/hide toggle.
 * Two-way bindable value: <ui-password-input [(value)]="key" placeholder="…" />
 */
@Component({
  selector: 'ui-password-input',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule],
  template: `
    <div class="pw" [class.pw--invalid]="invalid()">
      <input
        class="pw__input"
        [id]="inputId()"
        [type]="visible() ? 'text' : 'password'"
        [placeholder]="placeholder()"
        [value]="value()"
        (input)="onInput($event)"
        autocomplete="off"
        spellcheck="false"
      />
      <button
        type="button"
        class="pw__toggle"
        (click)="toggle()"
        [attr.aria-label]="visible() ? 'Hide value' : 'Show value'"
        [attr.aria-pressed]="visible()"
      >
        <lucide-icon [name]="visible() ? 'eye-off' : 'eye'" [size]="18" />
      </button>
    </div>
  `,
  styles: [
    `
      .pw {
        position: relative;
      }
      .pw__input {
        width: 100%;
        padding: 11px 42px 11px var(--space-3);
        font-family: var(--font-mono);
        font-size: 14px;
        color: var(--color-text);
        background: var(--color-surface);
        border: 1px solid var(--color-border-strong);
        border-radius: var(--radius);
        outline: none;
        transition:
          border-color 0.15s,
          box-shadow 0.15s;
      }
      .pw__input::placeholder {
        color: var(--color-text-subtle);
      }
      .pw__input:focus {
        border-color: var(--color-primary);
        box-shadow: 0 0 0 3px rgba(47, 82, 224, 0.15);
      }
      .pw--invalid .pw__input {
        border-color: var(--color-error);
      }
      .pw--invalid .pw__input:focus {
        box-shadow: 0 0 0 3px rgba(220, 38, 38, 0.15);
      }
      .pw__toggle {
        position: absolute;
        top: 50%;
        right: var(--space-2);
        transform: translateY(-50%);
        display: inline-flex;
        align-items: center;
        justify-content: center;
        padding: var(--space-1);
        background: none;
        border: none;
        color: var(--color-text-muted);
        cursor: pointer;
      }
      .pw__toggle:hover {
        color: var(--color-text);
      }
    `,
  ],
})
export class PasswordInput {
  readonly placeholder = input('');
  readonly inputId = input<string>();
  readonly invalid = input(false, { transform: booleanAttribute });
  readonly value = model('');

  protected readonly visible = signal(false);

  protected toggle(): void {
    this.visible.update((v) => !v);
  }

  protected onInput(event: Event): void {
    this.value.set((event.target as HTMLInputElement).value);
  }
}
