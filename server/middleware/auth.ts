import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  displayName: string;
  photoUrl: string | null;
  isAdmin: boolean;
  rawToken: string;
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

const BOOTSTRAPPED_ADMIN_EMAILS = ['genzdevoff@gmail.com'];

function loadFirebaseProjectId(): string {
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { projectId?: string };
      if (parsed.projectId && parsed.projectId !== 'remixed-project-id') {
        return parsed.projectId;
      }
    }
  } catch {
    // Fall back to environment variable
  }
  return process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '';
}

function getAdminAuth() {
  const projectId = loadFirebaseProjectId();
  if (!projectId) {
    throw new Error('Firebase projectId is not configured in firebase-applet-config.json.');
  }
  const app = getApps().length ? getApp() : initializeApp({ projectId });
  return getAuth(app);
}

function getAdminEmailAllowlist(): Set<string> {
  const fromEnv = (process.env.ADMIN_EMAILS || '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return new Set([...BOOTSTRAPPED_ADMIN_EMAILS.map((e) => e.toLowerCase()), ...fromEnv]);
}

export function checkIsAdminToken(decoded: DecodedIdToken): boolean {
  if (decoded.admin === true || decoded.role === 'ADMIN' || decoded.role === 'admin') {
    return true;
  }
  const email = typeof decoded.email === 'string' ? decoded.email.toLowerCase() : '';
  if (email && decoded.email_verified === true && getAdminEmailAllowlist().has(email)) {
    return true;
  }
  return false;
}

export async function verifyBearerToken(token: string): Promise<AuthenticatedUser> {
  const adminAuth = getAdminAuth();
  // verifyIdToken(token) verifies signature & expiry via Google public certs — requires zero IAM.
  const decoded = await adminAuth.verifyIdToken(token);
  const email = typeof decoded.email === 'string' ? decoded.email : `${decoded.uid}@pixelforge.local`;
  const displayName =
    typeof decoded.name === 'string' && decoded.name.trim()
      ? decoded.name.trim()
      : email.split('@')[0] || 'PixelForge User';

  return {
    uid: decoded.uid,
    email,
    emailVerified: decoded.email_verified === true,
    displayName,
    photoUrl: typeof decoded.picture === 'string' ? decoded.picture : null,
    isAdmin: checkIsAdminToken(decoded),
    rawToken: token,
  };
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.header('authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]?.trim()) {
    res.status(401).json({
      code: 'UNAUTHENTICATED',
      error: 'Authentication required. Sign in to obtain a verified Firebase ID token.',
    });
    return;
  }

  try {
    const user = await verifyBearerToken(match[1].trim());
    req.authUser = user;
    next();
  } catch (err) {
    res.status(401).json({
      code: 'INVALID_ID_TOKEN',
      error:
        err instanceof Error
          ? `Invalid or expired Firebase ID token: ${err.message}`
          : 'Invalid or expired Firebase ID token.',
    });
  }
}

export async function requireAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  await requireAuth(req, res, () => {
    if (!req.authUser?.isAdmin) {
      res.status(403).json({
        code: 'ADMIN_REQUIRED',
        error: 'Administrator privileges are required to access this endpoint.',
      });
      return;
    }
    next();
  });
}
