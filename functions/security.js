const { HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');

const db = () => admin.firestore();

const ROLE_HIERARCHY = {
  USER: 0,
  SUPPORT: 1,
  MODERATOR: 2,
  FINANCE: 3,
  ADMIN: 4,
  SUPER_ADMIN: 5,
};

function requireAuth(request) {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Bạn cần đăng nhập để thực hiện thao tác này.');
  }
  return request.auth;
}

async function getUserRole(uid) {
  const snap = await db().collection('user_roles').doc(uid).get();
  if (!snap.exists) return 'USER';
  return snap.data().role || 'USER';
}

async function requireRole(request, allowedRoles) {
  const auth = requireAuth(request);
  const role = await getUserRole(auth.uid);
  const claimRole = auth.token?.role;
  const effectiveRole = (ROLE_HIERARCHY[claimRole] || 0) > (ROLE_HIERARCHY[role] || 0) ? claimRole : role;
  if (!allowedRoles.includes(effectiveRole)) {
    throw new HttpsError('permission-denied', 'Bạn không có quyền thực hiện thao tác quản trị này.');
  }
  return { auth, role: effectiveRole };
}

async function checkRateLimit(uid, actionKey, maxPerMinute = 20) {
  const now = Date.now();
  const bucket = Math.floor(now / 60000);
  const ref = db().collection('rate_limits').doc(`${uid}_${actionKey}_${bucket}`);
  await db().runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const count = snap.exists ? snap.data().count || 0 : 0;
    if (count >= maxPerMinute) {
      throw new HttpsError('resource-exhausted', 'Quá nhiều yêu cầu trong thời gian ngắn. Vui lòng thử lại sau.');
    }
    tx.set(ref, {
      uid,
      actionKey,
      count: count + 1,
      expiresAt: admin.firestore.Timestamp.fromMillis(now + 120000),
      updatedAt: admin.firestore.FieldValue.serverTimestamp(),
    }, { merge: true });
  });
}

async function writeAuditLog(txOrNull, { actorId, actorEmail, actorRole, action, targetType, targetId, summary }) {
  const id = `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const ref = db().collection('admin_logs').doc(id);
  const payload = {
    id,
    actorId,
    actorEmail: actorEmail || '',
    actorRole,
    action,
    targetType,
    targetId,
    summary: String(summary || '').slice(0, 400),
    createdAt: admin.firestore.FieldValue.serverTimestamp(),
  };
  if (txOrNull) {
    txOrNull.set(ref, payload);
  } else {
    await ref.set(payload);
  }
}

function getVietnamDateKey(date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(date);
}

module.exports = {
  requireAuth,
  requireRole,
  getUserRole,
  checkRateLimit,
  writeAuditLog,
  getVietnamDateKey,
  ROLE_HIERARCHY,
};
