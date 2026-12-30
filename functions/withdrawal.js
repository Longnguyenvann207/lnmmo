const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const { requireAuth, requireRole, checkRateLimit, writeAuditLog, getVietnamDateKey } = require('./security');

exports.createWithdrawal = onCall({ enforceAppCheck: true }, async (request) => {
  const auth = requireAuth(request);
  if (!auth.token?.email_verified) {
    throw new HttpsError('failed-precondition', 'Bạn cần xác minh email trước khi rút tiền.');
  }
  await checkRateLimit(auth.uid, 'create_withdrawal', 5);
  const { pointsRequested, bankName, accountNumber, accountHolder, note = '' } = request.data || {};
  const pts = Math.floor(Number(pointsRequested));
  if (!Number.isFinite(pts) || pts <= 0) {
    throw new HttpsError('invalid-argument', 'Số điểm quy đổi không hợp lệ.');
  }

  const db = admin.firestore();
  const id = `wd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const todayKey = getVietnamDateKey();

  await db.runTransaction(async (tx) => {
    const sSnap = await tx.get(db.collection('system_settings').doc('global'));
    const cfg = sSnap.exists ? sSnap.data() : {
      pointsPerVnd: 1,
      minWithdrawalPoints: 50000,
      maxWithdrawalPoints: 10000000,
      dailyWithdrawalLimitPoints: 2000000,
      withdrawalFeePercent: 0,
      withdrawalFixedFeeVnd: 0,
    };
    if (pts < cfg.minWithdrawalPoints || pts > cfg.maxWithdrawalPoints) {
      throw new HttpsError('invalid-argument', 'Số điểm nằm ngoài giới hạn rút cho phép.');
    }

    const recentSnap = await tx.get(
      db.collection('withdrawal_requests').where('userId', '==', auth.uid).limit(50),
    );
    const usedToday = recentSnap.docs
      .map((d) => d.data())
      .filter((wd) => {
        if (wd.status === 'rejected' || wd.status === 'cancelled' || !wd.createdAt?.toDate) return false;
        return getVietnamDateKey(wd.createdAt.toDate()) === todayKey;
      })
      .reduce((sum, wd) => sum + Number(wd.pointsRequested || 0), 0);
    const dailyLimit = Number(cfg.dailyWithdrawalLimitPoints || 2000000);
    if (usedToday + pts > dailyLimit) {
      throw new HttpsError('failed-precondition', 'Đã vượt hạn mức rút tiền trong ngày.');
    }

    const wRef = db.collection('wallets').doc(auth.uid);
    const wSnap = await tx.get(wRef);
    const available = wSnap.exists ? wSnap.data().availablePoints || 0 : 0;
    if (available < pts) {
      throw new HttpsError('failed-precondition', 'Số dư khả dụng không đủ.');
    }

    const grossVnd = Math.floor(pts / cfg.pointsPerVnd);
    const feeVnd = Math.floor(grossVnd * (cfg.withdrawalFeePercent / 100)) + (cfg.withdrawalFixedFeeVnd || 0);
    const netVnd = grossVnd - feeVnd;
    const now = admin.firestore.FieldValue.serverTimestamp();

    tx.update(wRef, {
      availablePoints: available - pts,
      lockedPoints: (wSnap.data().lockedPoints || 0) + pts,
      updatedAt: now,
    });
    tx.set(db.collection('withdrawal_requests').doc(id), {
      id,
      userId: auth.uid,
      userEmail: auth.token.email || '',
      pointsRequested: pts,
      rateSnapshotPointsPerVnd: cfg.pointsPerVnd,
      grossVnd,
      feeVnd,
      netVnd,
      bankName: String(bankName).slice(0, 80),
      accountNumber: String(accountNumber).replace(/\D/g, '').slice(0, 30),
      accountHolder: String(accountHolder).toUpperCase().slice(0, 100),
      note: String(note).slice(0, 400),
      status: 'pending',
      createdAt: now,
      updatedAt: now,
    });
    tx.set(db.collection('wallet_ledger').doc(`tx_lock_${id}`), {
      txId: `tx_lock_${id}`,
      userId: auth.uid,
      type: 'WITHDRAWAL_LOCK',
      amount: -pts,
      balanceBefore: available,
      balanceAfter: available - pts,
      referenceId: id,
      description: `Khóa điểm cho yêu cầu rút ${id}`,
      status: 'completed',
      createdAt: now,
    });
  });
  return { ok: true, id };
});

exports.cancelWithdrawal = onCall({ enforceAppCheck: true }, async (request) => {
  const auth = requireAuth(request);
  const { withdrawalId } = request.data || {};
  const db = admin.firestore();

  await db.runTransaction(async (tx) => {
    const wdRef = db.collection('withdrawal_requests').doc(withdrawalId);
    const wdSnap = await tx.get(wdRef);
    if (!wdSnap.exists || wdSnap.data().userId !== auth.uid) {
      throw new HttpsError('not-found', 'Không tìm thấy yêu cầu rút tiền.');
    }
    const wd = wdSnap.data();
    if (wd.status !== 'pending') throw new HttpsError('failed-precondition', 'Chỉ hủy được yêu cầu đang chờ.');
    const wRef = db.collection('wallets').doc(auth.uid);
    const wSnap = await tx.get(wRef);
    const before = wSnap.data().availablePoints || 0;
    const now = admin.firestore.FieldValue.serverTimestamp();

    tx.update(wdRef, { status: 'cancelled', updatedAt: now });
    tx.update(wRef, {
      availablePoints: before + wd.pointsRequested,
      lockedPoints: Math.max(0, (wSnap.data().lockedPoints || 0) - wd.pointsRequested),
      updatedAt: now,
    });
    tx.set(db.collection('wallet_ledger').doc(`tx_cancel_${withdrawalId}`), {
      txId: `tx_cancel_${withdrawalId}`,
      userId: auth.uid,
      type: 'WITHDRAWAL_REFUND',
      amount: wd.pointsRequested,
      balanceBefore: before,
      balanceAfter: before + wd.pointsRequested,
      referenceId: withdrawalId,
      description: `Hoàn điểm do hủy yêu cầu rút ${withdrawalId}`,
      status: 'completed',
      createdAt: now,
    });
  });
  return { ok: true };
});

exports.approveWithdrawal = onCall({ enforceAppCheck: true }, async (request) => {
  const { auth, role } = await requireRole(request, ['FINANCE', 'ADMIN', 'SUPER_ADMIN']);
  const { withdrawalId } = request.data || {};
  const db = admin.firestore();
  const ref = db.collection('withdrawal_requests').doc(withdrawalId);
  await ref.update({
    status: 'approved',
    processedBy: auth.uid,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });
  await writeAuditLog(null, {
    actorId: auth.uid,
    actorEmail: auth.token.email,
    actorRole: role,
    action: 'APPROVE_WITHDRAWAL',
    targetType: 'withdrawal_requests',
    targetId: withdrawalId,
    summary: `Duyệt yêu cầu rút tiền ${withdrawalId}`,
  });
  return { ok: true };
});

exports.rejectWithdrawal = onCall({ enforceAppCheck: true }, async (request) => {
  const { auth, role } = await requireRole(request, ['FINANCE', 'ADMIN', 'SUPER_ADMIN']);
  const { withdrawalId, reason = '' } = request.data || {};
  const db = admin.firestore();

  await db.runTransaction(async (tx) => {
    const wdRef = db.collection('withdrawal_requests').doc(withdrawalId);
    const wdSnap = await tx.get(wdRef);
    if (!wdSnap.exists) throw new HttpsError('not-found', 'Không tìm thấy yêu cầu.');
    const wd = wdSnap.data();
    if (!['pending', 'processing', 'approved'].includes(wd.status)) {
      throw new HttpsError('failed-precondition', 'Trạng thái hiện tại không thể từ chối.');
    }
    const wRef = db.collection('wallets').doc(wd.userId);
    const wSnap = await tx.get(wRef);
    const before = wSnap.data().availablePoints || 0;
    const now = admin.firestore.FieldValue.serverTimestamp();

    tx.update(wdRef, {
      status: 'rejected',
      rejectionReason: String(reason).slice(0, 400),
      processedBy: auth.uid,
      updatedAt: now,
    });
    tx.update(wRef, {
      availablePoints: before + wd.pointsRequested,
      lockedPoints: Math.max(0, (wSnap.data().lockedPoints || 0) - wd.pointsRequested),
      updatedAt: now,
    });
    tx.set(db.collection('wallet_ledger').doc(`tx_rej_${withdrawalId}`), {
      txId: `tx_rej_${withdrawalId}`,
      userId: wd.userId,
      type: 'WITHDRAWAL_REFUND',
      amount: wd.pointsRequested,
      balanceBefore: before,
      balanceAfter: before + wd.pointsRequested,
      referenceId: withdrawalId,
      description: `Hoàn điểm do từ chối yêu cầu rút: ${reason}`,
      status: 'completed',
      createdAt: now,
    });
    writeAuditLog(tx, {
      actorId: auth.uid,
      actorEmail: auth.token.email,
      actorRole: role,
      action: 'REJECT_WITHDRAWAL',
      targetType: 'withdrawal_requests',
      targetId: withdrawalId,
      summary: `Từ chối và hoàn ${wd.pointsRequested} LN POINT. Lý do: ${reason}`,
    });
  });
  return { ok: true };
});

exports.markWithdrawalPaid = onCall({ enforceAppCheck: true }, async (request) => {
  const { auth, role } = await requireRole(request, ['FINANCE', 'ADMIN', 'SUPER_ADMIN']);
  const { withdrawalId, paymentReference } = request.data || {};
  if (!paymentReference) throw new HttpsError('invalid-argument', 'Bắt buộc nhập mã giao dịch ngân hàng.');
  const db = admin.firestore();

  await db.runTransaction(async (tx) => {
    const wdRef = db.collection('withdrawal_requests').doc(withdrawalId);
    const wdSnap = await tx.get(wdRef);
    if (!wdSnap.exists) throw new HttpsError('not-found', 'Không tìm thấy yêu cầu.');
    const wd = wdSnap.data();
    if (!['approved', 'processing'].includes(wd.status)) {
      throw new HttpsError('failed-precondition', 'Yêu cầu phải ở trạng thái Đã duyệt trước khi xác nhận Paid.');
    }
    const wRef = db.collection('wallets').doc(wd.userId);
    const wSnap = await tx.get(wRef);
    const available = wSnap.data().availablePoints || 0;
    const now = admin.firestore.FieldValue.serverTimestamp();

    tx.update(wdRef, {
      status: 'paid',
      paymentReference: String(paymentReference).slice(0, 120),
      processedBy: auth.uid,
      updatedAt: now,
    });
    tx.update(wRef, {
      lockedPoints: Math.max(0, (wSnap.data().lockedPoints || 0) - wd.pointsRequested),
      redeemedPoints: (wSnap.data().redeemedPoints || 0) + wd.pointsRequested,
      updatedAt: now,
    });
    tx.set(db.collection('wallet_ledger').doc(`tx_paid_${withdrawalId}`), {
      txId: `tx_paid_${withdrawalId}`,
      userId: wd.userId,
      type: 'WITHDRAWAL_SETTLEMENT',
      amount: -wd.pointsRequested,
      balanceBefore: available,
      balanceAfter: available,
      referenceId: withdrawalId,
      description: `Thanh toán hoàn tất ${wd.netVnd.toLocaleString('vi-VN')} VNĐ (Mã GD: ${paymentReference})`,
      status: 'completed',
      createdAt: now,
    });
    writeAuditLog(tx, {
      actorId: auth.uid,
      actorEmail: auth.token.email,
      actorRole: role,
      action: 'MARK_WITHDRAWAL_PAID',
      targetType: 'withdrawal_requests',
      targetId: withdrawalId,
      summary: `Xác nhận thanh toán ${wd.netVnd} VNĐ — Mã GD: ${paymentReference}`,
    });
  });
  return { ok: true };
});
