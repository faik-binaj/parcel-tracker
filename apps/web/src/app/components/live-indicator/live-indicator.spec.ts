import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LiveState } from '../../core/utils/polling';
import { LiveIndicator } from './live-indicator';

describe('LiveIndicator', () => {
  let fixture: ComponentFixture<LiveIndicator>;
  let el: HTMLElement;

  const now = new Date(2026, 11, 12, 10, 0, 0);
  const minutesAgo = (n: number) => new Date(now.getTime() - n * 60_000);

  async function render(state: LiveState, updatedAt: Date | null = null) {
    TestBed.configureTestingModule({ imports: [LiveIndicator] });
    fixture = TestBed.createComponent(LiveIndicator);
    fixture.componentRef.setInput('state', state);
    fixture.componentRef.setInput('updatedAt', updatedAt);
    fixture.componentRef.setInput('now', now);
    el = fixture.nativeElement;
    await fixture.whenStable();
  }

  const text = () => el.textContent?.replace(/\s+/g, ' ').trim();

  it('says it is connecting before the first answer', async () => {
    await render('connecting');

    expect(text()).toBe('Connecting to live updates…');
    expect(el.classList).toContain('connecting');
  });

  it('says when the data was last updated while live', async () => {
    await render('live', minutesAgo(0));

    expect(text()).toBe('Live · Updated just now');
    expect(el.classList).toContain('live');
  });

  it('says how stale the screen is when updates are paused', async () => {
    await render('paused', minutesAgo(3));

    expect(text()).toBe('Live updates paused · Last updated 3 min ago');
    expect(el.classList).toContain('paused');
  });

  it('paused with nothing loaded yet has no age to show', async () => {
    await render('paused');

    expect(text()).toBe('Live updates paused');
  });

  it('is announced politely to screen readers', async () => {
    await render('live', minutesAgo(0));

    expect(el.getAttribute('role')).toBe('status');
  });

  it('follows the state as it changes', async () => {
    await render('live', minutesAgo(0));

    fixture.componentRef.setInput('state', 'paused');
    await fixture.whenStable();

    expect(text()).toBe('Live updates paused · Last updated just now');
    expect(el.classList).not.toContain('live');
  });
});
