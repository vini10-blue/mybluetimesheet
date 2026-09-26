/**
 * All dates in the app are ISO `YYYY-MM-DD` strings. Arithmetic is done in
 * UTC on the date parts only, so DST changes can never shift a day.
 */

const DAY_MS = 86_400_000;

function toUTC(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

function fromUTC(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Today's date as ISO YYYY-MM-DD in the local timezone. */
export function todayISO(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

export function addDays(iso: string, days: number): string {
  return fromUTC(new Date(toUTC(iso).getTime() + days * DAY_MS));
}

/** ISO date of the Monday that starts the week containing `iso`. */
export function mondayOf(iso: string): string {
  const d = toUTC(iso);
  const day = d.getUTCDay() || 7;
  return fromUTC(new Date(d.getTime() - (day - 1) * DAY_MS));
}

/** The seven ISO dates Monday..Sunday starting at `monday`. */
export function weekDates(monday: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** ISO-8601 week number, e.g. `{ year: 2026, week: 39 }`. */
export function isoWeek(iso: string): { year: number; week: number } {
  const d = toUTC(iso);
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = Date.UTC(d.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((d.getTime() - yearStart) / DAY_MS + 1) / 7);
  return { year: d.getUTCFullYear(), week };
}

/** `2026-W39` — written to the workbook so weeks pivot cleanly in Excel. */
export function isoWeekId(iso: string): string {
  const { year, week } = isoWeek(iso);
  return `${year}-W${String(week).padStart(2, '0')}`;
}

/**
 * Excel number-format applied to the Date column so Excel itself displays
 * dates the way the app does. Display-only; the stored value is a serial.
 */
export const EXCEL_DATE_NUMBER_FORMAT = 'dd-mm-yyyy';

/** ISO → `DD-MM-YYYY` for display. Non-ISO input is returned unchanged. */
export function formatDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : iso;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function weekdayShort(iso: string): string {
  return WEEKDAYS[toUTC(iso).getUTCDay()];
}

export function dayOfMonth(iso: string): string {
  return String(toUTC(iso).getUTCDate());
}

/** `Mon 21 Sep` */
export function formatDayLabel(iso: string): string {
  const d = toUTC(iso);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** `21 – 27 Sep` or `28 Sep – 4 Oct` for the week starting at `monday`. */
export function formatWeekRange(monday: string): string {
  const a = toUTC(monday);
  const b = toUTC(addDays(monday, 6));
  if (a.getUTCMonth() === b.getUTCMonth()) {
    return `${a.getUTCDate()} – ${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]}`;
  }
  return `${a.getUTCDate()} ${MONTHS[a.getUTCMonth()]} – ${b.getUTCDate()} ${MONTHS[b.getUTCMonth()]}`;
}

/**
 * Parse whatever Graph hands back for a Date cell into ISO, or null.
 * Handles Excel date serials (what a real date cell returns), ISO strings,
 * and European `DD-MM-YYYY` / `DD/MM/YYYY` / `DD.MM.YYYY` text.
 */
export function parseDate(value: unknown): string | null {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    // Excel serial: days since 1899-12-30.
    return fromUTC(new Date(Date.UTC(1899, 11, 30) + Math.round(value) * DAY_MS));
  }
  if (typeof value !== 'string') return null;
  const s = value.trim();
  if (!s) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const eu = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(s);
  if (eu) return `${eu[3]}-${eu[2].padStart(2, '0')}-${eu[1].padStart(2, '0')}`;
  return null;
}
