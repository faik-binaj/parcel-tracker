import { InjectionToken } from '@angular/core';
import {
  EMPTY,
  Observable,
  distinctUntilChanged,
  fromEvent,
  map,
  startWith,
  switchMap,
  timer,
} from 'rxjs';

// How often the pages ask for fresh data; 0 turns polling off, which the tests use.
export const POLL_INTERVAL_MS = new InjectionToken<number>('POLL_INTERVAL_MS', {
  providedIn: 'root',
  factory: () => 5000,
});

// How the page stands with the server: not heard back yet, up to date, or the last refresh failed.
export type LiveState = 'connecting' | 'live' | 'paused';

/**
 * Emits every `intervalMs` while the tab is visible. A hidden tab asks for nothing, and catches up
 * at once when it is shown again, so the user never looks at data older than one interval.
 */
export function pollWhileVisible(
  intervalMs: number,
  doc: Document,
): Observable<void> {
  if (intervalMs <= 0) {
    return EMPTY;
  }
  return fromEvent(doc, 'visibilitychange').pipe(
    startWith(null),
    map(() => doc.visibilityState !== 'hidden'),
    distinctUntilChanged(),
    switchMap((visible, index) => {
      if (!visible) {
        return EMPTY;
      }
      // The first load is the page's own; only a tab coming back needs an immediate refresh.
      return timer(index === 0 ? intervalMs : 0, intervalMs);
    }),
    map(() => undefined),
  );
}
