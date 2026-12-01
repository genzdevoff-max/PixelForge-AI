import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Code2,
  FileCode2,
  Layers,
  MonitorSmartphone,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  DEFAULT_FRAMEWORK_ID,
  FrameworkSupportStatus,
  ROUTES,
  SUPPORTED_FRAMEWORKS,
  SUPPORTED_VIEWPORTS,
} from '../config';
import { useViewport } from '../hooks';
import { DesignSystemShowcase, PlanMatrix, ViewportSwitcher } from '../components/shared';
import { Badge, Button, Card } from '../components/ui';
import { cn } from '../lib/cn';

const PIPELINE_STAGES = [
  {
    step: '01. Design Asset Capture',
    summary:
      'Upload desktop or mobile UI screenshots with automatic dimension and density detection.',
    detail:
      'Validates MIME types, magic bytes, and plan upload limits before entering the analysis queue.',
  },
  {
    step: '02. Structured Design Specification',
    summary:
      'Extract color tokens, typography scale, spacing cadence, and section hierarchy into a typed DesignSpec.',
    detail:
      'Separates layout intent from styling so teams can inspect tokens and crop real assets on canvas.',
  },
  {
    step: '03. Multi-Framework Code Synthesis',
    summary:
      'Emit clean, modular component files targeting React, Next.js, Vue, Bootstrap, or semantic HTML.',
    detail:
      'Builds an isolated live sandbox with AI visual editing, pixel accuracy scoring, and standalone ZIP export.',
  },
];

const FAQ_ITEMS = [
  {
    question: 'Which frontend frameworks and styling stacks are supported?',
    answer:
      'PixelForge AI generates structured multi-file projects for React + Tailwind CSS, React + CSS, HTML + CSS + JS, Next.js + Tailwind, Vue.js, and Bootstrap—each with semantic HTML, modular components, and a runnable package.json.',
  },
  {
    question: 'How does the live preview stay safe when running generated code?',
    answer:
      'Every generated website is bundled and rendered inside a strict sandboxed iframe with an opaque null origin (sandbox="allow-scripts" without allow-same-origin), isolating preview scripts from your session tokens and storage.',
  },
  {
    question: 'When are credits deducted from my account?',
    answer:
      'Credits are enforced exclusively on the server and deducted only after a successful AI completion. Failed or canceled requests are never billed, and idempotency keys prevent duplicate deductions.',
  },
  {
    question: 'Can I edit specific parts of a generated page without regenerating everything?',
    answer:
      'Yes. Use the built-in Monaco Code Editor for direct edits, or turn on Select Element to Edit in the live preview to click any component and send surgical AI patch instructions that preserve unrelated files.',
  },
  {
    question: 'What is included when I export my project as a ZIP?',
    answer:
      'Download Project ZIP packages all generated source files, stylesheets, decoded cropped image assets, a valid package.json with dependencies, and a README.md with local setup and run commands.',
  },
];

const STATUS_LABELS: Record<FrameworkSupportStatus, string> = {
  [FrameworkSupportStatus.SUPPORTED]: 'Supported',
  [FrameworkSupportStatus.BETA]: 'Beta',
  [FrameworkSupportStatus.PLANNED]: 'Planned',
};

export function LandingPage() {
  const [selectedFrameworkId, setSelectedFrameworkId] = useState(DEFAULT_FRAMEWORK_ID);
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const { viewportId, setViewportId, activeViewport } = useViewport();

  const activeFramework =
    SUPPORTED_FRAMEWORKS.find((f) => f.id === selectedFrameworkId) ?? SUPPORTED_FRAMEWORKS[0];

  return (
    <div className="bg-bg text-fg">
      {/* Hero Section */}
      <section className="relative pf-hero-glow border-b border-border overflow-hidden">
        <div className="mx-auto max-w-[1200px] px-6 py-20 lg:py-28">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
            <div className="lg:col-span-6">
              <p className="inline-flex items-center gap-2 text-xs font-semibold text-primary-text tracking-wide">
                <Sparkles className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                <span>PixelForge AI · Multimodal Screenshot-to-Website Studio</span>
              </p>

              <h1 className="mt-4 text-[clamp(2.35rem,4.2vw,3.5rem)] font-bold tracking-tight text-fg leading-[1.08] pf-text-balance">
                Turn UI screenshots into{' '}
                <span className="bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
                  structured, production-ready
                </span>{' '}
                websites.
              </h1>

              <p className="mt-5 text-base sm:text-lg text-fg-muted leading-relaxed max-w-xl">
                Convert interface screenshots into Zod-validated design specs, multi-file code
                across modern frameworks, isolated live previews, surgical AI visual edits, pixel
                accuracy scoring, and standalone ZIP exports.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3.5">
                <Link to={ROUTES.APP_DASHBOARD}>
                  <Button
                    variant="accent"
                    size="lg"
                    rightIcon={<ArrowRight className="w-4 h-4" />}
                  >
                    Open Workspace
                  </Button>
                </Link>
                <a href="#architecture">
                  <Button variant="secondary" size="lg">
                    Explore Pipeline
                  </Button>
                </a>
              </div>

              <div className="mt-8 pt-6 border-t border-border flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-fg-muted">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-success" aria-hidden="true" />
                  <span>{SUPPORTED_FRAMEWORKS.length} output frameworks</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-success" aria-hidden="true" />
                  <span>Sandboxed live preview &amp; Monaco IDE</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-success" aria-hidden="true" />
                  <span>Pixel-level Design Accuracy Analyzer</span>
                </span>
              </div>
            </div>

            {/* Clean Light Product Preview Mockup + Interactive Framework Config Matrix */}
            <div className="lg:col-span-6">
              <div className="rounded-2xl border border-border bg-surface shadow-elevated overflow-hidden">
                {/* Browser / Studio Top Chrome */}
                <div className="px-4 py-3 border-b border-border bg-bg-subtle flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-border-strong" />
                    <span className="w-2.5 h-2.5 rounded-full bg-border-strong" />
                    <span className="w-2.5 h-2.5 rounded-full bg-border-strong" />
                    <span className="ml-2 text-xs font-medium text-fg-muted">
                      PixelForge Studio · Target Matrix
                    </span>
                  </div>
                  <Badge variant="success" icon={<ShieldCheck className="w-3 h-3" />}>
                    Sandboxed
                  </Badge>
                </div>

                {/* Interactive Framework Target Selector */}
                <div className="p-5 space-y-5">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-fg-secondary">Select target framework</span>
                      <span className="font-mono text-[11px] text-fg-subtle">
                        {STATUS_LABELS[activeFramework.status]} · {activeFramework.language}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {SUPPORTED_FRAMEWORKS.map((fw) => {
                        const active = fw.id === activeFramework.id;
                        return (
                          <button
                            key={fw.id}
                            type="button"
                            onClick={() => setSelectedFrameworkId(fw.id)}
                            aria-pressed={active}
                            className={cn(
                              'px-3 py-2 rounded-lg text-xs font-medium text-left border transition-all cursor-pointer whitespace-nowrap truncate',
                              active
                                ? 'bg-primary-soft border-primary text-primary-text shadow-xs'
                                : 'bg-surface border-border text-fg-muted hover:text-fg hover:border-border-strong hover:bg-surface-hover'
                            )}
                          >
                            {fw.shortName}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Clean Split Workspace Mockup Preview */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 rounded-xl border border-border bg-bg-canvas p-3">
                    {/* Mini File Tree & Tokens Card */}
                    <div className="sm:col-span-5 rounded-lg border border-border bg-surface p-3 space-y-2.5 shadow-xs">
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-fg">
                        <FileCode2 className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                        <span className="truncate">{activeFramework.defaultEntryFile}</span>
                      </div>
                      <div className="space-y-1 font-mono text-[10.5px] text-fg-muted">
                        <div className="rounded bg-primary-soft px-2 py-1 text-primary-text font-medium truncate">
                          {activeFramework.defaultEntryFile}
                        </div>
                        <div className="px-2 py-0.5 truncate">components/Header.{activeFramework.fileExtensions[0]?.replace('.', '') || 'tsx'}</div>
                        <div className="px-2 py-0.5 truncate">styles/tokens.css</div>
                        <div className="px-2 py-0.5 truncate">assets/logo-crop.png</div>
                      </div>
                      <div className="pt-2 border-t border-border flex items-center gap-1.5">
                        <span className="w-4 h-4 rounded border border-border bg-[#FFFFFF]" title="#FFFFFF" />
                        <span className="w-4 h-4 rounded border border-border bg-[#F8FAFC]" title="#F8FAFC" />
                        <span className="w-4 h-4 rounded bg-[#2563EB]" title="#2563EB" />
                        <span className="w-4 h-4 rounded bg-[#7C3AED]" title="#7C3AED" />
                        <span className="ml-auto text-[10px] font-mono text-fg-subtle">Tokens</span>
                      </div>
                    </div>

                    {/* Mini Generated Layout Preview */}
                    <div className="sm:col-span-7 rounded-lg border border-border bg-surface p-3.5 space-y-3 shadow-xs">
                      <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
                        <div className="flex items-center gap-1.5">
                          <span className="w-3.5 h-3.5 rounded pf-gradient-accent" />
                          <span className="text-[11px] font-semibold text-fg">
                            {activeFramework.name}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-success-text bg-success-soft px-1.5 py-0.5 rounded">
                          Build OK
                        </span>
                      </div>
                      <p className="text-xs text-fg-muted leading-relaxed">
                        {activeFramework.description}
                      </p>
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div className="rounded-md bg-bg-subtle border border-border p-2">
                          <p className="text-[10px] text-fg-subtle">Extensions</p>
                          <p className="mt-0.5 font-mono text-[11px] font-medium text-fg truncate">
                            {activeFramework.fileExtensions.join(' ')}
                          </p>
                        </div>
                        <div className="rounded-md bg-bg-subtle border border-border p-2">
                          <p className="text-[10px] text-fg-subtle">Viewports</p>
                          <p className="mt-0.5 font-mono text-[11px] font-medium text-fg tabular-nums">
                            {SUPPORTED_VIEWPORTS.length} breakpoints
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-fg-subtle pt-1">
                    <span className="inline-flex items-center gap-1.5">
                      <Code2 className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
                      <span>Output: {activeFramework.expectedLayout}</span>
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Architecture & Viewport Configuration Section */}
      <section id="architecture" className="bg-bg-subtle border-b border-border">
        <div className="mx-auto max-w-[1200px] px-6 py-20 space-y-14">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-wider text-primary-text">
              Architecture
            </p>
            <h2 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-fg">
              Built for deterministic screenshot-to-code synthesis
            </h2>
            <p className="mt-3 text-sm sm:text-base text-fg-muted leading-relaxed">
              Every stage maps to explicit, Zod-validated TypeScript contracts—from DesignAsset
              ingestion to DesignSpec extraction, multi-file code synthesis, and ZIP export.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {PIPELINE_STAGES.map((stage) => (
              <Card key={stage.step} className="flex flex-col justify-between gap-4">
                <div>
                  <h3 className="text-base font-semibold text-fg">{stage.step}</h3>
                  <p className="mt-2.5 text-sm text-fg-secondary leading-relaxed">{stage.summary}</p>
                </div>
                <p className="pt-4 border-t border-border text-xs text-fg-muted leading-relaxed">
                  {stage.detail}
                </p>
              </Card>
            ))}
          </div>

          {/* Interactive Viewport Configuration Preview */}
          <Card padding="lg" className="space-y-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft border border-primary-soft-border text-primary">
                  <MonitorSmartphone className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-fg">
                    Responsive Viewport Presets
                  </h3>
                  <p className="mt-0.5 text-sm text-fg-muted">
                    Sourced from central viewport configuration for consistent multi-breakpoint generation.
                  </p>
                </div>
              </div>

              <ViewportSwitcher value={viewportId} onChange={setViewportId} />
            </div>

            <div className="rounded-xl border border-border bg-bg-canvas p-6 flex flex-col items-center justify-center">
              <div
                className="w-full rounded-xl border border-border bg-surface shadow-device p-5 transition-all duration-200"
                style={{
                  maxWidth: `${Math.min(activeViewport.widthPx, 960)}px`,
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-border text-xs">
                  <span className="font-semibold text-fg">{activeViewport.name} Viewport</span>
                  <span className="font-mono text-fg-muted tabular-nums">
                    {activeViewport.widthPx} × {activeViewport.heightPx}px ·{' '}
                    {activeViewport.mediaBreakpoint}
                  </span>
                </div>
                <p className="mt-4 text-sm text-fg-muted leading-relaxed">
                  {activeViewport.description}
                </p>
              </div>
            </div>
          </Card>
        </div>
      </section>

      {/* Plans Section */}
      <section id="plans" className="bg-bg border-b border-border">
        <div className="mx-auto max-w-[1200px] px-6 py-20">
          <PlanMatrix showComparisonTable />
        </div>
      </section>

      {/* Light FAQ Section */}
      <section id="faq" className="bg-bg-subtle border-b border-border">
        <div className="mx-auto max-w-[1200px] px-6 py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
            <div className="lg:col-span-4 space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-primary-text">
                FAQ
              </p>
              <h2 className="text-2xl sm:text-3xl font-semibold tracking-tight text-fg">
                Frequently asked questions
              </h2>
              <p className="text-sm text-fg-muted leading-relaxed">
                Key details about frameworks, sandbox isolation, server-enforced credits, and code ownership.
              </p>
            </div>

            <div className="lg:col-span-8 divide-y divide-border rounded-xl border border-border bg-surface shadow-card overflow-hidden">
              {FAQ_ITEMS.map((item, idx) => {
                const isOpen = openFaqIdx === idx;
                return (
                  <div key={item.question}>
                    <button
                      type="button"
                      onClick={() => setOpenFaqIdx(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="w-full px-6 py-4 flex items-center justify-between gap-4 text-left hover:bg-bg-subtle/60 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary"
                    >
                      <span className="text-sm font-semibold text-fg">{item.question}</span>
                      <ChevronDown
                        className={cn(
                          'w-4 h-4 text-fg-subtle shrink-0 transition-transform duration-150',
                          isOpen && 'rotate-180 text-primary'
                        )}
                        aria-hidden="true"
                      />
                    </button>
                    {isOpen && (
                      <div className="px-6 pb-5 text-sm text-fg-muted leading-relaxed">
                        {item.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Live Design System Section */}
      <section id="design-system" className="bg-bg">
        <div className="mx-auto max-w-[1200px] px-6 py-20 space-y-10">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 text-xs font-medium text-fg-muted">
                <Layers className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                <span>Reusable UI Primitives · 13 Components</span>
              </div>
              <h2 className="mt-2 text-2xl sm:text-3xl font-semibold tracking-tight text-fg">
                Design System &amp; Component Foundation
              </h2>
              <p className="mt-2 text-sm sm:text-base text-fg-muted leading-relaxed">
                Interact with the PixelForge AI component library—including buttons, forms, elevated
                surfaces, modals, tooltips, toast alerts, loading states, and error boundaries.
              </p>
            </div>

            <Link to={ROUTES.APP_PROJECTS_NEW} className="shrink-0">
              <Button variant="secondary" rightIcon={<ArrowRight className="w-4 h-4" />}>
                Analyze a Screenshot
              </Button>
            </Link>
          </div>

          <DesignSystemShowcase />
        </div>
      </section>
    </div>
  );
}
