import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTestIcons } from '../../testing/shipments';
import { Pagination } from './pagination';

describe('Pagination', () => {
  let fixture: ComponentFixture<Pagination>;
  let el: HTMLElement;
  let changes: number[];

  async function render(page: number, total: number, pageSize = 20) {
    TestBed.configureTestingModule({
      imports: [Pagination],
      providers: [provideTestIcons()],
    });
    fixture = TestBed.createComponent(Pagination);
    fixture.componentRef.setInput('page', page);
    fixture.componentRef.setInput('pageSize', pageSize);
    fixture.componentRef.setInput('total', total);
    changes = [];
    fixture.componentInstance.pageChange.subscribe((p) => changes.push(p));
    el = fixture.nativeElement;
    await fixture.whenStable();
  }

  const text = () => el.textContent?.replace(/\s+/g, ' ').trim();
  const prev = () =>
    el.querySelector('button[aria-label="Previous page"]') as HTMLButtonElement;
  const next = () =>
    el.querySelector('button[aria-label="Next page"]') as HTMLButtonElement;

  it('shows the range and page count on the first page', async () => {
    await render(1, 137);

    expect(text()).toContain('Showing 1–20 of 137');
    expect(text()).toContain('Page 1 of 7');
  });

  it('shows a shorter range on the last, partial page', async () => {
    await render(7, 137);

    expect(text()).toContain('Showing 121–137 of 137');
    expect(text()).toContain('Page 7 of 7');
  });

  it('disables Previous on the first page and Next on the last', async () => {
    await render(1, 137);
    expect(prev().disabled).toBe(true);
    expect(next().disabled).toBe(false);

    fixture.componentRef.setInput('page', 7);
    await fixture.whenStable();
    expect(prev().disabled).toBe(false);
    expect(next().disabled).toBe(true);
  });

  it('disables both buttons when everything fits on one page', async () => {
    await render(1, 3);

    expect(text()).toContain('Showing 1–3 of 3');
    expect(text()).toContain('Page 1 of 1');
    expect(prev().disabled).toBe(true);
    expect(next().disabled).toBe(true);
  });

  it('emits the neighbouring page when a button is clicked', async () => {
    await render(3, 137);

    next().click();
    prev().click();

    expect(changes).toEqual([4, 2]);
  });
});
