# LN MMO — Production Hybrid MMO Platform (LN AGENCY)

**Slogan:** *Earn Smarter. Grow Faster.*  
**Đơn vị điểm nội bộ:** LN POINT  
**Đơn vị thanh toán:** VNĐ (Tỷ giá mặc định cấu hình: `1.000 LN POINT = 1.000 VNĐ`, lưu snapshot cho từng yêu cầu rút)  
**Múi giờ chuẩn:** `Asia/Ho_Chi_Minh`

## 1. Kiến trúc hệ thống

Hệ thống bao gồm 2 tầng đồng bộ:

1. **Ứng dụng Web Frontend (React + Vite + Tailwind v4 + Firebase Modular SDK):**
   - Giao diện Dark Mode chuẩn Digital Finance (`#080B12`, `#111827`, `#D4AF37`, `#00D4FF`).
   - Kết nối trực tiếp **Cloud Firestore** (có kiểm tra `testConnection()` lúc khởi động và `handleFirestoreError()` có cấu trúc).
   - Xác thực **Firebase Authentication** (Google Sign-In hoạt động ngay; Email/Password có hướng dẫn bật trên Firebase Console).
   - Toàn bộ nghiệp vụ tài chính thực hiện bằng **Firestore Transactions** nguyên tử kèm sổ cái bất biến `wallet_ledger` và `admin_logs`.
   - Không dùng `localStorage` cho số dư hoặc dữ liệu tài chính.

2. **Backend Production Deployable (`functions/` — Cloud Functions Gen 2 + `server.ts`):**
   - `functions/index.js`, `auth.js`, `tasks.js`, `wallet.js`, `checkin.js`, `referral.js`, `withdrawal.js`, `admin.js`, `security.js`, `providers/linkProvider.js`.
   - Vận hành **thủ công 100%**: Admin duyệt bằng chứng nhiệm vụ trực tiếp trong Admin Control Panel và chuyển khoản VietQR thủ công (không cần webhook secret hay cổng chi trả tự động).

## 2. Đã hoàn thành trực tiếp vs. Cần cấu hình bên ngoài

### Đã hoạt động ngay trên hệ thống hiện tại
- Trang công khai: Trang chủ, Giới thiệu, Hướng dẫn, Bảng xếp hạng thực tế (dữ liệu `public_profiles` không PII), Điều khoản, Chính sách bảo mật, FAQ.
- Đăng nhập / Đăng ký bằng Google Sign-In & Email/Password (có quên mật khẩu, gửi lại email xác minh, kiểm tra username duy nhất, ghi nhận mã giới thiệu `?ref=`).
- Ví LN POINT & Sổ cái `wallet_ledger` bất biến với bộ lọc loại giao dịch, tìm kiếm, phân trang.
- Điểm danh hàng ngày theo múi giờ `Asia/Ho_Chi_Minh` (ràng buộc `request.time + 7h` ngay trong `firestore.rules`, chống điểm danh 2 lần/ngày).
- Hybrid MMO Task Engine (5 nhóm: `LINK`, `WEBSITE`, `SOCIAL`, `SURVEY`, `SPECIAL`), tạo phiên với mã tracking duy nhất, gửi bằng chứng chờ duyệt.
- Quy đổi & Rút tiền VNĐ (quản lý tài khoản ngân hàng riêng tư, khóa điểm nguyên tử, tự hủy & hoàn điểm, quy trình duyệt `pending -> approved -> paid` yêu cầu mã giao dịch ngân hàng hoặc `rejected` tự hoàn điểm).
- Hệ thống Giới thiệu (mã giới thiệu, URL, QR Code thực, chống tự giới thiệu).
- Hệ thống Hỗ trợ (Ticket & luồng chat) + Thông báo + Báo cáo gian lận.
- Admin Control Panel theo RBAC (`SUPER_ADMIN`, `ADMIN`, `MODERATOR`, `FINANCE`, `SUPPORT`).
- `firestore.rules` tuân thủ Eight Pillars (đã kiểm tra sạch bằng `@firebase/eslint-plugin-security-rules` và đã deploy).

### Cần cấu hình bên ngoài khi vận hành thương mại
1. **Bật Email/Password Provider** trong Firebase Console → *Authentication* → *Sign-in method* (nếu cho phép đăng ký bằng Email/Mật khẩu).
2. **Nâng cấp gói Blaze** để deploy `functions/` (Cloud Functions Gen 2 với Firebase Admin SDK + Custom Claims + App Check).
3. **Firebase App Check**: đăng ký reCAPTCHA Enterprise / v3 và gắn vào Web App + Cloud Functions (`enforceAppCheck: true`).
4. **Quy trình vận hành thủ công 100%**: toàn bộ duyệt nhiệm vụ, đối chiếu tên tài khoản, quét VietQR, tải ảnh biên lai và xác nhận `paymentReference` được quản lý trực tiếp trong Admin Control Panel.

## 3. Hướng dẫn triển khai Firebase Production

```bash
# 1. Cài Firebase CLI
npm install -g firebase-tools
firebase login

# 2. Sao chép cấu hình project
cp .firebaserc.example .firebaserc
# Thay YOUR_FIREBASE_PROJECT_ID bằng Project ID của bạn

# 3. Cài dependencies cho Cloud Functions Gen 2
cd functions && npm install && cd ..

# 4. Deploy Rules, Indexes, Storage & Functions
firebase deploy --only firestore:rules,firestore:indexes,storage:rules,functions
```

## 4. Hướng dẫn triển khai Frontend lên GitHub Pages

1. Build ứng dụng tĩnh với đường dẫn tương đối (`vite build`).
2. Upload thư mục `dist/` lên nhánh `gh-pages` hoặc dùng GitHub Actions (`actions/deploy-pages`).
3. Thêm domain GitHub Pages (ví dụ `https://username.github.io`) vào **Firebase Console → Authentication → Settings → Authorized domains**.
4. Kiểm tra HTTPS, kết nối Firestore và Google Sign-In.

## 5. Lưu ý bảo mật
Bộ quy tắc `firestore.rules` đã được kiểm thử cú pháp và phân tích tĩnh bằng `@firebase/eslint-plugin-security-rules`. Trước khi mở rộng cho cộng đồng lớn, bạn nên rà soát lại quy tắc và chạy bộ test `firestore.rules.test.ts` trên Firebase Emulator Suite.
