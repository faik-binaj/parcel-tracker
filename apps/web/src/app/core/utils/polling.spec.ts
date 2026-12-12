import { TestBed } from '@angular/core/testing';
import { POLL_INTERVAL_MS, pollWhileVisible } from './polling';

describe('pollWhileVisible', () => {
  let visibility: DocumentVisibilityState;

  // jsdom never hides the tab, so the test drives the state and the event itself.
  function show(state: DocumentVisibilityState): void {
    visibility = state;
    document.dispatchEvent(new Event('visibilitychange'));
  }

  beforeEach(() => {
    jest.useFakeTimers();
    visibility = 'visible';
    jest
      .spyOn(document, 'visibilityState', 'get')
      .mockImplementation(() => visibility);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  function ticks(intervalMs: number) {
    let count = 0;
    const sub = pollWhileVisible(intervalMs, document).subscribe(() => count++);
    return { count: () => count, stop: () => sub.unsubscribe() };
  }

  it('defaults to every 5 seconds', () => {
    expect(TestBed.inject(POLL_INTERVAL_MS)).toBe(5000);
  });

  it('emits once per interval, and not at the start', () => {
    const t = ticks(5000);

    expect(t.count()).toBe(0);
    jest.advanceTimersByTime(4999);
    expect(t.count()).toBe(0);
    jest.advanceTimersByTime(1);
    expect(t.count()).toBe(1);
    jest.advanceTimersByTime(10_000);
    expect(t.count()).toBe(3);
    t.stop();
  });

  it('asks for nothing while the tab is hidden', () => {
    const t = ticks(5000);

    show('hidden');
    jest.advanceTimersByTime(60_000);

    expect(t.count()).toBe(0);
    t.stop();
  });

  it('catches up at once when the tab is shown again, then keeps the interval', () => {
    const t = ticks(5000);
    show('hidden');
    jest.advanceTimersByTime(60_000);

    show('visible');
    jest.advanceTimersByTime(0);
    expect(t.count()).toBe(1);

    jest.advanceTimersByTime(5000);
    expect(t.count()).toBe(2);
    t.stop();
  });

  it('does not start when the tab is already hidden', () => {
    visibility = 'hidden';
    const t = ticks(5000);

    jest.advanceTimersByTime(20_000);

    expect(t.count()).toBe(0);
    t.stop();
  });

  it('stops when unsubscribed', () => {
    const t = ticks(5000);
    jest.advanceTimersByTime(5000);

    t.stop();
    jest.advanceTimersByTime(20_000);

    expect(t.count()).toBe(1);
  });

  it('an interval of 0 turns polling off', () => {
    const t = ticks(0);

    jest.advanceTimersByTime(60_000);

    expect(t.count()).toBe(0);
  });
});
