import React, { useEffect, useState } from 'react';
import { Award, ListChecks, Trophy, Users } from 'lucide-react';
import { getLeaderboard, LeaderboardSortKey } from '../lib/services';
import { useAuth } from '../contexts/AuthContext';
import { PublicProfile } from '../types';
import { formatPoints } from '../lib/utils';
import { MEMBERSHIP_TIERS } from '../lib/constants';
import { VipTierBadge } from '../components/VipTierBadge';

export function AboutPage() {
  return (
    <div className="max-w-4xl mx-auto px-6 py-16 space-y-10">
      <div>
        <p className="text-xs text-[#D4AF37] mb-2">LN AGENCY</p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white mb-4">
          Giới thiệu nền tảng LN MMO
        </h1>
        <p className="text-[#94A3B8] leading-relaxed">
          LN MMO được thiết kế theo mô hình Hybrid MMO thương mại, kết nối các chiến dịch đối tác hợp pháp với cộng đồng thành viên trực tuyến thông qua đơn vị điểm thống nhất LN POINT và sổ cái giao dịch bất biến.
        </p>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-[#111827] border border-white/8 rounded-xl p-6">
          <h2 className="font-display text-lg font-semibold text-white mb-2">Minh bạch tài chính</h2>
          <p className="text-sm text-[#94A3B8] leading-relaxed">
            Mọi khoản cộng điểm, khóa rút tiền, hoàn điểm và quyết toán VNĐ đều được ghi thành bút toán riêng biệt trong ví Ledger, không xóa hoặc sửa lịch sử cũ.
          </p>
        </div>
        <div className="bg-[#111827] border border-white/8 rounded-xl p-6">
          <h2 className="font-display text-lg font-semibold text-white mb-2">Bảo mật nhiều lớp</h2>
          <p className="text-sm text-[#94A3B8] leading-relaxed">
            Phân tách dữ liệu PII và tài khoản ngân hàng khỏi hồ sơ công khai. Mọi quyền quản trị được kiểm soát qua RBAC nhiều vai trò và nhật ký Audit Logs.
          </p>
        </div>
      </div>
    </div>
  );
}

export function GuidePage() {
  return (
    <div className="max-w-4xl mx-auto px-6 py-16 space-y-10">
      <div>
        <p className="text-xs text-[#00D4FF] mb-2">Hướng dẫn thành viên</p>
        <h1 className="font-display text-3xl sm:text-4xl font-bold text-white mb-4">
          Quy trình tích lũy LN POINT và rút VNĐ
        </h1>
        <p className="text-[#94A3B8] leading-relaxed">
          Tất cả thao tác trên LN MMO tuân theo luồng xác minh chuẩn nhằm bảo vệ cả người dùng lẫn đối tác chiến dịch.
        </p>
      </div>

      <div className="divide-y divide-white/8 border-t border-b border-white/8">
        {[
          { step: '01.', title: 'Đăng ký và xác minh tài khoản', body: 'Sử dụng Google Sign-In hoặc Email/Mật khẩu. Mỗi tài khoản có một username duy nhất và mã giới thiệu riêng.' },
          { step: '02.', title: 'Chọn nhiệm vụ & nhận mã Tracking', body: 'Khi bắt đầu nhiệm vụ, hệ thống tạo một phiên làm việc duy nhất (Task Session) với mã tracking đối chiếu.' },
          { step: '03.', title: 'Gửi bằng chứng để kiểm duyệt thủ công', body: 'Sau khi hoàn thành nhiệm vụ, bạn gửi mô tả hoặc ảnh bằng chứng kèm mã tracking để quản trị viên kiểm tra và duyệt cộng LN POINT.' },
          { step: '04.', title: 'Điểm danh chuỗi hàng ngày', body: 'Mỗi ngày (theo múi giờ Asia/Ho_Chi_Minh), bạn điểm danh một lần để nhận LN POINT và thưởng cột mốc 3, 7, 15, 30 ngày.' },
          { step: '05.', title: 'Tạo lệnh rút VNĐ & thanh toán VietQR', body: 'Điểm rút được khóa an toàn bằng transaction. Quản trị viên đối chiếu thông tin ngân hàng, chuyển khoản VietQR thủ công và cập nhật mã giao dịch.' },
        ].map((item) => (
          <div key={item.step} className="py-5 flex gap-5">
            <span className="font-mono text-sm font-semibold text-[#D4AF37] tabular-nums shrink-0">{item.step}</span>
            <div>
              <h3 className="font-display text-base font-semibold text-white mb-1">{item.title}</h3>
              <p className="text-sm text-[#94A3B8] leading-relaxed">{item.body}</p>
            </div>
          </div>
        ))}
      </div>

      <div>
        <h2 className="font-display text-xl font-bold text-white mb-4">Mốc cấp độ thành viên</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {MEMBERSHIP_TIERS.map((tier) => (
            <div key={tier.level} className="bg-[#111827] border border-white/8 rounded-xl p-5 flex items-start gap-3.5">
              <VipTierBadge level={tier.level} size="md" />
              <div className="min-w-0">
                <div className="font-semibold text-white mb-0.5">{tier.displayLabel}</div>
                <div className="font-mono text-xs text-[#D4AF37] tabular-nums mb-1.5">
                  Từ {formatPoints(tier.minPoints)} LN POINT
                </div>
                <p className="text-xs text-[#94A3B8] leading-relaxed">{tier.benefits}</p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function LeaderboardPage({ embedded = false }: { embedded?: boolean }) {
  const { user, publicProfile } = useAuth();
  const [sortBy, setSortBy] = useState<LeaderboardSortKey>('lifetimeEarned');
  const [rows, setRows] = useState<PublicProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError('');
      try {
        const data = await getLeaderboard(50, sortBy);
        if (active) setRows(data);
      } catch {
        if (active) setError('Chưa thể tải bảng xếp hạng lúc này.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [sortBy]);

  const myRankIndex = user ? rows.findIndex((r) => r.uid === user.uid) : -1;
  const top3 = rows.slice(0, 3);

  const metricLabel =
    sortBy === 'tasksCompleted'
      ? 'Nhiệm vụ hoàn thành'
      : sortBy === 'referralCount'
        ? 'Lượt giới thiệu'
        : 'Tổng LN POINT';

  const getMetricValue = (p: PublicProfile) =>
    sortBy === 'tasksCompleted'
      ? formatPoints(p.tasksCompleted || 0)
      : sortBy === 'referralCount'
        ? formatPoints(p.referralCount || 0)
        : `${formatPoints(p.lifetimeEarned || 0)} PT`;

  const rankAccents = ['text-[#D4AF37] border-[#D4AF37]/40', 'text-slate-200 border-slate-400/30', 'text-amber-500 border-amber-600/30'];

  return (
    <div className={embedded ? 'space-y-6' : 'max-w-5xl mx-auto px-6 py-16 space-y-8'}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs text-[#D4AF37] mb-1.5">Xếp hạng cộng đồng thực tế</p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mb-2">
            Bảng xếp hạng thành viên
          </h1>
          <p className="text-sm text-[#94A3B8]">
            Dữ liệu hiển thị hoàn toàn từ hồ sơ công khai (không lộ email, số điện thoại hay thông tin ngân hàng).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#111827] border border-white/8 rounded-lg">
          {[
            { key: 'lifetimeEarned' as LeaderboardSortKey, label: 'LN POINT', icon: Trophy },
            { key: 'tasksCompleted' as LeaderboardSortKey, label: 'Nhiệm vụ', icon: ListChecks },
            { key: 'referralCount' as LeaderboardSortKey, label: 'Giới thiệu', icon: Users },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.key}
                onClick={() => setSortBy(t.key)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  sortBy === t.key ? 'bg-[#D4AF37] text-[#080B12]' : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {user && publicProfile && (
        <div className="bg-[#111827] border border-[#D4AF37]/30 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <VipTierBadge level={publicProfile.level} size="md" />
            <div>
              <div className="text-xs text-[#94A3B8] inline-flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-[#D4AF37]" />
                Vị trí của bạn ({metricLabel})
              </div>
              <div className="text-sm font-semibold text-white">
                {publicProfile.displayName} <span className="font-mono text-[#94A3B8] font-normal">@{publicProfile.username}</span>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-6 text-right">
            <div>
              <div className="text-[11px] text-[#94A3B8]">Thứ hạng</div>
              <div className="font-mono text-lg font-bold text-[#D4AF37] tabular-nums">
                {myRankIndex >= 0 ? `#${String(myRankIndex + 1).padStart(2, '0')}` : 'Ngoài Top 50'}
              </div>
            </div>
            <div>
              <div className="text-[11px] text-[#94A3B8]">{metricLabel}</div>
              <div className="font-mono text-lg font-bold text-white tabular-nums">
                {getMetricValue(publicProfile)}
              </div>
            </div>
          </div>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-sm text-rose-200">
          {error}
        </div>
      )}

      {/* Top 3 Podium Cards */}
      {!loading && top3.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {top3.map((p, idx) => (
            <div
              key={p.uid}
              className={`bg-[#111827] border rounded-xl p-5 flex flex-col justify-between gap-4 ${rankAccents[idx]}`}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono text-2xl font-bold tabular-nums">
                  #{String(idx + 1).padStart(2, '0')}
                </span>
                <VipTierBadge level={p.level} size="lg" showLabel showViLabel />
              </div>
              <div>
                <div className="font-display text-base font-bold text-white truncate">{p.displayName}</div>
                <div className="text-xs font-mono text-[#94A3B8]">@{p.username}</div>
              </div>
              <div className="pt-3 border-t border-white/8 flex items-center justify-between text-xs">
                <span className="text-[#94A3B8]">{metricLabel}</span>
                <span className="font-mono font-bold text-white tabular-nums">{getMetricValue(p)}</span>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="bg-[#111827] border border-white/8 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-white/8 text-xs text-[#94A3B8]">
              <th className="py-3.5 px-5 font-medium">Hạng</th>
              <th className="py-3.5 px-5 font-medium">Thành viên</th>
              <th className="py-3.5 px-5 font-medium">Cấp độ</th>
              <th className="py-3.5 px-5 font-medium text-right">Nhiệm vụ</th>
              <th className="py-3.5 px-5 font-medium text-right">Giới thiệu</th>
              <th className="py-3.5 px-5 font-medium text-right">Tổng LN POINT</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/6">
            {loading ? (
              Array.from({ length: 5 }).map((_, i) => (
                <tr key={i}>
                  <td colSpan={6} className="py-4 px-5">
                    <div className="h-4 bg-white/5 rounded animate-pulse w-full" />
                  </td>
                </tr>
              ))
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-12 px-5 text-center text-[#94A3B8]">
                  Chưa có thành viên nào trên bảng xếp hạng. Hãy là người đầu tiên tích lũy LN POINT.
                </td>
              </tr>
            ) : (
              rows.map((p, idx) => {
                const isMe = user?.uid === p.uid;
                return (
                  <tr
                    key={p.uid}
                    className={`transition-colors ${isMe ? 'bg-[#D4AF37]/8' : 'hover:bg-white/[0.02]'}`}
                  >
                    <td className="py-3.5 px-5 font-mono font-semibold text-[#D4AF37] tabular-nums">
                      #{String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="py-3.5 px-5">
                      <div className="font-medium text-white">
                        {p.displayName} {isMe && <span className="text-[11px] text-[#D4AF37] font-mono ml-1">(Bạn)</span>}
                      </div>
                      <div className="text-xs text-[#94A3B8] font-mono">@{p.username}</div>
                    </td>
                    <td className="py-3.5 px-5">
                      <VipTierBadge level={p.level} size="sm" showLabel />
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums text-[#94A3B8]">
                      {p.tasksCompleted || 0}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono tabular-nums text-[#94A3B8]">
                      {p.referralCount || 0}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono font-semibold tabular-nums text-white">
                      {formatPoints(p.lifetimeEarned || 0)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function LegalPage({ type }: { type: 'terms' | 'privacy' }) {
  const isTerms = type === 'terms';
  return (
    <div className="max-w-3xl mx-auto px-6 py-16 space-y-6">
      <p className="text-xs text-[#D4AF37]">Chính sách hệ thống</p>
      <h1 className="font-display text-3xl font-bold text-white">
        {isTerms ? 'Điều khoản sử dụng & Chống gian lận' : 'Chính sách bảo mật dữ liệu'}
      </h1>
      <div className="space-y-4 text-sm text-[#94A3B8] leading-relaxed">
        {isTerms ? (
          <>
            <p>1. Mỗi cá nhân chỉ được sử dụng tài khoản hợp lệ trên nền tảng LN MMO. Các hành vi tạo nhiều tài khoản để tự giới thiệu, giả mạo bằng chứng hoặc can thiệp callback đối tác sẽ bị khóa tài khoản và thu hồi điểm liên quan.</p>
            <p>2. LN POINT là đơn vị điểm nội bộ chỉ có giá trị quy đổi trong phạm vi nền tảng theo tỷ giá do Ban quản trị công bố. Mỗi lệnh rút tiền lưu giữ snapshot tỷ giá tại thời điểm tạo lệnh.</p>
            <p>3. Nhiệm vụ chỉ được ghi nhận điểm khi đã xác minh thành công. Ban quản trị có quyền tạm giữ hoặc từ chối thanh toán khi phát hiện dấu hiệu bất thường cần đối soát.</p>
            <p>4. Mọi khiếu nại được tiếp nhận và xử lý minh bạch thông qua hệ thống Ticket Support kèm nhật ký giao dịch Ledger.</p>
          </>
        ) : (
          <>
            <p>1. Hồ sơ công khai (phục vụ bảng xếp hạng) chỉ chứa tên hiển thị, username, cấp độ và tổng điểm tích lũy. Không bao giờ công khai email, số điện thoại hay thông tin ngân hàng.</p>
            <p>2. Dữ liệu tài khoản ngân hàng chỉ được sử dụng cho mục đích đối soát và thanh toán yêu cầu rút tiền của chính chủ tài khoản, được giới hạn quyền truy cập cho chủ tài khoản và bộ phận Tài chính / Super Admin.</p>
            <p>3. Mật khẩu được quản lý hoàn toàn bởi Firebase Authentication, không bao giờ lưu trữ dạng văn bản thuần trên hệ thống.</p>
            <p>4. Nhật ký quản trị và sổ cái tài chính được bảo toàn bất biến để đảm bảo khả năng kiểm toán và bảo vệ quyền lợi thành viên.</p>
          </>
        )}
      </div>
    </div>
  );
}
