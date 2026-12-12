import { Injectable, signal } from '@angular/core';
import { Shipment } from '../../core/models/shipment';

/**
 * Whether the new-shipment form is open, and which shipment was just created.
 * A service so any page can open the form (top bar, empty state) while the shell renders it once.
 */
@Injectable({ providedIn: 'root' })
export class CreateShipmentDialog {
  private readonly _isOpen = signal(false);
  private readonly _created = signal<Shipment | null>(null);

  readonly isOpen = this._isOpen.asReadonly();
  // Drives the "Shipment created" confirmation until it is dismissed.
  readonly created = this._created.asReadonly();

  // A confirmation for the previous shipment would be misleading next to a new form.
  open(): void {
    this._created.set(null);
    this._isOpen.set(true);
  }

  close(): void {
    this._isOpen.set(false);
  }

  confirm(shipment: Shipment): void {
    this._isOpen.set(false);
    this._created.set(shipment);
  }

  dismissConfirmation(): void {
    this._created.set(null);
  }

  // On sign-out: the next shop must not see the previous shop's tracking number.
  reset(): void {
    this._isOpen.set(false);
    this._created.set(null);
  }
}
