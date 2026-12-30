import React, { useMemo, useState } from 'react';
import {
  clearSheetsAccessToken,
  connectGoogleSheets,
  createBackupSpreadsheet,
  extractSpreadsheetId,
  getSheetsAccessToken,
  getSheetsConnectedEmail,
  getSpreadsheetMetadata,
  SheetsApiError,
  SheetTabPayload,
  syncTabsToSpreadsheet,
} from '../lib/googleSheets';
import {
  TaskSessionDoc,
  UserPrivateProfile,
  UserRoleDoc,
  WalletDoc,
  WalletLedgerEntry,
  WithdrawalDoc,
} from '../types';
import {
  formatTimestamp,
  getVietnamDateKey,
  LEDGER_TYPE_LABELS,
  maskAccountNumber,
  sanitizeExternalUrl,
  TASK_SESSION_STATUS_META,
  WITHDRAWAL_STATUS_META,
} from '../lib/utils';
import { useToast } from './Toast';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Unplug,
  X,
} from 'lucide-react';

interface SavedSheetsConfig {
  spreadsheetId: string;
  spreadsheetTitle: string;
  spreadsheetUrl: string;
  lastSyncedAt: string;
  lastSummary: string;
}

interface GoogleSheetsSyncPanelProps {
  currentUserId: string;
  users: UserPrivateProfile[];
  roles: UserRoleDoc[];
  wallets: WalletDoc[];
  ledger: WalletLedgerEntry[];
  withdrawals: WithdrawalDoc[];
  sessions: TaskSessionDoc[];
}

function readSavedConfig(uid: string): SavedSheetsConfig | null {
  try {
    const raw = localStorage.getItem(`ln_mmo_sheets_cfg_${uid}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedSheetsConfig>;
    if (!parsed.spreadsheetId) return null;
    return {
      spreadsheetId: parsed.spreadsheetId,
      spreadsheetTitle: parsed.spreadsheetTitle || 'Bảng tính Google Sheets',
      spreadsheetUrl:
        parsed.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${parsed.spreadsheetId}`,
      lastSyncedAt: parsed.lastSyncedAt || '',
      lastSummary: parsed.lastSummary || '',
    };
  } catch {
    return null;
  }
}

function writeSavedConfig(uid: string, cfg: SavedSheetsConfig): void {
  try {
    localStorage.setItem(`ln_mmo_sheets_cfg_${uid}`, JSON.stringify(cfg));
  } catch {
    // ignore storage quota errors
  }
}

function GoogleIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="w-4 h-4 shrink-0" aria-hidden="true">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  );
}

export function GoogleSheetsSyncPanel({
  currentUserId,
  users,
  roles,
  wallets,
  ledger,
  withdrawals,
  sessions,
}: GoogleSheetsSyncPanelProps) {
  const { showToast } = useToast();

  const [savedCfg, setSavedCfg] = useState<SavedSheetsConfig | null>(() => readSavedConfig(currentUserId));
  const [connectedEmail, setConnectedEmail] = useState<string | null>(() =>
    getSheetsAccessToken() ? getSheetsConnectedEmail() || '' : null,
  );
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isCheckingSheet, setIsCheckingSheet] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [mode, setMode] = useState<'create' | 'existing'>(() =>
    readSavedConfig(currentUserId)?.spreadsheetId ? 'existing' : 'create',
  );
  const [newSheetTitle, setNewSheetTitle] = useState(`LN MMO Backup - ${getVietnamDateKey()}`);
  const [sheetUrlInput, setSheetUrlInput] = useState(() => savedCfg?.spreadsheetId || '');
  const [verifiedSheetInfo, setVerifiedSheetInfo] = useState<{
    title: string;
    tabs: string[];
  } | null>(null);

  const [syncUsers, setSyncUsers] = useState(true);
  const [syncLedger, setSyncLedger] = useState(true);
  const [syncWithdrawals, setSyncWithdrawals] = useState(true);
  const [syncSessions, setSyncSessions] = useState(true);
  const [includeFullBankAccount, setIncludeFullBankAccount] = useState(false);

  const [confirmOpen, setConfirmOpen] = useState(false);

  const isConnected = Boolean(getSheetsAccessToken()) && connectedEmail !== null;

  const builtTabs = useMemo<SheetTabPayload[]>(() => {
    const walletByUid = new Map<string, WalletDoc>();
    for (const w of wallets) walletByUid.set(w.uid, w);

    const roleByUid = new Map<string, string>();
    for (const r of roles) roleByUid.set(r.uid, r.role);

    const paidWdVndByUid = new Map<string, number>();
    for (const wd of withdrawals) {
      if (wd.status === 'paid') {
        paidWdVndByUid.set(wd.userId, (paidWdVndByUid.get(wd.userId) || 0) + (wd.netVnd || 0));
      }
    }

    const list: SheetTabPayload[] = [];

    if (syncUsers) {
      list.push({
        tabName: 'ThanhVien',
        headers: [
          'UID',
          'Họ tên',
          'Username',
          'Email',
          'Đã xác minh email',
          'Số điện thoại',
          'Vai trò',
          'Trạng thái',
          'Số dư khả dụng (PT)',
          'Điểm đang khóa (PT)',
          'Tổng tích lũy (PT)',
          'Điểm đã quy đổi (PT)',
          'Tổng đã rút (VNĐ)',
          'Mã giới thiệu',
          'Ngày tham gia',
        ],
        rows: users.map((u) => {
          const w = walletByUid.get(u.uid);
          return [
            u.uid,
            u.fullName || '',
            u.username || '',
            u.email || '',
            u.emailVerified ? 'Có' : 'Chưa',
            u.phone || '',
            roleByUid.get(u.uid) || 'USER',
            u.status === 'suspended' ? 'Đang khóa' : 'Hoạt động',
            w?.availablePoints || 0,
            w?.lockedPoints || 0,
            w?.lifetimeEarned || 0,
            w?.redeemedPoints || 0,
            paidWdVndByUid.get(u.uid) || 0,
            u.referralCode || '',
            formatTimestamp(u.createdAt),
          ];
        }),
      });
    }

    if (syncLedger) {
      list.push({
        tabName: 'SoCaiGiaoDich',
        headers: [
          'Mã bút toán',
          'UID thành viên',
          'Loại giao dịch',
          'Biến động (PT)',
          'Số dư trước (PT)',
          'Số dư sau GD (PT)',
          'Mã tham chiếu',
          'Mô tả',
          'Trạng thái',
          'Thời gian',
        ],
        rows: ledger.map((l) => [
          l.txId,
          l.userId,
          LEDGER_TYPE_LABELS[l.type] || l.type,
          l.amount || 0,
          l.balanceBefore || 0,
          l.balanceAfter || 0,
          l.referenceId || '',
          l.description || '',
          l.status || '',
          formatTimestamp(l.createdAt),
        ]),
      });
    }

    if (syncWithdrawals) {
      list.push({
        tabName: 'YeuCauRutTien',
        headers: [
          'Mã lệnh',
          'UID thành viên',
          'Email',
          'Ngân hàng',
          'Số tài khoản',
          'Chủ tài khoản',
          'Điểm rút (PT)',
          'Phí (VNĐ)',
          'Thực nhận (VNĐ)',
          'Trạng thái',
          'Mã GD / Lý do',
          'Link ảnh biên lai',
          'Thời gian tạo',
        ],
        rows: withdrawals.map((wd) => [
          wd.id,
          wd.userId,
          wd.userEmail || '',
          wd.bankName || '',
          includeFullBankAccount ? wd.accountNumber || '' : maskAccountNumber(wd.accountNumber),
          wd.accountHolder || '',
          wd.pointsRequested || 0,
          wd.feeVnd || 0,
          wd.netVnd || 0,
          WITHDRAWAL_STATUS_META[wd.status]?.label || wd.status,
          wd.paymentReference || wd.rejectionReason || '',
          wd.receiptUrl || '',
          formatTimestamp(wd.createdAt),
        ]),
      });
    }

    if (syncSessions) {
      list.push({
        tabName: 'PhienNhiemVu',
        headers: [
          'Mã phiên',
          'Mã tracking',
          'UID thành viên',
          'Nhiệm vụ',
          'Điểm thưởng (PT)',
          'Trạng thái',
          'Bằng chứng text',
          'Link ảnh bằng chứng',
          'Ghi chú duyệt',
          'Thời gian tạo',
        ],
        rows: sessions.map((s) => [
          s.sessionId,
          s.trackingCode || '',
          s.userId,
          s.taskTitle || '',
          s.rewardPoints || 0,
          TASK_SESSION_STATUS_META[s.status]?.label || s.status,
          s.proofText || '',
          s.proofUrl || '',
          s.reviewNote || '',
          formatTimestamp(s.createdAt),
        ]),
      });
    }

    return list;
  }, [
    users,
    roles,
    wallets,
    ledger,
    withdrawals,
    sessions,
    syncUsers,
    syncLedger,
    syncWithdrawals,
    syncSessions,
    includeFullBankAccount,
  ]);

  const handleConnect = async () => {
    setIsConnecting(true);
    setAuthError(null);
    try {
      const res = await connectGoogleSheets();
      setConnectedEmail(res.email || 'Tài khoản Google');
      showToast('Đã kết nối tài khoản Google Sheets thành công.', 'success');
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Không thể kết nối Google Sheets. Vui lòng cho phép cửa sổ bật lên và thử lại.';
      setAuthError(msg);
      showToast('Kết nối Google Sheets bị hủy hoặc gặp lỗi.', 'error');
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnect = () => {
    clearSheetsAccessToken();
    setConnectedEmail(null);
    setVerifiedSheetInfo(null);
    showToast('Đã ngắt phiên kết nối Google Sheets.', 'info');
  };

  const handleCheckExistingSheet = async () => {
    const token = getSheetsAccessToken();
    if (!token) {
      setConnectedEmail(null);
      showToast('Vui lòng kết nối Google Sheets trước.', 'error');
      return;
    }
    const id = extractSpreadsheetId(sheetUrlInput);
    if (!id) {
      showToast('URL hoặc ID bảng tính Google Sheets không hợp lệ.', 'error');
      return;
    }
    setIsCheckingSheet(true);
    setAuthError(null);
    try {
      const meta = await getSpreadsheetMetadata(id, token);
      setVerifiedSheetInfo({
        title: meta.title,
        tabs: meta.sheets.map((s) => s.title),
      });
      showToast(`Đã tìm thấy bảng tính "${meta.title}".`, 'success');
    } catch (err) {
      if (err instanceof SheetsApiError && err.status === 401) {
        setConnectedEmail(null);
        setAuthError(err.message);
      }
      showToast(err instanceof Error ? err.message : 'Không đọc được bảng tính.', 'error');
    } finally {
      setIsCheckingSheet(false);
    }
  };

  const handleOpenConfirm = () => {
    if (!isConnected) {
      showToast('Vui lòng kết nối Google Sheets trước khi đồng bộ.', 'error');
      return;
    }
    if (builtTabs.length === 0) {
      showToast('Vui lòng chọn ít nhất một nhóm dữ liệu để đồng bộ.', 'error');
      return;
    }
    if (mode === 'existing') {
      const id = extractSpreadsheetId(sheetUrlInput);
      if (!id) {
        showToast('Vui lòng dán URL hoặc ID bảng tính Google Sheets hợp lệ.', 'error');
        return;
      }
    }
    setConfirmOpen(true);
  };

  const handleExecuteSync = async () => {
    const token = getSheetsAccessToken();
    if (!token) {
      setConfirmOpen(false);
      setConnectedEmail(null);
      setAuthError('Phiên kết nối Google Sheets đã hết hạn. Vui lòng kết nối lại.');
      return;
    }

    setConfirmOpen(false);
    setIsSyncing(true);
    setAuthError(null);

    try {
      let targetId = '';
      if (mode === 'create') {
        const cleanTitle = newSheetTitle.trim() || `LN MMO Backup - ${getVietnamDateKey()}`;
        const created = await createBackupSpreadsheet(
          cleanTitle,
          builtTabs.map((t) => t.tabName),
          token,
        );
        targetId = created.spreadsheetId;
        setSheetUrlInput(created.spreadsheetId);
        setMode('existing');
      } else {
        targetId = extractSpreadsheetId(sheetUrlInput);
      }

      const { metadata, writtenTabs } = await syncTabsToSpreadsheet(targetId, builtTabs, token);
      const summaryText = writtenTabs.map((t) => `${t.tabName}: ${t.rowCount} dòng`).join(' · ');
      const nextCfg: SavedSheetsConfig = {
        spreadsheetId: metadata.spreadsheetId,
        spreadsheetTitle: metadata.title,
        spreadsheetUrl: metadata.spreadsheetUrl,
        lastSyncedAt: new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }),
        lastSummary: summaryText,
      };
      setSavedCfg(nextCfg);
      writeSavedConfig(currentUserId, nextCfg);
      setVerifiedSheetInfo({
        title: metadata.title,
        tabs: metadata.sheets.map((s) => s.title),
      });
      showToast('Đã đồng bộ và sao lưu dữ liệu sang Google Sheets thành công!', 'success');
    } catch (err) {
      if (err instanceof SheetsApiError && err.status === 401) {
        setConnectedEmail(null);
        setAuthError(err.message);
      }
      showToast(err instanceof Error ? err.message : 'Đồng bộ Google Sheets thất bại.', 'error');
    } finally {
      setIsSyncing(false);
    }
  };

  const handleDownloadOfflineJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      timezone: 'Asia/Ho_Chi_Minh',
      source: 'LN MMO Admin Backup',
      tabs: builtTabs.reduce<Record<string, { headers: string[]; rows: Array<Array<string | number | boolean>> }>>(
        (acc, t) => {
          acc[t.tabName] = { headers: t.headers, rows: t.rows };
          return acc;
        },
        {},
      ),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ln-mmo-backup-${getVietnamDateKey()}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('Đã tải tệp sao lưu JSON về máy.', 'success');
  };

  const targetSummaryText =
    mode === 'create'
      ? `Tạo mới bảng tính "${newSheetTitle.trim() || `LN MMO Backup - ${getVietnamDateKey()}`}"`
      : `Ghi đè các trang tính được chọn trong "${verifiedSheetInfo?.title || extractSpreadsheetId(sheetUrlInput)}"`;

  return (
    <div className="space-y-5">
      {/* Architecture Note */}
      <div className="bg-[#111827] border border-[#00D4FF]/25 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <FileSpreadsheet className="w-5 h-5 text-[#00D4FF] shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed text-[#94A3B8]">
            <span className="text-white font-semibold">Đồng bộ & sao lưu sang Google Sheets</span> giúp bạn đối soát, lọc, in ấn và bật chế độ xem offline trên Google Drive. Dữ liệu gốc (đăng nhập, số dư khóa, phân quyền) vẫn giữ an toàn trên Firebase để tránh lệch số dư.
          </div>
        </div>
        <button
          type="button"
          onClick={handleDownloadOfflineJson}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-white/15 bg-[#080B12] hover:border-[#D4AF37]/50 text-xs font-medium text-white cursor-pointer whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5 text-[#D4AF37]" />
          Tải sao lưu JSON (offline)
        </button>
      </div>

      {/* Step 1: Google Connection */}
      <div className="bg-[#111827] border border-white/8 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-white">1. Kết nối tài khoản Google Sheets</h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Quyền truy cập chỉ lưu tạm trong bộ nhớ phiên hiện tại và tự xóa khi bạn đăng xuất.
            </p>
          </div>
          {isConnected ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="inline-flex items-center gap-1.5 text-xs text-emerald-400">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>Đã kết nối{connectedEmail ? `: ${connectedEmail}` : ''}</span>
              </div>
              <button
                type="button"
                onClick={handleDisconnect}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-white/12 text-xs text-[#94A3B8] hover:text-white cursor-pointer"
              >
                <Unplug className="w-3.5 h-3.5" />
                Ngắt
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void handleConnect()}
              disabled={isConnecting}
              className="inline-flex items-center gap-2.5 px-4 py-2 rounded-lg bg-white hover:bg-slate-100 text-[#1F2937] text-xs font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-60"
            >
              {isConnecting ? <Loader2 className="w-4 h-4 animate-spin text-[#4285F4]" /> : <GoogleIcon />}
              <span>{isConnecting ? 'Đang kết nối...' : 'Sign in with Google'}</span>
            </button>
          )}
        </div>

        {authError && (
          <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{authError}</span>
          </div>
        )}
      </div>

      {/* Step 2: Target Spreadsheet & Datasets */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-6 bg-[#111827] border border-white/8 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-sm font-semibold text-white">2. Chọn bảng tính đích</h2>
          <div className="inline-flex items-center rounded-lg border border-white/12 bg-[#080B12] p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setMode('create')}
              className={`px-3 py-1.5 rounded-md font-medium cursor-pointer transition-colors ${
                mode === 'create' ? 'bg-[#D4AF37] text-[#080B12]' : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              Tạo bảng tính mới
            </button>
            <button
              type="button"
              onClick={() => setMode('existing')}
              className={`px-3 py-1.5 rounded-md font-medium cursor-pointer transition-colors ${
                mode === 'existing' ? 'bg-[#D4AF37] text-[#080B12]' : 'text-[#94A3B8] hover:text-white'
              }`}
            >
              Dùng bảng tính có sẵn
            </button>
          </div>

          {mode === 'create' ? (
            <label className="block space-y-1.5 text-xs">
              <span className="text-[#94A3B8]">Tên file Google Sheets mới</span>
              <input
                type="text"
                value={newSheetTitle}
                onChange={(e) => setNewSheetTitle(e.target.value)}
                placeholder="LN MMO Backup - 2026-12-30"
                className="w-full px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-white"
              />
            </label>
          ) : (
            <div className="space-y-2.5 text-xs">
              <label className="block space-y-1.5">
                <span className="text-[#94A3B8]">Dán đường dẫn hoặc Spreadsheet ID</span>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={sheetUrlInput}
                    onChange={(e) => {
                      setSheetUrlInput(e.target.value);
                      setVerifiedSheetInfo(null);
                    }}
                    placeholder="https://docs.google.com/spreadsheets/d/..."
                    className="flex-1 min-w-[200px] px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-white font-mono"
                  />
                  <button
                    type="button"
                    disabled={isCheckingSheet || !isConnected}
                    onClick={() => void handleCheckExistingSheet()}
                    className="px-3 py-2 rounded-lg border border-[#00D4FF]/40 text-[#00D4FF] hover:bg-[#00D4FF]/10 font-medium cursor-pointer disabled:opacity-45 whitespace-nowrap"
                  >
                    {isCheckingSheet ? 'Đang kiểm tra...' : 'Kiểm tra'}
                  </button>
                </div>
              </label>
              {verifiedSheetInfo && (
                <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-300 space-y-1">
                  <div className="font-semibold text-white">Bảng tính: {verifiedSheetInfo.title}</div>
                  <div>Các tab hiện có: {verifiedSheetInfo.tabs.join(', ') || 'Không có'}</div>
                </div>
              )}
            </div>
          )}

          {savedCfg && sanitizeExternalUrl(savedCfg.spreadsheetUrl) && (
            <div className="pt-3 border-t border-white/8 text-xs space-y-1.5">
              <div className="text-[#94A3B8]">Lần đồng bộ gần nhất</div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-white truncate">{savedCfg.spreadsheetTitle}</span>
                <a
                  href={sanitizeExternalUrl(savedCfg.spreadsheetUrl) || '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[#00D4FF] hover:underline whitespace-nowrap"
                >
                  Mở trên Google Sheets
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>
              {savedCfg.lastSyncedAt && (
                <div className="text-[11px] text-[#94A3B8]">{savedCfg.lastSyncedAt} · {savedCfg.lastSummary}</div>
              )}
            </div>
          )}
        </div>

        {/* Datasets selection */}
        <div className="lg:col-span-6 bg-[#111827] border border-white/8 rounded-xl p-5 space-y-4">
          <h2 className="font-display text-sm font-semibold text-white">3. Chọn dữ liệu đồng bộ</h2>
          <div className="space-y-2.5 text-xs">
            <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#080B12] border border-white/8 cursor-pointer">
              <input
                type="checkbox"
                checked={syncUsers}
                onChange={(e) => setSyncUsers(e.target.checked)}
                className="accent-[#D4AF37] mt-0.5"
              />
              <div className="flex-1">
                <div className="text-white font-medium">Thành viên (tab <span className="font-mono text-[#00D4FF]">ThanhVien</span>)</div>
                <div className="text-[11px] text-[#94A3B8] tabular-nums">{users.length} bản ghi — hồ sơ, vai trò, số dư khả dụng, tích lũy & đã rút VNĐ</div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#080B12] border border-white/8 cursor-pointer">
              <input
                type="checkbox"
                checked={syncLedger}
                onChange={(e) => setSyncLedger(e.target.checked)}
                className="accent-[#D4AF37] mt-0.5"
              />
              <div className="flex-1">
                <div className="text-white font-medium">Sổ cái giao dịch (tab <span className="font-mono text-[#00D4FF]">SoCaiGiaoDich</span>)</div>
                <div className="text-[11px] text-[#94A3B8] tabular-nums">{ledger.length} bút toán — cộng/trừ điểm, đối soát số dư sau giao dịch</div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#080B12] border border-white/8 cursor-pointer">
              <input
                type="checkbox"
                checked={syncWithdrawals}
                onChange={(e) => setSyncWithdrawals(e.target.checked)}
                className="accent-[#D4AF37] mt-0.5"
              />
              <div className="flex-1">
                <div className="text-white font-medium">Yêu cầu rút tiền (tab <span className="font-mono text-[#00D4FF]">YeuCauRutTien</span>)</div>
                <div className="text-[11px] text-[#94A3B8] tabular-nums">{withdrawals.length} lệnh rút — ngân hàng, chủ TK, số tiền, trạng thái & link ảnh bill</div>
              </div>
            </label>

            <label className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#080B12] border border-white/8 cursor-pointer">
              <input
                type="checkbox"
                checked={syncSessions}
                onChange={(e) => setSyncSessions(e.target.checked)}
                className="accent-[#D4AF37] mt-0.5"
              />
              <div className="flex-1">
                <div className="text-white font-medium">Phiên nhiệm vụ (tab <span className="font-mono text-[#00D4FF]">PhienNhiemVu</span>)</div>
                <div className="text-[11px] text-[#94A3B8] tabular-nums">{sessions.length} phiên — bằng chứng, mã tracking & kết quả duyệt thủ công</div>
              </div>
            </label>

            {syncWithdrawals && (
              <label className="flex items-center gap-2 text-[11px] text-amber-300 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeFullBankAccount}
                  onChange={(e) => setIncludeFullBankAccount(e.target.checked)}
                  className="accent-amber-400"
                />
                <span>Xuất đầy đủ số tài khoản ngân hàng (chỉ bật nếu bảng tính để chế độ Riêng tư)</span>
              </label>
            )}
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
            <div className="text-[11px] text-[#94A3B8]">
              Mẹo: Ghi dạng dữ liệu thô để tránh lỗi công thức và giữ đúng định dạng số.
            </div>
            <button
              type="button"
              disabled={!isConnected || isSyncing || builtTabs.length === 0}
              onClick={handleOpenConfirm}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4AF37] hover:bg-[#e1be49] text-[#080B12] text-xs font-bold cursor-pointer disabled:opacity-45 whitespace-nowrap"
            >
              {isSyncing ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              <span>{isSyncing ? 'Đang đồng bộ...' : 'Đồng bộ sang Google Sheets'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Explicit Confirmation Modal before mutating Google Sheets */}
      {confirmOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[#111827] border border-white/12 rounded-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-white/8 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#D4AF37]" />
                <h3 className="font-display text-sm font-bold text-white">Xác nhận đồng bộ Google Sheets</h3>
              </div>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="text-[#94A3B8] hover:text-white cursor-pointer"
                aria-label="Đóng"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-xs text-[#94A3B8]">
              <p className="text-slate-200">{targetSummaryText}:</p>
              <ul className="space-y-1.5 bg-[#080B12] border border-white/8 rounded-lg p-3 tabular-nums">
                {builtTabs.map((t) => (
                  <li key={t.tabName} className="flex items-center justify-between">
                    <span className="font-mono text-[#00D4FF]">{t.tabName}</span>
                    <span className="text-white font-medium">{t.rows.length} dòng</span>
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-amber-300">
                {mode === 'existing'
                  ? 'Dữ liệu cũ trong các tab trùng tên trên sẽ được thay thế bằng bản mới nhất từ hệ thống. Các tab khác trong file không bị ảnh hưởng.'
                  : 'Hệ thống sẽ tạo file Google Sheets mới trên Drive của tài khoản Google vừa kết nối.'}
              </p>
              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  className="px-4 py-2 rounded-lg border border-white/12 text-xs text-[#94A3B8] hover:text-white cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={() => void handleExecuteSync()}
                  className="px-4 py-2 rounded-lg bg-[#D4AF37] text-[#080B12] text-xs font-bold cursor-pointer"
                >
                  Xác nhận đồng bộ
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
