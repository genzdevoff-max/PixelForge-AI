import type { BuildDiagnostic, DesignSpec, GenerationOptions } from '../../src/types/index.ts';
import { buildGoogleFontSpecs, buildGoogleFontsLinkTag } from './fontHelpers.ts';

export interface FrameworkLayoutSpec {
  id: string;
  label: string;
  assetDir: string;
  requiredStructure: string;
  runtimeRules: string;
}

export const FRAMEWORK_LAYOUT_SPECS: Record<string, FrameworkLayoutSpec> = {
  'html-tailwind': {
    id: 'html-tailwind',
    label: 'HTML + CSS + JS',
    assetDir: 'assets',
    requiredStructure: [
      '- index.html (entryFile: "index.html")',
      '- styles/main.css (all custom variables, tokens, layout styles)',
      '- scripts/main.js (interactive behaviors such as tabs, modals, mobile menu, form handling)',
      '- assets/ (reference pre-saved cropped assets using exact relative paths like "assets/<filename>.png")',
    ].join('\n'),
    runtimeRules:
      'Use clean semantic HTML5, standard CSS3 (and optional Tailwind utility classes if helpful, but ensure styles/main.css makes the page look faithful standalone). Link styles with <link rel="stylesheet" href="styles/main.css"> and scripts with <script src="scripts/main.js" defer></script>. No external unverified image URLs.',
  },
  'bootstrap-html': {
    id: 'bootstrap-html',
    label: 'Bootstrap 5 + HTML',
    assetDir: 'assets',
    requiredStructure: [
      '- index.html (entryFile: "index.html")',
      '- styles/custom.css (design tokens, exact colors, typography overrides)',
      '- scripts/main.js (interactive behaviors)',
      '- assets/ (reference pre-saved cropped assets using exact relative paths like "assets/<filename>.png")',
    ].join('\n'),
    runtimeRules:
      'Use Bootstrap 5 grid/utility classes combined with styles/custom.css to match the exact colors, typography, and spacing of the screenshot. Do not use unverified external image URLs.',
  },
  'react-tailwind-ts': {
    id: 'react-tailwind-ts',
    label: 'React + Tailwind CSS (TypeScript)',
    assetDir: 'src/assets',
    requiredStructure: [
      '- package.json (with react, react-dom, lucide-react only — no unnecessary packages)',
      '- src/main.tsx (mounts App into #root)',
      '- src/App.tsx (entryFile: "src/App.tsx")',
      '- src/styles/tokens.css (CSS variables for extracted colors, typography, radii, shadows)',
      '- src/pages/HomePage.tsx (main assembled page)',
      '- src/components/*.tsx (reusable modular components for header, hero, cards, sections, footer)',
      '- src/assets/ (import pre-saved cropped PNG assets via standard ES relative imports like `import logoImg from "../assets/logo.png"` or reference exact paths)',
    ].join('\n'),
    runtimeRules:
      'Use React 19 TypeScript functional components. You may ONLY import from "react", "react-dom/client", "lucide-react", and your own relative files inside src/. Every imported symbol and file path MUST exist and match exact casing. Use Tailwind utility classes plus src/styles/tokens.css.',
  },
  'react-css-ts': {
    id: 'react-css-ts',
    label: 'React + CSS (TypeScript)',
    assetDir: 'src/assets',
    requiredStructure: [
      '- package.json (with react, react-dom, lucide-react only)',
      '- src/main.tsx (mounts App into #root)',
      '- src/App.tsx (entryFile: "src/App.tsx")',
      '- src/styles/tokens.css and src/styles/layout.css (complete semantic CSS matching exact screenshot colors, spacing, typography)',
      '- src/pages/HomePage.tsx',
      '- src/components/*.tsx (reusable modular components)',
      '- src/assets/ (import pre-saved cropped PNG assets via ES imports)',
    ].join('\n'),
    runtimeRules:
      'Use React 19 TypeScript functional components with pure modular CSS imported via `import "./styles/tokens.css"`. Only import from "react", "react-dom/client", "lucide-react", and local relative paths.',
  },
  'nextjs-app-router': {
    id: 'nextjs-app-router',
    label: 'Next.js App Router + Tailwind (TypeScript)',
    assetDir: 'public/assets',
    requiredStructure: [
      '- package.json (next, react, react-dom, lucide-react)',
      '- app/layout.tsx (root HTML layout with Google Fonts metadata)',
      '- app/page.tsx (entryFile: "app/page.tsx", default export page component)',
      '- app/globals.css (CSS variables + Tailwind styles)',
      '- components/*.tsx (reusable modular components)',
      '- public/assets/ (reference cropped assets via "/assets/<filename>.png")',
    ].join('\n'),
    runtimeRules:
      'Write clean Next.js App Router TypeScript components. Add "use client" to interactive components. Only import from "react", "lucide-react", "next/link", "next/image", and your own relative files (e.g. "../components/..."). Avoid server-only Node APIs in page components so client sandbox preview works cleanly.',
  },
  'vue-tailwind': {
    id: 'vue-tailwind',
    label: 'Vue.js 3 + Tailwind',
    assetDir: 'src/assets',
    requiredStructure: [
      '- package.json (vue, lucide-vue-next)',
      '- index.html',
      '- src/App.vue (entryFile: "src/App.vue")',
      '- src/components/*.vue (modular Vue 3 SFC components)',
      '- src/styles/tokens.css (extracted color, spacing, and typography CSS variables)',
      '- src/assets/ (reference cropped assets via exact relative paths)',
    ].join('\n'),
    runtimeRules:
      'Write clean Vue 3 single-file components (<template>, <script setup>, <style>) using standard Tailwind classes and semantic HTML. Ensure src/App.vue renders the full page faithfully.',
  },
};

export function getFrameworkLayoutSpec(frameworkId: string): FrameworkLayoutSpec {
  return FRAMEWORK_LAYOUT_SPECS[frameworkId] ?? FRAMEWORK_LAYOUT_SPECS['react-tailwind-ts'];
}

export const CODEGEN_SYSTEM_INSTRUCTION = `You are a senior frontend engineer for PixelForge AI converting a UI design screenshot and its validated DesignSpec JSON into a complete, production-quality multi-file website codebase.

STRICT ENGINEERING & FIDELITY RULES:
1. NEVER USE THE SCREENSHOT AS A FULL-PAGE BACKGROUND IMAGE: You must build genuine, semantic HTML elements (<header>, <nav>, <main>, <section>, <article>, <aside>, <footer>, <h1>-<h6>, <p>, <button>, <form>, <table>) styled with real CSS/Tailwind matching the DesignSpec.
2. PRESERVE EXACT VISIBLE TEXT: Reproduce every visible heading, nav link, button label, statistic, card copy, table cell, and footer text verbatim from the screenshot and DesignSpec. Do NOT invent fake content or alter visible text.
3. FAITHFUL VISUALS: Match exact colors, gradients, typography (loading Google Fonts via <link> or @import matching googleFontMatch), font sizes, weights, spacing, alignment, borders, border radii, and shadows from the DesignSpec.
4. ASSET PATHS & PLACEHOLDERS:
   - For assets listed as AVAILABLE CROPPED ASSETS, use their EXACT provided path. Do NOT invent filenames or change directories.
   - For assets marked "needs_placeholder", render a clean, well-proportioned inline SVG or styled placeholder container with the exact aspect ratio, surface tint, and a subtle caption/label indicating the placeholder asset—NEVER use external hotlinks like unsplash.com, picsum.photos, or placeholder.com.
5. CLEAN ARCHITECTURE:
   - Create modular, reusable components with zero duplicated markup.
   - Include ONLY necessary dependencies (React + lucide-react for React/Next.js; none for plain HTML/CSS/JS).
   - Every relative import/export MUST resolve to a file you generate in the "files" array with exact matching filenames and exported symbol names.
   - Never leave TODOs, stubs, truncated code ("// ... rest of code"), or syntax errors.
6. HONOR ALL CONFIGURATION TOGGLES explicitly provided in the user prompt (responsive layout, dark mode support, subtle animations, reusable component decomposition, real client-side UI interactions, SEO meta/semantic landmarks).

Return strictly valid JSON matching the provided responseSchema.`;

export interface CroppedAssetReference {
  id: string;
  name: string;
  path: string;
  altText: string;
  widthPx?: number;
  heightPx?: number;
}

export interface AdditionalPagePromptInput {
  name: string;
  route: string;
  designSpec: DesignSpec;
}

export function buildCodeGenerationPrompt(params: {
  designSpec: DesignSpec;
  frameworkId: string;
  options: GenerationOptions;
  croppedAssets: CroppedAssetReference[];
  additionalPages?: AdditionalPagePromptInput[];
}): string {
  const layout = getFrameworkLayoutSpec(params.frameworkId);
  const placeholderAssets = params.designSpec.assets.filter(
    (a) =>
      a.extractionStatus !== 'extractable' ||
      !params.croppedAssets.some((c) => c.id === a.id)
  );

  const allSpecs = [
    params.designSpec,
    ...(params.additionalPages ?? []).map((p) => p.designSpec),
  ];

  const allTypographyTokens = allSpecs.flatMap((s) => s.typographyTokens);
  const googleFontSpecs =
    params.designSpec.googleFonts &&
    params.designSpec.googleFonts.length > 0 &&
    (params.additionalPages ?? []).length === 0
      ? params.designSpec.googleFonts
      : buildGoogleFontSpecs(allTypographyTokens);
  const googleFontsLinkTag = buildGoogleFontsLinkTag(googleFontSpecs);

  const measuredMetricsBlock = params.designSpec.measuredMetrics
    ? [
        '',
        'MEASURED GROUND-TRUTH PIXEL CONSTRAINTS (use these exact colors & dimensions):',
        `- Reference canvas: ${params.designSpec.measuredMetrics.widthPx}px × ${params.designSpec.measuredMetrics.heightPx}px`,
        `- Measured backgrounds: ${params.designSpec.measuredMetrics.backgroundColors.join(', ') || 'see colorTokens'}`,
        `- Measured text colors: ${params.designSpec.measuredMetrics.textColors.join(', ') || 'see colorTokens'}`,
        `- Measured button/accent colors: ${params.designSpec.measuredMetrics.buttonColors.join(', ') || 'see colorTokens'}`,
        `- Measured border colors: ${params.designSpec.measuredMetrics.borderColors.join(', ') || 'see colorTokens'}`,
        '- Honor each section and element pixelBox / percentBox proportions, fontSizePx, fontWeight, lineHeight, letterSpacing, and OCR-verified visibleText verbatim.',
      ]
    : [];

  const extraPages = params.additionalPages ?? [];
  const multiPageBlock =
    extraPages.length > 0
      ? [
          '',
          `MULTI-PAGE ARCHITECTURE (${1 + extraPages.length} PAGES TOTAL — REQUIRED):`,
          'You are generating a cohesive multi-page website from multiple attached screenshots:',
          `- Image 1: Primary page "Home" (route "/")`,
          ...extraPages.map(
            (p, idx) => `- Image ${idx + 2}: Page "${p.name}" (route "${p.route}")`
          ),
          '',
          'MULTI-PAGE ENGINEERING REQUIREMENTS:',
          '1. Create a shared Header/Navigation component and shared Footer component reused across ALL pages, using consistent design tokens (colors, fonts, radii, spacing).',
          '2. Navigation links in the Header/Footer MUST include every page listed above and switch cleanly between pages.',
          params.frameworkId.startsWith('react')
            ? '3. Create a separate file under src/pages/ for each page (e.g. src/pages/HomePage.tsx, src/pages/AboutPage.tsx, etc.) and implement working client-side state + hash routing in src/App.tsx (do NOT import react-router-dom since only react, react-dom, and lucide-react are bundled in the sandbox—use lightweight React state + window.location.hash routing so clicking any nav link renders the corresponding page immediately with active link highlighting!).'
            : params.frameworkId === 'nextjs-app-router'
            ? '3. Create separate App Router route files (app/page.tsx for Home, app/<slug>/page.tsx for each additional page) plus a client-side page switcher in app/page.tsx so navigation works both in Next.js export and inside the live client sandbox.'
            : '3. Create separate HTML files (index.html for Home, plus <slug>.html for each additional page) sharing styles/main.css, scripts/main.js, and matching Header/Footer markup with relative <a href="<slug>.html"> navigation links.',
          '',
          'ADDITIONAL PAGE DESIGNSPECS:',
          ...extraPages.map(
            (p) =>
              `--- PAGE "${p.name}" (route "${p.route}") DESIGNSPEC ---\n${JSON.stringify(
                p.designSpec,
                null,
                2
              )}`
          ),
        ]
      : [];

  return [
    `Generate a complete multi-file ${layout.label} website reproducing the attached screenshot${
      extraPages.length > 0 ? 's' : ''
    } and DesignSpec below.`,
    '',
    'REQUIRED FILE STRUCTURE:',
    layout.requiredStructure,
    '',
    'FRAMEWORK RUNTIME RULES:',
    layout.runtimeRules,
    '',
    'ACTIVE CONFIGURATION TOGGLES (honor every setting):',
    `- Responsive breakpoints (mobile 375px, tablet 768px, laptop 1280px, desktop 1440px): ${params.options.responsive ? 'ENABLED — implement responsive grids, wrapping, and mobile nav drawer/collapse' : 'DISABLED — prioritize fixed desktop proportions'}`,
    `- Dark mode support: ${params.options.darkMode ? 'ENABLED — preserve screenshot theme as default and include clean dark/light theme CSS variables & toggle where unobtrusive' : 'DISABLED — strictly preserve exact screenshot color mode only'}`,
    `- Subtle transitions & animations: ${params.options.animations ? 'ENABLED — smooth 150-200ms hover/focus transitions honoring prefers-reduced-motion' : 'DISABLED — static, no transitions or animations'}`,
    `- Reusable components: ${params.options.reusableComponents ? 'ENABLED — decompose repeated cards, buttons, badges, and sections into modular component files' : 'DISABLED — keep layout consolidated into minimal files'}`,
    `- Interactive UI controls: ${params.options.interactions ? 'ENABLED — wire real client-side state for tabs, accordions, search/filter inputs, dropdowns, modals, and form validation feedback' : 'DISABLED — static presentation markup'}`,
    `- SEO & semantic accessibility: ${params.options.seo ? 'ENABLED — include semantic landmarks, heading hierarchy, descriptive alt attributes, ARIA labels, and meta title/description' : 'DISABLED — minimal document head'}`,
    '',
    'GOOGLE FONTS & FALLBACK STACKS TO LOAD (MUST be loaded via <link> in HTML / @import in CSS and applied via CSS custom properties):',
    ...googleFontSpecs.map(
      (f) => `- ${f.family} (weights: ${f.weights.join(', ')}) -> font-family: ${f.fallbackStack};`
    ),
    googleFontsLinkTag ? `Exact Google Fonts <link> tag:\n${googleFontsLinkTag}` : '',
    ...measuredMetricsBlock,
    '',
    'AVAILABLE CROPPED REAL ASSETS (saved in project VFS — use these EXACT paths):',
    params.croppedAssets.length > 0
      ? params.croppedAssets
          .map(
            (a) =>
              `- path: "${a.path}" | name: "${a.name}" | alt: "${a.altText}"${
                a.widthPx && a.heightPx ? ` | natural: ${a.widthPx}x${a.heightPx}px` : ''
              }`
          )
          .join('\n')
      : '- None (no extractable cropped PNG assets were available).',
    '',
    'PLACEHOLDER ASSETS (render clean labeled inline SVG / styled placeholder boxes — do NOT link missing image files):',
    placeholderAssets.length > 0
      ? placeholderAssets
          .map(
            (a) =>
              `- id: "${a.id}" | name: "${a.name}" | type: "${a.assetType}" | reason: "${a.reason}" | alt: "${a.altText}"`
          )
          .join('\n')
      : '- None.',
    '',
    'PRIMARY PAGE ("Home", route "/") VALIDATED DESIGNSPEC JSON:',
    JSON.stringify(params.designSpec, null, 2),
    ...multiPageBlock,
  ]
    .filter((line) => line !== undefined)
    .join('\n');
}

export function buildTargetedRepairPrompt(params: {
  frameworkId: string;
  diagnostics: BuildDiagnostic[];
  allFilePaths: string[];
  affectedFiles: Array<{ path: string; content: string }>;
  availableAssetPaths: string[];
}): string {
  const layout = getFrameworkLayoutSpec(params.frameworkId);

  const formattedErrors = params.diagnostics
    .map((d, idx) => {
      const loc = d.filePath
        ? `${d.filePath}${d.line ? `:${d.line}` : ''}${d.column ? `:${d.column}` : ''}`
        : 'project';
      return `${idx + 1}. [${d.kind}] (${loc}): ${d.message}`;
    })
    .join('\n');

  const filesBlock = params.affectedFiles
    .map((f) => `--- FILE: ${f.path} ---\n${f.content}\n--- END FILE ---`)
    .join('\n\n');

  return [
    `Fix ONLY the reported build/runtime errors in this ${layout.label} project without redesigning the UI or changing visible text.`,
    '',
    'REPORTED ERRORS:',
    formattedErrors,
    '',
    'ALL PROJECT FILE PATHS (for accurate import resolution):',
    params.allFilePaths.map((p) => `- ${p}`).join('\n'),
    '',
    'AVAILABLE ASSET PATHS IN VFS:',
    params.availableAssetPaths.length > 0
      ? params.availableAssetPaths.map((p) => `- ${p}`).join('\n')
      : '- None (use clean inline SVG placeholders instead of broken <img> URLs)',
    '',
    'AFFECTED FILES TO INSPECT AND PATCH:',
    filesBlock,
    '',
    'INSTRUCTIONS:',
    '1. Return ONLY the files that need changes in "patchedFiles" (do not return unaffected files).',
    '2. Ensure every relative import resolves to a path in ALL PROJECT FILE PATHS (or a new helper file you include in patchedFiles).',
    '3. Only use allowed packages: "react", "react-dom/client", "lucide-react" (and "next/link", "next/image" for Next.js).',
    '4. Fix any broken image paths by using an exact path from AVAILABLE ASSET PATHS or replacing with a clean inline SVG placeholder.',
    '5. Return complete valid file contents for each patched file (never diffs or truncated snippets).',
  ].join('\n');
}
