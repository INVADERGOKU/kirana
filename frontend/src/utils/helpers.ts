export function formatMoney(amount: number): string {
  return '₹' + Number(amount || 0).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  });
}

export function parseUtcDate(dateStr: string): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    const [y, m, d] = dateStr.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(dateStr)) {
    return new Date(dateStr.replace(' ', 'T') + 'Z');
  }
  return new Date(dateStr);
}

export function toLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDate(dateStr: string): string {
  const d = parseUtcDate(dateStr);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatTime(dateStr: string): string {
  const d = parseUtcDate(dateStr);
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
}

export function formatDateTime(dateStr: string): string {
  return `${formatDate(dateStr)}, ${formatTime(dateStr)}`;
}

export function getStockStatus(stock: number, threshold: number): 'in-stock' | 'low' | 'out' {
  if (stock <= 0) return 'out';
  if (stock <= threshold) return 'low';
  return 'in-stock';
}

export function getCategoryIcon(category: string): string {
  const icons: Record<string, string> = {
    'Beverages': '🥤',
    'Biscuits': '🍪',
    'Household': '🧹',
    'Personal Care': '🧴',
    'Grocery': '🛒',
    'Instant Food': '🍜',
    'Snacks': '🍟',
    'Dairy': '🥛',
    'Other': '📦',
    'General': '📦',
  };
  return icons[category] || '📦';
}

export function getPaymentLabel(type: string): string {
  const labels: Record<string, string> = {
    cash: 'Cash',
    upi: 'UPI',
    other: 'Other',
  };
  return labels[type] || type;
}

export function todayString(): string {
  return toLocalDateString(new Date());
}

export function clsx(...classes: (string | undefined | null | false)[]): string {
  return classes.filter(Boolean).join(' ');
}
