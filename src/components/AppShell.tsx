import React, { useState } from 'react';
import {
  LayoutDashboard,
  ListChecks,
  Wallet,
  ArrowUpRight,
  CalendarCheck,
  Users,
  Bell,
  LifeBuoy,
  UserCircle,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  Home,
  Trophy,
} from 'lucide-react';
import { AppRoute } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { formatPoints, parseFriendlyError } from '../lib/utils';
import { useToast } from './Toast';
import { VipTierBadge } from './VipTierBadge';

interface AppShellProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  children: React.ReactNode;
}

const ROUTE_TITLES: Partial<Record<AppRoute, string>> = {
  dashboard: 'Tổng quan',
  tasks: 'Nhiệm vụ Hybrid MMO',
  wallet: 'Ví LN POINT & Sổ cái',
  withdraw: 'Quy đổi & Rút tiền VNĐ',
  checkin: 'Điểm danh hàng ngày',
  referrals: 'Chương trình giới thiệu',
  leaderboard: 'Bảng xếp hạng thành viên',
  notifications: 'Thông báo',
  support: 'Hỗ trợ & Ticket',
  profile: 'Hồ sơ tài khoản',
  admin: 'Admin Control Panel',
};

export function AppShell({ currentRoute, onNavigate, children }: AppShellProps) {
  const { user, profile, publicProfile, wallet, role, isStaff, unreadNotificationsCount, logout, resendVerification } = useAuth();
  const { showToast } = useToast();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const navItems: Array<{ route: AppRoute; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { route: 'dashboard', label: 'Tổng quan', icon: LayoutDashboard },
    { route: 'tasks', label: 'Nhiệm vụ', icon: ListChecks },
    { route: 'wallet', label: 'Ví & Ledger', icon: Wallet },
    { route: 'withdraw', label: 'Rút tiền VNĐ', icon: ArrowUpRight },
    { route: 'checkin', label: 'Điểm danh', icon: CalendarCheck },
    { route: 'referrals', label: 'Giới thiệu', icon: Users },
    { route: 'leaderboard', label: 'Xếp hạng', icon: Trophy },
    { route: 'notifications', label: 'Thông báo', icon: Bell },
    { route: 'support', label: 'Hỗ trợ', icon: LifeBuoy },
    { route: 'profile', label: 'Tài khoản', icon: UserCircle },
  ];

  const handleNav = (route: AppRoute) => {
    setDrawerOpen(false);
    onNavigate(route);
  };

  const handleLogout = async () => {
    await logout();
    onNavigate('landing');
  };

  const handleResend = async () => {
    try {
      await resendVerification();
      showToast('Đã gửi lại email xác minh tài khoản.', 'success');
    } catch (err) {
      showToast(parseFriendlyError(err), 'error');
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#0B0F18] border-r border-white/8">
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/8">
        <button
          onClick={() => handleNav('dashboard')}
          className="font-display text-lg font-bold tracking-tight text-white hover:text-[#D4AF37] transition-colors cursor-pointer whitespace-nowrap"
        >
          LN MMO
        </button>
        <button
          onClick={() => setDrawerOpen(false)}
          className="lg:hidden p-1.5 text-[#94A3B8] hover:text-white"
          aria-label="Đóng menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="px-4 py-4 border-b border-white/6">
        <div className="text-xs text-[#94A3B8] mb-1">Số dư khả dụng</div>
        <div className="font-mono text-lg font-semibold text-[#D4AF37] tabular-nums">
          {formatPoints(wallet?.availablePoints || 0)} PT
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = currentRoute === item.route;
          const showBadge = item.route === 'notifications' && unreadNotificationsCount > 0;
          return (
            <button
              key={item.route}
              onClick={() => handleNav(item.route)}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-[#D4AF37]/12 text-[#D4AF37]'
                  : 'text-[#94A3B8] hover:bg-white/[0.04] hover:text-white'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {showBadge && (
                <span className="px-1.5 py-0.5 min-w-[20px] rounded text-[10px] font-mono font-bold leading-none text-center bg-[#D4AF37] text-[#080B12] tabular-nums shrink-0">
                  {unreadNotificationsCount > 99 ? '99+' : unreadNotificationsCount}
                </span>
              )}
            </button>
          );
        })}

        {isStaff && (
          <div className="pt-4 mt-4 border-t border-white/8">
            <button
              onClick={() => handleNav('admin')}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors cursor-pointer whitespace-nowrap ${
                currentRoute === 'admin'
                  ? 'bg-[#00D4FF]/12 text-[#00D4FF]'
                  : 'text-[#00D4FF]/80 hover:bg-[#00D4FF]/8 hover:text-[#00D4FF]'
              }`}
            >
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>Quản trị ({role})</span>
            </button>
          </div>
        )}
      </nav>

      <div className="p-3 border-t border-white/8 space-y-1">
        <button
          onClick={() => handleNav('landing')}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs text-[#94A3B8] hover:text-white hover:bg-white/[0.04] transition-colors cursor-pointer"
        >
          <Home className="w-4 h-4" />
          <span>Trang chủ</span>
        </button>
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs text-rose-300 hover:text-rose-200 hover:bg-rose-500/10 transition-colors cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Đăng xuất</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#080B12] text-white flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-60 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full">{sidebarContent}</div>
          <div
            className="flex-1 bg-black/60"
            onClick={() => setDrawerOpen(false)}
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 border-b border-white/8 bg-[#080B12]/90 backdrop-blur-md px-5 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setDrawerOpen(true)}
              className="lg:hidden p-2 -ml-2 text-[#94A3B8] hover:text-white"
              aria-label="Mở menu điều hướng"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm font-medium text-white truncate">
              <span className="text-[#94A3B8] font-normal">LN MMO / </span>
              {ROUTE_TITLES[currentRoute] || 'Bảng điều khiển'}
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <button
              onClick={() => handleNav('profile')}
              className="flex items-center gap-2.5 text-right cursor-pointer"
            >
              <div className="hidden sm:block">
                <div className="text-xs font-medium text-white leading-tight truncate max-w-[160px]">
                  {profile?.fullName || user?.displayName || 'Thành viên'}
                </div>
                <div className="text-[11px] text-[#94A3B8] font-mono">
                  {user?.emailVerified ? 'Đã xác minh' : 'Chưa xác minh email'} · {role}
                </div>
              </div>
              <VipTierBadge level={publicProfile?.level} size="sm" />
            </button>
          </div>
        </header>

        {user && !user.emailVerified && (
          <div className="bg-[#D4AF37]/10 border-b border-[#D4AF37]/30 px-5 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#F5DE93]">
            <span>Email của bạn chưa được xác minh. Hãy xác minh email để mở đầy đủ quyền bảo mật và quản trị.</span>
            <button
              onClick={handleResend}
              className="font-semibold underline hover:text-white cursor-pointer whitespace-nowrap"
            >
              Gửi lại email xác minh
            </button>
          </div>
        )}

        {profile?.status === 'suspended' ? (
          <main className="flex-1 p-6 lg:p-10 flex items-center justify-center">
            <div className="max-w-md bg-[#111827] border border-rose-500/40 rounded-xl p-6 text-center">
              <h2 className="font-display text-lg font-bold text-white mb-2">Tài khoản đang tạm khóa</h2>
              <p className="text-sm text-[#94A3B8] mb-5">
                Tài khoản của bạn đã bị tạm khóa bởi quản trị viên để kiểm tra bảo mật. Vui lòng liên hệ bộ phận Hỗ trợ.
              </p>
              <button
                onClick={() => handleNav('support')}
                className="px-4 py-2 rounded-lg bg-[#D4AF37] text-[#080B12] text-xs font-semibold"
              >
                Gửi ticket hỗ trợ
              </button>
            </div>
          </main>
        ) : (
          <main className="flex-1 p-5 lg:p-8 max-w-7xl w-full mx-auto">
            {children}
          </main>
        )}
      </div>
    </div>
  );
}
