import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { Router, provideRouter } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
  TestRequest,
} from '@angular/common/http/testing';
import { AuthService } from '../../../core/auth/auth';
import {
  listResponse,
  provideTestIcons,
  shipment,
} from '../../../testing/shipments';
import { ShipmentFilters } from '../components/shipment-filters/shipment-filters';
import { ShipmentList } from './shipment-list';
import { LIST_MIN_LOADING_MS } from './shipment-list.store';

describe('ShipmentList', () => {
  let fixture: ComponentFixture<ShipmentList>;
  let el: HTMLElement;
  let httpMock: HttpTestingController;
  let navigate: jest.SpyInstance;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [ShipmentList],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideTestIcons(),
        // The minimum loading time has its own tests in the store spec.
        { provide: LIST_MIN_LOADING_MS, useValue: 0 },
      ],
    });
    TestBed.inject(AuthService).login('key_shop_a_dev', {
      id: '1',
      name: 'shop-a',
      created_at: '2026-12-01T10:00:00Z',
    });
    navigate = jest
      .spyOn(TestBed.inject(Router), 'navigate')
      .mockResolvedValue(true);
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ShipmentList);
    el = fixture.nativeElement;
  });

  afterEach(() => httpMock.verify());

  const listRequest = (): TestRequest =>
    httpMock.expectOne((r) => r.method === 'GET' && r.url === '/api/shipments');

  // Renders the page and answers its first request.
  async function open(response = listResponse(20, 137)): Promise<void> {
    await fixture.whenStable();
    listRequest().flush(response);
    await fixture.whenStable();
  }

  const text = () => el.textContent?.replace(/\s+/g, ' ') ?? '';
  const buttonWith = (label: string) =>
    Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes(label),
    ) as HTMLButtonElement;
  const dataRows = () => el.querySelectorAll('tbody tr:not(.placeholder)');
  const placeholderRows = () => el.querySelectorAll('tbody tr.placeholder');
  const filters = () => el.querySelector('app-shipment-filters');
  const emptyState = () => el.querySelector('ui-empty-state');
  const modal = () => el.querySelector('app-create-shipment-modal');
  const toast = () => el.querySelector('ui-toast');
  const statusButton = () =>
    el.querySelector('ui-multi-select .trigger') as HTMLButtonElement;
  // Opens the Status dropdown if needed and clicks the checkbox with this label.
  async function tick(label: string): Promise<void> {
    if (!el.querySelector('ui-multi-select .panel')) {
      statusButton().click();
      await fixture.whenStable();
    }
    (
      Array.from(el.querySelectorAll('ui-multi-select label'))
        .find((l) => l.textContent?.trim() === label)
        ?.querySelector('input') as HTMLInputElement
    ).click();
    await fixture.whenStable();
  }
  // Ticks these statuses and presses Filter, which is what sends the request.
  async function pick(...labels: string[]): Promise<void> {
    for (const label of labels) {
      await tick(label);
    }
    (el.querySelector('ui-multi-select .apply') as HTMLButtonElement).click();
    await fixture.whenStable();
  }
  const search = (term: string) =>
    fixture.debugElement
      .query(By.directive(ShipmentFilters))
      .triggerEventHandler('searchChange', term);

  describe('loading', () => {
    it('requests the first page as soon as the page opens', async () => {
      await fixture.whenStable();

      const req = listRequest();
      expect(req.request.params.get('page')).toBe('1');
      expect(req.request.params.get('page_size')).toBe('20');
      req.flush(listResponse(0));
    });

    it('shows the heading, the filters and placeholder rows while waiting', async () => {
      await fixture.whenStable();

      expect(text()).toContain('Every parcel for Shop A, newest first.');
      expect(filters()).not.toBeNull();
      expect(placeholderRows().length).toBeGreaterThan(0);
      expect(dataRows()).toHaveLength(0);
      expect(emptyState()).toBeNull();
      listRequest().flush(listResponse(0));
    });
  });

  describe('with shipments', () => {
    beforeEach(() => open());

    it('lists the shipments with the range and page count', () => {
      expect(dataRows()).toHaveLength(20);
      expect(placeholderRows()).toHaveLength(0);
      expect(text()).toContain('PT-100001');
      expect(text()).toContain('Showing 1–20 of 137');
      expect(text()).toContain('Page 1 of 7');
    });

    it('does not show a result count while no filter is set', () => {
      expect(el.querySelector('.result-count')).toBeNull();
    });

    it('Next loads page 2 and shows its range', async () => {
      (
        el.querySelector('button[aria-label="Next page"]') as HTMLButtonElement
      ).click();
      await fixture.whenStable();
      expect(placeholderRows().length).toBeGreaterThan(0);

      const req = listRequest();
      expect(req.request.params.get('page')).toBe('2');
      req.flush(listResponse(20, 137, 2));
      await fixture.whenStable();

      expect(text()).toContain('Showing 21–40 of 137');
      expect(text()).toContain('Page 2 of 7');
    });

    it('ticking statuses does not filter until Filter is pressed', async () => {
      await tick('Exception');
      await tick('In transit');

      httpMock.expectNone(() => true);
      expect(dataRows()).toHaveLength(20);
    });

    it('Filter applies the ticked status and shows how many match', async () => {
      await pick('Exception');

      const req = listRequest();
      expect(req.request.params.get('status')).toBe('EXCEPTION');
      expect(req.request.params.get('page')).toBe('1');
      req.flush({
        ...listResponse(2),
        shipments: [
          shipment(1, { status: 'EXCEPTION' }),
          shipment(2, { status: 'EXCEPTION' }),
        ],
      });
      await fixture.whenStable();

      expect(dataRows()).toHaveLength(2);
      expect(el.querySelector('.result-count')?.textContent?.trim()).toBe(
        '2 results',
      );
      expect(statusButton().textContent).toContain('1');
      expect(el.querySelector('ui-multi-select .panel')).toBeNull();
    });

    it('several ticked statuses are requested together, in one request', async () => {
      await pick('Exception', 'In transit');

      const req = listRequest();
      expect(req.request.params.get('status')).toBe('IN_TRANSIT,EXCEPTION');
      req.flush(listResponse(5));
      await fixture.whenStable();
      expect(statusButton().textContent).toContain('2');
      expect(dataRows()).toHaveLength(5);
    });

    it('"Select all" requests every status, and "Clear filter" none', async () => {
      await pick('Select all');
      const all = listRequest();
      expect(all.request.params.get('status')).toBe(
        'CREATED,PICKED_UP,IN_TRANSIT,OUT_FOR_DELIVERY,DELIVERED,EXCEPTION',
      );
      all.flush(listResponse(20, 137));
      await fixture.whenStable();

      statusButton().click();
      await fixture.whenStable();
      buttonWith('Clear filter').click();
      await fixture.whenStable();

      const none = listRequest();
      expect(none.request.params.has('status')).toBe(false);
      none.flush(listResponse(20, 137));
      await fixture.whenStable();
      expect(el.querySelector('ui-multi-select .panel')).toBeNull();
      expect(el.querySelector('.result-count')).toBeNull();
    });

    it('a search filters the list by tracking number', async () => {
      search('PT-1000');
      await fixture.whenStable();

      const req = listRequest();
      expect(req.request.params.get('search')).toBe('PT-1000');
      req.flush(listResponse(1));
      await fixture.whenStable();

      expect(dataRows()).toHaveLength(1);
      expect(el.querySelector('.result-count')?.textContent?.trim()).toBe(
        '1 result',
      );
    });
  });

  describe('with no shipments at all', () => {
    beforeEach(() => open(listResponse(0)));

    it('explains that there are none yet and hides the filters and table', () => {
      expect(text()).toContain('No shipments yet');
      expect(text()).toContain(
        'Create your first shipment and follow it here, from pickup to delivery.',
      );
      expect(filters()).toBeNull();
      expect(el.querySelector('table')).toBeNull();
      expect(el.querySelector('ui-pagination')).toBeNull();
    });

    it('"Create your first shipment" opens the form', async () => {
      buttonWith('Create your first shipment').click();
      await fixture.whenStable();

      expect(modal()).not.toBeNull();
    });
  });

  describe('when the filters match nothing', () => {
    beforeEach(async () => {
      await open();
      await pick('Exception');
      listRequest().flush(listResponse(2));
      search('PT-A-9X');
      await fixture.whenStable();
      listRequest().flush(listResponse(0));
      await fixture.whenStable();
    });

    it('names the filters that matched nothing and keeps them visible', () => {
      expect(text()).toContain('No shipments match these filters');
      expect(text()).toContain(
        'Nothing matches “PT-A-9X” with the status Exception. Try another tracking number or status.',
      );
      expect(el.querySelector('.result-count')?.textContent?.trim()).toBe(
        '0 results',
      );
      expect(filters()).not.toBeNull();
      expect(text()).not.toContain('No shipments yet');
    });

    it('"Clear filters" resets both filters and reloads the full list', async () => {
      buttonWith('Clear filters').click();
      await fixture.whenStable();

      const req = listRequest();
      expect(req.request.params.has('status')).toBe(false);
      expect(req.request.params.has('search')).toBe(false);
      req.flush(listResponse(20, 137));
      await fixture.whenStable();

      expect(dataRows()).toHaveLength(20);
      expect(statusButton().textContent?.trim()).toBe('Status');
      expect(
        (el.querySelector('input[type=search]') as HTMLInputElement).value,
      ).toBe('');
    });
  });

  it('describes a status-only filter that matches nothing', async () => {
    await open();
    await pick('Delivered');
    listRequest().flush(listResponse(0));
    await fixture.whenStable();

    expect(text()).toContain(
      'No shipments have the status Delivered. Try another status.',
    );
  });

  it('lists every ticked status when several match nothing', async () => {
    await open();
    await pick('Created', 'Delivered', 'Exception');
    listRequest().flush(listResponse(0));
    await fixture.whenStable();

    expect(text()).toContain(
      'No shipments have the status Created, Delivered or Exception. Try another status.',
    );
  });

  it('describes a search-only filter that matches nothing', async () => {
    await open();
    search('ZZZ');
    await fixture.whenStable();
    listRequest().flush(listResponse(0));
    await fixture.whenStable();

    expect(text()).toContain(
      'Nothing matches “ZZZ”. Try another tracking number.',
    );
  });

  describe('when loading fails', () => {
    it('says the connection failed when no answer arrived, and Retry loads the list', async () => {
      await fixture.whenStable();
      listRequest().error(new ProgressEvent('error'));
      await fixture.whenStable();

      expect(text()).toContain('We couldn’t load your shipments');
      expect(text()).toContain(
        'The connection to the server failed. Your shipments are safe; try again in a moment.',
      );
      expect(el.querySelector('table')).toBeNull();
      expect(filters()).not.toBeNull();

      buttonWith('Retry').click();
      await fixture.whenStable();
      expect(placeholderRows().length).toBeGreaterThan(0);

      listRequest().flush(listResponse(3));
      await fixture.whenStable();
      expect(dataRows()).toHaveLength(3);
      expect(emptyState()).toBeNull();
    });

    it('does not blame the connection when the server answered with an error', async () => {
      await fixture.whenStable();
      listRequest().flush(
        { error: 'the server encountered a problem' },
        { status: 500, statusText: 'Internal Server Error' },
      );
      await fixture.whenStable();

      expect(text()).toContain('We couldn’t load your shipments');
      expect(text()).toContain('Something went wrong on our side.');
      expect(text()).not.toContain('connection to the server failed');
    });
  });

  describe('top bar', () => {
    beforeEach(() => open());

    it.each(['Log out', 'Switch shop'])(
      '"%s" signs out and goes to the login page',
      (label) => {
        buttonWith(label).click();

        expect(TestBed.inject(AuthService).isAuthenticated()).toBe(false);
        expect(navigate).toHaveBeenCalledWith(['/login']);
      },
    );
  });

  describe('creating a shipment', () => {
    beforeEach(() => open());

    it('has no modal until "New shipment" is clicked', () => {
      expect(modal()).toBeNull();
    });

    it('"New shipment" opens the form for the signed-in shop', async () => {
      buttonWith('New shipment').click();
      await fixture.whenStable();

      expect(modal()?.textContent).toContain(
        'For Shop A. All fields are required.',
      );
    });

    it('cancelling closes the modal, and reopening starts with an empty form', async () => {
      buttonWith('New shipment').click();
      await fixture.whenStable();
      const name = el.querySelector(
        '#shipment-recipientName',
      ) as HTMLInputElement;
      name.value = 'Lena';
      name.dispatchEvent(new Event('input'));

      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      await fixture.whenStable();
      expect(modal()).toBeNull();

      buttonWith('New shipment').click();
      await fixture.whenStable();
      expect(
        (el.querySelector('#shipment-recipientName') as HTMLInputElement).value,
      ).toBe('');
    });

    describe('after it is created', () => {
      let writeText: jest.Mock;
      const created = shipment(999, {
        tracking_number: 'PT-100234',
        recipient_name: 'Lena Hoffmann',
      });

      beforeEach(async () => {
        writeText = jest.fn().mockResolvedValue(undefined);
        Object.defineProperty(navigator, 'clipboard', {
          value: { writeText },
          configurable: true,
        });

        buttonWith('New shipment').click();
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
        httpMock
          .expectOne((r) => r.method === 'POST' && r.url === '/api/shipments')
          .flush({ shipment: created });
        await fixture.whenStable();
      });

      // Answers the reload that every creation triggers.
      async function answerReload(): Promise<void> {
        listRequest().flush({
          ...listResponse(20, 138),
          shipments: [created, ...listResponse(19).shipments],
        });
        await fixture.whenStable();
      }

      it('closes the modal and confirms with the tracking number', async () => {
        expect(modal()).toBeNull();
        expect(toast()?.textContent).toContain('Shipment created');
        expect(toast()?.textContent).toContain('PT-100234');
        await answerReload();
      });

      it('reloads the first page so the new shipment is in the list', async () => {
        const req = listRequest();
        expect(req.request.params.get('page')).toBe('1');
        req.flush({
          ...listResponse(20, 138),
          shipments: [created, ...listResponse(19).shipments],
        });
        await fixture.whenStable();

        expect(dataRows()[0].textContent).toContain('PT-100234');
        expect(text()).toContain('Showing 1–20 of 138');
      });

      it('Copy puts the tracking number on the clipboard', async () => {
        await answerReload();

        (toast()?.querySelector('.copy') as HTMLElement).click();
        await fixture.whenStable();

        expect(writeText).toHaveBeenCalledWith('PT-100234');
        expect(toast()?.querySelector('.copy')?.textContent).toContain(
          'Copied',
        );
      });

      it('opening the form again removes the old confirmation', async () => {
        await answerReload();

        buttonWith('New shipment').click();
        await fixture.whenStable();

        expect(modal()).not.toBeNull();
        expect(toast()).toBeNull();
      });

      it('the toast can be dismissed', async () => {
        await answerReload();

        (
          toast()?.querySelector('button[aria-label="Dismiss"]') as HTMLElement
        ).click();
        await fixture.whenStable();

        expect(toast()).toBeNull();
      });
    });
  });
});
