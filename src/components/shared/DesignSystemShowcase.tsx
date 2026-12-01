import React, { useState } from 'react';
import { Bell, Info, Layers, Search, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { DEFAULT_FRAMEWORK_ID, SUPPORTED_FRAMEWORKS, THEME_TOKENS } from '../../config';
import { useTheme, useToast } from '../../hooks';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  ErrorState,
  Input,
  Modal,
  Select,
  Skeleton,
  SkeletonRow,
  Spinner,
  Toggle,
  Tooltip,
} from '../ui';

export function DesignSystemShowcase() {
  const { toast } = useToast();
  const { resolvedTheme } = useTheme();
  const [sampleInput, setSampleInput] = useState('');
  const [frameworkId, setFrameworkId] = useState(DEFAULT_FRAMEWORK_ID);
  const [strictTokens, setStrictTokens] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);

  const palette = resolvedTheme === 'dark' ? THEME_TOKENS.dark : THEME_TOKENS.light;
  const colorSwatches = [
    { name: 'Page Background', hex: palette.bg, role: 'Primary page canvas' },
    { name: 'Subtle Surface', hex: palette.bgSubtle, role: 'Sidebar & section bands' },
    { name: 'Border Hairline', hex: palette.border, role: 'Card & control borders' },
    { name: 'Electric Blue', hex: palette.primary, role: 'Primary action accent' },
    { name: 'Accent Violet', hex: palette.accent, role: 'Secondary gradient accent' },
  ];

  const handleLoadingTest = () => {
    setLoadingDemo(true);
    window.setTimeout(() => {
      setLoadingDemo(false);
      toast({
        title: 'Loading cycle finished',
        description: 'Button loading spinner and toast notification verified.',
        variant: 'success',
      });
    }, 900);
  };

  return (
    <div className="space-y-8">
      {/* Design Tokens */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {colorSwatches.map((swatch) => (
          <div
            key={swatch.name}
            className="rounded-xl border border-border bg-surface shadow-xs p-3.5 flex flex-col gap-3"
          >
            <div
              className="h-12 w-full rounded-lg border border-border"
              style={{ backgroundColor: swatch.hex }}
            />
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-fg truncate">{swatch.name}</span>
                <span className="font-mono text-[11px] text-fg-subtle tabular-nums shrink-0">
                  {swatch.hex.startsWith('#') ? swatch.hex : 'rgba'}
                </span>
              </div>
              <p className="mt-0.5 text-[11px] text-fg-subtle">{swatch.role}</p>
            </div>
          </div>
        ))}
      </div>

      {/* Interactive Controls Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Buttons, Tooltips & Badges</CardTitle>
            <CardDescription>
              Consistent sizing, single-line controls, and accessible focus rings.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="flex flex-wrap items-center gap-2.5">
              <Button variant="primary" onClick={() => toast({ title: 'Primary action', description: 'Triggered primary button handler.', variant: 'info' })}>
                Primary
              </Button>
              <Button variant="accent" isLoading={loadingDemo} onClick={handleLoadingTest}>
                {loadingDemo ? 'Testing' : 'Accent Gradient'}
              </Button>
              <Button variant="secondary" onClick={() => setModalOpen(true)}>
                Open Modal
              </Button>
              <Button variant="outline" onClick={() => toast({ title: 'Warning preview', description: 'Sample warning toast alert.', variant: 'warning' })}>
                Outline
              </Button>
              <Button variant="ghost" onClick={() => toast({ title: 'Error preview', description: 'Sample error toast alert.', variant: 'error' })}>
                Ghost
              </Button>
              <Button variant="danger" size="sm" onClick={() => toast({ title: 'Destructive preview', description: 'Danger button handler verified.', variant: 'error' })}>
                Danger
              </Button>
            </div>

            <div className="pt-4 border-t border-border flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="neutral">Neutral</Badge>
                <Badge variant="blue">Electric Blue</Badge>
                <Badge variant="violet">Violet</Badge>
                <Badge variant="success" icon={<ShieldCheck className="w-3 h-3" />}>
                  Verified
                </Badge>
                <Badge variant="warning">Beta</Badge>
                <Badge variant="danger">Error</Badge>
              </div>

              <Tooltip content="Tooltips support hover and keyboard focus." placement="top">
                <button
                  type="button"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-fg-secondary hover:text-fg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded px-2 py-1"
                >
                  <Info className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                  <span>Hover for Tooltip</span>
                </button>
              </Tooltip>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Form Primitives</CardTitle>
            <CardDescription>
              Input, Select (populated from frameworks config), and Toggle switch.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Input
              label="Project name"
              placeholder="e.g., Analytics Workspace"
              value={sampleInput}
              onChange={(e) => setSampleInput(e.target.value)}
              leftIcon={<Search className="w-4 h-4" />}
              helperText="Type to test controlled input focus and spacing."
              error={
                sampleInput.length > 0 && sampleInput.trim().length < 3
                  ? 'Must be at least 3 characters.'
                  : undefined
              }
            />

            <Select
              label="Target framework"
              value={frameworkId}
              onChange={(e) => setFrameworkId(e.target.value)}
              options={SUPPORTED_FRAMEWORKS.map((fw) => ({
                value: fw.id,
                label: `${fw.name} (${fw.language})`,
              }))}
            />

            <div className="pt-2">
              <Toggle
                checked={strictTokens}
                onChange={setStrictTokens}
                label="Extract strict design tokens"
                description="Maps detected colors, radii, and spacing into reusable CSS variables."
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Loading, Empty & Error States */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card variant="glass">
          <CardHeader>
            <CardTitle>Surface Panel, Spinner & Skeleton</CardTitle>
            <CardDescription>Used sparingly for overlays and loading previews.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-4">
              <Spinner size="sm" />
              <Spinner size="md" />
              <Spinner size="lg" />
              <span className="text-xs text-fg-muted">Active loading indicators</span>
            </div>
            <div className="pt-2">
              <SkeletonRow />
              <div className="mt-3 flex items-center gap-3">
                <Skeleton variant="circle" className="w-8 h-8" />
                <Skeleton variant="text" className="flex-1 h-3.5" />
              </div>
            </div>
          </CardContent>
        </Card>

        <EmptyState
          icon={<Layers className="w-5 h-5" />}
          title="Empty State Primitive"
          description="Shown whenever a workspace collection has no persisted records yet."
          action={
            <Button
              size="sm"
              variant="secondary"
              leftIcon={<Bell className="w-3.5 h-3.5" />}
              onClick={() =>
                toast({
                  title: 'EmptyState action clicked',
                  description: 'All empty state buttons carry active handlers.',
                  variant: 'info',
                })
              }
            >
              Trigger Toast
            </Button>
          }
        />

        <ErrorState
          code="ERR_PREVIEW"
          title="Error State Primitive"
          description="Communicates failures with explicit text and recovery actions."
          action={
            <Button
              size="sm"
              variant="outline"
              leftIcon={<SlidersHorizontal className="w-3.5 h-3.5" />}
              onClick={() =>
                toast({
                  title: 'Recovery handler invoked',
                  description: 'ErrorState retry callback executed cleanly.',
                  variant: 'success',
                })
              }
            >
              Retry Action
            </Button>
          }
        />
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Reusable Modal Dialog"
        description="Supports Escape key dismissal, backdrop click, scroll lock, and semantic ARIA roles."
        footer={
          <>
            <Button variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                setModalOpen(false);
                toast({
                  title: 'Modal confirmed',
                  description: 'Dialog closed and confirmation callback fired.',
                  variant: 'success',
                });
              }}
            >
              Confirm
            </Button>
          </>
        }
      >
        <p className="leading-relaxed text-fg-secondary">
          This modal is part of the PixelForge AI reusable component library. It uses our semantic
          design tokens, crisp hairline borders, and smooth focus transitions.
        </p>
      </Modal>
    </div>
  );
}
