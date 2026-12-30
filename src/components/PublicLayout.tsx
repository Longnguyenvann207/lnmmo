import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { AppRoute } from '../types';
import { useAuth } from '../contexts/AuthContext';

interface PublicLayoutProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
  children: React.ReactNode;
}

export function PublicLayout({ currentRoute, onNavigate, children }: PublicLayoutProps) {
  const { user } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: Array<{ route: AppRoute; label: string }> = [
    { route: 'guide', label: 'Hướng dẫn' },
    { route: 'leaderboard', label: 'Bảng xếp hạng' },
    { route: 'about', label: 'Giới thiệu' },
    { route: 'terms', label: 'Điều khoản' },
  ];

  const go = (route: AppRoute) => {
    setMobileOpen(false);
    onNavigate(route);
  };

  return (
    <div className="min-h-screen bg-[#080B12] text-white flex flex-col">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-white/8 bg-[#080B12]/90 backdrop-blur-md">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single text brand wordmark */}
          <button
            onClick={() => go('landing')}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 hover:text-[#D4AF37] transition-colors cursor-pointer"
          >
            LN MMO
          </button>

          {/* Zone 2: 4 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#94A3B8]">
            {navItems.map((item) => (
              <button
                key={item.route}
                onClick={() => go(item.route)}
                className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer pb-0.5 ${
                  currentRoute === item.route
                    ? 'text-white border-b border-[#D4AF37]'
                    : 'hover:text-white'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              onClick={() => go(user ? 'dashboard' : 'login')}
              className="hidden sm:inline-flex items-center px-4 py-2 rounded-lg bg-[#D4AF37] text-[#080B12] text-xs font-semibold hover:bg-[#E5C158] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {user ? 'Bảng điều khiển' : 'Đăng nhập'}
            </button>
            <button
              onClick={() => setMobileOpen((v) => !v)}
              className="md:hidden p-2 text-[#94A3B8] hover:text-white"
              aria-label="Mở menu điều hướng"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileOpen && (
          <div className="md:hidden border-t border-white/8 bg-[#080B12] px-6 py-4 flex flex-col gap-3">
            {navItems.map((item) => (
              <button
                key={item.route}
                onClick={() => go(item.route)}
                className={`text-left py-1.5 text-sm ${
                  currentRoute === item.route ? 'text-[#D4AF37] font-semibold' : 'text-[#94A3B8]'
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              onClick={() => go(user ? 'dashboard' : 'login')}
              className="mt-2 px-4 py-2.5 rounded-lg bg-[#D4AF37] text-[#080B12] text-sm font-semibold text-center"
            >
              {user ? 'Bảng điều khiển' : 'Đăng nhập'}
            </button>
          </div>
        )}
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-white/8 bg-[#080B12]">
        <div className="max-w-6xl mx-auto px-6 py-12 grid grid-cols-1 md:grid-cols-4 gap-8 text-sm">
          <div className="md:col-span-2">
            <div className="font-display text-base font-bold text-white mb-2">LN MMO</div>
            <p className="text-[#94A3B8] leading-relaxed max-w-md">
              Nền tảng thương mại Hybrid MMO thuộc hệ sinh thái LN AGENCY. Earn Smarter. Grow Faster.
            </p>
            <p className="text-xs text-[#94A3B8]/80 mt-4">
              Đơn vị điểm nội bộ: LN POINT · Thanh toán: VNĐ · Múi giờ chuẩn: Asia/Ho_Chi_Minh
            </p>
          </div>
          <div>
            <div className="font-medium text-white mb-3">Điều hướng</div>
            <div className="flex flex-col gap-2 text-[#94A3B8]">
              <button onClick={() => go('guide')} className="text-left hover:text-white transition-colors">Hướng dẫn kiếm điểm</button>
              <button onClick={() => go('leaderboard')} className="text-left hover:text-white transition-colors">Bảng xếp hạng</button>
              <button onClick={() => go('about')} className="text-left hover:text-white transition-colors">Giới thiệu LN AGENCY</button>
            </div>
          </div>
          <div>
            <div className="font-medium text-white mb-3">Chính sách</div>
            <div className="flex flex-col gap-2 text-[#94A3B8]">
              <button onClick={() => go('terms')} className="text-left hover:text-white transition-colors">Điều khoản sử dụng</button>
              <button onClick={() => go('privacy')} className="text-left hover:text-white transition-colors">Chính sách bảo mật</button>
              <button onClick={() => go('register')} className="text-left hover:text-white transition-colors">Tạo tài khoản</button>
            </div>
          </div>
        </div>
        <div className="border-t border-white/6 py-5 text-center text-xs text-[#94A3B8]/70">
          © {new Date().getFullYear()} LN AGENCY. Mọi giao dịch LN POINT được kiểm soát qua sổ cái Ledger bất biến.
        </div>
      </footer>
    </div>
  );
}
