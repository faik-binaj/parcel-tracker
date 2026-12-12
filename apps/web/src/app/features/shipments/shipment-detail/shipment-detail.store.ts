import { HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, catchError, map, of, switchMap } from 'rxjs';
import { ShipmentsApi } from '../../../core/api/shipments-api';
import { ShipmentDetail } from '../../../core/models/shipment';

// What the page should show; exactly one at a time.
export type DetailView = 'loading' | 'ready' | 'not-found' | 'error';

type LoadResult =
  | { view: 'ready'; shipment: ShipmentDetail }
  | { view: 'not-found' }
  | { view: 'error'; offline: boolean };

/**
 * State of the shipment detail page: the shipment and which view to show.
 * Provided by the page, so it lives and dies with it.
 */
@Injectable()
export class ShipmentDetailStore {
  private readonly api = inject(ShipmentsApi);

  private readonly _view = signal<DetailView>('loading');
  private readonly _shipment = signal<ShipmentDetail | null>(null);
  private readonly _offline = signal(false);
  private id = '';

  readonly view = this._view.asReadonly();
  readonly shipment = this._shipment.asReadonly();
  // True when the last failure was "no answer at all" and not an error from the server.
  readonly offline = this._offline.asReadonly();

  private readonly requests = new Subject<string>();

  constructor() {
    this.requests
      .pipe(
        // switchMap drops a slow earlier answer when the user has already moved to another shipment.
        switchMap((id) =>
          this.api.get(id).pipe(
            map(
              (res): LoadResult => ({ view: 'ready', shipment: res.shipment }),
            ),
            catchError((err: unknown) => of(this.failure(err))),
          ),
        ),
        takeUntilDestroyed(),
      )
      .subscribe((result) => this.apply(result));
  }

  load(id: string): void {
    this.id = id;
    this._view.set('loading');
    this.requests.next(id);
  }

  retry(): void {
    this.load(this.id);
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

  private apply(result: LoadResult): void {
    this._shipment.set(result.view === 'ready' ? result.shipment : null);
    this._offline.set(result.view === 'error' && result.offline);
    this._view.set(result.view);
  }
}
