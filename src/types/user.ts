export enum UserRole {
  USER = 'USER',
  ADMIN = 'ADMIN',
}

export enum PlanTier {
  FREE = 'FREE',
  STARTER = 'STARTER',
  PRO = 'PRO',
  BUSINESS = 'BUSINESS',
}

export interface UserPreferences {
  defaultFrameworkId: string;
  defaultViewportId: string;
  emailNotifications: boolean;
  compactFileTree: boolean;
}

export interface User {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  role: UserRole;
  planTier: PlanTier;
  creditBalance: number;
  emailVerified: boolean;
  preferences: UserPreferences;
  createdAt: string;
  updatedAt: string;
}
