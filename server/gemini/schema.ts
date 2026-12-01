import { Type, type Schema } from '@google/genai';
import { z } from 'zod';

const NormalizedBoxZod = z.object({
  x: z.number().min(0).max(1000),
  y: z.number().min(0).max(1000),
  width: z.number().min(0).max(1000),
  height: z.number().min(0).max(1000),
});

const PixelBoxZod = z.object({
  x: z.number().min(0),
  y: z.number().min(0),
  width: z.number().min(0),
  height: z.number().min(0),
});

const PercentBoxZod = z.object({
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  width: z.number().min(0).max(100),
  height: z.number().min(0).max(100),
});

const ColorTokenZod = z.object({
  name: z.string().min(1),
  hex: z
    .string()
    .regex(
      /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/,
      'Must be a valid hex color like #0A0E1A'
    ),
  usage: z.enum(['background', 'surface', 'text', 'accent', 'border', 'semantic']),
});

const GradientTokenZod = z.object({
  name: z.string().min(1),
  cssValue: z.string().min(1),
  usage: z.string().min(1),
});

const TypographyTokenZod = z.object({
  role: z.enum(['display', 'heading', 'subheading', 'body', 'label', 'caption', 'mono']),
  fontFamily: z.string().min(1),
  googleFontMatch: z.string().min(1),
  fallbackStack: z.string().min(1).optional(),
  isInferredFont: z.boolean(),
  fontSizePx: z.number().positive(),
  fontWeight: z.number().int().min(100).max(900),
  lineHeight: z.number().positive(),
  textAlign: z.enum(['left', 'center', 'right', 'justify']),
  letterSpacing: z.string(),
});

const BorderTokenZod = z.object({
  name: z.string().min(1),
  cssValue: z.string().min(1),
  usage: z.string().min(1),
});

const ShadowTokenZod = z.object({
  name: z.string().min(1),
  cssValue: z.string().min(1),
  usage: z.string().min(1),
});

const ElementStylesZod = z.object({
  backgroundColor: z.string().nullable(),
  textColor: z.string().nullable(),
  fontSizePx: z.number().positive().nullable(),
  fontWeight: z.number().int().min(100).max(900).nullable(),
  lineHeight: z.number().positive().nullable().optional(),
  letterSpacing: z.string().nullable().optional(),
  textAlign: z.enum(['left', 'center', 'right', 'justify']).nullable(),
  borderRadiusPx: z.number().min(0).nullable(),
  border: z.string().nullable(),
});

const ELEMENT_KINDS = [
  'heading',
  'text',
  'button',
  'link',
  'card',
  'input',
  'form',
  'icon',
  'image',
  'logo',
  'badge',
  'nav',
  'container',
  'list',
  'divider',
  'other',
] as const;

const SECTION_ROLES = [
  'header',
  'navigation',
  'hero',
  'content',
  'features',
  'pricing',
  'form',
  'table',
  'cta',
  'footer',
  'sidebar',
  'custom',
] as const;

const ElementSpecZod = z.object({
  id: z.string().min(1),
  kind: z.enum(ELEMENT_KINDS),
  visibleText: z.string().nullable(),
  position: NormalizedBoxZod,
  pixelBox: PixelBoxZod.optional(),
  percentBox: PercentBoxZod.optional(),
  styles: ElementStylesZod,
  notes: z.string(),
});

const SectionLayoutZod = z.object({
  containerType: z.enum(['full-width', 'centered-container', 'split', 'sidebar-main']),
  display: z.enum(['flex', 'grid', 'block']),
  columns: z.number().int().min(1).max(24),
  gapPx: z.number().min(0),
  paddingDescription: z.string().min(1),
});

const SectionSpecZod = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  role: z.enum(SECTION_ROLES),
  order: z.number().int().min(1),
  layout: SectionLayoutZod,
  boundingBox: NormalizedBoxZod,
  pixelBox: PixelBoxZod.optional(),
  percentBox: PercentBoxZod.optional(),
  elements: z.array(ElementSpecZod),
  visualNotes: z.string(),
});

const ReusableComponentZod = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  category: z.enum(['button', 'card', 'form', 'nav', 'modal', 'badge', 'table', 'list-item', 'other']),
  occurrences: z.number().int().min(1),
  description: z.string().min(1),
  variants: z.array(z.string()),
});

const AssetSpecZod = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  assetType: z.enum(['logo', 'photo', 'illustration', 'avatar', 'icon', 'background', 'chart', 'other']),
  extractionStatus: z.enum(['extractable', 'needs_placeholder']),
  reason: z.string().min(1),
  boundingBox: NormalizedBoxZod,
  pixelBox: PixelBoxZod.optional(),
  percentBox: PercentBoxZod.optional(),
  altText: z.string().min(1),
});

const MeasuredMetricsZod = z.object({
  widthPx: z.number().int().positive(),
  heightPx: z.number().int().positive(),
  gridStepPx: z.number().int().positive(),
  dominantColors: z.array(
    z.object({
      hex: z.string().min(4),
      percentage: z.number().min(0).max(100),
      role: z.enum(['background', 'surface', 'text', 'button', 'border', 'accent']),
    })
  ),
  backgroundColors: z.array(z.string()),
  textColors: z.array(z.string()),
  buttonColors: z.array(z.string()),
  borderColors: z.array(z.string()),
  detectedBoundaries: z.array(
    z.object({
      index: z.number().int().min(0),
      yStartPx: z.number().int().min(0),
      yEndPx: z.number().int().positive(),
      heightPx: z.number().int().positive(),
      yStartPct: z.number().min(0).max(100),
      yEndPct: z.number().min(0).max(100),
      dominantBgHex: z.string(),
      edgeStrength: z.number().min(0),
    })
  ),
});

const GoogleFontSpecZod = z.object({
  family: z.string().min(1),
  weights: z.array(z.number().int().min(100).max(900)).min(1),
  fallbackStack: z.string().min(1),
  cssImportUrl: z.string().url(),
});

const OcrVerificationZod = z.object({
  verified: z.boolean(),
  totalTextNodesChecked: z.number().int().min(0),
  correctionsApplied: z.number().int().min(0),
  missedTextFound: z.number().int().min(0),
  correctedSamples: z.array(
    z.object({
      elementId: z.string(),
      sectionName: z.string(),
      before: z.string(),
      after: z.string(),
    })
  ),
});

export const DesignSpecPayloadSchema = z.object({
  pageTitle: z.string().min(1),
  pageSummary: z.string().min(1),
  viewportWidthPx: z.number().int().positive(),
  viewportHeightPx: z.number().int().positive(),
  themeMode: z.enum(['dark', 'light', 'mixed']),
  sectionOrder: z.array(z.string().min(1)).min(1),
  colorTokens: z.array(ColorTokenZod).min(1),
  gradients: z.array(GradientTokenZod),
  typographyTokens: z.array(TypographyTokenZod),
  googleFonts: z.array(GoogleFontSpecZod).optional(),
  spacingScalePx: z.array(z.number().min(0)),
  borderRadiusScalePx: z.array(z.number().min(0)),
  borders: z.array(BorderTokenZod),
  shadows: z.array(ShadowTokenZod),
  sections: z.array(SectionSpecZod).min(1),
  reusableComponents: z.array(ReusableComponentZod),
  assets: z.array(AssetSpecZod),
  visualHierarchyNotes: z.array(z.string().min(1)).min(1),
  measuredMetrics: MeasuredMetricsZod.optional(),
  ocrVerification: OcrVerificationZod.optional(),
});

export type DesignSpecPayload = z.infer<typeof DesignSpecPayloadSchema>;

/**
 * Multi-pass Pass 1A: Global Tokens, Fonts (with fallback stacks), Components & Assets
 */
export const GlobalDesignSpecZod = z.object({
  pageTitle: z.string().min(1),
  pageSummary: z.string().min(1),
  themeMode: z.enum(['dark', 'light', 'mixed']),
  colorTokens: z.array(ColorTokenZod).min(1),
  gradients: z.array(GradientTokenZod),
  typographyTokens: z.array(TypographyTokenZod).min(1),
  spacingScalePx: z.array(z.number().min(0)),
  borderRadiusScalePx: z.array(z.number().min(0)),
  borders: z.array(BorderTokenZod),
  shadows: z.array(ShadowTokenZod),
  reusableComponents: z.array(ReusableComponentZod),
  assets: z.array(AssetSpecZod),
  visualHierarchyNotes: z.array(z.string().min(1)).min(1),
});

export type GlobalDesignSpecPayload = z.infer<typeof GlobalDesignSpecZod>;

/**
 * Multi-pass Pass 1B (parallel per section crop): Gridded Section Elements with Exact Pixel Coordinates
 */
const SliceElementZod = z.object({
  id: z.string().min(1),
  kind: z.enum(ELEMENT_KINDS),
  visibleText: z.string().nullable(),
  pixelBox: PixelBoxZod,
  styles: ElementStylesZod,
  notes: z.string(),
});

const SliceSectionZod = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  role: z.enum(SECTION_ROLES),
  layout: SectionLayoutZod,
  pixelBox: PixelBoxZod,
  elements: z.array(SliceElementZod),
  visualNotes: z.string(),
});

export const SectionSliceZod = z.object({
  sections: z.array(SliceSectionZod).min(1),
});

export type SectionSlicePayload = z.infer<typeof SectionSliceZod>;

/**
 * Multi-pass Pass 2: OCR Cross-Check Second Pass
 */
export const OcrCrossCheckZod = z.object({
  verified: z.boolean(),
  corrections: z.array(
    z.object({
      elementId: z.string().min(1),
      correctedText: z.string().nullable(),
      reason: z.string(),
    })
  ),
  missedTextItems: z.array(
    z.object({
      sectionName: z.string().min(1),
      kind: z.enum(['heading', 'text', 'button', 'link', 'badge', 'label', 'other']).transform((v) =>
        v === 'label' ? 'text' : v
      ),
      visibleText: z.string().min(1),
      pixelBox: PixelBoxZod,
      textColor: z.string().nullable(),
      fontSizePx: z.number().positive().nullable(),
      fontWeight: z.number().int().min(100).max(900).nullable(),
    })
  ),
});

export type OcrCrossCheckPayload = z.infer<typeof OcrCrossCheckZod>;

// =============================================================================
// Gemini responseSchema Definitions
// =============================================================================

const NORMALIZED_BOX_SCHEMA: Schema = {
  type: Type.OBJECT,
  description: 'Normalized 0..1000 bounding box relative to screenshot dimensions.',
  properties: {
    x: { type: Type.NUMBER, description: 'Left edge coordinate from 0 to 1000.' },
    y: { type: Type.NUMBER, description: 'Top edge coordinate from 0 to 1000.' },
    width: { type: Type.NUMBER, description: 'Width from 0 to 1000.' },
    height: { type: Type.NUMBER, description: 'Height from 0 to 1000.' },
  },
  required: ['x', 'y', 'width', 'height'],
};

const PIXEL_BOX_SCHEMA: Schema = {
  type: Type.OBJECT,
  description: 'Exact bounding box in full-page integer pixels read directly from the 100px coordinate grid overlay.',
  properties: {
    x: { type: Type.INTEGER, description: 'Left edge in full-page pixels (>= 0).' },
    y: { type: Type.INTEGER, description: 'Top edge in full-page pixels (>= 0).' },
    width: { type: Type.INTEGER, description: 'Element/section width in pixels (>= 1).' },
    height: { type: Type.INTEGER, description: 'Element/section height in pixels (>= 1).' },
  },
  required: ['x', 'y', 'width', 'height'],
};

const ELEMENT_STYLES_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    backgroundColor: { type: Type.STRING, nullable: true, description: 'Exact hex color from measured palette or null.' },
    textColor: { type: Type.STRING, nullable: true, description: 'Exact text hex color from measured palette or null.' },
    fontSizePx: { type: Type.NUMBER, nullable: true, description: 'Measured font size in pixels.' },
    fontWeight: { type: Type.INTEGER, nullable: true, description: 'CSS font weight 100..900.' },
    lineHeight: { type: Type.NUMBER, nullable: true, description: 'Unitless line-height ratio e.g. 1.2 or 1.5.' },
    letterSpacing: { type: Type.STRING, nullable: true, description: 'CSS letter-spacing e.g. "-0.02em", "0px", "0.08em".' },
    textAlign: {
      type: Type.STRING,
      enum: ['left', 'center', 'right', 'justify'],
      nullable: true,
    },
    borderRadiusPx: { type: Type.NUMBER, nullable: true },
    border: { type: Type.STRING, nullable: true },
  },
  required: [
    'backgroundColor',
    'textColor',
    'fontSizePx',
    'fontWeight',
    'lineHeight',
    'letterSpacing',
    'textAlign',
    'borderRadiusPx',
    'border',
  ],
};

const TYPOGRAPHY_TOKEN_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    role: {
      type: Type.STRING,
      enum: ['display', 'heading', 'subheading', 'body', 'label', 'caption', 'mono'],
    },
    fontFamily: { type: Type.STRING },
    googleFontMatch: {
      type: Type.STRING,
      description: 'Closest exact Google Font family name (e.g. "Plus Jakarta Sans", "Inter", "Playfair Display", "JetBrains Mono").',
    },
    fallbackStack: {
      type: Type.STRING,
      description: 'Complete CSS font-family fallback stack starting with the Google Font match, e.g. "\'Plus Jakarta Sans\', -apple-system, BlinkMacSystemFont, \'Segoe UI\', sans-serif".',
    },
    isInferredFont: {
      type: Type.BOOLEAN,
      description: 'True if the exact font was inferred and mapped to a closest Google Font.',
    },
    fontSizePx: { type: Type.NUMBER },
    fontWeight: { type: Type.INTEGER },
    lineHeight: { type: Type.NUMBER, description: 'Unitless line-height ratio e.g. 1.5.' },
    textAlign: {
      type: Type.STRING,
      enum: ['left', 'center', 'right', 'justify'],
    },
    letterSpacing: { type: Type.STRING, description: 'CSS letter-spacing e.g. "-0.02em" or "0em".' },
  },
  required: [
    'role',
    'fontFamily',
    'googleFontMatch',
    'fallbackStack',
    'isInferredFont',
    'fontSizePx',
    'fontWeight',
    'lineHeight',
    'textAlign',
    'letterSpacing',
  ],
};

const ASSET_ITEM_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    id: { type: Type.STRING },
    name: { type: Type.STRING },
    assetType: {
      type: Type.STRING,
      enum: ['logo', 'photo', 'illustration', 'avatar', 'icon', 'background', 'chart', 'other'],
    },
    extractionStatus: {
      type: Type.STRING,
      enum: ['extractable', 'needs_placeholder'],
    },
    reason: { type: Type.STRING },
    boundingBox: NORMALIZED_BOX_SCHEMA,
    pixelBox: PIXEL_BOX_SCHEMA,
    altText: { type: Type.STRING },
  },
  required: ['id', 'name', 'assetType', 'extractionStatus', 'reason', 'boundingBox', 'pixelBox', 'altText'],
};

export const GLOBAL_DESIGN_SPEC_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  description: 'Global design tokens, typography with Google Font matches & fallback stacks, reusable components, assets, and visual hierarchy anchored to measured ground-truth pixels.',
  properties: {
    pageTitle: { type: Type.STRING },
    pageSummary: { type: Type.STRING },
    themeMode: { type: Type.STRING, enum: ['dark', 'light', 'mixed'] },
    colorTokens: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          hex: { type: Type.STRING, description: 'Exact 6-digit hex color anchored to the measured pixel colors.' },
          usage: {
            type: Type.STRING,
            enum: ['background', 'surface', 'text', 'accent', 'border', 'semantic'],
          },
        },
        required: ['name', 'hex', 'usage'],
      },
    },
    gradients: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          cssValue: { type: Type.STRING },
          usage: { type: Type.STRING },
        },
        required: ['name', 'cssValue', 'usage'],
      },
    },
    typographyTokens: {
      type: Type.ARRAY,
      items: TYPOGRAPHY_TOKEN_SCHEMA,
    },
    spacingScalePx: {
      type: Type.ARRAY,
      items: { type: Type.NUMBER },
    },
    borderRadiusScalePx: {
      type: Type.ARRAY,
      items: { type: Type.NUMBER },
    },
    borders: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          cssValue: { type: Type.STRING },
          usage: { type: Type.STRING },
        },
        required: ['name', 'cssValue', 'usage'],
      },
    },
    shadows: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          cssValue: { type: Type.STRING },
          usage: { type: Type.STRING },
        },
        required: ['name', 'cssValue', 'usage'],
      },
    },
    reusableComponents: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          name: { type: Type.STRING },
          category: {
            type: Type.STRING,
            enum: ['button', 'card', 'form', 'nav', 'modal', 'badge', 'table', 'list-item', 'other'],
          },
          occurrences: { type: Type.INTEGER },
          description: { type: Type.STRING },
          variants: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['id', 'name', 'category', 'occurrences', 'description', 'variants'],
      },
    },
    assets: {
      type: Type.ARRAY,
      items: ASSET_ITEM_SCHEMA,
    },
    visualHierarchyNotes: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
  },
  required: [
    'pageTitle',
    'pageSummary',
    'themeMode',
    'colorTokens',
    'gradients',
    'typographyTokens',
    'spacingScalePx',
    'borderRadiusScalePx',
    'borders',
    'shadows',
    'reusableComponents',
    'assets',
    'visualHierarchyNotes',
  ],
};

export const SECTION_SLICE_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  description: 'Precision layout and element breakdown for one horizontal section slice using full-page pixel coordinates read from the coordinate grid overlay.',
  properties: {
    sections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          name: { type: Type.STRING },
          role: {
            type: Type.STRING,
            enum: [...SECTION_ROLES],
          },
          layout: {
            type: Type.OBJECT,
            properties: {
              containerType: {
                type: Type.STRING,
                enum: ['full-width', 'centered-container', 'split', 'sidebar-main'],
              },
              display: { type: Type.STRING, enum: ['flex', 'grid', 'block'] },
              columns: { type: Type.INTEGER },
              gapPx: { type: Type.NUMBER },
              paddingDescription: { type: Type.STRING },
            },
            required: ['containerType', 'display', 'columns', 'gapPx', 'paddingDescription'],
          },
          pixelBox: PIXEL_BOX_SCHEMA,
          elements: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                kind: {
                  type: Type.STRING,
                  enum: [...ELEMENT_KINDS],
                },
                visibleText: {
                  type: Type.STRING,
                  nullable: true,
                  description: 'Exact verbatim visible text character-for-character, or null if non-textual.',
                },
                pixelBox: PIXEL_BOX_SCHEMA,
                styles: ELEMENT_STYLES_SCHEMA,
                notes: { type: Type.STRING },
              },
              required: ['id', 'kind', 'visibleText', 'pixelBox', 'styles', 'notes'],
            },
          },
          visualNotes: { type: Type.STRING },
        },
        required: ['id', 'name', 'role', 'layout', 'pixelBox', 'elements', 'visualNotes'],
      },
    },
  },
  required: ['sections'],
};

export const OCR_CROSS_CHECK_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  description: 'Strict character-by-character OCR verification against the original screenshot.',
  properties: {
    verified: {
      type: Type.BOOLEAN,
      description: 'True after completing full OCR verification across all provided elements.',
    },
    corrections: {
      type: Type.ARRAY,
      description: 'Only elements whose extracted visibleText has a typo, wrong case, wrong number/symbol, truncation, or hallucinated text. Empty array if all text is exact.',
      items: {
        type: Type.OBJECT,
        properties: {
          elementId: { type: Type.STRING },
          correctedText: {
            type: Type.STRING,
            nullable: true,
            description: 'Exact verbatim text visible in the screenshot, or null if the text was hallucinated and does not exist.',
          },
          reason: { type: Type.STRING },
        },
        required: ['elementId', 'correctedText', 'reason'],
      },
    },
    missedTextItems: {
      type: Type.ARRAY,
      description: 'Any prominent visible text strings in the screenshot that were completely missed in the extracted list (max 10). Empty array if nothing important was missed.',
      items: {
        type: Type.OBJECT,
        properties: {
          sectionName: { type: Type.STRING },
          kind: {
            type: Type.STRING,
            enum: ['heading', 'text', 'button', 'link', 'badge', 'label', 'other'],
          },
          visibleText: { type: Type.STRING },
          pixelBox: PIXEL_BOX_SCHEMA,
          textColor: { type: Type.STRING, nullable: true },
          fontSizePx: { type: Type.NUMBER, nullable: true },
          fontWeight: { type: Type.INTEGER, nullable: true },
        },
        required: ['sectionName', 'kind', 'visibleText', 'pixelBox', 'textColor', 'fontSizePx', 'fontWeight'],
      },
    },
  },
  required: ['verified', 'corrections', 'missedTextItems'],
};

// Kept for single-pass multi-page analysis and backward compatibility
export const DESIGN_SPEC_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  description: 'Faithful structured DesignSpec extracted from a UI design screenshot.',
  properties: {
    pageTitle: { type: Type.STRING },
    pageSummary: { type: Type.STRING },
    viewportWidthPx: { type: Type.INTEGER },
    viewportHeightPx: { type: Type.INTEGER },
    themeMode: { type: Type.STRING, enum: ['dark', 'light', 'mixed'] },
    sectionOrder: { type: Type.ARRAY, items: { type: Type.STRING } },
    colorTokens: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          hex: { type: Type.STRING },
          usage: {
            type: Type.STRING,
            enum: ['background', 'surface', 'text', 'accent', 'border', 'semantic'],
          },
        },
        required: ['name', 'hex', 'usage'],
      },
    },
    gradients: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          cssValue: { type: Type.STRING },
          usage: { type: Type.STRING },
        },
        required: ['name', 'cssValue', 'usage'],
      },
    },
    typographyTokens: {
      type: Type.ARRAY,
      items: TYPOGRAPHY_TOKEN_SCHEMA,
    },
    spacingScalePx: { type: Type.ARRAY, items: { type: Type.NUMBER } },
    borderRadiusScalePx: { type: Type.ARRAY, items: { type: Type.NUMBER } },
    borders: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          cssValue: { type: Type.STRING },
          usage: { type: Type.STRING },
        },
        required: ['name', 'cssValue', 'usage'],
      },
    },
    shadows: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          name: { type: Type.STRING },
          cssValue: { type: Type.STRING },
          usage: { type: Type.STRING },
        },
        required: ['name', 'cssValue', 'usage'],
      },
    },
    sections: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          name: { type: Type.STRING },
          role: { type: Type.STRING, enum: [...SECTION_ROLES] },
          order: { type: Type.INTEGER },
          layout: {
            type: Type.OBJECT,
            properties: {
              containerType: {
                type: Type.STRING,
                enum: ['full-width', 'centered-container', 'split', 'sidebar-main'],
              },
              display: { type: Type.STRING, enum: ['flex', 'grid', 'block'] },
              columns: { type: Type.INTEGER },
              gapPx: { type: Type.NUMBER },
              paddingDescription: { type: Type.STRING },
            },
            required: ['containerType', 'display', 'columns', 'gapPx', 'paddingDescription'],
          },
          boundingBox: NORMALIZED_BOX_SCHEMA,
          pixelBox: PIXEL_BOX_SCHEMA,
          elements: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                id: { type: Type.STRING },
                kind: { type: Type.STRING, enum: [...ELEMENT_KINDS] },
                visibleText: { type: Type.STRING, nullable: true },
                position: NORMALIZED_BOX_SCHEMA,
                pixelBox: PIXEL_BOX_SCHEMA,
                styles: ELEMENT_STYLES_SCHEMA,
                notes: { type: Type.STRING },
              },
              required: ['id', 'kind', 'visibleText', 'position', 'pixelBox', 'styles', 'notes'],
            },
          },
          visualNotes: { type: Type.STRING },
        },
        required: ['id', 'name', 'role', 'order', 'layout', 'boundingBox', 'pixelBox', 'elements', 'visualNotes'],
      },
    },
    reusableComponents: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          name: { type: Type.STRING },
          category: {
            type: Type.STRING,
            enum: ['button', 'card', 'form', 'nav', 'modal', 'badge', 'table', 'list-item', 'other'],
          },
          occurrences: { type: Type.INTEGER },
          description: { type: Type.STRING },
          variants: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['id', 'name', 'category', 'occurrences', 'description', 'variants'],
      },
    },
    assets: {
      type: Type.ARRAY,
      items: ASSET_ITEM_SCHEMA,
    },
    visualHierarchyNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
  },
  required: [
    'pageTitle',
    'pageSummary',
    'viewportWidthPx',
    'viewportHeightPx',
    'themeMode',
    'sectionOrder',
    'colorTokens',
    'gradients',
    'typographyTokens',
    'spacingScalePx',
    'borderRadiusScalePx',
    'borders',
    'shadows',
    'sections',
    'reusableComponents',
    'assets',
    'visualHierarchyNotes',
  ],
};
