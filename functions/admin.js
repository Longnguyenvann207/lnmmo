const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const { requireRole, writeAuditLog } = require('./security');

exports.setUserRole = onCall({ enforceAppCheck: true }, async (request) => {
  const { auth, role } = await requireRole(request, ['SUPER_ADMIN']);
  const { targetUid, targetEmail, newRole } = request.data || {};
  const allowed = ['USER', 'SUPPORT', 'MODERATOR', 'FINANCE', 'ADMIN', 'SUPER_ADMIN'];
  if (!targetUid || !allowed.includes(newRole)) {
    throw new HttpsError('invalid-argument', 'Thông tin phân quyền không hợp lệ.');
  }
  await admin.auth().setCustomUserClaims(targetUid, { role: newRole });
  await admin.firestore().collection('user_roles').doc(targetUid).set({
    uid: targetUid,
    email: String(targetEmail || ''),
    role: newRole,
    updatedBy: auth.uid,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });
  await writeAuditLog(null, {
    actorId: auth.uid,
    actorEmail: auth.token.email,
    actorRole: role,
    action: 'SET_USER_ROLE',
    targetType: 'user_roles',
    targetId: targetUid,
    summary: `Gán quyền ${newRole} cho ${targetEmail || targetUid}`,
  });
  return { ok: true };
});

exports.suspendUser = onCall({ enforceAppCheck: true }, async (request) => {
  const { auth, role } = await requireRole(request, ['ADMIN', 'SUPER_ADMIN']);
  const { targetUid, suspended } = request.data || {};
  await admin.firestore().collection('user_profiles').doc(targetUid).update({
    status: suspended ? 'suspended' : 'active',
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  });
  await admin.auth().updateUser(targetUid, { disabled: Boolean(suspended) });
  await writeAuditLog(null, {
    actorId: auth.uid,
    actorEmail: auth.token.email,
    actorRole: role,
    action: suspended ? 'SUSPEND_USER' : 'ACTIVATE_USER',
    targetType: 'user_profiles',
    targetId: targetUid,
    summary: suspended ? `Khóa tài khoản ${targetUid}` : `Mở khóa tài khoản ${targetUid}`,
  });
  return { ok: true };
});

exports.updateSystemSettings = onCall({ enforceAppCheck: true }, async (request) => {
  const { auth, role } = await requireRole(request, ['SUPER_ADMIN']);
  const data = request.data || {};
  await admin.firestore().collection('system_settings').doc('global').set({
    ...data,
    updatedBy: auth.uid,
    updatedAt: admin.firestore.FieldValue.serverTimestamp(),
  }, { merge: true });
  await writeAuditLog(null, {
    actorId: auth.uid,
    actorEmail: auth.token.email,
    actorRole: role,
    action: 'UPDATE_SYSTEM_SETTINGS',
    targetType: 'system_settings',
    targetId: 'global',
    summary: `Cập nhật cấu hình tỷ giá / rút tiền / điểm danh`,
  });
  return { ok: true };
});

exports.getAdminStatistics = onCall({ enforceAppCheck: true }, async (request) => {
  await requireRole(request, ['ADMIN', 'SUPER_ADMIN', 'FINANCE']);
  const db = admin.firestore();
  const [usersCount, tasksCount, pendingWd] = await Promise.all([
    db.collection('user_profiles').count().get(),
    db.collection('tasks').count().get(),
    db.collection('withdrawal_requests').where('status', '==', 'pending').count().get(),
  ]);
  return {
    totalUsers: usersCount.data().count,
    totalTasks: tasksCount.data().count,
    pendingWithdrawals: pendingWd.data().count,
  };
});
