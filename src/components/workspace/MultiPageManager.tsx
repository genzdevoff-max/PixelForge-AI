import React, { useRef, useState } from 'react';
import { CheckCircle2, Layers, Plus, Sparkles, Trash2, Upload } from 'lucide-react';
import { PAGE_NAME_PRESETS, type ProjectPageItem } from '../../types';
import { Button, Card, Input, Select } from '../ui';

export interface MultiPageManagerProps {
  pages: ProjectPageItem[];
  onAddPage: (params: { file: File; pageName: string; route: string }) => Promise<void>;
  onDeletePage: (pageId: string) => Promise<void>;
  onGenerateMultiPage: () => void;
  isUploading: boolean;
  isGenerating: boolean;
}

export function MultiPageManager({
  pages,
  onAddPage,
  onDeletePage,
  onGenerateMultiPage,
  isUploading,
  isGenerating,
}: MultiPageManagerProps) {
  const [preset, setPreset] = useState<string>('About');
  const [customName, setCustomName] = useState('');
  const [route, setRoute] = useState('/about');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const effectivePageName = preset === 'Custom' ? customName.trim() || 'Custom Page' : preset;

  const handlePresetChange = (value: string) => {
    setPreset(value);
    if (value !== 'Custom') {
      setRoute(value === 'Home' ? '/' : `/${value.toLowerCase()}`);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || isUploading) return;
    await onAddPage({
      file: selectedFile,
      pageName: effectivePageName,
      route: route.trim() || `/${effectivePageName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    });
    setSelectedFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const readyPages = pages.filter((p) => p.status === 'READY');

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-fg">
            Multi-Page Project Architecture
          </h2>
          <p className="mt-1 text-xs text-fg-muted leading-relaxed">
            Attach additional page screenshots (About, Services, Contact, Login, Dashboard) to
            generate a multi-page website with shared Header/Footer, consistent design tokens, and
            working navigation routing.
          </p>
        </div>

        <Button
          variant="accent"
          size="sm"
          onClick={onGenerateMultiPage}
          isLoading={isGenerating}
          disabled={readyPages.length === 0 || isUploading}
          leftIcon={<Sparkles className="w-4 h-4" />}
        >
          {readyPages.length > 1
            ? `Generate ${readyPages.length}-Page Website`
            : 'Generate Website'}
        </Button>
      </div>

      {/* Existing Pages Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {pages.map((page) => (
          <Card key={page.id} padding="sm" className="flex flex-col justify-between gap-3">
            <div className="space-y-3">
              <div className="aspect-[16/10] w-full rounded-lg border border-border bg-bg-canvas overflow-hidden flex items-center justify-center">
                {page.screenshotDataUrl ? (
                  <img
                    src={page.screenshotDataUrl}
                    alt={`${page.name} screenshot`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover object-top"
                  />
                ) : (
                  <Layers className="w-6 h-6 text-fg-subtle" />
                )}
              </div>

              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-fg truncate">{page.name}</h3>
                    {page.isPrimary && (
                      <span className="text-[11px] font-mono font-medium text-primary-text">Primary</span>
                    )}
                  </div>
                  <p className="text-xs font-mono text-fg-muted tabular-nums">
                    {page.route} · {page.widthPx}×{page.heightPx}px
                  </p>
                </div>

                {!page.isPrimary && (
                  <button
                    type="button"
                    onClick={() => void onDeletePage(page.id)}
                    aria-label={`Remove ${page.name} page`}
                    className="p-1.5 rounded-md text-fg-muted hover:text-danger-text hover:bg-danger-soft transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="pt-2.5 border-t border-border flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-fg-muted">
                {page.status === 'READY' && (
                  <CheckCircle2 className="w-3.5 h-3.5 text-success" aria-hidden="true" />
                )}
                <span>
                  {page.status === 'READY'
                    ? `${page.designSpec?.sections.length ?? 0} sections extracted`
                    : page.status === 'ANALYZING'
                    ? 'Analyzing with Gemini...'
                    : page.errorMessage ?? 'Analysis failed'}
                </span>
              </span>
            </div>
          </Card>
        ))}
      </div>

      {/* Add Page Form */}
      <form onSubmit={(e) => void handleSubmit(e)}>
        <Card className="space-y-4">
          <div className="flex items-center gap-2">
            <Plus className="w-4 h-4 text-primary" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-fg">Add Another Page Screenshot</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
            <Select
              label="Page tag"
              value={preset}
              onChange={(e) => handlePresetChange(e.target.value)}
              options={[
                ...PAGE_NAME_PRESETS.map((p) => ({ value: p, label: p })),
                { value: 'Custom', label: 'Custom Page Name' },
              ]}
            />

            {preset === 'Custom' ? (
              <Input
                label="Custom page name"
                value={customName}
                onChange={(e) => {
                  setCustomName(e.target.value);
                  const slug = e.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '-')
                    .replace(/^-+|-+$/g, '');
                  if (slug) setRoute(`/${slug}`);
                }}
                placeholder="e.g. Pricing"
              />
            ) : (
              <Input
                label="Route path"
                value={route}
                onChange={(e) => setRoute(e.target.value)}
                placeholder="/about"
              />
            )}

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-fg-secondary">
                Page screenshot (PNG, JPG, WebP)
              </label>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="block w-full text-xs text-fg-secondary file:mr-3 file:rounded-lg file:border file:border-border file:bg-surface file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-fg hover:file:bg-surface-hover file:shadow-xs file:cursor-pointer"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2">
            <p className="text-xs text-fg-muted">
              {selectedFile
                ? `Selected: ${selectedFile.name} (${Math.round(selectedFile.size / 1024)} KB)`
                : 'Each uploaded page is analyzed by Gemini for layout, colors, and text before multi-page generation.'}
            </p>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isLoading={isUploading}
              disabled={!selectedFile}
              leftIcon={<Upload className="w-3.5 h-3.5" />}
            >
              {isUploading ? 'Analyzing Page...' : 'Upload & Analyze Page'}
            </Button>
          </div>
        </Card>
      </form>
    </div>
  );
}
