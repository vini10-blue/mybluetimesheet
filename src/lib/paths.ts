/**
 * OneDrive paths (cloud-relative to the user's OneDrive root). The workbook
 * is created from `public/timesheet-template.xlsx` on the first save if it
 * does not exist yet.
 */
export const TIMESHEET = {
  folder: 'BlueLagoon Consulting/Timesheet 2026',
  workbookPath: 'BlueLagoon Consulting/Timesheet 2026/Timesheet 2026.xlsx',
} as const;

export const TIMESHEET_YEAR: string =
  TIMESHEET.workbookPath.match(/\b(20\d{2})\b/)?.[1] ?? '';
