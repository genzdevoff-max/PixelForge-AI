import React, { useState } from 'react';
import { BookOpen, Search } from 'lucide-react';
import { DesignSystemShowcase, PhaseNotice } from '../components/shared';
import { Card, CardDescription, CardHeader, CardTitle, Input } from '../components/ui';

const FOUNDATION_TOPICS = [
  {
    title: 'Design Tokens & Surface System',
    category: 'Design System',
    body: 'Centralized in src/config/theme.ts and src/index.css using Light-first semantic tokens (#FFFFFF page, #F8FAFC subtle surfaces, #2563EB primary blue, #7C3AED violet accent) with persisted Light/Dark/System mode switching.',
  },
  {
    title: 'Plan Quotas & Feature Flags',
    category: 'Configuration',
    body: 'FREE, STARTER, PRO, and BUSINESS limits are maintained in src/config/plans.ts so pricing cards, usage tables, and backend guards share one source of truth.',
  },
  {
    title: 'Framework & Viewport Registries',
    category: 'Configuration',
    body: 'Supported code generators (React, Next.js, HTML, Vue, Svelte) and viewport presets (1440, 1280, 768, 375) are exported from src/config/frameworks.ts and src/config/viewports.ts.',
  },
  {
    title: 'Domain TypeScript Contracts',
    category: 'Architecture',
    body: 'Strict interfaces for User, Project, ProjectFile, DesignAsset, GenerationJob, DesignSpec, Plan, and UsageRecord live in src/types/.',
  },
];

export function HelpPage() {
  const [query, setQuery] = useState('');

  const filteredTopics = FOUNDATION_TOPICS.filter((topic) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      topic.title.toLowerCase().includes(q) ||
      topic.body.toLowerCase().includes(q) ||
      topic.category.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-fg">
          Help & Architecture Docs
        </h1>
        <p className="mt-1 text-sm text-fg-muted">
          Platform architecture reference and interactive UI component playground.
        </p>
      </div>

      <PhaseNotice
        feature="Support Ticketing & Knowledge Base"
        phase="Coming in a later phase"
        description="Interactive documentation search and live UI primitive verification work today. Live support chat and ticketing will be introduced in a later phase."
      />

      <div className="max-w-md">
        <Input
          label="Search architecture notes"
          placeholder="Filter topics (e.g., tokens, plans, types)..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          leftIcon={<Search className="w-4 h-4" />}
        />
      </div>

      {filteredTopics.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredTopics.map((topic) => (
            <Card key={topic.title}>
              <CardHeader>
                <p className="text-xs text-fg-subtle font-medium">{topic.category}</p>
                <CardTitle className="mt-1">{topic.title}</CardTitle>
                <CardDescription className="mt-1.5">{topic.body}</CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="text-center py-8">
          <div className="inline-flex items-center gap-2 text-sm text-fg-muted">
            <BookOpen className="w-4 h-4" aria-hidden="true" />
            <span>No documentation topics match &ldquo;{query}&rdquo;.</span>
          </div>
        </Card>
      )}

      <div className="pt-4 border-t border-border space-y-5">
        <div>
          <h2 className="text-lg font-semibold text-fg">
            Interactive UI Component Playground
          </h2>
          <p className="mt-1 text-sm text-fg-muted">
            Exercise every reusable PixelForge AI primitive directly inside the workspace.
          </p>
        </div>
        <DesignSystemShowcase />
      </div>
    </div>
  );
}
