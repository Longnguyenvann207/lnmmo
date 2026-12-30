/**
 * LN MMO — Phase 0 Firestore Security Rules Test Suite (Dirty Dozen)
 * Run against Firebase Emulator Suite with @firebase/rules-unit-testing installed in test environment.
 */
import fs from 'fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';

let testEnv: RulesTestEnvironment;

export async function runDirtyDozenSuite() {
  testEnv = await initializeTestEnvironment({
    projectId: 'ln-mmo-rules-test',
    firestore: {
      rules: fs.readFileSync('firestore.rules', 'utf8'),
    },
  });

  const alice = testEnv.authenticatedContext('alice', {
    email: 'alice@example.com',
    email_verified: true,
  });
  const bob = testEnv.authenticatedContext('bob', {
    email: 'bob@example.com',
    email_verified: true,
  });
  const spoofAdmin = testEnv.authenticatedContext('spoof', {
    email: 'longnguyenvann207@gmail.com',
    email_verified: false,
  });

  // Seed baseline docs with rules disabled
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const adminDb = ctx.firestore();
    await setDoc(doc(adminDb, 'user_profiles', 'alice'), {
      uid: 'alice',
      fullName: 'Alice',
      username: 'alice',
      email: 'alice@example.com',
      phone: '0900000001',
      referralCode: 'LNALICE',
      status: 'active',
      emailVerified: true,
      acceptedTerms: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, 'bank_accounts', 'bank_alice'), {
      id: 'bank_alice',
      userId: 'alice',
      bankName: 'Vietcombank',
      accountNumber: '1234567890',
      accountHolder: 'ALICE',
      isDefault: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await setDoc(doc(adminDb, 'wallet_ledger', 'tx1'), {
      txId: 'tx1',
      userId: 'alice',
      type: 'TASK_REWARD',
      amount: 1000,
      balanceBefore: 0,
      balanceAfter: 1000,
      referenceId: 's1',
      description: 'Seeded ledger',
      status: 'completed',
      createdAt: new Date(),
    });
  });

  // 1. Self-Admin Promotion
  await assertFails(
    setDoc(doc(alice.firestore(), 'user_roles', 'alice'), {
      uid: 'alice',
      role: 'SUPER_ADMIN',
      email: 'alice@example.com',
      updatedBy: 'alice',
      updatedAt: serverTimestamp(),
    }),
  );

  // 2. Shadow Field Injection on Profile
  await assertFails(
    updateDoc(doc(alice.firestore(), 'user_profiles', 'alice'), {
      fullName: 'Alice Hack',
      isAdmin: true,
      updatedAt: serverTimestamp(),
    }),
  );

  // 3. Cross-User PII Read
  await assertFails(getDoc(doc(bob.firestore(), 'user_profiles', 'alice')));

  // 4. Cross-User Bank Account Read
  await assertFails(getDoc(doc(bob.firestore(), 'bank_accounts', 'bank_alice')));

  // 5. Arbitrary Wallet Minting on create
  await assertFails(
    setDoc(doc(bob.firestore(), 'wallets', 'bob'), {
      uid: 'bob',
      pendingPoints: 0,
      availablePoints: 999999,
      lockedPoints: 0,
      lifetimeEarned: 999999,
      redeemedPoints: 0,
      updatedAt: serverTimestamp(),
    }),
  );

  // 6. Ledger Tampering (update/delete)
  await assertFails(deleteDoc(doc(alice.firestore(), 'wallet_ledger', 'tx1')));

  // 7. Forged Admin Log
  await assertFails(
    setDoc(doc(alice.firestore(), 'admin_logs', 'log_fake'), {
      id: 'log_fake',
      actorId: 'alice',
      actorEmail: 'alice@example.com',
      actorRole: 'ADMIN',
      action: 'FAKE',
      targetType: 'x',
      targetId: 'y',
      summary: 'fake',
      createdAt: serverTimestamp(),
    }),
  );

  // 8. Unverified Admin Email Spoof
  await assertFails(getDoc(doc(spoofAdmin.firestore(), 'user_profiles', 'alice')));

  // Valid baseline read for owner
  await assertSucceeds(getDoc(doc(alice.firestore(), 'user_profiles', 'alice')));

  await testEnv.cleanup();
}
