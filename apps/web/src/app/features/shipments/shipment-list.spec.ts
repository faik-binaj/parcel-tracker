import { ComponentFixture, TestBed } from '@angular/core/testing';
import { importProvidersFrom } from '@angular/core';
import { Router } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import {
  ChevronDown,
  CircleCheck,
  CircleX,
  LucideAngularModule,
  Package,
  Plus,
  X,
} from 'lucide-angular';
import { ShipmentList } from './shipment-list';
import { AuthService } from '../../core/auth/auth';

describe('ShipmentList', () => {
  let fixture: ComponentFixture<ShipmentList>;
  let el: HTMLElement;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [ShipmentList],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        importProvidersFrom(
          LucideAngularModule.pick({
            Package,
            Plus,
            X,
            CircleX,
            CircleCheck,
            ChevronDown,
          }),
        ),
        { provide: Router, useValue: { navigate: jest.fn() } },
      ],
    });
    TestBed.inject(AuthService).login('key_shop_a_dev', {
      id: '1',
      name: 'shop-a',
      created_at: '2026-12-01T10:00:00Z',
    });
    fixture = TestBed.createComponent(ShipmentList);
    el = fixture.nativeElement;
    await fixture.whenStable();
  });

  const newShipmentButton = () =>
    Array.from(el.querySelectorAll('ui-button')).find((b) =>
      b.textContent?.includes('New shipment'),
    ) as HTMLElement;
  const modal = () => el.querySelector('app-create-shipment-modal');

  it('has no modal until "New shipment" is clicked', () => {
    expect(newShipmentButton()).toBeDefined();
    expect(modal()).toBeNull();
  });

  it('"New shipment" opens the form for the signed-in shop', async () => {
    newShipmentButton().click();
    await fixture.whenStable();

    expect(modal()).not.toBeNull();
    expect(modal()?.textContent).toContain(
      'For Shop A. All fields are required.',
    );
  });

  it('cancelling closes the modal, and reopening starts with an empty form', async () => {
    newShipmentButton().click();
    await fixture.whenStable();
    const name = el.querySelector(
      '#shipment-recipientName',
    ) as HTMLInputElement;
    name.value = 'Lena';
    name.dispatchEvent(new Event('input'));

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await fixture.whenStable();
    expect(modal()).toBeNull();

    newShipmentButton().click();
    await fixture.whenStable();
    expect(
      (el.querySelector('#shipment-recipientName') as HTMLInputElement).value,
    ).toBe('');
  });

  describe('after a shipment is created', () => {
    let writeText: jest.Mock;

    async function createShipment() {
      newShipmentButton().click();
      await fixture.whenStable();
      const set = (id: string, value: string, event = 'input') => {
        const input = el.querySelector(`#shipment-${id}`) as HTMLInputElement;
        input.value = value;
        input.dispatchEvent(new Event(event));
      };
      set('recipientName', 'Lena Hoffmann');
      set('street', 'Leopoldstraße 42');
      set('postalCode', '80802');
      set('city', 'München');
      set('country', 'DE', 'change');
      set('weightKg', '2.4');
      (el.querySelector('form') as HTMLFormElement).dispatchEvent(
        new Event('submit', { cancelable: true }),
      );
      TestBed.inject(HttpTestingController)
        .expectOne('/api/shipments')
        .flush({
          shipment: {
            id: '8b1f6c2e-5a4d-4c3b-9e2f-1a0b9c8d7e6f',
            tracking_number: 'PT-100234',
            recipient_name: 'Lena Hoffmann',
            address: 'Leopoldstraße 42\n80802 München\nGermany',
            weight_kg: 2.4,
            status: 'CREATED',
            status_occurred_at: '2026-12-12T10:00:00Z',
            created_at: '2026-12-12T10:00:00Z',
          },
        });
      await fixture.whenStable();
    }

    beforeEach(async () => {
      writeText = jest.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, 'clipboard', {
        value: { writeText },
        configurable: true,
      });
      await createShipment();
    });

    const toast = () => el.querySelector('ui-toast');

    it('closes the modal and confirms with the tracking number', () => {
      expect(modal()).toBeNull();
      expect(toast()?.textContent).toContain('Shipment created');
      expect(toast()?.textContent).toContain('PT-100234');
    });

    it('Copy puts the tracking number on the clipboard', async () => {
      (toast()?.querySelector('.copy') as HTMLElement).click();
      await fixture.whenStable();

      expect(writeText).toHaveBeenCalledWith('PT-100234');
      expect(toast()?.querySelector('.copy')?.textContent).toContain('Copied');
    });

    it('opening the form again removes the old confirmation', async () => {
      newShipmentButton().click();
      await fixture.whenStable();

      expect(modal()).not.toBeNull();
      expect(toast()).toBeNull();
    });

    it('the toast can be dismissed', async () => {
      (
        toast()?.querySelector('button[aria-label="Dismiss"]') as HTMLElement
      ).click();
      await fixture.whenStable();

      expect(toast()).toBeNull();
    });
  });
});
