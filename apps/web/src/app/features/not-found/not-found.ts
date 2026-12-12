import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LucideAngularModule } from 'lucide-angular';

// Shown for any URL the app does not know, so a mistyped link is explained and not silently redirected.
@Component({
  selector: 'app-not-found',
  imports: [RouterLink, LucideAngularModule],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <main class="page">
      <span class="icon" aria-hidden="true">
        <lucide-icon name="compass" [size]="24"></lucide-icon>
      </span>
      <p class="code">Error 404</p>
      <h1>Page not found</h1>
      <p class="message">
        This page doesn’t exist or has moved. Your shipments are still where you
        left them.
      </p>
      <a routerLink="/shipments" class="action">
        <lucide-icon name="arrow-left" [size]="16"></lucide-icon>
        Go to shipments
      </a>
    </main>
  `,
  styles: [
    `
      .page {
        display: flex;
        flex-direction: column;
        align-items: center;
        /* Top bar is 60px; the rest of the screen centres the message. */
        min-height: calc(100vh - 60px);
        justify-content: center;
        padding: var(--space-5);
        text-align: center;
      }
      .icon {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 64px;
        height: 64px;
        color: var(--color-text-muted);
        background: var(--color-surface);
        border: 1px solid var(--color-border);
        border-radius: 50%;
      }
      .code {
        margin-top: var(--space-4);
        font-family: var(--font-mono);
        font-size: 13px;
        font-weight: 600;
        color: var(--color-text-muted);
      }
      h1 {
        margin-top: var(--space-4);
        font-size: 24px;
        font-weight: 700;
      }
      .message {
        max-width: 420px;
        margin-top: var(--space-3);
        font-size: 14px;
        line-height: 1.5;
        color: var(--color-text-muted);
      }
      .action {
        display: inline-flex;
        align-items: center;
        gap: var(--space-2);
        margin-top: var(--space-4);
        padding: 10px var(--space-4);
        font-size: 14px;
        font-weight: 600;
        color: var(--color-on-primary);
        text-decoration: none;
        background: var(--color-primary);
        border-radius: var(--radius);
      }
      .action:hover {
        background: var(--color-primary-hover);
      }
      .action:focus-visible {
        outline: 2px solid var(--color-primary);
        outline-offset: 2px;
      }
    `,
  ],
})
export class NotFound {}
