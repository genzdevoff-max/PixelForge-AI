import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import type { Project, ProjectFile } from '../types';

export interface UploadedStorageAsset {
  storagePath: string;
  downloadUrl: string;
}

function sanitizeId(raw: string): string {
  const clean = raw.replace(/[^a-zA-Z0-9_\-]/g, '_').slice(0, 120);
  return clean || `id_${Date.now()}`;
}

/**
 * Bootstraps the authenticated user's /users/{uid} and /subscriptions/sub_{uid} documents
 * in Firestore while obeying strict firestore.rules schema and anti-escalation checks.
 */
export async function ensureFirestoreUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
  photoUrl: string | null;
  isAdmin: boolean;
}): Promise<void> {
  const userPath = `users/${params.uid}`;
  try {
    const userRef = doc(db, 'users', params.uid);
    const snap = await getDoc(userRef);
    if (!snap.exists()) {
      const payload: Record<string, unknown> = {
        uid: params.uid,
        email: params.email.slice(0, 254),
        displayName: (params.displayName || 'PixelForge User').slice(0, 120),
        role: params.isAdmin ? 'ADMIN' : 'USER',
        planId: params.isAdmin ? 'BUSINESS' : 'FREE',
        creditsBalance: params.isAdmin ? 2000 : 10,
        creditsUsedThisPeriod: 0,
        suspended: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (params.photoUrl && params.photoUrl.length <= 512) {
        payload.photoUrl = params.photoUrl;
      }
      await setDoc(userRef, payload);
    }
  } catch (err) {
    // Log structured Firestore error without blocking auth session if offline/quota hit
    try {
      handleFirestoreError(err, OperationType.WRITE, userPath);
    } catch {
      // Handled gracefully
    }
  }

  const subId = sanitizeId(`sub_${params.uid}`);
  const subPath = `subscriptions/${subId}`;
  try {
    const subRef = doc(db, 'subscriptions', subId);
    const subSnap = await getDoc(subRef);
    if (!subSnap.exists()) {
      await setDoc(subRef, {
        id: subId,
        userId: params.uid,
        planId: params.isAdmin ? 'BUSINESS' : 'FREE',
        status: 'ACTIVE',
        billingConfigured: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, subPath);
    } catch {
      // Handled gracefully
    }
  }
}

/**
 * Uploads a reference screenshot or cropped asset binary to Firebase Storage under the user's
 * isolated bucket prefix and returns ONLY the storagePath + downloadUrl for Firestore storage.
 */
export async function uploadAssetToStorage(params: {
  uid: string;
  projectId: string;
  assetId: string;
  file: Blob | File;
  fileName: string;
  mimeType: string;
}): Promise<UploadedStorageAsset | null> {
  const safeName = params.fileName.replace(/[^a-zA-Z0-9._\-]/g, '_').slice(0, 120);
  const storagePath = `users/${params.uid}/projects/${sanitizeId(params.projectId)}/${sanitizeId(
    params.assetId
  )}_${safeName}`;

  try {
    const storageRef = ref(storage, storagePath);
    await uploadBytes(storageRef, params.file, {
      contentType: params.mimeType,
    });
    const downloadUrl = await getDownloadURL(storageRef);
    return { storagePath, downloadUrl };
  } catch (err) {
    console.warn(
      '[PixelForge Storage] Firebase Storage upload skipped (ensure Storage is enabled in Firebase Console):',
      err instanceof Error ? err.message : String(err)
    );
    return null;
  }
}

/**
 * Persists project metadata and optional Storage-backed DesignAsset reference to Firestore.
 * Never writes raw base64 images to Firestore.
 */
export async function syncProjectToFirestore(params: {
  uid: string;
  project: Project;
  asset?: {
    id: string;
    fileName: string;
    mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
    sizeBytes: number;
    widthPx: number;
    heightPx: number;
    storagePath: string;
    downloadUrl?: string;
  } | null;
}): Promise<boolean> {
  const projectId = sanitizeId(params.project.id);
  const projectPath = `projects/${projectId}`;
  let projectSynced = false;

  try {
    const projRef = doc(db, 'projects', projectId);
    const existing = await getDoc(projRef);
    const status =
      params.project.status === 'READY' ||
      params.project.status === 'FAILED' ||
      params.project.status === 'GENERATING'
        ? params.project.status
        : 'DRAFT';

    const safeName = (params.project.name || 'Untitled Project').slice(0, 140);
    const safeSlug = (params.project.slug || projectId).slice(0, 160);
    const safeFrameworkId = (params.project.frameworkId || 'react-tailwind-ts').slice(0, 64);
    const safeViewportId = (params.project.targetViewportId || 'desktop-1440').slice(0, 64);
    const safeFileCount = Math.max(0, Math.min(500, Number.isFinite(params.project.fileCount) ? Math.floor(params.project.fileCount) : 0));

    if (!existing.exists()) {
      const createData: Record<string, unknown> = {
        id: projectId,
        userId: params.uid,
        name: safeName,
        slug: safeSlug,
        frameworkId: safeFrameworkId,
        viewportId: safeViewportId,
        status,
        fileCount: safeFileCount,
        pageCount: 1,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (params.project.sourceAssetId) {
        createData.sourceAssetId = sanitizeId(params.project.sourceAssetId);
      }
      if (params.asset?.downloadUrl && !params.asset.downloadUrl.startsWith('data:')) {
        createData.thumbnailUrl = params.asset.downloadUrl.slice(0, 1024);
      }
      await setDoc(projRef, createData);
    } else {
      const updateData: Record<string, unknown> = {
        name: safeName,
        slug: safeSlug,
        frameworkId: safeFrameworkId,
        viewportId: safeViewportId,
        status,
        fileCount: safeFileCount,
        updatedAt: serverTimestamp(),
      };
      if (params.asset?.downloadUrl && !params.asset.downloadUrl.startsWith('data:')) {
        updateData.thumbnailUrl = params.asset.downloadUrl.slice(0, 1024);
      }
      await setDoc(projRef, updateData, { merge: true });
    }
    projectSynced = true;
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, projectPath);
    } catch {
      // Non-blocking sync
    }
  }

  if (projectSynced && params.asset) {
    const assetId = sanitizeId(params.asset.id);
    const assetPath = `design_assets/${assetId}`;
    try {
      const assetRef = doc(db, 'design_assets', assetId);
      const existingAsset = await getDoc(assetRef);
      const safeWidth = Math.max(1, Math.min(16384, Math.floor(params.asset.widthPx || 1440)));
      const safeHeight = Math.max(1, Math.min(16384, Math.floor(params.asset.heightPx || 900)));

      if (!existingAsset.exists()) {
        const assetData: Record<string, unknown> = {
          id: assetId,
          projectId,
          userId: params.uid,
          role: 'SOURCE_SCREENSHOT',
          fileName: (params.asset.fileName || 'screenshot.png').slice(0, 200),
          mimeType: params.asset.mimeType,
          sizeBytes: Math.max(0, Math.min(26214400, Math.floor(params.asset.sizeBytes || 0))),
          widthPx: safeWidth,
          heightPx: safeHeight,
          storagePath: params.asset.storagePath.slice(0, 512),
          createdAt: serverTimestamp(),
        };
        if (params.asset.downloadUrl && !params.asset.downloadUrl.startsWith('data:')) {
          assetData.downloadUrl = params.asset.downloadUrl.slice(0, 1024);
        }
        await setDoc(assetRef, assetData);
      } else {
        const updateAssetData: Record<string, unknown> = {
          widthPx: safeWidth,
          heightPx: safeHeight,
        };
        if (params.asset.downloadUrl && !params.asset.downloadUrl.startsWith('data:')) {
          updateAssetData.downloadUrl = params.asset.downloadUrl.slice(0, 1024);
        }
        await setDoc(assetRef, updateAssetData, { merge: true });
      }
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, assetPath);
      } catch {
        // Non-blocking sync
      }
    }
  }

  return projectSynced;
}

/**
 * Syncs generated text source files (never binary base64 images) to Firestore `project_files`.
 * Guarantees parent `/projects/{projectId}` exists first, preserves immutable `createdAt`
 * on updates, and chunks writes (5 per batch) to stay strictly under Firestore's 20-lookup batch cap.
 */
export async function syncProjectFilesToFirestore(params: {
  uid: string;
  projectId: string;
  project?: Project;
  files: ProjectFile[];
}): Promise<void> {
  const projectId = sanitizeId(params.projectId);
  const textFiles = params.files.filter(
    (f) => f.kind !== 'ASSET' && !f.content.startsWith('data:image/') && f.content.length <= 262144
  );
  if (textFiles.length === 0) return;

  try {
    // 1. Guarantee parent project document exists so ownsProject() succeeds on create
    if (params.project) {
      const ok = await syncProjectToFirestore({
        uid: params.uid,
        project: params.project,
      });
      if (!ok) return;
    } else {
      const projSnap = await getDoc(doc(db, 'projects', projectId));
      if (!projSnap.exists()) return;
    }

    // 2. Discover which file documents already exist so we use update (preserving createdAt) vs create
    const existingSnap = await getDocs(
      query(collection(db, 'project_files'), where('userId', '==', params.uid))
    );
    const existingFileIds = new Set<string>(existingSnap.docs.map((d) => d.id));

    // 3. Deduplicate by sanitized fileId and sanitize every field to match isValidProjectFile
    const deduped = new Map<string, ProjectFile>();
    for (const file of textFiles.slice(0, 40)) {
      const fileId = sanitizeId(`${projectId}_${file.id}`);
      deduped.set(fileId, file);
    }
    const entries = Array.from(deduped.entries());

    // 4. Commit in chunks of 5 docs per batch (<= 10 ownsProject lookups, well below Firestore's 20 limit)
    const BATCH_CHUNK_SIZE = 5;
    for (let i = 0; i < entries.length; i += BATCH_CHUNK_SIZE) {
      const chunk = entries.slice(i, i + BATCH_CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const [fileId, file] of chunk) {
        const fileRef = doc(db, 'project_files', fileId);
        const safePath = (file.path || 'untitled.txt').slice(0, 260);
        const safeLanguage = (file.language || 'text').slice(0, 32);
        const safeKind = (String(file.kind || 'CONFIG') || 'CONFIG').slice(0, 32);
        const safeContent = (file.content ?? '').slice(0, 262144);
        const rawBytes = Number.isFinite(file.sizeBytes) ? Math.floor(file.sizeBytes) : safeContent.length;
        const safeSizeBytes = Math.max(0, Math.min(524288, rawBytes));

        if (existingFileIds.has(fileId)) {
          batch.update(fileRef, {
            path: safePath,
            language: safeLanguage,
            kind: safeKind,
            content: safeContent,
            sizeBytes: safeSizeBytes,
            updatedAt: serverTimestamp(),
          });
        } else {
          batch.set(fileRef, {
            id: fileId,
            projectId,
            userId: params.uid,
            path: safePath,
            language: safeLanguage,
            kind: safeKind,
            content: safeContent,
            sizeBytes: safeSizeBytes,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          existingFileIds.add(fileId);
        }
      }
      await batch.commit();
    }
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, 'project_files');
    } catch {
      // Non-blocking sync
    }
  }
}

/**
 * Loads user-owned project summaries directly from Firestore `projects` collection
 * using an explicit `where('userId', '==', uid)` query matching firestore.rules.
 */
export async function listFirestoreProjectsForUser(uid: string): Promise<
  Array<{
    id: string;
    name: string;
    frameworkId: string;
    status: string;
    fileCount: number;
    thumbnailUrl?: string;
  }>
> {
  try {
    const q = query(collection(db, 'projects'), where('userId', '==', uid));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        id: String(data.id || d.id),
        name: String(data.name || 'Untitled Project'),
        frameworkId: String(data.frameworkId || 'react-tailwind-ts'),
        status: String(data.status || 'READY'),
        fileCount: Number(data.fileCount || 0),
        thumbnailUrl: typeof data.thumbnailUrl === 'string' ? data.thumbnailUrl : undefined,
      };
    });
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.LIST, 'projects');
    } catch {
      return [];
    }
  }
}

/**
 * Admin-only: syncs updated plan configuration directly to Firestore `/plans/{planId}`.
 */
export async function syncPlanConfigToFirestore(plan: {
  id: 'FREE' | 'STARTER' | 'PRO' | 'BUSINESS';
  name: string;
  monthlyPriceUsd: number;
  monthlyCredits: number;
  maxProjects: number | null;
  allowedFrameworks: string[];
  allowMultiScreenshot: boolean;
  allowAiEditor: boolean;
  allowAccuracyAnalyzer: boolean;
  allowTeamWorkspace: boolean;
}): Promise<void> {
  const path = `plans/${plan.id}`;
  try {
    await setDoc(doc(db, 'plans', plan.id), {
      ...plan,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    try {
      handleFirestoreError(err, OperationType.WRITE, path);
    } catch {
      // Non-blocking
    }
  }
}
