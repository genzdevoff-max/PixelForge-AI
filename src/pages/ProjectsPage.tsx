import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FolderKanban, Plus, Search } from 'lucide-react';
import {
  buildProjectDetailPath,
  getFrameworkById,
  ROUTES,
  SUPPORTED_FRAMEWORKS,
} from '../config';
import { analysisService, type ProjectListItem } from '../services';
import { formatNumber } from '../lib/format';
import { Button, Card, EmptyState, ErrorState, Input, Select, Spinner } from '../components/ui';

export function ProjectsPage() {
  const [projects, setProjects] = useState<ProjectListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [frameworkFilter, setFrameworkFilter] = useState('all');

  useEffect(() => {
    let active = true;
    setLoading(true);
    analysisService
      .listProjects()
      .then((items) => {
        if (active) setProjects(items);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load projects.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filtered = projects.filter(({ project }) => {
    const matchesFramework =
      frameworkFilter === 'all' || project.frameworkId === frameworkFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      project.name.toLowerCase().includes(q) ||
      project.slug.toLowerCase().includes(q) ||
      project.description.toLowerCase().includes(q);
    return matchesFramework && matchesQuery;
  });

  const hasFilters = searchQuery.trim().length > 0 || frameworkFilter !== 'all';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-fg">Projects</h1>
          <p className="mt-1 text-sm text-fg-muted">
            View analyzed UI screenshots, extracted DesignSpecs, and generation jobs from this session.
          </p>
        </div>

        <Link to={ROUTES.APP_PROJECTS_NEW} className="shrink-0">
          <Button variant="primary" leftIcon={<Plus className="w-4 h-4" />}>
            Analyze Screenshot
          </Button>
        </Link>
      </div>

      {/* Filter Toolbar */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-end">
        <div className="sm:col-span-7">
          <Input
            label="Search projects"
            placeholder="Filter by project name or summary..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            leftIcon={<Search className="w-4 h-4" />}
          />
        </div>
        <div className="sm:col-span-5">
          <Select
            label="Framework"
            value={frameworkFilter}
            onChange={(e) => setFrameworkFilter(e.target.value)}
            options={[
              { value: 'all', label: 'All frameworks' },
              ...SUPPORTED_FRAMEWORKS.map((fw) => ({
                value: fw.id,
                label: fw.name,
              })),
            ]}
          />
        </div>
      </div>

      {loading ? (
        <Card className="py-12 flex items-center justify-center gap-3 text-fg-muted">
          <Spinner size="sm" />
          <span className="text-sm">Loading session projects...</span>
        </Card>
      ) : error ? (
        <ErrorState
          code="PROJECTS_LOAD_ERROR"
          title="Could not load projects"
          description={error}
        />
      ) : filtered.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map(({ project, latestJob, sectionCount, assetCount, hasGeneratedCode }) => {
            const fw = getFrameworkById(project.frameworkId);
            return (
              <Card
                key={project.id}
                variant="interactive"
                className="flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-fg-muted">
                    <span className="font-medium">{fw?.shortName ?? project.frameworkId}</span>
                    <span className="font-mono font-medium text-primary-text">{project.status}</span>
                  </div>
                  <h2 className="mt-1.5 text-base font-semibold text-fg">{project.name}</h2>
                  <p className="mt-1 text-xs text-fg-muted line-clamp-2 leading-relaxed">
                    {project.description}
                  </p>
                </div>

                <div className="pt-4 border-t border-border flex items-center justify-between gap-3 text-xs">
                  <span className="font-mono text-fg-subtle tabular-nums">
                    {sectionCount} sections · {assetCount} assets
                    {hasGeneratedCode ? ` · ${project.fileCount} files` : ''}
                    {latestJob?.tokenUsage
                      ? ` · ${formatNumber(latestJob.tokenUsage.totalTokens)} tok`
                      : ''}
                  </span>
                  <Link to={buildProjectDetailPath(project.id)}>
                    <Button
                      variant="ghost"
                      size="sm"
                      rightIcon={<ArrowRight className="w-3.5 h-3.5" />}
                    >
                      {hasGeneratedCode ? 'Open Preview' : 'Open Workspace'}
                    </Button>
                  </Link>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon={<FolderKanban className="w-5 h-5" />}
          title={hasFilters ? 'No projects match your current filters' : 'No analyzed projects yet'}
          description={
            hasFilters
              ? 'Clear your search or framework filter to view all projects.'
              : 'Upload a UI design screenshot to run real Gemini multimodal analysis and generate your first DesignSpec.'
          }
          action={
            hasFilters ? (
              <Button
                variant="secondary"
                onClick={() => {
                  setSearchQuery('');
                  setFrameworkFilter('all');
                }}
              >
                Reset Filters
              </Button>
            ) : (
              <Link to={ROUTES.APP_PROJECTS_NEW}>
                <Button variant="primary" leftIcon={<Plus className="w-4 h-4" />}>
                  Analyze First Screenshot
                </Button>
              </Link>
            )
          }
        />
      )}
    </div>
  );
}
