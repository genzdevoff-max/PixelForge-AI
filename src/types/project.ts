export enum ProjectStatus {
  DRAFT = 'DRAFT',
  GENERATING = 'GENERATING',
  READY = 'READY',
  FAILED = 'FAILED',
  ARCHIVED = 'ARCHIVED',
}

export enum ProjectFileKind {
  COMPONENT = 'COMPONENT',
  STYLE = 'STYLE',
  CONFIG = 'CONFIG',
  MARKUP = 'MARKUP',
  SCRIPT = 'SCRIPT',
  ASSET = 'ASSET',
}

export enum AssetMimeType {
  PNG = 'image/png',
  JPEG = 'image/jpeg',
  WEBP = 'image/webp',
  SVG = 'image/svg+xml',
}

export interface ProjectFile {
  id: string;
  projectId: string;
  path: string;
  fileName: string;
  language: string;
  kind: ProjectFileKind;
  content: string;
  sizeBytes: number;
  isEntryPoint: boolean;
  updatedAt: string;
}

export interface DesignAsset {
  id: string;
  projectId: string;
  userId: string;
  fileName: string;
  mimeType: AssetMimeType;
  sizeBytes: number;
  widthPx: number;
  heightPx: number;
  storageKey: string;
  previewUrl: string | null;
  checksumSha256: string;
  uploadedAt: string;
}

export interface Project {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  description: string;
  frameworkId: string;
  targetViewportId: string;
  status: ProjectStatus;
  sourceAssetId: string | null;
  latestJobId: string | null;
  fileCount: number;
  createdAt: string;
  updatedAt: string;
}
