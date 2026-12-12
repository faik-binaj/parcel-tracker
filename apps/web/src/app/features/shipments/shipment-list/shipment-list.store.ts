import { DOCUMENT } from '@angular/common';
import {
  Injectable,
  InjectionToken,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  Observable,
  Subject,
  catchError,
  forkJoin,
  map,
  of,
  switchMap,
  timer,
} from 'rxjs';
import { parseApiError } from '../../../core/api/api-error';
import { ShipmentsApi } from '../../../core/api/shipments-api';
import {
  Metadata,
  Shipment,
  ShipmentListQuery,
  ShipmentListResponse,
  ShipmentStatus,
} from '../../../core/models/shipment';
import {
  LiveState,
  POLL_INTERVAL_MS,
  pollWhileVisible,
} from '../../../core/utils/polling';

export const PAGE_SIZE = 20;

// Shortest time the loading rows stay up: a local API answers in a few ms, and a table that swaps instantly reads as a flicker, not as "updated".
export const LIST_MIN_LOADING_MS = new InjectionToken<number>(
  'LIST_MIN_LOADING_MS',
  { providedIn: 'root', factory: () => 400 },
);

// What the page should show; exactly one at a time.
export type ListView = 'loading' | 'error' | 'empty' | 'no-results' | 'ready';

type LoadResult =
  | { ok: true; response: ShipmentListResponse }
  | { ok: false; network: boolean };

// A silent request is a background refresh: it must never replace the rows with a skeleton or an error.
interface Request {
  query: ShipmentListQuery;
  silent: boolean;
}

/**
 * State of the shipment list: the filters, the current page of rows, which view to show, and how fresh it is.
 * Provided by the list page, so it lives and dies with it.
 */
@Injectable()
export class ShipmentListStore {
  private readonly api = inject(ShipmentsApi);
  private readonly minLoadingMs = inject(LIST_MIN_LOADING_MS);

  private readonly _statuses = signal<ShipmentStatus[]>([]);
  private readonly _search = signal('');
  private readonly _page = signal(1);
  private readonly _phase = signal<'loading' | 'error' | 'ready'>('loading');
  private readonly _shipments = signal<Shipment[]>([]);
  private readonly _metadata = signal<Metadata | null>(null);
  private readonly _offline = signal(false);
  private readonly _live = signal<LiveState>('connecting');
  private readonly _updatedAt = signal<Date | null>(null);
  private readonly _checkedAt = signal<Date | null>(null);
  private readonly _changedIds = signal<ReadonlySet<string>>(new Set());
  // Stops a slow refresh from being cancelled and restarted by every tick, which would never let it finish.
  private refreshing = false;

  readonly statuses = this._statuses.asReadonly();
  readonly search = this._search.asReadonly();
  readonly page = this._page.asReadonly();
  readonly shipments = this._shipments.asReadonly();
  // True when the last failure was "no answer at all" and not an error from the server.
  readonly offline = this._offline.asReadonly();
  readonly live = this._live.asReadonly();
  // When the rows on screen were last confirmed by the server.
  readonly updatedAt = this._updatedAt.asReadonly();
  // When the server was last asked, successfully or not; the page's clock for "3 min ago".
  readonly checkedAt = this._checkedAt.asReadonly();
  // Shipments whose status changed while the page was open, so the user can see what moved.
  readonly changedIds = this._changedIds.asReadonly();

  readonly total = computed(() => this._metadata()?.total_records ?? 0);
  readonly hasFilters = computed(
    () => this._statuses().length > 0 || this._search() !== '',
  );

  readonly view = computed<ListView>(() => {
    const phase = this._phase();
    if (phase !== 'ready') {
      return phase;
    }
    if (this._shipments().length > 0) {
      return 'ready';
    }
    // "Nothing matches" and "you have none yet" need different words and a different next step.
    return this.hasFilters() ? 'no-results' : 'empty';
  });

  private readonly requests = new Subject<Request>();

  constructor() {
    this.requests
      .pipe(
        // switchMap drops a slow earlier answer, so the rows always match the newest filters.
        switchMap((request) =>
          this.fetch(request).pipe(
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

  // The request starts at once; only showing its answer waits, so a slow server is never made slower.
  private fetch({ query, silent }: Request): Observable<LoadResult> {
    const result$ = this.api.list(query).pipe(
      map((response): LoadResult => ({ ok: true, response })),
      catchError((err: unknown) =>
        of<LoadResult>({ ok: false, network: parseApiError(err).network }),
      ),
    );
    // A background refresh shows no loading rows, so there is nothing to keep on screen.
    if (silent || this.minLoadingMs <= 0) {
      return result$;
    }
    return forkJoin([result$, timer(this.minLoadingMs)]).pipe(
      map(([result]) => result),
    );
  }

  setStatuses(statuses: ShipmentStatus[]): void {
    const current = this._statuses();
    if (
      statuses.length === current.length &&
      statuses.every((s) => current.includes(s))
    ) {
      return;
    }
    this._statuses.set([...statuses]);
    this.loadFirstPage();
  }

  setSearch(term: string): void {
    const search = term.trim();
    if (search === this._search()) {
      return;
    }
    this._search.set(search);
    this.loadFirstPage();
  }

  clearFilters(): void {
    if (!this.hasFilters()) {
      return;
    }
    this._statuses.set([]);
    this._search.set('');
    this.loadFirstPage();
  }

  goToPage(page: number): void {
    if (page < 1 || page === this._page()) {
      return;
    }
    this._page.set(page);
    this.load();
  }

  // Also the Retry action: it repeats the request for the current filters and page.
  load(): void {
    this.refreshing = false;
    this._phase.set('loading');
    this._changedIds.set(new Set());
    this.requests.next({ query: this.query(), silent: false });
  }

  // Empty results are refreshed too (a first shipment may appear); loading has its own request, and the error view has Retry.
  refresh(): void {
    if (this._phase() !== 'ready' || this.refreshing) {
      return;
    }
    this.refreshing = true;
    this.requests.next({ query: this.query(), silent: true });
  }

  private query(): ShipmentListQuery {
    return {
      statuses: this._statuses(),
      search: this._search(),
      page: this._page(),
      pageSize: PAGE_SIZE,
    };
  }

  // A different filter is a different list, so page 4 of the old one means nothing.
  loadFirstPage(): void {
    this._page.set(1);
    this.load();
  }

  private apply(result: LoadResult, silent: boolean): void {
    this.refreshing = false;
    const now = new Date();
    this._checkedAt.set(now);

    if (!result.ok) {
      this._live.set('paused');
      // After a failed refresh the rows on screen are still the best we have; only their freshness changes.
      if (!silent) {
        this._offline.set(result.network);
        this._phase.set('error');
      }
      return;
    }
    const { shipments, metadata } = result.response;
    // The list can shrink between requests; an empty page past the end would look like "no shipments".
    if (shipments.length === 0 && this._page() > metadata.last_page) {
      this._page.set(metadata.last_page);
      this.load();
      return;
    }
    if (silent) {
      this.markChanged(shipments);
    }
    this._shipments.set(shipments);
    this._metadata.set(metadata);
    this._updatedAt.set(now);
    this._live.set('live');
    this._phase.set('ready');
  }

  // The marks stay until a later change replaces them, so a glance away does not lose them.
  private markChanged(next: Shipment[]): void {
    const before = new Map(this._shipments().map((s) => [s.id, s.status]));
    const changed = next
      .filter((s) => before.has(s.id) && before.get(s.id) !== s.status)
      .map((s) => s.id);
    if (changed.length > 0) {
      this._changedIds.set(new Set(changed));
    }
  }
}
