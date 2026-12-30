import React, { useEffect, useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { LedgerType, WalletLedgerEntry } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { getUserLedger } from '../lib/services';
import {
  exportToCsv,
  formatPoints,
  formatTimestamp,
  formatVnd,
  getVietnamDateKey,
  getVietnamDateOnlyFromValue,
  LEDGER_TYPE_LABELS,
} from '../lib/utils';

export function WalletPage() {
  const { user, wallet, settings } = useAuth();
  const [entries, setEntries] = useState<WalletLedgerEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterType, setFilterType] = useState<'ALL' | LedgerType>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;

  useEffect(() => {
    if (!user) return;
    const load = async () => {
      try {
        const list = await getUserLedger(user.uid, 100);
        setEntries(list);
      } catch (err) {
        console.warn('Wallet ledger notice:', err);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [user]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return entries.filter((tx) => {
      if (filterType !== 'ALL' && tx.type !== filterType) return false;
      if (fromDate || toDate) {
        const dKey = getVietnamDateOnlyFromValue(tx.createdAt);
        if (!dKey) return false;
        if (fromDate && dKey < fromDate) return false;
        if (toDate && dKey > toDate) return false;
      }
      if (
        q &&
        !tx.txId.toLowerCase().includes(q) &&
        !tx.referenceId.toLowerCase().includes(q) &&
        !tx.description.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [entries, filterType, fromDate, toDate, search]);

  const handleExportCsv = () => {
    exportToCsv(
      `ln-mmo-ledger-${getVietnamDateKey()}.csv`,
      ['Mã GD', 'Loại', 'Diễn giải', 'Biến động (PT)', 'Trước (PT)', 'Sau (PT)', 'Tham chiếu', 'Thời gian'],
      filtered.map((tx) => [
        tx.txId,
        LEDGER_TYPE_LABELS[tx.type] || tx.type,
        tx.description,
        tx.amount,
        tx.balanceBefore,
        tx.balanceAfter,
        tx.referenceId,
        formatTimestamp(tx.createdAt),
      ]),
    );
  };

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white mb-1">Ví LN POINT & Sổ cái Ledger</h1>
        <p className="text-sm text-[#94A3B8]">
          Mọi biến động số dư đều được ghi thành bút toán bất biến, không bao giờ xóa hoặc chỉnh sửa trực tiếp.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: 'Available Points', val: wallet?.availablePoints || 0, sub: formatVnd(Math.floor((wallet?.availablePoints || 0) / (settings.pointsPerVnd || 1))), color: 'text-[#D4AF37]' },
          { label: 'Pending Points', val: wallet?.pendingPoints || 0, sub: 'Chờ xác minh', color: 'text-[#00D4FF]' },
          { label: 'Locked Points', val: wallet?.lockedPoints || 0, sub: 'Đang khóa rút tiền', color: 'text-white' },
          { label: 'Total Earned', val: wallet?.lifetimeEarned || 0, sub: 'Tích lũy trọn đời', color: 'text-emerald-400' },
          { label: 'Total Redeemed', val: wallet?.redeemedPoints || 0, sub: 'Đã rút VNĐ', color: 'text-[#94A3B8]' },
        ].map((box) => (
          <div key={box.label} className="bg-[#111827] border border-white/8 rounded-xl p-5">
            <div className="text-xs text-[#94A3B8] mb-1.5">{box.label}</div>
            <div className={`font-mono text-xl font-bold tabular-nums ${box.color}`}>
              {formatPoints(box.val)}
            </div>
            <div className="text-[11px] text-[#94A3B8] mt-1">{box.sub}</div>
          </div>
        ))}
      </div>

      <div className="bg-[#111827] border border-white/8 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-white/8 flex flex-col lg:flex-row gap-3 justify-between lg:items-center">
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={filterType}
              onChange={(e) => {
                setFilterType(e.target.value as 'ALL' | LedgerType);
                setPage(1);
              }}
              className="px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
            >
              <option value="ALL">Tất cả loại giao dịch</option>
              {(Object.keys(LEDGER_TYPE_LABELS) as LedgerType[]).map((k) => (
                <option key={k} value={k}>
                  {LEDGER_TYPE_LABELS[k]}
                </option>
              ))}
            </select>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => {
                setFromDate(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white font-mono focus:outline-none focus:border-[#D4AF37]"
              aria-label="Từ ngày"
            />
            <span className="text-xs text-[#94A3B8]">→</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => {
                setToDate(e.target.value);
                setPage(1);
              }}
              className="px-2.5 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white font-mono focus:outline-none focus:border-[#D4AF37]"
              aria-label="Đến ngày"
            />
            {(fromDate || toDate || filterType !== 'ALL' || search) && (
              <button
                type="button"
                onClick={() => {
                  setFilterType('ALL');
                  setFromDate('');
                  setToDate('');
                  setSearch('');
                  setPage(1);
                }}
                className="text-xs text-[#00D4FF] hover:underline cursor-pointer whitespace-nowrap px-1"
              >
                Xóa lọc
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm mã GD hoặc nội dung..."
                className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
              />
            </div>
            <button
              type="button"
              onClick={handleExportCsv}
              disabled={filtered.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D4AF37]/40 text-[#D4AF37] hover:bg-[#D4AF37]/10 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-40"
            >
              <Download className="w-3.5 h-3.5" />
              Xuất CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-white/8 text-xs text-[#94A3B8]">
                <th className="py-3 px-5 font-medium">Mã GD</th>
                <th className="py-3 px-5 font-medium">Loại</th>
                <th className="py-3 px-5 font-medium">Diễn giải</th>
                <th className="py-3 px-5 font-medium text-right">Số điểm</th>
                <th className="py-3 px-5 font-medium text-right">Trước → Sau</th>
                <th className="py-3 px-5 font-medium text-right">Thời gian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 px-5 text-center text-[#94A3B8]">Đang tải sổ cái...</td>
                </tr>
              ) : paged.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-5 text-center text-[#94A3B8]">
                    Không có bút toán nào phù hợp.
                  </td>
                </tr>
              ) : (
                paged.map((tx) => (
                  <tr key={tx.txId} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 px-5 font-mono text-xs text-[#94A3B8] whitespace-nowrap">{tx.txId}</td>
                    <td className="py-3.5 px-5 text-xs text-white font-medium whitespace-nowrap">
                      {LEDGER_TYPE_LABELS[tx.type] || tx.type}
                    </td>
                    <td className="py-3.5 px-5 text-xs text-[#94A3B8] max-w-xs truncate">{tx.description}</td>
                    <td
                      className={`py-3.5 px-5 text-right font-mono font-semibold tabular-nums whitespace-nowrap ${
                        tx.amount >= 0 ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {tx.amount >= 0 ? '+' : ''}
                      {formatPoints(tx.amount)}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono text-xs text-[#94A3B8] tabular-nums whitespace-nowrap">
                      {formatPoints(tx.balanceBefore)} → {formatPoints(tx.balanceAfter)}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono text-xs text-[#94A3B8] tabular-nums whitespace-nowrap">
                      {formatTimestamp(tx.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="px-5 py-3.5 border-t border-white/8 flex items-center justify-between text-xs text-[#94A3B8]">
            <span>
              Trang {page} / {totalPages} · {filtered.length} bút toán
            </span>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="px-3 py-1 rounded border border-white/10 disabled:opacity-40 hover:text-white cursor-pointer"
              >
                Trước
              </button>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="px-3 py-1 rounded border border-white/10 disabled:opacity-40 hover:text-white cursor-pointer"
              >
                Sau
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
