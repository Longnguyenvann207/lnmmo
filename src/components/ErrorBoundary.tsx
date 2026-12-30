import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'Đã xảy ra lỗi giao diện.' };
  }

  componentDidCatch(error: Error) {
    console.error('LN MMO ErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#080B12] text-white flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#111827] border border-white/10 rounded-xl p-6 text-center">
            <AlertTriangle className="w-10 h-10 text-[#D4AF37] mx-auto mb-4" />
            <h2 className="text-lg font-semibold mb-2">Không thể hiển thị trang</h2>
            <p className="text-sm text-[#94A3B8] mb-5 leading-relaxed break-words">
              {this.state.message.slice(0, 220)}
            </p>
            <button
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#D4AF37] text-[#080B12] text-sm font-semibold hover:bg-[#E5C158] transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Tải lại ứng dụng
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
