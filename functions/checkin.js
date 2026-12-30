const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const { requireAuth, checkRateLimit, getVietnamDateKey } = require('./security');

exports.dailyCheckin = onCall({ enforceAppCheck: true }, async (request) => {
  const auth = requireAuth(request);
  await checkRateLimit(auth.uid, 'daily_checkin', 5);
  const db = admin.firestore();
  const dateKey = getVietnamDateKey();
  const checkinId = `${auth.uid}_${dateKey}`;
  const checkinRef = db.collection('daily_checkins').doc(checkinId);

  return db.runTransaction(async (tx) => {
    const existing = await tx.get(checkinRef);
    if (existing.exists) throw new HttpsError('already-exists', 'Hôm nay bạn đã điểm danh rồi.');

    const settingsSnap = await tx.get(db.collection('system_settings').doc('global'));
    const cfg = settingsSnap.exists ? settingsSnap.data().checkinRewards || {} : {};
    const reward = Number(cfg.day1 || 100);
    const walletRef = db.collection('wallets').doc(auth.uid);
    const wSnap = await tx.get(walletRef);
    const before = wSnap.exists ? wSnap.data().availablePoints || 0 : 0;
    const after = before + reward;
    const now = admin.firestore.FieldValue.serverTimestamp();

    tx.set(checkinRef, {
      id: checkinId,
      userId: auth.uid,
      dateKey,
      streakDay: 1,
      rewardPoints: reward,
      timezone: 'Asia/Ho_Chi_Minh',
      createdAt: now,
    });
    tx.update(walletRef, {
      availablePoints: after,
      lifetimeEarned: admin.firestore.FieldValue.increment(reward),
      updatedAt: now,
    });
    tx.set(db.collection('wallet_ledger').doc(`tx_ci_${dateKey}_${auth.uid.slice(0, 8)}`), {
      txId: `tx_ci_${dateKey}_${auth.uid.slice(0, 8)}`,
      userId: auth.uid,
      type: 'CHECKIN_REWARD',
      amount: reward,
      balanceBefore: before,
      balanceAfter: after,
      referenceId: checkinId,
      description: `Điểm danh ngày ${dateKey}`,
      status: 'completed',
      createdAt: now,
    });
    return { dateKey, rewardPoints: reward };
  });
});
