import { TestBed } from '@angular/core/testing';
import { AuthService } from './auth';
import { User } from '../models/user';

const shopA: User = {
  id: '11111111-1111-1111-1111-111111111111',
  name: 'shop-a',
  created_at: '2026-12-01T10:00:00Z',
};

// The service reads localStorage in its field initialisers, so storage must be
// arranged before the first inject().
function createService(): AuthService {
  return TestBed.inject(AuthService);
}

describe('AuthService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
  });

  it('starts signed out when nothing is stored', () => {
    const auth = createService();

    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.apiKey()).toBeNull();
    expect(auth.user()).toBeNull();
    expect(auth.shopLabel()).toBe('');
  });

  it('login exposes the key and user and persists them', () => {
    const auth = createService();

    auth.login('key_shop_a_dev', shopA);

    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.apiKey()).toBe('key_shop_a_dev');
    expect(auth.user()).toEqual(shopA);
    expect(localStorage.getItem('pt_api_key')).toBe('key_shop_a_dev');
    expect(JSON.parse(localStorage.getItem('pt_user') ?? 'null')).toEqual(
      shopA,
    );
  });

  it('restores the session from storage, so a page reload stays signed in', () => {
    localStorage.setItem('pt_api_key', 'key_shop_a_dev');
    localStorage.setItem('pt_user', JSON.stringify(shopA));

    const auth = createService();

    expect(auth.isAuthenticated()).toBe(true);
    expect(auth.user()).toEqual(shopA);
  });

  it('logout clears state and storage', () => {
    const auth = createService();
    auth.login('key_shop_a_dev', shopA);

    auth.logout();

    expect(auth.isAuthenticated()).toBe(false);
    expect(auth.apiKey()).toBeNull();
    expect(auth.user()).toBeNull();
    expect(localStorage.getItem('pt_api_key')).toBeNull();
    expect(localStorage.getItem('pt_user')).toBeNull();
  });

  it('ignores a corrupted stored user instead of crashing at startup', () => {
    localStorage.setItem('pt_api_key', 'key_shop_a_dev');
    localStorage.setItem('pt_user', '{not json');

    const auth = createService();

    expect(auth.user()).toBeNull();
    expect(auth.isAuthenticated()).toBe(true);
  });

  describe('shopLabel', () => {
    it.each([
      ['shop-a', 'Shop A'],
      ['shop-b', 'Shop B'],
      ['SHOP-C', 'Shop C'],
      ['Acme Outdoor', 'Acme Outdoor'],
      ['shop-ab', 'shop-ab'],
    ])('renders %s as %s', (name, expected) => {
      const auth = createService();

      auth.login('some-key', { ...shopA, name });

      expect(auth.shopLabel()).toBe(expected);
    });
  });

  it('offers the two seeded shops as presets', () => {
    const auth = createService();

    expect(auth.presets.map((p) => p.id)).toEqual(['shop-a', 'shop-b']);
    expect(new Set(auth.presets.map((p) => p.apiKey)).size).toBe(2);
  });
});
