import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  afterNextRender,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  AbstractControl,
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { LucideAngularModule } from 'lucide-angular';
import { Button } from '../../../components/button/button';
import { Modal } from '../../../components/modal/modal';
import { parseApiError } from '../../../core/api/api-error';
import { ShipmentsApi } from '../../../core/api/shipments-api';
import { COUNTRIES } from '../../../core/models/countries';
import { Shipment } from '../../../core/models/shipment';

export const MIN_WEIGHT_KG = 0.01;
export const MAX_WEIGHT_KG = 30;

type FieldName =
  | 'recipientName'
  | 'street'
  | 'postalCode'
  | 'city'
  | 'country'
  | 'weightKg';

// The API validates one "address" string; its errors are shown on the first address input.
const API_FIELD_TO_CONTROL: Record<string, FieldName> = {
  recipient_name: 'recipientName',
  address: 'street',
  weight_kg: 'weightKg',
};

const FIELD_LABELS: Record<FieldName, string> = {
  recipientName: 'Recipient name',
  street: 'Address',
  postalCode: 'Postal code',
  city: 'City',
  country: 'Country',
  weightKg: 'Weight',
};

// Whitespace alone is not a value; Validators.required would accept it.
function requiredText(
  control: AbstractControl<string>,
): ValidationErrors | null {
  return control.value.trim() ? null : { required: true };
}

// Kept as text (not type="number") so each wrong input gets its own message instead of a silent empty value.
function weight(control: AbstractControl<string>): ValidationErrors | null {
  const raw = control.value.trim().replace(',', '.');
  if (!raw) {
    return { required: true };
  }
  const value = Number(raw);
  if (!/^-?\d*\.?\d+$/.test(raw) || Number.isNaN(value) || value <= 0) {
    return { positive: true };
  }
  if (!/^\d*\.?\d{1,2}$/.test(raw)) {
    return { decimals: true };
  }
  if (value < MIN_WEIGHT_KG) {
    return { min: true };
  }
  if (value > MAX_WEIGHT_KG) {
    return { max: true };
  }
  return null;
}

const MESSAGES: Record<FieldName, Record<string, string>> = {
  recipientName: {
    required: 'Enter the recipient’s name.',
    maxlength: 'The name must be 200 characters or fewer.',
  },
  street: { required: 'Enter the street and house number.' },
  postalCode: { required: 'Enter the postal code.' },
  city: { required: 'Enter the city.' },
  country: { required: 'Select a country.' },
  weightKg: {
    required: 'Enter the weight.',
    positive: 'Weight must be a positive number.',
    decimals: 'Use up to 2 decimals.',
    min: `Weight must be at least ${MIN_WEIGHT_KG} kg.`,
    max: `Weight must be ${MAX_WEIGHT_KG} kg or less.`,
  },
};

@Component({
  selector: 'app-create-shipment-modal',
  imports: [ReactiveFormsModule, LucideAngularModule, Button, Modal],
  templateUrl: './create-shipment-modal.html',
  styleUrl: './create-shipment-modal.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CreateShipmentModal {
  readonly shopLabel = input.required<string>();
  readonly closed = output<void>();
  readonly created = output<Shipment>();

  private readonly api = inject(ShipmentsApi);

  protected readonly countries = COUNTRIES;
  protected readonly minWeight = MIN_WEIGHT_KG;
  protected readonly maxWeight = MAX_WEIGHT_KG;

  protected readonly form = new FormGroup({
    recipientName: new FormControl('', {
      nonNullable: true,
      validators: [requiredText, Validators.maxLength(200)],
    }),
    street: new FormControl('', {
      nonNullable: true,
      validators: [requiredText],
    }),
    postalCode: new FormControl('', {
      nonNullable: true,
      validators: [requiredText],
    }),
    city: new FormControl('', {
      nonNullable: true,
      validators: [requiredText],
    }),
    country: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required],
    }),
    weightKg: new FormControl('', {
      nonNullable: true,
      validators: [weight],
    }),
  });

  protected readonly submitting = signal(false);
  // Banner text for failures that do not belong to a single field.
  protected readonly serverError = signal<string | null>(null);

  // Errors stay hidden until a field is left or submit is tried, so an empty form does not open full of red.
  private readonly submitAttempted = signal(false);

  private readonly firstField =
    viewChild.required<ElementRef<HTMLInputElement>>('firstField');

  constructor() {
    afterNextRender(() => this.firstField().nativeElement.focus());
  }

  protected errorFor(name: FieldName): string | null {
    const control = this.form.controls[name];
    if (!control.errors || !(control.touched || this.submitAttempted())) {
      return null;
    }
    const key = Object.keys(control.errors)[0];
    if (key === 'server') {
      return control.errors['server'] as string;
    }
    return MESSAGES[name][key] ?? 'This value is not valid.';
  }

  // Closing mid-request would hide whether the shipment was created.
  protected close(): void {
    if (!this.submitting()) {
      this.closed.emit();
    }
  }

  protected submit(): void {
    if (this.submitting()) {
      return;
    }
    this.submitAttempted.set(true);
    this.serverError.set(null);
    if (this.form.invalid) {
      this.focusFirstInvalid();
      return;
    }

    const raw = this.form.getRawValue();
    const country =
      this.countries.find((c) => c.code === raw.country)?.name ?? raw.country;
    const request = {
      recipient_name: raw.recipientName.trim(),
      // One line per part, the way an address is written on a label.
      address: [
        raw.street.trim(),
        `${raw.postalCode.trim()} ${raw.city.trim()}`,
        country,
      ].join('\n'),
      weight_kg: Number(raw.weightKg.trim().replace(',', '.')),
    };

    this.submitting.set(true);
    this.form.disable();
    this.api.create(request).subscribe({
      next: (res) => this.created.emit(res.shipment),
      error: (err: unknown) => {
        this.submitting.set(false);
        this.form.enable();
        this.showServerError(err);
      },
    });
  }

  private showServerError(err: unknown): void {
    const { message, fields, network } = parseApiError(err);
    const unplaced: string[] = [];
    for (const [apiField, text] of Object.entries(fields)) {
      const name = API_FIELD_TO_CONTROL[apiField];
      if (name) {
        // Angular drops this error again as soon as the user edits the field.
        this.form.controls[name].setErrors({
          server: `${FIELD_LABELS[name]} ${text}.`,
        });
      } else {
        unplaced.push(`${apiField} ${text}`);
      }
    }

    if (network) {
      this.serverError.set(
        'The connection to the server failed. Check it and try again.',
      );
    } else if (message) {
      this.serverError.set(`The server said: “${message}”. Try again.`);
    } else if (unplaced.length > 0) {
      this.serverError.set(`The server said: “${unplaced.join('; ')}”.`);
    } else if (Object.keys(fields).length > 0) {
      this.serverError.set('Check the highlighted fields and try again.');
    } else {
      this.serverError.set('Something went wrong. Please try again.');
    }
    this.focusFirstInvalid();
  }

  private focusFirstInvalid(): void {
    const names = Object.keys(this.form.controls) as FieldName[];
    const invalid = names.find((name) => this.form.controls[name].invalid);
    if (invalid) {
      document.getElementById(`shipment-${invalid}`)?.focus();
    }
  }
}
