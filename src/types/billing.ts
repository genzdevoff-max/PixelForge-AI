import { PlanTier } from './user';

export enum BillingInterval {
  MONTHLY = 'MONTHLY',
  ANNUAL = 'ANNUAL',
}

export enum UsageEventType {
  DESIGN_ANALYSIS = 'DESIGN_ANALYSIS',
  SCREENSHOT_TO_CODE = 'SCREENSHOT_TO_CODE',
  ITERATION_REFINEMENT = 'ITERATION_REFINEMENT',
  RESPONSIVE_VARIANT = 'RESPONSIVE_VARIANT',
  CODE_EXPORT = 'CODE_EXPORT',
}

export interface PlanLimits {
  monthlyCredits: number;
  maxProjects: number | null; // null indicates unlimited
  maxUploadSizeMb: number;
  maxFilesPerProject: number;
  maxTeamSeats: number;
  concurrentJobs: number;
  customDesignTokens: boolean;
  priorityQueue: boolean;
  githubExport: boolean;
  apiAccess: boolean;
}

export interface Plan {
  id: PlanTier;
  name: string;
  audience: string;
  description: string;
  monthlyPriceUsd: number;
  annualPriceUsd: number;
  highlighted: boolean;
  limits: PlanLimits;
  includedCapabilities: string[];
}

export interface UsageRecord {
  id: string;
  userId: string;
  projectId: string | null;
  jobId: string | null;
  eventType: UsageEventType;
  model: string | null;
  promptTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  creditsConsumed: number;
  balanceAfter: number | null;
  frameworkId: string | null;
  metadata: Record<string, string | number | boolean>;
  createdAt: string;
}
