import { dayUnlockDate, formatServerDate, formatServerDateTime, isDayUnlocked } from './calendar-date';

describe('calendar-date', () => {
  it('builds the unlock date for each day', () => {
    expect(dayUnlockDate(2026, 1)).toBe('2026-12-01');
    expect(dayUnlockDate(2026, 24)).toBe('2026-12-24');
  });

  it('only unlocks days whose date has arrived', () => {
    expect(isDayUnlocked('2026-11-30', 2026, 1)).toBe(false);
    expect(isDayUnlocked('2026-12-01', 2026, 1)).toBe(true);
    expect(isDayUnlocked('2026-12-01', 2026, 2)).toBe(false);
    expect(isDayUnlocked('2026-12-24', 2026, 24)).toBe(true);
    expect(isDayUnlocked('2027-01-01', 2026, 24)).toBe(true);
  });

  it('does not unlock anything without a server date', () => {
    expect(isDayUnlocked(null, 2026, 1)).toBe(false);
  });

  it('formats the server date in Spanish', () => {
    expect(formatServerDate('2026-12-02')).toContain('2026');
    expect(formatServerDate('2026-12-02')).toContain('diciembre');
    expect(formatServerDate(null)).toBe('no disponible');
  });

  it('formats the server instant in Madrid time', () => {
    expect(formatServerDateTime('2026-12-02T23:30:00Z')).toContain('diciembre');
    expect(formatServerDateTime('2026-12-02T23:30:00Z')).toContain('0:30');
    expect(formatServerDateTime(null)).toBe('no disponible');
  });
});
