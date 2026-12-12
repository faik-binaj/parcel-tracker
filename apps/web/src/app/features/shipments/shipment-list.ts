import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { LucideAngularModule } from 'lucide-angular';
import { Button } from '../../components/button/button';
import { AuthService } from '../../core/auth/auth';

// Placeholder proving the login round-trip (signed-in shop + log out); real list/filter/pagination comes later.
@Component({
  selector: 'app-shipment-list',
  imports: [LucideAngularModule, Button],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <header class="topbar">
      <span class="brand">
        <span class="brand__logo">
          <lucide-icon name="package" [size]="16"></lucide-icon>
        </span>
        Parcel Tracker
      </span>
      <span class="who"
        >Signed in to <strong>{{ auth.shopLabel() }}</strong></span
      >
      <ui-button variant="ghost" size="sm" (click)="logout()"
        >Log out</ui-button
      >
    </header>

    <main class="body">
      <h1>Shipments</h1>
    </main>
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
      .who {
        margin-left: auto;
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

  protected logout(): void {
    this.auth.logout();
    this.router.navigate(['/login']);
  }
}
