export function formatMoney(amount: number, currency = 'EUR'): string {
  return new Intl.NumberFormat('nl-NL', { style: 'currency', currency, minimumFractionDigits: 2 }).format(amount);
}

export function formatHours(h: number): string {
  const s = h.toFixed(2).replace(/\.?0+$/, '');
  return `${s} h`;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
