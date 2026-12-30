import React, { useEffect, useMemo, useState } from 'react';
import { CalendarCheck, Flame } from 'lucide-react';
import { DailyCheckinDoc } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { getUserCheckins, performDailyCheckin } from '../lib/services';
import {
  formatPoints,
  getCheckinRewardForStreak,
  getPreviousDateKey,
  getVietnamDateKey,
  parseFriendlyError,
} from '../lib/utils';
import { useToast } from '../components/Toast';

export function CheckinPage() {
  const { user, settings } = useAuth();
  const { showToast } = useToast();

  const [checkins, setCheckins] = useState<DailyCheckinDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const todayKey = getVietnamDateKey();

  const load = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const list = await getUserCheckins(user.uid);
      setCheckins(list);
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const checkedSet = useMemo(() => new Set(checkins.map((c) => c.dateKey)), [checkins]);
  const checkedToday = checkedSet.has(todayKey);

  const currentStreak = useMemo(() => {
    if (checkins.length === 0) return 0;
    const todayRec = checkins.find((c) => c.dateKey === todayKey);
    if (todayRec) return todayRec.streakDay;
    const yestKey = getPreviousDateKey(todayKey);
    const yestRec = checkins.find((c) => c.dateKey === yestKey);
    return yestRec ? yestRec.streakDay : 0;
  }, [checkins, todayKey]);

  const nextReward = getCheckinRewardForStreak(currentStreak + 1, settings.checkinRewards);

  // Build current month grid in Asia/Ho_Chi_Minh
  const [year, month] = todayKey.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthDays = Array.from({ length: daysInMonth }, (_, i) => {
    const day = i + 1;
    const dateKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return { day, dateKey };
  });

  const handleCheckin = async () => {
    if (!user) return;
    setBusy(true);
    try {
      const res = await performDailyCheckin(user.uid, settings);
      showToast(
        `Điểm danh thành công! +${formatPoints(res.rewardPoints)} LN POINT (Chuỗi ${res.streakDay} ngày).`,
        'success',
      );
      await load();
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const milestones = [
    { day: 'Ngày 1', reward: settings.checkinRewards.day1 },
    { day: 'Ngày 3', reward: settings.checkinRewards.day3 },
    { day: 'Ngày 7', reward: settings.checkinRewards.day7 },
    { day: 'Ngày 15', reward: settings.checkinRewards.day15 },
    { day: 'Ngày 30', reward: settings.checkinRewards.day30 },
  ];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white mb-1">Điểm danh hàng ngày</h1>
          <p className="text-sm text-[#94A3B8]">
            Ngày tính theo múi giờ máy chủ Asia/Ho_Chi_Minh ({todayKey}). Mỗi tài khoản điểm danh tối đa 1 lần/ngày.
          </p>
        </div>

        <button
          onClick={handleCheckin}
          disabled={checkedToday || busy || loading}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4AF37] text-[#080B12] text-sm font-semibold hover:bg-[#E5C158] transition-colors cursor-pointer disabled:opacity-50"
        >
          <CalendarCheck className="w-4 h-4" />
          {checkedToday
            ? 'Đã điểm danh hôm nay'
            : busy
              ? 'Đang xác nhận...'
              : `Điểm danh nhận +${formatPoints(nextReward)} PT`}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-[#111827] border border-white/8 rounded-xl p-5 flex items-center gap-4">
          <Flame className="w-8 h-8 text-[#D4AF37] shrink-0" />
          <div>
            <div className="text-xs text-[#94A3B8]">Chuỗi hiện tại</div>
            <div className="font-mono text-2xl font-bold text-white tabular-nums">{currentStreak} ngày</div>
          </div>
        </div>
        <div className="bg-[#111827] border border-white/8 rounded-xl p-5">
          <div className="text-xs text-[#94A3B8] mb-1">Thưởng lượt kế tiếp</div>
          <div className="font-mono text-2xl font-bold text-[#00D4FF] tabular-nums">
            +{formatPoints(nextReward)} PT
          </div>
        </div>
        <div className="bg-[#111827] border border-white/8 rounded-xl p-5">
          <div className="text-xs text-[#94A3B8] mb-1">Tổng số ngày đã điểm danh</div>
          <div className="font-mono text-2xl font-bold text-emerald-400 tabular-nums">{checkins.length}</div>
        </div>
      </div>

      {/* Milestone rewards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {milestones.map((m) => (
          <div key={m.day} className="bg-[#111827] border border-white/8 rounded-xl p-4 text-center">
            <div className="text-xs text-[#94A3B8] mb-1">{m.day}</div>
            <div className="font-mono text-base font-bold text-[#D4AF37] tabular-nums">
              +{formatPoints(m.reward)} PT
            </div>
          </div>
        ))}
      </div>

      {/* Monthly Calendar */}
      <div className="bg-[#111827] border border-white/8 rounded-xl p-6">
        <h2 className="font-display text-base font-semibold text-white mb-5">
          Lịch tháng {String(month).padStart(2, '0')}/{year}
        </h2>
        <div className="grid grid-cols-7 gap-2 sm:gap-3">
          {monthDays.map(({ day, dateKey }) => {
            const done = checkedSet.has(dateKey);
            const isToday = dateKey === todayKey;
            return (
              <div
                key={dateKey}
                className={`h-14 rounded-lg border flex flex-col items-center justify-center font-mono text-xs transition-colors ${
                  done
                    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 font-semibold'
                    : isToday
                      ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-[#D4AF37] font-semibold'
                      : 'bg-[#080B12] border-white/6 text-[#94A3B8]'
                }`}
              >
                <span className="tabular-nums">{String(day).padStart(2, '0')}</span>
                {done && <span className="text-[10px] font-sans font-normal mt-0.5">Đã nhận</span>}
                {!done && isToday && <span className="text-[10px] font-sans font-normal mt-0.5">Hôm nay</span>}
              </div>
            );
          })}
        </div>
      </div>

      {/* History Table */}
      <div className="bg-[#111827] border border-white/8 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/8">
          <h2 className="font-display text-base font-semibold text-white">Lịch sử nhận điểm danh</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-white/8 text-xs text-[#94A3B8]">
                <th className="py-3 px-6 font-medium">Ngày (VN)</th>
                <th className="py-3 px-6 font-medium">Chuỗi</th>
                <th className="py-3 px-6 font-medium text-right">Điểm thưởng</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {checkins.length === 0 ? (
                <tr>
                  <td colSpan={3} className="py-8 px-6 text-center text-[#94A3B8]">
                    Chưa có lịch sử điểm danh.
                  </td>
                </tr>
              ) : (
                checkins.map((c) => (
                  <tr key={c.id}>
                    <td className="py-3 px-6 font-mono text-white tabular-nums">{c.dateKey}</td>
                    <td className="py-3 px-6 text-[#94A3B8]">Ngày {c.streakDay}</td>
                    <td className="py-3 px-6 text-right font-mono font-semibold text-[#D4AF37] tabular-nums">
                      +{formatPoints(c.rewardPoints)} PT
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
