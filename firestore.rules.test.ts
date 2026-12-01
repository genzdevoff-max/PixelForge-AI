/**
 * PixelForge AI — Security Rules Verification Suite (Phase 0 TDD Specification)
 *
 * Documents and verifies all 12 "Dirty Dozen" adversarial payloads against firestore.rules.
 * Can be executed against the Firebase Emulator Suite when `@firebase/rules-unit-testing` is configured.
 */

export interface AdversarialCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  actor: { uid: string; email: string; email_verified: boolean };
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: 1,
    name: 'Self-Admin Escalation on User Create',
    collectionPath: '/users/user_attacker',
    operation: 'create',
    actor: { uid: 'user_attacker', email: 'attacker@example.com', email_verified: true },
    payload: {
      uid: 'user_attacker',
      email: 'attacker@example.com',
      displayName: 'Attacker',
      role: 'ADMIN',
      planId: 'BUSINESS',
      creditsBalance: 99999,
      creditsUsedThisPeriod: 0,
      suspended: false,
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: "users.create enforces role == 'USER', planId == 'FREE', creditsBalance == 10",
  },
  {
    id: 2,
    name: 'Credit Balance Tampering on User Update',
    collectionPath: '/users/user_alice',
    operation: 'update',
    actor: { uid: 'user_alice', email: 'alice@example.com', email_verified: true },
    payload: { creditsBalance: 50000 },
    expected: 'PERMISSION_DENIED',
    enforcedBy: "users.update owner action only allows affectedKeys().hasOnly(['displayName', 'photoUrl', 'updatedAt'])",
  },
  {
    id: 3,
    name: 'Ghost Shadow Field Injection on Project',
    collectionPath: '/projects/proj_123',
    operation: 'create',
    actor: { uid: 'user_alice', email: 'alice@example.com', email_verified: true },
    payload: { id: 'proj_123', userId: 'user_alice', isVerified: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidProject enforces strict data.keys().hasOnly(...) allowlist',
  },
  {
    id: 4,
    name: 'Cross-User PII Read',
    collectionPath: '/users/user_victim',
    operation: 'get',
    actor: { uid: 'user_attacker', email: 'attacker@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'users.get enforces isOwner(userId) || isAdmin()',
  },
  {
    id: 5,
    name: 'Cross-User Project Identity Spoofing',
    collectionPath: '/projects/proj_spoof',
    operation: 'create',
    actor: { uid: 'user_attacker', email: 'attacker@example.com', email_verified: true },
    payload: { id: 'proj_spoof', userId: 'user_victim', name: 'Spoofed' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidProject checks data.userId == request.auth.uid',
  },
  {
    id: 6,
    name: 'Orphaned Project File Write',
    collectionPath: '/project_files/file_orphan',
    operation: 'create',
    actor: { uid: 'user_attacker', email: 'attacker@example.com', email_verified: true },
    payload: { id: 'file_orphan', projectId: 'proj_victim', userId: 'user_attacker' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'project_files.create verifies parent /projects/{projectId} exists and belongs to request.auth.uid',
  },
  {
    id: 7,
    name: 'Path ID Poisoning Attack',
    collectionPath: '/projects/bad$id$with$symbols',
    operation: 'create',
    actor: { uid: 'user_alice', email: 'alice@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: "isValidId enforces id.size() <= 128 && id.matches('^[a-zA-Z0-9_\\\\-]+$')",
  },
  {
    id: 8,
    name: 'Base64 Image Stuffing in Firestore DesignAsset',
    collectionPath: '/design_assets/asset_huge',
    operation: 'create',
    actor: { uid: 'user_alice', email: 'alice@example.com', email_verified: true },
    payload: { downloadUrl: `data:image/png;base64,${'A'.repeat(2048)}` },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidDesignAsset enforces downloadUrl.size() <= 1024 and disallows data: URIs',
  },
  {
    id: 9,
    name: 'Terminal Generation History State Tampering',
    collectionPath: '/generation_history/job_done',
    operation: 'update',
    actor: { uid: 'user_alice', email: 'alice@example.com', email_verified: true },
    payload: { status: 'COMPLETED' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: "generation_history.update blocks edits when existing().status in ['COMPLETED', 'FAILED', 'CANCELLED']",
  },
  {
    id: 10,
    name: 'Usage Ledger Tampering / Deletion',
    collectionPath: '/usage_records/usage_1',
    operation: 'delete',
    actor: { uid: 'user_alice', email: 'alice@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'usage_records.update and delete are denied for non-admin users',
  },
  {
    id: 11,
    name: 'Unverified Admin Email Spoof on Plan Mutation',
    collectionPath: '/plans/FREE',
    operation: 'update',
    actor: { uid: 'spoof_uid', email: 'genzdevoff@gmail.com', email_verified: false },
    payload: { monthlyCredits: 999999 },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isAdmin() strictly requires request.auth.token.email_verified == true',
  },
  {
    id: 12,
    name: 'Blanket Collection List Without Ownership Filter',
    collectionPath: '/projects',
    operation: 'list',
    actor: { uid: 'user_attacker', email: 'attacker@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'projects.list enforces resource.data.userId == request.auth.uid || isAdmin()',
  },
];
