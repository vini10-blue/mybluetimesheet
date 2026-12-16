import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { formatDate } from './dates';
import type { Invoice, InvoiceLine, TimeEntry } from './types';

const A4 = { w: 595.28, h: 841.89 };
const M = 50; // margin
const DARK = rgb(0.1, 0.1, 0.1);
const GREY = rgb(0.45, 0.45, 0.45);
const LINE = rgb(0.85, 0.85, 0.85);
const ACCENT = rgb(0.08, 0.33, 0.18);

function money(n: number, currency: string): string {
  // pdf-lib's standard fonts have no narrow no-break space; format manually.
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  const [int, dec] = abs.toFixed(2).split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const sym = currency === 'EUR' ? '€' : currency + ' ';
  return `${sign}${sym} ${grouped},${dec}`;
}

function qty(n: number, unit: string): string {
  const s = Number(n).toFixed(2).replace(/[.,]?0+$/, '').replace('.', ',');
  return unit === 'hour' ? `${s} h` : s;
}

interface Ctx {
  doc: PDFDocument;
  page: PDFPage;
  font: PDFFont;
  bold: PDFFont;
  y: number;
}

function text(ctx: Ctx, s: string, x: number, size = 10, opts: { bold?: boolean; color?: ReturnType<typeof rgb>; align?: 'left' | 'right'; maxWidth?: number } = {}) {
  const f = opts.bold ? ctx.bold : ctx.font;
  // Standard fonts are WinAnsi: Latin-1 plus a few typographic extras.
  let str = s.replace(/[^\x00-\xFF€–—…‘’“”•]/g, '?');
  if (opts.maxWidth) {
    while (str.length > 1 && f.widthOfTextAtSize(str, size) > opts.maxWidth) str = str.slice(0, -2) + '…';
  }
  const w = f.widthOfTextAtSize(str, size);
  const px = opts.align === 'right' ? x - w : x;
  ctx.page.drawText(str, { x: px, y: ctx.y, size, font: f, color: opts.color ?? DARK });
}

function wrap(font: PDFFont, s: string, size: number, maxWidth: number): string[] {
  const words = s.split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? cur + ' ' + w : w;
    if (font.widthOfTextAtSize(t, size) <= maxWidth) cur = t;
    else {
      if (cur) lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function newPage(ctx: Ctx) {
  ctx.page = ctx.doc.addPage([A4.w, A4.h]);
  ctx.y = A4.h - M;
}

function ensure(ctx: Ctx, needed: number) {
  if (ctx.y - needed < M + 40) newPage(ctx);
}

export interface PdfInput {
  invoice: Invoice;
  lines: InvoiceLine[];
  entries: TimeEntry[]; // for the specification page
  projectNames: Record<string, string>;
  logo?: { bytes: ArrayBuffer; type: 'png' | 'jpg' } | null;
}

export async function renderInvoicePdf({ invoice, lines, entries, projectNames, logo }: PdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ctx: Ctx = { doc, page: doc.addPage([A4.w, A4.h]), font, bold, y: A4.h - M };
  const co = invoice.company_snapshot;
  const cl = invoice.client_snapshot;
  const cur = invoice.currency;
  const isCredit = invoice.kind === 'credit_note';
  const title = isCredit ? 'CREDIT NOTE' : 'INVOICE';

  doc.setTitle(`${title} ${invoice.number} – ${co.name}`);
  doc.setAuthor(co.name);

  // Logo top-right
  if (logo) {
    try {
      const img = logo.type === 'png' ? await doc.embedPng(logo.bytes) : await doc.embedJpg(logo.bytes);
      const maxW = 140, maxH = 60;
      const scale = Math.min(maxW / img.width, maxH / img.height, 1);
      ctx.page.drawImage(img, { x: A4.w - M - img.width * scale, y: A4.h - M - img.height * scale, width: img.width * scale, height: img.height * scale });
    } catch {
      /* unreadable logo: skip */
    }
  }

  // Sender block
  text(ctx, co.name, M, 16, { bold: true, color: ACCENT });
  ctx.y -= 16;
  for (const l of [co.address_line1, [co.postcode, co.city].filter(Boolean).join(' '), co.country !== 'NL' ? co.country : '']) {
    if (!l) continue;
    text(ctx, l, M, 9, { color: GREY });
    ctx.y -= 12;
  }
  const regs = [co.kvk && `KvK ${co.kvk}`, co.vat_number && `BTW ${co.vat_number}`, co.iban && `IBAN ${co.iban}`].filter(Boolean) as string[];
  for (const r of regs) {
    text(ctx, r, M, 9, { color: GREY });
    ctx.y -= 12;
  }
  for (const r of [co.email, co.phone].filter(Boolean)) {
    text(ctx, r, M, 9, { color: GREY });
    ctx.y -= 12;
  }

  ctx.y -= 24;

  // Title + meta (right) and recipient (left)
  const topY = ctx.y;
  text(ctx, title, M, 22, { bold: true });
  ctx.y -= 30;
  text(ctx, 'To', M, 9, { color: GREY });
  ctx.y -= 13;
  text(ctx, cl.name, M, 11, { bold: true });
  ctx.y -= 14;
  for (const l of [cl.contact_name, cl.address_line1, [cl.postcode, cl.city].filter(Boolean).join(' '), cl.country !== co.country ? cl.country : '', cl.vat_number && `VAT ${cl.vat_number}`]) {
    if (!l) continue;
    text(ctx, l, M, 10);
    ctx.y -= 13;
  }
  const leftBottom = ctx.y;

  ctx.y = topY;
  const metaX = A4.w - M;
  const metaLabelX = A4.w - M - 170;
  const meta: [string, string][] = [
    [isCredit ? 'Credit note no.' : 'Invoice no.', invoice.number],
    ['Date', formatDate(invoice.issue_date)],
  ];
  if (!isCredit) meta.push(['Due date', formatDate(invoice.due_date)]);
  if (invoice.period_from && invoice.period_to) meta.push(['Period', `${formatDate(invoice.period_from)} – ${formatDate(invoice.period_to)}`]);
  if (cl.reference) meta.push(['Your reference', cl.reference]);
  if (isCredit && invoice.notes) {
    const m = invoice.notes.match(/invoice (\S+)/);
    if (m) meta.push(['Credits invoice', m[1]]);
  }
  for (const [k, v] of meta) {
    text(ctx, k, metaLabelX, 9, { color: GREY });
    text(ctx, v, metaX, 10, { align: 'right', bold: k.includes('no.') });
    ctx.y -= 14;
  }

  ctx.y = Math.min(leftBottom, ctx.y) - 24;

  // Table header
  const colDesc = M;
  const colQty = A4.w - M - 200;
  const colPrice = A4.w - M - 100;
  const colAmt = A4.w - M;
  ctx.page.drawLine({ start: { x: M, y: ctx.y + 12 }, end: { x: A4.w - M, y: ctx.y + 12 }, thickness: 1, color: ACCENT });
  text(ctx, 'Description', colDesc, 9, { bold: true, color: GREY });
  text(ctx, 'Quantity', colQty, 9, { bold: true, color: GREY, align: 'right' });
  text(ctx, 'Rate', colPrice, 9, { bold: true, color: GREY, align: 'right' });
  text(ctx, 'Amount', colAmt, 9, { bold: true, color: GREY, align: 'right' });
  ctx.y -= 8;
  ctx.page.drawLine({ start: { x: M, y: ctx.y }, end: { x: A4.w - M, y: ctx.y }, thickness: 0.5, color: LINE });
  ctx.y -= 16;

  for (const l of lines) {
    const descLines = wrap(font, l.description, 10, colQty - 100 - M);
    ensure(ctx, 14 * descLines.length + 8);
    const startY = ctx.y;
    for (const d of descLines) {
      text(ctx, d, colDesc, 10);
      ctx.y -= 13;
    }
    ctx.y = startY;
    text(ctx, qty(Number(l.quantity), l.unit), colQty, 10, { align: 'right' });
    text(ctx, money(Number(l.unit_price), cur), colPrice, 10, { align: 'right' });
    text(ctx, money(Number(l.amount), cur), colAmt, 10, { align: 'right' });
    ctx.y = startY - 13 * descLines.length - 3;
    ctx.page.drawLine({ start: { x: M, y: ctx.y + 8 }, end: { x: A4.w - M, y: ctx.y + 8 }, thickness: 0.5, color: LINE });
    ctx.y -= 10;
  }

  // Totals
  ensure(ctx, 80);
  ctx.y -= 4;
  const totals: [string, string, boolean][] = [
    ['Subtotal', money(Number(invoice.subtotal), cur), false],
    [Number(invoice.vat_rate) === 0 ? 'VAT 0% (reverse-charged)' : `VAT ${Number(invoice.vat_rate)}%`, money(Number(invoice.vat_amount), cur), false],
    ['Total', money(Number(invoice.total), cur), true],
  ];
  for (const [k, v, b] of totals) {
    text(ctx, k, colPrice - 100, b ? 11 : 10, { bold: b, color: b ? DARK : GREY });
    text(ctx, v, colAmt, b ? 12 : 10, { align: 'right', bold: b });
    ctx.y -= b ? 18 : 14;
  }
  if (Number(invoice.vat_rate) === 0 && cl.country !== co.country) {
    text(ctx, 'VAT reverse-charged to the recipient (BTW verlegd, art. 196 EU VAT Directive).', M, 8.5, { color: GREY });
    ctx.y -= 12;
  }

  // Payment line + notes + footer
  ctx.y -= 16;
  if (!isCredit) {
    ensure(ctx, 40);
    const pay = wrap(font, `Please pay ${money(Number(invoice.total), cur)} before ${formatDate(invoice.due_date)} to ${co.iban || 'the account above'} quoting invoice number ${invoice.number}.`, 10, A4.w - 2 * M);
    for (const p of pay) {
      text(ctx, p, M, 10);
      ctx.y -= 13;
    }
  }
  if (invoice.notes && !isCredit) {
    ctx.y -= 6;
    for (const p of wrap(font, invoice.notes, 9.5, A4.w - 2 * M)) {
      ensure(ctx, 13);
      text(ctx, p, M, 9.5, { color: GREY });
      ctx.y -= 12;
    }
  } else if (isCredit && invoice.notes) {
    for (const p of wrap(font, invoice.notes, 9.5, A4.w - 2 * M)) {
      ensure(ctx, 13);
      text(ctx, p, M, 9.5, { color: GREY });
      ctx.y -= 12;
    }
  }
  if (co.invoice_footer) {
    ctx.y -= 10;
    for (const p of wrap(font, co.invoice_footer, 8.5, A4.w - 2 * M)) {
      ensure(ctx, 12);
      text(ctx, p, M, 8.5, { color: GREY });
      ctx.y -= 11;
    }
  }

  // Specification page: one row per time entry.
  const hourEntries = entries.slice().sort((a, b) => a.date.localeCompare(b.date));
  if (hourEntries.length > 0 && !isCredit) {
    newPage(ctx);
    text(ctx, `Specification of hours – ${title.toLowerCase()} ${invoice.number}`, M, 13, { bold: true });
    ctx.y -= 24;
    const cDate = M, cProj = M + 75, cDesc = M + 200, cHrs = A4.w - M;
    text(ctx, 'Date', cDate, 9, { bold: true, color: GREY });
    text(ctx, 'Project', cProj, 9, { bold: true, color: GREY });
    text(ctx, 'Description', cDesc, 9, { bold: true, color: GREY });
    text(ctx, 'Hours', cHrs, 9, { bold: true, color: GREY, align: 'right' });
    ctx.y -= 8;
    ctx.page.drawLine({ start: { x: M, y: ctx.y }, end: { x: A4.w - M, y: ctx.y }, thickness: 0.5, color: LINE });
    ctx.y -= 14;
    let sum = 0;
    for (const e of hourEntries) {
      const dl = wrap(font, e.description || '—', 9, cHrs - 60 - cDesc);
      ensure(ctx, 12 * dl.length + 4);
      const startY = ctx.y;
      text(ctx, formatDate(e.date), cDate, 9);
      text(ctx, e.project_id ? projectNames[e.project_id] ?? '' : '', cProj, 9, { maxWidth: cDesc - cProj - 8 });
      for (const d of dl) {
        text(ctx, d, cDesc, 9);
        ctx.y -= 12;
      }
      ctx.y = startY;
      text(ctx, qty(Number(e.hours), 'hour'), cHrs, 9, { align: 'right' });
      ctx.y = startY - 12 * dl.length - 2;
      sum += Number(e.hours);
    }
    ctx.y -= 4;
    ctx.page.drawLine({ start: { x: M, y: ctx.y + 8 }, end: { x: A4.w - M, y: ctx.y + 8 }, thickness: 0.5, color: LINE });
    ctx.y -= 6;
    text(ctx, 'Total', cDesc, 10, { bold: true });
    text(ctx, qty(sum, 'hour'), cHrs, 10, { bold: true, align: 'right' });
  }

  // Page numbers
  const pages = doc.getPages();
  pages.forEach((p, i) => {
    const s = `${co.name} · ${title.toLowerCase()} ${invoice.number} · page ${i + 1}/${pages.length}`;
    p.drawText(s, { x: M, y: 28, size: 8, font, color: GREY });
  });

  return doc.save();
}
