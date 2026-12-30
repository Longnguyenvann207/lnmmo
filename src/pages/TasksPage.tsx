import React, { useEffect, useMemo, useState } from 'react';
import { Search, ExternalLink, X, Clock, CheckCircle2, Upload, Loader2, Trash2 } from 'lucide-react';
import { TaskCategory, TaskDoc, TaskSessionDoc } from '../types';
import { useAuth } from '../contexts/AuthContext';
import {
  getActiveTasks,
  getUserTaskSessions,
  startTaskSession,
  submitTaskProof,
  uploadTaskProofImage,
} from '../lib/services';
import { TASK_CATEGORY_LABELS } from '../lib/constants';
import {
  formatPoints,
  formatTimestamp,
  getVietnamDateKey,
  getVietnamDateOnlyFromValue,
  parseFriendlyError,
  sanitizeExternalUrl,
  TASK_SESSION_STATUS_META,
} from '../lib/utils';
import { useToast } from '../components/Toast';

export function TasksPage() {
  const { user } = useAuth();
  const { showToast } = useToast();

  const [tasks, setTasks] = useState<TaskDoc[]>([]);
  const [sessions, setSessions] = useState<TaskSessionDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<'ALL' | TaskCategory>('ALL');
  const [tab, setTab] = useState<'catalog' | 'sessions'>('catalog');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'reward_desc' | 'reward_asc' | 'time_asc' | 'uncompleted_first'>('reward_desc');
  const [onlyUncompleted, setOnlyUncompleted] = useState(false);

  const [selectedTask, setSelectedTask] = useState<TaskDoc | null>(null);
  const [activeSession, setActiveSession] = useState<TaskSessionDoc | null>(null);
  const [proofText, setProofText] = useState('');
  const [proofUrl, setProofUrl] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadData = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const [tList, sList] = await Promise.all([
        getActiveTasks(),
        getUserTaskSessions(user.uid),
      ]);
      setTasks(tList);
      setSessions(sList);
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const todayKey = getVietnamDateKey();

  const taskStatusMap = useMemo(() => {
    const map = new Map<string, TaskSessionDoc>();
    const priority: Record<TaskSessionDoc['status'], number> = {
      in_progress: 4,
      pending_verification: 3,
      completed: 2,
      rejected: 1,
      expired: 0,
    };
    for (const s of sessions) {
      const existing = map.get(s.taskId);
      if (!existing || priority[s.status] > priority[existing.status]) {
        map.set(s.taskId, s);
      }
    }
    return map;
  }, [sessions]);

  const filteredTasks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = tasks.filter((t) => {
      if (category !== 'ALL' && t.category !== category) return false;
      if (q && !t.title.toLowerCase().includes(q) && !t.partnerName.toLowerCase().includes(q)) return false;
      if (onlyUncompleted) {
        const st = taskStatusMap.get(t.id)?.status;
        if (st === 'completed') return false;
      }
      return true;
    });
    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === 'reward_desc') return b.rewardPoints - a.rewardPoints;
      if (sortBy === 'reward_asc') return a.rewardPoints - b.rewardPoints;
      if (sortBy === 'time_asc') return a.estimatedMinutes - b.estimatedMinutes;
      // uncompleted_first
      const aDone = taskStatusMap.get(a.id)?.status === 'completed' ? 1 : 0;
      const bDone = taskStatusMap.get(b.id)?.status === 'completed' ? 1 : 0;
      if (aDone !== bDone) return aDone - bDone;
      return b.rewardPoints - a.rewardPoints;
    });
    return sorted;
  }, [tasks, category, search, onlyUncompleted, sortBy, taskStatusMap]);

  const handleStart = async (task: TaskDoc) => {
    if (!user) return;
    setBusy(true);
    try {
      const s = await startTaskSession(user.uid, task);
      setSessions((prev) => [s, ...prev]);
      setActiveSession(s);
      showToast(`Đã tạo phiên nhiệm vụ với mã tracking ${s.trackingCode}`, 'success');
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleProofFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user || !activeSession) return;
    setUploadingProof(true);
    try {
      const downloadUrl = await uploadTaskProofImage(user.uid, activeSession.sessionId, file);
      setProofUrl(downloadUrl);
      showToast('Đã tải ảnh bằng chứng lên Firebase Storage.', 'success');
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setUploadingProof(false);
    }
  };

  const handleSubmitProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;
    if (proofText.trim().length < 5) {
      showToast('Vui lòng nhập mô tả hoặc mã xác nhận tối thiểu 5 ký tự.', 'error');
      return;
    }
    setBusy(true);
    try {
      await submitTaskProof(activeSession.sessionId, proofText, proofUrl || undefined);
      setSessions((prev) =>
        prev.map((s) =>
          s.sessionId === activeSession.sessionId
            ? { ...s, status: 'pending_verification', proofText, proofUrl }
            : s,
        ),
      );
      showToast('Đã gửi bằng chứng. Nhiệm vụ đang chờ Admin kiểm duyệt thủ công.', 'success');
      setSelectedTask(null);
      setActiveSession(null);
      setProofText('');
      setProofUrl('');
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const categories: Array<{ id: 'ALL' | TaskCategory; label: string }> = [
    { id: 'ALL', label: 'Tất cả' },
    { id: 'LINK', label: 'Vượt link' },
    { id: 'WEBSITE', label: 'Website' },
    { id: 'SOCIAL', label: 'Mạng xã hội' },
    { id: 'SURVEY', label: 'Khảo sát' },
    { id: 'SPECIAL', label: 'Đặc biệt' },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-white mb-1">Hybrid MMO Task Engine</h1>
          <p className="text-sm text-[#94A3B8]">
            Điểm thưởng chỉ ghi nhận sau khi Admin kiểm duyệt thủ công bằng chứng hợp lệ.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-[#111827] border border-white/8 rounded-lg">
          <button
            onClick={() => setTab('catalog')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              tab === 'catalog' ? 'bg-[#D4AF37] text-[#080B12]' : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            Danh sách ({tasks.length})
          </button>
          <button
            onClick={() => setTab('sessions')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
              tab === 'sessions' ? 'bg-[#D4AF37] text-[#080B12]' : 'text-[#94A3B8] hover:text-white'
            }`}
          >
            Lịch sử thực hiện ({sessions.length})
          </button>
        </div>
      </div>

      {tab === 'catalog' ? (
        <>
          <div className="flex flex-col md:flex-row gap-3 md:items-center justify-between">
            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setCategory(cat.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer border ${
                    category === cat.id
                      ? 'bg-white/10 text-white border-[#D4AF37]/60'
                      : 'bg-[#111827] text-[#94A3B8] border-white/8 hover:text-white'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 w-full md:w-auto justify-end">
              <button
                type="button"
                onClick={() => setOnlyUncompleted((v) => !v)}
                className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                  onlyUncompleted
                    ? 'bg-[#00D4FF]/15 text-[#00D4FF] border-[#00D4FF]/50'
                    : 'bg-[#111827] text-[#94A3B8] border-white/10 hover:text-white'
                }`}
              >
                Chưa hoàn thành
              </button>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                className="px-3 py-2 rounded-lg bg-[#111827] border border-white/10 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                aria-label="Sắp xếp nhiệm vụ"
              >
                <option value="reward_desc">Thưởng cao nhất</option>
                <option value="reward_asc">Thưởng thấp nhất</option>
                <option value="time_asc">Nhanh nhất</option>
                <option value="uncompleted_first">Ưu tiên chưa làm</option>
              </select>
              <div className="relative flex-1 sm:flex-initial sm:w-56">
                <Search className="w-4 h-4 text-[#94A3B8] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Tìm nhiệm vụ..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg bg-[#111827] border border-white/10 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-44 bg-[#111827] border border-white/8 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : filteredTasks.length === 0 ? (
            <div className="bg-[#111827] border border-dashed border-white/12 rounded-xl p-12 text-center">
              <p className="text-sm text-[#94A3B8] mb-2">
                Hiện chưa có nhiệm vụ phù hợp trong danh mục này.
              </p>
              <p className="text-xs text-[#94A3B8]/80">
                Quản trị viên có thể tạo nhiệm vụ mới hoặc khởi tạo bộ nhiệm vụ mẫu trong mục Admin Control Panel.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredTasks.map((task) => {
                const remain = Math.max(0, task.quotaTotal - task.quotaUsed);
                const userSession = taskStatusMap.get(task.id);
                const myExisting = sessions.find(
                  (s) => s.taskId === task.id && s.status === 'in_progress',
                );
                const todaySession = sessions.find(
                  (s) =>
                    s.taskId === task.id &&
                    (s.status === 'pending_verification' || s.status === 'completed') &&
                    getVietnamDateOnlyFromValue(s.createdAt) === todayKey,
                );
                const blockedToday = !myExisting && Boolean(todaySession);
                const statusMeta = userSession ? TASK_SESSION_STATUS_META[userSession.status] : null;
                return (
                  <div
                    key={task.id}
                    className={`bg-[#111827] border rounded-xl p-5 flex flex-col justify-between transition-colors ${
                      userSession?.status === 'completed'
                        ? 'border-emerald-500/30 hover:border-emerald-400/50'
                        : 'border-white/8 hover:border-[#D4AF37]/40'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-xs text-[#94A3B8] mb-2.5">
                        <span className="truncate">
                          {TASK_CATEGORY_LABELS[task.category]} · {task.partnerName}
                        </span>
                        {statusMeta && (
                          <span className={`font-medium whitespace-nowrap shrink-0 ${statusMeta.colorClass}`}>
                            {statusMeta.label}
                          </span>
                        )}
                      </div>
                      <h3 className="font-display text-base font-semibold text-white mb-2 leading-snug">
                        {task.title}
                      </h3>
                      <p className="text-xs text-[#94A3B8] line-clamp-2 leading-relaxed mb-4">
                        {task.description}
                      </p>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs text-[#94A3B8] pb-3.5 mb-3.5 border-b border-white/6">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" />
                          ~{task.estimatedMinutes} phút
                        </span>
                        <span className="font-mono tabular-nums">Còn {remain}/{task.quotaTotal}</span>
                      </div>
                      <div className="flex items-center justify-between gap-3">
                        <div className="font-mono text-lg font-bold text-[#D4AF37] tabular-nums">
                          +{formatPoints(task.rewardPoints)} PT
                        </div>
                        <button
                          onClick={() => {
                            setSelectedTask(task);
                            setActiveSession(myExisting || null);
                            setProofText('');
                            setProofUrl('');
                          }}
                          disabled={task.status !== 'active' || remain === 0 || blockedToday}
                          className="px-4 py-2 rounded-lg bg-[#D4AF37] text-[#080B12] text-xs font-semibold hover:bg-[#E5C158] transition-colors cursor-pointer disabled:opacity-40 whitespace-nowrap"
                        >
                          {myExisting
                            ? 'Tiếp tục'
                            : todaySession?.status === 'pending_verification'
                              ? 'Đợi duyệt hôm nay'
                              : todaySession?.status === 'completed'
                                ? 'Đã xong hôm nay'
                                : userSession?.status === 'completed'
                                  ? 'Làm lại'
                                  : task.status === 'active'
                                    ? 'Xem & thực hiện'
                                    : 'Tạm dừng'}
                        </button>
                      </div>
                      {blockedToday && (
                        <div className="text-[11px] text-[#94A3B8] mt-2 text-right">
                          Giới hạn 1 lượt / ngày (làm lại vào 00:00 GMT+7)
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      ) : (
        <div className="bg-[#111827] border border-white/8 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-white/8 text-xs text-[#94A3B8]">
                <th className="py-3 px-5 font-medium">Nhiệm vụ</th>
                <th className="py-3 px-5 font-medium">Mã Tracking</th>
                <th className="py-3 px-5 font-medium">Bằng chứng đã gửi</th>
                <th className="py-3 px-5 font-medium">Trạng thái</th>
                <th className="py-3 px-5 font-medium text-right">Điểm thưởng</th>
                <th className="py-3 px-5 font-medium text-right">Cập nhật</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/6">
              {sessions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 px-5 text-center text-[#94A3B8]">
                    Bạn chưa tham gia nhiệm vụ nào.
                  </td>
                </tr>
              ) : (
                sessions.map((s) => {
                  const meta = TASK_SESSION_STATUS_META[s.status];
                  const safeProofUrl = s.proofUrl ? sanitizeExternalUrl(s.proofUrl) : null;
                  return (
                    <tr key={s.sessionId} className="hover:bg-white/[0.02]">
                      <td className="py-3.5 px-5 font-medium text-white max-w-xs truncate">
                        {s.taskTitle}
                        {s.reviewNote && (
                          <div className="text-[11px] text-[#94A3B8] font-normal mt-0.5 whitespace-normal">
                            Ghi chú: {s.reviewNote}
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-5 font-mono text-xs text-[#00D4FF] whitespace-nowrap">{s.trackingCode}</td>
                      <td className="py-3.5 px-5 text-xs text-[#94A3B8] max-w-xs">
                        {s.proofText || safeProofUrl ? (
                          <div className="space-y-1.5">
                            {s.proofText && (
                              <div className="line-clamp-2 text-slate-300">{s.proofText}</div>
                            )}
                            {safeProofUrl && (
                              <a
                                href={safeProofUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 text-[11px] text-[#00D4FF] hover:underline"
                              >
                                <img
                                  src={safeProofUrl}
                                  alt="Ảnh bằng chứng đã gửi"
                                  referrerPolicy="no-referrer"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                                  }}
                                  className="w-8 h-8 rounded object-cover border border-white/15 bg-[#080B12] shrink-0"
                                />
                                <span className="inline-flex items-center gap-1">
                                  Xem ảnh
                                  <ExternalLink className="w-3 h-3" />
                                </span>
                              </a>
                            )}
                          </div>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className={`py-3.5 px-5 text-xs font-medium whitespace-nowrap ${meta.colorClass}`}>
                        {meta.label}
                      </td>
                      <td className="py-3.5 px-5 text-right font-mono tabular-nums text-white whitespace-nowrap">
                        {formatPoints(s.rewardPoints)} PT
                      </td>
                      <td className="py-3.5 px-5 text-right text-xs text-[#94A3B8] font-mono tabular-nums whitespace-nowrap">
                        {formatTimestamp(s.updatedAt)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* Task Detail & Proof Modal */}
      {selectedTask && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-[#111827] border border-white/12 rounded-xl overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-6 py-4 border-b border-white/8 flex items-center justify-between gap-4">
              <div>
                <div className="text-xs text-[#94A3B8]">
                  {TASK_CATEGORY_LABELS[selectedTask.category]} · {selectedTask.partnerName} · Duyệt thủ công
                </div>
                <h2 className="font-display text-base font-bold text-white mt-0.5">
                  {selectedTask.title}
                </h2>
              </div>
              <button
                onClick={() => {
                  setSelectedTask(null);
                  setActiveSession(null);
                }}
                className="text-[#94A3B8] hover:text-white cursor-pointer"
                aria-label="Đóng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5 text-sm">
              <div className="flex items-center justify-between p-3.5 rounded-lg bg-[#080B12] border border-white/8">
                <span className="text-xs text-[#94A3B8]">Phần thưởng sau xác minh</span>
                <span className="font-mono text-lg font-bold text-[#D4AF37] tabular-nums">
                  +{formatPoints(selectedTask.rewardPoints)} LN POINT
                </span>
              </div>

              <div>
                <div className="text-xs font-medium text-white mb-1.5">Hướng dẫn thực hiện</div>
                <p className="text-xs text-[#94A3B8] whitespace-pre-line leading-relaxed">
                  {selectedTask.instructions}
                </p>
              </div>

              <div>
                <div className="text-xs font-medium text-white mb-1.5">Điều kiện hợp lệ</div>
                <p className="text-xs text-[#94A3B8] leading-relaxed">{selectedTask.conditions}</p>
              </div>

              {!activeSession ? (() => {
                const blockedInModal = sessions.some(
                  (s) =>
                    s.taskId === selectedTask.id &&
                    (s.status === 'pending_verification' || s.status === 'completed') &&
                    getVietnamDateOnlyFromValue(s.createdAt) === todayKey,
                );
                return (
                  <div className="space-y-2">
                    <button
                      onClick={() => handleStart(selectedTask)}
                      disabled={busy || blockedInModal}
                      className="w-full py-2.5 rounded-lg bg-[#D4AF37] text-[#080B12] text-sm font-semibold hover:bg-[#E5C158] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {busy
                        ? 'Đang khởi tạo phiên...'
                        : blockedInModal
                          ? 'Đã thực hiện hôm nay (tối đa 1 lượt / ngày)'
                          : 'Bắt đầu nhiệm vụ & nhận mã Tracking'}
                    </button>
                    {blockedInModal && (
                      <p className="text-[11px] text-[#94A3B8] text-center">
                        Bạn có thể thực hiện lại nhiệm vụ này sau 00:00 (GMT+7).
                      </p>
                    )}
                  </div>
                );
              })() : (
                <form onSubmit={handleSubmitProof} className="space-y-4 pt-4 border-t border-white/8">
                  <div className="p-3 rounded-lg bg-[#00D4FF]/10 border border-[#00D4FF]/30 text-xs flex items-center justify-between">
                    <span className="text-[#00D4FF]">Mã tracking phiên:</span>
                    <span className="font-mono font-semibold text-white">{activeSession.trackingCode}</span>
                  </div>

                  {sanitizeExternalUrl(selectedTask.targetUrl) && (
                    <a
                      href={sanitizeExternalUrl(selectedTask.targetUrl) || '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 text-xs font-medium text-[#D4AF37] hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Mở liên kết nhiệm vụ đối tác
                    </a>
                  )}

                  <div>
                    <label className="block text-xs text-[#94A3B8] mb-1.5">
                      Bằng chứng / Mã xác nhận đối tác (bắt buộc)
                    </label>
                    <textarea
                      required
                      rows={3}
                      maxLength={800}
                      value={proofText}
                      onChange={(e) => setProofText(e.target.value)}
                      placeholder="Nhập username, mã hoàn tất khảo sát hoặc nội dung xác minh..."
                      className="w-full px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <div className="space-y-2.5">
                    <label className="block text-xs text-[#94A3B8]">
                      Ảnh chụp màn hình bằng chứng (tùy chọn, PNG/JPG/WEBP ≤ 5MB)
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-white/15 bg-[#080B12] hover:border-[#D4AF37]/60 text-xs font-medium text-white cursor-pointer transition-colors">
                        {uploadingProof ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4AF37]" />
                        ) : (
                          <Upload className="w-3.5 h-3.5 text-[#D4AF37]" />
                        )}
                        <span>{uploadingProof ? 'Đang tải ảnh...' : 'Tải ảnh lên Storage'}</span>
                        <input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          onChange={handleProofFileChange}
                          disabled={uploadingProof || busy}
                          className="hidden"
                        />
                      </label>
                      {proofUrl && (
                        <button
                          type="button"
                          onClick={() => setProofUrl('')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Xóa ảnh
                        </button>
                      )}
                    </div>
                    {proofUrl && sanitizeExternalUrl(proofUrl) && (
                      <div className="p-2 rounded-lg bg-[#080B12] border border-white/10 inline-block">
                        <img
                          src={sanitizeExternalUrl(proofUrl) || undefined}
                          alt="Xem trước ảnh bằng chứng"
                          referrerPolicy="no-referrer"
                          className="max-h-36 rounded object-contain"
                        />
                      </div>
                    )}
                    <input
                      type="url"
                      maxLength={500}
                      value={proofUrl}
                      onChange={(e) => setProofUrl(e.target.value)}
                      placeholder="Hoặc dán liên kết ảnh bằng chứng https://..."
                      className="w-full px-3 py-2 rounded-lg bg-[#080B12] border border-white/12 text-xs text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy || uploadingProof}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#D4AF37] text-[#080B12] text-sm font-semibold hover:bg-[#E5C158] transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {busy ? 'Đang gửi...' : 'Gửi xác minh hoàn thành'}
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
