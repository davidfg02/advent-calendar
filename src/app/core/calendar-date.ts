export function dayUnlockDate(year: number, dayNumber: number): string {
  return `${year}-12-${String(dayNumber).padStart(2, '0')}`;
}

export function isDayUnlocked(today: string | null, year: number, dayNumber: number): boolean {
  if (!today) return false;
  return today >= dayUnlockDate(year, dayNumber);
}

export function formatServerDate(value: string | null): string {
  if (!value) return 'no disponible';

  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat('es-ES', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
}

export function formatServerDateTime(value: string | null): string {
  if (!value) return 'no disponible';

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat('es-ES', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Europe/Madrid',
  }).format(date);
}
