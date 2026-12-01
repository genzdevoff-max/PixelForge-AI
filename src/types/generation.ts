export enum GenerationStatus {
  QUEUED = 'QUEUED',
  ANALYZING_DESIGN = 'ANALYZING_DESIGN',
  EXTRACTING_TOKENS = 'EXTRACTING_TOKENS',
  SYNTHESIZING_CODE = 'SYNTHESIZING_CODE',
  BUILDING_PREVIEW = 'BUILDING_PREVIEW',
  REPAIRING_CODE = 'REPAIRING_CODE',
  VALIDATING_OUTPUT = 'VALIDATING_OUTPUT',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

export type GenerationJobKind = 'DESIGN_ANALYSIS' | 'CODE_GENERATION' | 'CODE_REPAIR';

export interface GenerationOptions {
  responsive: boolean;
  darkMode: boolean;
  animations: boolean;
  reusableComponents: boolean;
  interactions: boolean;
  seo: boolean;
}

export const DEFAULT_GENERATION_OPTIONS: GenerationOptions = {
  responsive: true,
  darkMode: false,
  animations: true,
  reusableComponents: true,
  interactions: true,
  seo: true,
};

export type BuildDiagnosticKind =
  | 'compile-error'
  | 'missing-import'
  | 'console-error'
  | 'runtime-error'
  | 'broken-image'
  | 'validation-error';

export interface BuildDiagnostic {
  id: string;
  kind: BuildDiagnosticKind;
  severity: 'error' | 'warning';
  filePath: string | null;
  line: number | null;
  column: number | null;
  message: string;
}

export interface SandboxBuildResult {
  success: boolean;
  frameworkId: string;
  entryFile: string;
  previewHtml: string | null;
  previewMode: 'full' | 'compatible';
  previewNotice: string | null;
  diagnostics: BuildDiagnostic[];
  builtAt: string;
}

/**
 * Normalized bounding box on a 0..1000 coordinate scale relative to the source screenshot.
 * x=0 is left edge, x=1000 is right edge; y=0 is top edge, y=1000 is bottom edge.
 */
export interface NormalizedBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Exact integer pixel bounding box relative to the full screenshot dimensions.
 */
export interface PixelBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Relative percentage bounding box (0..100%) relative to the full screenshot dimensions.
 */
export interface PercentBoundingBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MeasuredColorSwatch {
  hex: string;
  percentage: number;
  role: 'background' | 'surface' | 'text' | 'button' | 'border' | 'accent';
}

export interface DetectedSectionBoundary {
  index: number;
  yStartPx: number;
  yEndPx: number;
  heightPx: number;
  yStartPct: number;
  yEndPct: number;
  dominantBgHex: string;
  edgeStrength: number;
}

export interface MeasuredImageMetrics {
  widthPx: number;
  heightPx: number;
  gridStepPx: number;
  dominantColors: MeasuredColorSwatch[];
  backgroundColors: string[];
  textColors: string[];
  buttonColors: string[];
  borderColors: string[];
  detectedBoundaries: DetectedSectionBoundary[];
}

export interface GoogleFontSpec {
  family: string;
  weights: number[];
  fallbackStack: string;
  cssImportUrl: string;
}

export interface OcrVerificationCorrection {
  elementId: string;
  sectionName: string;
  before: string;
  after: string;
}

export interface OcrVerificationSummary {
  verified: boolean;
  totalTextNodesChecked: number;
  correctionsApplied: number;
  missedTextFound: number;
  correctedSamples: OcrVerificationCorrection[];
}

export interface DesignColorToken {
  name: string;
  hex: string;
  usage: 'background' | 'surface' | 'text' | 'accent' | 'border' | 'semantic';
}

export interface DesignGradientToken {
  name: string;
  cssValue: string;
  usage: string;
}

export interface DesignTypographyToken {
  role: 'display' | 'heading' | 'subheading' | 'body' | 'label' | 'caption' | 'mono';
  fontFamily: string;
  googleFontMatch: string;
  fallbackStack?: string;
  isInferredFont: boolean;
  fontSizePx: number;
  fontWeight: number;
  lineHeight: number;
  textAlign: 'left' | 'center' | 'right' | 'justify';
  letterSpacing: string;
}

export interface DesignBorderToken {
  name: string;
  cssValue: string;
  usage: string;
}

export interface DesignShadowToken {
  name: string;
  cssValue: string;
  usage: string;
}

export interface DesignElementStyles {
  backgroundColor: string | null;
  textColor: string | null;
  fontSizePx: number | null;
  fontWeight: number | null;
  lineHeight?: number | null;
  letterSpacing?: string | null;
  textAlign: 'left' | 'center' | 'right' | 'justify' | null;
  borderRadiusPx: number | null;
  border: string | null;
}

export interface DesignElementSpec {
  id: string;
  kind:
    | 'heading'
    | 'text'
    | 'button'
    | 'link'
    | 'card'
    | 'input'
    | 'form'
    | 'icon'
    | 'image'
    | 'logo'
    | 'badge'
    | 'nav'
    | 'container'
    | 'list'
    | 'divider'
    | 'other';
  visibleText: string | null;
  position: NormalizedBoundingBox;
  pixelBox?: PixelBoundingBox;
  percentBox?: PercentBoundingBox;
  styles: DesignElementStyles;
  notes: string;
}

export interface DesignSectionLayout {
  containerType: 'full-width' | 'centered-container' | 'split' | 'sidebar-main';
  display: 'flex' | 'grid' | 'block';
  columns: number;
  gapPx: number;
  paddingDescription: string;
}

export interface DesignSectionSpec {
  id: string;
  name: string;
  role:
    | 'header'
    | 'navigation'
    | 'hero'
    | 'content'
    | 'features'
    | 'pricing'
    | 'form'
    | 'table'
    | 'cta'
    | 'footer'
    | 'sidebar'
    | 'custom';
  order: number;
  layout: DesignSectionLayout;
  boundingBox: NormalizedBoundingBox;
  pixelBox?: PixelBoundingBox;
  percentBox?: PercentBoundingBox;
  elements: DesignElementSpec[];
  visualNotes: string;
}

export interface ReusableComponentSpec {
  id: string;
  name: string;
  category: 'button' | 'card' | 'form' | 'nav' | 'modal' | 'badge' | 'table' | 'list-item' | 'other';
  occurrences: number;
  description: string;
  variants: string[];
}

export interface DesignAssetSpec {
  id: string;
  name: string;
  assetType: 'logo' | 'photo' | 'illustration' | 'avatar' | 'icon' | 'background' | 'chart' | 'other';
  extractionStatus: 'extractable' | 'needs_placeholder';
  reason: string;
  boundingBox: NormalizedBoundingBox;
  pixelBox?: PixelBoundingBox;
  percentBox?: PercentBoundingBox;
  altText: string;
}

export interface DesignSpec {
  id: string;
  projectId: string;
  sourceAssetId: string;
  pageTitle: string;
  pageSummary: string;
  viewportWidthPx: number;
  viewportHeightPx: number;
  themeMode: 'dark' | 'light' | 'mixed';
  sectionOrder: string[];
  colorTokens: DesignColorToken[];
  gradients: DesignGradientToken[];
  typographyTokens: DesignTypographyToken[];
  googleFonts?: GoogleFontSpec[];
  spacingScalePx: number[];
  borderRadiusScalePx: number[];
  borders: DesignBorderToken[];
  shadows: DesignShadowToken[];
  sections: DesignSectionSpec[];
  reusableComponents: ReusableComponentSpec[];
  assets: DesignAssetSpec[];
  visualHierarchyNotes: string[];
  measuredMetrics?: MeasuredImageMetrics;
  ocrVerification?: OcrVerificationSummary;
  extractedAt: string;
}

export interface TokenUsageMetrics {
  model: string;
  promptTokens: number;
  outputTokens: number;
  thoughtTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
}

export interface JobStageEntry {
  status: GenerationStatus;
  timestamp: string;
  message: string;
}

export interface GenerationJob {
  id: string;
  kind?: GenerationJobKind;
  projectId: string;
  userId: string;
  sourceAssetId: string;
  designSpecId: string | null;
  frameworkId: string;
  model: string;
  status: GenerationStatus;
  progressPercent: number;
  attempts: number;
  maxRetries: number;
  repairAttempts?: number;
  maxRepairRetries?: number;
  creditsCharged: number;
  tokenUsage: TokenUsageMetrics | null;
  stageHistory: JobStageEntry[];
  errorCode: string | null;
  errorMessage: string | null;
  startedAt: string | null;
  completedAt: string | null;
  createdAt: string;
}

export interface CroppedAssetResult {
  assetId: string;
  status: 'cropped' | 'placeholder' | 'failed';
  dataUrl: string | null;
  pixelBox: {
    x: number;
    y: number;
    width: number;
    height: number;
  } | null;
  error?: string;
}
