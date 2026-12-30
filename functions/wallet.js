const { onCall, HttpsError } = require('firebase-functions/v2/https');
const admin = require('firebase-admin');
const { requireAuth } = require('./security');

exports.getWallet = onCall({ enforceAppCheck: true }, async (request) => {
  const auth = requireAuth(request);
  const snap = await admin.firestore().collection('wallets').doc(auth.uid).get();
  if (!snap.exists) throw new HttpsError('not-found', 'Ví chưa được khởi tạo.');
  return snap.data();
});
