import { MembershipLevel, TaskSessionStatus, WithdrawalStatus, LedgerType } from '../types';

export function formatPoints(value: number): string {
  return new Intl.NumberFormat('vi-VN').format(Math.round(value || 0));
}

export function formatVnd(value: number): string {
  return `${new Intl.NumberFormat('vi-VN').format(Math.round(value || 0))} đ`;
}

export function getVietnamDateKey(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

export function getPreviousDateKey(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

export function formatTimestamp(value: unknown): string {
  if (!value) return '—';
  let date: Date | null = null;
  if (value instanceof Date) {
    date = value;
  } else if (typeof value === 'object' && value !== null && 'toDate' in value && typeof (value as { toDate: () => Date }).toDate === 'function') {
    date = (value as { toDate: () => Date }).toDate();
  } else if (typeof value === 'string' || typeof value === 'number') {
    date = new Date(value);
  }
  if (!date || Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export function computeLevel(lifetimeEarned: number): MembershipLevel {
  if (lifetimeEarned >= 5000000) return 'Diamond';
  if (lifetimeEarned >= 1000000) return 'Platinum';
  if (lifetimeEarned >= 250000) return 'Gold';
  if (lifetimeEarned >= 50000) return 'Silver';
  return 'Starter';
}

export type VipTierKey = 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond';

export function normalizeVipLevel(level?: MembershipLevel | string): VipTierKey {
  if (level === 'Diamond') return 'Diamond';
  if (level === 'Platinum') return 'Platinum';
  if (level === 'Gold') return 'Gold';
  if (level === 'Silver') return 'Silver';
  return 'Bronze';
}

export const VIP_TIER_META: Record<
  VipTierKey,
  { label: string; viLabel: string; textClass: string; ringClass: string; glowClass: string }
> = {
  Bronze: {
    label: 'Bronze',
    viLabel: 'Đồng',
    textClass: 'text-[#CD7F32]',
    ringClass: 'ring-[#CD7F32]/45 border-[#CD7F32]/30',
    glowClass: 'shadow-[0_0_16px_rgba(205,127,50,0.22)]',
  },
  Silver: {
    label: 'Silver',
    viLabel: 'Bạc',
    textClass: 'text-slate-200',
    ringClass: 'ring-slate-300/45 border-slate-300/30',
    glowClass: 'shadow-[0_0_16px_rgba(203,213,225,0.2)]',
  },
  Gold: {
    label: 'Gold',
    viLabel: 'Vàng',
    textClass: 'text-[#D4AF37]',
    ringClass: 'ring-[#D4AF37]/55 border-[#D4AF37]/40',
    glowClass: 'shadow-[0_0_18px_rgba(212,175,55,0.28)]',
  },
  Platinum: {
    label: 'Platinum',
    viLabel: 'Bạch kim',
    textClass: 'text-[#7CE8FF]',
    ringClass: 'ring-[#00D4FF]/55 border-[#00D4FF]/40',
    glowClass: 'shadow-[0_0_20px_rgba(0,212,255,0.26)]',
  },
  Diamond: {
    label: 'Diamond',
    viLabel: 'Kim cương',
    textClass: 'text-[#38BDF8]',
    ringClass: 'ring-[#38BDF8]/65 border-[#D4AF37]/45',
    glowClass: 'shadow-[0_0_24px_rgba(56,189,248,0.34)]',
  },
};

export function sanitizeExternalUrl(url: string): string | null {
  const trimmed = String(url || '').trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function safeId(prefix: string): string {
  const rand = typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
    : Math.random().toString(36).slice(2, 12);
  return `${prefix}_${Date.now()}_${rand}`;
}

export function maskAccountNumber(num: string): string {
  const digits = String(num || '').replace(/\D/g, '');
  if (digits.length <= 4) return digits;
  return `${'•'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

export function getCheckinRewardForStreak(
  streakDay: number,
  cfg: { day1: number; day3: number; day7: number; day15: number; day30: number },
): number {
  if (streakDay > 0 && streakDay % 30 === 0) return cfg.day30;
  if (streakDay > 0 && streakDay % 15 === 0) return cfg.day15;
  if (streakDay > 0 && streakDay % 7 === 0) return cfg.day7;
  if (streakDay > 0 && streakDay % 3 === 0) return cfg.day3;
  return cfg.day1;
}

export const WITHDRAWAL_STATUS_META: Record<WithdrawalStatus, { label: string; colorClass: string }> = {
  pending: { label: 'Chờ duyệt', colorClass: 'text-[#D4AF37]' },
  processing: { label: 'Đang xử lý', colorClass: 'text-[#00D4FF]' },
  approved: { label: 'Đã duyệt', colorClass: 'text-[#00D4FF]' },
  paid: { label: 'Đã thanh toán', colorClass: 'text-emerald-400' },
  rejected: { label: 'Từ chối', colorClass: 'text-rose-400' },
  cancelled: { label: 'Đã hủy', colorClass: 'text-[#94A3B8]' },
};

export const TASK_SESSION_STATUS_META: Record<TaskSessionStatus, { label: string; colorClass: string }> = {
  in_progress: { label: 'Đang thực hiện', colorClass: 'text-[#00D4FF]' },
  pending_verification: { label: 'Chờ xác minh', colorClass: 'text-[#D4AF37]' },
  completed: { label: 'Hoàn thành', colorClass: 'text-emerald-400' },
  rejected: { label: 'Từ chối', colorClass: 'text-rose-400' },
  expired: { label: 'Hết hạn', colorClass: 'text-[#94A3B8]' },
};

export const LEDGER_TYPE_LABELS: Record<LedgerType, string> = {
  TASK_REWARD: 'Thưởng nhiệm vụ',
  CHECKIN_REWARD: 'Thưởng điểm danh',
  REFERRAL_REWARD: 'Hoa hồng giới thiệu',
  ADMIN_ADJUSTMENT: 'Điều chỉnh quản trị',
  WITHDRAWAL_LOCK: 'Khóa điểm rút tiền',
  WITHDRAWAL_REFUND: 'Hoàn điểm rút tiền',
  WITHDRAWAL_SETTLEMENT: 'Quyết toán thanh toán',
  POINT_CONVERSION: 'Quy đổi điểm',
};

export function parseFriendlyError(error: unknown): string {
  if (!error) return 'Đã xảy ra lỗi không xác định.';
  const raw = error instanceof Error ? error.message : String(error);
  if (raw.includes('permission-denied') || raw.includes('Missing or insufficient permissions')) {
    return 'Bạn không có quyền thực hiện thao tác này hoặc phiên đăng nhập chưa được xác minh.';
  }
  if (raw.includes('auth/operation-not-allowed')) {
    return 'Phương thức đăng nhập Email/Mật khẩu chưa được bật trên Firebase Console. Vui lòng bật trong Authentication → Sign-in method hoặc sử dụng Google Sign-In.';
  }
  if (raw.includes('auth/email-already-in-use')) {
    return 'Địa chỉ email này đã được đăng ký.';
  }
  if (raw.includes('auth/invalid-credential') || raw.includes('auth/wrong-password') || raw.includes('auth/user-not-found')) {
    return 'Email hoặc mật khẩu không chính xác.';
  }
  if (raw.includes('auth/weak-password')) {
    return 'Mật khẩu cần tối thiểu 6 ký tự.';
  }
  if (raw.includes('auth/popup-closed-by-user')) {
    return 'Cửa sổ đăng nhập Google đã được đóng.';
  }
  if (raw.includes('Quota exceeded')) {
    return 'Đã chạm giới hạn truy vấn Firestore miễn phí trong ngày (tự đặt lại lúc 00:00 giờ Thái Bình Dương).';
  }
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.error === 'string') return parsed.error;
  } catch {
    // plain message
  }
  return raw;
}

export function toDateObject(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (
    typeof value === 'object' &&
    value !== null &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    const dt = (value as { toDate: () => Date }).toDate();
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const dt = new Date(value);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  return null;
}

export function getVietnamDateOnlyFromValue(value: unknown): string {
  const dt = toDateObject(value);
  if (!dt) return '';
  return getVietnamDateKey(dt);
}

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  // Prevent CSV formula injection when opened in Excel / Google Sheets
  const neutralized = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  const escaped = neutralized.replace(/"/g, '""');
  return `"${escaped}"`;
}

export function exportToCsv(
  filename: string,
  headers: string[],
  rows: Array<Array<unknown>>,
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  const csvContent = `\uFEFF${lines.join('\r\n')}`;
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename.endsWith('.csv') ? filename : `${filename}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

