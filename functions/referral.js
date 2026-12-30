const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const { requireAuth, requireRole, writeAuditLog } = require('./security');

exports.registerReferral = onCall({ enforceAppCheck: true }, async (request) => {
  const auth = requireAuth(request);
  const code = String(request.data?.referralCode || '').trim().toUpperCase();
  if (!code) throw new HttpsError('invalid-argument', 'Thiếu mã giới thiệu.');
  const db = admin.firestore();

  const refQuery = await db.collection('public_profiles').where('referralCode', '==', code).limit(1).get();
  if (refQuery.empty) throw new HttpsError('not-found', 'Mã giới thiệu không hợp lệ.');
  const referrer = refQuery.docs[0].data();
  if (referrer.uid === auth.uid) {
    throw new HttpsError('invalid-argument', 'Không thể tự giới thiệu chính mình.');
  }

  const refDoc = db.collection('referrals').doc(auth.uid);
  const existing = await refDoc.get();
  if (existing.exists) throw new HttpsError('already-exists', 'Tài khoản đã được gắn người giới thiệu.');

  const now = admin.firestore.FieldValue.serverTimestamp();
  await refDoc.set({
    id: auth.uid,
    referrerId: referrer.uid,
    referredUserId: auth.uid,
    referredUsername: auth.token.email?.split('@')[0] || 'member',
    referralCode: code,
    status: 'registered',
    commissionPoints: 0,
    createdAt: now,
    updatedAt: now,
  });
  return { ok: true, referrerId: referrer.uid };
});

exports.processReferralReward = onCall({ enforceAppCheck: true }, async (request) => {
  const { auth, role } = await requireRole(request, ['ADMIN', 'SUPER_ADMIN', 'MODERATOR']);
  const { referralId } = request.data || {};
  const db = admin.firestore();

  await db.runTransaction(async (tx) => {
    const refDoc = db.collection('referrals').doc(referralId);
    const snap = await tx.get(refDoc);
    if (!snap.exists || snap.data().status === 'rewarded') {
      throw new HttpsError('failed-precondition', 'Bản ghi giới thiệu không hợp lệ hoặc đã trả thưởng.');
    }
    const r = snap.data();
    const sSnap = await tx.get(db.collection('system_settings').doc('global'));
    const bonus = sSnap.exists ? Number(sSnap.data().referralFixedBonus || 500) : 500;
    const wRef = db.collection('wallets').doc(r.referrerId);
    const wSnap = await tx.get(wRef);
    const before = wSnap.exists ? wSnap.data().availablePoints || 0 : 0;
    const after = before + bonus;
    const now = admin.firestore.FieldValue.serverTimestamp();

    tx.update(refDoc, { status: 'rewarded', commissionPoints: bonus, updatedAt: now });
    tx.update(wRef, {
      availablePoints: after,
      lifetimeEarned: admin.firestore.FieldValue.increment(bonus),
      updatedAt: now,
    });
    tx.set(db.collection('wallet_ledger').doc(`tx_ref_${referralId}`), {
      txId: `tx_ref_${referralId}`,
      userId: r.referrerId,
      type: 'REFERRAL_REWARD',
      amount: bonus,
      balanceBefore: before,
      balanceAfter: after,
      referenceId: referralId,
      description: `Hoa hồng giới thiệu thành viên ${r.referredUsername}`,
      status: 'completed',
      createdAt: now,
    });
    writeAuditLog(tx, {
      actorId: auth.uid,
      actorEmail: auth.token.email,
      actorRole: role,
      action: 'PROCESS_REFERRAL_REWARD',
      targetType: 'referrals',
      targetId: referralId,
      summary: `Trả hoa hồng ${bonus} LN POINT cho ${r.referrerId}`,
    });
  });

  return { ok: true };
});
