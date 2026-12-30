import React, { useEffect, useState } from 'react';
import {
  adminAdjustUserPoints,
  adminCreateAnnouncement,
  adminDeleteAnnouncement,
  adminDeleteTask,
  adminInitializeStarterTasks,
  adminListAnnouncements,
  adminListFraudReports,
  adminListLedger,
  adminListLogs,
  adminListPendingSessions,
  adminListReferrals,
  adminListRoles,
  adminListTickets,
  adminListUsers,
  adminListWallets,
  adminListWithdrawals,
  adminSaveTask,
  adminSetUserStatus,
  adminUpdateAnnouncement,
  adminUpdateFraudReport,
  adminUpdateTicketStatus,
  financeProcessWithdrawal,
  getActiveTasks,
  getTicketMessages,
  replySupportTicket,
  rewardReferralRecord,
  reviewTaskSession,
  saveWithdrawalVerification,
  superAdminSaveSettings,
  superAdminSetUserRole,
  uploadWithdrawalReceiptImage,
} from '../lib/services';
import {
  AdminLogDoc,
  AnnouncementDoc,
  FraudReportDoc,
  ReferralDoc,
  SupportMessageDoc,
  SupportTicketDoc,
  SystemSettingsDoc,
  TaskCategory,
  TaskDoc,
  TaskSessionDoc,
  UserPrivateProfile,
  UserRoleDoc,
  UserRoleType,
  WalletDoc,
  WalletLedgerEntry,
  WithdrawalDoc,
} from '../types';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import { GoogleSheetsSyncPanel } from '../components/GoogleSheetsSyncPanel';
import {
  exportToCsv,
  formatPoints,
  formatTimestamp,
  formatVnd,
  getVietnamDateKey,
  getVietnamDateOnlyFromValue,
  LEDGER_TYPE_LABELS,
  maskAccountNumber,
  parseFriendlyError,
  sanitizeExternalUrl,
  TASK_SESSION_STATUS_META,
  WITHDRAWAL_STATUS_META,
} from '../lib/utils';
import { buildVietQrPayload } from '../lib/vietqr';
import { TASK_CATEGORY_LABELS } from '../lib/constants';
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  QrCode,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { QRCodeCanvas } from 'qrcode.react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';

type AdminTab =
  | 'overview'
  | 'tasks'
  | 'reviews'
  | 'withdrawals'
  | 'users'
  | 'referrals'
  | 'support'
  | 'sheets'
  | 'settings'
  | 'logs';

export function AdminPage() {
  const { user, role, settings, isSuperAdmin, isAdmin, isModerator, isFinance, isSupport, refreshProfile } =
    useAuth();
  const { showToast } = useToast();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [busy, setBusy] = useState(false);

  const [users, setUsers] = useState<UserPrivateProfile[]>([]);
  const [roles, setRoles] = useState<UserRoleDoc[]>([]);
  const [wallets, setWallets] = useState<WalletDoc[]>([]);
  const [tasks, setTasks] = useState<TaskDoc[]>([]);
  const [sessions, setSessions] = useState<TaskSessionDoc[]>([]);
  const [withdrawals, setWithdrawals] = useState<WithdrawalDoc[]>([]);
  const [ledger, setLedger] = useState<WalletLedgerEntry[]>([]);
  const [referrals, setReferrals] = useState<ReferralDoc[]>([]);
  const [tickets, setTickets] = useState<SupportTicketDoc[]>([]);
  const [logs, setLogs] = useState<AdminLogDoc[]>([]);
  const [fraudReports, setFraudReports] = useState<FraudReportDoc[]>([]);

  // Task form
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [taskStatus, setTaskStatus] = useState<TaskDoc['status']>('active');
  const [taskTitle, setTaskTitle] = useState('');
  const [taskDesc, setTaskDesc] = useState('');
  const [taskCategory, setTaskCategory] = useState<TaskCategory>('LINK');
  const [taskReward, setTaskReward] = useState('1500');
  const [taskMinutes, setTaskMinutes] = useState('3');
  const [taskQuota, setTaskQuota] = useState('500');
  const [taskPartner, setTaskPartner] = useState('LN AGENCY Direct');
  const [taskUrl, setTaskUrl] = useState('https://');
  const [taskInstructions, setTaskInstructions] = useState('');
  const [taskConditions, setTaskConditions] = useState('Không gian lận, không dùng VPN.');

  // VietQR Manual Payout Modal State
  const [qrWithdrawal, setQrWithdrawal] = useState<WithdrawalDoc | null>(null);
  const [showFullAccount, setShowFullAccount] = useState(false);
  const [manualNameConfirmed, setManualNameConfirmed] = useState(false);
  const [receiptUrl, setReceiptUrl] = useState('');
  const [uploadingReceipt, setUploadingReceipt] = useState(false);
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});

  // Bulk Action Selection State
  const [selectedSessionIds, setSelectedSessionIds] = useState<string[]>([]);
  const [bulkReviewNote, setBulkReviewNote] = useState('');
  const [selectedWdIds, setSelectedWdIds] = useState<string[]>([]);
  const [bulkWdReason, setBulkWdReason] = useState('');
  const [selectedRefIds, setSelectedRefIds] = useState<string[]>([]);

  // Settings & Announcements draft
  const [cfgDraft, setCfgDraft] = useState<SystemSettingsDoc>(settings);
  const [announcements, setAnnouncements] = useState<AnnouncementDoc[]>([]);
  const [editingAnnId, setEditingAnnId] = useState<string | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annCategory, setAnnCategory] = useState<AnnouncementDoc['category']>('news');
  const [annPublished, setAnnPublished] = useState(true);

  // Users search, filter, sort & detail view
  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState<'ALL' | 'active' | 'suspended' | 'risk'>('ALL');
  const [userDatePreset, setUserDatePreset] = useState<'ALL' | 'TODAY' | 'WEEK' | 'MONTH' | 'CUSTOM'>('ALL');
  const [userFromDate, setUserFromDate] = useState('');
  const [userToDate, setUserToDate] = useState('');
  const [userSortBy, setUserSortBy] = useState<
    'newest' | 'balance_desc' | 'balance_asc' | 'earned_desc' | 'withdrawn_desc' | 'withdrawn_asc' | 'flow_desc'
  >('newest');
  const [detailUserUid, setDetailUserUid] = useState<string | null>(null);

  // Support reply & filter
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [supportStatusFilter, setSupportStatusFilter] = useState<'ALL' | SupportTicketDoc['status']>('ALL');
  const [ticketMsgs, setTicketMsgs] = useState<SupportMessageDoc[]>([]);
  const [staffReply, setStaffReply] = useState('');

  // Payment reference / reject inputs
  const [payRefs, setPayRefs] = useState<Record<string, string>>({});
  const [adjDelta, setAdjDelta] = useState<Record<string, string>>({});
  const [adjReason, setAdjReason] = useState<Record<string, string>>({});

  // Accounting & Search Filters
  const [ledgerTypeFilter, setLedgerTypeFilter] = useState<string>('ALL');
  const [ledgerFromDate, setLedgerFromDate] = useState('');
  const [ledgerToDate, setLedgerToDate] = useState('');
  const [ledgerSearch, setLedgerSearch] = useState('');

  const [reviewStatusFilter, setReviewStatusFilter] = useState<string>('ALL');
  const [reviewSearch, setReviewSearch] = useState('');

  const [wdStatusFilter, setWdStatusFilter] = useState<string>('ALL');
  const [wdDatePreset, setWdDatePreset] = useState<'ALL' | 'TODAY' | 'WEEK' | 'MONTH' | 'CUSTOM'>('ALL');
  const [wdFromDate, setWdFromDate] = useState('');
  const [wdToDate, setWdToDate] = useState('');
  const [wdSearch, setWdSearch] = useState('');
  const [wdSortBy, setWdSortBy] = useState<
    'newest' | 'oldest' | 'amount_desc' | 'amount_asc' | 'balance_desc' | 'balance_asc' | 'user_wd_desc'
  >('newest');

  const getDateRangeForPreset = (preset: 'ALL' | 'TODAY' | 'WEEK' | 'MONTH'): { from: string; to: string } => {
    const today = getVietnamDateKey();
    if (preset === 'ALL') return { from: '', to: '' };
    if (preset === 'TODAY') return { from: today, to: today };
    const [y, m, d] = today.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() - (preset === 'WEEK' ? 6 : 29));
    return { from: dt.toISOString().slice(0, 10), to: today };
  };

  const toMillisSafe = (value: unknown): number => {
    if (!value) return 0;
    if (value instanceof Date) return value.getTime();
    if (
      typeof value === 'object' &&
      value !== null &&
      'toMillis' in value &&
      typeof (value as { toMillis: () => number }).toMillis === 'function'
    ) {
      return (value as { toMillis: () => number }).toMillis();
    }
    if (
      typeof value === 'object' &&
      value !== null &&
      'toDate' in value &&
      typeof (value as { toDate: () => Date }).toDate === 'function'
    ) {
      return (value as { toDate: () => Date }).toDate().getTime();
    }
    if (typeof value === 'string' || typeof value === 'number') {
      const ms = new Date(value).getTime();
      return Number.isNaN(ms) ? 0 : ms;
    }
    return 0;
  };

  useEffect(() => {
    setCfgDraft(settings);
  }, [settings]);

  const actor = {
    uid: user?.uid || '',
    email: user?.email || '',
    role,
  };

  const loadAll = async () => {
    try {
      const promises: Promise<void>[] = [];
      if (isAdmin || isSupport || isModerator || isFinance) {
        promises.push(adminListUsers().then(setUsers).catch(() => {}));
      }
      if (isAdmin) {
        promises.push(adminListRoles().then(setRoles).catch(() => {}));
        promises.push(adminListLogs().then(setLogs).catch(() => {}));
        promises.push(adminListAnnouncements().then(setAnnouncements).catch(() => {}));
      }
      if (isFinance || isAdmin) {
        promises.push(adminListWallets().then(setWallets).catch(() => {}));
        promises.push(adminListWithdrawals().then(setWithdrawals).catch(() => {}));
        promises.push(adminListLedger().then(setLedger).catch(() => {}));
      }
      if (isModerator || isAdmin) {
        promises.push(getActiveTasks().then(setTasks).catch(() => {}));
        promises.push(adminListPendingSessions().then(setSessions).catch(() => {}));
        promises.push(adminListReferrals().then(setReferrals).catch(() => {}));
        promises.push(adminListFraudReports().then(setFraudReports).catch(() => {}));
      }
      if (isSupport || isAdmin) {
        promises.push(adminListTickets().then(setTickets).catch(() => {}));
      }
      await Promise.all(promises);
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    }
  };

  useEffect(() => {
    if (!user) return;
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, role]);

  useEffect(() => {
    if (!activeTicketId) return;
    getTicketMessages(activeTicketId).then(setTicketMsgs).catch(() => {});
  }, [activeTicketId]);

  const totalIssued = wallets.reduce((s, w) => s + (w.lifetimeEarned || 0), 0);
  const totalAvailable = wallets.reduce((s, w) => s + (w.availablePoints || 0), 0);
  const totalLocked = wallets.reduce((s, w) => s + (w.lockedPoints || 0), 0);
  const totalRedeemed = wallets.reduce((s, w) => s + (w.redeemedPoints || 0), 0);
  const totalPaidVnd = withdrawals
    .filter((w) => w.status === 'paid')
    .reduce((s, w) => s + (w.netVnd || 0), 0);

  // In-memory Anti-Fraud Signals (zero extra Firestore reads)
  const bankAccountUsersMap = new Map<string, Set<string>>();
  for (const w of withdrawals) {
    const key = (w.accountNumber || '').replace(/\s+/g, '');
    if (!key) continue;
    if (!bankAccountUsersMap.has(key)) bankAccountUsersMap.set(key, new Set());
    bankAccountUsersMap.get(key)!.add(w.userId);
  }

  const proofTextUsersMap = new Map<string, Set<string>>();
  for (const s of sessions) {
    const key = (s.proofText || '').trim().toLowerCase();
    if (key.length < 8) continue;
    if (!proofTextUsersMap.has(key)) proofTextUsersMap.set(key, new Set());
    proofTextUsersMap.get(key)!.add(s.userId);
  }

  const getUserRiskSignals = (uid: string) => {
    const sharedBankSet = new Set<string>();
    for (const w of withdrawals) {
      if (w.userId !== uid) continue;
      const key = (w.accountNumber || '').replace(/\s+/g, '');
      if (key && (bankAccountUsersMap.get(key)?.size || 0) >= 2) {
        sharedBankSet.add(`${w.bankName} ${maskAccountNumber(w.accountNumber)}`);
      }
    }
    let duplicateProofCount = 0;
    let rejectedCount = 0;
    for (const s of sessions) {
      if (s.userId !== uid) continue;
      if (s.status === 'rejected') rejectedCount += 1;
      const key = (s.proofText || '').trim().toLowerCase();
      if (key.length >= 8 && (proofTextUsersMap.get(key)?.size || 0) >= 2) {
        duplicateProofCount += 1;
      }
    }
    const openFraudCount = fraudReports.filter(
      (fr) => fr.targetUserId === uid && (fr.status === 'open' || fr.status === 'reviewing'),
    ).length;
    const isRisky =
      sharedBankSet.size > 0 ||
      duplicateProofCount > 0 ||
      openFraudCount > 0 ||
      rejectedCount >= 2;
    return {
      sharedBanks: Array.from(sharedBankSet),
      duplicateProofCount,
      rejectedCount,
      openFraudCount,
      isRisky,
    };
  };

  const economyChartData = [
    { name: 'Đã phát hành', value: totalIssued, color: '#D4AF37' },
    { name: 'Khả dụng', value: totalAvailable, color: '#00D4FF' },
    { name: 'Đang khóa', value: totalLocked, color: '#F59E0B' },
    { name: 'Đã quy đổi', value: totalRedeemed, color: '#10B981' },
  ];

  const withdrawalChartData = [
    { name: 'Chờ duyệt', count: withdrawals.filter((w) => w.status === 'pending').length, color: '#F59E0B' },
    { name: 'Đã duyệt', count: withdrawals.filter((w) => w.status === 'approved' || w.status === 'processing').length, color: '#00D4FF' },
    { name: 'Đã trả', count: withdrawals.filter((w) => w.status === 'paid').length, color: '#10B981' },
    { name: 'Từ chối/Hủy', count: withdrawals.filter((w) => w.status === 'rejected' || w.status === 'cancelled').length, color: '#F43F5E' },
  ];

  const resetTaskForm = () => {
    setEditingTaskId(null);
    setTaskStatus('active');
    setTaskTitle('');
    setTaskDesc('');
    setTaskCategory('LINK');
    setTaskReward('1500');
    setTaskMinutes('3');
    setTaskQuota('500');
    setTaskPartner('LN AGENCY Direct');
    setTaskUrl('https://');
    setTaskInstructions('');
    setTaskConditions('Không gian lận, không dùng VPN.');
  };

  const handleEditTaskClick = (t: TaskDoc) => {
    setEditingTaskId(t.id);
    setTaskStatus(t.status);
    setTaskTitle(t.title);
    setTaskDesc(t.description);
    setTaskCategory(t.category);
    setTaskReward(String(t.rewardPoints));
    setTaskMinutes(String(t.estimatedMinutes));
    setTaskQuota(String(t.quotaTotal));
    setTaskPartner(t.partnerName);
    setTaskUrl(t.targetUrl);
    setTaskInstructions(t.instructions);
    setTaskConditions(t.conditions);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleTaskStatus = async (t: TaskDoc) => {
    const nextStatus: TaskDoc['status'] = t.status === 'active' ? 'paused' : 'active';
    setBusy(true);
    try {
      await adminSaveTask(actor, {
        id: t.id,
        title: t.title,
        description: t.description,
        category: t.category,
        rewardPoints: t.rewardPoints,
        estimatedMinutes: t.estimatedMinutes,
        quotaTotal: t.quotaTotal,
        partnerName: t.partnerName,
        verificationMode: 'MANUAL_REVIEW',
        targetUrl: t.targetUrl,
        instructions: t.instructions,
        conditions: t.conditions,
        featured: t.featured,
        status: nextStatus,
      });
      showToast(
        nextStatus === 'active' ? 'Đã kích hoạt lại nhiệm vụ.' : 'Đã tạm dừng nhiệm vụ.',
        'success',
      );
      await loadAll();
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Đã sao chép ${label}.`, 'success');
    } catch {
      showToast('Không thể sao chép tự động. Vui lòng chọn và sao chép thủ công.', 'error');
    }
  };

  const handleSeedStarters = async () => {
    setBusy(true);
    try {
      const count = await adminInitializeStarterTasks(actor);
      showToast(`Đã khởi tạo ${count} nhiệm vụ mẫu vào hệ thống.`, 'success');
      await loadAll();
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await adminSaveTask(actor, {
        ...(editingTaskId ? { id: editingTaskId } : {}),
        title: taskTitle,
        description: taskDesc,
        category: taskCategory,
        rewardPoints: Number(taskReward),
        estimatedMinutes: Number(taskMinutes),
        quotaTotal: Number(taskQuota),
        partnerName: taskPartner,
        verificationMode: 'MANUAL_REVIEW',
        targetUrl: taskUrl,
        instructions: taskInstructions,
        conditions: taskConditions,
        featured: false,
        status: editingTaskId ? taskStatus : 'active',
      });
      showToast(editingTaskId ? 'Đã cập nhật nhiệm vụ thành công.' : 'Đã tạo nhiệm vụ mới thành công.', 'success');
      resetTaskForm();
      await loadAll();
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReviewSession = async (sessionId: string, approved: boolean) => {
    setBusy(true);
    try {
      const note = (reviewNotes[sessionId] || '').trim();
      await reviewTaskSession(
        actor,
        sessionId,
        approved,
        note || (approved ? 'Đã kiểm duyệt thủ công hợp lệ.' : 'Bằng chứng chưa đạt yêu cầu.'),
      );
      setReviewNotes((p) => {
        const next = { ...p };
        delete next[sessionId];
        return next;
      });
      showToast(approved ? 'Đã duyệt & cộng LN POINT qua Ledger.' : 'Đã từ chối phiên nhiệm vụ.', 'success');
      await loadAll();
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleWithdrawal = async (
    wdId: string,
    action: 'processing' | 'approved' | 'rejected' | 'paid',
    extraMeta?: {
      accountVerificationStatus?: WithdrawalDoc['accountVerificationStatus'];
      receiptUrl?: string;
    },
  ) => {
    setBusy(true);
    try {
      await financeProcessWithdrawal(actor, wdId, action, {
        paymentReference: payRefs[wdId] || '',
        rejectionReason: payRefs[wdId] || 'Không đạt đối soát thanh toán.',
        payoutMode: 'manual',
        accountVerificationStatus: extraMeta?.accountVerificationStatus,
        receiptUrl: extraMeta?.receiptUrl,
      });
      showToast(`Đã cập nhật trạng thái lệnh rút: ${action}.`, 'success');
      await loadAll();
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBulkReviewSessions = async (approved: boolean) => {
    const targets = sessions.filter(
      (s) =>
        selectedSessionIds.includes(s.sessionId) &&
        (s.status === 'pending_verification' || s.status === 'in_progress'),
    );
    if (targets.length === 0) return;
    setBusy(true);
    let ok = 0;
    const sharedNote =
      bulkReviewNote.trim() ||
      (approved ? 'Đã kiểm duyệt hàng loạt hợp lệ.' : 'Bằng chứng chưa đạt yêu cầu.');
    try {
      for (const s of targets) {
        try {
          await reviewTaskSession(
            actor,
            s.sessionId,
            approved,
            (reviewNotes[s.sessionId] || '').trim() || sharedNote,
          );
          ok += 1;
        } catch {
          // continue processing remaining rows
        }
      }
      setSelectedSessionIds([]);
      setBulkReviewNote('');
      await loadAll();
      showToast(
        approved
          ? `Đã duyệt ${ok}/${targets.length} phiên nhiệm vụ.`
          : `Đã từ chối ${ok}/${targets.length} phiên nhiệm vụ.`,
        ok > 0 ? 'success' : 'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleBulkWithdrawals = async (action: 'approved' | 'rejected') => {
    const targets = withdrawals.filter((w) => {
      if (!selectedWdIds.includes(w.id)) return false;
      if (action === 'approved') return w.status === 'pending';
      return w.status === 'pending' || w.status === 'approved' || w.status === 'processing';
    });
    if (targets.length === 0) {
      showToast(
        action === 'approved'
          ? 'Không có lệnh Chờ duyệt nào trong danh sách đã chọn.'
          : 'Không có lệnh hợp lệ để từ chối.',
        'info',
      );
      return;
    }
    setBusy(true);
    let ok = 0;
    const sharedReason = bulkWdReason.trim() || 'Không đạt đối soát thanh toán.';
    try {
      for (const w of targets) {
        try {
          await financeProcessWithdrawal(actor, w.id, action, {
            rejectionReason: (payRefs[w.id] || '').trim() || sharedReason,
            payoutMode: 'manual',
          });
          ok += 1;
        } catch {
          // continue remaining rows
        }
      }
      setSelectedWdIds([]);
      setBulkWdReason('');
      await loadAll();
      showToast(
        action === 'approved'
          ? `Đã duyệt ${ok}/${targets.length} lệnh rút tiền.`
          : `Đã từ chối & hoàn điểm ${ok}/${targets.length} lệnh rút tiền.`,
        ok > 0 ? 'success' : 'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleBulkPayReferrals = async () => {
    const targets = referrals.filter(
      (r) => selectedRefIds.includes(r.id) && r.status !== 'rewarded',
    );
    if (targets.length === 0) return;
    setBusy(true);
    let ok = 0;
    try {
      for (const r of targets) {
        try {
          await rewardReferralRecord(actor, r.id, settings.referralFixedBonus);
          ok += 1;
        } catch {
          // continue remaining rows
        }
      }
      setSelectedRefIds([]);
      await loadAll();
      showToast(
        `Đã chi trả hoa hồng ${ok}/${targets.length} bản ghi giới thiệu (+${formatPoints(ok * settings.referralFixedBonus)} PT).`,
        ok > 0 ? 'success' : 'error',
      );
    } finally {
      setBusy(false);
    }
  };

  const handleReceiptFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !qrWithdrawal || !actor.uid) return;
    setUploadingReceipt(true);
    try {
      const url = await uploadWithdrawalReceiptImage(actor.uid, qrWithdrawal.id, file);
      setReceiptUrl(url);
      showToast('Đã tải ảnh biên lai chuyển khoản lên Storage.', 'success');
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setUploadingReceipt(false);
    }
  };

  const handleOpenQrModal = (wd: WithdrawalDoc) => {
    setShowFullAccount(false);
    setManualNameConfirmed(wd.accountVerificationStatus === 'manual' || wd.accountVerificationStatus === 'verified');
    setReceiptUrl(wd.receiptUrl || '');
    setUploadingReceipt(false);
    setQrWithdrawal(wd);
  };

  const handleConfirmManualVerification = async (wd: WithdrawalDoc) => {
    setBusy(true);
    try {
      await saveWithdrawalVerification(actor, wd.id, 'manual', wd.accountHolder);
      setQrWithdrawal((prev) =>
        prev && prev.id === wd.id
          ? { ...prev, accountVerificationStatus: 'manual', verifiedAccountName: wd.accountHolder }
          : prev,
      );
      setManualNameConfirmed(true);
      await loadAll();
      showToast('Đã ghi nhận đối chiếu thủ công tài khoản ngân hàng.', 'success');
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await superAdminSaveSettings(actor, cfgDraft);
      await refreshProfile();
      showToast('Đã lưu cấu hình hệ thống.', 'success');
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const resetAnnouncementForm = () => {
    setEditingAnnId(null);
    setAnnTitle('');
    setAnnBody('');
    setAnnCategory('news');
    setAnnPublished(true);
  };

  const handleCreateAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      if (editingAnnId) {
        await adminUpdateAnnouncement(actor, editingAnnId, {
          title: annTitle,
          body: annBody,
          category: annCategory,
          published: annPublished,
        });
        showToast('Đã cập nhật thông báo công khai.', 'success');
      } else {
        await adminCreateAnnouncement(actor, annTitle, annBody, annCategory);
        showToast('Đã đăng thông báo công khai.', 'success');
      }
      resetAnnouncementForm();
      await adminListAnnouncements().then(setAnnouncements).catch(() => {});
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleEditAnnouncementClick = (a: AnnouncementDoc) => {
    setEditingAnnId(a.id);
    setAnnTitle(a.title);
    setAnnBody(a.body);
    setAnnCategory(a.category);
    setAnnPublished(a.published);
  };

  const handleToggleAnnouncementPublished = async (a: AnnouncementDoc) => {
    setBusy(true);
    try {
      await adminUpdateAnnouncement(actor, a.id, {
        title: a.title,
        body: a.body,
        category: a.category,
        published: !a.published,
      });
      await adminListAnnouncements().then(setAnnouncements).catch(() => {});
      showToast(!a.published ? 'Đã hiển thị lại thông báo.' : 'Đã ẩn thông báo.', 'success');
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteAnnouncement = async (id: string) => {
    setBusy(true);
    try {
      await adminDeleteAnnouncement(actor, id);
      if (editingAnnId === id) resetAnnouncementForm();
      await adminListAnnouncements().then(setAnnouncements).catch(() => {});
      showToast('Đã xóa thông báo.', 'success');
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateTicketStatus = async (status: SupportTicketDoc['status']) => {
    if (!activeTicketId) return;
    setBusy(true);
    try {
      await adminUpdateTicketStatus(actor, activeTicketId, status);
      await loadAll();
      const labelMap: Record<SupportTicketDoc['status'], string> = {
        open: 'Mở lại',
        in_progress: 'Đang xử lý',
        resolved: 'Đã giải quyết',
        closed: 'Đã đóng',
      };
      showToast(`Đã cập nhật trạng thái ticket: ${labelMap[status]}.`, 'success');
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleStaffReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTicketId || !staffReply.trim()) return;
    setBusy(true);
    try {
      await replySupportTicket(
        activeTicketId,
        {
          uid: actor.uid,
          name: `Hỗ trợ (${role})`,
          role: role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'SUPPORT' ? role : 'SUPPORT',
        },
        staffReply,
        'in_progress',
      );
      setStaffReply('');
      const msgs = await getTicketMessages(activeTicketId);
      setTicketMsgs(msgs);
      await loadAll();
      showToast('Đã gửi phản hồi cho thành viên.', 'success');
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ id: AdminTab; label: string; show: boolean }> = [
    { id: 'overview', label: 'Tổng quan', show: true },
    { id: 'tasks', label: 'Nhiệm vụ', show: isAdmin || isModerator },
    { id: 'reviews', label: `Duyệt phiên (${sessions.filter((s) => s.status === 'pending_verification').length})`, show: isModerator || isAdmin },
    { id: 'withdrawals', label: `Rút tiền (${withdrawals.filter((w) => w.status === 'pending').length})`, show: isFinance || isAdmin },
    { id: 'users', label: 'Người dùng & RBAC', show: isAdmin || isFinance },
    { id: 'referrals', label: 'Giới thiệu', show: isAdmin || isModerator },
    { id: 'support', label: 'Ticket hỗ trợ', show: isSupport || isAdmin },
    { id: 'sheets', label: 'Google Sheets', show: isAdmin || isFinance },
    { id: 'settings', label: 'Cấu hình', show: isSuperAdmin },
    { id: 'logs', label: 'Audit & Gian lận', show: isAdmin || isModerator },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white mb-1">
          Admin Control Panel · {role}
        </h1>
        <p className="text-sm text-[#94A3B8]">
          Mọi thao tác tài chính, duyệt thưởng, rút tiền và phân quyền đều được ghi vào sổ cái Ledger và Audit Logs bất biến.
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-white/8 pb-3">
        {tabs
          .filter((t) => t.show)
          .map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                tab === t.id
                  ? 'bg-[#00D4FF]/15 text-[#00D4FF] border border-[#00D4FF]/40'
                  : 'text-[#94A3B8] hover:text-white hover:bg-white/[0.04]'
              }`}
            >
              {t.label}
            </button>
          ))}
      </div>

      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#111827] border border-white/8 rounded-xl p-5">
              <div className="text-xs text-[#94A3B8]">Tổng người dùng</div>
              <div className="font-mono text-2xl font-bold text-white tabular-nums mt-1">{users.length}</div>
            </div>
            <div className="bg-[#111827] border border-white/8 rounded-xl p-5">
              <div className="text-xs text-[#94A3B8]">LN POINT đã phát hành</div>
              <div className="font-mono text-2xl font-bold text-[#D4AF37] tabular-nums mt-1">
                {formatPoints(totalIssued)}
              </div>
            </div>
            <div className="bg-[#111827] border border-white/8 rounded-xl p-5">
              <div className="text-xs text-[#94A3B8]">Khả dụng / Đang khóa</div>
              <div className="font-mono text-lg font-semibold text-white tabular-nums mt-1.5">
                {formatPoints(totalAvailable)} / {formatPoints(totalLocked)}
              </div>
            </div>
            <div className="bg-[#111827] border border-white/8 rounded-xl p-5">
              <div className="text-xs text-[#94A3B8]">Tổng VNĐ đã thanh toán</div>
              <div className="font-mono text-2xl font-bold text-emerald-400 tabular-nums mt-1">
                {formatVnd(totalPaidVnd)}
              </div>
            </div>
          </div>

          {/* Actionable Manual Queue Summary */}
          {(() => {
            const rawQueueItems: Array<{
              id: string;
              label: string;
              count: number;
              tab: AdminTab;
              accent: string;
              show: boolean;
            }> = [
              {
                id: 'reviews',
                label: 'Phiên chờ duyệt',
                count: sessions.filter((s) => s.status === 'pending_verification').length,
                tab: 'reviews',
                accent: 'text-[#D4AF37]',
                show: isModerator || isAdmin,
              },
              {
                id: 'withdrawals',
                label: 'Lệnh rút chờ xử lý',
                count: withdrawals.filter(
                  (w) => w.status === 'pending' || w.status === 'approved' || w.status === 'processing',
                ).length,
                tab: 'withdrawals',
                accent: 'text-[#00D4FF]',
                show: isFinance || isAdmin,
              },
              {
                id: 'referrals',
                label: 'Giới thiệu đủ ĐK',
                count: referrals.filter((r) => r.status === 'qualified').length,
                tab: 'referrals',
                accent: 'text-emerald-400',
                show: isAdmin || isModerator,
              },
              {
                id: 'support',
                label: 'Ticket đang mở',
                count: tickets.filter((t) => t.status === 'open' || t.status === 'in_progress').length,
                tab: 'support',
                accent: 'text-amber-300',
                show: isSupport || isAdmin,
              },
              {
                id: 'fraud',
                label: 'Báo cáo gian lận mở',
                count: fraudReports.filter((f) => f.status === 'open' || f.status === 'reviewing').length,
                tab: 'logs',
                accent: 'text-rose-400',
                show: isAdmin || isModerator,
              },
            ];
            const queueItems = rawQueueItems.filter((item) => item.show);

            if (queueItems.length === 0) return null;

            return (
              <div className="space-y-2.5">
                <div className="text-xs font-semibold text-[#94A3B8]">Việc cần làm ngay</div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                  {queueItems.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.tab)}
                      className={`text-left p-4 rounded-xl border transition-colors cursor-pointer group ${
                        item.count > 0
                          ? 'bg-[#111827] border-[#D4AF37]/30 hover:border-[#D4AF37]/60'
                          : 'bg-[#111827]/70 border-white/8 hover:border-white/20'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className={`font-mono text-2xl font-bold tabular-nums ${item.count > 0 ? item.accent : 'text-[#94A3B8]'}`}>
                          {item.count}
                        </span>
                        <ArrowRight className="w-4 h-4 text-[#94A3B8] group-hover:text-white transition-colors" />
                      </div>
                      <div className="text-xs text-[#94A3B8] group-hover:text-white mt-1 truncate">
                        {item.label}
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}

          {(isFinance || isAdmin) && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <div className="bg-[#111827] border border-white/8 rounded-xl p-5">
                <div className="font-display text-sm font-semibold text-white mb-1">
                  Phân bổ dòng LN POINT hệ thống
                </div>
                <p className="text-xs text-[#94A3B8] mb-4">Tổng hợp trực tiếp từ ví thành viên</p>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={economyChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                      <XAxis dataKey="name" tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} width={54} tickFormatter={(v) => (v >= 1000 ? `${Math.round(v / 1000)}k` : String(v))} />
                      <Tooltip
                        cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                        contentStyle={{ backgroundColor: '#0B0F18', borderColor: 'rgba(255,255,255,0.12)', borderRadius: 8, fontSize: 12, color: '#fff' }}
                        formatter={(val) => [`${formatPoints(Number(val))} PT`, 'Số lượng']}
                      />
                      <Bar dataKey="value" radius={[6, 6, 0, 0]} maxBarSize={52}>
                        {economyChartData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-[#111827] border border-white/8 rounded-xl p-5">
                <div className="font-display text-sm font-semibold text-white mb-1">
                  Trạng thái lệnh rút tiền VNĐ
                </div>
                <p className="text-xs text-[#94A3B8] mb-4">Tổng số lệnh: {withdrawals.length}</p>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={withdrawalChartData} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" vertical={false} />
                      <XAxis dataKey="name" tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis allowDecimals={false} tick={{ fill: '#94A3B8', fontSize: 11 }} axisLine={false} tickLine={false} width={32} />
                      <Tooltip
                        cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                        contentStyle={{ backgroundColor: '#0B0F18', borderColor: 'rgba(255,255,255,0.12)', borderRadius: 8, fontSize: 12, color: '#fff' }}
                        formatter={(val) => [`${Number(val)} lệnh`, 'Số lượng']}
                      />
                      <Bar dataKey="count" radius={[6, 6, 0, 0]} maxBarSize={52}>
                        {withdrawalChartData.map((entry, idx) => (
                          <Cell key={idx} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          )}

          {isFinance && (() => {
            const lq = ledgerSearch.trim().toLowerCase();
            const filteredLedger = ledger.filter((tx) => {
              if (ledgerTypeFilter !== 'ALL' && tx.type !== ledgerTypeFilter) return false;
              if (ledgerFromDate || ledgerToDate) {
                const dk = getVietnamDateOnlyFromValue(tx.createdAt);
                if (!dk) return false;
                if (ledgerFromDate && dk < ledgerFromDate) return false;
                if (ledgerToDate && dk > ledgerToDate) return false;
              }
              if (
                lq &&
                !tx.txId.toLowerCase().includes(lq) &&
                !tx.userId.toLowerCase().includes(lq) &&
                !tx.description.toLowerCase().includes(lq)
              ) {
                return false;
              }
              return true;
            });

            return (
              <div className="bg-[#111827] border border-white/8 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-white/8 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="font-display text-sm font-semibold text-white">
                    Sổ cái toàn hệ thống ({filteredLedger.length})
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={ledgerTypeFilter}
                      onChange={(e) => setLedgerTypeFilter(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white"
                    >
                      <option value="ALL">Mọi loại GD</option>
                      {Object.entries(LEDGER_TYPE_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                    <input type="date" value={ledgerFromDate} onChange={(e) => setLedgerFromDate(e.target.value)} className="px-2 py-1.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white font-mono" aria-label="Từ ngày" />
                    <input type="date" value={ledgerToDate} onChange={(e) => setLedgerToDate(e.target.value)} className="px-2 py-1.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white font-mono" aria-label="Đến ngày" />
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={ledgerSearch}
                        onChange={(e) => setLedgerSearch(e.target.value)}
                        placeholder="Mã GD / User ID..."
                        className="pl-8 pr-2.5 py-1.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white w-36"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={filteredLedger.length === 0}
                      onClick={() =>
                        exportToCsv(
                          `ln-mmo-admin-ledger-${getVietnamDateKey()}.csv`,
                          ['Mã GD', 'User ID', 'Loại', 'Diễn giải', 'Số điểm (PT)', 'Trước', 'Sau', 'Thời gian'],
                          filteredLedger.map((tx) => [
                            tx.txId,
                            tx.userId,
                            LEDGER_TYPE_LABELS[tx.type] || tx.type,
                            tx.description,
                            tx.amount,
                            tx.balanceBefore,
                            tx.balanceAfter,
                            formatTimestamp(tx.createdAt),
                          ]),
                        )
                      }
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4AF37]/40 text-[#D4AF37] hover:bg-[#D4AF37]/10 text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-40"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Xuất CSV
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-white/8 text-[#94A3B8]">
                        <th className="py-3 px-5">Mã GD</th>
                        <th className="py-3 px-5">User ID</th>
                        <th className="py-3 px-5">Loại</th>
                        <th className="py-3 px-5 text-right">Số điểm</th>
                        <th className="py-3 px-5 text-right">Thời gian</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/6">
                      {filteredLedger.length === 0 ? (
                        <tr><td colSpan={5} className="py-8 text-center text-[#94A3B8]">Không có bút toán khớp bộ lọc.</td></tr>
                      ) : (
                        filteredLedger.slice(0, 30).map((tx) => (
                          <tr key={tx.txId}>
                            <td className="py-2.5 px-5 font-mono text-[#94A3B8]">{tx.txId}</td>
                            <td className="py-2.5 px-5 font-mono text-white">{tx.userId.slice(0, 10)}…</td>
                            <td className="py-2.5 px-5 text-white">{LEDGER_TYPE_LABELS[tx.type] || tx.type}</td>
                            <td className={`py-2.5 px-5 text-right font-mono tabular-nums ${tx.amount >= 0 ? 'text-emerald-400' : 'text-rose-400'}`}>
                              {tx.amount >= 0 ? '+' : ''}
                              {formatPoints(tx.amount)}
                            </td>
                            <td className="py-2.5 px-5 text-right font-mono text-[#94A3B8] tabular-nums">
                              {formatTimestamp(tx.createdAt)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            );
          })()}
        </div>
      )}

      {tab === 'tasks' && (
        <div className="space-y-6">
          {isAdmin && (
            <div className="flex flex-wrap justify-between items-center gap-3">
              <div className="text-sm text-[#94A3B8]">Quản lý danh mục 5 nhóm nhiệm vụ Hybrid MMO</div>
              <button
                onClick={handleSeedStarters}
                disabled={busy}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#D4AF37]/50 text-[#D4AF37] text-xs font-semibold hover:bg-[#D4AF37]/10 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Khởi tạo 5 nhiệm vụ mẫu
              </button>
            </div>
          )}

          {isAdmin && (
            <form onSubmit={handleCreateTask} className="bg-[#111827] border border-white/8 rounded-xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-sm font-semibold text-white">
                  {editingTaskId ? `Chỉnh sửa nhiệm vụ (${editingTaskId})` : 'Tạo nhiệm vụ mới'}
                </h2>
                {editingTaskId && (
                  <button
                    type="button"
                    onClick={resetTaskForm}
                    className="text-xs text-[#94A3B8] hover:text-white underline cursor-pointer"
                  >
                    Hủy chỉnh sửa
                  </button>
                )}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input required value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Tiêu đề nhiệm vụ" className="px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white" />
                <input required value={taskPartner} onChange={(e) => setTaskPartner(e.target.value)} placeholder="Tên đối tác" className="px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white" />
                <select value={taskCategory} onChange={(e) => setTaskCategory(e.target.value as TaskCategory)} className="px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white">
                  {(Object.keys(TASK_CATEGORY_LABELS) as TaskCategory[]).map((k) => (
                    <option key={k} value={k}>{TASK_CATEGORY_LABELS[k]}</option>
                  ))}
                </select>
                <div className="px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-emerald-300 flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Duyệt thủ công 100% (Admin kiểm tra bằng chứng)</span>
                </div>
                <input required type="number" min={1} value={taskReward} onChange={(e) => setTaskReward(e.target.value)} placeholder="Điểm thưởng" className="px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white font-mono" />
                <div className="grid grid-cols-2 gap-2">
                  <input required type="number" min={1} value={taskMinutes} onChange={(e) => setTaskMinutes(e.target.value)} placeholder="Phút" className="px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white font-mono" />
                  <input required type="number" min={1} value={taskQuota} onChange={(e) => setTaskQuota(e.target.value)} placeholder="Giới hạn lượt" className="px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white font-mono" />
                </div>
              </div>
              {editingTaskId && (
                <div className="flex items-center gap-3 text-xs">
                  <span className="text-[#94A3B8]">Trạng thái:</span>
                  <select
                    value={taskStatus}
                    onChange={(e) => setTaskStatus(e.target.value as TaskDoc['status'])}
                    className="px-3 py-1.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white"
                  >
                    <option value="active">Đang hoạt động</option>
                    <option value="paused">Tạm dừng</option>
                    <option value="expired">Hết hạn</option>
                  </select>
                </div>
              )}
              <input required type="url" value={taskUrl} onChange={(e) => setTaskUrl(e.target.value)} placeholder="https://url-doi-tac..." className="w-full px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white font-mono" />
              <textarea required value={taskDesc} onChange={(e) => setTaskDesc(e.target.value)} placeholder="Mô tả ngắn..." rows={2} className="w-full px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white" />
              <textarea required value={taskInstructions} onChange={(e) => setTaskInstructions(e.target.value)} placeholder="Hướng dẫn từng bước..." rows={2} className="w-full px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white" />
              <input required value={taskConditions} onChange={(e) => setTaskConditions(e.target.value)} placeholder="Điều kiện hợp lệ..." className="w-full px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white" />
              <div className="flex flex-wrap gap-2">
                <button type="submit" disabled={busy} className="px-5 py-2 rounded-lg bg-[#D4AF37] text-[#080B12] text-xs font-semibold cursor-pointer disabled:opacity-50">
                  {editingTaskId ? 'Cập nhật nhiệm vụ' : 'Lưu nhiệm vụ'}
                </button>
                {editingTaskId && (
                  <button
                    type="button"
                    onClick={resetTaskForm}
                    className="px-4 py-2 rounded-lg border border-white/12 text-xs text-[#94A3B8] hover:text-white cursor-pointer"
                  >
                    Hủy
                  </button>
                )}
              </div>
            </form>
          )}

          <div className="bg-[#111827] border border-white/8 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/8 text-[#94A3B8]">
                  <th className="py-3 px-5">Nhiệm vụ</th>
                  <th className="py-3 px-5">Nhóm</th>
                  <th className="py-3 px-5">Trạng thái</th>
                  <th className="py-3 px-5 text-right">Thưởng</th>
                  <th className="py-3 px-5 text-right">Lượt dùng</th>
                  <th className="py-3 px-5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {tasks.map((t) => (
                  <tr key={t.id} className={editingTaskId === t.id ? 'bg-[#D4AF37]/8' : ''}>
                    <td className="py-3 px-5 text-white font-medium">{t.title}</td>
                    <td className="py-3 px-5 text-[#94A3B8]">{TASK_CATEGORY_LABELS[t.category]}</td>
                    <td className={`py-3 px-5 font-medium ${t.status === 'active' ? 'text-emerald-400' : t.status === 'paused' ? 'text-[#D4AF37]' : 'text-rose-400'}`}>
                      {t.status === 'active' ? 'Hoạt động' : t.status === 'paused' ? 'Tạm dừng' : 'Hết hạn'}
                    </td>
                    <td className="py-3 px-5 text-right font-mono text-[#D4AF37] tabular-nums">{formatPoints(t.rewardPoints)} PT</td>
                    <td className="py-3 px-5 text-right font-mono text-[#94A3B8] tabular-nums">{t.quotaUsed}/{t.quotaTotal}</td>
                    <td className="py-3 px-5 text-right whitespace-nowrap">
                      {isAdmin && (
                        <div className="inline-flex items-center gap-2">
                          <button
                            onClick={() => handleEditTaskClick(t)}
                            className="p-1 text-[#00D4FF] hover:text-white cursor-pointer"
                            title="Chỉnh sửa nhiệm vụ"
                            aria-label="Chỉnh sửa nhiệm vụ"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => void handleToggleTaskStatus(t)}
                            disabled={busy}
                            className={`p-1 cursor-pointer ${t.status === 'active' ? 'text-[#D4AF37] hover:text-white' : 'text-emerald-400 hover:text-white'}`}
                            title={t.status === 'active' ? 'Tạm dừng nhiệm vụ' : 'Kích hoạt nhiệm vụ'}
                            aria-label={t.status === 'active' ? 'Tạm dừng nhiệm vụ' : 'Kích hoạt nhiệm vụ'}
                          >
                            {t.status === 'active' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            onClick={() => void adminDeleteTask(actor, t.id).then(loadAll)}
                            className="p-1 text-rose-400 hover:text-rose-300 cursor-pointer"
                            title="Xóa nhiệm vụ"
                            aria-label="Xóa nhiệm vụ"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'reviews' && (() => {
        const rq = reviewSearch.trim().toLowerCase();
        const filteredSessions = sessions.filter((s) => {
          if (reviewStatusFilter !== 'ALL' && s.status !== reviewStatusFilter) return false;
          if (
            rq &&
            !s.taskTitle.toLowerCase().includes(rq) &&
            !s.trackingCode.toLowerCase().includes(rq) &&
            !(s.proofText || '').toLowerCase().includes(rq)
          ) {
            return false;
          }
          return true;
        });
        const selectableSessions = filteredSessions.filter(
          (s) => s.status === 'pending_verification' || s.status === 'in_progress',
        );
        const allSessionsSelected =
          selectableSessions.length > 0 &&
          selectableSessions.every((s) => selectedSessionIds.includes(s.sessionId));
        return (
          <div className="bg-[#111827] border border-white/8 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/8 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-white">Phiên nhiệm vụ ({filteredSessions.length})</div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={reviewStatusFilter}
                  onChange={(e) => setReviewStatusFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white"
                >
                  <option value="ALL">Mọi trạng thái</option>
                  {Object.entries(TASK_SESSION_STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={reviewSearch}
                    onChange={(e) => setReviewSearch(e.target.value)}
                    placeholder="Tracking / nhiệm vụ..."
                    className="pl-8 pr-2.5 py-1.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white w-40"
                  />
                </div>
              </div>
            </div>
            {selectedSessionIds.length > 0 && (
              <div className="px-5 py-3 bg-[#080B12] border-b border-[#D4AF37]/30 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-white font-medium">
                  Đã chọn <span className="font-mono text-[#D4AF37]">{selectedSessionIds.length}</span> phiên
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={bulkReviewNote}
                    onChange={(e) => setBulkReviewNote(e.target.value)}
                    placeholder="Ghi chú chung (tùy chọn)..."
                    className="px-2.5 py-1.5 rounded-lg bg-[#111827] border border-white/12 text-xs text-white w-48"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleBulkReviewSessions(true)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 text-xs font-semibold hover:bg-emerald-500/30 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    Duyệt hàng loạt ({selectedSessionIds.length})
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleBulkReviewSessions(false)}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/20 text-rose-300 text-xs font-semibold hover:bg-rose-500/30 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    Từ chối hàng loạt ({selectedSessionIds.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedSessionIds([])}
                    className="px-2.5 py-1.5 text-xs text-[#94A3B8] hover:text-white cursor-pointer"
                  >
                    Bỏ chọn
                  </button>
                </div>
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/8 text-[#94A3B8]">
                    <th className="py-3 pl-5 pr-2 w-8">
                      <input
                        type="checkbox"
                        checked={allSessionsSelected}
                        disabled={selectableSessions.length === 0}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedSessionIds(selectableSessions.map((s) => s.sessionId));
                          } else {
                            setSelectedSessionIds([]);
                          }
                        }}
                        className="accent-[#D4AF37] cursor-pointer"
                        aria-label="Chọn tất cả phiên chờ duyệt"
                      />
                    </th>
                    <th className="py-3 px-4">Nhiệm vụ / Tracking</th>
                    <th className="py-3 px-4">Bằng chứng</th>
                    <th className="py-3 px-4">Trạng thái</th>
                    <th className="py-3 px-4 text-right">Điểm</th>
                    <th className="py-3 px-5 text-right">Kiểm duyệt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {filteredSessions.length === 0 ? (
                    <tr><td colSpan={6} className="py-10 text-center text-[#94A3B8]">Không có phiên nhiệm vụ nào phù hợp.</td></tr>
                  ) : (
                    filteredSessions.map((s) => {
                      const canSelect = s.status === 'pending_verification' || s.status === 'in_progress';
                      const isChecked = selectedSessionIds.includes(s.sessionId);
                      const proofKey = (s.proofText || '').trim().toLowerCase();
                      const dupProofUsersCount = proofKey.length >= 8 ? (proofTextUsersMap.get(proofKey)?.size || 0) : 0;
                      return (
                      <tr key={s.sessionId} className={isChecked ? 'bg-[#D4AF37]/5' : ''}>
                        <td className="py-3 pl-5 pr-2">
                          {canSelect && (
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                setSelectedSessionIds((prev) =>
                                  e.target.checked
                                    ? [...prev, s.sessionId]
                                    : prev.filter((id) => id !== s.sessionId),
                                );
                              }}
                              className="accent-[#D4AF37] cursor-pointer"
                              aria-label={`Chọn phiên ${s.trackingCode}`}
                            />
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-white font-medium">{s.taskTitle}</div>
                          <div className="font-mono text-[#00D4FF] mt-0.5">{s.trackingCode}</div>
                        </td>
                        <td className="py-3 px-4 text-[#94A3B8] max-w-xs space-y-2">
                          <div>{s.proofText || '—'}</div>
                          {dupProofUsersCount >= 2 && (
                            <div className="inline-flex items-center gap-1 text-[11px] text-amber-400">
                              <ShieldAlert className="w-3 h-3 shrink-0" />
                              <span>Trùng bằng chứng với {dupProofUsersCount} tài khoản</span>
                            </div>
                          )}
                          {s.proofUrl && sanitizeExternalUrl(s.proofUrl) && (
                            <a
                              href={sanitizeExternalUrl(s.proofUrl) || '#'}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-2 text-[11px] text-[#00D4FF] hover:underline"
                            >
                              <img
                                src={sanitizeExternalUrl(s.proofUrl) || undefined}
                                alt="Ảnh bằng chứng"
                                referrerPolicy="no-referrer"
                                onError={(e) => {
                                  (e.currentTarget as HTMLImageElement).style.display = 'none';
                                }}
                                className="w-12 h-12 rounded object-cover border border-white/15 bg-[#080B12] shrink-0"
                              />
                              <span className="inline-flex items-center gap-1">
                                Mở ảnh
                                <ExternalLink className="w-3 h-3" />
                              </span>
                            </a>
                          )}
                        </td>
                        <td className={`py-3 px-4 font-medium ${TASK_SESSION_STATUS_META[s.status].colorClass}`}>
                          {TASK_SESSION_STATUS_META[s.status].label}
                        </td>
                        <td className="py-3 px-4 text-right font-mono text-[#D4AF37] tabular-nums">{formatPoints(s.rewardPoints)} PT</td>
                        <td className="py-3 px-5 text-right whitespace-nowrap">
                          {canSelect && (
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              <input
                                type="text"
                                placeholder="Ghi chú duyệt..."
                                value={reviewNotes[s.sessionId] || ''}
                                onChange={(e) => setReviewNotes((p) => ({ ...p, [s.sessionId]: e.target.value }))}
                                className="px-2 py-1 rounded bg-[#080B12] border border-white/12 text-xs text-white w-32"
                              />
                              <button
                                onClick={() => handleReviewSession(s.sessionId, true)}
                                disabled={busy}
                                className="px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 font-medium cursor-pointer"
                              >
                                Duyệt & cộng điểm
                              </button>
                              <button
                                onClick={() => handleReviewSession(s.sessionId, false)}
                                disabled={busy}
                                className="px-2.5 py-1 rounded bg-rose-500/20 text-rose-300 font-medium cursor-pointer"
                              >
                                Từ chối
                              </button>
                            </div>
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
        );
      })()}

      {tab === 'withdrawals' && (() => {
        const walletByUid = new Map<string, WalletDoc>();
        for (const wl of wallets) walletByUid.set(wl.uid, wl);

        const userPaidWdVndMap = new Map<string, number>();
        for (const w of withdrawals) {
          if (w.status === 'paid') {
            userPaidWdVndMap.set(w.userId, (userPaidWdVndMap.get(w.userId) || 0) + (w.netVnd || 0));
          }
        }

        const wq = wdSearch.trim().toLowerCase();
        const filteredWithdrawals = withdrawals
          .filter((wd) => {
            if (wdStatusFilter !== 'ALL' && wd.status !== wdStatusFilter) return false;
            if (wdFromDate || wdToDate) {
              const dk = getVietnamDateOnlyFromValue(wd.createdAt);
              if (!dk) return false;
              if (wdFromDate && dk < wdFromDate) return false;
              if (wdToDate && dk > wdToDate) return false;
            }
            if (
              wq &&
              !wd.id.toLowerCase().includes(wq) &&
              !wd.userEmail.toLowerCase().includes(wq) &&
              !wd.bankName.toLowerCase().includes(wq) &&
              !wd.accountHolder.toLowerCase().includes(wq)
            ) {
              return false;
            }
            return true;
          })
          .sort((a, b) => {
            switch (wdSortBy) {
              case 'oldest':
                return toMillisSafe(a.createdAt) - toMillisSafe(b.createdAt);
              case 'amount_desc':
                return (b.netVnd || 0) - (a.netVnd || 0);
              case 'amount_asc':
                return (a.netVnd || 0) - (b.netVnd || 0);
              case 'balance_desc':
                return (walletByUid.get(b.userId)?.availablePoints || 0) - (walletByUid.get(a.userId)?.availablePoints || 0);
              case 'balance_asc':
                return (walletByUid.get(a.userId)?.availablePoints || 0) - (walletByUid.get(b.userId)?.availablePoints || 0);
              case 'user_wd_desc':
                return (userPaidWdVndMap.get(b.userId) || 0) - (userPaidWdVndMap.get(a.userId) || 0);
              case 'newest':
              default:
                return toMillisSafe(b.createdAt) - toMillisSafe(a.createdAt);
            }
          });

        const filteredWdTotalVnd = filteredWithdrawals.reduce((s, w) => s + (w.netVnd || 0), 0);
        const filteredWdTotalPt = filteredWithdrawals.reduce((s, w) => s + (w.pointsRequested || 0), 0);

        const selectableWds = filteredWithdrawals.filter(
          (wd) => wd.status === 'pending' || wd.status === 'approved' || wd.status === 'processing',
        );
        const allWdsSelected =
          selectableWds.length > 0 && selectableWds.every((wd) => selectedWdIds.includes(wd.id));

        const handleWdPresetChange = (preset: 'ALL' | 'TODAY' | 'WEEK' | 'MONTH') => {
          setWdDatePreset(preset);
          const { from, to } = getDateRangeForPreset(preset);
          setWdFromDate(from);
          setWdToDate(to);
        };

        return (
          <div className="bg-[#111827] border border-white/8 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/8 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="text-xs font-semibold text-white">
                    Yêu cầu rút tiền VNĐ ({filteredWithdrawals.length})
                  </div>
                  <div className="text-[11px] text-[#94A3B8] tabular-nums">
                    Tổng lọc: <span className="font-mono font-semibold text-[#D4AF37]">{formatVnd(filteredWdTotalVnd)}</span>
                    <span className="mx-1.5 text-white/20">·</span>
                    <span className="font-mono text-[#00D4FF]">{formatPoints(filteredWdTotalPt)} PT</span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={filteredWithdrawals.length === 0}
                  onClick={() =>
                    exportToCsv(
                      `ln-mmo-withdrawals-${getVietnamDateKey()}.csv`,
                      ['Mã lệnh', 'Email', 'Ngân hàng', 'STK (đã ẩn)', 'Chủ TK', 'Điểm rút (PT)', 'Thực nhận (VNĐ)', 'Phí (VNĐ)', 'Trạng thái', 'Mã GD / Lý do', 'Thời gian'],
                      filteredWithdrawals.map((wd) => [
                        wd.id,
                        wd.userEmail,
                        wd.bankName,
                        maskAccountNumber(wd.accountNumber),
                        wd.accountHolder,
                        wd.pointsRequested,
                        wd.netVnd,
                        wd.feeVnd,
                        WITHDRAWAL_STATUS_META[wd.status]?.label || wd.status,
                        wd.paymentReference || wd.rejectionReason || '',
                        formatTimestamp(wd.createdAt),
                      ]),
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#D4AF37]/40 text-[#D4AF37] hover:bg-[#D4AF37]/10 text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" />
                  Xuất CSV
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center rounded-lg border border-white/12 bg-[#080B12] p-0.5 text-[11px]">
                  {([
                    { id: 'ALL', label: 'Tất cả' },
                    { id: 'TODAY', label: 'Hôm nay' },
                    { id: 'WEEK', label: '7 ngày' },
                    { id: 'MONTH', label: '30 ngày' },
                  ] as const).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleWdPresetChange(p.id)}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        wdDatePreset === p.id
                          ? 'bg-[#D4AF37] text-[#080B12]'
                          : 'text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <select
                  value={wdStatusFilter}
                  onChange={(e) => setWdStatusFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white"
                >
                  <option value="ALL">Mọi trạng thái</option>
                  {Object.entries(WITHDRAWAL_STATUS_META).map(([k, v]) => (
                    <option key={k} value={k}>{v.label}</option>
                  ))}
                </select>
                <div className="relative flex items-center">
                  <ArrowUpDown className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 pointer-events-none" />
                  <select
                    value={wdSortBy}
                    onChange={(e) =>
                      setWdSortBy(
                        e.target.value as
                          | 'newest'
                          | 'oldest'
                          | 'amount_desc'
                          | 'amount_asc'
                          | 'balance_desc'
                          | 'balance_asc'
                          | 'user_wd_desc',
                      )
                    }
                    className="pl-8 pr-2.5 py-1.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white"
                    aria-label="Sắp xếp lệnh rút"
                  >
                    <option value="newest">Mới nhất</option>
                    <option value="oldest">Cũ nhất</option>
                    <option value="amount_desc">Tiền rút: Cao → Thấp</option>
                    <option value="amount_asc">Tiền rút: Thấp → Cao</option>
                    <option value="balance_desc">Số dư ví TV: Cao → Thấp</option>
                    <option value="balance_asc">Số dư ví TV: Thấp → Cao</option>
                    <option value="user_wd_desc">Tổng đã rút TV: Cao → Thấp</option>
                  </select>
                </div>
                <input
                  type="date"
                  value={wdFromDate}
                  onChange={(e) => {
                    setWdFromDate(e.target.value);
                    setWdDatePreset(e.target.value || wdToDate ? 'CUSTOM' : 'ALL');
                  }}
                  className="px-2 py-1.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white font-mono"
                  aria-label="Từ ngày"
                />
                <input
                  type="date"
                  value={wdToDate}
                  onChange={(e) => {
                    setWdToDate(e.target.value);
                    setWdDatePreset(wdFromDate || e.target.value ? 'CUSTOM' : 'ALL');
                  }}
                  className="px-2 py-1.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white font-mono"
                  aria-label="Đến ngày"
                />
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={wdSearch}
                    onChange={(e) => setWdSearch(e.target.value)}
                    placeholder="Mã lệnh / email..."
                    className="pl-8 pr-2.5 py-1.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white w-36"
                  />
                </div>
              </div>
            </div>
            {selectedWdIds.length > 0 && (
              <div className="px-5 py-3 bg-[#080B12] border-b border-[#00D4FF]/30 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-white font-medium">
                  Đã chọn <span className="font-mono text-[#00D4FF]">{selectedWdIds.length}</span> lệnh rút
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={bulkWdReason}
                    onChange={(e) => setBulkWdReason(e.target.value)}
                    placeholder="Lý do chung nếu từ chối..."
                    className="px-2.5 py-1.5 rounded-lg bg-[#111827] border border-white/12 text-xs text-white w-48"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleBulkWithdrawals('approved')}
                    className="px-3 py-1.5 rounded-lg bg-[#00D4FF]/20 text-[#00D4FF] text-xs font-semibold hover:bg-[#00D4FF]/30 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    Duyệt hàng loạt ({selectedWdIds.length})
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleBulkWithdrawals('rejected')}
                    className="px-3 py-1.5 rounded-lg bg-rose-500/20 text-rose-300 text-xs font-semibold hover:bg-rose-500/30 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    Từ chối & Hoàn ({selectedWdIds.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedWdIds([])}
                    className="px-2.5 py-1.5 text-xs text-[#94A3B8] hover:text-white cursor-pointer"
                  >
                    Bỏ chọn
                  </button>
                </div>
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/8 text-[#94A3B8]">
                    <th className="py-3 pl-5 pr-2 w-8">
                      <input
                        type="checkbox"
                        checked={allWdsSelected}
                        disabled={selectableWds.length === 0}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedWdIds(selectableWds.map((wd) => wd.id));
                          } else {
                            setSelectedWdIds([]);
                          }
                        }}
                        className="accent-[#00D4FF] cursor-pointer"
                        aria-label="Chọn tất cả lệnh rút chờ xử lý"
                      />
                    </th>
                    <th className="py-3 px-4">Mã lệnh / Thành viên</th>
                    <th className="py-3 px-4">Ngân hàng</th>
                    <th className="py-3 px-4 text-right">Thực nhận</th>
                    <th className="py-3 px-4">Trạng thái</th>
                    <th className="py-3 px-5">Mã GD / Lý do & Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {filteredWithdrawals.length === 0 ? (
                    <tr><td colSpan={6} className="py-10 text-center text-[#94A3B8]">Không có yêu cầu rút tiền khớp bộ lọc.</td></tr>
                  ) : (
                    filteredWithdrawals.map((wd) => {
                      const canSelect = wd.status === 'pending' || wd.status === 'approved' || wd.status === 'processing';
                      const isChecked = selectedWdIds.includes(wd.id);
                      const memberBal = walletByUid.get(wd.userId)?.availablePoints;
                      const memberPaidVnd = userPaidWdVndMap.get(wd.userId) || 0;
                      return (
                      <tr key={wd.id} className={isChecked ? 'bg-[#00D4FF]/5' : ''}>
                        <td className="py-3 pl-5 pr-2">
                          {canSelect && (
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={(e) => {
                                setSelectedWdIds((prev) =>
                                  e.target.checked
                                    ? [...prev, wd.id]
                                    : prev.filter((id) => id !== wd.id),
                                );
                              }}
                              className="accent-[#00D4FF] cursor-pointer"
                              aria-label={`Chọn lệnh rút ${wd.id}`}
                            />
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-mono text-white">{wd.id}</div>
                          <div className="text-[#94A3B8]">{wd.userEmail}</div>
                          <div className="text-[11px] text-[#94A3B8] mt-0.5 tabular-nums">
                            Ví: <span className="font-mono text-[#00D4FF]">{formatPoints(memberBal || 0)} PT</span>
                            {memberPaidVnd > 0 && (
                              <>
                                <span className="mx-1 text-white/20">·</span>
                                Đã rút: <span className="font-mono text-emerald-400">{formatVnd(memberPaidVnd)}</span>
                              </>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-[#94A3B8]">
                          <div>{wd.bankName} · {maskAccountNumber(wd.accountNumber)} · {wd.accountHolder}</div>
                          {(() => {
                            const bankKey = (wd.accountNumber || '').replace(/\s+/g, '');
                            const sharedCount = bankKey ? (bankAccountUsersMap.get(bankKey)?.size || 0) : 0;
                            if (sharedCount < 2) return null;
                            return (
                              <div className="inline-flex items-center gap-1 text-[11px] text-amber-400 mt-0.5 mr-2">
                                <ShieldAlert className="w-3 h-3 shrink-0" />
                                <span>STK dùng chung bởi {sharedCount} tài khoản</span>
                              </div>
                            );
                          })()}
                          {wd.accountVerificationStatus === 'manual' && (
                            <div className="inline-flex items-center gap-1 text-[11px] text-emerald-400 mt-0.5">
                              <CheckCircle2 className="w-3 h-3" />
                              Đã đối chiếu thủ công
                            </div>
                          )}
                          {wd.accountVerificationStatus === 'verified' && (
                            <div className="inline-flex items-center gap-1 text-[11px] text-emerald-400 mt-0.5">
                              <CheckCircle2 className="w-3 h-3" />
                              Đã khớp tên{wd.verifiedAccountName ? `: ${wd.verifiedAccountName}` : ''}
                            </div>
                          )}
                          {wd.accountVerificationStatus === 'mismatch' && (
                            <div className="inline-flex items-center gap-1 text-[11px] text-rose-400 mt-0.5">
                              <AlertTriangle className="w-3 h-3" />
                              Lệch tên{wd.verifiedAccountName ? `: ${wd.verifiedAccountName}` : ''}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-[#D4AF37] tabular-nums">
                          {formatVnd(wd.netVnd)}
                          <div className="text-[10px] text-[#94A3B8] font-normal">({formatPoints(wd.pointsRequested)} PT)</div>
                        </td>
                        <td className="py-3 px-4">
                          <div className={`font-medium ${WITHDRAWAL_STATUS_META[wd.status].colorClass}`}>
                            {WITHDRAWAL_STATUS_META[wd.status].label}
                          </div>
                          {wd.status === 'paid' && (
                            <div className="text-[10px] text-[#94A3B8] mt-0.5">
                              VietQR thủ công
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-5">
                          {wd.status === 'paid' || wd.status === 'rejected' || wd.status === 'cancelled' ? (
                            <div className="space-y-1">
                              <span className="text-[#94A3B8] font-mono block">
                                {wd.paymentReference || wd.rejectionReason || '—'}
                              </span>
                              {wd.receiptUrl && sanitizeExternalUrl(wd.receiptUrl) && (
                                <a
                                  href={sanitizeExternalUrl(wd.receiptUrl) || '#'}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 text-[11px] text-[#00D4FF] hover:underline"
                                >
                                  <span>Xem ảnh bill</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              )}
                            </div>
                          ) : (
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleOpenQrModal(wd)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#D4AF37]/20 text-[#D4AF37] hover:bg-[#D4AF37]/30 font-medium cursor-pointer whitespace-nowrap"
                              >
                                <QrCode className="w-3 h-3" />
                                VietQR
                              </button>
                              <input
                                type="text"
                                placeholder="Mã GD / Lý do..."
                                value={payRefs[wd.id] || ''}
                                onChange={(e) => setPayRefs((p) => ({ ...p, [wd.id]: e.target.value }))}
                                className="px-2 py-1 rounded bg-[#080B12] border border-white/12 text-xs text-white w-36"
                              />
                              {wd.status === 'pending' && (
                                <button onClick={() => handleWithdrawal(wd.id, 'approved')} className="px-2 py-1 rounded bg-[#00D4FF]/20 text-[#00D4FF] cursor-pointer whitespace-nowrap">
                                  Duyệt
                                </button>
                              )}
                              {(wd.status === 'approved' || wd.status === 'processing') && (
                                <button onClick={() => handleWithdrawal(wd.id, 'paid')} className="px-2 py-1 rounded bg-emerald-500/20 text-emerald-300 cursor-pointer whitespace-nowrap">
                                  Xác nhận Paid
                                </button>
                              )}
                              <button onClick={() => handleWithdrawal(wd.id, 'rejected')} className="px-2 py-1 rounded bg-rose-500/20 text-rose-300 cursor-pointer whitespace-nowrap">
                                Từ chối & Hoàn
                              </button>
                            </div>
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
        );
      })()}

      {tab === 'users' && (() => {
        const walletByUid = new Map<string, WalletDoc>();
        for (const wl of wallets) walletByUid.set(wl.uid, wl);

        const userPaidWdVndMap = new Map<string, number>();
        for (const w of withdrawals) {
          if (w.status === 'paid') {
            userPaidWdVndMap.set(w.userId, (userPaidWdVndMap.get(w.userId) || 0) + (w.netVnd || 0));
          }
        }

        const uq = userSearch.trim().toLowerCase();
        const riskCountTotal = users.filter((u) => getUserRiskSignals(u.uid).isRisky).length;
        const filteredUsers = users
          .filter((u) => {
            const risk = getUserRiskSignals(u.uid);
            if (userStatusFilter === 'active' && u.status !== 'active') return false;
            if (userStatusFilter === 'suspended' && u.status !== 'suspended') return false;
            if (userStatusFilter === 'risk' && !risk.isRisky) return false;
            if (userFromDate || userToDate) {
              const dk = getVietnamDateOnlyFromValue(u.createdAt);
              if (!dk) return false;
              if (userFromDate && dk < userFromDate) return false;
              if (userToDate && dk > userToDate) return false;
            }
            if (
              uq &&
              !u.fullName.toLowerCase().includes(uq) &&
              !(u.username || '').toLowerCase().includes(uq) &&
              !u.email.toLowerCase().includes(uq) &&
              !u.uid.toLowerCase().includes(uq)
            ) {
              return false;
            }
            return true;
          })
          .sort((a, b) => {
            const wa = walletByUid.get(a.uid);
            const wb = walletByUid.get(b.uid);
            const wdA = userPaidWdVndMap.get(a.uid) || 0;
            const wdB = userPaidWdVndMap.get(b.uid) || 0;
            switch (userSortBy) {
              case 'balance_desc':
                return (wb?.availablePoints || 0) - (wa?.availablePoints || 0);
              case 'balance_asc':
                return (wa?.availablePoints || 0) - (wb?.availablePoints || 0);
              case 'earned_desc':
                return (wb?.lifetimeEarned || 0) - (wa?.lifetimeEarned || 0);
              case 'withdrawn_desc':
                return wdB - wdA || (wb?.redeemedPoints || 0) - (wa?.redeemedPoints || 0);
              case 'withdrawn_asc':
                return wdA - wdB || (wa?.redeemedPoints || 0) - (wb?.redeemedPoints || 0);
              case 'flow_desc':
                return (
                  (wb?.lifetimeEarned || 0) +
                  (wb?.redeemedPoints || 0) -
                  ((wa?.lifetimeEarned || 0) + (wa?.redeemedPoints || 0))
                );
              case 'newest':
              default:
                return toMillisSafe(b.createdAt) - toMillisSafe(a.createdAt);
            }
          });

        const filteredUsersBalancePt = filteredUsers.reduce(
          (s, u) => s + (walletByUid.get(u.uid)?.availablePoints || 0),
          0,
        );
        const filteredUsersPaidVnd = filteredUsers.reduce(
          (s, u) => s + (userPaidWdVndMap.get(u.uid) || 0),
          0,
        );

        const handleUserPresetChange = (preset: 'ALL' | 'TODAY' | 'WEEK' | 'MONTH') => {
          setUserDatePreset(preset);
          const { from, to } = getDateRangeForPreset(preset);
          setUserFromDate(from);
          setUserToDate(to);
        };

        return (
          <div className="bg-[#111827] border border-white/8 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/8 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="text-xs font-semibold text-white">
                    Thành viên ({filteredUsers.length}/{users.length})
                  </div>
                  <div className="text-[11px] text-[#94A3B8] tabular-nums">
                    Tổng dư: <span className="font-mono font-semibold text-[#D4AF37]">{formatPoints(filteredUsersBalancePt)} PT</span>
                    <span className="mx-1.5 text-white/20">·</span>
                    Đã rút: <span className="font-mono text-emerald-400">{formatVnd(filteredUsersPaidVnd)}</span>
                  </div>
                  {riskCountTotal > 0 && (
                    <button
                      type="button"
                      onClick={() => setUserStatusFilter(userStatusFilter === 'risk' ? 'ALL' : 'risk')}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-400 hover:text-amber-300 cursor-pointer"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      <span>{riskCountTotal} tài khoản có cảnh báo rủi ro</span>
                    </button>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center rounded-lg border border-white/12 bg-[#080B12] p-0.5 text-[11px]">
                  {([
                    { id: 'ALL', label: 'Tất cả' },
                    { id: 'TODAY', label: 'Hôm nay' },
                    { id: 'WEEK', label: '7 ngày' },
                    { id: 'MONTH', label: '30 ngày' },
                  ] as const).map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleUserPresetChange(p.id)}
                      className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        userDatePreset === p.id
                          ? 'bg-[#D4AF37] text-[#080B12]'
                          : 'text-[#94A3B8] hover:text-white'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                <select
                  value={userStatusFilter}
                  onChange={(e) => setUserStatusFilter(e.target.value as 'ALL' | 'active' | 'suspended' | 'risk')}
                  className="px-2.5 py-1.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white"
                >
                  <option value="ALL">Mọi trạng thái</option>
                  <option value="active">Đang hoạt động</option>
                  <option value="suspended">Đang khóa</option>
                  <option value="risk">Có cảnh báo rủi ro</option>
                </select>
                <div className="relative flex items-center">
                  <ArrowUpDown className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 pointer-events-none" />
                  <select
                    value={userSortBy}
                    onChange={(e) =>
                      setUserSortBy(
                        e.target.value as
                          | 'newest'
                          | 'balance_desc'
                          | 'balance_asc'
                          | 'earned_desc'
                          | 'withdrawn_desc'
                          | 'withdrawn_asc'
                          | 'flow_desc',
                      )
                    }
                    className="pl-8 pr-2.5 py-1.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white"
                    aria-label="Sắp xếp thành viên"
                  >
                    <option value="newest">Tham gia: Mới nhất</option>
                    <option value="balance_desc">Số dư: Cao → Thấp</option>
                    <option value="balance_asc">Số dư: Thấp → Cao</option>
                    <option value="earned_desc">Tổng tích lũy: Cao → Thấp</option>
                    <option value="withdrawn_desc">Tổng đã rút: Cao → Thấp</option>
                    <option value="withdrawn_asc">Tổng đã rút: Thấp → Cao</option>
                    <option value="flow_desc">Tổng nạp/tích lũy & rút</option>
                  </select>
                </div>
                <input
                  type="date"
                  value={userFromDate}
                  onChange={(e) => {
                    setUserFromDate(e.target.value);
                    setUserDatePreset(e.target.value || userToDate ? 'CUSTOM' : 'ALL');
                  }}
                  className="px-2 py-1.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white font-mono"
                  aria-label="Từ ngày tham gia"
                />
                <input
                  type="date"
                  value={userToDate}
                  onChange={(e) => {
                    setUserToDate(e.target.value);
                    setUserDatePreset(userFromDate || e.target.value ? 'CUSTOM' : 'ALL');
                  }}
                  className="px-2 py-1.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white font-mono"
                  aria-label="Đến ngày tham gia"
                />
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#94A3B8] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                    placeholder="Tên, @username, email, UID..."
                    className="pl-8 pr-2.5 py-1.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white w-52"
                  />
                </div>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/8 text-[#94A3B8]">
                    <th className="py-3 px-5">Thành viên</th>
                    <th className="py-3 px-4">Vai trò</th>
                    <th className="py-3 px-4">Trạng thái</th>
                    <th className="py-3 px-4 text-right">Số dư khả dụng</th>
                    <th className="py-3 px-4 text-right">Tích lũy / Đã rút</th>
                    <th className="py-3 px-4">Điều chỉnh có Ledger</th>
                    <th className="py-3 px-5 text-right">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-[#94A3B8]">
                        Không tìm thấy thành viên phù hợp.
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((u) => {
                      const uRole = roles.find((r) => r.uid === u.uid)?.role || 'USER';
                      const uWal = walletByUid.get(u.uid);
                      const uPaidWdVnd = userPaidWdVndMap.get(u.uid) || 0;
                      const risk = getUserRiskSignals(u.uid);
                      return (
                        <tr key={u.uid} className={risk.isRisky ? 'bg-amber-500/[0.03]' : ''}>
                          <td className="py-3 px-5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-white font-medium">{u.fullName}</span>
                              {u.username && (
                                <span className="text-[11px] font-mono text-[#00D4FF]">@{u.username}</span>
                              )}
                            </div>
                            <div className="text-[#94A3B8] font-mono text-[11px]">{u.email}</div>
                            {risk.isRisky && (
                              <div className="inline-flex items-center gap-1 text-[11px] text-amber-400 mt-0.5">
                                <ShieldAlert className="w-3 h-3 shrink-0" />
                                <span>
                                  Rủi ro
                                  {risk.sharedBanks.length > 0 ? ` · ${risk.sharedBanks.length} STK chung` : ''}
                                  {risk.duplicateProofCount > 0 ? ` · ${risk.duplicateProofCount} proof trùng` : ''}
                                  {risk.openFraudCount > 0 ? ` · ${risk.openFraudCount} báo cáo` : ''}
                                  {risk.rejectedCount >= 2 ? ` · ${risk.rejectedCount} từ chối` : ''}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            {isSuperAdmin ? (
                              <select
                                value={uRole}
                                onChange={(e) =>
                                  void superAdminSetUserRole(actor, u.uid, u.email, e.target.value as UserRoleType)
                                    .then(() => {
                                      showToast('Đã cập nhật vai trò người dùng.', 'success');
                                      return loadAll();
                                    })
                                    .catch((err) => showToast(parseFriendlyError(err), 'error'))
                                }
                                className="px-2 py-1 rounded bg-[#080B12] border border-white/12 text-xs text-white"
                              >
                                {(['USER', 'SUPPORT', 'MODERATOR', 'FINANCE', 'ADMIN', 'SUPER_ADMIN'] as UserRoleType[]).map((r) => (
                                  <option key={r} value={r}>{r}</option>
                                ))}
                              </select>
                            ) : (
                              <span className="font-mono text-[#00D4FF]">{uRole}</span>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <button
                              onClick={() =>
                                void adminSetUserStatus(actor, u.uid, u.status === 'suspended' ? 'active' : 'suspended')
                                  .then(loadAll)
                                  .catch((err) => showToast(parseFriendlyError(err), 'error'))
                              }
                              className={`px-2 py-1 rounded cursor-pointer ${
                                u.status === 'suspended' ? 'bg-rose-500/20 text-rose-300' : 'bg-emerald-500/20 text-emerald-300'
                              }`}
                            >
                              {u.status === 'suspended' ? 'Đang khóa' : 'Hoạt động'}
                            </button>
                          </td>
                          <td className="py-3 px-4 text-right font-mono text-[#D4AF37] tabular-nums whitespace-nowrap">
                            {formatPoints(uWal?.availablePoints || 0)} PT
                          </td>
                          <td className="py-3 px-4 text-right tabular-nums whitespace-nowrap">
                            <div className="font-mono text-[#00D4FF]">+{formatPoints(uWal?.lifetimeEarned || 0)} PT</div>
                            <div className="text-[11px] font-mono text-emerald-400">
                              Rút: {uPaidWdVnd > 0 ? formatVnd(uPaidWdVnd) : `${formatPoints(uWal?.redeemedPoints || 0)} PT`}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            {isFinance && (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  placeholder="+/- điểm"
                                  value={adjDelta[u.uid] || ''}
                                  onChange={(e) => setAdjDelta((p) => ({ ...p, [u.uid]: e.target.value }))}
                                  className="w-24 px-2 py-1 rounded bg-[#080B12] border border-white/12 text-xs text-white font-mono"
                                />
                                <input
                                  type="text"
                                  placeholder="Lý do..."
                                  value={adjReason[u.uid] || ''}
                                  onChange={(e) => setAdjReason((p) => ({ ...p, [u.uid]: e.target.value }))}
                                  className="w-28 px-2 py-1 rounded bg-[#080B12] border border-white/12 text-xs text-white"
                                />
                                <button
                                  onClick={() =>
                                    void adminAdjustUserPoints(
                                      actor,
                                      u.uid,
                                      Number(adjDelta[u.uid] || 0),
                                      adjReason[u.uid] || 'Điều chỉnh thủ công',
                                    )
                                      .then(() => {
                                        showToast('Đã ghi bút toán điều chỉnh vào Ledger.', 'success');
                                        setAdjDelta((p) => ({ ...p, [u.uid]: '' }));
                                        return loadAll();
                                      })
                                      .catch((err) => showToast(parseFriendlyError(err), 'error'))
                                  }
                                  className="px-2 py-1 rounded bg-[#D4AF37] text-[#080B12] font-semibold cursor-pointer"
                                >
                                  Ghi
                                </button>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-5 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setDetailUserUid(u.uid)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-[#00D4FF]/40 text-[#00D4FF] hover:bg-[#00D4FF]/10 text-xs font-medium cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Chi tiết
                            </button>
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
      })()}

      {tab === 'referrals' && (() => {
        const qualifiedRefs = referrals.filter((r) => r.status === 'qualified');
        const unpaidRefs = referrals.filter((r) => r.status !== 'rewarded');
        const allUnpaidSelected =
          unpaidRefs.length > 0 && unpaidRefs.every((r) => selectedRefIds.includes(r.id));
        const refStatusLabel: Record<ReferralDoc['status'], { label: string; colorClass: string }> = {
          registered: { label: 'Đã đăng ký', colorClass: 'text-[#94A3B8]' },
          qualified: { label: 'Đủ điều kiện', colorClass: 'text-[#D4AF37]' },
          rewarded: { label: 'Đã chi trả', colorClass: 'text-emerald-400' },
          flagged: { label: 'Cần kiểm tra', colorClass: 'text-rose-400' },
        };

        return (
          <div className="bg-[#111827] border border-white/8 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-white/8 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-white">
                Giới thiệu thành viên ({referrals.length}) · Đủ điều kiện: <span className="font-mono text-[#D4AF37]">{qualifiedRefs.length}</span>
              </div>
              {qualifiedRefs.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSelectedRefIds(qualifiedRefs.map((r) => r.id))}
                  className="px-3 py-1.5 rounded-lg border border-[#D4AF37]/40 text-[#D4AF37] hover:bg-[#D4AF37]/10 text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Chọn tất cả đủ điều kiện ({qualifiedRefs.length})
                </button>
              )}
            </div>
            {selectedRefIds.length > 0 && (
              <div className="px-5 py-3 bg-[#080B12] border-b border-emerald-500/30 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-white font-medium">
                  Đã chọn <span className="font-mono text-emerald-400">{selectedRefIds.length}</span> bản ghi · Tổng thưởng:{' '}
                  <span className="font-mono text-[#D4AF37]">
                    +{formatPoints(selectedRefIds.length * settings.referralFixedBonus)} PT
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleBulkPayReferrals()}
                    className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 text-xs font-semibold hover:bg-emerald-500/30 cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    Chi trả hàng loạt ({selectedRefIds.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedRefIds([])}
                    className="px-2.5 py-1.5 text-xs text-[#94A3B8] hover:text-white cursor-pointer"
                  >
                    Bỏ chọn
                  </button>
                </div>
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-white/8 text-[#94A3B8]">
                    <th className="py-3 pl-5 pr-2 w-8">
                      <input
                        type="checkbox"
                        checked={allUnpaidSelected}
                        disabled={unpaidRefs.length === 0}
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedRefIds(unpaidRefs.map((r) => r.id));
                          } else {
                            setSelectedRefIds([]);
                          }
                        }}
                        className="accent-emerald-400 cursor-pointer"
                        aria-label="Chọn tất cả bản ghi chưa chi trả"
                      />
                    </th>
                    <th className="py-3 px-4">Người giới thiệu</th>
                    <th className="py-3 px-4">Người được mời</th>
                    <th className="py-3 px-4">Mã giới thiệu</th>
                    <th className="py-3 px-4">Trạng thái</th>
                    <th className="py-3 px-4 text-right">Hoa hồng</th>
                    <th className="py-3 px-5 text-right">Hành động</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/6">
                  {referrals.length === 0 ? (
                    <tr><td colSpan={7} className="py-10 text-center text-[#94A3B8]">Chưa có dữ liệu giới thiệu.</td></tr>
                  ) : (
                    referrals.map((r) => {
                      const referrer = users.find((u) => u.uid === r.referrerId);
                      const canSelect = r.status !== 'rewarded';
                      const isChecked = selectedRefIds.includes(r.id);
                      const statusMeta = refStatusLabel[r.status] || { label: r.status, colorClass: 'text-[#00D4FF]' };
                      return (
                        <tr key={r.id} className={isChecked ? 'bg-emerald-500/5' : ''}>
                          <td className="py-3 pl-5 pr-2">
                            {canSelect && (
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  setSelectedRefIds((prev) =>
                                    e.target.checked
                                      ? [...prev, r.id]
                                      : prev.filter((id) => id !== r.id),
                                  );
                                }}
                                className="accent-emerald-400 cursor-pointer"
                                aria-label={`Chọn giới thiệu ${r.referredUsername}`}
                              />
                            )}
                          </td>
                          <td className="py-3 px-4">
                            {referrer ? (
                              <div>
                                <div className="text-white font-medium">{referrer.fullName}</div>
                                <div className="font-mono text-[#94A3B8] text-[11px]">@{referrer.username}</div>
                              </div>
                            ) : (
                              <span className="font-mono text-[#94A3B8]">{r.referrerId.slice(0, 10)}…</span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-mono text-white">@{r.referredUsername}</td>
                          <td className="py-3 px-4 font-mono text-[#D4AF37]">{r.referralCode}</td>
                          <td className={`py-3 px-4 font-medium ${statusMeta.colorClass}`}>{statusMeta.label}</td>
                          <td className="py-3 px-4 text-right font-mono text-white tabular-nums">{formatPoints(r.commissionPoints)} PT</td>
                          <td className="py-3 px-5 text-right whitespace-nowrap">
                            {canSelect && (
                              <button
                                onClick={() =>
                                  void rewardReferralRecord(actor, r.id, settings.referralFixedBonus)
                                    .then(() => {
                                      showToast('Đã chi trả hoa hồng giới thiệu.', 'success');
                                      return loadAll();
                                    })
                                    .catch((err) => showToast(parseFriendlyError(err), 'error'))
                                }
                                disabled={busy}
                                className="px-2.5 py-1 rounded bg-emerald-500/20 text-emerald-300 font-medium cursor-pointer disabled:opacity-50"
                              >
                                Trả +{formatPoints(settings.referralFixedBonus)} PT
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
        );
      })()}

      {tab === 'support' && (() => {
        const ticketStatusMeta: Record<SupportTicketDoc['status'], { label: string; colorClass: string }> = {
          open: { label: 'Mới mở', colorClass: 'text-[#00D4FF]' },
          in_progress: { label: 'Đang xử lý', colorClass: 'text-[#D4AF37]' },
          resolved: { label: 'Đã giải quyết', colorClass: 'text-emerald-400' },
          closed: { label: 'Đã đóng', colorClass: 'text-[#94A3B8]' },
        };
        const filteredTickets =
          supportStatusFilter === 'ALL'
            ? tickets
            : tickets.filter((t) => t.status === supportStatusFilter);
        const activeTicket = tickets.find((t) => t.id === activeTicketId) || null;

        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 bg-[#111827] border border-white/8 rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between gap-2">
                <div className="text-xs font-semibold text-white">
                  Danh sách ticket ({filteredTickets.length})
                </div>
                <select
                  value={supportStatusFilter}
                  onChange={(e) => setSupportStatusFilter(e.target.value as 'ALL' | SupportTicketDoc['status'])}
                  className="px-2 py-1 rounded bg-[#080B12] border border-white/12 text-[11px] text-white"
                >
                  <option value="ALL">Mọi trạng thái</option>
                  <option value="open">Mới mở</option>
                  <option value="in_progress">Đang xử lý</option>
                  <option value="resolved">Đã giải quyết</option>
                  <option value="closed">Đã đóng</option>
                </select>
              </div>
              <div className="divide-y divide-white/6 max-h-[420px] overflow-y-auto">
                {filteredTickets.length === 0 ? (
                  <div className="p-6 text-xs text-[#94A3B8]">Không có ticket nào phù hợp.</div>
                ) : (
                  filteredTickets.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => setActiveTicketId(t.id)}
                      className={`w-full p-4 text-left hover:bg-white/[0.03] cursor-pointer ${
                        activeTicketId === t.id ? 'bg-[#00D4FF]/10' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-white truncate">{t.subject}</div>
                        <span className={`text-[11px] font-medium shrink-0 ${ticketStatusMeta[t.status].colorClass}`}>
                          {ticketStatusMeta[t.status].label}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#94A3B8] mt-0.5 truncate">{t.userEmail}</div>
                    </button>
                  ))
                )}
              </div>
            </div>
            <div className="lg:col-span-7 bg-[#111827] border border-white/8 rounded-xl p-5 space-y-4">
              {!activeTicket ? (
                <div className="text-xs text-[#94A3B8]">Chọn một ticket để phản hồi hoặc cập nhật trạng thái.</div>
              ) : (
                <>
                  <div className="pb-3 border-b border-white/8 flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-white">{activeTicket.subject}</div>
                      <div className="text-[11px] text-[#94A3B8] mt-0.5">
                        {activeTicket.userEmail} ·{' '}
                        <span className={`font-medium ${ticketStatusMeta[activeTicket.status].colorClass}`}>
                          {ticketStatusMeta[activeTicket.status].label}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {activeTicket.status !== 'resolved' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleUpdateTicketStatus('resolved')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 text-[11px] font-medium hover:bg-emerald-500/30 cursor-pointer disabled:opacity-50"
                        >
                          Đánh dấu đã giải quyết
                        </button>
                      )}
                      {activeTicket.status !== 'closed' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleUpdateTicketStatus('closed')}
                          className="px-2.5 py-1 rounded-lg bg-white/10 text-slate-200 text-[11px] font-medium hover:bg-white/15 cursor-pointer disabled:opacity-50"
                        >
                          Đóng ticket
                        </button>
                      )}
                      {(activeTicket.status === 'resolved' || activeTicket.status === 'closed') && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleUpdateTicketStatus('open')}
                          className="px-2.5 py-1 rounded-lg border border-[#00D4FF]/40 text-[#00D4FF] text-[11px] font-medium hover:bg-[#00D4FF]/10 cursor-pointer disabled:opacity-50"
                        >
                          Mở lại
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="space-y-2.5 max-h-64 overflow-y-auto">
                    {ticketMsgs.map((m) => (
                      <div key={m.id} className="p-3 rounded-lg bg-[#080B12] border border-white/8 text-xs">
                        <div className="font-semibold text-white mb-1">{m.senderName} ({m.senderRole})</div>
                        <div className="text-[#94A3B8] whitespace-pre-wrap">{m.body}</div>
                      </div>
                    ))}
                  </div>
                  <form onSubmit={handleStaffReply} className="flex gap-2">
                    <input
                      required
                      value={staffReply}
                      onChange={(e) => setStaffReply(e.target.value)}
                      placeholder="Nội dung trả lời hỗ trợ..."
                      className="flex-1 px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white"
                    />
                    <button type="submit" disabled={busy} className="px-4 py-2 rounded-lg bg-[#00D4FF] text-[#080B12] text-xs font-semibold cursor-pointer">
                      Trả lời
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {tab === 'settings' && isSuperAdmin && (() => {
        const annCategoryLabel: Record<AnnouncementDoc['category'], string> = {
          news: 'Tin tức',
          policy: 'Chính sách',
          campaign: 'Chiến dịch',
          maintenance: 'Bảo trì',
        };
        const sortedAnnouncements = [...announcements].sort((a, b) => {
          const tA = (a.createdAt as { toMillis?: () => number } | null)?.toMillis?.() || 0;
          const tB = (b.createdAt as { toMillis?: () => number } | null)?.toMillis?.() || 0;
          return tB - tA;
        });

        return (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form onSubmit={handleSaveSettings} className="lg:col-span-7 bg-[#111827] border border-white/8 rounded-xl p-6 space-y-5">
              <h2 className="font-display text-sm font-semibold text-white">Cấu hình tỷ giá & chính sách hệ thống</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-[#94A3B8]">Tỷ giá pointsPerVnd (1 = 1000 PT / 1000đ)</span>
                  <input type="number" step="0.1" min="0.1" value={cfgDraft.pointsPerVnd} onChange={(e) => setCfgDraft({ ...cfgDraft, pointsPerVnd: Number(e.target.value) })} className="w-full px-3 py-2 rounded bg-[#080B12] border border-white/12 text-white font-mono" />
                </label>
                <label className="space-y-1">
                  <span className="text-[#94A3B8]">Phí rút (%)</span>
                  <input type="number" step="0.5" min="0" max="30" value={cfgDraft.withdrawalFeePercent} onChange={(e) => setCfgDraft({ ...cfgDraft, withdrawalFeePercent: Number(e.target.value) })} className="w-full px-3 py-2 rounded bg-[#080B12] border border-white/12 text-white font-mono" />
                </label>
                <label className="space-y-1">
                  <span className="text-[#94A3B8]">Phí rút cố định (VNĐ)</span>
                  <input type="number" min="0" step="500" value={cfgDraft.withdrawalFixedFeeVnd ?? 0} onChange={(e) => setCfgDraft({ ...cfgDraft, withdrawalFixedFeeVnd: Number(e.target.value) })} className="w-full px-3 py-2 rounded bg-[#080B12] border border-white/12 text-white font-mono" />
                </label>
                <label className="space-y-1">
                  <span className="text-[#94A3B8]">Hạn mức rút mỗi ngày (PT)</span>
                  <input
                    type="number"
                    min={cfgDraft.minWithdrawalPoints}
                    value={cfgDraft.dailyWithdrawalLimitPoints ?? 2000000}
                    onChange={(e) => setCfgDraft({ ...cfgDraft, dailyWithdrawalLimitPoints: Number(e.target.value) })}
                    className="w-full px-3 py-2 rounded bg-[#080B12] border border-white/12 text-white font-mono"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-[#94A3B8]">Rút tối thiểu (PT)</span>
                  <input type="number" value={cfgDraft.minWithdrawalPoints} onChange={(e) => setCfgDraft({ ...cfgDraft, minWithdrawalPoints: Number(e.target.value) })} className="w-full px-3 py-2 rounded bg-[#080B12] border border-white/12 text-white font-mono" />
                </label>
                <label className="space-y-1">
                  <span className="text-[#94A3B8]">Rút tối đa (PT)</span>
                  <input type="number" value={cfgDraft.maxWithdrawalPoints} onChange={(e) => setCfgDraft({ ...cfgDraft, maxWithdrawalPoints: Number(e.target.value) })} className="w-full px-3 py-2 rounded bg-[#080B12] border border-white/12 text-white font-mono" />
                </label>
                <label className="space-y-1">
                  <span className="text-[#94A3B8]">Hoa hồng giới thiệu cố định (PT)</span>
                  <input type="number" min="0" value={cfgDraft.referralFixedBonus} onChange={(e) => setCfgDraft({ ...cfgDraft, referralFixedBonus: Number(e.target.value) })} className="w-full px-3 py-2 rounded bg-[#080B12] border border-white/12 text-white font-mono" />
                </label>
                <label className="space-y-1">
                  <span className="text-[#94A3B8]">Tỷ lệ hoa hồng tham chiếu (%)</span>
                  <input type="number" min="0" max="50" step="0.5" value={cfgDraft.referralPercent ?? 0} onChange={(e) => setCfgDraft({ ...cfgDraft, referralPercent: Number(e.target.value) })} className="w-full px-3 py-2 rounded bg-[#080B12] border border-white/12 text-white font-mono" />
                </label>
              </div>

              <div className="space-y-2 pt-2 border-t border-white/8">
                <div className="text-xs font-medium text-[#94A3B8]">Thưởng điểm danh theo mốc chuỗi (LN POINT)</div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs">
                  {([
                    { key: 'day1', label: 'Ngày 1' },
                    { key: 'day3', label: 'Ngày 3' },
                    { key: 'day7', label: 'Ngày 7' },
                    { key: 'day15', label: 'Ngày 15' },
                    { key: 'day30', label: 'Ngày 30' },
                  ] as Array<{ key: keyof SystemSettingsDoc['checkinRewards']; label: string }>).map((m) => (
                    <label key={m.key} className="space-y-1">
                      <span className="text-[11px] text-[#94A3B8]">{m.label}</span>
                      <input
                        type="number"
                        min={0}
                        value={cfgDraft.checkinRewards[m.key]}
                        onChange={(e) =>
                          setCfgDraft({
                            ...cfgDraft,
                            checkinRewards: {
                              ...cfgDraft.checkinRewards,
                              [m.key]: Number(e.target.value),
                            },
                          })
                        }
                        className="w-full px-2.5 py-2 rounded bg-[#080B12] border border-white/12 text-white font-mono tabular-nums"
                      />
                    </label>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-slate-200 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={cfgDraft.requireVerifiedEmailForWithdrawal !== false}
                  onChange={(e) => setCfgDraft({ ...cfgDraft, requireVerifiedEmailForWithdrawal: e.target.checked })}
                  className="accent-[#D4AF37]"
                />
                <span>Bắt buộc xác minh email trước khi tạo yêu cầu rút tiền VNĐ</span>
              </label>
              <button type="submit" disabled={busy} className="px-5 py-2 rounded-lg bg-[#D4AF37] text-[#080B12] text-xs font-semibold cursor-pointer">
                Lưu cấu hình toàn cục
              </button>
            </form>

            <div className="lg:col-span-5 space-y-4">
              <form onSubmit={handleCreateAnnouncement} className="bg-[#111827] border border-white/8 rounded-xl p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-sm font-semibold text-white">
                    {editingAnnId ? 'Chỉnh sửa thông báo' : 'Đăng thông báo công khai'}
                  </h2>
                  {editingAnnId && (
                    <button
                      type="button"
                      onClick={resetAnnouncementForm}
                      className="text-[11px] text-[#94A3B8] hover:text-white underline cursor-pointer"
                    >
                      Hủy sửa
                    </button>
                  )}
                </div>
                <select
                  value={annCategory}
                  onChange={(e) => setAnnCategory(e.target.value as AnnouncementDoc['category'])}
                  className="w-full px-3 py-2 rounded bg-[#080B12] border border-white/12 text-xs text-white"
                >
                  <option value="news">Tin tức</option>
                  <option value="policy">Chính sách</option>
                  <option value="campaign">Chiến dịch</option>
                  <option value="maintenance">Bảo trì</option>
                </select>
                <input
                  required
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="Tiêu đề thông báo"
                  className="w-full px-3 py-2 rounded bg-[#080B12] border border-white/12 text-xs text-white"
                />
                <textarea
                  required
                  rows={3}
                  value={annBody}
                  onChange={(e) => setAnnBody(e.target.value)}
                  placeholder="Nội dung thông báo..."
                  className="w-full px-3 py-2 rounded bg-[#080B12] border border-white/12 text-xs text-white"
                />
                {editingAnnId && (
                  <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={annPublished}
                      onChange={(e) => setAnnPublished(e.target.checked)}
                      className="accent-[#00D4FF]"
                    />
                    <span>Hiển thị công khai cho thành viên</span>
                  </label>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="px-4 py-2 rounded-lg bg-[#00D4FF] text-[#080B12] text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {editingAnnId ? 'Cập nhật thông báo' : 'Xuất bản thông báo'}
                </button>
              </form>

              <div className="bg-[#111827] border border-white/8 rounded-xl overflow-hidden">
                <div className="px-5 py-3 border-b border-white/8 text-xs font-semibold text-white">
                  Thông báo đã tạo ({sortedAnnouncements.length})
                </div>
                <div className="divide-y divide-white/6 max-h-80 overflow-y-auto">
                  {sortedAnnouncements.length === 0 ? (
                    <div className="p-5 text-xs text-[#94A3B8]">Chưa có thông báo nào.</div>
                  ) : (
                    sortedAnnouncements.map((a) => (
                      <div key={a.id} className="p-4 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">{a.title}</div>
                            <div className="text-[11px] text-[#94A3B8] mt-0.5">
                              {annCategoryLabel[a.category]} ·{' '}
                              <span className={a.published ? 'text-emerald-400' : 'text-amber-400'}>
                                {a.published ? 'Đang hiển thị' : 'Đang ẩn'}
                              </span>
                            </div>
                          </div>
                          <div className="inline-flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleEditAnnouncementClick(a)}
                              className="p-1 text-[#00D4FF] hover:text-white cursor-pointer"
                              title="Chỉnh sửa"
                              aria-label="Chỉnh sửa thông báo"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleAnnouncementPublished(a)}
                              className="p-1 text-[#D4AF37] hover:text-white cursor-pointer disabled:opacity-50"
                              title={a.published ? 'Ẩn thông báo' : 'Hiện thông báo'}
                              aria-label={a.published ? 'Ẩn thông báo' : 'Hiện thông báo'}
                            >
                              {a.published ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleDeleteAnnouncement(a.id)}
                              className="p-1 text-rose-400 hover:text-rose-300 cursor-pointer disabled:opacity-50"
                              title="Xóa thông báo"
                              aria-label="Xóa thông báo"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <p className="text-[11px] text-[#94A3B8] line-clamp-2">{a.body}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {tab === 'sheets' && (isAdmin || isFinance) && (
        <GoogleSheetsSyncPanel
          currentUserId={actor.uid}
          users={users}
          roles={roles}
          wallets={wallets}
          ledger={ledger}
          withdrawals={withdrawals}
          sessions={sessions}
        />
      )}

      {tab === 'logs' && (
        <div className="space-y-6">
          <div className="bg-[#111827] border border-white/8 rounded-xl overflow-x-auto">
            <div className="px-6 py-4 border-b border-white/8 font-display text-sm font-semibold text-white">
              Nhật ký kiểm toán (Audit Logs — bất biến)
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-white/8 text-[#94A3B8]">
                  <th className="py-3 px-5">Hành động</th>
                  <th className="py-3 px-5">Người thực hiện</th>
                  <th className="py-3 px-5">Chi tiết</th>
                  <th className="py-3 px-5 text-right">Thời gian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {logs.length === 0 ? (
                  <tr><td colSpan={4} className="py-8 text-center text-[#94A3B8]">Chưa có bản ghi kiểm toán.</td></tr>
                ) : (
                  logs.map((l) => (
                    <tr key={l.id}>
                      <td className="py-3 px-5 font-mono text-[#00D4FF]">{l.action}</td>
                      <td className="py-3 px-5 text-white">{l.actorEmail} ({l.actorRole})</td>
                      <td className="py-3 px-5 text-[#94A3B8]">{l.summary}</td>
                      <td className="py-3 px-5 text-right font-mono text-[#94A3B8] tabular-nums">{formatTimestamp(l.createdAt)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="bg-[#111827] border border-white/8 rounded-xl overflow-x-auto">
            <div className="px-6 py-4 border-b border-white/8 font-display text-sm font-semibold text-white">
              Báo cáo gian lận ({fraudReports.length})
            </div>
            <table className="w-full text-left border-collapse text-xs">
              <tbody className="divide-y divide-white/6">
                {fraudReports.length === 0 ? (
                  <tr><td className="py-6 px-5 text-center text-[#94A3B8]">Chưa có báo cáo gian lận nào.</td></tr>
                ) : (
                  fraudReports.map((fr) => (
                    <tr key={fr.id}>
                      <td className="py-3 px-5 font-mono text-[#D4AF37]">{fr.targetUserId || 'N/A'}</td>
                      <td className="py-3 px-5 text-white">{fr.reason}</td>
                      <td className="py-3 px-5 text-right">
                        <select
                          value={fr.status}
                          onChange={(e) =>
                            void adminUpdateFraudReport(actor, fr.id, e.target.value as FraudReportDoc['status']).then(loadAll)
                          }
                          className="px-2 py-1 rounded bg-[#080B12] border border-white/12 text-xs text-white"
                        >
                          <option value="open">Mở</option>
                          <option value="reviewing">Đang kiểm tra</option>
                          <option value="resolved">Đã xử lý</option>
                          <option value="dismissed">Bỏ qua</option>
                        </select>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* VietQR Manual Finance Payout Modal */}
      {qrWithdrawal && (() => {
        const memo = `LN MMO ${qrWithdrawal.id}`;
        const qr = buildVietQrPayload({
          bankName: qrWithdrawal.bankName,
          accountNumber: qrWithdrawal.accountNumber,
          amountVnd: qrWithdrawal.netVnd,
          memo,
        });
        const isAlreadyChecked =
          qrWithdrawal.accountVerificationStatus === 'manual' ||
          qrWithdrawal.accountVerificationStatus === 'verified';

        return (
          <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
            <div className="max-w-md w-full max-h-[90vh] overflow-y-auto bg-[#111827] border border-white/12 rounded-xl">
              <div className="sticky top-0 z-10 bg-[#111827] px-5 py-4 border-b border-white/8 flex items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-white">Thanh toán VietQR thủ công</h3>
                  <div className="text-[11px] font-mono text-[#94A3B8]">{qrWithdrawal.id}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setQrWithdrawal(null);
                    setReceiptUrl('');
                  }}
                  className="text-[#94A3B8] hover:text-white cursor-pointer"
                  aria-label="Đóng"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-5 space-y-4">
                <div className="flex flex-col items-center justify-center p-4 rounded-xl bg-white">
                  {qr.payload ? (
                    <QRCodeCanvas value={qr.payload} size={196} level="M" includeMargin />
                  ) : (
                    <div className="py-8 px-4 text-center text-xs text-slate-700">
                      Ngân hàng / ví <strong>{qrWithdrawal.bankName}</strong> chưa hỗ trợ mã BIN VietQR. Vui lòng chuyển khoản thủ công theo thông tin bên dưới.
                    </div>
                  )}
                </div>

                {/* Bank Details */}
                <div className="space-y-2 text-xs bg-[#080B12] border border-white/8 rounded-lg p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#94A3B8]">Ngân hàng</span>
                    <span className="text-white font-medium">
                      {qrWithdrawal.bankName} {qr.shortCode ? `(${qr.shortCode})` : ''}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#94A3B8]">Chủ tài khoản</span>
                    <span className="text-white font-medium">{qrWithdrawal.accountHolder}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#94A3B8]">Số tài khoản</span>
                    <div className="inline-flex items-center gap-1.5">
                      <span className="font-mono text-[#D4AF37]">
                        {showFullAccount ? qrWithdrawal.accountNumber : maskAccountNumber(qrWithdrawal.accountNumber)}
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowFullAccount((v) => !v)}
                        className="text-[#94A3B8] hover:text-white cursor-pointer"
                        aria-label="Hiện hoặc ẩn số tài khoản"
                      >
                        {showFullAccount ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyText(qrWithdrawal.accountNumber, 'số tài khoản')}
                        className="text-[#00D4FF] hover:text-white cursor-pointer"
                        aria-label="Sao chép số tài khoản"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#94A3B8]">Số tiền chuyển</span>
                    <div className="inline-flex items-center gap-1.5">
                      <span className="font-mono font-bold text-[#D4AF37] tabular-nums">{formatVnd(qrWithdrawal.netVnd)}</span>
                      <button
                        type="button"
                        onClick={() => void handleCopyText(String(qrWithdrawal.netVnd), 'số tiền')}
                        className="text-[#00D4FF] hover:text-white cursor-pointer"
                        aria-label="Sao chép số tiền"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[#94A3B8]">Nội dung CK</span>
                    <div className="inline-flex items-center gap-1.5">
                      <span className="font-mono text-white">{qr.cleanMemo}</span>
                      <button
                        type="button"
                        onClick={() => void handleCopyText(qr.cleanMemo, 'nội dung chuyển khoản')}
                        className="text-[#00D4FF] hover:text-white cursor-pointer"
                        aria-label="Sao chép nội dung"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Manual Check Confirmation */}
                <div className="rounded-lg border border-white/10 bg-[#0B0F18] p-3.5 space-y-2.5">
                  <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={manualNameConfirmed}
                      onChange={(e) => setManualNameConfirmed(e.target.checked)}
                      className="accent-[#D4AF37] mt-0.5 shrink-0"
                    />
                    <span>
                      Đã kiểm tra đúng tên chủ tài khoản <strong className="text-white">{qrWithdrawal.accountHolder}</strong> và số tiền <strong className="text-[#D4AF37]">{formatVnd(qrWithdrawal.netVnd)}</strong> trên app ngân hàng.
                    </span>
                  </label>

                  {!isAlreadyChecked && (
                    <button
                      type="button"
                      disabled={busy || !manualNameConfirmed}
                      onClick={() => void handleConfirmManualVerification(qrWithdrawal)}
                      className="text-[11px] text-[#00D4FF] hover:underline cursor-pointer disabled:opacity-40"
                    >
                      Lưu dấu “Đã đối chiếu thủ công”
                    </button>
                  )}
                  {isAlreadyChecked && (
                    <div className="text-[11px] text-emerald-400 inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Lệnh này đã được lưu dấu đối chiếu tài khoản.
                    </div>
                  )}
                </div>

                {/* Optional Transfer Receipt Screenshot Upload */}
                <div className="space-y-2 pt-1 border-t border-white/8">
                  <div className="text-[11px] font-medium text-[#94A3B8]">
                    Ảnh biên lai chuyển khoản (tùy chọn — hiển thị cho thành viên)
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-[#080B12] hover:border-[#D4AF37]/60 text-xs font-medium text-white cursor-pointer transition-colors">
                      {uploadingReceipt ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4AF37]" />
                      ) : (
                        <Upload className="w-3.5 h-3.5 text-[#D4AF37]" />
                      )}
                      <span>{uploadingReceipt ? 'Đang tải ảnh bill...' : 'Tải ảnh bill'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={handleReceiptFileChange}
                        disabled={uploadingReceipt || busy}
                        className="hidden"
                      />
                    </label>
                    {receiptUrl && (
                      <button
                        type="button"
                        onClick={() => setReceiptUrl('')}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Xóa ảnh
                      </button>
                    )}
                  </div>
                  {receiptUrl && sanitizeExternalUrl(receiptUrl) && (
                    <div className="p-2 rounded-lg bg-[#080B12] border border-white/10 inline-block">
                      <img
                        src={sanitizeExternalUrl(receiptUrl) || undefined}
                        alt="Xem trước biên lai chuyển khoản"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          (e.currentTarget as HTMLImageElement).style.display = 'none';
                        }}
                        className="max-h-32 rounded object-contain"
                      />
                    </div>
                  )}
                  <input
                    type="url"
                    maxLength={500}
                    value={receiptUrl}
                    onChange={(e) => setReceiptUrl(e.target.value)}
                    placeholder="Hoặc dán URL ảnh biên lai https://..."
                    className="w-full px-3 py-1.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white"
                  />
                </div>

                {/* Manual Settlement Actions */}
                <div className="space-y-2.5 pt-1 border-t border-white/8">
                  <input
                    type="text"
                    placeholder="Nhập mã giao dịch ngân hàng (hoặc lý do từ chối)..."
                    value={payRefs[qrWithdrawal.id] || ''}
                    onChange={(e) => setPayRefs((p) => ({ ...p, [qrWithdrawal.id]: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white font-mono"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        await handleWithdrawal(qrWithdrawal.id, 'rejected');
                        setQrWithdrawal(null);
                        setReceiptUrl('');
                      }}
                      className="px-3 py-2 rounded-lg bg-rose-500/15 text-rose-300 border border-rose-500/30 text-xs font-medium hover:bg-rose-500/25 cursor-pointer disabled:opacity-50"
                    >
                      Từ chối & Hoàn
                    </button>
                    <div className="flex items-center gap-2">
                      {qrWithdrawal.status === 'pending' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={async () => {
                            await handleWithdrawal(qrWithdrawal.id, 'approved', {
                              accountVerificationStatus: manualNameConfirmed ? 'manual' : undefined,
                            });
                            setQrWithdrawal((prev) => (prev ? { ...prev, status: 'approved' } : prev));
                          }}
                          className="px-3 py-2 rounded-lg bg-[#00D4FF]/20 text-[#00D4FF] text-xs font-semibold hover:bg-[#00D4FF]/30 cursor-pointer disabled:opacity-50"
                        >
                          Duyệt lệnh
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy || uploadingReceipt || !manualNameConfirmed}
                        onClick={async () => {
                          await handleWithdrawal(qrWithdrawal.id, 'paid', {
                            accountVerificationStatus: manualNameConfirmed ? 'manual' : undefined,
                            receiptUrl: receiptUrl.trim() || undefined,
                          });
                          setQrWithdrawal(null);
                          setReceiptUrl('');
                        }}
                        className="px-4 py-2 rounded-lg bg-emerald-500 text-[#080B12] text-xs font-semibold hover:bg-emerald-400 cursor-pointer disabled:opacity-45"
                      >
                        Xác nhận đã chuyển (Paid)
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* User Detail & Anti-Fraud Modal */}
      {detailUserUid && (() => {
        const u = users.find((x) => x.uid === detailUserUid);
        if (!u) return null;
        const uRole = roles.find((r) => r.uid === u.uid)?.role || 'USER';
        const uWal = wallets.find((w) => w.uid === u.uid);
        const risk = getUserRiskSignals(u.uid);
        const uSessions = sessions.filter((s) => s.userId === u.uid).slice(0, 8);
        const uWithdrawals = withdrawals.filter((w) => w.userId === u.uid).slice(0, 8);
        const uReferrals = referrals
          .filter((r) => r.referrerId === u.uid || r.referredUserId === u.uid)
          .slice(0, 8);

        return (
          <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
            <div className="max-w-3xl w-full max-h-[90vh] overflow-y-auto bg-[#111827] border border-white/12 rounded-xl">
              <div className="sticky top-0 z-10 bg-[#111827] px-6 py-4 border-b border-white/8 flex items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-base font-bold text-white">{u.fullName}</h3>
                    {u.username && (
                      <span className="text-xs font-mono text-[#00D4FF]">@{u.username}</span>
                    )}
                    <span
                      className={`text-xs font-medium ${
                        u.status === 'suspended' ? 'text-rose-400' : 'text-emerald-400'
                      }`}
                    >
                      · {u.status === 'suspended' ? 'Đang khóa' : 'Hoạt động'}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#94A3B8] font-mono mt-0.5">
                    {u.email} ({u.emailVerified ? 'Đã xác minh' : 'Chưa xác minh'}) · UID: {u.uid}
                  </div>
                  <div className="text-[11px] text-[#94A3B8] mt-0.5">
                    SĐT: {u.phone || '—'} · Mã GT: <span className="font-mono text-[#D4AF37]">{u.referralCode || '—'}</span>
                    {u.referredByCode ? ` · Được mời bởi: ${u.referredByCode}` : ''}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setDetailUserUid(null)}
                  className="text-[#94A3B8] hover:text-white cursor-pointer"
                  aria-label="Đóng"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-5 text-xs">
                {/* Account Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-white/8">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void adminSetUserStatus(actor, u.uid, u.status === 'suspended' ? 'active' : 'suspended')
                          .then(loadAll)
                          .catch((err) => showToast(parseFriendlyError(err), 'error'))
                      }
                      className={`px-3 py-1.5 rounded-lg font-medium cursor-pointer ${
                        u.status === 'suspended'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {u.status === 'suspended' ? 'Mở khóa tài khoản' : 'Khóa tài khoản'}
                    </button>
                    {isSuperAdmin && (
                      <select
                        value={uRole}
                        onChange={(e) =>
                          void superAdminSetUserRole(actor, u.uid, u.email, e.target.value as UserRoleType)
                            .then(() => {
                              showToast('Đã cập nhật vai trò người dùng.', 'success');
                              return loadAll();
                            })
                            .catch((err) => showToast(parseFriendlyError(err), 'error'))
                        }
                        className="px-2.5 py-1.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white"
                      >
                        {(['USER', 'SUPPORT', 'MODERATOR', 'FINANCE', 'ADMIN', 'SUPER_ADMIN'] as UserRoleType[]).map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    )}
                  </div>
                  <div className="text-[11px] text-[#94A3B8]">
                    Tham gia: <span className="font-mono text-white">{formatTimestamp(u.createdAt)}</span>
                  </div>
                </div>

                {/* Wallet KPIs */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-lg bg-[#080B12] border border-white/8">
                    <div className="text-[11px] text-[#94A3B8]">Khả dụng</div>
                    <div className="font-mono text-sm font-semibold text-[#D4AF37] tabular-nums mt-0.5">
                      {formatPoints(uWal?.availablePoints || 0)} PT
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#080B12] border border-white/8">
                    <div className="text-[11px] text-[#94A3B8]">Đang khóa</div>
                    <div className="font-mono text-sm font-semibold text-amber-400 tabular-nums mt-0.5">
                      {formatPoints(uWal?.lockedPoints || 0)} PT
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#080B12] border border-white/8">
                    <div className="text-[11px] text-[#94A3B8]">Tích lũy</div>
                    <div className="font-mono text-sm font-semibold text-[#00D4FF] tabular-nums mt-0.5">
                      {formatPoints(uWal?.lifetimeEarned || 0)} PT
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#080B12] border border-white/8">
                    <div className="text-[11px] text-[#94A3B8]">Đã quy đổi</div>
                    <div className="font-mono text-sm font-semibold text-emerald-400 tabular-nums mt-0.5">
                      {formatPoints(uWal?.redeemedPoints || 0)} PT
                    </div>
                  </div>
                </div>

                {/* Inline Ledger Adjustment */}
                {isFinance && (
                  <div className="flex flex-wrap items-center gap-2 p-3 rounded-lg bg-[#080B12] border border-white/8">
                    <span className="text-[11px] text-[#94A3B8] mr-1">Điều chỉnh điểm (Ledger):</span>
                    <input
                      type="number"
                      placeholder="+/- điểm"
                      value={adjDelta[u.uid] || ''}
                      onChange={(e) => setAdjDelta((p) => ({ ...p, [u.uid]: e.target.value }))}
                      className="w-28 px-2.5 py-1.5 rounded bg-[#111827] border border-white/12 text-xs text-white font-mono"
                    />
                    <input
                      type="text"
                      placeholder="Lý do điều chỉnh..."
                      value={adjReason[u.uid] || ''}
                      onChange={(e) => setAdjReason((p) => ({ ...p, [u.uid]: e.target.value }))}
                      className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded bg-[#111827] border border-white/12 text-xs text-white"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void adminAdjustUserPoints(
                          actor,
                          u.uid,
                          Number(adjDelta[u.uid] || 0),
                          adjReason[u.uid] || 'Điều chỉnh thủ công',
                        )
                          .then(() => {
                            showToast('Đã ghi bút toán điều chỉnh vào Ledger.', 'success');
                            setAdjDelta((p) => ({ ...p, [u.uid]: '' }));
                            return loadAll();
                          })
                          .catch((err) => showToast(parseFriendlyError(err), 'error'))
                      }
                      className="px-3 py-1.5 rounded bg-[#D4AF37] text-[#080B12] font-semibold cursor-pointer"
                    >
                      Ghi bút toán
                    </button>
                  </div>
                )}

                {/* Anti-Fraud Signals */}
                <div
                  className={`p-4 rounded-lg border space-y-2 ${
                    risk.isRisky
                      ? 'bg-amber-500/[0.06] border-amber-500/35'
                      : 'bg-emerald-500/[0.05] border-emerald-500/25'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold text-white">
                    <ShieldAlert className={`w-4 h-4 ${risk.isRisky ? 'text-amber-400' : 'text-emerald-400'}`} />
                    <span>Cảnh báo rủi ro & chống gian lận</span>
                  </div>
                  {!risk.isRisky ? (
                    <div className="text-[11px] text-emerald-300">
                      Chưa phát hiện dấu hiệu trùng STK, trùng bằng chứng hoặc báo cáo gian lận đang mở.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-amber-200">
                      <div>STK dùng chung với tài khoản khác: <strong className="text-white">{risk.sharedBanks.length > 0 ? risk.sharedBanks.join(', ') : 'Không'}</strong></div>
                      <div>Phiên trùng nội dung bằng chứng: <strong className="text-white">{risk.duplicateProofCount}</strong></div>
                      <div>Phiên nhiệm vụ bị từ chối: <strong className="text-white">{risk.rejectedCount}</strong></div>
                      <div>Báo cáo gian lận đang mở: <strong className="text-white">{risk.openFraudCount}</strong></div>
                    </div>
                  )}
                </div>

                {/* Recent Task Sessions */}
                <div className="space-y-2">
                  <div className="font-semibold text-white">Phiên nhiệm vụ gần đây ({uSessions.length})</div>
                  {uSessions.length === 0 ? (
                    <div className="text-[11px] text-[#94A3B8]">Chưa có phiên nhiệm vụ nào.</div>
                  ) : (
                    <div className="divide-y divide-white/6 rounded-lg border border-white/8 bg-[#080B12]">
                      {uSessions.map((s) => (
                        <div key={s.sessionId} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-white font-medium truncate">{s.taskTitle}</div>
                            <div className="text-[11px] text-[#94A3B8] font-mono">{s.trackingCode} · {s.proofText || 'Chưa nộp proof'}</div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className={`text-[11px] font-medium ${TASK_SESSION_STATUS_META[s.status].colorClass}`}>
                              {TASK_SESSION_STATUS_META[s.status].label}
                            </div>
                            <div className="text-[11px] font-mono text-[#D4AF37] tabular-nums">{formatPoints(s.rewardPoints)} PT</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Recent Withdrawals */}
                <div className="space-y-2">
                  <div className="font-semibold text-white">Lệnh rút tiền gần đây ({uWithdrawals.length})</div>
                  {uWithdrawals.length === 0 ? (
                    <div className="text-[11px] text-[#94A3B8]">Chưa có yêu cầu rút tiền nào.</div>
                  ) : (
                    <div className="divide-y divide-white/6 rounded-lg border border-white/8 bg-[#080B12]">
                      {uWithdrawals.map((w) => (
                        <div key={w.id} className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <div className="font-mono text-white">{w.id}</div>
                            <div className="text-[11px] text-[#94A3B8]">
                              {w.bankName} · {maskAccountNumber(w.accountNumber)} · {w.accountHolder}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className={`text-[11px] font-medium ${WITHDRAWAL_STATUS_META[w.status].colorClass}`}>
                              {WITHDRAWAL_STATUS_META[w.status].label}
                            </div>
                            <div className="text-[11px] font-mono text-[#D4AF37] tabular-nums">{formatVnd(w.netVnd)}</div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Referrals */}
                <div className="space-y-2">
                  <div className="font-semibold text-white">Liên kết giới thiệu ({uReferrals.length})</div>
                  {uReferrals.length === 0 ? (
                    <div className="text-[11px] text-[#94A3B8]">Chưa có lịch sử giới thiệu liên quan.</div>
                  ) : (
                    <div className="divide-y divide-white/6 rounded-lg border border-white/8 bg-[#080B12]">
                      {uReferrals.map((r) => (
                        <div key={r.id} className="px-3.5 py-2.5 flex items-center justify-between gap-2">
                          <div className="text-[11px] text-[#94A3B8]">
                            {r.referrerId === u.uid ? (
                              <span>Đã mời <strong className="text-white">@{r.referredUsername}</strong></span>
                            ) : (
                              <span>Được mời bởi UID <span className="font-mono text-white">{r.referrerId}</span></span>
                            )}
                          </div>
                          <div className="text-[11px] font-mono text-[#00D4FF]">{r.status}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
