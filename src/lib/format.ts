export function formatCurrencyUsd(amount: number): string {
  if (amount === 0) return '$0';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(value);
}

export function formatLimit(limit: number | null, unit?: string): string {
  if (limit === null) return 'Unlimited';
  const formatted = formatNumber(limit);
  return unit ? `${formatted} ${unit}` : formatted;
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}
