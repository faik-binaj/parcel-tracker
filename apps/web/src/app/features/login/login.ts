import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { catchError, forkJoin, map, of, timer } from 'rxjs';
import { LucideAngularModule } from 'lucide-angular';
import { Card } from '../../components/card/card';
import { Button } from '../../components/button/button';
import { PasswordInput } from '../../components/password-input/password-input';
import { Spinner } from '../../components/spinner/spinner';
import { AuthService, ShopPreset } from '../../core/auth/auth';
import { AuthApi } from '../../core/api/auth-api';

type LoginError = 'none' | 'invalid' | 'generic';

// Keep the signing-in feedback perceptible; the API is near-instant against a local backend.
const MIN_LOADING_MS = 650;

@Component({
  selector: 'app-login',
  imports: [LucideAngularModule, Card, Button, PasswordInput, Spinner],
  templateUrl: './login.html',
  styleUrl: './login.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly authApi = inject(AuthApi);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly presets = this.auth.presets;
  protected readonly apiKey = signal('');
  protected readonly loading = signal(false);
  // Which preset (if any) is currently signing in, for a per-button spinner.
  protected readonly loadingPresetId = signal<string | null>(null);
  protected readonly error = signal<LoginError>('none');
  protected readonly expired = signal(
    this.route.snapshot.queryParamMap.get('expired') === '1',
  );

  protected loginWithPreset(preset: ShopPreset): void {
    this.apiKey.set(preset.apiKey);
    this.loadingPresetId.set(preset.id);
    this.attempt(preset.apiKey);
  }

  protected submitKey(): void {
    this.attempt(this.apiKey().trim());
  }

  // Prove the key against GET /api/me before committing it, so a bad key never reaches the app.
  private attempt(key: string): void {
    if (this.loading()) {
      return;
    }
    if (!key) {
      this.error.set('invalid');
      this.loadingPresetId.set(null);
      return;
    }
    this.loading.set(true);
    this.error.set('none');
    this.expired.set(false);

    // Catch the error into a value so the min-delay timer below applies to failure too, not just success.
    const probe$ = this.authApi.me(key).pipe(
      map((res) => ({ kind: 'ok' as const, user: res.user })),
      catchError((err) => of({ kind: 'err' as const, status: err?.status })),
    );

    forkJoin({ outcome: probe$, _min: timer(MIN_LOADING_MS) }).subscribe(
      ({ outcome }) => {
        if (outcome.kind === 'err') {
          this.loading.set(false);
          this.loadingPresetId.set(null);
          this.error.set(outcome.status === 401 ? 'invalid' : 'generic');
          return;
        }
        // Keep the spinner up through the navigation (component is destroyed).
        this.auth.login(key, outcome.user);
        this.router.navigate(['/shipments']);
      },
    );
  }
}
