import { MembershipLevel, SystemSettingsDoc, TaskCategory } from '../types';

export const DEFAULT_SYSTEM_SETTINGS: SystemSettingsDoc = {
  pointsPerVnd: 1,
  minWithdrawalPoints: 50000,
  maxWithdrawalPoints: 10000000,
  dailyWithdrawalLimitPoints: 2000000,
  requireVerifiedEmailForWithdrawal: true,
  withdrawalFeePercent: 0,
  withdrawalFixedFeeVnd: 0,
  timezone: 'Asia/Ho_Chi_Minh',
  checkinRewards: {
    day1: 100,
    day3: 250,
    day7: 500,
    day15: 1000,
    day30: 2500,
  },
  referralFixedBonus: 500,
  referralPercent: 5,
  announcement: '',
};

export const TASK_CATEGORY_LABELS: Record<TaskCategory, string> = {
  LINK: 'Vượt liên kết',
  WEBSITE: 'Nhiệm vụ Website',
  SOCIAL: 'Mạng xã hội',
  SURVEY: 'Khảo sát đối tác',
  SPECIAL: 'Chiến dịch đặc biệt',
};

export const VIETNAM_BANKS: string[] = [
  'Vietcombank (VCB)',
  'Techcombank (TCB)',
  'MB Bank (MBB)',
  'VietinBank (CTG)',
  'BIDV',
  'ACB',
  'VPBank',
  'TPBank',
  'Sacombank',
  'HDBank',
  'VIB',
  'SHB',
  'MSB',
  'OCB',
  'MoMo / Ví điện tử',
];

export const MEMBERSHIP_TIERS: Array<{
  level: MembershipLevel;
  displayLabel: string;
  minPoints: number;
  benefits: string;
  referralBonusRate: string;
}> = [
  {
    level: 'Starter',
    displayLabel: 'Bronze',
    minPoints: 0,
    benefits: 'Truy cập đầy đủ nhiệm vụ cơ bản và điểm danh mỗi ngày.',
    referralBonusRate: '5%',
  },
  {
    level: 'Silver',
    displayLabel: 'Silver',
    minPoints: 50000,
    benefits: 'Ưu tiên kiểm duyệt nhiệm vụ thủ công trong vòng 12 giờ.',
    referralBonusRate: '6%',
  },
  {
    level: 'Gold',
    displayLabel: 'Gold',
    minPoints: 250000,
    benefits: 'Hạn mức rút tối đa cao hơn và mở chiến dịch đặc biệt.',
    referralBonusRate: '7.5%',
  },
  {
    level: 'Platinum',
    displayLabel: 'Platinum',
    minPoints: 1000000,
    benefits: 'Miễn phí xử lý rút tiền nội địa và hỗ trợ ticket ưu tiên.',
    referralBonusRate: '9%',
  },
  {
    level: 'Diamond',
    displayLabel: 'Diamond',
    minPoints: 5000000,
    benefits: 'Quản trị tài khoản đối tác riêng cùng LN AGENCY.',
    referralBonusRate: '12%',
  },
];

export const VIP_TIER_ASSETS: Record<'Bronze' | 'Silver' | 'Gold' | 'Platinum' | 'Diamond', string> = {
  Bronze: '/src/assets/images/bronze_tier_badge_1797929146689.jpg',
  Silver: '/src/assets/images/silver_tier_badge_1797929148246.jpg',
  Gold: '/src/assets/images/gold_tier_badge_1797929147177.jpg',
  Platinum: '/src/assets/images/platinum_tier_badge_1797929148557.jpg',
  Diamond: '/src/assets/images/diamond_tier_badge_1797929147943.jpg',
};

export const GENERATED_ASSETS = {
  heroVault: '/src/assets/images/hero_finance_vault_1797849334972.jpg',
  taskPlates: '/src/assets/images/task_ecosystem_abstract_1797849334245.jpg',
  referralNodes: '/src/assets/images/referral_network_visual_1797849335774.jpg',
};

export const INITIAL_FAQ = [
  {
    q: 'LN POINT được tính và quy đổi như thế nào?',
    a: 'Tỷ giá mặc định của hệ thống là 1.000 LN POINT = 1.000 VNĐ (tương đương 1 LN POINT = 1 VNĐ). Super Admin có thể điều chỉnh tỷ giá chung, nhưng mọi yêu cầu rút tiền đều lưu snapshot tỷ giá tại thời điểm tạo lệnh để đảm bảo minh bạch.',
  },
  {
    q: 'Vì sao nhiệm vụ vượt link hoặc khảo sát cần xác minh?',
    a: 'Tất cả nhiệm vụ đều được đội ngũ quản trị kiểm duyệt thủ công dựa trên bằng chứng và mã tracking bạn gửi để đảm bảo công bằng. Hệ thống không cộng điểm tự động chỉ vì người dùng nhấn nút quay lại.',
  },
  {
    q: 'Thời gian xử lý yêu cầu rút tiền VNĐ mất bao lâu?',
    a: 'Yêu cầu rút được quản trị viên duyệt thủ công qua các bước: Chờ duyệt → Đã duyệt → Đã thanh toán (chuyển khoản VietQR kèm mã giao dịch ngân hàng). Nếu bị từ chối hoặc bạn tự hủy khi còn ở trạng thái Chờ duyệt, toàn bộ LN POINT đang khóa sẽ được hoàn về ví khả dụng.',
  },
  {
    q: 'Quyền lợi khi giới thiệu thành viên mới là gì?',
    a: 'Mỗi tài khoản sở hữu mã giới thiệu, đường dẫn và mã QR riêng. Hệ thống chặn tự giới thiệu và chỉ trả hoa hồng khi thành viên được giới thiệu đạt điều kiện xác minh hợp lệ.',
  },
  {
    q: 'Tài khoản của tôi có được bảo mật thông tin ngân hàng không?',
    a: 'Thông tin cá nhân (email, số điện thoại) và tài khoản ngân hàng được tách biệt hoàn toàn khỏi hồ sơ công khai, chỉ hiển thị cho chính chủ tài khoản và bộ phận Tài chính / Super Admin được phân quyền.',
  },
];
