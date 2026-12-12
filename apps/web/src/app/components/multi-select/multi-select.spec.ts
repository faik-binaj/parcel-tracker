import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTestIcons } from '../../testing/shipments';
import { MultiSelect, SelectOption } from './multi-select';

describe('MultiSelect', () => {
  let fixture: ComponentFixture<MultiSelect<string>>;
  let el: HTMLElement;
  let emitted: string[][];

  const options: SelectOption<string>[] = [
    { value: 'a', label: 'Alpha', icon: 'package' },
    { value: 'b', label: 'Beta' },
    { value: 'c', label: 'Gamma' },
  ];

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [MultiSelect],
      providers: [provideTestIcons()],
    });
    fixture = TestBed.createComponent(MultiSelect<string>);
    fixture.componentRef.setInput('label', 'Status');
    fixture.componentRef.setInput('options', options);
    emitted = [];
    fixture.componentInstance.selectedChange.subscribe((v) => emitted.push(v));
    el = fixture.nativeElement;
    document.body.appendChild(el);
    await fixture.whenStable();
  });

  afterEach(() => el.remove());

  const trigger = () => el.querySelector('.trigger') as HTMLButtonElement;
  const panel = () => el.querySelector('.panel');
  const boxes = () =>
    Array.from(el.querySelectorAll<HTMLInputElement>('.options input'));
  const box = (label: string) =>
    Array.from(el.querySelectorAll('label'))
      .find((l) => l.textContent?.trim() === label)
      ?.querySelector('input') as HTMLInputElement;
  const clearButton = () => el.querySelector('.clear') as HTMLButtonElement;
  const filterButton = () => el.querySelector('.apply') as HTMLButtonElement;

  async function select(values: string[]): Promise<void> {
    fixture.componentRef.setInput('selected', values);
    await fixture.whenStable();
  }
  async function openPanel(): Promise<void> {
    trigger().click();
    await fixture.whenStable();
  }
  async function tick(label: string): Promise<void> {
    box(label).click();
    await fixture.whenStable();
  }

  describe('trigger', () => {
    it('is closed at first and shows only the label', () => {
      expect(panel()).toBeNull();
      expect(trigger().textContent?.trim()).toBe('Status');
      expect(trigger().getAttribute('aria-expanded')).toBe('false');
    });

    it('shows how many options are selected', async () => {
      await select(['a', 'c']);

      expect(el.querySelector('.count')?.textContent?.trim()).toBe('2');
      expect(trigger().classList).toContain('active');
    });

    it('opens and closes the panel', async () => {
      await openPanel();
      expect(panel()).not.toBeNull();
      expect(trigger().getAttribute('aria-expanded')).toBe('true');

      await openPanel();
      expect(panel()).toBeNull();
    });
  });

  describe('options', () => {
    it('lists "Select all" and every option, each with a checkbox', async () => {
      await openPanel();

      expect(
        Array.from(el.querySelectorAll('label')).map((l) =>
          l.textContent?.trim(),
        ),
      ).toEqual(['Select all', 'Alpha', 'Beta', 'Gamma']);
      expect(el.querySelectorAll('input[type=checkbox]')).toHaveLength(4);
    });

    it('opens with exactly the selected options ticked', async () => {
      await select(['b']);
      await openPanel();

      expect(boxes().map((b) => b.checked)).toEqual([false, true, false]);
    });

    it('ticking changes the checkboxes but reports nothing yet', async () => {
      await select(['c']);
      await openPanel();

      await tick('Alpha');
      await tick('Gamma');

      expect(boxes().map((b) => b.checked)).toEqual([true, false, false]);
      expect(emitted).toEqual([]);
      expect(panel()).not.toBeNull();
      // The badge still shows what is applied, not what is ticked.
      expect(el.querySelector('.count')?.textContent?.trim()).toBe('1');
    });
  });

  describe('Filter button', () => {
    it('is disabled until the ticks differ from the selection', async () => {
      await select(['a']);
      await openPanel();
      expect(filterButton().disabled).toBe(true);

      await tick('Beta');
      expect(filterButton().disabled).toBe(false);

      await tick('Beta');
      expect(filterButton().disabled).toBe(true);
    });

    it('reports the ticked options once, in the options’ order, and closes', async () => {
      await openPanel();
      await tick('Gamma');
      await tick('Alpha');

      filterButton().click();
      await fixture.whenStable();

      expect(emitted).toEqual([['a', 'c']]);
      expect(panel()).toBeNull();
    });

    it('can apply an empty selection after unticking everything', async () => {
      await select(['a']);
      await openPanel();
      await tick('Alpha');

      filterButton().click();

      expect(emitted).toEqual([[]]);
    });
  });

  describe('select all', () => {
    it('ticks everything when nothing is ticked', async () => {
      await openPanel();
      expect(box('Select all').checked).toBe(false);
      expect(box('Select all').indeterminate).toBe(false);

      await tick('Select all');

      expect(boxes().map((b) => b.checked)).toEqual([true, true, true]);
      expect(box('Select all').checked).toBe(true);
      expect(emitted).toEqual([]);
    });

    it('shows a dash when only some are ticked, and then ticks the rest', async () => {
      await select(['b']);
      await openPanel();
      expect(box('Select all').indeterminate).toBe(true);

      await tick('Select all');

      expect(boxes().map((b) => b.checked)).toEqual([true, true, true]);
      expect(box('Select all').indeterminate).toBe(false);
    });

    it('unticks everything when all are ticked', async () => {
      await select(['a', 'b', 'c']);
      await openPanel();
      expect(box('Select all').checked).toBe(true);

      await tick('Select all');

      expect(boxes().map((b) => b.checked)).toEqual([false, false, false]);
    });

    it('is applied with Filter like any other tick', async () => {
      await openPanel();
      await tick('Select all');

      filterButton().click();

      expect(emitted).toEqual([['a', 'b', 'c']]);
    });
  });

  describe('clear filter', () => {
    it('is disabled while nothing is selected or ticked', async () => {
      await openPanel();

      expect(clearButton().disabled).toBe(true);
    });

    it('removes the selection at once and closes the panel', async () => {
      await select(['a', 'b']);
      await openPanel();

      clearButton().click();
      await fixture.whenStable();

      expect(emitted).toEqual([[]]);
      expect(panel()).toBeNull();
    });

    it('with ticks but no selection, discards the ticks without reporting', async () => {
      await openPanel();
      await tick('Alpha');
      expect(clearButton().disabled).toBe(false);

      clearButton().click();
      await fixture.whenStable();

      expect(emitted).toEqual([]);
      expect(panel()).toBeNull();
    });
  });

  describe('closing without Filter', () => {
    it('a click outside closes it and discards the ticks', async () => {
      await select(['a']);
      await openPanel();
      await tick('Beta');

      document.body.click();
      await fixture.whenStable();
      expect(panel()).toBeNull();
      expect(emitted).toEqual([]);

      await openPanel();
      expect(boxes().map((b) => b.checked)).toEqual([true, false, false]);
    });

    it('Escape closes it, discards the ticks and returns focus to the button', async () => {
      await openPanel();
      await tick('Alpha');
      box('Alpha').focus();

      box('Alpha').dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
      );
      await fixture.whenStable();

      expect(panel()).toBeNull();
      expect(emitted).toEqual([]);
      expect(document.activeElement).toBe(trigger());
    });
  });
});
