import React, { useEffect, useState } from 'react';
import { Trash2, Plus, ShieldAlert, ExternalLink } from 'lucide-react';
import { BankAccountDoc, WithdrawalDoc } from '../types';
import { useAuth } from '../contexts/AuthContext';
import {
  addBankAccount,
  cancelOwnWithdrawal,
  computeTodayWithdrawnPoints,
  createWithdrawalRequest,
  getUserBankAccounts,
  getUserWithdrawals,
  removeBankAccount,
} from '../lib/services';
import { VIETNAM_BANKS } from '../lib/constants';
import {
  formatPoints,
  formatTimestamp,
  formatVnd,
  maskAccountNumber,
  parseFriendlyError,
  sanitizeExternalUrl,
  WITHDRAWAL_STATUS_META,
} from '../lib/utils';
import { useToast } from '../components/Toast';

export function WithdrawPage() {
  const { user, wallet, settings, resendVerification } = useAuth();
  const { showToast } = useToast();

  const [banks, setBanks] = useState<BankAccountDoc[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalDoc[]>([]);
  const [loading, setLoading] = useState(true);

  const [pointsInput, setPointsInput] = useState(String(settings.minWithdrawalPoints || 50000));
  const [selectedBankId, setSelectedBankId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  // Add bank form
  const [showAddBank, setShowAddBank] = useState(false);
  const [bankName, setBankName] = useState(VIETNAM_BANKS[0]);
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');

  const load = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [bList, wList] = await Promise.all([
        getUserBankAccounts(user.uid),
        getUserWithdrawals(user.uid),
      ]);
      setBanks(bList);
      setWithdrawals(wList);
      if (bList.length > 0 && !selectedBankId) {
        setSelectedBankId(bList[0].id);
      }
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

  const pts = Math.max(0, Math.floor(Number(pointsInput) || 0));
  const grossVnd = Math.floor(pts / (settings.pointsPerVnd || 1));
  const feeVnd = Math.floor(grossVnd * (settings.withdrawalFeePercent / 100)) + (settings.withdrawalFixedFeeVnd || 0);
  const netVnd = Math.max(0, grossVnd - feeVnd);

  const dailyLimit = Number(settings.dailyWithdrawalLimitPoints || 2000000);
  const usedToday = computeTodayWithdrawnPoints(withdrawals);
  const remainingToday = Math.max(0, dailyLimit - usedToday);
  const usagePercent = dailyLimit > 0 ? Math.min(100, Math.round((usedToday / dailyLimit) * 100)) : 0;
  const requiresEmailVerify = settings.requireVerifiedEmailForWithdrawal !== false;
  const isBlockedByEmail = requiresEmailVerify && !user?.emailVerified;
  const wouldExceedDailyLimit = pts > remainingToday;

  const handleAddBank = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    try {
      await addBankAccount(user.uid, {
        bankName,
        accountNumber,
        accountHolder,
        isDefault: banks.length === 0,
      });
      showToast('Đã lưu tài khoản ngân hàng (chỉ hiển thị riêng tư cho bạn và Finance).', 'success');
      setAccountNumber('');
      setAccountHolder('');
      setShowAddBank(false);
      await load();
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteBank = async (id: string) => {
    try {
      await removeBankAccount(id);
      setBanks((prev) => prev.filter((b) => b.id !== id));
      if (selectedBankId === id) setSelectedBankId('');
      showToast('Đã xóa tài khoản ngân hàng.', 'info');
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const bank = banks.find((b) => b.id === selectedBankId);
    if (!bank) {
      showToast('Vui lòng chọn hoặc thêm tài khoản ngân hàng nhận tiền.', 'error');
      return;
    }
    setBusy(true);
    try {
      await createWithdrawalRequest(user.uid, user.email || '', settings, {
        pointsRequested: pts,
        bankName: bank.bankName,
        accountNumber: bank.accountNumber,
        accountHolder: bank.accountHolder,
        note,
        emailVerified: Boolean(user.emailVerified),
      });
      showToast('Đã tạo yêu cầu rút tiền và khóa LN POINT an toàn.', 'success');
      setNote('');
      await load();
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async (wdId: string) => {
    if (!user) return;
    setBusy(true);
    try {
      await cancelOwnWithdrawal(user.uid, wdId);
      showToast('Đã hủy yêu cầu rút và hoàn LN POINT về số dư khả dụng.', 'success');
      await load();
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-white mb-1">Quy đổi & Rút tiền VNĐ</h1>
        <p className="text-sm text-[#94A3B8]">
          Mỗi yêu cầu lưu cố định tỷ giá snapshot tại thời điểm tạo lệnh. Điểm rút được khóa an toàn bằng Firestore Transaction.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Withdrawal Form */}
        <form
          onSubmit={handleWithdraw}
          className="lg:col-span-7 bg-[#111827] border border-white/8 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-white/8 pb-4">
            <div>
              <div className="text-xs text-[#94A3B8]">Số dư khả dụng</div>
              <div className="font-mono text-2xl font-bold text-[#D4AF37] tabular-nums">
                {formatPoints(wallet?.availablePoints || 0)} PT
              </div>
            </div>
            <div className="text-right text-xs text-[#94A3B8]">
              <div>Tỷ giá hiện hành</div>
              <div className="font-mono text-white tabular-nums mt-0.5">
                {formatPoints(settings.pointsPerVnd * 1000)} PT = 1.000 đ
              </div>
            </div>
          </div>

          {/* Daily Withdrawal Limit Meter */}
          <div className="bg-[#080B12] border border-white/8 rounded-lg p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-[#94A3B8]">Hạn mức rút hôm nay (GMT+7)</span>
              <span className="font-mono text-white tabular-nums">
                {formatPoints(usedToday)} / {formatPoints(dailyLimit)} PT
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/8 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  usagePercent >= 90 ? 'bg-rose-400' : 'bg-[#D4AF37]'
                }`}
                style={{ width: `${usagePercent}%` }}
              />
            </div>
            <div className="text-[11px] text-[#94A3B8]">
              Còn lại hôm nay:{' '}
              <span className={`font-mono font-semibold tabular-nums ${remainingToday > 0 ? 'text-[#00D4FF]' : 'text-rose-300'}`}>
                {formatPoints(remainingToday)} PT
              </span>
            </div>
          </div>

          {isBlockedByEmail && (
            <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-amber-500/10 border border-[#D4AF37]/40 text-xs text-[#F5DE93]">
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5 text-[#D4AF37]" />
                <span>
                  Bạn cần xác minh địa chỉ email trước khi gửi yêu cầu rút tiền VNĐ.
                </span>
              </div>
              <button
                type="button"
                onClick={() =>
                  void resendVerification()
                    .then(() => showToast('Đã gửi lại email xác minh tài khoản.', 'success'))
                    .catch((err) => showToast(parseFriendlyError(err), 'error'))
                }
                className="font-semibold underline hover:text-white cursor-pointer whitespace-nowrap"
              >
                Gửi lại email xác minh
              </button>
            </div>
          )}

          <div>
            <label className="block text-xs text-[#94A3B8] mb-1.5">
              Số LN POINT muốn quy đổi ({formatPoints(settings.minWithdrawalPoints)} –{' '}
              {formatPoints(settings.maxWithdrawalPoints)})
            </label>
            <input
              type="number"
              required
              min={settings.minWithdrawalPoints}
              max={settings.maxWithdrawalPoints}
              value={pointsInput}
              onChange={(e) => setPointsInput(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#080B12] border border-white/12 text-sm text-white font-mono tabular-nums focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          <div className="bg-[#080B12] border border-white/8 rounded-lg p-4 space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-[#94A3B8]">Giá trị quy đổi</span>
              <span className="font-mono text-white tabular-nums">{formatVnd(grossVnd)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#94A3B8]">
                Phí giao dịch ({settings.withdrawalFeePercent}% + {formatVnd(settings.withdrawalFixedFeeVnd)})
              </span>
              <span className="font-mono text-white tabular-nums">{formatVnd(feeVnd)}</span>
            </div>
            <div className="flex justify-between pt-2 border-t border-white/8 text-sm font-semibold">
              <span className="text-white">Số tiền thực nhận</span>
              <span className="font-mono text-[#D4AF37] tabular-nums">{formatVnd(netVnd)}</span>
            </div>
          </div>

          <div>
            <label className="block text-xs text-[#94A3B8] mb-1.5">Tài khoản ngân hàng nhận tiền</label>
            {banks.length === 0 ? (
              <p className="text-xs text-[#D4AF37]">
                Chưa có tài khoản ngân hàng nào. Vui lòng thêm ở khung bên phải.
              </p>
            ) : (
              <select
                value={selectedBankId}
                onChange={(e) => setSelectedBankId(e.target.value)}
                required
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#080B12] border border-white/12 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
              >
                {banks.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.bankName} · {maskAccountNumber(b.accountNumber)} · {b.accountHolder}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div>
            <label className="block text-xs text-[#94A3B8] mb-1.5">Ghi chú (tùy chọn)</label>
            <input
              type="text"
              maxLength={400}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ghi chú cho bộ phận tài chính..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#080B12] border border-white/12 text-sm text-white focus:outline-none focus:border-[#D4AF37]"
            />
          </div>

          {wouldExceedDailyLimit && (
            <p className="text-xs text-rose-300">
              Số điểm yêu cầu vượt quá hạn mức rút còn lại hôm nay ({formatPoints(remainingToday)} PT).
            </p>
          )}

          <button
            type="submit"
            disabled={busy || banks.length === 0 || isBlockedByEmail || wouldExceedDailyLimit}
            className="w-full py-2.5 rounded-lg bg-[#D4AF37] text-[#080B12] text-sm font-semibold hover:bg-[#E5C158] transition-colors cursor-pointer disabled:opacity-50"
          >
            {busy ? 'Đang xử lý giao dịch...' : isBlockedByEmail ? 'Cần xác minh email để rút tiền' : 'Tạo yêu cầu rút tiền'}
          </button>
        </form>

        {/* Private Bank Accounts */}
        <div className="lg:col-span-5 bg-[#111827] border border-white/8 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-semibold text-white">Tài khoản ngân hàng riêng</h2>
            <button
              onClick={() => setShowAddBank((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#D4AF37] hover:underline cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm mới
            </button>
          </div>

          {showAddBank && (
            <form onSubmit={handleAddBank} className="space-y-3 p-4 rounded-lg bg-[#080B12] border border-white/10">
              <select
                value={bankName}
                onChange={(e) => setBankName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#111827] border border-white/12 text-xs text-white"
              >
                {VIETNAM_BANKS.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
              <input
                type="text"
                required
                value={accountNumber}
                onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ''))}
                placeholder="Số tài khoản (chỉ nhập số)"
                className="w-full px-3 py-2 rounded-lg bg-[#111827] border border-white/12 text-xs text-white font-mono"
              />
              <input
                type="text"
                required
                value={accountHolder}
                onChange={(e) => setAccountHolder(e.target.value.toUpperCase())}
                placeholder="TÊN CHỦ TÀI KHOẢN (KHÔNG DẤU)"
                className="w-full px-3 py-2 rounded-lg bg-[#111827] border border-white/12 text-xs text-white"
              />
              <button
                type="submit"
                disabled={busy}
                className="w-full py-2 rounded-lg bg-[#D4AF37] text-[#080B12] text-xs font-semibold cursor-pointer"
              >
                Lưu tài khoản
              </button>
            </form>
          )}

          {loading ? (
            <div className="h-20 bg-white/5 rounded-lg animate-pulse" />
          ) : banks.length === 0 ? (
            <p className="text-xs text-[#94A3B8]">
              Thông tin ngân hàng được bảo mật riêng tư, không hiển thị trên hồ sơ công khai.
            </p>
          ) : (
            <div className="space-y-2.5">
              {banks.map((b) => (
                <div
                  key={b.id}
                  className="p-3.5 rounded-lg bg-[#080B12] border border-white/8 flex items-center justify-between gap-3"
                >
                  <div>
                    <div className="text-xs font-semibold text-white">{b.bankName}</div>
                    <div className="text-xs font-mono text-[#D4AF37] mt-0.5">{maskAccountNumber(b.accountNumber)}</div>
                    <div className="text-[11px] text-[#94A3B8]">{b.accountHolder}</div>
                  </div>
                  <button
                    onClick={() => handleDeleteBank(b.id)}
                    className="p-1.5 text-[#94A3B8] hover:text-rose-400 cursor-pointer"
                    aria-label="Xóa tài khoản ngân hàng"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Withdrawal History */}
      <div className="bg-[#111827] border border-white/8 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-white/8">
          <h2 className="font-display text-base font-semibold text-white">Lịch sử yêu cầu rút tiền</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-white/8 text-xs text-[#94A3B8]">
                <th className="py-3 px-5 font-medium">Mã lệnh</th>
                <th className="py-3 px-5 font-medium">Ngân hàng</th>
                <th className="py-3 px-5 font-medium text-right">Điểm rút</th>
                <th className="py-3 px-5 font-medium text-right">Thực nhận</th>
                <th className="py-3 px-5 font-medium">Trạng thái</th>
                <th className="py-3 px-5 font-medium text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {withdrawals.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-5 text-center text-[#94A3B8]">
                    Chưa có yêu cầu rút tiền nào.
                  </td>
                </tr>
              ) : (
                withdrawals.map((wd) => {
                  const meta = WITHDRAWAL_STATUS_META[wd.status];
                  return (
                    <tr key={wd.id} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-5 font-mono text-xs text-white">
                        {wd.id}
                        <div className="text-[11px] text-[#94A3B8]">{formatTimestamp(wd.createdAt)}</div>
                      </td>
                      <td className="py-3.5 px-5 text-xs text-[#94A3B8]">
                        {wd.bankName} · {maskAccountNumber(wd.accountNumber)}
                        {wd.paymentReference && (
                          <div className="text-[11px] font-mono text-emerald-400">Mã GD: {wd.paymentReference}</div>
                        )}
                        {wd.receiptUrl && sanitizeExternalUrl(wd.receiptUrl) && (
                          <a
                            href={sanitizeExternalUrl(wd.receiptUrl) || '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 mt-1 text-[11px] text-[#00D4FF] hover:underline"
                          >
                            <img
                              src={sanitizeExternalUrl(wd.receiptUrl) || undefined}
                              alt="Ảnh biên lai chuyển khoản"
                              referrerPolicy="no-referrer"
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.display = 'none';
                              }}
                              className="w-8 h-8 rounded object-cover border border-white/15 bg-[#080B12] shrink-0"
                            />
                            <span className="inline-flex items-center gap-1">
                              Xem ảnh bill
                              <ExternalLink className="w-3 h-3" />
                            </span>
                          </a>
                        )}
                        {wd.rejectionReason && (
                          <div className="text-[11px] text-rose-300">Lý do: {wd.rejectionReason}</div>
                        )}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums text-white">
                        {formatPoints(wd.pointsRequested)} PT
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono font-semibold tabular-nums text-[#D4AF37]">
                        {formatVnd(wd.netVnd)}
                      </td>
                      <td className={`py-3.5 px-5 text-xs font-medium ${meta.colorClass}`}>
                        {meta.label}
                      </td>
                      <td className="py-3.5 px-5 text-right">
                        {wd.status === 'pending' && (
                          <button
                            onClick={() => handleCancel(wd.id)}
                            disabled={busy}
                            className="text-xs text-rose-300 hover:underline cursor-pointer"
                          >
                            Hủy & hoàn điểm
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
