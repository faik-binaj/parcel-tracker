import { RelativeTimePipe, relativeTime } from './relative-time';

describe('relativeTime', () => {
  // Local-time constructors keep "which calendar day" independent of the machine's timezone.
  const now = new Date(2026, 11, 9, 13, 12, 0);
  const at = (day: number, hour: number, minute = 0, second = 0) =>
    new Date(2026, 11, day, hour, minute, second);

  it.each([
    ['the same moment', at(9, 13, 12), 'Just now'],
    ['under a minute ago', at(9, 13, 11, 30), 'Just now'],
    ['a time slightly in the future', at(9, 13, 13), 'Just now'],
    ['one minute ago', at(9, 13, 11), '1 min ago'],
    ['32 minutes ago', at(9, 12, 40), '32 min ago'],
    ['59 minutes ago', at(9, 12, 13), '59 min ago'],
    ['exactly an hour ago', at(9, 12, 12), '1 h ago'],
    ['earlier today', at(9, 7, 22), '5 h ago'],
    ['yesterday evening, under 24 hours ago', at(8, 18, 40), 'Yesterday'],
    ['yesterday morning, over 24 hours ago', at(8, 9, 12), 'Yesterday'],
    ['two days ago', at(7, 16, 5), '2 d ago'],
    ['six days ago', at(3, 8, 41), '6 d ago'],
  ])('%s → %s', (_, then, expected) => {
    expect(relativeTime(then, now)).toBe(expected);
  });

  it('accepts the ISO strings the API sends', () => {
    expect(relativeTime(at(9, 12, 40).toISOString(), now)).toBe('32 min ago');
  });

  it('shows minutes across midnight instead of jumping to "Yesterday"', () => {
    const justAfterMidnight = new Date(2026, 11, 9, 0, 10);
    expect(relativeTime(at(8, 23, 50), justAfterMidnight)).toBe('20 min ago');
  });

  it('returns an empty string for a value that is not a date', () => {
    expect(relativeTime('not a date', now)).toBe('');
  });

  it('is available as a pipe', () => {
    expect(new RelativeTimePipe().transform(at(9, 12, 40), now)).toBe(
      '32 min ago',
    );
  });
});
