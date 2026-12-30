import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  User,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signOut,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
  serverTimestamp,
  collection,
  query,
  where,
  limit,
  getDocs,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
  OperationType,
  handleFirestoreError,
} from '../lib/firebase';
import {
  NotificationDoc,
  PublicProfile,
  SystemSettingsDoc,
  UserPrivateProfile,
  UserRoleType,
  WalletDoc,
} from '../types';
import { DEFAULT_SYSTEM_SETTINGS } from '../lib/constants';
import { safeId } from '../lib/utils';
import { clearSheetsAccessToken } from '../lib/googleSheets';

interface RegisterPayload {
  fullName: string;
  username: string;
  email: string;
  phone: string;
  password: string;
  referralCode?: string;
}

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  profile: UserPrivateProfile | null;
  publicProfile: PublicProfile | null;
  wallet: WalletDoc | null;
  role: UserRoleType;
  settings: SystemSettingsDoc;
  isStaff: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isModerator: boolean;
  isFinance: boolean;
  isSupport: boolean;
  notifications: NotificationDoc[];
  unreadNotificationsCount: number;
  markNotificationAsReadLocal: (notificationId: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  signInGoogle: (referralCode?: string) => Promise<void>;
  signInEmail: (email: string, password: string) => Promise<void>;
  registerEmail: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  resendVerification: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function makeReferralCode(uid: string): string {
  return `LN${uid.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase()}`;
}

function makeUsernameFromEmail(email: string, uid: string): string {
  const prefix = (email.split('@')[0] || 'member').toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 16);
  const base = prefix.length >= 3 ? prefix : 'member';
  return `${base}_${uid.slice(0, 5).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`;
}

async function ensureUserDocuments(
  firebaseUser: User,
  overrides?: { fullName?: string; username?: string; phone?: string; referralCode?: string },
) {
  const uid = firebaseUser.uid;
  const profileRef = doc(db, 'user_profiles', uid);
  const publicRef = doc(db, 'public_profiles', uid);
  const walletRef = doc(db, 'wallets', uid);

  let existingProfile;
  try {
    existingProfile = await getDoc(profileRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `user_profiles/${uid}`);
  }

  if (!existingProfile.exists()) {
    const cleanUsername = (overrides?.username || makeUsernameFromEmail(firebaseUser.email || '', uid))
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '');
    const fullName = (overrides?.fullName || firebaseUser.displayName || cleanUsername).slice(0, 100);
    const refCode = makeReferralCode(uid);
    const incomingRefCode = (overrides?.referralCode || '').trim().toUpperCase().slice(0, 24);

    // Reserve username if available
    const usernameRef = doc(db, 'usernames', cleanUsername);
    const uSnap = await getDoc(usernameRef);
    const finalUsername = uSnap.exists() && uSnap.data().uid !== uid
      ? `${cleanUsername.slice(0, 22)}_${uid.slice(0, 6).toLowerCase()}`
      : cleanUsername;

    const finalUsernameRef = doc(db, 'usernames', finalUsername);
    try {
      await setDoc(finalUsernameRef, {
        uid,
        username: finalUsername,
        createdAt: serverTimestamp(),
      });
    } catch {
      // Ignore collision if already owned by self
    }

    const privateData: Record<string, unknown> = {
      uid,
      fullName,
      username: finalUsername,
      email: firebaseUser.email || '',
      phone: (overrides?.phone || '').slice(0, 20),
      referralCode: refCode,
      status: 'active',
      emailVerified: Boolean(firebaseUser.emailVerified),
      acceptedTerms: true,
      lastLoginAt: serverTimestamp(),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (incomingRefCode) privateData.referredByCode = incomingRefCode;

    try {
      await setDoc(profileRef, privateData);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `user_profiles/${uid}`);
    }

    const pubSnap = await getDoc(publicRef);
    if (!pubSnap.exists()) {
      try {
        await setDoc(publicRef, {
          uid,
          username: finalUsername,
          displayName: fullName.slice(0, 80),
          referralCode: refCode,
          level: 'Starter',
          lifetimeEarned: 0,
          tasksCompleted: 0,
          referralCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `public_profiles/${uid}`);
      }
    }

    const walSnap = await getDoc(walletRef);
    if (!walSnap.exists()) {
      try {
        await setDoc(walletRef, {
          uid,
          pendingPoints: 0,
          availablePoints: 0,
          lockedPoints: 0,
          lifetimeEarned: 0,
          redeemedPoints: 0,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `wallets/${uid}`);
      }
    }

    // Attribution if referred by valid non-self referral code
    if (incomingRefCode && incomingRefCode !== refCode) {
      try {
        const q = query(
          collection(db, 'public_profiles'),
          where('referralCode', '==', incomingRefCode),
          limit(1),
        );
        const refSnap = await getDocs(q);
        if (!refSnap.empty) {
          const referrer = refSnap.docs[0].data() as PublicProfile;
          if (referrer.uid !== uid) {
            const refRecordId = `ref_${uid}`;
            await setDoc(doc(db, 'referrals', refRecordId), {
              id: refRecordId,
              referrerId: referrer.uid,
              referredUserId: uid,
              referredUsername: finalUsername,
              referralCode: incomingRefCode,
              status: 'registered',
              commissionPoints: 0,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch (refErr) {
        console.warn('Referral attribution skipped:', refErr);
      }
    }

    // Welcome notification
    try {
      const nId = safeId('notif');
      await setDoc(doc(db, 'notifications', nId), {
        id: nId,
        userId: uid,
        title: 'Chào mừng gia nhập LN MMO',
        message: 'Tài khoản và ví LN POINT của bạn đã sẵn sàng. Hãy điểm danh mỗi ngày hoặc khám phá nhiệm vụ mới.',
        category: 'system',
        read: false,
        createdAt: serverTimestamp(),
      });
    } catch {
      // non-critical
    }
  } else {
    try {
      await updateDoc(profileRef, {
        emailVerified: Boolean(firebaseUser.emailVerified),
        lastLoginAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch {
      // non-critical login timestamp sync
    }
  }
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserPrivateProfile | null>(null);
  const [publicProfile, setPublicProfile] = useState<PublicProfile | null>(null);
  const [wallet, setWallet] = useState<WalletDoc | null>(null);
  const [role, setRole] = useState<UserRoleType>('USER');
  const [settings, setSettings] = useState<SystemSettingsDoc>(DEFAULT_SYSTEM_SETTINGS);
  const [notifications, setNotifications] = useState<NotificationDoc[]>([]);

  // Load public system settings once
  useEffect(() => {
    const loadSettings = async () => {
      try {
        const snap = await getDoc(doc(db, 'system_settings', 'global'));
        if (snap.exists()) {
          setSettings({ ...DEFAULT_SYSTEM_SETTINGS, ...(snap.data() as Partial<SystemSettingsDoc>) });
        }
      } catch {
        // Use safe display defaults until Super Admin configures global settings
      }
    };
    void loadSettings();
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
      if (!firebaseUser) {
        clearSheetsAccessToken();
        setProfile(null);
        setPublicProfile(null);
        setWallet(null);
        setNotifications([]);
        setRole('USER');
      }
    });
    return unsub;
  }, []);

  // Subscribe to user's private profile, public profile, wallet, and role
  useEffect(() => {
    if (!authReady || !user) return;
    const uid = user.uid;

    const resolveRole = async () => {
      if (user.emailVerified && user.email === BOOTSTRAPPED_SUPER_ADMIN_EMAIL) {
        setRole('SUPER_ADMIN');
        return;
      }
      try {
        const rSnap = await getDoc(doc(db, 'user_roles', uid));
        if (rSnap.exists()) {
          setRole((rSnap.data().role as UserRoleType) || 'USER');
        } else {
          setRole('USER');
        }
      } catch {
        setRole('USER');
      }
    };
    void resolveRole();

    const unsubProfile = onSnapshot(
      doc(db, 'user_profiles', uid),
      (snap) => {
        setProfile(snap.exists() ? (snap.data() as UserPrivateProfile) : null);
      },
      (err) => {
        console.warn('Profile listener notice:', err.message);
      },
    );

    const unsubPublic = onSnapshot(
      doc(db, 'public_profiles', uid),
      (snap) => {
        setPublicProfile(snap.exists() ? (snap.data() as PublicProfile) : null);
      },
      (err) => {
        console.warn('Public profile listener notice:', err.message);
      },
    );

    const unsubWallet = onSnapshot(
      doc(db, 'wallets', uid),
      (snap) => {
        setWallet(snap.exists() ? (snap.data() as WalletDoc) : null);
      },
      (err) => {
        console.warn('Wallet listener notice:', err.message);
      },
    );

    const notifQuery = query(
      collection(db, 'notifications'),
      where('userId', '==', uid),
      limit(40),
    );
    const unsubNotifs = onSnapshot(
      notifQuery,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as NotificationDoc)
          .sort((a, b) => {
            const ta =
              a.createdAt && typeof a.createdAt === 'object' && 'toMillis' in a.createdAt
                ? (a.createdAt as { toMillis: () => number }).toMillis()
                : a.createdAt instanceof Date
                  ? a.createdAt.getTime()
                  : 0;
            const tb =
              b.createdAt && typeof b.createdAt === 'object' && 'toMillis' in b.createdAt
                ? (b.createdAt as { toMillis: () => number }).toMillis()
                : b.createdAt instanceof Date
                  ? b.createdAt.getTime()
                  : 0;
            return tb - ta;
          });
        setNotifications(list);
      },
      (err) => {
        console.warn('Notifications listener notice:', err.message);
      },
    );

    return () => {
      unsubProfile();
      unsubPublic();
      unsubWallet();
      unsubNotifs();
    };
  }, [authReady, user]);

  const signInGoogle = useCallback(async (referralCode?: string) => {
    const cred = await signInWithPopup(auth, googleProvider);
    await ensureUserDocuments(cred.user, { referralCode });
  }, []);

  const signInEmail = useCallback(async (email: string, password: string) => {
    const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
    await ensureUserDocuments(cred.user);
  }, []);

  const registerEmail = useCallback(async (payload: RegisterPayload) => {
    const cleanUsername = payload.username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,32}$/.test(cleanUsername)) {
      throw new Error('Username phải từ 3–32 ký tự chữ thường, số hoặc dấu gạch dưới.');
    }
    const uSnap = await getDoc(doc(db, 'usernames', cleanUsername));
    if (uSnap.exists()) {
      throw new Error('Username này đã được sử dụng. Vui lòng chọn tên khác.');
    }
    const cred = await createUserWithEmailAndPassword(auth, payload.email.trim(), payload.password);
    await updateProfile(cred.user, { displayName: payload.fullName.trim() });
    await sendEmailVerification(cred.user);
    await ensureUserDocuments(cred.user, {
      fullName: payload.fullName.trim(),
      username: cleanUsername,
      phone: payload.phone.trim(),
      referralCode: payload.referralCode,
    });
  }, []);

  const logout = useCallback(async () => {
    clearSheetsAccessToken();
    await signOut(auth);
  }, []);

  const resendVerification = useCallback(async () => {
    if (!auth.currentUser) throw new Error('Bạn chưa đăng nhập.');
    await sendEmailVerification(auth.currentUser);
  }, []);

  const resetPassword = useCallback(async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!auth.currentUser) return;
    await auth.currentUser.reload();
    const sSnap = await getDoc(doc(db, 'system_settings', 'global'));
    if (sSnap.exists()) {
      setSettings({ ...DEFAULT_SYSTEM_SETTINGS, ...(sSnap.data() as Partial<SystemSettingsDoc>) });
    }
  }, []);

  const markNotificationAsReadLocal = useCallback(async (notificationId: string) => {
    try {
      await updateDoc(doc(db, 'notifications', notificationId), { read: true });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
    }
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    const unread = notifications.filter((n) => !n.read);
    if (unread.length === 0) return;
    try {
      const batch = writeBatch(db);
      for (const n of unread) {
        batch.update(doc(db, 'notifications', n.id), { read: true });
      }
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'notifications');
    }
  }, [notifications]);

  const unreadNotificationsCount = notifications.filter((n) => !n.read).length;

  const isSuperAdmin = role === 'SUPER_ADMIN';
  const isAdmin = isSuperAdmin || role === 'ADMIN';
  const isModerator = isAdmin || role === 'MODERATOR';
  const isFinance = isSuperAdmin || isAdmin || role === 'FINANCE';
  const isSupport = isAdmin || role === 'SUPPORT';
  const isStaff = isSuperAdmin || isAdmin || isModerator || isFinance || isSupport;

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        profile,
        publicProfile,
        wallet,
        role,
        settings,
        isStaff,
        isAdmin,
        isSuperAdmin,
        isModerator,
        isFinance,
        isSupport,
        notifications,
        unreadNotificationsCount,
        markNotificationAsReadLocal,
        markAllNotificationsRead,
        signInGoogle,
        signInEmail,
        registerEmail,
        logout,
        resendVerification,
        resetPassword,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
