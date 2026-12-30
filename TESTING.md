# LN MMO — QA & Security Testing Guide

## 1. Kiểm thử Firebase Emulator Suite

```bash
firebase emulators:start --only auth,firestore,functions,storage
```

Chạy kiểm tra ESLint trên Firestore Security Rules:
```bash
npx eslint firestore.rules
```

## 2. Danh sách Test Cases bắt buộc

| Nhóm | Test Case | Kết quả mong đợi |
| --- | --- | --- |
| Authentication | Đăng ký username trùng | Báo lỗi username đã tồn tại |
| Authentication | Quên mật khẩu | Gửi email đặt lại mật khẩu qua Firebase Auth |
| Authentication | Truy cập route bảo vệ khi chưa đăng nhập | Điều hướng về trang Đăng nhập |
| Authorization / RBAC | User thường tự ghi `/user_roles/{uid}` với `SUPER_ADMIN` | `PERMISSION_DENIED` |
| Authorization / RBAC | User thường đọc `/user_profiles/{otherUid}` | `PERMISSION_DENIED` |
| Authorization / RBAC | User thường đọc `/bank_accounts/{otherAccount}` | `PERMISSION_DENIED` |
| Task Engine | User tạo `task_session` với `rewardPoints` giả cao hơn nhiệm vụ gốc | `PERMISSION_DENIED` |
| Task Engine | User tự cập nhật `status: 'completed'` trên `task_sessions` | `PERMISSION_DENIED` |
| Task Engine | Gửi 2 lần duyệt trên cùng 1 `sessionId` | Lần 2 bị chặn do kiểm tra `tx_task_{sessionId}` đã tồn tại |
| Webhook | Callback thiếu chữ ký hoặc timestamp cũ > 5 phút | HTTP `401` |
| Webhook | Callback gửi lặp `transactionId` | Trả `duplicate: true`, không cộng điểm lần 2 |
| Check-in | Điểm danh 2 lần trong cùng 1 ngày `Asia/Ho_Chi_Minh` | Lần 2 bị chặn (`already-exists` / transaction fail) |
| Check-in | Giả mạo `dateKey` ngày mai | `PERMISSION_DENIED` (khác `vnDateKey()` của `request.time`) |
| Wallet Ledger | Sửa hoặc xóa bản ghi trong `/wallet_ledger/{txId}` | `PERMISSION_DENIED` |
| Withdrawal | Tạo lệnh rút vượt quá `availablePoints` | Transaction báo lỗi số dư không đủ |
| Withdrawal | Khóa điểm rút tiền | `availablePoints + lockedPoints` không đổi, tạo bút toán `WITHDRAWAL_LOCK` |
| Withdrawal | User tự đặt `status: 'paid'` trên `withdrawal_requests` | `PERMISSION_DENIED` |
| Withdrawal | Hủy lệnh đang `pending` | Trạng thái `cancelled`, hoàn đúng điểm + bút toán `WITHDRAWAL_REFUND` |
| Withdrawal | Finance nhấn Paid khi chưa nhập mã GD ngân hàng | Từ chối thao tác |
| Referral | Tự nhập mã giới thiệu của chính mình | Không tạo bản ghi referral |
| Responsive | Kiểm tra 375px (mobile), 768px (tablet), 1440px (desktop) | Sidebar thu gọn thành drawer, bảng cuộn ngang không tràn trang |
| Error Handling | Ngắt mạng hoặc thiếu quyền Firestore | Hiển thị thông báo thân thiện, không trắng màn hình |

## 3. Kiểm thử đồng thời (Concurrency / Double-Spending)

Gửi đồng thời 2 request `createWithdrawal` với số điểm bằng đúng 100% số dư khả dụng:
- Do sử dụng `runTransaction(db, ...)`, chỉ 1 request thành công khóa điểm.
- Request thứ 2 tự động retry, đọc số dư đã bị trừ, và báo lỗi `Số dư khả dụng không đủ`.

Tương tự với `performDailyCheckin` và `reviewTaskSession` (sử dụng document ID định danh tất định `uid_dateKey` và `tx_task_sessionId`).
