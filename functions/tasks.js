const crypto = require('crypto');
const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const { requireAuth, requireRole, checkRateLimit, writeAuditLog } = require('./security');

exports.createTaskSession = onCall({ enforceAppCheck: true }, async (request) => {
  const auth = requireAuth(request);
  await checkRateLimit(auth.uid, 'create_task_session', 15);
  const { taskId } = request.data || {};
  if (!taskId) throw new HttpsError('invalid-argument', 'Thiếu taskId.');

  const db = admin.firestore();
  const taskSnap = await db.collection('tasks').doc(taskId).get();
  if (!taskSnap.exists || taskSnap.data().status !== 'active') {
    throw new HttpsError('not-found', 'Nhiệm vụ không tồn tại hoặc đã tạm dừng.');
  }

  const task = taskSnap.data();
  const sessionId = `ts_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const trackingCode = `LN-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
  const now = admin.firestore.FieldValue.serverTimestamp();

  await db.collection('task_sessions').doc(sessionId).set({
    sessionId,
    taskId,
    taskTitle: task.title,
    taskCategory: task.category,
    userId: auth.uid,
    rewardPoints: task.rewardPoints,
    trackingCode,
    status: 'in_progress',
    createdAt: now,
    updatedAt: now,
  });

  return { sessionId, trackingCode, targetUrl: task.targetUrl };
});

exports.submitTask = onCall({ enforceAppCheck: true }, async (request) => {
  const auth = requireAuth(request);
  const { sessionId, proofText = '', proofUrl = '' } = request.data || {};
  if (!sessionId) throw new HttpsError('invalid-argument', 'Thiếu sessionId.');

  const db = admin.firestore();
  const ref = db.collection('task_sessions').doc(sessionId);
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists || snap.data().userId !== auth.uid) {
      throw new HttpsError('not-found', 'Không tìm thấy phiên nhiệm vụ.');
    }
    if (snap.data().status !== 'in_progress') {
      throw new HttpsError('failed-precondition', 'Phiên nhiệm vụ không thể gửi bằng chứng ở trạng thái hiện tại.');
    }
    tx.update(ref, {
      status: 'pending_verification',
      proofText: String(proofText).slice(0, 800),
      proofUrl: String(proofUrl).slice(0, 500),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  });
  return { ok: true };
});

exports.verifyTaskCompletion = onCall({ enforceAppCheck: true }, async (request) => {
  const { auth, role } = await requireRole(request, ['MODERATOR', 'ADMIN', 'SUPER_ADMIN']);
  const { sessionId, approved, reviewNote = '' } = request.data || {};
  const db = admin.firestore();

  await db.runTransaction(async (tx) => {
    const sessionRef = db.collection('task_sessions').doc(sessionId);
    const sSnap = await tx.get(sessionRef);
    if (!sSnap.exists) throw new HttpsError('not-found', 'Không tìm thấy phiên nhiệm vụ.');
    const session = sSnap.data();
    if (!['in_progress', 'pending_verification'].includes(session.status)) {
      throw new HttpsError('failed-precondition', 'Phiên nhiệm vụ đã được xử lý trước đó.');
    }

    const now = admin.firestore.FieldValue.serverTimestamp();
    if (!approved) {
      tx.update(sessionRef, {
        status: 'rejected',
        reviewNote: String(reviewNote).slice(0, 400),
        reviewedBy: auth.uid,
        updatedAt: now,
      });
      return;
    }

    const walletRef = db.collection('wallets').doc(session.userId);
    const wSnap = await tx.get(walletRef);
    const before = wSnap.exists ? wSnap.data().availablePoints || 0 : 0;
    const after = before + session.rewardPoints;
    const txId = `tx_task_${sessionId}`;
    const ledgerRef = db.collection('wallet_ledger').doc(txId);
    const existingLedger = await tx.get(ledgerRef);
    if (existingLedger.exists) {
      throw new HttpsError('already-exists', 'Phần thưởng cho phiên này đã được ghi nhận.');
    }
    const referralRef = db.collection('referrals').doc(`ref_${session.userId}`);
    const refSnap = await tx.get(referralRef);

    tx.update(sessionRef, {
      status: 'completed',
      reviewNote: String(reviewNote).slice(0, 400),
      reviewedBy: auth.uid,
      updatedAt: now,
    });
    tx.update(walletRef, {
      availablePoints: after,
      lifetimeEarned: admin.firestore.FieldValue.increment(session.rewardPoints),
      updatedAt: now,
    });
    tx.set(ledgerRef, {
      txId,
      userId: session.userId,
      type: 'TASK_REWARD',
      amount: session.rewardPoints,
      balanceBefore: before,
      balanceAfter: after,
      referenceId: sessionId,
      description: `Thưởng hoàn thành nhiệm vụ: ${session.taskTitle}`,
      status: 'completed',
      createdAt: now,
    });
    tx.update(db.collection('tasks').doc(session.taskId), {
      quotaUsed: admin.firestore.FieldValue.increment(1),
      updatedAt: now,
    });
    tx.update(db.collection('public_profiles').doc(session.userId), {
      lifetimeEarned: admin.firestore.FieldValue.increment(session.rewardPoints),
      tasksCompleted: admin.firestore.FieldValue.increment(1),
      updatedAt: now,
    });
    if (refSnap.exists && refSnap.data().status === 'registered') {
      const refDoc = refSnap.data();
      tx.update(referralRef, { status: 'qualified', updatedAt: now });
      const nId = `notif_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
      tx.set(db.collection('notifications').doc(nId), {
        id: nId,
        userId: refDoc.referrerId,
        title: 'Người được giới thiệu đủ điều kiện',
        message: `Thành viên @${refDoc.referredUsername} đã hoàn thành nhiệm vụ đầu tiên.`,
        category: 'referral',
        read: false,
        createdAt: now,
      });
    }
    writeAuditLog(tx, {
      actorId: auth.uid,
      actorEmail: auth.token.email,
      actorRole: role,
      action: 'APPROVE_TASK_SESSION',
      targetType: 'task_sessions',
      targetId: sessionId,
      summary: `Duyệt nhiệm vụ +${session.rewardPoints} LN POINT cho ${session.userId}`,
    });
  });

  return { ok: true };
});
