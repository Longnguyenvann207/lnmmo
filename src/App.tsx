/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { AppRoute } from './types';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ToastProvider } from './components/Toast';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PublicLayout } from './components/PublicLayout';
import { AppShell } from './components/AppShell';
import { LandingPage } from './pages/LandingPage';
import { AuthPages } from './pages/AuthPages';
import { AboutPage, GuidePage, LeaderboardPage, LegalPage } from './pages/PublicInfoPages';
import { DashboardPage } from './pages/DashboardPage';
import { TasksPage } from './pages/TasksPage';
import { WalletPage } from './pages/WalletPage';
import { WithdrawPage } from './pages/WithdrawPage';
import { CheckinPage } from './pages/CheckinPage';
import { ReferralsPage } from './pages/ReferralsPage';
import { NotificationsPage, ProfilePage, SupportPage } from './pages/SupportAndNotificationsPages';
import { AdminPage } from './pages/AdminPage';

const PROTECTED_ROUTES: AppRoute[] = [
  'dashboard',
  'tasks',
  'wallet',
  'withdraw',
  'checkin',
  'referrals',
  'notifications',
  'support',
  'profile',
  'admin',
];

function RouterView() {
  const { user, authReady, isStaff } = useAuth();
  const [route, setRoute] = useState<AppRoute>('landing');
  const [refCode, setRefCode] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const ref = params.get('ref');
    if (ref) {
      setRefCode(ref.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24));
      setRoute('register');
    }
  }, []);

  const navigate = (next: AppRoute) => {
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#080B12] text-white flex items-center justify-center">
        <div className="text-center">
          <div className="font-display text-xl font-bold text-white mb-2">LN MMO</div>
          <div className="text-xs text-[#94A3B8]">Đang đồng bộ phiên bảo mật…</div>
        </div>
      </div>
    );
  }

  // Redirect unauthenticated access from protected routes to login
  if (PROTECTED_ROUTES.includes(route) && !user) {
    return (
      <PublicLayout currentRoute="login" onNavigate={navigate}>
        <AuthPages mode="login" onNavigate={navigate} initialRefCode={refCode} />
      </PublicLayout>
    );
  }

  if ((PROTECTED_ROUTES.includes(route) || route === 'leaderboard') && user) {
    return (
      <AppShell currentRoute={route} onNavigate={navigate}>
        {route === 'dashboard' && <DashboardPage onNavigate={navigate} />}
        {route === 'tasks' && <TasksPage />}
        {route === 'wallet' && <WalletPage />}
        {route === 'withdraw' && <WithdrawPage />}
        {route === 'checkin' && <CheckinPage />}
        {route === 'referrals' && <ReferralsPage />}
        {route === 'leaderboard' && <LeaderboardPage embedded />}
        {route === 'notifications' && <NotificationsPage />}
        {route === 'support' && <SupportPage />}
        {route === 'profile' && <ProfilePage />}
        {route === 'admin' && (
          isStaff ? (
            <AdminPage />
          ) : (
            <div className="bg-[#111827] border border-rose-500/30 rounded-xl p-8 text-center">
              <h2 className="font-display text-lg font-bold text-white mb-2">Truy cập bị từ chối</h2>
              <p className="text-sm text-[#94A3B8]">
                Trang quản trị chỉ dành cho thành viên được cấp quyền RBAC (Support, Moderator, Finance, Admin, Super Admin).
              </p>
            </div>
          )
        )}
      </AppShell>
    );
  }

  return (
    <PublicLayout currentRoute={route} onNavigate={navigate}>
      {route === 'landing' && <LandingPage onNavigate={navigate} />}
      {route === 'about' && <AboutPage />}
      {route === 'guide' && <GuidePage />}
      {route === 'leaderboard' && <LeaderboardPage />}
      {route === 'terms' && <LegalPage type="terms" />}
      {route === 'privacy' && <LegalPage type="privacy" />}
      {route === 'login' && <AuthPages mode="login" onNavigate={navigate} initialRefCode={refCode} />}
      {route === 'register' && <AuthPages mode="register" onNavigate={navigate} initialRefCode={refCode} />}
    </PublicLayout>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <RouterView />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
