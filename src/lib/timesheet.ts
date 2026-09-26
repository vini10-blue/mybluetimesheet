import { EXCEL_DATE_NUMBER_FORMAT, isoWeekId, parseDate } from './dates';
import {
  appendTableRow,
  deleteTableRowAtIndex,
  ensureFolderPath,
  findFirstWorkbookTable,
  getItemByPath,
  readTableRows,
  setColumnNumberFormat,
  updateTableRowAtIndex,
  uploadSmallFile,
  type CellValue,
  type GraphContext,
  type IndexedTableRow,
} from './graph';
import { TIMESHEET } from './paths';

export interface EntryInput {
  /** ISO YYYY-MM-DD */
  date: string;
  customer: string;
  hours: number;
  description: string;
}

export interface TimeEntry extends EntryInput {
  /** Table body-row index at the time of the read. */
  index: number;
}

const TEMPLATE_URL = '/timesheet-template.xlsx';
const XLSX_MIME = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

function normalizeHeader(s: string): string {
  return s.trim().toLowerCase();
}

function headerIndex(headers: string[], ...names: string[]): number {
  return headers.findIndex((h) => names.some((n) => normalizeHeader(h) === normalizeHeader(n)));
}

function str(v: CellValue | undefined): string {
  return v == null ? '' : String(v).trim();
}

function num(v: CellValue | undefined): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    const n = Number(v.replace(',', '.').trim());
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function isBlankRow(row: IndexedTableRow): boolean {
  return row.values.every((v) => v === '' || v === null);
}

/** Upload the bundled template if the workbook does not exist yet. */
async function ensureWorkbook(ctx: GraphContext): Promise<void> {
  if (await getItemByPath(ctx, TIMESHEET.workbookPath)) return;
  await ensureFolderPath(ctx, TIMESHEET.folder.split('/'));
  const res = await fetch(TEMPLATE_URL);
  if (!res.ok) throw new Error('Could not load the workbook template.');
  await uploadSmallFile(ctx, TIMESHEET.workbookPath, XLSX_MIME, await res.blob());
}

function rowsToEntries(headers: string[], rows: IndexedTableRow[]): TimeEntry[] {
  const dateIdx = headerIndex(headers, 'Date');
  const customerIdx = headerIndex(headers, 'Customer', 'Client');
  const hoursIdx = headerIndex(headers, 'Hours');
  const descIdx = headerIndex(headers, 'Description');
  if (dateIdx < 0 || hoursIdx < 0) {
    throw new Error('The timesheet workbook is missing its Date or Hours column.');
  }
  const out: TimeEntry[] = [];
  for (const r of rows) {
    const date = parseDate(r.values[dateIdx]);
    if (!date) continue;
    out.push({
      index: r.index,
      date,
      customer: str(r.values[customerIdx]),
      hours: num(r.values[hoursIdx]) ?? 0,
      description: str(r.values[descIdx]),
    });
  }
  return out;
}

/**
 * Project the entry onto the workbook's actual header row by name, so extra
 * or reordered columns never trip Graph's row-size check.
 */
function buildRowValues(headers: string[], input: EntryInput): CellValue[] {
  const fields = new Map<string, CellValue>([
    ['date', input.date],
    ['customer', input.customer],
    ['client', input.customer],
    ['hours', input.hours],
    ['description', input.description],
    ['week', isoWeekId(input.date)],
  ]);
  return headers.map((h) => fields.get(normalizeHeader(h)) ?? '');
}

async function applyDateFormat(ctx: GraphContext, tableName: string, headers: string[]): Promise<void> {
  const dateHeader = headers.find((h) => normalizeHeader(h) === 'date');
  if (!dateHeader) return;
  try {
    await setColumnNumberFormat(ctx, TIMESHEET.workbookPath, tableName, dateHeader, EXCEL_DATE_NUMBER_FORMAT);
  } catch {
    // Display-only; the row is already saved.
  }
}

export async function loadEntries(ctx: GraphContext): Promise<TimeEntry[]> {
  if (!(await getItemByPath(ctx, TIMESHEET.workbookPath))) return [];
  const table = await findFirstWorkbookTable(ctx, TIMESHEET.workbookPath);
  const { headers, rows } = await readTableRows(ctx, TIMESHEET.workbookPath, table.name);
  return rowsToEntries(headers, rows);
}

export async function addEntry(ctx: GraphContext, input: EntryInput): Promise<void> {
  await ensureWorkbook(ctx);
  const table = await findFirstWorkbookTable(ctx, TIMESHEET.workbookPath);
  const { headers, rows } = await readTableRows(ctx, TIMESHEET.workbookPath, table.name);
  const values = buildRowValues(headers, input);
  // The template ships with one empty body row (Excel tables need at least
  // one); fill it rather than leaving a permanent blank line at the top.
  const blank = rows.find(isBlankRow);
  if (blank) {
    await updateTableRowAtIndex(ctx, TIMESHEET.workbookPath, table.name, blank.index, values);
  } else {
    await appendTableRow(ctx, TIMESHEET.workbookPath, table.name, values);
  }
  await applyDateFormat(ctx, table.name, headers);
}

function sameEntry(a: EntryInput, b: EntryInput): boolean {
  return (
    a.date === b.date &&
    a.customer === b.customer &&
    Math.abs(a.hours - b.hours) < 0.001 &&
    a.description === b.description
  );
}

// Row indices shift whenever rows are added or removed (in the app or in
// Excel), so re-read the table and confirm the row still holds the entry
// we're about to touch before mutating it.
async function locateRow(
  ctx: GraphContext,
  original: TimeEntry,
): Promise<{ tableName: string; headers: string[]; index: number }> {
  const table = await findFirstWorkbookTable(ctx, TIMESHEET.workbookPath);
  const { headers, rows } = await readTableRows(ctx, TIMESHEET.workbookPath, table.name);
  const entries = rowsToEntries(headers, rows);
  const match =
    entries.find((e) => e.index === original.index && sameEntry(e, original)) ??
    entries.find((e) => sameEntry(e, original));
  if (!match) {
    throw new Error('This entry has changed in the workbook. Refresh and try again.');
  }
  return { tableName: table.name, headers, index: match.index };
}

export async function updateEntry(ctx: GraphContext, original: TimeEntry, input: EntryInput): Promise<void> {
  const { tableName, headers, index } = await locateRow(ctx, original);
  await updateTableRowAtIndex(ctx, TIMESHEET.workbookPath, tableName, index, buildRowValues(headers, input));
  await applyDateFormat(ctx, tableName, headers);
}

export async function deleteEntry(ctx: GraphContext, original: TimeEntry): Promise<void> {
  const { tableName, index } = await locateRow(ctx, original);
  await deleteTableRowAtIndex(ctx, TIMESHEET.workbookPath, tableName, index);
}

export function formatHours(h: number): string {
  return Number.isInteger(h) ? String(h) : h.toFixed(2).replace(/0$/, '');
}
