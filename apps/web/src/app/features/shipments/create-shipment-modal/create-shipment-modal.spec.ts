import { ComponentFixture, TestBed } from '@angular/core/testing';
import { importProvidersFrom } from '@angular/core';
import { ChevronDown, CircleX, LucideAngularModule, X } from 'lucide-angular';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { CreateShipmentModal } from './create-shipment-modal';
import { Shipment } from '../../../core/models/shipment';

const createdShipment: Shipment = {
  id: '8b1f6c2e-5a4d-4c3b-9e2f-1a0b9c8d7e6f',
  tracking_number: 'PT-100234',
  recipient_name: 'Lena Hoffmann',
  address: 'Leopoldstraße 42\n80802 München\nGermany',
  weight_kg: 2.4,
  status: 'CREATED',
  status_occurred_at: '2026-12-12T10:00:00Z',
  created_at: '2026-12-12T10:00:00Z',
};

describe('CreateShipmentModal', () => {
  let fixture: ComponentFixture<CreateShipmentModal>;
  let el: HTMLElement;
  let created: Shipment[];
  let httpMock: HttpTestingController;
  let closedCount: number;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [CreateShipmentModal],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        importProvidersFrom(
          LucideAngularModule.pick({ X, CircleX, ChevronDown }),
        ),
      ],
    });
    fixture = TestBed.createComponent(CreateShipmentModal);
    fixture.componentRef.setInput('shopLabel', 'Shop A');
    created = [];
    closedCount = 0;
    httpMock = TestBed.inject(HttpTestingController);
    fixture.componentInstance.created.subscribe((v) => created.push(v));
    fixture.componentInstance.closed.subscribe(() => closedCount++);
    el = fixture.nativeElement;
    await fixture.whenStable();
  });

  afterEach(() => httpMock.verify());

  const submitButton = () =>
    el.querySelector('ui-button button[type="submit"]') as HTMLButtonElement;
  const cancelButton = () =>
    Array.from(el.querySelectorAll<HTMLButtonElement>('ui-button button')).find(
      (b) => b.textContent?.includes('Cancel'),
    ) as HTMLButtonElement;
  const alertText = () => el.querySelector('.alert')?.textContent;

  async function flushError(body: object | string, status: number) {
    httpMock
      .expectOne('/api/shipments')
      .flush(body, { status, statusText: 'Error' });
    await fixture.whenStable();
  }

  const field = (name: string) =>
    el.querySelector(`#shipment-${name}`) as
      | HTMLInputElement
      | HTMLSelectElement;
  const errorOf = (name: string) =>
    el.querySelector(`#shipment-${name}-error`)?.textContent?.trim();
  const allErrors = () => el.querySelectorAll('.error').length;

  async function type(name: string, value: string) {
    const input = field(name);
    input.value = value;
    input.dispatchEvent(
      new Event(input.tagName === 'SELECT' ? 'change' : 'input'),
    );
    input.dispatchEvent(new Event('blur'));
    await fixture.whenStable();
  }

  async function submit() {
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(
      new Event('submit', { cancelable: true }),
    );
    await fixture.whenStable();
  }

  async function fillValid() {
    await type('recipientName', 'Lena Hoffmann');
    await type('street', 'Leopoldstraße 42');
    await type('postalCode', '80802');
    await type('city', 'München');
    await type('country', 'DE');
    await type('weightKg', '2.4');
  }

  it('shows the heading, the shop, every field and the weight hint', () => {
    expect(el.querySelector('h2')?.textContent).toContain('New shipment');
    expect(el.textContent).toContain('For Shop A. All fields are required.');
    for (const name of [
      'recipientName',
      'street',
      'postalCode',
      'city',
      'country',
      'weightKg',
    ]) {
      expect(field(name)).not.toBeNull();
    }
    expect(el.querySelector('.hint')?.textContent).toContain(
      'Between 0.01 and 30 kg, up to 2 decimals.',
    );
  });

  it('opens without any error and with the recipient field focused', () => {
    expect(allErrors()).toBe(0);
    expect(document.activeElement).toBe(field('recipientName'));
  });

  it('submitting an empty form shows a message on every field and calls nothing', async () => {
    await submit();

    expect(errorOf('recipientName')).toBe('Enter the recipient’s name.');
    expect(errorOf('street')).toBe('Enter the street and house number.');
    expect(errorOf('postalCode')).toBe('Enter the postal code.');
    expect(errorOf('city')).toBe('Enter the city.');
    expect(errorOf('country')).toBe('Select a country.');
    expect(errorOf('weightKg')).toBe('Enter the weight.');
    expect(el.querySelector('.hint')).toBeNull();
    httpMock.expectNone('/api/shipments');
    expect(document.activeElement).toBe(field('recipientName'));
  });

  it('leaving a field empty shows only that field’s error', async () => {
    await type('recipientName', '');

    expect(errorOf('recipientName')).toBe('Enter the recipient’s name.');
    expect(allErrors()).toBe(1);
    expect(field('recipientName').classList.contains('invalid')).toBe(true);
    expect(field('recipientName').getAttribute('aria-invalid')).toBe('true');
  });

  it('whitespace alone does not count as a value', async () => {
    await type('recipientName', '   ');

    expect(errorOf('recipientName')).toBe('Enter the recipient’s name.');
  });

  it('an error disappears once the field is corrected', async () => {
    await type('city', '');
    expect(errorOf('city')).toBeDefined();

    await type('city', 'München');

    expect(errorOf('city')).toBeUndefined();
  });

  it.each([
    ['-2', 'Weight must be a positive number.'],
    ['0', 'Weight must be a positive number.'],
    ['abc', 'Weight must be a positive number.'],
    ['2.4kg', 'Weight must be a positive number.'],
    ['0.001', 'Use up to 2 decimals.'],
    ['2.345', 'Use up to 2 decimals.'],
    ['30.01', 'Weight must be 30 kg or less.'],
    ['100', 'Weight must be 30 kg or less.'],
  ])('weight "%s" is rejected with "%s"', async (value, message) => {
    await type('weightKg', value);

    expect(errorOf('weightKg')).toBe(message);
  });

  it.each(['0.01', '2.4', '2,4', '30', '.5', ' 7 '])(
    'weight "%s" is accepted',
    async (value) => {
      await type('weightKg', value);

      expect(errorOf('weightKg')).toBeUndefined();
    },
  );

  it('a valid form posts trimmed values, the address as three lines and the weight as a number', async () => {
    await fillValid();
    await type('recipientName', '  Lena Hoffmann ');
    await type('weightKg', '2,4');

    await submit();

    const req = httpMock.expectOne('/api/shipments');
    expect(req.request.method).toBe('POST');
    expect(req.request.body).toEqual({
      recipient_name: 'Lena Hoffmann',
      address: 'Leopoldstraße 42\n80802 München\nGermany',
      weight_kg: 2.4,
    });
    req.flush({ shipment: createdShipment });
  });

  it('with one invalid field, submit focuses it and calls nothing', async () => {
    await fillValid();
    await type('weightKg', '-2');

    await submit();

    httpMock.expectNone('/api/shipments');
    expect(document.activeElement).toBe(field('weightKg'));
  });

  it('on success emits the created shipment', async () => {
    await fillValid();
    await submit();

    httpMock.expectOne('/api/shipments').flush({ shipment: createdShipment });

    expect(created).toEqual([createdShipment]);
    expect(alertText()).toBeUndefined();
  });

  it('while the request is in flight the form is locked and cannot be closed or resubmitted', async () => {
    await fillValid();
    await submit();
    await submit();

    expect(submitButton().textContent).toContain('Creating…');
    expect(submitButton().disabled).toBe(true);
    expect(cancelButton().disabled).toBe(true);
    expect(field('recipientName').disabled).toBe(true);
    expect(field('country').disabled).toBe(true);

    // Closing now would leave the user not knowing whether the shipment exists.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    (el.querySelector('button[aria-label="Close"]') as HTMLElement).click();
    expect(closedCount).toBe(0);

    const requests = httpMock.match('/api/shipments');
    expect(requests).toHaveLength(1);
    requests[0].flush({ shipment: createdShipment });
  });

  it('shows the API’s field errors on the matching inputs and unlocks the form', async () => {
    await fillValid();
    await submit();

    await flushError(
      {
        error: {
          recipient_name: 'must not exceed 200 bytes',
          address: 'must not exceed 500 bytes',
          weight_kg: 'must not exceed 1000 kg',
        },
      },
      422,
    );

    expect(errorOf('recipientName')).toBe(
      'Recipient name must not exceed 200 bytes.',
    );
    expect(errorOf('street')).toBe('Address must not exceed 500 bytes.');
    expect(errorOf('weightKg')).toBe('Weight must not exceed 1000 kg.');
    expect(alertText()).toContain('Shipment not created');
    expect(alertText()).toContain(
      'Check the highlighted fields and try again.',
    );
    expect(created).toEqual([]);
    expect(submitButton().disabled).toBe(false);
    expect(submitButton().textContent).toContain('Create shipment');
    expect(field('recipientName').disabled).toBe(false);
    expect(document.activeElement).toBe(field('recipientName'));
  });

  it('a field error from the API clears once that field is edited', async () => {
    await fillValid();
    await submit();
    await flushError({ error: { weight_kg: 'must not exceed 1000 kg' } }, 422);
    expect(errorOf('weightKg')).toBeDefined();

    await type('weightKg', '3');

    expect(errorOf('weightKg')).toBeUndefined();
  });

  it('a field the form does not have is reported in the banner, not dropped', async () => {
    await fillValid();
    await submit();

    await flushError({ error: { carrier: 'is not available' } }, 422);

    expect(alertText()).toContain('carrier is not available');
  });

  it.each([
    [400, 'body contains unknown key "status"'],
    [
      500,
      'the server encountered a problem and could not process your request',
    ],
  ])(
    'a %i shows the server’s message in the banner',
    async (status, message) => {
      await fillValid();
      await submit();

      await flushError({ error: message }, status);

      expect(alertText()).toContain('Shipment not created');
      expect(alertText()).toContain(`The server said: “${message}”`);
      expect(allErrors()).toBe(0);
      expect(submitButton().disabled).toBe(false);
    },
  );

  it('no connection shows a connection message', async () => {
    await fillValid();
    await submit();

    httpMock
      .expectOne('/api/shipments')
      .error(new ProgressEvent('error'), { status: 0 });
    await fixture.whenStable();

    expect(alertText()).toContain('The connection to the server failed.');
  });

  it('an error response that is not from the API still shows a message', async () => {
    await fillValid();
    await submit();

    await flushError('<html>Bad Gateway</html>', 502);

    expect(alertText()).toContain('Something went wrong. Please try again.');
  });

  it('a retry clears the previous banner and can succeed', async () => {
    await fillValid();
    await submit();
    await flushError({ error: 'temporary failure' }, 500);

    await submit();

    expect(alertText()).toBeUndefined();
    httpMock.expectOne('/api/shipments').flush({ shipment: createdShipment });
    expect(created).toEqual([createdShipment]);
  });

  it('Cancel, the close button, Escape and the backdrop all close the modal', () => {
    const cancel = Array.from(el.querySelectorAll('ui-button')).find((b) =>
      b.textContent?.includes('Cancel'),
    ) as HTMLElement;
    cancel.click();
    (el.querySelector('button[aria-label="Close"]') as HTMLElement).click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    (el.querySelector('ui-modal') as HTMLElement).click();

    expect(closedCount).toBe(4);
  });

  it('a click inside the panel does not close the modal', () => {
    (el.querySelector('h2') as HTMLElement).click();
    field('city').click();

    expect(closedCount).toBe(0);
  });

  // Cancel sits inside the form: as a submit button it would validate instead of closing.
  it('Cancel does not submit the form', () => {
    const cancel = Array.from(el.querySelectorAll('ui-button button')).find(
      (b) => b.textContent?.includes('Cancel'),
    ) as HTMLButtonElement;

    expect(cancel.type).toBe('button');
  });
});
