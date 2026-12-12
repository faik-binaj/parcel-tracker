import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { LucideAngularModule } from 'lucide-angular';

export interface SelectOption<T> {
  value: T;
  label: string;
  // A registered lucide icon name, shown between the checkbox and the label.
  icon?: string;
}

/**
 * Button that opens a list of checkboxes: tick any number, all, or none, then press Filter to apply.
 * Usage: <ui-multi-select label="Status" [options]="opts" [selected]="picked()" (selectedChange)="picked.set($event)" />
 */
@Component({
  selector: 'ui-multi-select',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LucideAngularModule],
  host: {
    '(document:click)': 'onDocumentClick($event)',
    '(keydown.escape)': 'closeAndRefocus()',
  },
  templateUrl: './multi-select.html',
  styleUrl: './multi-select.scss',
})
export class MultiSelect<T> {
  readonly label = input.required<string>();
  readonly options = input.required<SelectOption<T>[]>();
  readonly selected = input<T[]>([]);

  readonly selectedChange = output<T[]>();

  protected readonly open = signal(false);
  // What is ticked in the open panel; it becomes the selection only when "Filter" is pressed.
  protected readonly draft = signal<T[]>([]);

  protected readonly allTicked = computed(
    () =>
      this.options().length > 0 &&
      this.options().every((o) => this.draft().includes(o.value)),
  );
  // Some but not all: the "Select all" box shows a dash.
  protected readonly partlyTicked = computed(
    () => this.draft().length > 0 && !this.allTicked(),
  );
  // Nothing to apply while the ticks match the current selection.
  protected readonly changed = computed(() => {
    const draft = this.draft();
    const selected = this.selected();
    return (
      draft.length !== selected.length ||
      draft.some((v) => !selected.includes(v))
    );
  });

  private readonly host: ElementRef<HTMLElement> = inject(ElementRef);

  protected isTicked(value: T): boolean {
    return this.draft().includes(value);
  }

  protected toggleOpen(): void {
    if (!this.open()) {
      // Always start from what is applied, so ticks abandoned last time do not come back.
      this.draft.set([...this.selected()]);
    }
    this.open.update((open) => !open);
  }

  protected toggle(value: T): void {
    const ticked = this.isTicked(value)
      ? this.draft().filter((v) => v !== value)
      : [...this.draft(), value];
    // Kept in the options' order, so the same choice always gives the same list.
    this.draft.set(
      this.options()
        .map((o) => o.value)
        .filter((v) => ticked.includes(v)),
    );
  }

  protected toggleAll(): void {
    this.draft.set(this.allTicked() ? [] : this.options().map((o) => o.value));
  }

  protected apply(): void {
    this.selectedChange.emit(this.draft());
    this.closeAndRefocus();
  }

  // Clearing is a complete action of its own: it needs no second click on "Filter".
  protected clear(): void {
    if (this.selected().length > 0) {
      this.selectedChange.emit([]);
    }
    this.closeAndRefocus();
  }

  protected closeAndRefocus(): void {
    if (!this.open()) {
      return;
    }
    this.open.set(false);
    // Focus was inside the panel that just disappeared; put it back where the user started.
    this.host.nativeElement.querySelector<HTMLElement>('.trigger')?.focus();
  }

  protected onDocumentClick(event: Event): void {
    if (
      this.open() &&
      !this.host.nativeElement.contains(event.target as Node)
    ) {
      this.open.set(false);
    }
  }
}
