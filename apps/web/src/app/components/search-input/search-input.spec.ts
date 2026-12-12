import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTestIcons } from '../../testing/shipments';
import { SearchInput } from './search-input';

describe('SearchInput', () => {
  let fixture: ComponentFixture<SearchInput>;
  let el: HTMLElement;
  let searched: string[];

  beforeEach(() => {
    jest.useFakeTimers();
    TestBed.configureTestingModule({
      imports: [SearchInput],
      providers: [provideTestIcons()],
    });
    fixture = TestBed.createComponent(SearchInput);
    fixture.componentRef.setInput('label', 'Search by tracking number');
    searched = [];
    fixture.componentInstance.searched.subscribe((term) => searched.push(term));
    el = fixture.nativeElement;
    // Fake timers stall whenStable() in zoneless tests, so changes are flushed by hand here.
    fixture.detectChanges();
  });

  afterEach(() => jest.useRealTimers());

  const input = () => el.querySelector('input') as HTMLInputElement;
  const clearButton = () =>
    el.querySelector('button[aria-label="Clear search"]') as HTMLElement | null;

  function type(value: string): void {
    input().value = value;
    input().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  it('labels the input for screen readers', () => {
    expect(input().getAttribute('aria-label')).toBe(
      'Search by tracking number',
    );
  });

  it('reports the term only after typing pauses', () => {
    type('PT');
    jest.advanceTimersByTime(299);
    expect(searched).toEqual([]);

    jest.advanceTimersByTime(1);
    expect(searched).toEqual(['PT']);
  });

  it('reports once for a burst of keystrokes, with the final term', () => {
    type('P');
    jest.advanceTimersByTime(100);
    type('PT');
    jest.advanceTimersByTime(100);
    type('PT-1');
    jest.advanceTimersByTime(300);

    expect(searched).toEqual(['PT-1']);
  });

  it('trims the reported term', () => {
    type('  PT-10 ');
    jest.advanceTimersByTime(300);

    expect(searched).toEqual(['PT-10']);
  });

  it('Enter reports immediately, and not a second time later', () => {
    type('PT-1');
    input().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(searched).toEqual(['PT-1']);

    jest.advanceTimersByTime(1000);
    expect(searched).toEqual(['PT-1']);
  });

  it('shows the clear button only when there is text; clicking it reports an empty term at once', () => {
    expect(clearButton()).toBeNull();

    type('PT-1');
    jest.advanceTimersByTime(300);
    clearButton()?.click();
    fixture.detectChanges();

    expect(input().value).toBe('');
    expect(searched).toEqual(['PT-1', '']);
    expect(clearButton()).toBeNull();
  });

  it('follows the value given by the parent, e.g. when filters are cleared', () => {
    fixture.componentRef.setInput('value', 'PT-A-9X');
    fixture.detectChanges();
    expect(input().value).toBe('PT-A-9X');

    fixture.componentRef.setInput('value', '');
    fixture.detectChanges();
    expect(input().value).toBe('');
  });

  it('does not report after it is destroyed', () => {
    type('PT');
    fixture.destroy();
    jest.advanceTimersByTime(1000);

    expect(searched).toEqual([]);
  });
});
