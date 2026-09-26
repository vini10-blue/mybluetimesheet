import {
  InteractionRequiredAuthError,
  type AccountInfo,
  type IPublicClientApplication,
} from '@azure/msal-browser';

const GRAPH_BASE = 'https://graph.microsoft.com/v1.0';
const GRAPH_SCOPES = ['Files.ReadWrite'];

/**
 * Microsoft Graph client — thin wrapper around fetch + MSAL token
 * acquisition, trimmed from the expenses app. All Graph errors are thrown
 * as `GraphError` so callers can branch on status without scraping strings.
 */

export class GraphError extends Error {
  readonly status: number;
  readonly graphCode: string | undefined;
  readonly retryAfterMs: number | undefined;

  constructor(status: number, graphCode: string | undefined, message: string, retryAfterMs?: number) {
    super(message);
    this.name = 'GraphError';
    this.status = status;
    this.graphCode = graphCode;
    this.retryAfterMs = retryAfterMs;
  }
}

export function graphErrorToMessage(e: unknown, fallback: string): string {
  if (e instanceof GraphError && (e.status === 423 || e.graphCode === 'resourceLocked')) {
    return 'The Excel file is open in desktop Excel and locked. Close it and try again.';
  }
  return e instanceof Error ? e.message : fallback;
}

/** URL-encode each path segment while preserving the slashes between them. */
export function encodeDrivePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/');
}

// Graph echoes the offending OneDrive path back in error text; keep it out
// of anything that might get logged.
function scrubGraphMessage(message: string): string {
  return message
    .replace(/root:[^'"\s]*/gi, 'root:/***')
    .replace(/\/(?:me\/)?drives?(?:\/[^/\s]+)?\/items\/[^/'"\s]+/gi, '/drive/items/***');
}

// Concurrent callers share one acquireTokenSilent — otherwise each could
// trigger its own interactive redirect and wedge MSAL in interaction_in_progress.
const inflightTokens = new Map<string, Promise<string>>();

async function getAccessToken(msal: IPublicClientApplication, account: AccountInfo): Promise<string> {
  const key = account.homeAccountId;
  const existing = inflightTokens.get(key);
  if (existing) return existing;

  const pending = (async (): Promise<string> => {
    try {
      const result = await msal.acquireTokenSilent({ account, scopes: GRAPH_SCOPES });
      return result.accessToken;
    } catch (e) {
      if (e instanceof InteractionRequiredAuthError) {
        await msal.acquireTokenRedirect({ account, scopes: GRAPH_SCOPES });
        throw new Error('Re-authenticating with Microsoft…');
      }
      throw e;
    }
  })();

  inflightTokens.set(key, pending);
  try {
    return await pending;
  } finally {
    inflightTokens.delete(key);
  }
}

interface GraphErrorBody {
  error?: { code?: string; message?: string };
}

const RETRYABLE_STATUSES = new Set([429, 502, 503, 504]);

function parseRetryAfter(header: string | null): number | undefined {
  if (!header) return undefined;
  const secs = Number(header);
  if (Number.isFinite(secs)) return Math.min(Math.max(secs, 0) * 1000, 30_000);
  const date = Date.parse(header);
  if (!Number.isNaN(date)) return Math.min(Math.max(date - Date.now(), 0), 30_000);
  return undefined;
}

async function graphRequestOnce<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  // Server-driven paging hands back absolute `@odata.nextLink` URLs.
  const url = /^https?:\/\//i.test(path) ? path : `${GRAPH_BASE}${path}`;
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let code: string | undefined;
    let message = `Graph ${res.status}`;
    try {
      const body = (await res.json()) as GraphErrorBody;
      code = body.error?.code;
      if (body.error?.message) message = scrubGraphMessage(body.error.message);
    } catch {
      // body wasn't JSON
    }
    throw new GraphError(res.status, code, message, parseRetryAfter(res.headers.get('Retry-After')));
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

// Only GETs are retried on 5xx — retrying a failed POST/PATCH could duplicate
// a row. A 429 was rejected outright so it is safe for any method.
async function graphRequest<T>(token: string, path: string, init?: RequestInit): Promise<T> {
  const idempotent = (init?.method ?? 'GET').toUpperCase() === 'GET';
  const maxAttempts = 3;
  let lastErr: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await graphRequestOnce<T>(token, path, init);
    } catch (e) {
      lastErr = e;
      const retryable =
        e instanceof GraphError &&
        attempt < maxAttempts - 1 &&
        (e.status === 429 || (idempotent && RETRYABLE_STATUSES.has(e.status)));
      if (!retryable) throw e;
      const backoff = 500 * 2 ** attempt + Math.random() * 250;
      await new Promise((r) => setTimeout(r, e.retryAfterMs ?? backoff));
    }
  }
  throw lastErr;
}

// ---------- Public helpers ----------

export interface GraphContext {
  msal: IPublicClientApplication;
  account: AccountInfo;
}

export type CellValue = string | number | boolean | null;

const JSON_HEADERS = { 'Content-Type': 'application/json' };

function tablePath(workbookPath: string, tableName: string): string {
  const escaped = tableName.replace(/'/g, "''");
  return `/me/drive/root:/${encodeDrivePath(workbookPath)}:/workbook/tables('${encodeURIComponent(escaped)}')`;
}

/** The workbook has exactly one Table; use whatever it is called. */
export async function findFirstWorkbookTable(
  ctx: GraphContext,
  workbookPath: string,
): Promise<{ id: string; name: string }> {
  const token = await getAccessToken(ctx.msal, ctx.account);
  const data = await graphRequest<{ value: Array<{ id: string; name: string }> }>(
    token,
    `/me/drive/root:/${encodeDrivePath(workbookPath)}:/workbook/tables`,
  );
  if (!data.value || data.value.length === 0) {
    throw new Error(
      `No Excel Table found in ${workbookPath}. Open the file in Excel, click a data row, and press Cmd+T / Ctrl+T to convert it to a Table.`,
    );
  }
  return { id: data.value[0].id, name: data.value[0].name };
}

export interface IndexedTableRow {
  /** Body-row index (0-based, excludes the header row). Shifts on insert/delete. */
  index: number;
  values: CellValue[];
}

type RawTableRow = { index: number; values: CellValue[][] };

async function readAllRowPages(token: string, firstPath: string): Promise<RawTableRow[]> {
  const all: RawTableRow[] = [];
  let next: string | null = firstPath;
  while (next) {
    const page: { value?: RawTableRow[]; '@odata.nextLink'?: string } = await graphRequest(token, next);
    if (page.value?.length) all.push(...page.value);
    next = page['@odata.nextLink'] ?? null;
  }
  return all;
}

/** Header names + every body row (all pages) of an Excel Table. */
export async function readTableRows(
  ctx: GraphContext,
  workbookPath: string,
  tableName: string,
): Promise<{ headers: string[]; rows: IndexedTableRow[] }> {
  const token = await getAccessToken(ctx.msal, ctx.account);
  const base = tablePath(workbookPath, tableName);
  const [headerData, rawRows] = await Promise.all([
    graphRequest<{ values: string[][] }>(token, `${base}/headerRowRange`),
    readAllRowPages(token, `${base}/rows`),
  ]);
  return {
    headers: headerData.values?.[0] ?? [],
    rows: rawRows.map((r) => ({ index: r.index ?? 0, values: r.values?.[0] ?? [] })),
  };
}

/** Append one row. `values` must be in the table's column order. */
export async function appendTableRow(
  ctx: GraphContext,
  workbookPath: string,
  tableName: string,
  values: ReadonlyArray<CellValue>,
): Promise<void> {
  const token = await getAccessToken(ctx.msal, ctx.account);
  await graphRequest(token, `${tablePath(workbookPath, tableName)}/rows/add`, {
    method: 'POST',
    headers: JSON_HEADERS,
    body: JSON.stringify({ values: [values] }),
  });
}

/** Replace the full row at `index`. Re-resolve the index right before calling. */
export async function updateTableRowAtIndex(
  ctx: GraphContext,
  workbookPath: string,
  tableName: string,
  index: number,
  values: ReadonlyArray<CellValue>,
): Promise<void> {
  const token = await getAccessToken(ctx.msal, ctx.account);
  await graphRequest(token, `${tablePath(workbookPath, tableName)}/rows/itemAt(index=${index})`, {
    method: 'PATCH',
    headers: JSON_HEADERS,
    body: JSON.stringify({ values: [values] }),
  });
}

export async function deleteTableRowAtIndex(
  ctx: GraphContext,
  workbookPath: string,
  tableName: string,
  index: number,
): Promise<void> {
  const token = await getAccessToken(ctx.msal, ctx.account);
  await graphRequest(token, `${tablePath(workbookPath, tableName)}/rows/itemAt(index=${index})`, {
    method: 'DELETE',
  });
}

/** Set a column's Excel number format (header cell included — inert on text). */
export async function setColumnNumberFormat(
  ctx: GraphContext,
  workbookPath: string,
  tableName: string,
  columnName: string,
  numberFormat: string,
): Promise<void> {
  const token = await getAccessToken(ctx.msal, ctx.account);
  const escapedColumn = columnName.replace(/'/g, "''");
  await graphRequest(
    token,
    `${tablePath(workbookPath, tableName)}/columns('${encodeURIComponent(escapedColumn)}')/range`,
    {
      method: 'PATCH',
      headers: JSON_HEADERS,
      body: JSON.stringify({ numberFormat }),
    },
  );
}

/** Upload a file (≤ ~4MB). The parent folder must already exist. */
export async function uploadSmallFile(
  ctx: GraphContext,
  filePath: string,
  contentType: string,
  body: Blob,
): Promise<{ id: string; webUrl: string }> {
  const token = await getAccessToken(ctx.msal, ctx.account);
  return await graphRequest<{ id: string; webUrl: string }>(
    token,
    `/me/drive/root:/${encodeDrivePath(filePath)}:/content`,
    { method: 'PUT', headers: { 'Content-Type': contentType }, body },
  );
}

/** Look up a drive item by path. Returns null on 404. */
export async function getItemByPath(
  ctx: GraphContext,
  cloudPath: string,
): Promise<{ id: string; name: string; webUrl: string } | null> {
  const token = await getAccessToken(ctx.msal, ctx.account);
  try {
    return await graphRequest<{ id: string; name: string; webUrl: string }>(
      token,
      `/me/drive/root:/${encodeDrivePath(cloudPath)}`,
    );
  } catch (e) {
    if (e instanceof GraphError && e.status === 404) return null;
    throw e;
  }
}

/** Create each missing segment of a nested folder path. Idempotent. */
export async function ensureFolderPath(ctx: GraphContext, segments: readonly string[]): Promise<void> {
  const token = await getAccessToken(ctx.msal, ctx.account);
  let parentPath = '';
  for (const segment of segments) {
    const fullPath = parentPath ? `${parentPath}/${segment}` : segment;
    try {
      await graphRequest(token, `/me/drive/root:/${encodeDrivePath(fullPath)}`);
    } catch (e) {
      if (!(e instanceof GraphError && e.status === 404)) throw e;
      await graphRequest(
        token,
        parentPath
          ? `/me/drive/root:/${encodeDrivePath(parentPath)}:/children`
          : `/me/drive/root/children`,
        {
          method: 'POST',
          headers: JSON_HEADERS,
          body: JSON.stringify({ name: segment, folder: {}, '@microsoft.graph.conflictBehavior': 'fail' }),
        },
      );
    }
    parentPath = fullPath;
  }
}
