import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ShipmentStatus } from '../../../../core/models/shipment';
import { provideTestIcons } from '../../../../testing/shipments';
import { StatusProgress } from './status-progress';

describe('StatusProgress', () => {
  let fixture: ComponentFixture<StatusProgress>;
  let el: HTMLElement;

  async function render(status: ShipmentStatus, reached: ShipmentStatus) {
    TestBed.configureTestingModule({
      imports: [StatusProgress],
      providers: [provideTestIcons()],
    });
    fixture = TestBed.createComponent(StatusProgress);
    fixture.componentRef.setInput('status', status);
    fixture.componentRef.setInput('reached', reached);
    el = fixture.nativeElement;
    await fixture.whenStable();
  }

  const steps = () => Array.from(el.querySelectorAll('li'));
  const states = () => steps().map((li) => li.className);
  const note = (index: number) =>
    steps()[index].querySelector('.note')?.textContent?.trim();

  it('shows the five stages in order', async () => {
    await render('CREATED', 'CREATED');

    expect(
      steps().map((li) => li.querySelector('.label')?.textContent?.trim()),
    ).toEqual([
      'Created',
      'Picked up',
      'In transit',
      'Out for delivery',
      'Delivered',
    ]);
  });

  it('a new shipment is at the first stage, with the rest still to come', async () => {
    await render('CREATED', 'CREATED');

    expect(states()).toEqual([
      'current',
      'upcoming',
      'upcoming',
      'upcoming',
      'upcoming',
    ]);
    expect(note(0)).toBe('Current');
    expect(steps()[0].getAttribute('aria-current')).toBe('step');
  });

  it('earlier stages are done and the current one is marked', async () => {
    await render('IN_TRANSIT', 'IN_TRANSIT');

    expect(states()).toEqual([
      'done',
      'done',
      'current',
      'upcoming',
      'upcoming',
    ]);
    expect(note(2)).toBe('Current');
    expect(steps()[0].textContent).toContain('Completed');
    expect(steps()[4].textContent).toContain('Not reached yet');
  });

  it('a delivered shipment has every stage done and none "current"', async () => {
    await render('DELIVERED', 'DELIVERED');

    expect(states()).toEqual(['done', 'done', 'done', 'done', 'done']);
    expect(el.querySelector('.note')).toBeNull();
    expect(el.querySelector('[aria-current]')).toBeNull();
  });

  it('an exception is shown on the stage the parcel had reached', async () => {
    await render('EXCEPTION', 'OUT_FOR_DELIVERY');

    expect(states()).toEqual(['done', 'done', 'done', 'exception', 'upcoming']);
    expect(note(3)).toBe('Exception');
    expect(steps()[3].getAttribute('aria-current')).toBe('step');
  });
});
