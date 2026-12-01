import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { TokenUsageMetrics } from '../../src/types/index.ts';

export type ServerPlanId = 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS';

export interface ServerPlanConfig {
  id: ServerPlanId;
  name: string;
  tagline: string;
  monthlyPriceUsd: number;
  monthlyCredits: number;
  maxProjects: number | null; // null = unlimited fair-use
  maxTeamSeats: number;
  allowedFrameworks: string[];
  allowMultiScreenshot: boolean;
  allowAiEditor: boolean;
  allowAccuracyAnalyzer: boolean;
  allowTeamWorkspace: boolean;
  updatedAt: string;
}

export interface ServerUserAccount {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
  role: 'USER' | 'ADMIN';
  planId: ServerPlanId;
  creditsBalance: number;
  creditsUsedThisPeriod: number;
  suspended: boolean;
  createdAt: string;
  updatedAt: string;
  lastActiveAt: string;
}

export interface ServerSubscriptionRecord {
  id: string;
  userId: string;
  planId: ServerPlanId;
  status: 'ACTIVE' | 'PAST_DUE' | 'CANCELED';
  billingConfigured: boolean;
  periodStart: string;
  periodEnd: string;
  createdAt: string;
  updatedAt: string;
}

export interface ServerCreditTransaction {
  id: string;
  userId: string;
  projectId: string | null;
  jobId: string | null;
  idempotencyKey: string;
  eventType:
    | 'DESIGN_ANALYSIS'
    | 'CODE_GENERATION'
    | 'CODE_REPAIR'
    | 'AI_EDIT'
    | 'ACCURACY_IMPROVEMENT'
    | 'ACCURACY_CRITIQUE'
    | 'ADMIN_ADJUSTMENT';
  model: string | null;
  promptTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  creditsConsumed: number;
  balanceAfter: number;
  frameworkId: string | null;
  note: string | null;
  createdAt: string;
}

export const CREDIT_COST_BY_ACTION: Record<
  'DESIGN_ANALYSIS' | 'CODE_GENERATION' | 'CODE_REPAIR' | 'AI_EDIT' | 'ACCURACY_IMPROVEMENT' | 'ACCURACY_CRITIQUE',
  number
> = {
  DESIGN_ANALYSIS: 1,
  CODE_GENERATION: 2,
  CODE_REPAIR: 0,
  AI_EDIT: 1,
  ACCURACY_IMPROVEMENT: 1,
  ACCURACY_CRITIQUE: 0,
};

const ALL_FRAMEWORK_IDS = [
  'react-tailwind-ts',
  'react-css-ts',
  'html-tailwind',
  'nextjs-app-router',
  'vue-tailwind',
  'bootstrap-html',
];

const DEFAULT_PLANS: Record<ServerPlanId, ServerPlanConfig> = {
  FREE: {
    id: 'FREE',
    name: 'Free',
    tagline: 'Evaluate screenshot-to-code fidelity on personal experiments.',
    monthlyPriceUsd: 0,
    monthlyCredits: 10,
    maxProjects: 2,
    maxTeamSeats: 1,
    allowedFrameworks: ['react-tailwind-ts', 'html-tailwind', 'react-css-ts'],
    allowMultiScreenshot: false,
    allowAiEditor: true,
    allowAccuracyAnalyzer: false,
    allowTeamWorkspace: false,
    updatedAt: new Date().toISOString(),
  },
  STARTER: {
    id: 'STARTER',
    name: 'Starter',
    tagline: 'For solo builders shipping responsive marketing pages and web apps.',
    monthlyPriceUsd: 19,
    monthlyCredits: 100,
    maxProjects: 20,
    maxTeamSeats: 1,
    allowedFrameworks: [...ALL_FRAMEWORK_IDS],
    allowMultiScreenshot: true,
    allowAiEditor: true,
    allowAccuracyAnalyzer: true,
    allowTeamWorkspace: false,
    updatedAt: new Date().toISOString(),
  },
  PRO: {
    id: 'PRO',
    name: 'Pro',
    tagline: 'Full multi-framework output with unlimited fair-use projects and accuracy analysis.',
    monthlyPriceUsd: 49,
    monthlyCredits: 500,
    maxProjects: null,
    maxTeamSeats: 3,
    allowedFrameworks: [...ALL_FRAMEWORK_IDS],
    allowMultiScreenshot: true,
    allowAiEditor: true,
    allowAccuracyAnalyzer: true,
    allowTeamWorkspace: false,
    updatedAt: new Date().toISOString(),
  },
  BUSINESS: {
    id: 'BUSINESS',
    name: 'Business',
    tagline: 'High-volume credit pools and shared team workspace capacity for agencies.',
    monthlyPriceUsd: 149,
    monthlyCredits: 2000,
    maxProjects: null,
    maxTeamSeats: 15,
    allowedFrameworks: [...ALL_FRAMEWORK_IDS],
    allowMultiScreenshot: true,
    allowAiEditor: true,
    allowAccuracyAnalyzer: true,
    allowTeamWorkspace: true,
    updatedAt: new Date().toISOString(),
  },
};

interface PersistedLedger {
  plans: Record<ServerPlanId, ServerPlanConfig>;
  users: Record<string, ServerUserAccount>;
  subscriptions: Record<string, ServerSubscriptionRecord>;
  transactions: ServerCreditTransaction[];
  processedIdempotencyKeys: string[];
}

const DATA_DIR = path.resolve(process.cwd(), '.pixelforge-data');
const LEDGER_FILE = path.join(DATA_DIR, 'credit-ledger.json');

let ledger: PersistedLedger = {
  plans: structuredClone(DEFAULT_PLANS),
  users: {},
  subscriptions: {},
  transactions: [],
  processedIdempotencyKeys: [],
};

const userLocks = new Map<string, Promise<void>>();

async function withUserLock<T>(uid: string, fn: () => Promise<T> | T): Promise<T> {
  const prev = userLocks.get(uid) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  userLocks.set(uid, prev.then(() => current));
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (userLocks.get(uid) === current) {
      userLocks.delete(uid);
    }
  }
}

function loadLedgerFromDisk(): void {
  try {
    if (!fs.existsSync(LEDGER_FILE)) return;
    const raw = fs.readFileSync(LEDGER_FILE, 'utf-8');
    const parsed = JSON.parse(raw) as Partial<PersistedLedger>;
    if (parsed.plans) {
      ledger.plans = {
        FREE: { ...DEFAULT_PLANS.FREE, ...(parsed.plans.FREE ?? {}) },
        STARTER: { ...DEFAULT_PLANS.STARTER, ...(parsed.plans.STARTER ?? {}) },
        PRO: { ...DEFAULT_PLANS.PRO, ...(parsed.plans.PRO ?? {}) },
        BUSINESS: { ...DEFAULT_PLANS.BUSINESS, ...(parsed.plans.BUSINESS ?? {}) },
      };
    }
    if (parsed.users) ledger.users = parsed.users;
    if (parsed.subscriptions) ledger.subscriptions = parsed.subscriptions;
    if (Array.isArray(parsed.transactions)) ledger.transactions = parsed.transactions;
    if (Array.isArray(parsed.processedIdempotencyKeys)) {
      ledger.processedIdempotencyKeys = parsed.processedIdempotencyKeys;
    }
  } catch {
    // Start fresh if disk ledger is unreadable
  }
}

function persistLedgerToDisk(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmp = `${LEDGER_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(ledger, null, 2), 'utf-8');
    fs.renameSync(tmp, LEDGER_FILE);
  } catch {
    // Non-fatal in ephemeral containers
  }
}

loadLedgerFromDisk();

export function getAllPlans(): ServerPlanConfig[] {
  return (['FREE', 'STARTER', 'PRO', 'BUSINESS'] as ServerPlanId[]).map((id) => ({
    ...ledger.plans[id],
  }));
}

export function getPlanConfig(planId: ServerPlanId): ServerPlanConfig {
  return { ...(ledger.plans[planId] ?? DEFAULT_PLANS.FREE) };
}

export function updatePlanConfig(
  planId: ServerPlanId,
  patch: Partial<Omit<ServerPlanConfig, 'id' | 'updatedAt'>>
): ServerPlanConfig {
  const existing = ledger.plans[planId];
  if (!existing) {
    throw new Error(`Unknown plan ID: ${planId}`);
  }

  const next: ServerPlanConfig = {
    ...existing,
    name: typeof patch.name === 'string' && patch.name.trim() ? patch.name.trim().slice(0, 64) : existing.name,
    tagline:
      typeof patch.tagline === 'string' && patch.tagline.trim()
        ? patch.tagline.trim().slice(0, 200)
        : existing.tagline,
    monthlyPriceUsd:
      typeof patch.monthlyPriceUsd === 'number' && Number.isFinite(patch.monthlyPriceUsd) && patch.monthlyPriceUsd >= 0
        ? Math.min(100000, Math.round(patch.monthlyPriceUsd))
        : existing.monthlyPriceUsd,
    monthlyCredits:
      typeof patch.monthlyCredits === 'number' && Number.isFinite(patch.monthlyCredits) && patch.monthlyCredits >= 0
        ? Math.min(1000000, Math.round(patch.monthlyCredits))
        : existing.monthlyCredits,
    maxProjects:
      patch.maxProjects === null
        ? null
        : typeof patch.maxProjects === 'number' && Number.isFinite(patch.maxProjects) && patch.maxProjects >= 1
        ? Math.min(100000, Math.round(patch.maxProjects))
        : existing.maxProjects,
    maxTeamSeats:
      typeof patch.maxTeamSeats === 'number' && Number.isFinite(patch.maxTeamSeats) && patch.maxTeamSeats >= 1
        ? Math.min(1000, Math.round(patch.maxTeamSeats))
        : existing.maxTeamSeats,
    allowedFrameworks: Array.isArray(patch.allowedFrameworks)
      ? patch.allowedFrameworks.filter((f): f is string => typeof f === 'string' && ALL_FRAMEWORK_IDS.includes(f))
      : existing.allowedFrameworks,
    allowMultiScreenshot:
      typeof patch.allowMultiScreenshot === 'boolean'
        ? patch.allowMultiScreenshot
        : existing.allowMultiScreenshot,
    allowAiEditor:
      typeof patch.allowAiEditor === 'boolean' ? patch.allowAiEditor : existing.allowAiEditor,
    allowAccuracyAnalyzer:
      typeof patch.allowAccuracyAnalyzer === 'boolean'
        ? patch.allowAccuracyAnalyzer
        : existing.allowAccuracyAnalyzer,
    allowTeamWorkspace:
      typeof patch.allowTeamWorkspace === 'boolean'
        ? patch.allowTeamWorkspace
        : existing.allowTeamWorkspace,
    updatedAt: new Date().toISOString(),
  };

  ledger.plans[planId] = next;
  persistLedgerToDisk();
  return { ...next };
}

export function ensureUserAccount(params: {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
  isAdmin: boolean;
}): { account: ServerUserAccount; subscription: ServerSubscriptionRecord; plan: ServerPlanConfig } {
  const now = new Date().toISOString();
  const existing = ledger.users[params.uid];

  if (!existing) {
    // Bootstrapped admins start on BUSINESS so the workspace owner can exercise every gated feature
    const initialPlanId: ServerPlanId = params.isAdmin ? 'BUSINESS' : 'FREE';
    const initialPlan = getPlanConfig(initialPlanId);

    const account: ServerUserAccount = {
      uid: params.uid,
      email: params.email,
      displayName: params.displayName,
      photoUrl: params.photoUrl,
      role: params.isAdmin ? 'ADMIN' : 'USER',
      planId: initialPlanId,
      creditsBalance: initialPlan.monthlyCredits,
      creditsUsedThisPeriod: 0,
      suspended: false,
      createdAt: now,
      updatedAt: now,
      lastActiveAt: now,
    };

    const periodEnd = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const subscription: ServerSubscriptionRecord = {
      id: `sub_${params.uid}`,
      userId: params.uid,
      planId: initialPlanId,
      status: 'ACTIVE',
      billingConfigured: false,
      periodStart: now,
      periodEnd,
      createdAt: now,
      updatedAt: now,
    };

    ledger.users[params.uid] = account;
    ledger.subscriptions[params.uid] = subscription;
    persistLedgerToDisk();

    return { account: { ...account }, subscription: { ...subscription }, plan: initialPlan };
  }

  existing.email = params.email || existing.email;
  existing.displayName = params.displayName || existing.displayName;
  if (params.photoUrl) existing.photoUrl = params.photoUrl;
  if (params.isAdmin) existing.role = 'ADMIN';
  existing.lastActiveAt = now;

  const subscription =
    ledger.subscriptions[params.uid] ??
    ({
      id: `sub_${params.uid}`,
      userId: params.uid,
      planId: existing.planId,
      status: 'ACTIVE',
      billingConfigured: false,
      periodStart: existing.createdAt,
      periodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
      createdAt: existing.createdAt,
      updatedAt: now,
    } satisfies ServerSubscriptionRecord);

  ledger.subscriptions[params.uid] = subscription;
  persistLedgerToDisk();

  return {
    account: { ...existing },
    subscription: { ...subscription },
    plan: getPlanConfig(existing.planId),
  };
}

export class EntitlementError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'EntitlementError';
    this.status = status;
    this.code = code;
  }
}

/**
 * Server-side feature gating & pre-flight balance check.
 * NEVER deducts credits here — deduction happens strictly after successful completion.
 */
export function assertUserEntitlement(params: {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
  isAdmin: boolean;
  action:
    | 'DESIGN_ANALYSIS'
    | 'CODE_GENERATION'
    | 'CODE_REPAIR'
    | 'AI_EDIT'
    | 'ACCURACY_IMPROVEMENT'
    | 'ACCURACY_CRITIQUE'
    | 'MULTI_PAGE_ADD';
  frameworkId?: string;
  existingProjectCount?: number;
}): { account: ServerUserAccount; plan: ServerPlanConfig; requiredCredits: number } {
  const { account, plan } = ensureUserAccount({
    uid: params.uid,
    email: params.email,
    displayName: params.displayName,
    photoUrl: params.photoUrl,
    isAdmin: params.isAdmin,
  });

  if (account.suspended) {
    throw new EntitlementError(
      403,
      'ACCOUNT_SUSPENDED',
      'This account has been suspended by an administrator. Contact support for assistance.'
    );
  }

  // Enforce project count ceiling on new screenshot analysis (project creation)
  if (
    params.action === 'DESIGN_ANALYSIS' &&
    plan.maxProjects !== null &&
    typeof params.existingProjectCount === 'number' &&
    params.existingProjectCount >= plan.maxProjects
  ) {
    throw new EntitlementError(
      403,
      'PROJECT_LIMIT_REACHED',
      `Your ${plan.name} plan allows up to ${plan.maxProjects} project(s). Remove an existing project or upgrade your plan.`
    );
  }

  // Enforce allowed frameworks gate
  if (
    (params.action === 'DESIGN_ANALYSIS' || params.action === 'CODE_GENERATION') &&
    params.frameworkId &&
    plan.allowedFrameworks.length > 0 &&
    !plan.allowedFrameworks.includes(params.frameworkId)
  ) {
    throw new EntitlementError(
      403,
      'FRAMEWORK_NOT_IN_PLAN',
      `Framework "${params.frameworkId}" is not enabled on the ${plan.name} plan. Upgrade to Starter or higher to unlock all frameworks.`
    );
  }

  // Enforce multi-screenshot gate
  if (params.action === 'MULTI_PAGE_ADD' && !plan.allowMultiScreenshot) {
    throw new EntitlementError(
      403,
      'FEATURE_GATED_MULTIPAGE',
      `Multi-page screenshot projects require the Starter plan or higher (current plan: ${plan.name}).`
    );
  }

  // Enforce AI editor gate
  if (params.action === 'AI_EDIT' && !plan.allowAiEditor) {
    throw new EntitlementError(
      403,
      'FEATURE_GATED_AI_EDITOR',
      `The AI Website Editor is disabled on your ${plan.name} plan.`
    );
  }

  // Enforce accuracy analyzer gate
  if (
    (params.action === 'ACCURACY_IMPROVEMENT' || params.action === 'ACCURACY_CRITIQUE') &&
    !plan.allowAccuracyAnalyzer
  ) {
    throw new EntitlementError(
      403,
      'FEATURE_GATED_ACCURACY',
      `Design Accuracy AI critique and automated refinement require the Starter plan or higher (current plan: ${plan.name}).`
    );
  }

  const mappedAction = params.action === 'MULTI_PAGE_ADD' ? 'DESIGN_ANALYSIS' : params.action;
  const requiredCredits = CREDIT_COST_BY_ACTION[mappedAction];

  if (requiredCredits > 0 && account.creditsBalance < requiredCredits) {
    throw new EntitlementError(
      402,
      'INSUFFICIENT_CREDITS',
      `Insufficient credits: this action requires ${requiredCredits} credit(s), but your balance is ${account.creditsBalance}.`
    );
  }

  return { account, plan, requiredCredits };
}

/**
 * Atomic, idempotent credit deduction executed ONLY AFTER a job succeeds.
 * Prevents duplicate deductions per job/request using idempotencyKey.
 */
export async function recordSuccessfulUsageAndDeductCredits(params: {
  uid: string;
  idempotencyKey: string;
  eventType:
    | 'DESIGN_ANALYSIS'
    | 'CODE_GENERATION'
    | 'CODE_REPAIR'
    | 'AI_EDIT'
    | 'ACCURACY_IMPROVEMENT'
    | 'ACCURACY_CRITIQUE';
  projectId: string | null;
  jobId: string | null;
  frameworkId: string | null;
  tokenUsage: TokenUsageMetrics;
  note?: string;
}): Promise<{
  alreadyProcessed: boolean;
  transaction: ServerCreditTransaction;
  creditsBalance: number;
}> {
  return withUserLock(params.uid, () => {
    const existingTx = ledger.transactions.find(
      (tx) => tx.idempotencyKey === params.idempotencyKey
    );
    const account = ledger.users[params.uid];

    if (existingTx) {
      return {
        alreadyProcessed: true,
        transaction: { ...existingTx },
        creditsBalance: account?.creditsBalance ?? existingTx.balanceAfter,
      };
    }

    const creditCost = CREDIT_COST_BY_ACTION[params.eventType] ?? 0;

    if (account) {
      const deducted = Math.min(account.creditsBalance, creditCost);
      account.creditsBalance = Math.max(0, account.creditsBalance - deducted);
      account.creditsUsedThisPeriod += deducted;
      account.updatedAt = new Date().toISOString();
    }

    const balanceAfter = account?.creditsBalance ?? 0;
    const tx: ServerCreditTransaction = {
      id: `usage_${crypto.randomUUID().slice(0, 10)}`,
      userId: params.uid,
      projectId: params.projectId,
      jobId: params.jobId,
      idempotencyKey: params.idempotencyKey,
      eventType: params.eventType,
      model: params.tokenUsage.model,
      promptTokens: params.tokenUsage.promptTokens,
      outputTokens: params.tokenUsage.outputTokens,
      thoughtTokens: params.tokenUsage.thoughtTokens,
      totalTokens: params.tokenUsage.totalTokens,
      estimatedCostUsd: params.tokenUsage.estimatedCostUsd,
      creditsConsumed: creditCost,
      balanceAfter,
      frameworkId: params.frameworkId,
      note: params.note ?? null,
      createdAt: new Date().toISOString(),
    };

    ledger.transactions.unshift(tx);
    ledger.processedIdempotencyKeys.push(params.idempotencyKey);
    if (ledger.processedIdempotencyKeys.length > 5000) {
      ledger.processedIdempotencyKeys = ledger.processedIdempotencyKeys.slice(-4000);
    }
    persistLedgerToDisk();

    return {
      alreadyProcessed: false,
      transaction: { ...tx },
      creditsBalance: balanceAfter,
    };
  });
}

export function getUserUsageSummary(uid: string): {
  records: ServerCreditTransaction[];
  totals: {
    totalJobs: number;
    totalCreditsConsumed: number;
    totalPromptTokens: number;
    totalOutputTokens: number;
    totalThoughtTokens: number;
    totalTokens: number;
    totalEstimatedCostUsd: number;
  };
} {
  const userRecords = ledger.transactions.filter((tx) => tx.userId === uid);
  const totals = userRecords.reduce(
    (acc, r) => {
      acc.totalJobs += 1;
      acc.totalCreditsConsumed += r.creditsConsumed;
      acc.totalPromptTokens += r.promptTokens;
      acc.totalOutputTokens += r.outputTokens;
      acc.totalThoughtTokens += r.thoughtTokens;
      acc.totalTokens += r.totalTokens;
      acc.totalEstimatedCostUsd += r.estimatedCostUsd;
      return acc;
    },
    {
      totalJobs: 0,
      totalCreditsConsumed: 0,
      totalPromptTokens: 0,
      totalOutputTokens: 0,
      totalThoughtTokens: 0,
      totalTokens: 0,
      totalEstimatedCostUsd: 0,
    }
  );
  totals.totalEstimatedCostUsd = Number(totals.totalEstimatedCostUsd.toFixed(6));
  return { records: userRecords, totals };
}

export function listAllUsersForAdmin(): Array<
  ServerUserAccount & { subscription: ServerSubscriptionRecord | null }
> {
  return Object.values(ledger.users)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((u) => ({
      ...u,
      subscription: ledger.subscriptions[u.uid] ? { ...ledger.subscriptions[u.uid] } : null,
    }));
}

export function adminUpdateUser(params: {
  uid: string;
  adminUid: string;
  suspended?: boolean;
  planId?: ServerPlanId;
  creditDelta?: number;
  setCreditsBalance?: number;
  reason?: string;
}): { account: ServerUserAccount; subscription: ServerSubscriptionRecord } {
  const account = ledger.users[params.uid];
  if (!account) {
    throw new Error(`User ${params.uid} not found.`);
  }

  const now = new Date().toISOString();

  if (typeof params.suspended === 'boolean') {
    if (params.uid === params.adminUid && params.suspended) {
      throw new Error('Administrators cannot suspend their own active account.');
    }
    account.suspended = params.suspended;
  }

  if (params.planId && ledger.plans[params.planId]) {
    account.planId = params.planId;
    const sub = ledger.subscriptions[params.uid];
    if (sub) {
      sub.planId = params.planId;
      sub.updatedAt = now;
    } else {
      ledger.subscriptions[params.uid] = {
        id: `sub_${params.uid}`,
        userId: params.uid,
        planId: params.planId,
        status: 'ACTIVE',
        billingConfigured: false,
        periodStart: now,
        periodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        createdAt: now,
        updatedAt: now,
      };
    }
  }

  let appliedDelta = 0;
  if (typeof params.setCreditsBalance === 'number' && Number.isFinite(params.setCreditsBalance)) {
    const target = Math.max(0, Math.min(10000000, Math.round(params.setCreditsBalance)));
    appliedDelta = target - account.creditsBalance;
    account.creditsBalance = target;
  } else if (typeof params.creditDelta === 'number' && Number.isFinite(params.creditDelta) && params.creditDelta !== 0) {
    const next = Math.max(0, Math.min(10000000, Math.round(account.creditsBalance + params.creditDelta)));
    appliedDelta = next - account.creditsBalance;
    account.creditsBalance = next;
  }

  if (appliedDelta !== 0) {
    ledger.transactions.unshift({
      id: `usage_${crypto.randomUUID().slice(0, 10)}`,
      userId: params.uid,
      projectId: null,
      jobId: null,
      idempotencyKey: `admin_adj_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`,
      eventType: 'ADMIN_ADJUSTMENT',
      model: null,
      promptTokens: 0,
      outputTokens: 0,
      thoughtTokens: 0,
      totalTokens: 0,
      estimatedCostUsd: 0,
      creditsConsumed: appliedDelta < 0 ? Math.abs(appliedDelta) : 0,
      balanceAfter: account.creditsBalance,
      frameworkId: null,
      note: params.reason || `Admin credit adjustment (${appliedDelta > 0 ? '+' : ''}${appliedDelta})`,
      createdAt: now,
    });
  }

  account.updatedAt = now;
  persistLedgerToDisk();

  return {
    account: { ...account },
    subscription: { ...ledger.subscriptions[params.uid] },
  };
}

export function getAdminGlobalStats(): {
  totalUsers: number;
  suspendedUsers: number;
  activeSubscriptions: number;
  subscriptionsByPlan: Record<ServerPlanId, number>;
  totalCreditsConsumed: number;
  totalApiCalls: number;
  totalTokens: number;
  totalEstimatedCostUsd: number;
  recentTransactions: ServerCreditTransaction[];
} {
  const users = Object.values(ledger.users);
  const subs = Object.values(ledger.subscriptions);
  const subscriptionsByPlan: Record<ServerPlanId, number> = {
    FREE: 0,
    STARTER: 0,
    PRO: 0,
    BUSINESS: 0,
  };
  for (const s of subs) {
    if (s.status === 'ACTIVE' && subscriptionsByPlan[s.planId] !== undefined) {
      subscriptionsByPlan[s.planId] += 1;
    }
  }

  let totalCreditsConsumed = 0;
  let totalApiCalls = 0;
  let totalTokens = 0;
  let totalEstimatedCostUsd = 0;

  for (const tx of ledger.transactions) {
    totalCreditsConsumed += tx.creditsConsumed;
    if (tx.eventType !== 'ADMIN_ADJUSTMENT') {
      totalApiCalls += 1;
    }
    totalTokens += tx.totalTokens;
    totalEstimatedCostUsd += tx.estimatedCostUsd;
  }

  return {
    totalUsers: users.length,
    suspendedUsers: users.filter((u) => u.suspended).length,
    activeSubscriptions: subs.filter((s) => s.status === 'ACTIVE').length,
    subscriptionsByPlan,
    totalCreditsConsumed,
    totalApiCalls,
    totalTokens,
    totalEstimatedCostUsd: Number(totalEstimatedCostUsd.toFixed(6)),
    recentTransactions: ledger.transactions.slice(0, 50),
  };
}
