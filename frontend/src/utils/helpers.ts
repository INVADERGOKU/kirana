export function formatMoney(amount: number): string {
  return '₹' + Number(amount || 0).toLocaleString('en-IN', {
    maximumFractionDigits: 2,
    minimumFractionDigits: 0,
  });
}

export function formatDate(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatTime(dateStr: string): string {
  const d = new Date(dateStr);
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
  return new Date().toISOString().slice(0, 10);
}

export function clsx(...classes: (string | undefined | null | false)[]): string {
  return classes.filter(Boolean).join(' ');
}
