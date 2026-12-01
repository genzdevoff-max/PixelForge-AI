import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FolderKanban, Layers, Plus } from 'lucide-react';
import {
  buildProjectDetailPath,
  PLAN_LIST,
  ROUTES,
  SUPPORTED_FRAMEWORKS,
  SUPPORTED_VIEWPORTS,
} from '../config';
import { useAuth } from '../hooks';
import {
  analysisService,
  type AnalysisServerCapabilities,
  type ProjectListItem,
  type UsageListResponse,
} from '../services';
import { formatLimit, formatNumber } from '../lib/format';
import { ApiKeySetupNotice } from '../components/analysis';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState } from '../components/ui';

const ROUTE_SHORTCUTS = [
  {
    title: 'Analyze Screenshot',
    path: ROUTES.APP_PROJECTS_NEW,
    description: 'Upload a UI design screenshot for Gemini multimodal DesignSpec extraction.',
  },
  {
    title: 'Projects Directory',
    path: ROUTES.APP_PROJECTS,
    description: 'Search, filter, and reopen analyzed projects and cropped asset sets.',
  },
  {
    title: 'Usage & Token Cost',
    path: ROUTES.APP_USAGE,
    description: 'Inspect logged prompt/output token counts and estimated API spend.',
  },
  {
    title: 'Help & UI Kit',
    path: ROUTES.APP_HELP,
    description: 'Explore architecture documentation and test all reusable UI primitives.',
  },
];

export function DashboardPage() {
  const { account, activePlan } = useAuth();
  const [capabilities, setCapabilities] = useState<AnalysisServerCapabilities | null>(null);
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [usage, setUsage] = useState<UsageListResponse | null>(null);
  const [checking, setChecking] = useState(false);

  const loadDashboard = useCallback(async () => {
    setChecking(true);
    try {
      const [caps, projList, usageRes] = await Promise.all([
        analysisService.getServerCapabilities(),
        analysisService.listProjects(),
        analysisService.listUsage(),
      ]);
      setCapabilities(caps);
      setProjects(projList);
      setUsage(usageRes);
    } catch {
      // Keep UI resilient if server is momentarily unavailable
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg">
            Workspace Overview
          </h1>
          <p className="mt-1 text-sm text-fg-muted">
            Server-side Gemini multimodal screenshot analysis, DesignSpec inspection, and asset cropping.
          </p>
        </div>
        <Link to={ROUTES.APP_PROJECTS_NEW} className="shrink-0">
          <Button variant="accent" leftIcon={<Plus className="w-4 h-4" />}>
            Analyze Screenshot
          </Button>
        </Link>
      </div>

      {capabilities && !capabilities.configured && (
        <ApiKeySetupNotice
          model={capabilities.model}
          onRecheck={() => void loadDashboard()}
          checking={checking}
        />
      )}

      {/* Real Account, Configuration & Session Telemetry */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        <Card>
          <p className="text-xs font-medium text-fg-muted">Available Credits</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-fg tabular-nums">
            {account ? formatNumber(account.creditsBalance) : '—'}
          </p>
          <p className="mt-1 text-xs text-fg-subtle">
            {activePlan
              ? `${activePlan.name} plan · ${formatLimit(activePlan.maxProjects)} projects`
              : `${PLAN_LIST.length} configurable plans`}
          </p>
        </Card>

        <Card>
          <p className="text-xs font-medium text-fg-muted">Analyzed Projects</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-fg tabular-nums">
            {formatNumber(projects.length)}
          </p>
          <p className="mt-1 text-xs text-fg-subtle">
            {SUPPORTED_FRAMEWORKS.length} frameworks · {SUPPORTED_VIEWPORTS.length} viewports
          </p>
        </Card>

        <Card>
          <p className="text-xs font-medium text-fg-muted">Logged Tokens</p>
          <p className="mt-2 font-mono text-2xl font-semibold text-fg tabular-nums">
            {formatNumber(usage?.totals.totalTokens ?? 0)}
          </p>
          <p className="mt-1 text-xs text-fg-subtle font-mono tabular-nums">
            Est. ${(usage?.totals.totalEstimatedCostUsd ?? 0).toFixed(5)} USD
          </p>
        </Card>

        <Card>
          <p className="text-xs font-medium text-fg-muted">Active Gemini Model</p>
          <p className="mt-2 font-mono text-base font-semibold text-fg truncate">
            {capabilities?.model ?? 'Checking...'}
          </p>
          <p className="mt-1 text-xs text-fg-subtle">
            {capabilities
              ? capabilities.configured
                ? 'Server API key configured'
                : 'Awaiting GEMINI_API_KEY'
              : 'Connecting to server'}
          </p>
        </Card>
      </div>

      {/* Real Recent Projects or Clean Empty State */}
      {projects.length > 0 ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-fg">Recent Design Analyses</h2>
            <Link
              to={ROUTES.APP_PROJECTS}
              className="text-xs font-semibold text-primary-text hover:underline"
            >
              View all
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {projects.slice(0, 4).map(({ project, sectionCount, assetCount }) => (
              <Card key={project.id} variant="interactive" className="flex flex-col justify-between">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2 text-xs text-fg-muted">
                    <span className="font-mono font-medium text-primary-text">{project.status}</span>
                    <span className="font-mono tabular-nums text-fg-subtle">
                      {sectionCount} sections · {assetCount} assets
                    </span>
                  </div>
                  <CardTitle className="mt-1">{project.name}</CardTitle>
                  <CardDescription className="line-clamp-2">{project.description}</CardDescription>
                </CardHeader>
                <CardContent className="pt-4 border-t border-border flex justify-end">
                  <Link to={buildProjectDetailPath(project.id)}>
                    <Button
                      variant="ghost"
                      size="sm"
                      rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
                    >
                      Open Analysis
                    </Button>
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      ) : (
        <EmptyState
          icon={<FolderKanban className="w-5 h-5" />}
          title="No screenshot analyses yet"
          description="Upload a PNG, JPEG, or WebP UI screenshot to run real Gemini multimodal analysis, inspect extracted tokens and sections, and crop real assets on canvas."
          action={
            <Link to={ROUTES.APP_PROJECTS_NEW}>
              <Button variant="primary" leftIcon={<Plus className="w-4 h-4" />}>
                Analyze Your First Screenshot
              </Button>
            </Link>
          }
          secondaryAction={
            <Link to={ROUTES.APP_HELP}>
              <Button variant="outline" leftIcon={<Layers className="w-4 h-4" />}>
                Inspect UI Components
              </Button>
            </Link>
          }
        />
      )}

      {/* Route Navigation Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {ROUTE_SHORTCUTS.map((item) => (
          <Card key={item.path} variant="interactive" className="flex flex-col justify-between">
            <CardHeader>
              <CardTitle>{item.title}</CardTitle>
              <CardDescription>{item.description}</CardDescription>
            </CardHeader>
            <CardContent className="pt-4 border-t border-border flex items-center justify-between">
              <span className="font-mono text-xs text-fg-subtle">{item.path}</span>
              <Link to={item.path}>
                <Button variant="ghost" size="sm" rightIcon={<ArrowRight className="w-3.5 h-3.5" />}>
                  Open
                </Button>
              </Link>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
