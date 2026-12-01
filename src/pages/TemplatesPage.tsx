import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { LayoutTemplate, Plus } from 'lucide-react';
import { ROUTES, SUPPORTED_FRAMEWORKS } from '../config';
import { PhaseNotice } from '../components/shared';
import { Button, EmptyState } from '../components/ui';
import { cn } from '../lib/cn';

export function TemplatesPage() {
  const [selectedFramework, setSelectedFramework] = useState<string>('all');

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg">Templates</h1>
        <p className="mt-1 text-sm text-fg-muted">
          Starter layouts and reference DesignSpec presets across supported frameworks.
        </p>
      </div>

      <PhaseNotice
        feature="Curated Template Library"
        phase="Coming in a later phase"
        description="Starter templates will be published here once the generation engine and preview sandbox are live. No placeholder templates are fabricated."
      />

      <div
        role="group"
        aria-label="Filter templates by framework"
        className="flex flex-wrap items-center gap-1.5"
      >
        <button
          type="button"
          onClick={() => setSelectedFramework('all')}
          aria-pressed={selectedFramework === 'all'}
          className={cn(
            'px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0',
            selectedFramework === 'all'
              ? 'bg-primary-soft border-primary/40 text-primary-text shadow-xs'
              : 'bg-surface border-border text-fg-muted hover:text-fg hover:bg-surface-hover'
          )}
        >
          All Frameworks
        </button>
        {SUPPORTED_FRAMEWORKS.map((fw) => (
          <button
            key={fw.id}
            type="button"
            onClick={() => setSelectedFramework(fw.id)}
            aria-pressed={selectedFramework === fw.id}
            className={cn(
              'px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0',
              selectedFramework === fw.id
                ? 'bg-primary-soft border-primary/40 text-primary-text shadow-xs'
                : 'bg-surface border-border text-fg-muted hover:text-fg hover:bg-surface-hover'
            )}
          >
            {fw.shortName}
          </button>
        ))}
      </div>

      <EmptyState
        icon={<LayoutTemplate className="w-5 h-5" />}
        title="No templates published yet"
        description="Template blueprints are scheduled for a later phase. Start from your own screenshot configuration in the New Project shell."
        action={
          <Link to={ROUTES.APP_PROJECTS_NEW}>
            <Button variant="primary" leftIcon={<Plus className="w-4 h-4" />}>
              Open New Project Shell
            </Button>
          </Link>
        }
      />
    </div>
  );
}
