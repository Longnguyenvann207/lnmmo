import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { ArrowRight, CalendarCheck, ListChecks, ArrowUpRight, Trophy } from 'lucide-react';
import { AppRoute, AnnouncementDoc, DailyCheckinDoc, WalletLedgerEntry } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { getPublishedAnnouncements, getUserCheckins, getUserLedger } from '../lib/services';
import { MEMBERSHIP_TIERS } from '../lib/constants';
import {
  formatPoints,
  formatTimestamp,
  formatVnd,
  getCheckinRewardForStreak,
  getPreviousDateKey,
  getVietnamDateKey,
  LEDGER_TYPE_LABELS,
} from '../lib/utils';
import { VipTierBadge } from '../components/VipTierBadge';

interface DashboardPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function DashboardPage({ onNavigate }: DashboardPageProps) {
  const { user, wallet, publicProfile, settings } = useAuth();
  const [ledger, setLedger] = useState<WalletLedgerEntry[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementDoc[]>([]);
  const [checkins, setCheckins] = useState<DailyCheckinDoc[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!user) return;
    const load = async () => {
      try {
        const [entries, anns, ciList] = await Promise.all([
          getUserLedger(user.uid, 30),
          getPublishedAnnouncements(),
          getUserCheckins(user.uid),
        ]);
        setLedger(entries);
        setAnnouncements(anns);
        setCheckins(ciList);
      } catch (err) {
        console.warn('Dashboard load notice:', err);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [user]);

  const chartData = useMemo(() => {
    const grouped = new Map<string, number>();
    ledger.forEach((tx) => {
      if (tx.amount <= 0) return;
      const d =
        tx.createdAt && typeof tx.createdAt === 'object' && 'toDate' in tx.createdAt
          ? (tx.createdAt as { toDate: () => Date }).toDate()
          : new Date();
      const key = `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
      grouped.set(key, (grouped.get(key) || 0) + tx.amount);
    });
    return Array.from(grouped.entries())
      .map(([day, points]) => ({ day, points }))
      .reverse()
      .slice(-14);
  }, [ledger]);

  const vndValue = Math.floor((wallet?.availablePoints || 0) / (settings.pointsPerVnd || 1));
  const lifetime = wallet?.lifetimeEarned || 0;
  let currentTierIdx = 0;
  for (let i = MEMBERSHIP_TIERS.length - 1; i >= 0; i--) {
    if (lifetime >= MEMBERSHIP_TIERS[i].minPoints) {
      currentTierIdx = i;
      break;
    }
  }
  const currentTier = MEMBERSHIP_TIERS[currentTierIdx];
  const nextTier = MEMBERSHIP_TIERS[currentTierIdx + 1] || null;
  const tierProgress = nextTier
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(
            ((lifetime - currentTier.minPoints) / (nextTier.minPoints - currentTier.minPoints)) * 100,
          ),
        ),
      )
    : 100;
  const pointsToNext = nextTier ? Math.max(0, nextTier.minPoints - lifetime) : 0;

  const todayKey = getVietnamDateKey();
  const checkedToday = checkins.some((c) => c.dateKey === todayKey);
  const currentStreak = (() => {
    if (checkins.length === 0) return 0;
    const yestRec = checkins.find((c) => c.dateKey === getPreviousDateKey(todayKey));
    const todayRec = checkins.find((c) => c.dateKey === todayKey);
    return todayRec ? todayRec.streakDay : yestRec ? yestRec.streakDay : 0;
  })();
  const nextCheckinReward = getCheckinRewardForStreak(currentStreak + 1, settings.checkinRewards);

  const kpis = [
    { label: 'Điểm khả dụng', value: wallet?.availablePoints || 0, accent: 'text-[#D4AF37]', sub: `≈ ${formatVnd(vndValue)}` },
    { label: 'Điểm đang chờ', value: wallet?.pendingPoints || 0, accent: 'text-[#00D4FF]', sub: 'Chờ Admin duyệt thủ công' },
    { label: 'Điểm đang khóa', value: wallet?.lockedPoints || 0, accent: 'text-white', sub: 'Trong lệnh rút tiền' },
    { label: 'Tổng tích lũy', value: lifetime, accent: 'text-emerald-400', sub: `Hạng VIP ${currentTier.displayLabel}` },
    { label: 'Đã quy đổi', value: wallet?.redeemedPoints || 0, accent: 'text-[#94A3B8]', sub: 'Đã quyết toán VNĐ' },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mb-1">
            Xin chào, {publicProfile?.displayName || 'Thành viên'}
          </h1>
          <p className="text-sm text-[#94A3B8]">
            Tỷ giá hiện tại: {formatPoints(settings.pointsPerVnd * 1000)} LN POINT = 1.000 VNĐ · Mã giới thiệu:{' '}
            <span className="font-mono text-[#D4AF37]">{publicProfile?.referralCode || '—'}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => onNavigate('checkin')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/12 bg-[#111827] text-xs font-medium text-white hover:border-[#D4AF37]/60 transition-colors cursor-pointer"
          >
            <CalendarCheck className="w-3.5 h-3.5 text-[#D4AF37]" />
            Điểm danh
          </button>
          <button
            onClick={() => onNavigate('tasks')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF37] text-[#080B12] text-xs font-semibold hover:bg-[#E5C158] transition-colors cursor-pointer"
          >
            <ListChecks className="w-3.5 h-3.5" />
            Làm nhiệm vụ
          </button>
        </div>
      </div>

      {/* Daily Check-in Reminder Banner */}
      {!loading && !checkedToday && (
        <div className="bg-gradient-to-r from-[#D4AF37]/15 via-[#111827] to-[#111827] border border-[#D4AF37]/40 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-lg bg-[#D4AF37]/20 border border-[#D4AF37]/40 flex items-center justify-center shrink-0">
              <CalendarCheck className="w-5 h-5 text-[#D4AF37]" />
            </div>
            <div>
              <div className="text-sm font-semibold text-white">
                Bạn chưa điểm danh hôm nay ({todayKey})
              </div>
              <div className="text-xs text-[#94A3B8] mt-0.5">
                {currentStreak > 0
                  ? `Duy trì chuỗi ${currentStreak + 1} ngày để nhận ngay `
                  : 'Điểm danh ngày hôm nay để nhận ngay '}
                <span className="font-mono font-semibold text-[#D4AF37]">
                  +{formatPoints(nextCheckinReward)} LN POINT
                </span>
              </div>
            </div>
          </div>
          <button
            onClick={() => onNavigate('checkin')}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#D4AF37] text-[#080B12] text-xs font-semibold hover:bg-[#E5C158] transition-colors cursor-pointer whitespace-nowrap"
          >
            Điểm danh ngay
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        {kpis.map((item) => (
          <div key={item.label} className="bg-[#111827] border border-white/8 rounded-xl p-5">
            <div className="text-xs text-[#94A3B8] mb-2">{item.label}</div>
            <div className={`font-mono text-2xl font-semibold tabular-nums ${item.accent}`}>
              {formatPoints(item.value)}
            </div>
            <div className="text-[11px] text-[#94A3B8] mt-1.5">{item.sub}</div>
          </div>
        ))}
      </div>

      {/* Membership Tier Progression */}
      <div className="bg-[#111827] border border-white/8 rounded-xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <VipTierBadge level={currentTier.level} size="md" />
            <div>
              <div className="text-sm font-semibold text-white inline-flex items-center gap-1.5 flex-wrap">
                <Trophy className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>Tiến trình cấp độ: <span className="text-[#D4AF37]">{currentTier.displayLabel}</span></span>
                {nextTier ? (
                  <span className="text-[#94A3B8] font-normal">→ {nextTier.displayLabel}</span>
                ) : (
                  <span className="text-emerald-400 font-normal">· Đã đạt cấp cao nhất</span>
                )}
              </div>
              <div className="text-xs text-[#94A3B8]">
                {nextTier
                  ? `Cần thêm ${formatPoints(pointsToNext)} LN POINT để lên ${nextTier.displayLabel} (hoa hồng tham chiếu ${nextTier.referralBonusRate}).`
                  : currentTier.benefits}
              </div>
            </div>
          </div>
          <button
            onClick={() => onNavigate('leaderboard')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#00D4FF] hover:underline cursor-pointer whitespace-nowrap"
          >
            Xem bảng xếp hạng
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="h-2 w-full rounded-full bg-white/8 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#D4AF37] to-[#00D4FF] transition-all"
              style={{ width: `${tierProgress}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono text-[#94A3B8] tabular-nums">
            <span>{formatPoints(lifetime)} PT ({tierProgress}%)</span>
            <span>{nextTier ? `Mốc kế: ${formatPoints(nextTier.minPoints)} PT` : 'Diamond Max'}</span>
          </div>
        </div>
      </div>

      {/* Chart + Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 bg-[#111827] border border-white/8 rounded-xl p-6 flex flex-col">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="font-display text-base font-semibold text-white">Biến động điểm thưởng</h2>
              <p className="text-xs text-[#94A3B8]">Tổng hợp từ các bút toán dương trong sổ cái Ledger thực tế</p>
            </div>
          </div>
          {loading ? (
            <div className="h-60 bg-white/5 rounded-lg animate-pulse" />
          ) : chartData.length === 0 ? (
            <div className="flex-1 min-h-[220px] flex flex-col items-center justify-center text-center border border-dashed border-white/10 rounded-lg p-6">
              <p className="text-sm text-[#94A3B8] mb-4">
                Chưa có giao dịch thưởng nào trong sổ cái. Hãy điểm danh hôm nay hoặc nhận nhiệm vụ đầu tiên.
              </p>
              <button
                onClick={() => onNavigate('checkin')}
                className="px-4 py-2 rounded-lg bg-[#D4AF37] text-[#080B12] text-xs font-semibold hover:bg-[#E5C158] transition-colors cursor-pointer"
              >
                Điểm danh ngay
              </button>
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs>
                    <linearGradient id="goldFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#D4AF37" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#D4AF37" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="day" stroke="#94A3B8" fontSize={11} tickLine={false} axisLine={false} />
                  <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} axisLine={false} width={52} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0B0F18',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '8px',
                      fontSize: '12px',
                    }}
                    formatter={(val: unknown) => [`+${formatPoints(Number(val))} LN POINT`, 'Thưởng']}
                  />
                  <Area
                    type="monotone"
                    dataKey="points"
                    stroke="#D4AF37"
                    strokeWidth={2}
                    fillOpacity={1}
                    fill="url(#goldFill)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-4 bg-[#111827] border border-white/8 rounded-xl p-6 flex flex-col justify-between gap-6">
          <div>
            <h2 className="font-display text-base font-semibold text-white mb-4">Thao tác nhanh</h2>
            <div className="divide-y divide-white/6">
              {[
                { label: 'Điểm danh nhận thưởng ngày', route: 'checkin' as AppRoute, meta: `Tối đa ${formatPoints(settings.checkinRewards.day30)} PT` },
                { label: 'Thực hiện nhiệm vụ đối tác', route: 'tasks' as AppRoute, meta: '5 nhóm Hybrid MMO' },
                { label: 'Tạo lệnh rút tiền VNĐ', route: 'withdraw' as AppRoute, meta: `Từ ${formatPoints(settings.minWithdrawalPoints)} PT` },
                { label: 'Chia sẻ mã giới thiệu & QR', route: 'referrals' as AppRoute, meta: `Hoa hồng ${formatPoints(settings.referralFixedBonus)} PT` },
              ].map((row) => (
                <button
                  key={row.route}
                  onClick={() => onNavigate(row.route)}
                  className="w-full py-3.5 flex items-center justify-between gap-3 text-left group cursor-pointer"
                >
                  <div>
                    <div className="text-sm font-medium text-white group-hover:text-[#D4AF37] transition-colors">
                      {row.label}
                    </div>
                    <div className="text-xs text-[#94A3B8]">{row.meta}</div>
                  </div>
                  <ArrowRight className="w-4 h-4 text-[#94A3B8] group-hover:text-[#D4AF37] transition-transform group-hover:translate-x-0.5 shrink-0" />
                </button>
              ))}
            </div>
          </div>

          {announcements.length > 0 && (
            <div className="pt-4 border-t border-white/8">
              <div className="text-xs font-medium text-[#00D4FF] mb-2">Thông báo mới</div>
              <div className="text-sm font-medium text-white mb-1">{announcements[0].title}</div>
              <p className="text-xs text-[#94A3B8] line-clamp-2">{announcements[0].body}</p>
            </div>
          )}
        </div>
      </div>

      {/* Recent Ledger Entries */}
      <div className="bg-[#111827] border border-white/8 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/8 flex items-center justify-between">
          <h2 className="font-display text-base font-semibold text-white">Giao dịch sổ cái gần đây</h2>
          <button
            onClick={() => onNavigate('wallet')}
            className="inline-flex items-center gap-1 text-xs font-medium text-[#00D4FF] hover:underline cursor-pointer"
          >
            Xem toàn bộ
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-white/8 text-xs text-[#94A3B8]">
                <th className="py-3 px-6 font-medium">Loại giao dịch</th>
                <th className="py-3 px-6 font-medium">Mô tả</th>
                <th className="py-3 px-6 font-medium text-right">Biến động</th>
                <th className="py-3 px-6 font-medium text-right">Thời gian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {loading ? (
                <tr>
                  <td colSpan={4} className="py-8 px-6 text-center text-[#94A3B8]">
                    Đang tải sổ cái...
                  </td>
                </tr>
              ) : ledger.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 px-6 text-center text-[#94A3B8]">
                    Chưa có giao dịch nào được ghi nhận.
                  </td>
                </tr>
              ) : (
                ledger.slice(0, 6).map((tx) => (
                  <tr key={tx.txId} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-3.5 px-6 text-white font-medium whitespace-nowrap">
                      {LEDGER_TYPE_LABELS[tx.type] || tx.type}
                    </td>
                    <td className="py-3.5 px-6 text-[#94A3B8] max-w-sm truncate">{tx.description}</td>
                    <td
                      className={`py-3.5 px-6 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        tx.amount >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {tx.amount >= 0 ? '+' : ''}
                      {formatPoints(tx.amount)} PT
                    </td>
                    <td className="py-3.5 px-6 text-right text-xs text-[#94A3B8] font-mono tabular-nums whitespace-nowrap">
                      {formatTimestamp(tx.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
