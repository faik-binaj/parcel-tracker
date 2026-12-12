import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { LucideAngularModule } from 'lucide-angular';
import { Button } from '../../components/button/button';

/**
 * The app's top bar. It only reports what was clicked; the page decides what happens.
 * Usage: <app-top-bar [shopLabel]="'Shop A'" (newShipment)="open()" (switchShop)="leave()" (logout)="leave()" />
 */
@Component({
  selector: 'app-top-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, RouterLinkActive, LucideAngularModule, Button],
  template: `
    <div class="inner">
      <span class="brand">
        <span class="brand__logo">
          <lucide-icon name="package" [size]="16"></lucide-icon>
        </span>
        Parcel Tracker
      </span>

      <nav aria-label="Main">
        <a
          routerLink="/shipments"
          routerLinkActive="active"
          ariaCurrentWhenActive="page"
          >Shipments</a
        >
      </nav>

      <ui-button class="new" size="sm" (click)="newShipment.emit()">
        <lucide-icon name="plus" [size]="16"></lucide-icon>
        New shipment
      </ui-button>

      <span class="who">
        <lucide-icon name="store" [size]="16"></lucide-icon>
        <span>
          <small>Signed in to</small>
          <strong>{{ shopLabel() }}</strong>
        </span>
      </span>

      <button type="button" class="link" (click)="switchShop.emit()">
        <lucide-icon name="arrow-left-right" [size]="14"></lucide-icon>
        Switch shop
      </button>
      <button type="button" class="link" (click)="logout.emit()">
        <lucide-icon name="log-out" [size]="14"></lucide-icon>
        Log out
      </button>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        background: var(--color-surface);
        border-bottom: 1px solid var(--color-border);
      }
      .inner {
        display: flex;
        align-items: center;
        gap: var(--space-5);
        max-width: 1200px;
        height: 60px;
        margin: 0 auto;
        padding: 0 var(--space-5);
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
      nav {
        align-self: stretch;
        display: flex;
      }
      nav a {
        display: inline-flex;
        align-items: center;
        padding: 0 var(--space-1);
        font-size: 14px;
        font-weight: 500;
        color: var(--color-text-muted);
        text-decoration: none;
        border-bottom: 2px solid transparent;
      }
      nav a.active {
        color: var(--color-text);
        border-bottom-color: var(--color-primary);
      }
      .new {
        margin-left: auto;
      }
      .who {
        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
        padding-left: var(--space-5);
        color: var(--color-text-muted);
        border-left: 1px solid var(--color-border);
      }
      .who span {
        display: flex;
        flex-direction: column;
        line-height: 1.2;
      }
      .who small {
        font-size: 11px;
      }
      .who strong {
        font-size: 13px;
        color: var(--color-text);
      }
      .link {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: var(--space-2);
        font-size: 13px;
        font-weight: 500;
        color: var(--color-primary);
        background: none;
        border: none;
        border-radius: var(--radius-sm);
        cursor: pointer;
      }
      .link:hover {
        background: var(--color-info-bg);
      }
    `,
  ],
})
export class TopBar {
  readonly shopLabel = input.required<string>();

  readonly newShipment = output<void>();
  readonly switchShop = output<void>();
  readonly logout = output<void>();
}
