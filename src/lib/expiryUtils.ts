export type ExpiryStatus = 'expired' | 'expiring_soon' | 'fresh';

export function getDaysUntilExpiry(expiryDate: string): number {
  const today = new Date();
  const todayMidnight = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const parts = expiryDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return 999;
  const target = new Date(parts[0], parts[1] - 1, parts[2]);
  const diffMs = target.getTime() - todayMidnight.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export function getExpiryStatus(expiryDate: string, reminderDays: number): {
  status: ExpiryStatus;
  daysLeft: number;
} {
  const daysLeft = getDaysUntilExpiry(expiryDate);
  if (daysLeft < 0) {
    return { status: 'expired', daysLeft };
  }
  if (daysLeft <= reminderDays) {
    return { status: 'expiring_soon', daysLeft };
  }
  return { status: 'fresh', daysLeft };
}
