import type { DesignSpec, TokenUsageMetrics } from './generation';

export interface SelectedElementContext {
  selector: string;
  tagName: string;
  outerHtml: string;
  textPreview: string;
  sourceFileHint: string | null;
  computedStyles: {
    color: string;
    backgroundColor: string;
    fontFamily: string;
    fontSize: string;
    fontWeight: string;
    padding: string;
    margin: string;
    borderRadius: string;
  };
  boundingRect: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

export interface FileDiffSummary {
  path: string;
  action: 'modified' | 'added' | 'deleted';
  addedLines: number;
  removedLines: number;
  previewHunk: string;
}

export interface AiEditChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  selectedElement?: SelectedElementContext | null;
  diffSummary?: FileDiffSummary[];
  versionId?: string | null;
  tokenUsage?: TokenUsageMetrics | null;
  error?: string | null;
}

export type VersionSource =
  | 'CODE_GENERATION'
  | 'MULTI_PAGE_GENERATION'
  | 'MANUAL_EDIT'
  | 'AI_EDIT'
  | 'AUTO_REPAIR'
  | 'ACCURACY_IMPROVEMENT'
  | 'RESTORE';

export interface ProjectVersionMeta {
  id: string;
  versionNumber: number;
  label: string;
  source: VersionSource;
  summary: string;
  changedPaths: string[];
  fileCount: number;
  createdAt: string;
}

export interface ProjectVersionState {
  versions: ProjectVersionMeta[];
  currentVersionId: string | null;
  currentIndex: number;
  canUndo: boolean;
  canRedo: boolean;
}

export const PAGE_NAME_PRESETS = [
  'Home',
  'About',
  'Services',
  'Contact',
  'Login',
  'Dashboard',
] as const;

export type PageNamePreset = (typeof PAGE_NAME_PRESETS)[number];

export interface ProjectPageItem {
  id: string;
  projectId: string;
  name: string;
  route: string;
  isPrimary: boolean;
  fileName: string;
  widthPx: number;
  heightPx: number;
  screenshotDataUrl: string | null;
  designSpec: DesignSpec | null;
  status: 'ANALYZING' | 'READY' | 'FAILED';
  errorMessage: string | null;
  createdAt: string;
}

export interface AccuracyBreakdown {
  layout: number;
  color: number;
  typography: number;
  positioning: number;
  spacing: number;
  imagePlacement: number;
  proportions: number;
}

export interface AccuracyDiffRegion {
  id: string;
  label: string;
  xPercent: number;
  yPercent: number;
  widthPercent: number;
  heightPercent: number;
  severity: 'high' | 'medium' | 'low';
  deltaScore: number;
}

export interface AccuracyWrittenDifference {
  category: keyof AccuracyBreakdown | 'general';
  severity: 'high' | 'medium' | 'low';
  region: string;
  observation: string;
  suggestedFix: string;
}

export interface AccuracyPixelMetrics {
  ssimScore: number;
  edgeCorrelation: number;
  colorHistogramSimilarity: number;
  sectionProportionScore: number;
  whitespaceBalanceScore: number;
  textDensityScore: number;
  mediaPlacementScore: number;
}

export interface AccuracyReport {
  id: string;
  createdAt: string;
  overallScore: number;
  breakdown: AccuracyBreakdown;
  pixelMetrics: AccuracyPixelMetrics;
  diffRegions: AccuracyDiffRegion[];
  heatmapDataUrl: string;
  capturedPreviewDataUrl: string;
  referenceDataUrl: string;
  widthPx: number;
  heightPx: number;
  writtenDifferences: AccuracyWrittenDifference[];
  geminiCritiqueSummary: string | null;
  usedGeminiCritique: boolean;
  disclaimer: string;
}

export interface AccuracyImprovementStep {
  iteration: number;
  beforeScore: number;
  afterScore: number;
  delta: number;
  changedPaths: string[];
  summary: string;
  beforeBreakdown: AccuracyBreakdown;
  afterBreakdown: AccuracyBreakdown;
  timestamp: string;
}
