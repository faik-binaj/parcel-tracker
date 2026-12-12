import { DOCUMENT } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, map, of, switchMap } from 'rxjs';
import { ShipmentsApi } from '../../../core/api/shipments-api';
import { ShipmentDetail } from '../../../core/models/shipment';
import {
  LiveState,
  POLL_INTERVAL_MS,
  pollWhileVisible,
} from '../../../core/utils/polling';

// What the page should show; exactly one at a time.
export type DetailView = 'loading' | 'ready' | 'not-found' | 'error';

// A silent request is a background refresh: it must never replace what is on screen with a skeleton or an error.
interface Request {
  id: string;
  silent: boolean;
}

type LoadResult =
  | { view: 'ready'; shipment: ShipmentDetail }
  | { view: 'not-found' }
  | { view: 'error'; offline: boolean };

/**
 * State of the shipment detail page: the shipment, which view to show, and how fresh it is.
 * Provided by the page, so it lives and dies with it.
 */
@Injectable()
export class ShipmentDetailStore {
  private readonly api = inject(ShipmentsApi);

  private readonly _view = signal<DetailView>('loading');
  private readonly _shipment = signal<ShipmentDetail | null>(null);
  private readonly _offline = signal(false);
  private readonly _live = signal<LiveState>('connecting');
  private readonly _updatedAt = signal<Date | null>(null);
  private readonly _checkedAt = signal<Date | null>(null);
  private readonly _newEventIds = signal<ReadonlySet<string>>(new Set());
  private id = '';
  // Stops a slow refresh from being cancelled and restarted by every tick, which would never let it finish.
  private refreshing = false;

  readonly view = this._view.asReadonly();
  readonly shipment = this._shipment.asReadonly();
  // True when the last failure was "no answer at all" and not an error from the server.
  readonly offline = this._offline.asReadonly();
  readonly live = this._live.asReadonly();
  // When the data on screen was last confirmed by the server.
  readonly updatedAt = this._updatedAt.asReadonly();
  // When the server was last asked, successfully or not; the page's clock for "3 min ago".
  readonly checkedAt = this._checkedAt.asReadonly();
  // Events that arrived while the page was open, so the user can see what changed.
  readonly newEventIds = this._newEventIds.asReadonly();

  private readonly requests = new Subject<Request>();

  constructor() {
    this.requests
      .pipe(
        // switchMap drops a slow earlier answer when the user has already moved to another shipment.
        switchMap((request) =>
          this.api.get(request.id).pipe(
            map(
              (res): LoadResult => ({ view: 'ready', shipment: res.shipment }),
            ),
            catchError((err: unknown) => of(this.failure(err))),
            map((result) => ({ result, silent: request.silent })),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe(({ result, silent }) => this.apply(result, silent));

    pollWhileVisible(inject(POLL_INTERVAL_MS), inject(DOCUMENT))
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.refresh());
  }

  load(id: string): void {
    this.id = id;
    this.refreshing = false;
    this._view.set('loading');
    this._live.set('connecting');
    this._newEventIds.set(new Set());
    this.requests.next({ id, silent: false });
  }

  retry(): void {
    this.load(this.id);
  }

  // Only a page that already shows a shipment is refreshed: loading has its own request, and the error view has Retry.
  refresh(): void {
    if (this._view() !== 'ready' || this.refreshing) {
      return;
    }
    this.refreshing = true;
    this.requests.next({ id: this.id, silent: true });
  }

  // 404 is an answer, not a failure: the shipment is missing or belongs to another shop.
  private failure(err: unknown): LoadResult {
    if (err instanceof HttpErrorResponse && err.status === 404) {
      return { view: 'not-found' };
    }
    return {
      view: 'error',
      offline: err instanceof HttpErrorResponse && err.status === 0,
    };
  }

  private apply(result: LoadResult, silent: boolean): void {
    this.refreshing = false;
    const now = new Date();
    this._checkedAt.set(now);

    if (result.view === 'error' && silent) {
      // The shipment on screen is still the best we have; only its freshness changes.
      this._live.set('paused');
      return;
    }

    if (result.view === 'ready') {
      if (silent) {
        this.markNewEvents(result.shipment);
      }
      this._updatedAt.set(now);
      this._live.set('live');
    } else {
      this._live.set('paused');
    }
    this._shipment.set(result.view === 'ready' ? result.shipment : null);
    this._offline.set(result.view === 'error' && result.offline);
    this._view.set(result.view);
  }

  // The marks stay until newer events replace them, so a glance away does not lose them.
  private markNewEvents(next: ShipmentDetail): void {
    const known = new Set(this._shipment()?.events.map((e) => e.id));
    const added = next.events.filter((e) => !known.has(e.id)).map((e) => e.id);
    if (added.length > 0) {
      this._newEventIds.set(new Set(added));
    }
  }
}
