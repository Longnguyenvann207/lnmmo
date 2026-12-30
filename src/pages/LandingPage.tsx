import React, { useState } from 'react';
import { ArrowRight, ChevronDown } from 'lucide-react';
import { AppRoute } from '../types';
import { GENERATED_ASSETS, INITIAL_FAQ, MEMBERSHIP_TIERS } from '../lib/constants';
import { useAuth } from '../contexts/AuthContext';
import { formatPoints } from '../lib/utils';
import { VipTierBadge } from '../components/VipTierBadge';

interface LandingPageProps {
  onNavigate: (route: AppRoute) => void;
}

export function LandingPage({ onNavigate }: LandingPageProps) {
  const { user, settings } = useAuth();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [heroImgError, setHeroImgError] = useState(false);
  const [platesImgError, setPlatesImgError] = useState(false);
  const [nodesImgError, setNodesImgError] = useState(false);

  return (
    <div className="bg-[#080B12]">
      {/* Hero Section */}
      <section className="relative min-h-[600px] lg:min-h-[640px] flex items-center overflow-hidden border-b border-white/8">
        <div className="absolute inset-0">
          {!heroImgError ? (
            <img
              src={GENERATED_ASSETS.heroVault}
              alt="Kiến trúc tài chính số LN MMO"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgError(true)}
              className="w-full h-full object-cover object-center opacity-55"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#080B12] via-[#111827] to-[#080B12]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-r from-[#080B12] via-[#080B12]/85 to-[#080B12]/40" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#080B12] via-transparent to-[#080B12]/30" />
        </div>

        <div className="relative max-w-6xl mx-auto px-6 py-20 w-full">
          <div className="max-w-2xl">
            <p className="text-xs font-medium tracking-wider text-[#D4AF37] mb-4">
              LN AGENCY · Hệ sinh thái Hybrid MMO 2.0
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[58px] font-bold tracking-tight leading-[1.08] text-white mb-5">
              Earn Smarter. Grow Faster.
            </h1>
            <p className="text-base sm:text-lg text-[#94A3B8] leading-relaxed mb-8 max-w-xl">
              Hoàn thành nhiệm vụ đối tác được xác minh, tích lũy LN POINT vào ví sổ cái bất biến và gửi yêu cầu quy đổi trực tiếp sang VNĐ với tỷ giá minh bạch.
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <button
                onClick={() => onNavigate(user ? 'dashboard' : 'register')}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#D4AF37] text-[#080B12] text-sm font-semibold hover:bg-[#E5C158] transition-colors cursor-pointer"
              >
                {user ? 'Mở bảng điều khiển' : 'Đăng ký thành viên'}
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                onClick={() => onNavigate('guide')}
                className="px-4 py-3 text-sm font-medium text-white hover:text-[#D4AF37] transition-colors cursor-pointer"
              >
                Xem cơ chế hoạt động
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Policy Facts Strip (real system config, zero fake user numbers) */}
      <section className="border-b border-white/8 bg-[#0B0F18]">
        <div className="max-w-6xl mx-auto px-6 py-8 grid grid-cols-2 lg:grid-cols-4 gap-8">
          <div>
            <div className="text-xs text-[#94A3B8] mb-1">Tỷ giá quy đổi hiện hành</div>
            <div className="font-mono text-xl font-semibold text-white tabular-nums">
              {formatPoints(settings.pointsPerVnd * 1000)} PT = 1.000 đ
            </div>
          </div>
          <div>
            <div className="text-xs text-[#94A3B8] mb-1">Rút tối thiểu</div>
            <div className="font-mono text-xl font-semibold text-white tabular-nums">
              {formatPoints(settings.minWithdrawalPoints)} PT
            </div>
          </div>
          <div>
            <div className="text-xs text-[#94A3B8] mb-1">Phí xử lý giao dịch</div>
            <div className="font-mono text-xl font-semibold text-white tabular-nums">
              {settings.withdrawalFeePercent}%
            </div>
          </div>
          <div>
            <div className="text-xs text-[#94A3B8] mb-1">Nhóm nhiệm vụ</div>
            <div className="font-mono text-xl font-semibold text-white tabular-nums">
              05 Nhóm chuẩn
            </div>
          </div>
        </div>
      </section>

      {/* Asymmetric Capabilities Grid */}
      <section className="max-w-6xl mx-auto px-6 py-20">
        <div className="max-w-xl mb-14">
          <p className="text-xs font-medium text-[#00D4FF] mb-2">Cấu trúc kiếm điểm</p>
          <h2 className="font-display text-3xl sm:text-4xl font-bold text-white leading-tight mb-4">
            Năm nhóm nhiệm vụ minh bạch trên một sổ cái thống nhất
          </h2>
          <p className="text-[#94A3B8] leading-relaxed">
            Mọi điểm thưởng đều được đội ngũ quản trị kiểm duyệt thủ công dựa trên bằng chứng và mã tracking thực tế trước khi cộng vào ví. Không có nút bấm giả hay cộng điểm tự động từ trình duyệt.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between divide-y divide-white/8 border-t border-b border-white/8">
            {[
              {
                num: '01.',
                title: 'Vượt liên kết đối tác (Link Tasks)',
                desc: 'Thực hiện theo hướng dẫn, gửi mã xác nhận và mã phiên tracking để quản trị viên đối chiếu và duyệt thưởng.',
              },
              {
                num: '02.',
                title: 'Nhiệm vụ Website (Website Tasks)',
                desc: 'Trải nghiệm trang đích và sản phẩm đối tác với hướng dẫn rõ ràng, lưu phiên thực hiện và duyệt minh bạch.',
              },
              {
                num: '03.',
                title: 'Tương tác mạng xã hội (Social Tasks)',
                desc: 'Hỗ trợ TikTok, Facebook, YouTube, Instagram với quy trình kiểm duyệt bằng chứng ảnh/mô tả trực tiếp.',
              },
              {
                num: '04.',
                title: 'Khảo sát nghiên cứu (Survey Tasks)',
                desc: 'Hoàn tất khảo sát và gửi mã hoặc ảnh chụp xác nhận để đội ngũ kiểm duyệt thủ công.',
              },
              {
                num: '05.',
                title: 'Chiến dịch đặc biệt (Special Campaigns)',
                desc: 'Phần thưởng cao theo từng đợt hợp tác thương hiệu của LN AGENCY, có giới hạn lượt rõ ràng.',
              },
            ].map((item) => (
              <div key={item.num} className="py-5 flex gap-5">
                <span className="font-mono text-sm font-semibold text-[#D4AF37] tabular-nums shrink-0 pt-0.5">
                  {item.num}
                </span>
                <div>
                  <h3 className="font-display text-base font-semibold text-white mb-1">{item.title}</h3>
                  <p className="text-sm text-[#94A3B8] leading-relaxed">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="lg:col-span-5 flex flex-col gap-6">
            <div className="relative rounded-xl overflow-hidden border border-white/10 bg-[#111827] flex-1 min-h-[260px]">
              {!platesImgError ? (
                <img
                  src={GENERATED_ASSETS.taskPlates}
                  alt="Các lớp sổ cái tài chính bất biến LN POINT"
                  referrerPolicy="no-referrer"
                  onError={() => setPlatesImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#111827] to-[#080B12]" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#080B12]/90 via-[#080B12]/20 to-transparent flex flex-col justify-end p-6">
                <div className="text-sm font-semibold text-white mb-1">Sổ cái Ledger bất biến</div>
                <p className="text-xs text-[#94A3B8] leading-relaxed">
                  Ghi nhận đầy đủ số dư trước, số dư sau và mã tham chiếu cho mọi biến động LN POINT.
                </p>
              </div>
            </div>

            <div className="relative rounded-xl overflow-hidden border border-white/10 bg-[#111827] h-[220px]">
              {!nodesImgError ? (
                <img
                  src={GENERATED_ASSETS.referralNodes}
                  alt="Mạng lưới giới thiệu thành viên LN MMO"
                  referrerPolicy="no-referrer"
                  onError={() => setNodesImgError(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#111827] to-[#080B12]" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-[#080B12]/90 via-[#080B12]/20 to-transparent flex flex-col justify-end p-6">
                <div className="text-sm font-semibold text-white mb-1">Mạng lưới giới thiệu đa cấp độ</div>
                <p className="text-xs text-[#94A3B8] leading-relaxed">
                  Cấp mã QR riêng cho từng thành viên, tự động chặn tự giới thiệu và chống trả trùng hoa hồng.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Membership Levels */}
      <section className="border-t border-white/8 bg-[#0B0F18]">
        <div className="max-w-6xl mx-auto px-6 py-20">
          <div className="max-w-xl mb-10">
            <p className="text-xs font-medium text-[#D4AF37] mb-2">Hệ thống cấp độ</p>
            <h2 className="font-display text-3xl font-bold text-white mb-3">
              Cấp bậc thành viên theo tổng LN POINT tích lũy
            </h2>
            <p className="text-sm text-[#94A3B8]">
              Cấp độ được nâng tự động dựa trên tổng điểm lịch sử hợp lệ trên hệ thống.
            </p>
          </div>

          <div className="overflow-x-auto border border-white/8 rounded-xl bg-[#111827]">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/8 text-xs text-[#94A3B8]">
                  <th className="py-3.5 px-5 font-medium">Cấp độ</th>
                  <th className="py-3.5 px-5 font-medium">Mốc điểm tối thiểu</th>
                  <th className="py-3.5 px-5 font-medium">Tỷ lệ hoa hồng tham chiếu</th>
                  <th className="py-3.5 px-5 font-medium">Quyền lợi chính</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/6">
                {MEMBERSHIP_TIERS.map((tier) => (
                  <tr key={tier.level} className="hover:bg-white/[0.02] transition-colors">
                    <td className="py-4 px-5">
                      <VipTierBadge level={tier.level} size="sm" showLabel showViLabel />
                    </td>
                    <td className="py-4 px-5 font-mono text-[#D4AF37] tabular-nums">
                      {formatPoints(tier.minPoints)} PT
                    </td>
                    <td className="py-4 px-5 font-mono text-[#00D4FF] tabular-nums">
                      {tier.referralBonusRate}
                    </td>
                    <td className="py-4 px-5 text-[#94A3B8]">{tier.benefits}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="max-w-4xl mx-auto px-6 py-20">
        <h2 className="font-display text-3xl font-bold text-white mb-8 text-center">
          Câu hỏi thường gặp
        </h2>
        <div className="divide-y divide-white/8 border-t border-b border-white/8">
          {INITIAL_FAQ.map((item, idx) => (
            <div key={item.q}>
              <button
                onClick={() => setOpenFaq(openFaq === idx ? null : idx)}
                className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer"
              >
                <span className="font-medium text-white text-sm sm:text-base">{item.q}</span>
                <ChevronDown
                  className={`w-4 h-4 text-[#94A3B8] shrink-0 transition-transform duration-200 ${
                    openFaq === idx ? 'rotate-180 text-[#D4AF37]' : ''
                  }`}
                />
              </button>
              {openFaq === idx && (
                <p className="pb-5 text-sm text-[#94A3B8] leading-relaxed">{item.a}</p>
              )}
            </div>
          ))}
        </div>

        <div className="mt-14 text-center">
          <button
            onClick={() => onNavigate(user ? 'dashboard' : 'register')}
            className="inline-flex items-center gap-2 px-7 py-3.5 rounded-lg bg-[#D4AF37] text-[#080B12] text-sm font-semibold hover:bg-[#E5C158] transition-colors cursor-pointer"
          >
            {user ? 'Truy cập bảng điều khiển' : 'Bắt đầu tích lũy LN POINT'}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>
    </div>
  );
}
