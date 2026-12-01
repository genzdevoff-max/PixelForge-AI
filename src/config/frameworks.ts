export enum FrameworkSupportStatus {
  SUPPORTED = 'SUPPORTED',
  BETA = 'BETA',
  PLANNED = 'PLANNED',
}

export type PreviewSupportLevel = 'full' | 'compatible';

export interface FrameworkConfig {
  id: string;
  name: string;
  shortName: string;
  language: 'TypeScript' | 'JavaScript' | 'HTML';
  styling: string;
  defaultEntryFile: string;
  fileExtensions: string[];
  expectedLayout: string;
  previewSupport: PreviewSupportLevel;
  previewNotice?: string;
  status: FrameworkSupportStatus;
  description: string;
}

export const SUPPORTED_FRAMEWORKS: FrameworkConfig[] = [
  {
    id: 'react-tailwind-ts',
    name: 'React + Tailwind CSS',
    shortName: 'React + TW',
    language: 'TypeScript',
    styling: 'Tailwind CSS',
    defaultEntryFile: 'src/App.tsx',
    fileExtensions: ['.tsx', '.ts', '.css'],
    expectedLayout:
      'src/components/, src/pages/, src/assets/, src/styles/, src/App.tsx, src/main.tsx, package.json',
    previewSupport: 'full',
    status: FrameworkSupportStatus.SUPPORTED,
    description:
      'Modular React 19 TypeScript components with Tailwind utilities and full live sandbox bundling.',
  },
  {
    id: 'react-css-ts',
    name: 'React + CSS',
    shortName: 'React + CSS',
    language: 'TypeScript',
    styling: 'Modular CSS',
    defaultEntryFile: 'src/App.tsx',
    fileExtensions: ['.tsx', '.ts', '.css'],
    expectedLayout:
      'src/components/, src/pages/, src/assets/, src/styles/, src/App.tsx, src/main.tsx, package.json',
    previewSupport: 'full',
    status: FrameworkSupportStatus.SUPPORTED,
    description:
      'React TypeScript components paired with dedicated semantic CSS files and custom properties.',
  },
  {
    id: 'html-tailwind',
    name: 'HTML + CSS + JS',
    shortName: 'HTML/CSS/JS',
    language: 'HTML',
    styling: 'CSS3 + Vanilla JS',
    defaultEntryFile: 'index.html',
    fileExtensions: ['.html', '.css', '.js'],
    expectedLayout: 'index.html, styles/, scripts/, assets/',
    previewSupport: 'full',
    status: FrameworkSupportStatus.SUPPORTED,
    description:
      'Zero-build semantic HTML5 with modular styles/, scripts/, and assets/ directories.',
  },
  {
    id: 'nextjs-app-router',
    name: 'Next.js + Tailwind',
    shortName: 'Next.js',
    language: 'TypeScript',
    styling: 'Tailwind CSS',
    defaultEntryFile: 'app/page.tsx',
    fileExtensions: ['.tsx', '.ts', '.css'],
    expectedLayout:
      'app/layout.tsx, app/page.tsx, app/globals.css, components/, public/assets/, package.json',
    previewSupport: 'compatible',
    previewNotice:
      'Live preview renders app/page.tsx in a client-side React sandbox with shimmed next/link and next/image. Exported ZIP preserves the standard Next.js App Router structure.',
    status: FrameworkSupportStatus.SUPPORTED,
    description:
      'Next.js App Router layout with app/page.tsx, reusable components/, and Tailwind styling.',
  },
  {
    id: 'vue-tailwind',
    name: 'Vue.js + Tailwind',
    shortName: 'Vue.js',
    language: 'TypeScript',
    styling: 'Tailwind CSS',
    defaultEntryFile: 'src/App.vue',
    fileExtensions: ['.vue', '.ts', '.css'],
    expectedLayout:
      'index.html, src/App.vue, src/components/, src/styles/, src/assets/, package.json',
    previewSupport: 'compatible',
    previewNotice:
      'Live preview uses a sandbox-compatible Vue 3 runtime harness for single-file components. Complex build-time SFC macros may be simplified in preview, while full .vue files are preserved in code & ZIP export.',
    status: FrameworkSupportStatus.SUPPORTED,
    description:
      'Vue 3 single-file components with Composition API and Tailwind utility styling.',
  },
  {
    id: 'bootstrap-html',
    name: 'Bootstrap 5 + HTML',
    shortName: 'Bootstrap 5',
    language: 'HTML',
    styling: 'Bootstrap 5 + CSS',
    defaultEntryFile: 'index.html',
    fileExtensions: ['.html', '.css', '.js'],
    expectedLayout: 'index.html, styles/, scripts/, assets/',
    previewSupport: 'compatible',
    previewNotice:
      'Live preview loads Bootstrap 5 styles alongside your local styles/ and scripts/ in an isolated sandbox. Exported files include the full standalone project.',
    status: FrameworkSupportStatus.SUPPORTED,
    description:
      'Responsive Bootstrap 5 grid layout with custom CSS overrides and interactive JS.',
  },
];

export const DEFAULT_FRAMEWORK_ID = SUPPORTED_FRAMEWORKS[0].id;

export function getFrameworkById(id: string): FrameworkConfig | undefined {
  return SUPPORTED_FRAMEWORKS.find((fw) => fw.id === id);
}
