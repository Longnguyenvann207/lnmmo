import React, { useEffect, useState } from 'react';
import { Check, CheckCheck, Send, ShieldAlert, Bell } from 'lucide-react';
import { SupportMessageDoc, SupportTicketDoc } from '../types';
import { useAuth } from '../contexts/AuthContext';
import {
  createSupportTicket,
  getTicketMessages,
  getUserTickets,
  replySupportTicket,
  submitFraudReport,
  updateOwnProfile,
} from '../lib/services';
import { formatPoints, formatTimestamp, normalizeVipLevel, parseFriendlyError, VIP_TIER_META } from '../lib/utils';
import { MEMBERSHIP_TIERS } from '../lib/constants';
import { useToast } from '../components/Toast';
import { VipTierBadge } from '../components/VipTierBadge';

export function NotificationsPage() {
  const {
    notifications,
    unreadNotificationsCount,
    markNotificationAsReadLocal,
    markAllNotificationsRead,
  } = useAuth();
  const { showToast } = useToast();
  const [busyAll, setBusyAll] = useState(false);

  const handleRead = async (id: string) => {
    try {
      await markNotificationAsReadLocal(id);
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    }
  };

  const handleReadAll = async () => {
    setBusyAll(true);
    try {
      await markAllNotificationsRead();
      showToast('Đã đánh dấu tất cả thông báo là đã đọc.', 'success');
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusyAll(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white mb-1">
            Thông báo hệ thống
            {unreadNotificationsCount > 0 && (
              <span className="ml-2.5 text-sm font-mono font-semibold text-[#D4AF37] tabular-nums">
                ({unreadNotificationsCount} chưa đọc)
              </span>
            )}
          </h1>
          <p className="text-sm text-[#94A3B8]">
            Cập nhật trực tiếp biến động điểm thưởng, duyệt nhiệm vụ và thanh toán rút tiền.
          </p>
        </div>

        {unreadNotificationsCount > 0 && (
          <button
            onClick={handleReadAll}
            disabled={busyAll}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#D4AF37]/40 text-[#D4AF37] hover:bg-[#D4AF37]/10 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
          >
            <CheckCheck className="w-4 h-4" />
            {busyAll ? 'Đang cập nhật...' : 'Đánh dấu tất cả đã đọc'}
          </button>
        )}
      </div>

      <div className="bg-[#111827] border border-white/8 rounded-xl divide-y divide-white/6">
        {notifications.length === 0 ? (
          <div className="p-12 text-center text-sm text-[#94A3B8]">
            <Bell className="w-8 h-8 text-[#94A3B8]/40 mx-auto mb-3" />
            Bạn chưa có thông báo nào.
          </div>
        ) : (
          notifications.map((n) => (
            <div key={n.id} className={`p-5 flex items-start justify-between gap-4 transition-opacity ${n.read ? 'opacity-65' : ''}`}>
              <div>
                <div className="text-sm font-semibold text-white mb-1">
                  {!n.read && <span className="text-[#D4AF37] mr-2">Mới ·</span>}
                  {n.title}
                </div>
                <p className="text-xs text-[#94A3B8] leading-relaxed">{n.message}</p>
                <div className="text-[11px] text-[#94A3B8]/70 font-mono mt-1.5">
                  {n.category} · {formatTimestamp(n.createdAt)}
                </div>
              </div>
              {!n.read && (
                <button
                  onClick={() => handleRead(n.id)}
                  className="inline-flex items-center gap-1 text-xs text-[#00D4FF] hover:underline shrink-0 cursor-pointer whitespace-nowrap"
                >
                  <Check className="w-3.5 h-3.5" />
                  Đã đọc
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function SupportPage() {
  const { user, profile } = useAuth();
  const { showToast } = useToast();

  const [tickets, setTickets] = useState<SupportTicketDoc[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [messages, setMessages] = useState<SupportMessageDoc[]>([]);
  const [reply, setReply] = useState('');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState<SupportTicketDoc['category']>('task');
  const [priority, setPriority] = useState<SupportTicketDoc['priority']>('medium');
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);

  const loadTickets = async () => {
    if (!user) return;
    try {
      const list = await getUserTickets(user.uid);
      setTickets(list);
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    }
  };

  useEffect(() => {
    void loadTickets();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    if (!selectedId) {
      setMessages([]);
      return;
    }
    const loadMsgs = async () => {
      try {
        const list = await getTicketMessages(selectedId);
        setMessages(list);
      } catch (err) {
        showToast(parseFriendlyError(err), 'error');
      }
    };
    void loadMsgs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    try {
      const id = await createSupportTicket(
        {
          uid: user.uid,
          email: user.email || '',
          displayName: profile?.fullName || user.displayName || 'Thành viên',
        },
        { subject, category, priority, message: body },
      );
      showToast('Đã tạo ticket hỗ trợ thành công.', 'success');
      setSubject('');
      setBody('');
      await loadTickets();
      setSelectedId(id);
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !selectedId || !reply.trim()) return;
    setBusy(true);
    try {
      await replySupportTicket(
        selectedId,
        {
          uid: user.uid,
          name: profile?.fullName || user.displayName || 'Thành viên',
          role: 'USER',
        },
        reply,
      );
      setReply('');
      const list = await getTicketMessages(selectedId);
      setMessages(list);
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-white mb-1">Trung tâm hỗ trợ & Ticket</h1>
        <p className="text-sm text-[#94A3B8]">Gửi yêu cầu đối soát nhiệm vụ, rút tiền hoặc bảo mật tài khoản.</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleCreate} className="lg:col-span-5 bg-[#111827] border border-white/8 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-base font-semibold text-white">Tạo ticket mới</h2>
          <input
            type="text"
            required
            minLength={4}
            maxLength={140}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Tiêu đề vấn đề..."
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#080B12] border border-white/12 text-sm text-white"
          />
          <div className="grid grid-cols-2 gap-3">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as SupportTicketDoc['category'])}
              className="px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white"
            >
              <option value="task">Nhiệm vụ</option>
              <option value="withdrawal">Rút tiền</option>
              <option value="account">Tài khoản</option>
              <option value="referral">Giới thiệu</option>
              <option value="other">Khác</option>
            </select>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as SupportTicketDoc['priority'])}
              className="px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white"
            >
              <option value="low">Thấp</option>
              <option value="medium">Trung bình</option>
              <option value="high">Cao</option>
            </select>
          </div>
          <textarea
            required
            rows={4}
            maxLength={2000}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Mô tả chi tiết mã phiên, mã lệnh rút hoặc lỗi bạn gặp..."
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#080B12] border border-white/12 text-sm text-white"
          />
          <button
            type="submit"
            disabled={busy}
            className="w-full py-2.5 rounded-lg bg-[#D4AF37] text-[#080B12] text-sm font-semibold cursor-pointer disabled:opacity-50"
          >
            Gửi ticket
          </button>
        </form>

        <div className="lg:col-span-7 bg-[#111827] border border-white/8 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-white/8 flex flex-wrap gap-2">
            {tickets.length === 0 ? (
              <span className="text-xs text-[#94A3B8]">Bạn chưa có ticket hỗ trợ nào.</span>
            ) : (
              tickets.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setSelectedId(t.id)}
                  className={`px-3 py-2 rounded-lg text-xs border text-left transition-colors cursor-pointer ${
                    selectedId === t.id
                      ? 'bg-[#D4AF37]/15 border-[#D4AF37] text-white'
                      : 'bg-[#080B12] border-white/10 text-[#94A3B8] hover:text-white'
                  }`}
                >
                  <div className="font-medium truncate max-w-[200px]">{t.subject}</div>
                  <div className="text-[10px] mt-0.5">{t.status} · {t.category}</div>
                </button>
              ))
            )}
          </div>

          {selectedId ? (
            <div className="p-5 space-y-4">
              <div className="space-y-3 max-h-72 overflow-y-auto">
                {messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-3.5 rounded-lg text-xs ${
                      m.senderRole === 'USER'
                        ? 'bg-[#080B12] border border-white/8'
                        : 'bg-[#00D4FF]/10 border border-[#00D4FF]/30'
                    }`}
                  >
                    <div className="flex justify-between text-[11px] text-[#94A3B8] mb-1">
                      <span className="font-semibold text-white">
                        {m.senderName} ({m.senderRole})
                      </span>
                      <span className="font-mono">{formatTimestamp(m.createdAt)}</span>
                    </div>
                    <p className="text-slate-200 whitespace-pre-line">{m.body}</p>
                  </div>
                ))}
              </div>
              <form onSubmit={handleReply} className="flex gap-2">
                <input
                  type="text"
                  required
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                  placeholder="Nhập tin nhắn phản hồi..."
                  className="flex-1 px-3.5 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#D4AF37] text-[#080B12] text-xs font-semibold cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  Gửi
                </button>
              </form>
            </div>
          ) : (
            <div className="p-10 text-center text-xs text-[#94A3B8]">
              Chọn một ticket phía trên để xem hội thoại.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function ProfilePage() {
  const { user, profile, publicProfile, wallet, role, refreshProfile } = useAuth();
  const { showToast } = useToast();

  const [fullName, setFullName] = useState(profile?.fullName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [fraudTarget, setFraudTarget] = useState('');
  const [fraudReason, setFraudReason] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setFullName(profile?.fullName || '');
    setPhone(profile?.phone || '');
  }, [profile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    try {
      await updateOwnProfile(user.uid, { fullName, phone });
      showToast('Đã cập nhật hồ sơ thành công.', 'success');
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleFraud = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    try {
      await submitFraudReport(user.uid, fraudTarget, fraudReason);
      setFraudTarget('');
      setFraudReason('');
      showToast('Đã gửi báo cáo gian lận cho bộ phận Kiểm duyệt.', 'success');
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8 max-w-3xl">
      <div>
        <h1 className="font-display text-2xl font-bold text-white mb-1">Hồ sơ tài khoản</h1>
        <p className="text-sm text-[#94A3B8]">
          Thông tin email và số điện thoại được bảo mật riêng tư, không hiển thị công khai.
        </p>
      </div>

      {(() => {
        const lifetime = Number(wallet?.lifetimeEarned ?? publicProfile?.lifetimeEarned ?? 0);
        let tierIdx = 0;
        for (let i = MEMBERSHIP_TIERS.length - 1; i >= 0; i--) {
          if (lifetime >= MEMBERSHIP_TIERS[i].minPoints) {
            tierIdx = i;
            break;
          }
        }
        const currentTier = MEMBERSHIP_TIERS[tierIdx];
        const nextTier = MEMBERSHIP_TIERS[tierIdx + 1] || null;
        const vipKey = normalizeVipLevel(currentTier.level);
        const vipMeta = VIP_TIER_META[vipKey];
        const progress = nextTier
          ? Math.min(
              100,
              Math.max(
                0,
                Math.round(((lifetime - currentTier.minPoints) / (nextTier.minPoints - currentTier.minPoints)) * 100),
              ),
            )
          : 100;

        return (
          <div className="bg-[#111827] border border-white/10 rounded-xl p-6 space-y-5">
            <div className="flex flex-wrap items-center gap-5">
              <VipTierBadge level={currentTier.level} size="xl" />
              <div className="flex-1 min-w-[200px] space-y-1.5">
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <span className={`font-display text-xl font-bold ${vipMeta.textClass}`}>
                    VIP {vipMeta.label}
                  </span>
                  <span className="text-xs text-[#94A3B8]">Hạng {vipMeta.viLabel}</span>
                </div>
                <p className="text-xs text-[#94A3B8] leading-relaxed">{currentTier.benefits}</p>
                <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs font-mono pt-1 tabular-nums">
                  <span className="text-white">
                    Tích lũy: <strong className="text-[#D4AF37]">{formatPoints(lifetime)} PT</strong>
                  </span>
                  <span className="text-[#94A3B8]">
                    Hoa hồng tham chiếu: <strong className="text-[#00D4FF]">{currentTier.referralBonusRate}</strong>
                  </span>
                  <span className="text-[#94A3B8]">
                    Nhiệm vụ: <strong className="text-white">{publicProfile?.tasksCompleted || 0}</strong>
                  </span>
                </div>
              </div>
            </div>

            <div className="space-y-1.5 pt-1">
              <div className="h-2 w-full rounded-full bg-white/8 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#D4AF37] to-[#00D4FF] transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] font-mono text-[#94A3B8] tabular-nums">
                <span>Tiến trình: {progress}%</span>
                <span>
                  {nextTier
                    ? `Còn ${formatPoints(Math.max(0, nextTier.minPoints - lifetime))} PT → ${nextTier.displayLabel}`
                    : 'Đã đạt hạng cao nhất (Diamond)'}
                </span>
              </div>
            </div>
          </div>
        );
      })()}

      <form onSubmit={handleSave} className="bg-[#111827] border border-white/8 rounded-xl p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <span className="text-[#94A3B8]">Email</span>
            <div className="font-mono text-white mt-1">{user?.email}</div>
          </div>
          <div>
            <span className="text-[#94A3B8]">Username / Vai trò</span>
            <div className="font-mono text-[#D4AF37] mt-1">
              @{publicProfile?.username || '—'} · {role}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1.5">Họ và tên</label>
            <input
              type="text"
              required
              minLength={2}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#080B12] border border-white/12 text-sm text-white"
            />
          </div>
          <div>
            <label className="block text-xs text-[#94A3B8] mb-1.5">Số điện thoại</label>
            <input
              type="tel"
              maxLength={20}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#080B12] border border-white/12 text-sm text-white"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="submit"
            disabled={busy}
            className="px-5 py-2.5 rounded-lg bg-[#D4AF37] text-[#080B12] text-sm font-semibold cursor-pointer"
          >
            Lưu thay đổi
          </button>
          <button
            type="button"
            onClick={() => void refreshProfile()}
            className="px-4 py-2.5 rounded-lg border border-white/12 text-xs text-[#94A3B8] hover:text-white cursor-pointer"
          >
            Làm mới trạng thái xác minh
          </button>
        </div>
      </form>

      <form onSubmit={handleFraud} className="bg-[#111827] border border-white/8 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2 text-white font-semibold text-sm">
          <ShieldAlert className="w-4 h-4 text-[#D4AF37]" />
          Báo cáo hành vi gian lận
        </div>
        <input
          type="text"
          value={fraudTarget}
          onChange={(e) => setFraudTarget(e.target.value)}
          placeholder="UID hoặc username nghi vấn (tùy chọn)"
          className="w-full px-3.5 py-2.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white"
        />
        <textarea
          required
          minLength={5}
          rows={3}
          value={fraudReason}
          onChange={(e) => setFraudReason(e.target.value)}
          placeholder="Mô tả chi tiết dấu hiệu gian lận..."
          className="w-full px-3.5 py-2.5 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white"
        />
        <button
          type="submit"
          disabled={busy}
          className="px-4 py-2 rounded-lg border border-[#D4AF37]/50 text-[#D4AF37] text-xs font-semibold hover:bg-[#D4AF37]/10 cursor-pointer"
        >
          Gửi báo cáo
        </button>
      </form>
    </div>
  );
}
