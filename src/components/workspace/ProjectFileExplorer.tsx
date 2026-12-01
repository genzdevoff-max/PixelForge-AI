import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Save,
} from 'lucide-react';
import { ProjectFileKind, type ProjectFile } from '../../types';
import { downloadProjectAsZip } from '../../lib/zipExport';
import { Badge, Button, Card } from '../ui';
import { cn } from '../../lib/cn';

export interface ProjectFileExplorerProps {
  projectSlug: string;
  files: ProjectFile[];
  dependencies: Record<string, string>;
  entryFile: string | null;
  generationNotes: string | null;
  onSaveFile: (path: string, content: string) => Promise<void>;
  isSaving: boolean;
}

interface TreeNode {
  name: string;
  path: string;
  isDir: boolean;
  file?: ProjectFile;
  children: TreeNode[];
}

function buildFileTree(files: ProjectFile[]): TreeNode[] {
  const root: TreeNode[] = [];

  const sorted = [...files].sort((a, b) => a.path.localeCompare(b.path));
  for (const file of sorted) {
    const parts = file.path.split('/').filter(Boolean);
    let current = root;
    let runningPath = '';

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      runningPath = runningPath ? `${runningPath}/${part}` : part;
      const isLast = i === parts.length - 1;

      let existing = current.find((node) => node.name === part && node.isDir === !isLast);
      if (!existing) {
        existing = {
          name: part,
          path: runningPath,
          isDir: !isLast,
          file: isLast ? file : undefined,
          children: [],
        };
        current.push(existing);
      }
      current = existing.children;
    }
  }

  const sortNodes = (nodes: TreeNode[]): TreeNode[] => {
    nodes.sort((a, b) => {
      if (a.isDir !== b.isDir) return a.isDir ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const node of nodes) {
      if (node.isDir) sortNodes(node.children);
    }
    return nodes;
  };

  return sortNodes(root);
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function ProjectFileExplorer({
  projectSlug,
  files,
  dependencies,
  entryFile,
  generationNotes,
  onSaveFile,
  isSaving,
}: ProjectFileExplorerProps) {
  const defaultSelected = useMemo(() => {
    const entry = files.find((f) => f.isEntryPoint || f.path === entryFile);
    return entry?.path ?? files[0]?.path ?? null;
  }, [files, entryFile]);

  const [selectedPath, setSelectedPath] = useState<string | null>(defaultSelected);
  const [draftContent, setDraftContent] = useState<string>('');
  const [collapsedDirs, setCollapsedDirs] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);

  const tree = useMemo(() => buildFileTree(files), [files]);
  const activeFile = useMemo(
    () => files.find((f) => f.path === selectedPath) ?? files[0] ?? null,
    [files, selectedPath]
  );

  useEffect(() => {
    if (!selectedPath || !files.some((f) => f.path === selectedPath)) {
      setSelectedPath(defaultSelected);
    }
  }, [defaultSelected, files, selectedPath]);

  useEffect(() => {
    if (activeFile) {
      setDraftContent(activeFile.content);
    }
  }, [activeFile]);

  const isDirty = activeFile ? draftContent !== activeFile.content : false;
  const isImageAsset =
    activeFile?.kind === ProjectFileKind.ASSET &&
    activeFile.content.startsWith('data:image/');

  const dependencyEntries = Object.entries(dependencies);

  const toggleDir = (dirPath: string) => {
    setCollapsedDirs((prev) => ({ ...prev, [dirPath]: !prev[dirPath] }));
  };

  const handleCopy = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(draftContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable in restricted context
    }
  };

  const handleSave = async () => {
    if (!activeFile || !isDirty) return;
    await onSaveFile(activeFile.path, draftContent);
  };

  const renderTreeNodes = (nodes: TreeNode[], depth = 0): React.ReactNode => {
    return nodes.map((node) => {
      if (node.isDir) {
        const collapsed = Boolean(collapsedDirs[node.path]);
        return (
          <div key={node.path}>
            <button
              type="button"
              onClick={() => toggleDir(node.path)}
              style={{ paddingLeft: `${10 + depth * 14}px` }}
              className="w-full py-1.5 pr-2.5 flex items-center gap-1.5 text-xs text-fg-secondary hover:bg-surface-hover rounded-md transition-colors cursor-pointer text-left"
            >
              {collapsed ? (
                <ChevronRight className="w-3.5 h-3.5 text-fg-subtle shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-fg-subtle shrink-0" />
              )}
              {collapsed ? (
                <Folder className="w-3.5 h-3.5 text-primary shrink-0" />
              ) : (
                <FolderOpen className="w-3.5 h-3.5 text-primary shrink-0" />
              )}
              <span className="truncate font-medium">{node.name}</span>
            </button>
            {!collapsed && renderTreeNodes(node.children, depth + 1)}
          </div>
        );
      }

      const file = node.file;
      if (!file) return null;
      const isSelected = activeFile?.path === file.path;
      const isImg = file.kind === ProjectFileKind.ASSET;

      return (
        <button
          key={file.path}
          type="button"
          onClick={() => setSelectedPath(file.path)}
          style={{ paddingLeft: `${26 + depth * 14}px` }}
          className={cn(
            'w-full py-1.5 pr-2.5 flex items-center justify-between gap-2 text-xs rounded-md transition-colors cursor-pointer text-left',
            isSelected
              ? 'bg-primary-soft text-primary-text font-medium'
              : 'text-fg-muted hover:text-fg hover:bg-surface-hover'
          )}
        >
          <span className="flex items-center gap-1.5 min-w-0">
            {isImg ? (
              <ImageIcon className="w-3.5 h-3.5 text-accent shrink-0" />
            ) : (
              <FileCode2
                className={cn('w-3.5 h-3.5 shrink-0', isSelected ? 'text-primary' : 'text-fg-subtle')}
              />
            )}
            <span className="truncate font-mono text-[12px]">{node.name}</span>
          </span>
          {file.isEntryPoint && (
            <span className="text-[10px] font-mono font-semibold text-primary-text shrink-0">entry</span>
          )}
        </button>
      );
    });
  };

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 text-xs text-fg-muted">
          <span className="font-mono font-medium text-fg tabular-nums">
            {files.length} project file{files.length === 1 ? '' : 's'}
          </span>
          {entryFile && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                Entry: <code className="font-mono font-medium text-fg">{entryFile}</code>
              </span>
            </>
          )}
        </div>

        <Button
          variant="primary"
          size="sm"
          leftIcon={<Download className="w-3.5 h-3.5" />}
          onClick={() => void downloadProjectAsZip({ projectSlug, files, dependencies, entryFile })}
          disabled={files.length === 0}
        >
          Download Project ZIP
        </Button>
      </div>

      {/* Main Split File Tree + Code Editor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Sidebar Tree */}
        <Card padding="sm" className="lg:col-span-4 xl:col-span-3 flex flex-col gap-4 bg-bg-subtle">
          <div className="space-y-1 max-h-[520px] overflow-y-auto pr-1">
            {renderTreeNodes(tree)}
          </div>

          {dependencyEntries.length > 0 && (
            <div className="pt-3 border-t border-border space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-fg-subtle">
                Dependencies
              </p>
              <div className="space-y-1">
                {dependencyEntries.map(([name, version]) => (
                  <div
                    key={name}
                    className="flex items-center justify-between text-xs font-mono"
                  >
                    <span className="text-fg-secondary truncate">{name}</span>
                    <span className="text-fg-subtle tabular-nums">{version}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        {/* Active File Viewer / Editor */}
        <Card padding="none" className="lg:col-span-8 xl:col-span-9 flex flex-col overflow-hidden">
          {activeFile ? (
            <>
              <div className="px-4 py-2.5 border-b border-border bg-bg-subtle flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-xs font-medium text-fg truncate">
                    {activeFile.path}
                  </span>
                  <Badge variant="neutral">{activeFile.language}</Badge>
                  <span className="text-[11px] font-mono text-fg-subtle tabular-nums">
                    {formatBytes(activeFile.sizeBytes)}
                  </span>
                  {isDirty && <Badge variant="warning">Unsaved</Badge>}
                </div>

                <div className="flex items-center gap-2">
                  {!isImageAsset && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void handleCopy()}
                      leftIcon={
                        copied ? (
                          <Check className="w-3.5 h-3.5 text-success-text" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )
                      }
                    >
                      {copied ? 'Copied' : 'Copy'}
                    </Button>
                  )}

                  {!isImageAsset && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => void handleSave()}
                      disabled={!isDirty}
                      isLoading={isSaving}
                      leftIcon={<Save className="w-3.5 h-3.5" />}
                    >
                      Save & Rebuild
                    </Button>
                  )}
                </div>
              </div>

              {isImageAsset ? (
                <div className="p-8 flex flex-col items-center justify-center gap-4 bg-bg-canvas min-h-[420px]">
                  <img
                    src={activeFile.content}
                    alt={activeFile.fileName}
                    className="max-w-full max-h-[340px] rounded-lg border border-border shadow-device"
                  />
                  <p className="text-xs text-fg-muted font-mono">
                    Extracted PNG asset saved in virtual project filesystem ({activeFile.path})
                  </p>
                </div>
              ) : (
                <textarea
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  spellCheck={false}
                  aria-label={`Code editor for ${activeFile.path}`}
                  className="w-full min-h-[520px] bg-surface p-4 font-mono text-[12.5px] leading-relaxed text-fg focus:outline-none resize-y"
                />
              )}
            </>
          ) : (
            <div className="p-10 text-center text-xs text-fg-muted">
              Select a file from the tree to inspect or edit its source code.
            </div>
          )}
        </Card>
      </div>

      {generationNotes && (
        <Card padding="sm" className="text-xs text-fg-secondary leading-relaxed">
          <span className="font-semibold text-fg mr-2">Generator Notes:</span>
          {generationNotes}
        </Card>
      )}
    </div>
  );
}
