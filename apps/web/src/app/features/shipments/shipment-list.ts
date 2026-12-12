import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { LucideAngularModule } from 'lucide-angular';
import { Button } from '../../components/button/button';
import { Toast } from '../../components/toast/toast';
import { AuthService } from '../../core/auth/auth';
import { Shipment } from '../../core/models/shipment';
import { CreateShipmentModal } from './create-shipment-modal/create-shipment-modal';

// Placeholder proving the login round-trip (signed-in shop + log out); real list/filter/pagination comes later.
@Component({
  selector: 'app-shipment-list',
  imports: [LucideAngularModule, Button, Toast, CreateShipmentModal],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="topbar">
      <span class="brand">
        <span class="brand__logo">
          <lucide-icon name="package" [size]="16"></lucide-icon>
        </span>
        Parcel Tracker
      </span>
      <ui-button class="new" size="sm" (click)="openCreate()">
        <lucide-icon name="plus" [size]="16"></lucide-icon>
        New shipment
      </ui-button>
      <span class="who">
        Signed in to <strong>{{ auth.shopLabel() }}</strong>
      </span>
      <ui-button variant="ghost" size="sm" (click)="logout()"
        >Log out</ui-button
      >
    </header>

    <main class="body">
      <h1>Shipments</h1>
    </main>

    @if (creating()) {
      <app-create-shipment-modal
        [shopLabel]="auth.shopLabel()"
        (closed)="creating.set(false)"
        (created)="onCreated($event)"
      />
    }

    @if (createdShipment(); as shipment) {
      <ui-toast (dismissed)="createdShipment.set(null)">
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
      .topbar {
        display: flex;
        align-items: center;
        gap: var(--space-4);
        padding: var(--space-3) var(--space-5);
        background: var(--color-surface);
        border-bottom: 1px solid var(--color-border);
      }
      .brand {
        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
        font-weight: 600;
      }
      .brand__logo {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 26px;
        height: 26px;
        border-radius: var(--radius-sm);
        background: var(--color-primary);
        color: var(--color-on-primary);
      }
      .new {
        margin-left: auto;
      }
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
      .who {
        font-size: 14px;
        color: var(--color-text-muted);
      }
      .body {
        padding: var(--space-6) var(--space-5);
      }
      .body h1 {
        font-size: 24px;
        font-weight: 700;
      }
      .body p {
        margin-top: var(--space-2);
        color: var(--color-text-muted);
      }
    `,
  ],
})
export class ShipmentList {
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly creating = signal(false);
  protected readonly createdShipment = signal<Shipment | null>(null);
  protected readonly copied = signal(false);

  // A confirmation for the previous shipment would be misleading next to a new form.
  protected openCreate(): void {
    this.createdShipment.set(null);
    this.creating.set(true);
  }

  protected onCreated(shipment: Shipment): void {
    this.creating.set(false);
    this.copied.set(false);
    this.createdShipment.set(shipment);
  }

  protected async copyTrackingNumber(): Promise<void> {
    const shipment = this.createdShipment();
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

  protected logout(): void {
    this.auth.logout();
    this.router.navigate(['/login']);
  }
}
