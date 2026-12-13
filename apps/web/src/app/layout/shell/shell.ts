import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  InjectionToken,
  effect,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterOutlet } from '@angular/router';
import { Toast } from '../../components/toast/toast';
import { AuthService } from '../../core/auth/auth';
import { Shipment } from '../../core/models/shipment';
import { CreateShipmentDialog } from '../../features/shipments/create-shipment-dialog';
import { CreateShipmentModal } from '../../features/shipments/create-shipment-modal/create-shipment-modal';
import { TopBar } from '../top-bar/top-bar';

export const CONFIRMATION_MS = new InjectionToken<number>('CONFIRMATION_MS', {
  providedIn: 'root',
  factory: () => 500,
});

/**
 * Frame around every signed-in page: the top bar, the page itself, and the new-shipment form with its confirmation.
 */
@Component({
  selector: 'app-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, TopBar, Toast, CreateShipmentModal],
  template: `
    <app-top-bar
      [shopLabel]="auth.shopLabel()"
      (newShipment)="dialog.open()"
      (switchShop)="logout()"
      (logout)="logout()"
    />

    <router-outlet />

    @if (dialog.isOpen()) {
      <app-create-shipment-modal
        [shopLabel]="auth.shopLabel()"
        (closed)="dialog.close()"
        (created)="onCreated($event)"
      />
    }

    @if (dialog.created(); as shipment) {
      <ui-toast
        [autoDismissMs]="confirmationMs"
        (dismissed)="dialog.dismissConfirmation()"
      >
        Shipment created · tracking number
        <strong class="tracking">{{ shipment.tracking_number }}</strong>
        <button type="button" class="copy" (click)="copyTrackingNumber()">
          {{ copied() ? 'Copied' : 'Copy' }}
        </button>
      </ui-toast>
    }
  `,
  styles: [
    `
      .tracking {
        font-family: var(--font-mono);
      }
      .copy {
        margin-left: var(--space-3);
        padding: 0;
        font-size: 14px;
        font-weight: 600;
        color: #a5b4fc;
        background: none;
        border: none;
        cursor: pointer;
      }
    `,
  ],
})
export class Shell {
  protected readonly auth = inject(AuthService);
  protected readonly dialog = inject(CreateShipmentDialog);
  private readonly router = inject(Router);

  protected readonly confirmationMs = inject(CONFIRMATION_MS);
  protected readonly copied = signal(false);

  constructor() {
    // "Copied" belongs to one confirmation; a new one starts with "Copy" again.
    effect(() => {
      this.dialog.created();
      this.copied.set(false);
    });
    // Covers every way of leaving the signed-in area, including an expired key.
    inject(DestroyRef).onDestroy(() => this.dialog.reset());
  }

  // The new shipment's own page is the natural place to land: it shows what was just saved.
  protected onCreated(shipment: Shipment): void {
    this.dialog.confirm(shipment);
    this.router.navigate(['/shipments', shipment.id]);
  }

  protected async copyTrackingNumber(): Promise<void> {
    const shipment = this.dialog.created();
    if (!shipment) {
      return;
    }
    try {
      await navigator.clipboard.writeText(shipment.tracking_number);
      this.copied.set(true);
    } catch {
      // Clipboard access can be denied; the number stays visible to copy by hand.
    }
  }

  // Switching shop is signing out and choosing again: there is one key per session.
  protected logout(): void {
    this.auth.logout();
    this.router.navigate(['/login']);
  }
}
