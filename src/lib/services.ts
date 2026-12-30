import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  deleteDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage';
import { db, storage, OperationType, handleFirestoreError } from './firebase';
import {
  AdminLogDoc,
  AnnouncementDoc,
  BankAccountDoc,
  DailyCheckinDoc,
  FraudReportDoc,
  NotificationDoc,
  PublicProfile,
  ReferralDoc,
  SupportMessageDoc,
  SupportTicketDoc,
  SystemSettingsDoc,
  TaskDoc,
  TaskSessionDoc,
  UserPrivateProfile,
  UserRoleDoc,
  UserRoleType,
  WalletDoc,
  WalletLedgerEntry,
  WithdrawalDoc,
} from '../types';
import {
  computeLevel,
  getCheckinRewardForStreak,
  getPreviousDateKey,
  getVietnamDateKey,
  getVietnamDateOnlyFromValue,
  safeId,
  sanitizeExternalUrl,
} from './utils';

function writeAuditInTx(
  tx: Parameters<Parameters<typeof runTransaction>[1]>[0],
  actor: { uid: string; email: string; role: string },
  action: string,
  targetType: string,
  targetId: string,
  summary: string,
) {
  const id = safeId('log');
  tx.set(doc(db, 'admin_logs', id), {
    id,
    actorId: actor.uid,
    actorEmail: actor.email || '',
    actorRole: actor.role,
    action: action.slice(0, 80),
    targetType: targetType.slice(0, 60),
    targetId: targetId.slice(0, 128),
    summary: summary.slice(0, 400),
    createdAt: serverTimestamp(),
  });
}

async function writeAuditDirect(
  actor: { uid: string; email: string; role: string },
  action: string,
  targetType: string,
  targetId: string,
  summary: string,
) {
  const id = safeId('log');
  await setDoc(doc(db, 'admin_logs', id), {
    id,
    actorId: actor.uid,
    actorEmail: actor.email || '',
    actorRole: actor.role,
    action: action.slice(0, 80),
    targetType: targetType.slice(0, 60),
    targetId: targetId.slice(0, 128),
    summary: summary.slice(0, 400),
    createdAt: serverTimestamp(),
  });
}

// ---------- Daily Check-in (Atomic, Once per Day in Asia/Ho_Chi_Minh) ----------
export async function performDailyCheckin(
  uid: string,
  settings: SystemSettingsDoc,
): Promise<{ dateKey: string; streakDay: number; rewardPoints: number }> {
  const dateKey = getVietnamDateKey();
  const prevDateKey = getPreviousDateKey(dateKey);
  const checkinId = `${uid}_${dateKey}`;
  const prevId = `${uid}_${prevDateKey}`;

  const result = await runTransaction(db, async (tx) => {
    const todayRef = doc(db, 'daily_checkins', checkinId);
    const prevRef = doc(db, 'daily_checkins', prevId);
    const walletRef = doc(db, 'wallets', uid);
    const pubRef = doc(db, 'public_profiles', uid);

    const [todaySnap, prevSnap, walletSnap, pubSnap] = await Promise.all([
      tx.get(todayRef),
      tx.get(prevRef),
      tx.get(walletRef),
      tx.get(pubRef),
    ]);

    if (todaySnap.exists()) {
      throw new Error('Hôm nay bạn đã điểm danh rồi. Hãy quay lại vào ngày mai.');
    }
    if (!walletSnap.exists()) {
      throw new Error('Ví LN POINT chưa sẵn sàng.');
    }

    const prevStreak = prevSnap.exists() ? Number(prevSnap.data().streakDay || 0) : 0;
    const streakDay = prevStreak + 1;
    const rewardPoints = Math.min(2500, getCheckinRewardForStreak(streakDay, settings.checkinRewards));
    const wallet = walletSnap.data() as WalletDoc;
    const before = Number(wallet.availablePoints || 0);
    const after = before + rewardPoints;
    const newLifetime = Number(wallet.lifetimeEarned || 0) + rewardPoints;

    tx.set(todayRef, {
      id: checkinId,
      userId: uid,
      dateKey,
      streakDay,
      rewardPoints,
      timezone: 'Asia/Ho_Chi_Minh',
      createdAt: serverTimestamp(),
    });

    tx.update(walletRef, {
      availablePoints: after,
      lifetimeEarned: newLifetime,
      updatedAt: serverTimestamp(),
    });

    if (pubSnap.exists()) {
      const pub = pubSnap.data() as PublicProfile;
      const pubLifetime = Number(pub.lifetimeEarned || 0) + rewardPoints;
      tx.update(pubRef, {
        lifetimeEarned: pubLifetime,
        level: computeLevel(pubLifetime),
        updatedAt: serverTimestamp(),
      });
    }

    const txId = `tx_ci_${dateKey.replace(/-/g, '')}_${uid.slice(0, 10)}`;
    tx.set(doc(db, 'wallet_ledger', txId), {
      txId,
      userId: uid,
      type: 'CHECKIN_REWARD',
      amount: rewardPoints,
      balanceBefore: before,
      balanceAfter: after,
      referenceId: checkinId,
      description: `Thưởng điểm danh ngày ${dateKey} (Chuỗi ${streakDay} ngày)`,
      status: 'completed',
      createdAt: serverTimestamp(),
    });

    const nId = safeId('notif');
    tx.set(doc(db, 'notifications', nId), {
      id: nId,
      userId: uid,
      title: 'Điểm danh thành công',
      message: `Bạn nhận được +${rewardPoints.toLocaleString('vi-VN')} LN POINT (chuỗi ${streakDay} ngày liên tiếp).`,
      category: 'reward',
      read: false,
      createdAt: serverTimestamp(),
    });

    return { dateKey, streakDay, rewardPoints };
  });

  return result;
}

export async function getUserCheckins(uid: string): Promise<DailyCheckinDoc[]> {
  try {
    const q = query(
      collection(db, 'daily_checkins'),
      where('userId', '==', uid),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as DailyCheckinDoc)
      .sort((a, b) => (b.dateKey > a.dateKey ? 1 : -1));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'daily_checkins');
  }
}

// ---------- Ledger ----------
export async function getUserLedger(uid: string, maxRows = 50): Promise<WalletLedgerEntry[]> {
  try {
    const q = query(
      collection(db, 'wallet_ledger'),
      where('userId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(maxRows),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as WalletLedgerEntry);
  } catch (err) {
    // Graceful fallback if composite index is still building
    try {
      const q2 = query(collection(db, 'wallet_ledger'), where('userId', '==', uid), limit(maxRows));
      const snap2 = await getDocs(q2);
      return snap2.docs.map((d) => d.data() as WalletLedgerEntry);
    } catch (inner) {
      handleFirestoreError(inner, OperationType.LIST, 'wallet_ledger');
    }
  }
}

// ---------- Tasks & Sessions ----------
export async function getActiveTasks(): Promise<TaskDoc[]> {
  try {
    const q = query(
      collection(db, 'tasks'),
      where('status', 'in', ['active', 'paused', 'expired']),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as TaskDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'tasks');
  }
}

export async function getUserTaskSessions(uid: string): Promise<TaskSessionDoc[]> {
  try {
    const q = query(
      collection(db, 'task_sessions'),
      where('userId', '==', uid),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as TaskSessionDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'task_sessions');
  }
}

export async function startTaskSession(uid: string, task: TaskDoc): Promise<TaskSessionDoc> {
  if (task.status !== 'active') {
    throw new Error('Nhiệm vụ hiện đang tạm dừng hoặc đã hết hạn.');
  }
  const existingSessions = await getUserTaskSessions(uid);
  const todayKey = getVietnamDateKey();
  const hasInProgress = existingSessions.some(
    (s) => s.taskId === task.id && s.status === 'in_progress',
  );
  if (hasInProgress) {
    throw new Error('Bạn đang có một phiên thực hiện nhiệm vụ này chưa gửi bằng chứng. Vui lòng tiếp tục phiên hiện tại.');
  }
  const hasActiveOrDoneToday = existingSessions.some(
    (s) =>
      s.taskId === task.id &&
      (s.status === 'pending_verification' || s.status === 'completed') &&
      getVietnamDateOnlyFromValue(s.createdAt) === todayKey,
  );
  if (hasActiveOrDoneToday) {
    throw new Error('Mỗi nhiệm vụ chỉ được thực hiện tối đa 1 lượt mỗi ngày (đặt lại vào 00:00 GMT+7).');
  }
  const sessionId = safeId('ts');
  const trackingCode = `LN-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
  const payload = {
    sessionId,
    taskId: task.id,
    taskTitle: task.title.slice(0, 140),
    taskCategory: task.category,
    userId: uid,
    rewardPoints: task.rewardPoints,
    trackingCode,
    status: 'in_progress' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'task_sessions', sessionId), payload);
    return { ...payload, createdAt: new Date(), updatedAt: new Date() };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `task_sessions/${sessionId}`);
  }
}

export async function submitTaskProof(
  sessionId: string,
  proofText: string,
  proofUrl?: string,
): Promise<void> {
  const cleanUrl = proofUrl ? sanitizeExternalUrl(proofUrl) : null;
  if (proofUrl && !cleanUrl) {
    throw new Error('Đường dẫn bằng chứng không hợp lệ (chỉ chấp nhận http/https).');
  }
  const updates: Record<string, unknown> = {
    status: 'pending_verification',
    proofText: proofText.trim().slice(0, 800),
    updatedAt: serverTimestamp(),
  };
  if (cleanUrl) updates.proofUrl = cleanUrl.slice(0, 500);
  try {
    await updateDoc(doc(db, 'task_sessions', sessionId), updates);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `task_sessions/${sessionId}`);
  }
}

export async function reviewTaskSession(
  actor: { uid: string; email: string; role: string },
  sessionId: string,
  approved: boolean,
  reviewNote: string,
): Promise<void> {
  await runTransaction(db, async (tx) => {
    const sRef = doc(db, 'task_sessions', sessionId);
    const sSnap = await tx.get(sRef);
    if (!sSnap.exists()) throw new Error('Không tìm thấy phiên nhiệm vụ.');
    const session = sSnap.data() as TaskSessionDoc;
    if (session.status === 'completed' || session.status === 'rejected') {
      throw new Error('Phiên nhiệm vụ này đã được xử lý trước đó.');
    }

    if (!approved) {
      tx.update(sRef, {
        status: 'rejected',
        reviewNote: reviewNote.trim().slice(0, 400),
        reviewedBy: actor.uid,
        updatedAt: serverTimestamp(),
      });
      const nId = safeId('notif');
      tx.set(doc(db, 'notifications', nId), {
        id: nId,
        userId: session.userId,
        title: 'Nhiệm vụ chưa được duyệt',
        message: `${session.taskTitle}: ${reviewNote || 'Bằng chứng chưa đạt yêu cầu.'}`.slice(0, 480),
        category: 'task',
        read: false,
        createdAt: serverTimestamp(),
      });
      writeAuditInTx(tx, actor, 'REJECT_TASK_SESSION', 'task_sessions', sessionId, `Từ chối phiên ${sessionId} (${session.taskTitle})`);
      return;
    }

    const txId = `tx_task_${sessionId}`;
    const ledgerRef = doc(db, 'wallet_ledger', txId);
    const walletRef = doc(db, 'wallets', session.userId);
    const pubRef = doc(db, 'public_profiles', session.userId);
    const taskRef = doc(db, 'tasks', session.taskId);
    const referralRef = doc(db, 'referrals', `ref_${session.userId}`);

    const [lSnap, wSnap, pubSnap, tSnap, rSnap] = await Promise.all([
      tx.get(ledgerRef),
      tx.get(walletRef),
      tx.get(pubRef),
      tx.get(taskRef),
      tx.get(referralRef),
    ]);

    if (lSnap.exists()) {
      throw new Error('Giao dịch thưởng cho phiên này đã tồn tại (chống cộng trùng).');
    }
    if (!wSnap.exists()) {
      throw new Error('Không tìm thấy ví người dùng.');
    }

    const wallet = wSnap.data() as WalletDoc;
    const before = Number(wallet.availablePoints || 0);
    const after = before + session.rewardPoints;
    const newLifetime = Number(wallet.lifetimeEarned || 0) + session.rewardPoints;

    tx.update(sRef, {
      status: 'completed',
      reviewNote: reviewNote.trim().slice(0, 400),
      reviewedBy: actor.uid,
      updatedAt: serverTimestamp(),
    });

    tx.update(walletRef, {
      availablePoints: after,
      lifetimeEarned: newLifetime,
      updatedAt: serverTimestamp(),
    });

    tx.set(ledgerRef, {
      txId,
      userId: session.userId,
      type: 'TASK_REWARD',
      amount: session.rewardPoints,
      balanceBefore: before,
      balanceAfter: after,
      referenceId: sessionId,
      description: `Thưởng hoàn thành nhiệm vụ: ${session.taskTitle}`.slice(0, 290),
      status: 'completed',
      createdAt: serverTimestamp(),
    });

    if (pubSnap.exists()) {
      const pub = pubSnap.data() as PublicProfile;
      const pLife = Number(pub.lifetimeEarned || 0) + session.rewardPoints;
      tx.update(pubRef, {
        lifetimeEarned: pLife,
        tasksCompleted: Number(pub.tasksCompleted || 0) + 1,
        level: computeLevel(pLife),
        updatedAt: serverTimestamp(),
      });
    }

    if (tSnap.exists()) {
      const task = tSnap.data() as TaskDoc;
      tx.update(taskRef, {
        quotaUsed: Number(task.quotaUsed || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    }

    if (rSnap.exists()) {
      const refDoc = rSnap.data() as ReferralDoc;
      if (refDoc.status === 'registered') {
        tx.update(referralRef, {
          status: 'qualified',
          updatedAt: serverTimestamp(),
        });
        const rnId = safeId('notif');
        tx.set(doc(db, 'notifications', rnId), {
          id: rnId,
          userId: refDoc.referrerId,
          title: 'Người được giới thiệu đủ điều kiện',
          message: `Thành viên @${refDoc.referredUsername} đã hoàn thành nhiệm vụ đầu tiên. Bản ghi giới thiệu đã chuyển sang Đủ điều kiện nhận hoa hồng.`.slice(0, 480),
          category: 'referral',
          read: false,
          createdAt: serverTimestamp(),
        });
      }
    }

    const nId = safeId('notif');
    tx.set(doc(db, 'notifications', nId), {
      id: nId,
      userId: session.userId,
      title: 'Nhiệm vụ được phê duyệt',
      message: `Bạn nhận được +${session.rewardPoints.toLocaleString('vi-VN')} LN POINT từ "${session.taskTitle}".`.slice(0, 480),
      category: 'reward',
      read: false,
      createdAt: serverTimestamp(),
    });

    writeAuditInTx(
      tx,
      actor,
      'APPROVE_TASK_SESSION',
      'task_sessions',
      sessionId,
      `Duyệt +${session.rewardPoints} LN POINT cho ${session.userId}${rSnap.exists() && (rSnap.data() as ReferralDoc).status === 'registered' ? ' (auto-qualified referral)' : ''}`,
    );
  });
}

// ---------- Bank Accounts ----------
export async function getUserBankAccounts(uid: string): Promise<BankAccountDoc[]> {
  try {
    const q = query(collection(db, 'bank_accounts'), where('userId', '==', uid), limit(10));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as BankAccountDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'bank_accounts');
  }
}

export async function addBankAccount(
  uid: string,
  payload: { bankName: string; accountNumber: string; accountHolder: string; isDefault: boolean },
): Promise<void> {
  const digits = payload.accountNumber.replace(/\D/g, '');
  if (digits.length < 6 || digits.length > 30) {
    throw new Error('Số tài khoản chỉ gồm chữ số (6–30 ký tự).');
  }
  const id = safeId('bank');
  try {
    await setDoc(doc(db, 'bank_accounts', id), {
      id,
      userId: uid,
      bankName: payload.bankName.trim().slice(0, 80),
      accountNumber: digits,
      accountHolder: payload.accountHolder.trim().toUpperCase().slice(0, 100),
      isDefault: payload.isDefault,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `bank_accounts/${id}`);
  }
}

export async function removeBankAccount(accountId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'bank_accounts', accountId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `bank_accounts/${accountId}`);
  }
}

// ---------- Proof Image Upload (Firebase Storage) ----------
export async function uploadTaskProofImage(
  uid: string,
  sessionId: string,
  file: File,
): Promise<string> {
  const allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  if (!allowedTypes.includes(file.type)) {
    throw new Error('Chỉ chấp nhận ảnh định dạng PNG, JPG, WEBP hoặc GIF.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Kích thước ảnh bằng chứng tối đa 5MB.');
  }
  const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  const safePath = `proofs/${uid}/${sessionId}_${Date.now()}.${ext}`;
  const fileRef = storageRef(storage, safePath);
  await uploadBytes(fileRef, file, { contentType: file.type });
  return getDownloadURL(fileRef);
}

export async function uploadWithdrawalReceiptImage(
  staffUid: string,
  withdrawalId: string,
  file: File,
): Promise<string> {
  const allowedTypes = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
  if (!allowedTypes.includes(file.type)) {
    throw new Error('Chỉ chấp nhận ảnh biên lai định dạng PNG, JPG, WEBP hoặc GIF.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Kích thước ảnh biên lai tối đa 5MB.');
  }
  const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'png';
  // Upload under the staff UID's proofs folder so it works immediately with deployed owner-scoped Storage rules
  const safePath = `proofs/${staffUid}/receipt_${withdrawalId}_${Date.now()}.${ext}`;
  const fileRef = storageRef(storage, safePath);
  await uploadBytes(fileRef, file, { contentType: file.type });
  return getDownloadURL(fileRef);
}

// ---------- Withdrawals (Atomic Lock, Cancel/Refund, Finance Flow) ----------
export async function getUserWithdrawals(uid: string): Promise<WithdrawalDoc[]> {
  try {
    const q = query(collection(db, 'withdrawal_requests'), where('userId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as WithdrawalDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'withdrawal_requests');
  }
}

export function computeTodayWithdrawnPoints(withdrawals: WithdrawalDoc[]): number {
  const todayKey = getVietnamDateKey();
  return withdrawals
    .filter((wd) => {
      if (wd.status === 'rejected' || wd.status === 'cancelled') return false;
      const d =
        wd.createdAt && typeof wd.createdAt === 'object' && 'toDate' in wd.createdAt
          ? (wd.createdAt as { toDate: () => Date }).toDate()
          : wd.createdAt instanceof Date
            ? wd.createdAt
            : null;
      if (!d) return false;
      return getVietnamDateKey(d) === todayKey;
    })
    .reduce((sum, wd) => sum + Number(wd.pointsRequested || 0), 0);
}

export async function createWithdrawalRequest(
  uid: string,
  userEmail: string,
  settings: SystemSettingsDoc,
  input: {
    pointsRequested: number;
    bankName: string;
    accountNumber: string;
    accountHolder: string;
    note?: string;
    emailVerified?: boolean;
  },
): Promise<string> {
  if (settings.requireVerifiedEmailForWithdrawal !== false && !input.emailVerified) {
    throw new Error('Bạn cần xác minh địa chỉ email trước khi tạo yêu cầu rút tiền VNĐ.');
  }

  const pts = Math.floor(Number(input.pointsRequested));
  if (!Number.isFinite(pts) || pts < settings.minWithdrawalPoints || pts > settings.maxWithdrawalPoints) {
    throw new Error(
      `Số điểm quy đổi phải từ ${settings.minWithdrawalPoints.toLocaleString('vi-VN')} đến ${settings.maxWithdrawalPoints.toLocaleString('vi-VN')} LN POINT.`,
    );
  }
  const digits = input.accountNumber.replace(/\D/g, '');
  if (digits.length < 6 || digits.length > 30) {
    throw new Error('Số tài khoản ngân hàng không hợp lệ.');
  }

  // Enforce daily withdrawal cap in Asia/Ho_Chi_Minh timezone
  const dailyLimit = Number(settings.dailyWithdrawalLimitPoints || 2000000);
  const existingWithdrawals = await getUserWithdrawals(uid);
  const usedToday = computeTodayWithdrawnPoints(existingWithdrawals);
  if (usedToday + pts > dailyLimit) {
    const remain = Math.max(0, dailyLimit - usedToday);
    throw new Error(
      `Vượt hạn mức rút trong ngày (${dailyLimit.toLocaleString('vi-VN')} PT). Hạn mức còn lại hôm nay: ${remain.toLocaleString('vi-VN')} PT.`,
    );
  }

  const withdrawalId = safeId('wd');
  const rate = settings.pointsPerVnd;
  const grossVnd = Math.floor(pts / rate);
  const feeVnd = Math.floor(grossVnd * (settings.withdrawalFeePercent / 100)) + (settings.withdrawalFixedFeeVnd || 0);
  const netVnd = grossVnd - feeVnd;
  if (netVnd <= 0) {
    throw new Error('Số tiền thực nhận sau phí phải lớn hơn 0 VNĐ.');
  }

  await runTransaction(db, async (tx) => {
    const walletRef = doc(db, 'wallets', uid);
    const wSnap = await tx.get(walletRef);
    if (!wSnap.exists()) throw new Error('Không tìm thấy ví người dùng.');
    const wallet = wSnap.data() as WalletDoc;
    const before = Number(wallet.availablePoints || 0);
    if (before < pts) {
      throw new Error('Số dư khả dụng không đủ để thực hiện yêu cầu rút tiền này.');
    }

    const wdData: Record<string, unknown> = {
      id: withdrawalId,
      userId: uid,
      userEmail: userEmail.slice(0, 160),
      pointsRequested: pts,
      rateSnapshotPointsPerVnd: rate,
      grossVnd,
      feeVnd,
      netVnd,
      bankName: input.bankName.trim().slice(0, 80),
      accountNumber: digits,
      accountHolder: input.accountHolder.trim().toUpperCase().slice(0, 100),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.note && input.note.trim()) wdData.note = input.note.trim().slice(0, 400);

    tx.set(doc(db, 'withdrawal_requests', withdrawalId), wdData);
    tx.update(walletRef, {
      availablePoints: before - pts,
      lockedPoints: Number(wallet.lockedPoints || 0) + pts,
      updatedAt: serverTimestamp(),
    });
    const txId = `tx_lock_${withdrawalId}`;
    tx.set(doc(db, 'wallet_ledger', txId), {
      txId,
      userId: uid,
      type: 'WITHDRAWAL_LOCK',
      amount: -pts,
      balanceBefore: before,
      balanceAfter: before - pts,
      referenceId: withdrawalId,
      description: `Khóa điểm cho yêu cầu rút ${netVnd.toLocaleString('vi-VN')} VNĐ`.slice(0, 290),
      status: 'completed',
      createdAt: serverTimestamp(),
    });
  });

  return withdrawalId;
}

export async function cancelOwnWithdrawal(uid: string, withdrawalId: string): Promise<void> {
  await runTransaction(db, async (tx) => {
    const wdRef = doc(db, 'withdrawal_requests', withdrawalId);
    const walletRef = doc(db, 'wallets', uid);
    const [wdSnap, wSnap] = await Promise.all([tx.get(wdRef), tx.get(walletRef)]);
    if (!wdSnap.exists()) throw new Error('Không tìm thấy yêu cầu rút tiền.');
    const wd = wdSnap.data() as WithdrawalDoc;
    if (wd.userId !== uid) throw new Error('Bạn không có quyền hủy yêu cầu này.');
    if (wd.status !== 'pending') throw new Error('Chỉ có thể hủy yêu cầu đang ở trạng thái Chờ duyệt.');
    if (!wSnap.exists()) throw new Error('Không tìm thấy ví.');

    const wallet = wSnap.data() as WalletDoc;
    const before = Number(wallet.availablePoints || 0);
    const after = before + wd.pointsRequested;

    tx.update(wdRef, { status: 'cancelled', updatedAt: serverTimestamp() });
    tx.update(walletRef, {
      availablePoints: after,
      lockedPoints: Math.max(0, Number(wallet.lockedPoints || 0) - wd.pointsRequested),
      updatedAt: serverTimestamp(),
    });
    const txId = `tx_refund_${withdrawalId}`;
    tx.set(doc(db, 'wallet_ledger', txId), {
      txId,
      userId: uid,
      type: 'WITHDRAWAL_REFUND',
      amount: wd.pointsRequested,
      balanceBefore: before,
      balanceAfter: after,
      referenceId: withdrawalId,
      description: `Hoàn điểm do tự hủy yêu cầu rút ${withdrawalId}`.slice(0, 290),
      status: 'completed',
      createdAt: serverTimestamp(),
    });
  });
}

export async function financeProcessWithdrawal(
  actor: { uid: string; email: string; role: string },
  withdrawalId: string,
  action: 'processing' | 'approved' | 'rejected' | 'paid',
  meta?: {
    paymentReference?: string;
    rejectionReason?: string;
    payoutMode?: 'auto' | 'manual';
    accountVerificationStatus?: WithdrawalDoc['accountVerificationStatus'];
    verifiedAccountName?: string;
    receiptUrl?: string;
  },
): Promise<void> {
  await runTransaction(db, async (tx) => {
    const wdRef = doc(db, 'withdrawal_requests', withdrawalId);
    const wdSnap = await tx.get(wdRef);
    if (!wdSnap.exists()) throw new Error('Không tìm thấy yêu cầu rút tiền.');
    const wd = wdSnap.data() as WithdrawalDoc;

    if (wd.status === 'paid' || wd.status === 'rejected' || wd.status === 'cancelled') {
      throw new Error('Yêu cầu đã ở trạng thái cuối, không thể thay đổi.');
    }

    const walletRef = doc(db, 'wallets', wd.userId);
    const wSnap = await tx.get(walletRef);
    if (!wSnap.exists()) throw new Error('Không tìm thấy ví người dùng.');
    const wallet = wSnap.data() as WalletDoc;

    if (action === 'processing' || action === 'approved') {
      tx.update(wdRef, {
        status: action,
        processedBy: actor.uid,
        updatedAt: serverTimestamp(),
      });
      writeAuditInTx(tx, actor, `WITHDRAWAL_${action.toUpperCase()}`, 'withdrawal_requests', withdrawalId, `Chuyển trạng thái sang ${action}`);
      return;
    }

    if (action === 'rejected') {
      const reason = (meta?.rejectionReason || 'Không đạt điều kiện kiểm duyệt thanh toán.').trim().slice(0, 400);
      const before = Number(wallet.availablePoints || 0);
      const after = before + wd.pointsRequested;
      tx.update(wdRef, {
        status: 'rejected',
        rejectionReason: reason,
        processedBy: actor.uid,
        updatedAt: serverTimestamp(),
      });
      tx.update(walletRef, {
        availablePoints: after,
        lockedPoints: Math.max(0, Number(wallet.lockedPoints || 0) - wd.pointsRequested),
        updatedAt: serverTimestamp(),
      });
      const txId = `tx_rej_${withdrawalId}`;
      tx.set(doc(db, 'wallet_ledger', txId), {
        txId,
        userId: wd.userId,
        type: 'WITHDRAWAL_REFUND',
        amount: wd.pointsRequested,
        balanceBefore: before,
        balanceAfter: after,
        referenceId: withdrawalId,
        description: `Hoàn điểm (từ chối rút): ${reason}`.slice(0, 290),
        status: 'completed',
        createdAt: serverTimestamp(),
      });
      const nId = safeId('notif');
      tx.set(doc(db, 'notifications', nId), {
        id: nId,
        userId: wd.userId,
        title: 'Yêu cầu rút tiền bị từ chối',
        message: `Đã hoàn lại ${wd.pointsRequested.toLocaleString('vi-VN')} LN POINT. Lý do: ${reason}`.slice(0, 480),
        category: 'withdrawal',
        read: false,
        createdAt: serverTimestamp(),
      });
      writeAuditInTx(tx, actor, 'WITHDRAWAL_REJECTED', 'withdrawal_requests', withdrawalId, `Từ chối & hoàn ${wd.pointsRequested} LN POINT`);
      return;
    }

    if (action === 'paid') {
      const payRef = (meta?.paymentReference || '').trim().slice(0, 120);
      if (!payRef) throw new Error('Bắt buộc nhập mã giao dịch ngân hàng trước khi xác nhận Đã thanh toán.');
      const available = Number(wallet.availablePoints || 0);
      const payoutMode = meta?.payoutMode || 'manual';
      const paidUpdate: Record<string, unknown> = {
        status: 'paid',
        paymentReference: payRef,
        payoutMode,
        processedBy: actor.uid,
        updatedAt: serverTimestamp(),
      };
      if (meta?.accountVerificationStatus) {
        paidUpdate.accountVerificationStatus = meta.accountVerificationStatus;
      }
      if (meta?.verifiedAccountName) {
        paidUpdate.verifiedAccountName = meta.verifiedAccountName.slice(0, 120);
      }
      if (meta?.receiptUrl) {
        const cleanReceiptUrl = sanitizeExternalUrl(meta.receiptUrl);
        if (!cleanReceiptUrl) {
          throw new Error('Liên kết ảnh biên lai không hợp lệ (chỉ chấp nhận http/https).');
        }
        paidUpdate.receiptUrl = cleanReceiptUrl.slice(0, 500);
      }
      tx.update(wdRef, paidUpdate);
      tx.update(walletRef, {
        lockedPoints: Math.max(0, Number(wallet.lockedPoints || 0) - wd.pointsRequested),
        redeemedPoints: Number(wallet.redeemedPoints || 0) + wd.pointsRequested,
        updatedAt: serverTimestamp(),
      });
      const txId = `tx_paid_${withdrawalId}`;
      tx.set(doc(db, 'wallet_ledger', txId), {
        txId,
        userId: wd.userId,
        type: 'WITHDRAWAL_SETTLEMENT',
        amount: -wd.pointsRequested,
        balanceBefore: available,
        balanceAfter: available,
        referenceId: withdrawalId,
        description: `Quyết toán ${wd.netVnd.toLocaleString('vi-VN')} VNĐ (VietQR thủ công) — Mã GD: ${payRef}`.slice(0, 290),
        status: 'completed',
        createdAt: serverTimestamp(),
      });
      const nId = safeId('notif');
      tx.set(doc(db, 'notifications', nId), {
        id: nId,
        userId: wd.userId,
        title: 'Thanh toán rút tiền hoàn tất',
        message: `Đã chuyển ${wd.netVnd.toLocaleString('vi-VN')} VNĐ. Mã giao dịch: ${payRef}.`.slice(0, 480),
        category: 'withdrawal',
        read: false,
        createdAt: serverTimestamp(),
      });
      writeAuditInTx(
        tx,
        actor,
        'WITHDRAWAL_PAID',
        'withdrawal_requests',
        withdrawalId,
        `Xác nhận Paid (VietQR thủ công) ${wd.netVnd} VNĐ — Mã GD: ${payRef}`,
      );
    }
  });
}

// ---------- VietQR Account Verification & Auto Payout Helpers ----------
export async function saveWithdrawalVerification(
  actor: { uid: string; email: string; role: string },
  withdrawalId: string,
  status: NonNullable<WithdrawalDoc['accountVerificationStatus']>,
  verifiedAccountName?: string,
): Promise<void> {
  const payload: Record<string, unknown> = {
    accountVerificationStatus: status,
    processedBy: actor.uid,
    updatedAt: serverTimestamp(),
  };
  if (verifiedAccountName && verifiedAccountName.trim()) {
    payload.verifiedAccountName = verifiedAccountName.trim().slice(0, 120);
  }
  await updateDoc(doc(db, 'withdrawal_requests', withdrawalId), payload);
  await writeAuditDirect(
    actor,
    'VERIFY_BANK_ACCOUNT',
    'withdrawal_requests',
    withdrawalId,
    `Kết quả xác minh TK ngân hàng: ${status}${verifiedAccountName ? ` (${verifiedAccountName})` : ''}`,
  );
}

// ---------- Referrals ----------
export async function getUserReferrals(uid: string): Promise<ReferralDoc[]> {
  try {
    const q = query(collection(db, 'referrals'), where('referrerId', '==', uid), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as ReferralDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'referrals');
  }
}

export async function rewardReferralRecord(
  actor: { uid: string; email: string; role: string },
  referralId: string,
  bonusPoints: number,
): Promise<void> {
  await runTransaction(db, async (tx) => {
    const rRef = doc(db, 'referrals', referralId);
    const rSnap = await tx.get(rRef);
    if (!rSnap.exists()) throw new Error('Không tìm thấy bản ghi giới thiệu.');
    const rec = rSnap.data() as ReferralDoc;
    if (rec.status === 'rewarded') throw new Error('Hoa hồng cho bản ghi này đã được chi trả.');
    const wRef = doc(db, 'wallets', rec.referrerId);
    const pubRef = doc(db, 'public_profiles', rec.referrerId);
    const [wSnap, pubSnap] = await Promise.all([tx.get(wRef), tx.get(pubRef)]);
    if (!wSnap.exists()) throw new Error('Không tìm thấy ví người giới thiệu.');
    const w = wSnap.data() as WalletDoc;
    const before = Number(w.availablePoints || 0);
    const after = before + bonusPoints;

    tx.update(rRef, {
      status: 'rewarded',
      commissionPoints: bonusPoints,
      updatedAt: serverTimestamp(),
    });
    tx.update(wRef, {
      availablePoints: after,
      lifetimeEarned: Number(w.lifetimeEarned || 0) + bonusPoints,
      updatedAt: serverTimestamp(),
    });
    if (pubSnap.exists()) {
      const pub = pubSnap.data() as PublicProfile;
      const pLife = Number(pub.lifetimeEarned || 0) + bonusPoints;
      tx.update(pubRef, {
        referralCount: Number(pub.referralCount || 0) + 1,
        lifetimeEarned: pLife,
        level: computeLevel(pLife),
        updatedAt: serverTimestamp(),
      });
    }
    const txId = `tx_ref_${referralId}`;
    tx.set(doc(db, 'wallet_ledger', txId), {
      txId,
      userId: rec.referrerId,
      type: 'REFERRAL_REWARD',
      amount: bonusPoints,
      balanceBefore: before,
      balanceAfter: after,
      referenceId: referralId,
      description: `Hoa hồng giới thiệu thành viên ${rec.referredUsername}`.slice(0, 290),
      status: 'completed',
      createdAt: serverTimestamp(),
    });
    writeAuditInTx(tx, actor, 'REWARD_REFERRAL', 'referrals', referralId, `Trả hoa hồng ${bonusPoints} LN POINT cho ${rec.referrerId}`);
  });
}

// ---------- Leaderboard (Public, Non-PII) ----------
export type LeaderboardSortKey = 'lifetimeEarned' | 'tasksCompleted' | 'referralCount';

export async function getLeaderboard(
  maxRows = 50,
  sortBy: LeaderboardSortKey = 'lifetimeEarned',
): Promise<PublicProfile[]> {
  try {
    const q = query(
      collection(db, 'public_profiles'),
      where('lifetimeEarned', '>=', 0),
      orderBy('lifetimeEarned', 'desc'),
      limit(Math.max(maxRows, 50)),
    );
    const snap = await getDocs(q);
    const rows = snap.docs.map((d) => d.data() as PublicProfile);
    rows.sort((a, b) => Number(b[sortBy] || 0) - Number(a[sortBy] || 0));
    return rows.slice(0, maxRows);
  } catch (err) {
    try {
      const q2 = query(collection(db, 'public_profiles'), where('lifetimeEarned', '>=', 0), limit(Math.max(maxRows, 50)));
      const snap2 = await getDocs(q2);
      return snap2.docs
        .map((d) => d.data() as PublicProfile)
        .sort((a, b) => Number(b[sortBy] || 0) - Number(a[sortBy] || 0))
        .slice(0, maxRows);
    } catch (inner) {
      handleFirestoreError(inner, OperationType.LIST, 'public_profiles');
    }
  }
}

// ---------- Notifications ----------
export async function getUserNotifications(uid: string): Promise<NotificationDoc[]> {
  try {
    const q = query(collection(db, 'notifications'), where('userId', '==', uid), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as NotificationDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'notifications');
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), { read: true });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

// ---------- Support Tickets ----------
export async function getUserTickets(uid: string): Promise<SupportTicketDoc[]> {
  try {
    const q = query(collection(db, 'support_tickets'), where('userId', '==', uid), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SupportTicketDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'support_tickets');
  }
}

export async function getTicketMessages(ticketId: string): Promise<SupportMessageDoc[]> {
  try {
    const q = query(collection(db, 'support_tickets', ticketId, 'messages'), orderBy('createdAt', 'asc'), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as SupportMessageDoc);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `support_tickets/${ticketId}/messages`);
  }
}

export async function createSupportTicket(
  user: { uid: string; email: string; displayName: string },
  input: { subject: string; category: SupportTicketDoc['category']; priority: SupportTicketDoc['priority']; message: string },
): Promise<string> {
  const ticketId = safeId('tkt');
  const msgId = safeId('msg');
  const batch = writeBatch(db);
  batch.set(doc(db, 'support_tickets', ticketId), {
    id: ticketId,
    userId: user.uid,
    userEmail: user.email.slice(0, 160),
    subject: input.subject.trim().slice(0, 140),
    category: input.category,
    priority: input.priority,
    status: 'open',
    lastMessagePreview: input.message.trim().slice(0, 190),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'support_tickets', ticketId, 'messages', msgId), {
    id: msgId,
    ticketId,
    senderId: user.uid,
    senderRole: 'USER',
    senderName: (user.displayName || user.email.split('@')[0] || 'Thành viên').slice(0, 80),
    body: input.message.trim().slice(0, 2000),
    createdAt: serverTimestamp(),
  });
  await batch.commit();
  return ticketId;
}

export async function replySupportTicket(
  ticketId: string,
  sender: { uid: string; name: string; role: 'USER' | 'SUPPORT' | 'ADMIN' | 'SUPER_ADMIN' },
  body: string,
  nextStatus?: SupportTicketDoc['status'],
): Promise<void> {
  const msgId = safeId('msg');
  const batch = writeBatch(db);
  batch.set(doc(db, 'support_tickets', ticketId, 'messages', msgId), {
    id: msgId,
    ticketId,
    senderId: sender.uid,
    senderRole: sender.role,
    senderName: sender.name.slice(0, 80),
    body: body.trim().slice(0, 2000),
    createdAt: serverTimestamp(),
  });
  const tUpdate: Record<string, unknown> = {
    lastMessagePreview: body.trim().slice(0, 190),
    updatedAt: serverTimestamp(),
  };
  if (nextStatus) tUpdate.status = nextStatus;
  batch.update(doc(db, 'support_tickets', ticketId), tUpdate);
  await batch.commit();
}

// ---------- Profile & Fraud Report ----------
export async function updateOwnProfile(uid: string, data: { fullName: string; phone: string }) {
  await updateDoc(doc(db, 'user_profiles', uid), {
    fullName: data.fullName.trim().slice(0, 100),
    phone: data.phone.trim().slice(0, 20),
    updatedAt: serverTimestamp(),
  });
  await updateDoc(doc(db, 'public_profiles', uid), {
    displayName: data.fullName.trim().slice(0, 80),
    updatedAt: serverTimestamp(),
  });
}

export async function submitFraudReport(uid: string, targetUserId: string, reason: string) {
  const id = safeId('fr');
  const payload: Record<string, unknown> = {
    id,
    reporterId: uid,
    reason: reason.trim().slice(0, 600),
    status: 'open',
    createdAt: serverTimestamp(),
  };
  if (targetUserId.trim()) payload.targetUserId = targetUserId.trim().slice(0, 128);
  await setDoc(doc(db, 'fraud_reports', id), payload);
}

// ---------- Announcements ----------
export async function getPublishedAnnouncements(): Promise<AnnouncementDoc[]> {
  try {
    const q = query(collection(db, 'announcements'), where('published', '==', true), limit(20));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as AnnouncementDoc);
  } catch {
    return [];
  }
}

// ---------- Admin / Staff Operations ----------
export async function adminListUsers(): Promise<UserPrivateProfile[]> {
  const snap = await getDocs(query(collection(db, 'user_profiles'), limit(100)));
  return snap.docs.map((d) => d.data() as UserPrivateProfile);
}

export async function adminListRoles(): Promise<UserRoleDoc[]> {
  const snap = await getDocs(query(collection(db, 'user_roles'), limit(100)));
  return snap.docs.map((d) => d.data() as UserRoleDoc);
}

export async function adminListPendingSessions(): Promise<TaskSessionDoc[]> {
  const snap = await getDocs(query(collection(db, 'task_sessions'), limit(100)));
  return snap.docs.map((d) => d.data() as TaskSessionDoc);
}

export async function adminListWithdrawals(): Promise<WithdrawalDoc[]> {
  const snap = await getDocs(query(collection(db, 'withdrawal_requests'), limit(100)));
  return snap.docs.map((d) => d.data() as WithdrawalDoc);
}

export async function adminListLedger(): Promise<WalletLedgerEntry[]> {
  const snap = await getDocs(query(collection(db, 'wallet_ledger'), limit(100)));
  return snap.docs.map((d) => d.data() as WalletLedgerEntry);
}

export async function adminListReferrals(): Promise<ReferralDoc[]> {
  const snap = await getDocs(query(collection(db, 'referrals'), limit(100)));
  return snap.docs.map((d) => d.data() as ReferralDoc);
}

export async function adminListTickets(): Promise<SupportTicketDoc[]> {
  const snap = await getDocs(query(collection(db, 'support_tickets'), limit(100)));
  return snap.docs.map((d) => d.data() as SupportTicketDoc);
}

export async function adminListLogs(): Promise<AdminLogDoc[]> {
  const snap = await getDocs(query(collection(db, 'admin_logs'), limit(100)));
  return snap.docs.map((d) => d.data() as AdminLogDoc);
}

export async function adminListFraudReports(): Promise<FraudReportDoc[]> {
  const snap = await getDocs(query(collection(db, 'fraud_reports'), limit(100)));
  return snap.docs.map((d) => d.data() as FraudReportDoc);
}

export async function adminListWallets(): Promise<WalletDoc[]> {
  const snap = await getDocs(query(collection(db, 'wallets'), limit(100)));
  return snap.docs.map((d) => d.data() as WalletDoc);
}

export async function adminSaveTask(
  actor: { uid: string; email: string; role: string },
  input: Omit<TaskDoc, 'id' | 'quotaUsed' | 'createdBy' | 'createdAt' | 'updatedAt'> & { id?: string },
): Promise<string> {
  const cleanUrl = sanitizeExternalUrl(input.targetUrl);
  if (!cleanUrl) {
    throw new Error('URL nhiệm vụ phải bắt đầu bằng https:// hoặc http://.');
  }
  const id = input.id || safeId('task');
  const existingSnap = input.id ? await getDoc(doc(db, 'tasks', id)) : null;

  if (existingSnap && existingSnap.exists()) {
    await updateDoc(doc(db, 'tasks', id), {
      title: input.title.trim().slice(0, 140),
      description: input.description.trim().slice(0, 1000),
      category: input.category,
      rewardPoints: Number(input.rewardPoints),
      estimatedMinutes: Number(input.estimatedMinutes),
      quotaTotal: Number(input.quotaTotal),
      partnerName: input.partnerName.trim().slice(0, 100),
      verificationMode: input.verificationMode,
      targetUrl: cleanUrl.slice(0, 500),
      instructions: input.instructions.trim().slice(0, 1200),
      conditions: input.conditions.trim().slice(0, 600),
      featured: Boolean(input.featured),
      status: input.status,
      updatedAt: serverTimestamp(),
    });
    await writeAuditDirect(actor, 'UPDATE_TASK', 'tasks', id, `Cập nhật nhiệm vụ ${input.title}`);
  } else {
    await setDoc(doc(db, 'tasks', id), {
      id,
      title: input.title.trim().slice(0, 140),
      description: input.description.trim().slice(0, 1000),
      category: input.category,
      rewardPoints: Number(input.rewardPoints),
      estimatedMinutes: Number(input.estimatedMinutes),
      quotaTotal: Number(input.quotaTotal),
      quotaUsed: 0,
      partnerName: input.partnerName.trim().slice(0, 100),
      verificationMode: input.verificationMode,
      targetUrl: cleanUrl.slice(0, 500),
      instructions: input.instructions.trim().slice(0, 1200),
      conditions: input.conditions.trim().slice(0, 600),
      featured: Boolean(input.featured),
      status: input.status,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAuditDirect(actor, 'CREATE_TASK', 'tasks', id, `Tạo nhiệm vụ mới: ${input.title}`);
  }
  return id;
}

export async function adminDeleteTask(
  actor: { uid: string; email: string; role: string },
  taskId: string,
) {
  await deleteDoc(doc(db, 'tasks', taskId));
  await writeAuditDirect(actor, 'DELETE_TASK', 'tasks', taskId, `Xóa nhiệm vụ ${taskId}`);
}

export async function adminSetUserStatus(
  actor: { uid: string; email: string; role: string },
  targetUid: string,
  status: 'active' | 'suspended',
) {
  await updateDoc(doc(db, 'user_profiles', targetUid), {
    status,
    updatedAt: serverTimestamp(),
  });
  await writeAuditDirect(actor, status === 'suspended' ? 'SUSPEND_USER' : 'ACTIVATE_USER', 'user_profiles', targetUid, `Đổi trạng thái thành ${status}`);
}

export async function superAdminSetUserRole(
  actor: { uid: string; email: string; role: string },
  targetUid: string,
  targetEmail: string,
  newRole: UserRoleType,
) {
  await setDoc(doc(db, 'user_roles', targetUid), {
    uid: targetUid,
    email: targetEmail.slice(0, 160),
    role: newRole,
    updatedBy: actor.uid,
    updatedAt: serverTimestamp(),
  });
  await writeAuditDirect(actor, 'SET_USER_ROLE', 'user_roles', targetUid, `Cấp vai trò ${newRole} cho ${targetEmail}`);
}

export async function superAdminSaveSettings(
  actor: { uid: string; email: string; role: string },
  settings: SystemSettingsDoc,
) {
  await setDoc(doc(db, 'system_settings', 'global'), {
    pointsPerVnd: Number(settings.pointsPerVnd),
    minWithdrawalPoints: Number(settings.minWithdrawalPoints),
    maxWithdrawalPoints: Number(settings.maxWithdrawalPoints),
    dailyWithdrawalLimitPoints: Number(settings.dailyWithdrawalLimitPoints || 2000000),
    requireVerifiedEmailForWithdrawal: settings.requireVerifiedEmailForWithdrawal !== false,
    withdrawalFeePercent: Number(settings.withdrawalFeePercent),
    withdrawalFixedFeeVnd: Number(settings.withdrawalFixedFeeVnd),
    timezone: 'Asia/Ho_Chi_Minh',
    checkinRewards: {
      day1: Number(settings.checkinRewards.day1),
      day3: Number(settings.checkinRewards.day3),
      day7: Number(settings.checkinRewards.day7),
      day15: Number(settings.checkinRewards.day15),
      day30: Number(settings.checkinRewards.day30),
    },
    referralFixedBonus: Number(settings.referralFixedBonus),
    referralPercent: Number(settings.referralPercent),
    announcement: (settings.announcement || '').slice(0, 400),
    updatedBy: actor.uid,
    updatedAt: serverTimestamp(),
  });
  await writeAuditDirect(actor, 'UPDATE_SETTINGS', 'system_settings', 'global', 'Cập nhật cấu hình tỷ giá / rút tiền / điểm danh');
}

export async function adminAdjustUserPoints(
  actor: { uid: string; email: string; role: string },
  targetUid: string,
  delta: number,
  reason: string,
) {
  if (!Number.isFinite(delta) || delta === 0) throw new Error('Số điểm điều chỉnh phải khác 0.');
  await runTransaction(db, async (tx) => {
    const wRef = doc(db, 'wallets', targetUid);
    const wSnap = await tx.get(wRef);
    if (!wSnap.exists()) throw new Error('Không tìm thấy ví người dùng.');
    const w = wSnap.data() as WalletDoc;
    const before = Number(w.availablePoints || 0);
    const after = before + delta;
    if (after < 0) throw new Error('Số dư sau điều chỉnh không thể âm.');

    tx.update(wRef, {
      availablePoints: after,
      lifetimeEarned: delta > 0 ? Number(w.lifetimeEarned || 0) + delta : Number(w.lifetimeEarned || 0),
      updatedAt: serverTimestamp(),
    });
    const txId = safeId('tx_adj');
    tx.set(doc(db, 'wallet_ledger', txId), {
      txId,
      userId: targetUid,
      type: 'ADMIN_ADJUSTMENT',
      amount: delta,
      balanceBefore: before,
      balanceAfter: after,
      referenceId: txId,
      description: `Điều chỉnh quản trị: ${reason}`.slice(0, 290),
      status: 'completed',
      createdAt: serverTimestamp(),
    });
    writeAuditInTx(tx, actor, 'ADMIN_ADJUSTMENT', 'wallets', targetUid, `Điều chỉnh ${delta > 0 ? '+' : ''}${delta} LN POINT — ${reason}`);
  });
}

export async function adminUpdateTicketStatus(
  actor: { uid: string; email: string; role: string },
  ticketId: string,
  status: SupportTicketDoc['status'],
) {
  await updateDoc(doc(db, 'support_tickets', ticketId), {
    status,
    updatedAt: serverTimestamp(),
  });
  await writeAuditDirect(actor, 'UPDATE_TICKET_STATUS', 'support_tickets', ticketId, `Đổi trạng thái ticket sang ${status}`);
}

export async function adminListAnnouncements(): Promise<AnnouncementDoc[]> {
  const snap = await getDocs(query(collection(db, 'announcements'), limit(50)));
  return snap.docs.map((d) => d.data() as AnnouncementDoc);
}

export async function adminCreateAnnouncement(
  actor: { uid: string; email: string; role: string },
  title: string,
  body: string,
  category: AnnouncementDoc['category'],
) {
  const id = safeId('ann');
  await setDoc(doc(db, 'announcements', id), {
    id,
    title: title.trim().slice(0, 160),
    body: body.trim().slice(0, 2000),
    category,
    published: true,
    createdBy: actor.uid,
    createdAt: serverTimestamp(),
  });
  await writeAuditDirect(actor, 'CREATE_ANNOUNCEMENT', 'announcements', id, `Đăng thông báo: ${title}`);
}

export async function adminUpdateAnnouncement(
  actor: { uid: string; email: string; role: string },
  id: string,
  data: { title: string; body: string; category: AnnouncementDoc['category']; published: boolean },
) {
  await updateDoc(doc(db, 'announcements', id), {
    title: data.title.trim().slice(0, 160),
    body: data.body.trim().slice(0, 2000),
    category: data.category,
    published: Boolean(data.published),
  });
  await writeAuditDirect(
    actor,
    'UPDATE_ANNOUNCEMENT',
    'announcements',
    id,
    `Cập nhật thông báo (${data.published ? 'hiển thị' : 'ẩn'}): ${data.title}`,
  );
}

export async function adminDeleteAnnouncement(
  actor: { uid: string; email: string; role: string },
  id: string,
) {
  await deleteDoc(doc(db, 'announcements', id));
  await writeAuditDirect(actor, 'DELETE_ANNOUNCEMENT', 'announcements', id, `Xóa thông báo ${id}`);
}

export async function adminUpdateFraudReport(
  actor: { uid: string; email: string; role: string },
  reportId: string,
  status: FraudReportDoc['status'],
) {
  await updateDoc(doc(db, 'fraud_reports', reportId), { status });
  await writeAuditDirect(actor, 'UPDATE_FRAUD_REPORT', 'fraud_reports', reportId, `Cập nhật trạng thái báo cáo: ${status}`);
}

// Explicit Admin-triggered starter task catalog creation (never runs automatically on mount)
export async function adminInitializeStarterTasks(actor: { uid: string; email: string; role: string }): Promise<number> {
  const starters: Array<Omit<TaskDoc, 'id' | 'quotaUsed' | 'createdBy' | 'createdAt' | 'updatedAt'>> = [
    {
      title: 'Khám phá đối tác LN Media qua liên kết xác minh',
      description: 'Mở liên kết đối tác theo hướng dẫn, hoàn tất các bước điều hướng và gửi mã tracking cùng bằng chứng để kiểm duyệt viên duyệt thưởng.',
      category: 'LINK',
      rewardPoints: 1500,
      estimatedMinutes: 3,
      quotaTotal: 500,
      partnerName: 'LN Link Partner',
      verificationMode: 'MANUAL_REVIEW',
      targetUrl: 'https://lnagency.example/partner-link',
      instructions: '1. Nhấn Bắt đầu để nhận mã tracking.\n2. Mở liên kết đối tác và hoàn thành bước điều hướng.\n3. Gửi mã xác nhận và ảnh chụp màn hình để Admin duyệt thủ công.',
      conditions: 'Chỉ tính 1 lượt hợp lệ mỗi tài khoản trong ngày (GMT+7). Không dùng VPN/Proxy.',
      featured: true,
      status: 'active',
    },
    {
      title: 'Truy cập & đánh giá trải nghiệm landing page đối tác',
      description: 'Đọc thông tin sản phẩm trên trang đối tác trong tối thiểu 60 giây và gửi nhận xét xác thực để kiểm duyệt.',
      category: 'WEBSITE',
      rewardPoints: 2000,
      estimatedMinutes: 4,
      quotaTotal: 300,
      partnerName: 'LN AGENCY Direct',
      verificationMode: 'MANUAL_REVIEW',
      targetUrl: 'https://lnagency.example/campaign-web',
      instructions: '1. Mở website đối tác.\n2. Ghi lại tiêu đề mục dịch vụ số 2 và góp ý ngắn.\n3. Gửi bằng chứng để kiểm duyệt viên phê duyệt.',
      conditions: 'Nội dung bằng chứng phải rõ ràng, không sao chép trùng lặp.',
      featured: true,
      status: 'active',
    },
    {
      title: 'Theo dõi kênh thông tin chính thức của LN AGENCY',
      description: 'Thực hiện theo dõi kênh mạng xã hội chính thức và cung cấp username để kiểm duyệt thủ công.',
      category: 'SOCIAL',
      rewardPoints: 2500,
      estimatedMinutes: 2,
      quotaTotal: 1000,
      partnerName: 'LN Social Hub',
      verificationMode: 'MANUAL_REVIEW',
      targetUrl: 'https://facebook.com',
      instructions: '1. Mở trang mạng xã hội đối tác.\n2. Thực hiện theo dõi hoặc tương tác theo yêu cầu.\n3. Gửi username và liên kết ảnh chụp màn hình bằng chứng.',
      conditions: 'Không hủy theo dõi trong tối thiểu 7 ngày sau khi nhận điểm.',
      featured: false,
      status: 'active',
    },
    {
      title: 'Khảo sát hành vi tiêu dùng số quý hiện tại',
      description: 'Hoàn thành phiếu khảo sát ngắn 5 phút từ đối tác nghiên cứu thị trường. Điểm được cộng sau khi Admin kiểm duyệt thủ công.',
      category: 'SURVEY',
      rewardPoints: 8000,
      estimatedMinutes: 7,
      quotaTotal: 200,
      partnerName: 'Asia Insight Survey',
      verificationMode: 'MANUAL_REVIEW',
      targetUrl: 'https://lnagency.example/survey-q4',
      instructions: '1. Nhấn Bắt đầu để tạo phiên khảo sát.\n2. Trả lời trung thực toàn bộ câu hỏi.\n3. Nhập mã hoàn tất khảo sát hiển thị cuối trang để duyệt.',
      conditions: 'Trả lời ngẫu nhiên hoặc sai lệch có thể bị từ chối thưởng.',
      featured: true,
      status: 'active',
    },
    {
      title: 'Chiến dịch đặc biệt: Đóng góp ý kiến sản phẩm LN MMO 2.0',
      description: 'Tham gia chương trình góp ý nâng cấp tính năng nền tảng LN MMO và nhận thưởng điểm đặc biệt sau khi duyệt.',
      category: 'SPECIAL',
      rewardPoints: 10000,
      estimatedMinutes: 10,
      quotaTotal: 100,
      partnerName: 'LN AGENCY Core',
      verificationMode: 'MANUAL_REVIEW',
      targetUrl: 'https://lnagency.example/feedback',
      instructions: '1. Trải nghiệm ít nhất 2 mục trên bảng điều khiển.\n2. Viết đề xuất cải tiến cụ thể (tối thiểu 50 ký tự).\n3. Chờ bộ phận vận hành duyệt thưởng.',
      conditions: 'Mỗi thành viên chỉ tham gia tối đa 1 lần mỗi ngày.',
      featured: true,
      status: 'active',
    },
  ];

  const batch = writeBatch(db);
  for (const item of starters) {
    const id = safeId('task');
    batch.set(doc(db, 'tasks', id), {
      ...item,
      id,
      quotaUsed: 0,
      createdBy: actor.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
  await writeAuditDirect(actor, 'SEED_STARTER_TASKS', 'tasks', 'batch', `Khởi tạo ${starters.length} nhiệm vụ mẫu cho hệ thống`);
  return starters.length;
}
