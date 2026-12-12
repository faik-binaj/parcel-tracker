import { Injectable, computed, signal } from '@angular/core';
import { User } from '../models/user';

export interface ShopPreset {
  id: string;
  label: string;
  apiKey: string;
}

const KEY_STORAGE = 'pt_api_key';
const USER_STORAGE = 'pt_user';

@Injectable({ providedIn: 'root' })
export class AuthService {
  // Dev-only keys, safe to ship in-source and documented in the README.
  readonly presets: ShopPreset[] = [
    { id: 'shop-a', label: 'Shop A', apiKey: 'key_shop_a_dev' },
    { id: 'shop-b', label: 'Shop B', apiKey: 'key_shop_b_dev' },
  ];

  private readonly _apiKey = signal<string | null>(
    localStorage.getItem(KEY_STORAGE),
  );
  private readonly _user = signal<User | null>(readStoredUser());

  readonly apiKey = this._apiKey.asReadonly();
  readonly user = this._user.asReadonly();
  readonly isAuthenticated = computed(() => this._apiKey() !== null);

  // Prettify the backend's "shop-a" handle into "Shop A"; leave anything else untouched.
  readonly shopLabel = computed(() => {
    const name = this._user()?.name ?? '';
    return name.replace(/^shop-([a-z])$/i, (_, letter: string) => {
      return `Shop ${letter.toUpperCase()}`;
    });
  });

  login(key: string, user: User): void {
    localStorage.setItem(KEY_STORAGE, key);
    localStorage.setItem(USER_STORAGE, JSON.stringify(user));
    this._apiKey.set(key);
    this._user.set(user);
  }

  logout(): void {
    localStorage.removeItem(KEY_STORAGE);
    localStorage.removeItem(USER_STORAGE);
    this._apiKey.set(null);
    this._user.set(null);
  }
}

function readStoredUser(): User | null {
  const raw = localStorage.getItem(USER_STORAGE);
  if (!raw) {
    return null;
  }
  try {
    return JSON.parse(raw) as User;
  } catch {
    return null;
  }
}
