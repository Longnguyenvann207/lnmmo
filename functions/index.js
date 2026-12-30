/**
 * LN MMO — Cloud Functions Gen 2 Entry Point
 * Deploy on a Firebase Blaze project: `firebase deploy --only functions`
 */
const admin = require('firebase-admin');
const { setGlobalOptions } = require('firebase-functions/v2');

admin.initializeApp();
setGlobalOptions({ region: 'asia-southeast1', maxInstances: 20 });

const authFns = require('./auth');
const taskFns = require('./tasks');
const walletFns = require('./wallet');
const checkinFns = require('./checkin');
const referralFns = require('./referral');
const withdrawalFns = require('./withdrawal');
const adminFns = require('./admin');

exports.createUserProfile = authFns.createUserProfile;
exports.createTaskSession = taskFns.createTaskSession;
exports.submitTask = taskFns.submitTask;
exports.verifyTaskCompletion = taskFns.verifyTaskCompletion;
exports.getWallet = walletFns.getWallet;
exports.dailyCheckin = checkinFns.dailyCheckin;
exports.registerReferral = referralFns.registerReferral;
exports.processReferralReward = referralFns.processReferralReward;
exports.createWithdrawal = withdrawalFns.createWithdrawal;
exports.cancelWithdrawal = withdrawalFns.cancelWithdrawal;
exports.approveWithdrawal = withdrawalFns.approveWithdrawal;
exports.rejectWithdrawal = withdrawalFns.rejectWithdrawal;
exports.markWithdrawalPaid = withdrawalFns.markWithdrawalPaid;
exports.setUserRole = adminFns.setUserRole;
exports.suspendUser = adminFns.suspendUser;
exports.updateSystemSettings = adminFns.updateSystemSettings;
exports.getAdminStatistics = adminFns.getAdminStatistics;
