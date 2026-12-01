export enum ViewportCategory {
  DESKTOP = 'DESKTOP',
  LAPTOP = 'LAPTOP',
  TABLET = 'TABLET',
  MOBILE = 'MOBILE',
}

export interface ViewportConfig {
  id: string;
  name: string;
  category: ViewportCategory;
  widthPx: number;
  heightPx: number;
  mediaBreakpoint: string;
  description: string;
}

export const SUPPORTED_VIEWPORTS: ViewportConfig[] = [
  {
    id: 'desktop-1440',
    name: 'Desktop',
    category: ViewportCategory.DESKTOP,
    widthPx: 1440,
    heightPx: 900,
    mediaBreakpoint: 'xl (1440px)',
    description: 'Standard widescreen desktop canvas for SaaS apps and marketing pages.',
  },
  {
    id: 'laptop-1280',
    name: 'Laptop',
    category: ViewportCategory.LAPTOP,
    widthPx: 1280,
    heightPx: 800,
    mediaBreakpoint: 'lg (1280px)',
    description: 'Compact laptop display viewport for validating above-the-fold framing.',
  },
  {
    id: 'tablet-768',
    name: 'Tablet',
    category: ViewportCategory.TABLET,
    widthPx: 768,
    heightPx: 1024,
    mediaBreakpoint: 'md (768px)',
    description: 'Portrait tablet grid breakpoint for collapsible sidebars and stacked columns.',
  },
  {
    id: 'mobile-375',
    name: 'Mobile',
    category: ViewportCategory.MOBILE,
    widthPx: 375,
    heightPx: 812,
    mediaBreakpoint: 'sm (375px)',
    description: 'Standard mobile portrait canvas for single-column touch layouts.',
  },
];

export const DEFAULT_VIEWPORT_ID = SUPPORTED_VIEWPORTS[0].id;

export function getViewportById(id: string): ViewportConfig | undefined {
  return SUPPORTED_VIEWPORTS.find((vp) => vp.id === id);
}
