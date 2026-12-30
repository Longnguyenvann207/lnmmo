const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const { requireAuth, checkRateLimit } = require('./security');

exports.createUserProfile = onCall({ enforceAppCheck: true }, async (request) => {
  const auth = requireAuth(request);
  await checkRateLimit(auth.uid, 'create_profile', 5);

  const { fullName, username, phone = '', referredByCode = '' } = request.data || {};
  const cleanUsername = String(username || '').trim().toLowerCase();
  if (!/^[a-z0-9_]{3,32}$/.test(cleanUsername)) {
    throw new HttpsError('invalid-argument', 'Username phải từ 3–32 ký tự chữ thường, số hoặc dấu gạch dưới.');
  }

  const db = admin.firestore();
  const uid = auth.uid;
  const referralCode = `LN${uid.slice(0, 6).toUpperCase()}`;

  await db.runTransaction(async (tx) => {
    const usernameRef = db.collection('usernames').doc(cleanUsername);
    const usernameSnap = await tx.get(usernameRef);
    if (usernameSnap.exists && usernameSnap.data().uid !== uid) {
      throw new HttpsError('already-exists', 'Username này đã được sử dụng.');
    }

    const now = admin.firestore.FieldValue.serverTimestamp();
    tx.set(usernameRef, { uid, username: cleanUsername, createdAt: now });
    tx.set(db.collection('user_profiles').doc(uid), {
      uid,
      fullName: String(fullName || auth.token.name || cleanUsername).slice(0, 100),
      username: cleanUsername,
      email: auth.token.email || '',
      phone: String(phone).slice(0, 20),
      referralCode,
      referredByCode: String(referredByCode || '').toUpperCase().slice(0, 24),
      status: 'active',
      emailVerified: Boolean(auth.token.email_verified),
      acceptedTerms: true,
      lastLoginAt: now,
      createdAt: now,
      updatedAt: now,
    });
    tx.set(db.collection('public_profiles').doc(uid), {
      uid,
      username: cleanUsername,
      displayName: String(fullName || cleanUsername).slice(0, 80),
      referralCode,
      level: 'Starter',
      lifetimeEarned: 0,
      tasksCompleted: 0,
      referralCount: 0,
      createdAt: now,
      updatedAt: now,
    });
    tx.set(db.collection('wallets').doc(uid), {
      uid,
      pendingPoints: 0,
      availablePoints: 0,
      lockedPoints: 0,
      lifetimeEarned: 0,
      redeemedPoints: 0,
      updatedAt: now,
    });
  });

  return { ok: true, referralCode };
});
