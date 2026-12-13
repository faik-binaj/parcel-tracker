import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTestIcons } from '../../testing/shipments';
import { Toast } from './toast';

describe('Toast', () => {
  let fixture: ComponentFixture<Toast>;
  let dismissed: number;

  beforeEach(() => {
    jest.useFakeTimers();
    TestBed.configureTestingModule({
      imports: [Toast],
      providers: [provideTestIcons()],
    });
    fixture = TestBed.createComponent(Toast);
    dismissed = 0;
    fixture.componentInstance.dismissed.subscribe(() => dismissed++);
  });

  afterEach(() => jest.useRealTimers());

  const dismissButton = () =>
    fixture.nativeElement.querySelector(
      'button[aria-label="Dismiss"]',
    ) as HTMLElement;

  it('is announced to screen readers without taking focus', () => {
    fixture.detectChanges();

    expect(fixture.nativeElement.getAttribute('role')).toBe('status');
  });

  it('stays until the user dismisses it when no time is given', () => {
    fixture.detectChanges();

    jest.advanceTimersByTime(60_000);
    expect(dismissed).toBe(0);

    dismissButton().click();
    expect(dismissed).toBe(1);
  });

  it('dismisses itself after the given time, once', () => {
    fixture.componentRef.setInput('autoDismissMs', 500);
    fixture.detectChanges();

    jest.advanceTimersByTime(499);
    expect(dismissed).toBe(0);

    jest.advanceTimersByTime(1);
    expect(dismissed).toBe(1);

    jest.advanceTimersByTime(5000);
    expect(dismissed).toBe(1);
  });

  it('can still be dismissed by the user before the time is up', () => {
    fixture.componentRef.setInput('autoDismissMs', 500);
    fixture.detectChanges();

    dismissButton().click();

    expect(dismissed).toBe(1);
  });

  // The owner removes a dismissed toast; its timer must not fire afterwards for a toast that is gone.
  it('does not dismiss after it has been removed', () => {
    fixture.componentRef.setInput('autoDismissMs', 500);
    fixture.detectChanges();

    fixture.destroy();
    jest.advanceTimersByTime(1000);

    expect(dismissed).toBe(0);
  });
});
