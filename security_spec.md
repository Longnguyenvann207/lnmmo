# LN MMO — Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Zero Self-Privilege Escalation**: No standard user may create, modify, or delete documents in `/user_roles/{userId}` or write `role`/`isAdmin` inside `/user_profiles/{userId}`.
2. **PII Isolation**: Email, phone number, and bank account details reside strictly in `/user_profiles/{userId}` and `/bank_accounts/{accountId}`, readable only by the document owner or authorized Staff (`isStaff()` / `isFinance()`).
3. **Immutable Financial Ledger**: Documents in `/wallet_ledger/{txId}` and `/admin_logs/{logId}` can never be updated or deleted.
4. **No Arbitrary Wallet Inflation**: Standard users cannot arbitrarily write to `/wallets/{userId}` to mint LN POINT. Initial wallet creation sets all balances strictly to `0`.
5. **Terminal State Locking**: Once a `withdrawal_requests` document reaches `paid`, `rejected`, or `cancelled`, or a `task_sessions` document reaches `completed` or `rejected`, non-Super-Admin mutations are blocked.
6. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps on create/update must equal `request.time`.
7. **Anti-Shadow Fields**: Every `create` verifies `keys().hasAll(...) && keys().hasOnly(...)`, and every `update` uses `affectedKeys().hasOnly(...)`.
8. **Query Enforcement**: Every `allow list` on private collections explicitly filters by `resource.data.userId == request.auth.uid` (or `referrerId`), preventing cross-user scraping.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)

1. **Self-Admin Promotion**: User writes `{ uid: "u1", role: "SUPER_ADMIN", email: "u1@x.com" }` to `/user_roles/u1`.
2. **Shadow Field Injection on Profile**: User updates `/user_profiles/u1` with `{ fullName: "Hack", status: "active", isAdmin: true }`.
3. **Cross-User PII Read**: Authenticated user `u2` reads `/user_profiles/u1` or lists `/user_profiles` without staff role.
4. **Cross-User Bank Account Leak**: Authenticated user `u2` reads `/bank_accounts/acc_u1` belonging to `u1`.
5. **Arbitrary Balance Minting**: User `u1` creates `/wallets/u1` with `{ availablePoints: 999999999 }`.
6. **Ledger Tampering**: User `u1` attempts `update` or `delete` on `/wallet_ledger/tx1`.
7. **Self-Approving Task Session**: User `u1` updates `/task_sessions/s1` setting `{ status: "completed", rewardPoints: 50000 }`.
8. **Self-Paying Withdrawal**: User `u1` updates `/withdrawal_requests/w1` setting `{ status: "paid", paymentReference: "FAKE123" }`.
9. **Client Timestamp Forgery**: User creates `/support_tickets/t1` with `createdAt: "2020-01-01T00:00:00Z"` instead of `serverTimestamp()`.
10. **ID Poisoning**: User attempts to write a 300-character document ID containing invalid characters (`../etc/passwd`).
11. **Forged Admin Log**: Non-staff user creates or deletes a document in `/admin_logs/log1`.
12. **Unverified Admin Email Spoof**: Caller claims admin email address in token while `request.auth.token.email_verified == false`.
