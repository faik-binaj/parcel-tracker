import { Pipe, PipeTransform } from '@angular/core';

const MINUTE = 60_000;
const DAY = 86_400_000;

function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

// Calendar days from `then` to `now`: 23:59 last night is one day ago, as a person would count it.
export function calendarDaysBetween(then: Date, now: Date): number {
  return Math.round((startOfDay(now) - startOfDay(then)) / DAY);
}

// "32 min ago", "5 h ago", "Yesterday", "3 d ago". Days are calendar days, as a person would count them.
export function relativeTime(
  value: string | Date,
  now: Date = new Date(),
): string {
  const then = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(then.getTime())) {
    return '';
  }
  const minutes = Math.floor((now.getTime() - then.getTime()) / MINUTE);
  // A slightly fast server clock can put the time in the future; that is still "just now".
  if (minutes < 1) {
    return 'Just now';
  }
  if (minutes < 60) {
    return `${minutes} min ago`;
  }
  const days = calendarDaysBetween(then, now);
  if (days === 0) {
    return `${Math.floor(minutes / 60)} h ago`;
  }
  if (days === 1) {
    return 'Yesterday';
  }
  return `${days} d ago`;
}

// The reference time is a parameter so the pipe stays pure and the output is testable.
@Pipe({ name: 'relativeTime' })
export class RelativeTimePipe implements PipeTransform {
  transform(value: string | Date, now?: Date): string {
    return relativeTime(value, now);
  }
}
