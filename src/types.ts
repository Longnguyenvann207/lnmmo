export type UserRoleType =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'MODERATOR'
  | 'FINANCE'
  | 'SUPPORT'
  | 'USER';

export type MembershipLevel = 'Starter' | 'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond';

export type TaskCategory = 'LINK' | 'WEBSITE' | 'SOCIAL' | 'SURVEY' | 'SPECIAL';

export type TaskStatus = 'active' | 'paused' | 'expired';

export type TaskSessionStatus =
  | 'in_progress'
  | 'pending_verification'
  | 'completed'
  | 'rejected'
  | 'expired';

export type LedgerType =
  | 'TASK_REWARD'
  | 'CHECKIN_REWARD'
  | 'REFERRAL_REWARD'
  | 'ADMIN_ADJUSTMENT'
  | 'WITHDRAWAL_LOCK'
  | 'WITHDRAWAL_REFUND'
  | 'WITHDRAWAL_SETTLEMENT'
  | 'POINT_CONVERSION';

export type WithdrawalStatus =
  | 'pending'
  | 'processing'
  | 'approved'
  | 'paid'
  | 'rejected'
  | 'cancelled';

export interface PublicProfile {
  uid: string;
  username: string;
  displayName: string;
  referralCode: string;
  level: MembershipLevel;
  lifetimeEarned: number;
  tasksCompleted: number;
  referralCount: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface UserPrivateProfile {
  uid: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  referralCode: string;
  referredByCode?: string;
  status: 'active' | 'suspended' | 'pending_verification';
  emailVerified: boolean;
  acceptedTerms: boolean;
  lastLoginAt?: unknown;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface UserRoleDoc {
  uid: string;
  role: UserRoleType;
  email: string;
  updatedBy: string;
  updatedAt: unknown;
}

export interface WalletDoc {
  uid: string;
  pendingPoints: number;
  availablePoints: number;
  lockedPoints: number;
  lifetimeEarned: number;
  redeemedPoints: number;
  updatedAt: unknown;
}

export interface WalletLedgerEntry {
  txId: string;
  userId: string;
  type: LedgerType;
  amount: number;
  balanceBefore: number;
  balanceAfter: number;
  referenceId: string;
  description: string;
  status: 'completed' | 'pending' | 'reversed';
  createdAt: unknown;
}

export interface TaskDoc {
  id: string;
  title: string;
  description: string;
  category: TaskCategory;
  rewardPoints: number;
  estimatedMinutes: number;
  quotaTotal: number;
  quotaUsed: number;
  partnerName: string;
  verificationMode: 'WEBHOOK_VERIFIED' | 'MANUAL_REVIEW';
  targetUrl: string;
  instructions: string;
  conditions: string;
  featured: boolean;
  status: TaskStatus;
  expiresAt?: string;
  createdBy: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface TaskSessionDoc {
  sessionId: string;
  taskId: string;
  taskTitle: string;
  taskCategory: TaskCategory;
  userId: string;
  rewardPoints: number;
  trackingCode: string;
  status: TaskSessionStatus;
  proofText?: string;
  proofUrl?: string;
  reviewNote?: string;
  reviewedBy?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface BankAccountDoc {
  id: string;
  userId: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  isDefault: boolean;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface WithdrawalDoc {
  id: string;
  userId: string;
  userEmail: string;
  pointsRequested: number;
  rateSnapshotPointsPerVnd: number;
  grossVnd: number;
  feeVnd: number;
  netVnd: number;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  note?: string;
  status: WithdrawalStatus;
  paymentReference?: string;
  rejectionReason?: string;
  processedBy?: string;
  accountVerificationStatus?: 'unverified' | 'verified' | 'mismatch' | 'manual';
  verifiedAccountName?: string;
  payoutMode?: 'auto' | 'manual';
  receiptUrl?: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface DailyCheckinDoc {
  id: string;
  userId: string;
  dateKey: string;
  streakDay: number;
  rewardPoints: number;
  timezone: string;
  createdAt: unknown;
}

export interface ReferralDoc {
  id: string;
  referrerId: string;
  referredUserId: string;
  referredUsername: string;
  referralCode: string;
  status: 'registered' | 'qualified' | 'rewarded' | 'flagged';
  commissionPoints: number;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface NotificationDoc {
  id: string;
  userId: string;
  title: string;
  message: string;
  category: 'reward' | 'withdrawal' | 'task' | 'referral' | 'system' | 'support';
  read: boolean;
  createdAt: unknown;
}

export interface SupportTicketDoc {
  id: string;
  userId: string;
  userEmail: string;
  subject: string;
  category: 'task' | 'withdrawal' | 'account' | 'referral' | 'other';
  priority: 'low' | 'medium' | 'high';
  status: 'open' | 'in_progress' | 'resolved' | 'closed';
  lastMessagePreview: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface SupportMessageDoc {
  id: string;
  ticketId: string;
  senderId: string;
  senderRole: 'USER' | 'SUPPORT' | 'ADMIN' | 'SUPER_ADMIN';
  senderName: string;
  body: string;
  createdAt: unknown;
}

export interface SystemSettingsDoc {
  pointsPerVnd: number;
  minWithdrawalPoints: number;
  maxWithdrawalPoints: number;
  dailyWithdrawalLimitPoints?: number;
  requireVerifiedEmailForWithdrawal?: boolean;
  withdrawalFeePercent: number;
  withdrawalFixedFeeVnd: number;
  timezone: string;
  checkinRewards: {
    day1: number;
    day3: number;
    day7: number;
    day15: number;
    day30: number;
  };
  referralFixedBonus: number;
  referralPercent: number;
  announcement?: string;
  updatedBy?: string;
  updatedAt?: unknown;
}

export interface AdminLogDoc {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: unknown;
}

export interface AnnouncementDoc {
  id: string;
  title: string;
  body: string;
  category: 'news' | 'policy' | 'campaign' | 'maintenance';
  published: boolean;
  createdBy: string;
  createdAt: unknown;
}

export interface FraudReportDoc {
  id: string;
  reporterId: string;
  targetUserId?: string;
  reason: string;
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
  createdAt: unknown;
}

export type AppRoute =
  | 'landing'
  | 'about'
  | 'guide'
  | 'leaderboard'
  | 'terms'
  | 'privacy'
  | 'login'
  | 'register'
  | 'dashboard'
  | 'tasks'
  | 'wallet'
  | 'withdraw'
  | 'checkin'
  | 'referrals'
  | 'notifications'
  | 'support'
  | 'profile'
  | 'admin';
