import React, { useEffect, useState } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { Copy, Check } from 'lucide-react';
import { ReferralDoc } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { getUserReferrals } from '../lib/services';
import { formatPoints, formatTimestamp } from '../lib/utils';
import { useToast } from '../components/Toast';

export function ReferralsPage() {
  const { user, publicProfile, settings } = useAuth();
  const { showToast } = useToast();

  const [referrals, setReferrals] = useState<ReferralDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  const code = publicProfile?.referralCode || '';
  const referralUrl =
    typeof window !== 'undefined' && code
      ? `${window.location.origin}${window.location.pathname}?ref=${code}`
      : '';

  useEffect(() => {
    if (!user) return;
    const load = async () => {
      try {
        const list = await getUserReferrals(user.uid);
        setReferrals(list);
      } catch (err) {
        console.warn('Referrals notice:', err);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [user]);

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      showToast('Đã sao chép liên kết giới thiệu.', 'success');
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      showToast('Không thể sao chép tự động. Vui lòng bôi đen để sao chép.', 'error');
    }
  };

  const totalCommission = referrals.reduce((sum, r) => sum + (r.commissionPoints || 0), 0);
  const qualifiedCount = referrals.filter((r) => r.status === 'qualified' || r.status === 'rewarded').length;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-white mb-1">Chương trình giới thiệu thành viên</h1>
        <p className="text-sm text-[#94A3B8]">
          Hoa hồng chỉ được chi trả khi thành viên được giới thiệu hợp lệ và không trùng lặp (chặn tự giới thiệu từ Backend/Rules).
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-8 bg-[#111827] border border-white/8 rounded-xl p-6 flex flex-col justify-between gap-6">
          <div>
            <div className="text-xs text-[#94A3B8] mb-2">Mã giới thiệu của bạn</div>
            <div className="flex flex-wrap items-center gap-3 mb-5">
              <div className="px-4 py-2.5 rounded-lg bg-[#080B12] border border-[#D4AF37]/40 font-mono text-xl font-bold text-[#D4AF37] tracking-wider">
                {code || '—'}
              </div>
              <button
                onClick={() => copyText(code)}
                className="px-4 py-2.5 rounded-lg border border-white/12 text-xs font-medium text-white hover:border-[#D4AF37] transition-colors cursor-pointer"
              >
                Sao chép mã
              </button>
            </div>

            <div className="text-xs text-[#94A3B8] mb-2">Liên kết giới thiệu</div>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                readOnly
                value={referralUrl}
                className="flex-1 px-3.5 py-2.5 rounded-lg bg-[#080B12] border border-white/10 text-xs font-mono text-[#94A3B8]"
              />
              <button
                onClick={() => copyText(referralUrl)}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#D4AF37] text-[#080B12] text-xs font-semibold hover:bg-[#E5C158] transition-colors cursor-pointer whitespace-nowrap"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Đã sao chép' : 'Sao chép liên kết'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 pt-5 border-t border-white/8">
            <div>
              <div className="text-xs text-[#94A3B8]">Đã đăng ký</div>
              <div className="font-mono text-xl font-bold text-white tabular-nums mt-1">{referrals.length}</div>
            </div>
            <div>
              <div className="text-xs text-[#94A3B8]">Hợp lệ</div>
              <div className="font-mono text-xl font-bold text-[#00D4FF] tabular-nums mt-1">{qualifiedCount}</div>
            </div>
            <div>
              <div className="text-xs text-[#94A3B8]">Tổng hoa hồng</div>
              <div className="font-mono text-xl font-bold text-[#D4AF37] tabular-nums mt-1">
                {formatPoints(totalCommission)} PT
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-4 bg-[#111827] border border-white/8 rounded-xl p-6 flex flex-col items-center justify-center text-center">
          <div className="p-3 bg-white rounded-xl mb-4">
            {referralUrl ? (
              <QRCodeCanvas value={referralUrl} size={148} level="M" />
            ) : (
              <div className="w-[148px] h-[148px] bg-slate-200" />
            )}
          </div>
          <div className="text-sm font-semibold text-white mb-1">Mã QR giới thiệu</div>
          <p className="text-xs text-[#94A3B8] leading-relaxed">
            Mức thưởng cố định hiện hành: {formatPoints(settings.referralFixedBonus)} LN POINT / thành viên hợp lệ ({settings.referralPercent}% tham chiếu).
          </p>
        </div>
      </div>

      <div className="bg-[#111827] border border-white/8 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/8">
          <h2 className="font-display text-base font-semibold text-white">Danh sách thành viên đã giới thiệu</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-white/8 text-xs text-[#94A3B8]">
                <th className="py-3 px-6 font-medium">Thành viên</th>
                <th className="py-3 px-6 font-medium">Trạng thái</th>
                <th className="py-3 px-6 font-medium text-right">Hoa hồng</th>
                <th className="py-3 px-6 font-medium text-right">Ngày đăng ký</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {loading ? (
                <tr>
                  <td colSpan={4} className="py-8 px-6 text-center text-[#94A3B8]">Đang tải...</td>
                </tr>
              ) : referrals.length === 0 ? (
                <tr>
                  <td colSpan={4} className="py-10 px-6 text-center text-[#94A3B8]">
                    Chưa có thành viên nào đăng ký qua mã của bạn.
                  </td>
                </tr>
              ) : (
                referrals.map((r) => (
                  <tr key={r.id}>
                    <td className="py-3.5 px-6 font-mono text-white">@{r.referredUsername}</td>
                    <td className="py-3.5 px-6 text-xs text-[#00D4FF]">
                      {r.status === 'rewarded'
                        ? 'Đã trả thưởng'
                        : r.status === 'qualified'
                          ? 'Đủ điều kiện'
                          : r.status === 'flagged'
                            ? 'Cần kiểm tra'
                            : 'Đã đăng ký'}
                    </td>
                    <td className="py-3.5 px-6 text-right font-mono text-[#D4AF37] tabular-nums">
                      +{formatPoints(r.commissionPoints)} PT
                    </td>
                    <td className="py-3.5 px-6 text-right text-xs font-mono text-[#94A3B8] tabular-nums">
                      {formatTimestamp(r.createdAt)}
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
