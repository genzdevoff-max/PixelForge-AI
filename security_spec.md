# PixelForge AI — Firestore & Storage Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Identity Ownership**: Every document in `projects`, `project_files`, `design_assets`, `generation_history`, `subscriptions`, and `usage_records` MUST have `userId == request.auth.uid` for non-admin access.
2. **PII Isolation**: `/users/{userId}` contains `email` and account data; `get` is restricted strictly to `isOwner(userId) || isAdmin()`, and `list` is admin-only.
3. **Zero Privilege Escalation**: Regular users can NEVER self-assign `role: 'ADMIN'`, alter `planId`, grant themselves extra `creditsBalance`, or clear `suspended: true`.
4. **Relational Integrity**: Every `project_files` and `design_assets` write MUST verify the parent `/projects/{projectId}` exists and belongs to `request.auth.uid`.
5. **No Raw Images in Firestore**: `design_assets` accepts only `storagePath` (<=512 chars) and `downloadUrl` (<=1024 chars), never base64 image payloads.
6. **Terminal State Locking**: Once a `generation_history` document reaches `COMPLETED`, `FAILED`, or `CANCELLED`, non-admins cannot mutate it.
7. **Immutable Usage Audit**: `usage_records` are append-only (`update` and `delete` denied for non-admins).
8. **Admin-Only Plan Configuration**: `/plans/{planId}` is readable by authenticated users so UI displays real limits, but writable ONLY by verified admins.
9. **Path Variable & Volumetric Hardening**: All document IDs match `^[a-zA-Z0-9_\-]+$` (<=128 chars), all strings enforce explicit `.size()` ceilings, and all create/update timestamps match `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Self-Admin Escalation on Signup**: `POST /users/{uid}` with `{ role: "ADMIN", planId: "BUSINESS", creditsBalance: 99999 }` as a non-admin user.
2. **Credit Tampering on Profile Update**: `PATCH /users/{uid}` changing `{ creditsBalance: 50000 }` as the profile owner.
3. **Ghost Shadow Field Injection**: `POST /projects/{id}` including an unexpected ghost field `{ isVerified: true }` or `{ isAdmin: true }`.
4. **Cross-User PII Read**: `GET /users/{victimUid}` as an authenticated attacker `{ uid: "attacker" }`.
5. **Cross-User Project Hijack**: `POST /projects/{id}` with `{ userId: "victimUid" }` while authenticated as `"attacker"`.
6. **Orphaned File Injection**: `POST /project_files/{fileId}` pointing to a non-existent or another user's `projectId`.
7. **ID Poisoning Attack**: `POST /projects/../../admin$injection` or a 1.5KB document ID string.
8. **Base64 Image Stuffing in Firestore**: `POST /design_assets/{assetId}` with a 50KB `data:image/png;base64,...` string in `downloadUrl`.
9. **Terminal Job Tampering**: `PATCH /generation_history/{jobId}` changing `status: "FAILED"` to `"COMPLETED"` after terminal lock.
10. **Usage Record Deletion / Tampering**: `DELETE /usage_records/{recordId}` or `PATCH /usage_records/{recordId}` changing `creditsConsumed: 0`.
11. **Unverified Admin Email Spoof**: `PATCH /plans/FREE` with token `{ email: "genzdevoff@gmail.com", email_verified: false }`.
12. **Blanket Collection Scraping**: `LIST /projects` without filtering `where("userId", "==", request.auth.uid)` (attempting to read another user's project).
