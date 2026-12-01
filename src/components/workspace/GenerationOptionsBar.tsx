import React from 'react';
import { Code2, Info, Sparkles } from 'lucide-react';
import { getFrameworkById, SUPPORTED_FRAMEWORKS } from '../../config';
import type { GenerationOptions } from '../../types';
import { Button, Card, Select, Toggle } from '../ui';

export interface GenerationOptionsBarProps {
  frameworkId: string;
  onFrameworkChange: (frameworkId: string) => void;
  options: GenerationOptions;
  onOptionsChange: (next: GenerationOptions) => void;
  onGenerate: () => void;
  isGenerating: boolean;
  hasGeneratedCode: boolean;
  croppedAssetCount: number;
  disabled?: boolean;
}

const OPTION_CONTROLS: Array<{
  key: keyof GenerationOptions;
  label: string;
  description: string;
}> = [
  {
    key: 'responsive',
    label: 'Responsive layout',
    description: 'Fluid breakpoints from 375px to 1440px',
  },
  {
    key: 'darkMode',
    label: 'Dark mode styling',
    description: 'Honor dark palette and contrast tokens',
  },
  {
    key: 'animations',
    label: 'Subtle animations',
    description: 'Smooth hover and entrance transitions',
  },
  {
    key: 'reusableComponents',
    label: 'Reusable components',
    description: 'Extract cards, buttons, and sections cleanly',
  },
  {
    key: 'interactions',
    label: 'Interactive states',
    description: 'Working toggles, tabs, menus, and form validation',
  },
  {
    key: 'seo',
    label: 'Semantic & SEO',
    description: 'Landmarks, meta tags, and descriptive alt text',
  },
];

export function GenerationOptionsBar({
  frameworkId,
  onFrameworkChange,
  options,
  onOptionsChange,
  onGenerate,
  isGenerating,
  hasGeneratedCode,
  croppedAssetCount,
  disabled = false,
}: GenerationOptionsBarProps) {
  const selectedFramework = getFrameworkById(frameworkId);

  const toggleOption = (key: keyof GenerationOptions, checked: boolean) => {
    onOptionsChange({
      ...options,
      [key]: checked,
    });
  };

  return (
    <Card className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="flex-1 max-w-md">
          <Select
            label="Target output framework"
            value={frameworkId}
            onChange={(e) => onFrameworkChange(e.target.value)}
            disabled={isGenerating || disabled}
            options={SUPPORTED_FRAMEWORKS.map((fw) => ({
              value: fw.id,
              label:
                fw.previewSupport === 'compatible'
                  ? `${fw.name} (Compatible Preview)`
                  : fw.name,
            }))}
            helperText={
              selectedFramework
                ? `Output structure: ${selectedFramework.expectedLayout}`
                : undefined
            }
          />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-mono text-fg-muted tabular-nums">
            {croppedAssetCount > 0
              ? `${croppedAssetCount} cropped asset${croppedAssetCount === 1 ? '' : 's'} attached`
              : 'Placeholder assets where unextractable'}
          </span>
          <Button
            variant="accent"
            size="md"
            onClick={onGenerate}
            isLoading={isGenerating}
            disabled={disabled}
            leftIcon={
              hasGeneratedCode ? (
                <Code2 className="w-4 h-4" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )
            }
          >
            {isGenerating
              ? 'Generating Website...'
              : hasGeneratedCode
              ? 'Regenerate Website'
              : 'Generate Website'}
          </Button>
        </div>
      </div>

      {selectedFramework?.previewNotice && (
        <div className="rounded-lg border border-warning-soft-border bg-warning-soft px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-warning-text leading-relaxed">
          <Info className="w-4 h-4 text-warning shrink-0 mt-0.5" aria-hidden="true" />
          <span>{selectedFramework.previewNotice}</span>
        </div>
      )}

      <div className="pt-4 border-t border-border grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4">
        {OPTION_CONTROLS.map((ctrl) => (
          <Toggle
            key={ctrl.key}
            checked={options[ctrl.key]}
            onChange={(checked) => toggleOption(ctrl.key, checked)}
            disabled={isGenerating || disabled}
            label={ctrl.label}
            description={ctrl.description}
          />
        ))}
      </div>
    </Card>
  );
}
