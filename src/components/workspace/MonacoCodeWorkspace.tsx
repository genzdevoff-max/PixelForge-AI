import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Editor, { type OnMount } from '@monaco-editor/react';
import {
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  FileCode2,
  FileDown,
  Folder,
  FolderOpen,
  GitBranch,
  Globe,
  Image as ImageIcon,
  Save,
  Search,
  X,
} from 'lucide-react';
import { ProjectFileKind, type ProjectFile } from '../../types';
import { useTheme, useToast } from '../../hooks';
import { downloadProjectAsZip } from '../../lib/zipExport';
import { Badge, Button, Card, Modal } from '../ui';
import { cn } from '../../lib/cn';

export interface MonacoCodeWorkspaceProps {
  projectName?: string;
  projectSlug: string;
  frameworkId?: string;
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

function resolveMonacoLanguage(file: ProjectFile): string {
  const ext = file.path.split('.').pop()?.toLowerCase() ?? '';
  switch (ext) {
    case 'tsx':
    case 'ts':
      return 'typescript';
    case 'jsx':
    case 'js':
      return 'javascript';
    case 'css':
      return 'css';
    case 'html':
    case 'vue':
      return 'html';
    case 'json':
      return 'json';
    default:
      return 'plaintext';
  }
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function downloadSingleFile(file: ProjectFile, currentContent: string): void {
  let blob: Blob;
  if (file.kind === ProjectFileKind.ASSET && currentContent.startsWith('data:')) {
    const [header, b64] = currentContent.split(',');
    const mimeMatch = header.match(/data:([^;]+);base64/);
    const mime = mimeMatch?.[1] ?? 'application/octet-stream';
    const binary = atob(b64 ?? '');
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    blob = new Blob([bytes], { type: mime });
  } else {
    blob = new Blob([currentContent], { type: 'text/plain;charset=utf-8' });
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function MonacoCodeWorkspace({
  projectName,
  projectSlug,
  frameworkId,
  files,
  dependencies,
  entryFile,
  generationNotes,
  onSaveFile,
  isSaving,
}: MonacoCodeWorkspaceProps) {
  const { toast } = useToast();
  const { resolvedTheme } = useTheme();
  const monacoThemeName = resolvedTheme === 'dark' ? 'pixelforge-dark' : 'pixelforge-light';

  const defaultPath = useMemo(() => {
    const entry = files.find((f) => f.isEntryPoint || f.path === entryFile);
    return entry?.path ?? files[0]?.path ?? null;
  }, [files, entryFile]);

  const [openTabs, setOpenTabs] = useState<string[]>(() => (defaultPath ? [defaultPath] : []));
  const [activePath, setActivePath] = useState<string | null>(defaultPath);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [collapsedDirs, setCollapsedDirs] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [copied, setCopied] = useState(false);
  const [exportingZip, setExportingZip] = useState(false);
  const [comingSoonAction, setComingSoonAction] = useState<'github' | 'deploy' | null>(null);

  const monacoInstanceRef = useRef<Parameters<OnMount>[1] | null>(null);
  const fileMap = useMemo(() => new Map(files.map((f) => [f.path, f])), [files]);

  // Keep Monaco theme synchronized when user switches between Light and Dark themes
  useEffect(() => {
    if (monacoInstanceRef.current) {
      monacoInstanceRef.current.editor.setTheme(monacoThemeName);
    }
  }, [monacoThemeName]);

  // Keep tabs synced when files update from AI edits, Undo/Redo, or regeneration
  useEffect(() => {
    setOpenTabs((prev) => {
      const valid = prev.filter((p) => fileMap.has(p));
      if (valid.length === 0 && defaultPath) return [defaultPath];
      return valid;
    });
    setActivePath((prev) => (prev && fileMap.has(prev) ? prev : defaultPath));
    setDrafts((prev) => {
      const next: Record<string, string> = {};
      for (const [p, content] of Object.entries(prev)) {
        const f = fileMap.get(p);
        if (f && f.content !== content) {
          next[p] = content;
        }
      }
      return next;
    });
  }, [defaultPath, fileMap]);

  const activeFile = activePath ? fileMap.get(activePath) ?? null : null;
  const activeContent = activeFile
    ? drafts[activeFile.path] !== undefined
      ? drafts[activeFile.path]
      : activeFile.content
    : '';
  const isDirty = activeFile
    ? drafts[activeFile.path] !== undefined && drafts[activeFile.path] !== activeFile.content
    : false;
  const isImageAsset =
    activeFile?.kind === ProjectFileKind.ASSET && activeFile.content.startsWith('data:image/');

  const openFileInTab = useCallback((filePath: string) => {
    setOpenTabs((prev) => (prev.includes(filePath) ? prev : [...prev, filePath]));
    setActivePath(filePath);
  }, []);

  const closeTab = (filePath: string, event: React.MouseEvent) => {
    event.stopPropagation();
    setOpenTabs((prev) => {
      const next = prev.filter((p) => p !== filePath);
      if (activePath === filePath) {
        setActivePath(next[next.length - 1] ?? null);
      }
      return next;
    });
  };

  const handleSave = useCallback(async () => {
    if (!activeFile) return;
    const contentToSave = drafts[activeFile.path] ?? activeFile.content;
    if (contentToSave === activeFile.content) return;
    await onSaveFile(activeFile.path, contentToSave);
    setDrafts((prev) => {
      const copy = { ...prev };
      delete copy[activeFile.path];
      return copy;
    });
  }, [activeFile, drafts, onSaveFile]);

  const saveRef = useRef(handleSave);
  useEffect(() => {
    saveRef.current = handleSave;
  }, [handleSave]);

  const handleEditorMount: OnMount = (editor, monaco) => {
    monacoInstanceRef.current = monaco;

    monaco.editor.defineTheme('pixelforge-light', {
      base: 'vs',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '64748B', fontStyle: 'italic' },
        { token: 'keyword', foreground: '7C3AED' },
        { token: 'string', foreground: '15803D' },
        { token: 'number', foreground: 'D97706' },
        { token: 'type', foreground: '2563EB' },
      ],
      colors: {
        'editor.background': '#FFFFFF',
        'editor.foreground': '#0F172A',
        'editorLineNumber.foreground': '#94A3B8',
        'editorLineNumber.activeForeground': '#334155',
        'editor.lineHighlightBackground': '#F8FAFC',
        'editor.selectionBackground': '#2563EB24',
        'editorCursor.foreground': '#2563EB',
        'editorIndentGuide.background': '#E2E8F0',
      },
    });

    monaco.editor.defineTheme('pixelforge-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'comment', foreground: '64748B', fontStyle: 'italic' },
        { token: 'keyword', foreground: '8B5CF6' },
        { token: 'string', foreground: '34D399' },
        { token: 'number', foreground: 'F59E0B' },
        { token: 'type', foreground: '38BDF8' },
      ],
      colors: {
        'editor.background': '#080C17',
        'editor.foreground': '#E2E8F0',
        'editorLineNumber.foreground': '#475569',
        'editorLineNumber.activeForeground': '#94A3B8',
        'editor.lineHighlightBackground': '#0F172A',
        'editor.selectionBackground': '#3B82F638',
        'editorCursor.foreground': '#3B82F6',
      },
    });

    monaco.editor.setTheme(monacoThemeName);

    // Disable strict TS semantic squiggles for virtual files where workspace types aren't loaded in Monaco worker
    monaco.languages.typescript.typescriptDefaults.setDiagnosticsOptions({
      noSemanticValidation: true,
      noSyntaxValidation: false,
    });
    monaco.languages.typescript.typescriptDefaults.setCompilerOptions({
      jsx: monaco.languages.typescript.JsxEmit.ReactJSX,
      allowNonTsExtensions: true,
      target: monaco.languages.typescript.ScriptTarget.ES2020,
    });

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      void saveRef.current();
    });
  };

  // File & content search results
  const trimmedSearch = searchQuery.trim().toLowerCase();
  const searchMatches = useMemo(() => {
    if (!trimmedSearch) return [];
    const results: Array<{ file: ProjectFile; lineNumber: number | null; snippet: string | null }> = [];
    for (const file of files) {
      const pathHit = file.path.toLowerCase().includes(trimmedSearch);
      let lineNumber: number | null = null;
      let snippet: string | null = null;

      if (file.kind !== ProjectFileKind.ASSET) {
        const lines = file.content.split('\n');
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].toLowerCase().includes(trimmedSearch)) {
            lineNumber = i + 1;
            snippet = lines[i].trim().slice(0, 80);
            break;
          }
        }
      }

      if (pathHit || lineNumber !== null) {
        results.push({ file, lineNumber, snippet });
      }
    }
    return results;
  }, [files, trimmedSearch]);

  const tree = useMemo(() => buildFileTree(files), [files]);
  const dependencyEntries = Object.entries(dependencies);

  const handleCopy = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeContent);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const toggleDir = (dirPath: string) => {
    setCollapsedDirs((prev) => ({ ...prev, [dirPath]: !prev[dirPath] }));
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
              style={{ paddingLeft: `${8 + depth * 12}px` }}
              className="w-full py-1.5 pr-2 flex items-center gap-1.5 text-xs text-fg-secondary hover:bg-surface-hover rounded-md transition-colors cursor-pointer text-left"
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
      const isSelected = activePath === file.path;
      const isFileDirty = drafts[file.path] !== undefined && drafts[file.path] !== file.content;
      const isImg = file.kind === ProjectFileKind.ASSET;

      return (
        <button
          key={file.path}
          type="button"
          onClick={() => openFileInTab(file.path)}
          style={{ paddingLeft: `${24 + depth * 12}px` }}
          className={cn(
            'w-full py-1.5 pr-2 flex items-center justify-between gap-2 text-xs rounded-md transition-colors cursor-pointer text-left',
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
          <span className="flex items-center gap-1.5 shrink-0 text-[10px] font-mono">
            {isFileDirty && <span className="text-warning-text font-semibold">modified</span>}
            {file.isEntryPoint && <span className="text-primary-text font-semibold">entry</span>}
          </span>
        </button>
      );
    });
  };

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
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
          <span aria-hidden="true">·</span>
          <span>Press Ctrl/Cmd+S to save &amp; refresh sandbox</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            leftIcon={<GitBranch className="w-3.5 h-3.5" />}
            onClick={() => setComingSoonAction('github')}
          >
            <span>Push to GitHub</span>
            <Badge variant="neutral" className="ml-1.5">
              Coming soon
            </Badge>
          </Button>

          <Button
            variant="secondary"
            size="sm"
            leftIcon={<Globe className="w-3.5 h-3.5" />}
            onClick={() => setComingSoonAction('deploy')}
          >
            <span>Deploy Hosting</span>
            <Badge variant="neutral" className="ml-1.5">
              Coming soon
            </Badge>
          </Button>

          <Button
            variant="primary"
            size="sm"
            isLoading={exportingZip}
            leftIcon={<Download className="w-3.5 h-3.5" />}
            onClick={async () => {
              setExportingZip(true);
              try {
                const res = await downloadProjectAsZip({
                  projectName,
                  projectSlug,
                  frameworkId,
                  files,
                  dependencies,
                  entryFile,
                });
                toast({
                  title: `Downloaded ${res.fileName}`,
                  description: `Packaged ${res.fileCount} standalone files (${formatBytes(
                    res.sizeBytes
                  )}) including package.json & README.md.`,
                  variant: 'success',
                });
              } catch (err) {
                toast({
                  title: 'ZIP export failed',
                  description:
                    err instanceof Error ? err.message : 'Unable to generate ZIP archive.',
                  variant: 'error',
                });
              } finally {
                setExportingZip(false);
              }
            }}
            disabled={files.length === 0 || exportingZip}
          >
            Download Project ZIP
          </Button>
        </div>
      </div>

      {/* Main Split IDE Container */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left Sidebar: Search + File Tree + Dependencies */}
        <Card padding="sm" className="lg:col-span-4 xl:col-span-3 flex flex-col gap-3 bg-bg-subtle">
          {/* File Search Input */}
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-fg-subtle absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search files or code..."
              aria-label="Search project files and code"
              className="w-full rounded-lg border border-border bg-surface pl-8 pr-7 py-1.5 text-xs text-fg placeholder:text-fg-placeholder focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-fg-subtle hover:text-fg cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Search Results OR Hierarchical Tree */}
          <div className="space-y-1 max-h-[480px] overflow-y-auto pr-1">
            {trimmedSearch ? (
              searchMatches.length > 0 ? (
                searchMatches.map(({ file, lineNumber, snippet }) => (
                  <button
                    key={file.path}
                    type="button"
                    onClick={() => openFileInTab(file.path)}
                    className={cn(
                      'w-full px-2.5 py-2 rounded-md text-left transition-colors cursor-pointer space-y-0.5',
                      activePath === file.path
                        ? 'bg-primary-soft text-primary-text'
                        : 'text-fg-secondary hover:bg-surface-hover'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-mono">
                      <span className="truncate font-medium">{file.path}</span>
                      {lineNumber && (
                        <span className="text-[10px] text-fg-subtle tabular-nums shrink-0">
                          L{lineNumber}
                        </span>
                      )}
                    </div>
                    {snippet && (
                      <p className="text-[11px] font-mono text-fg-muted truncate">{snippet}</p>
                    )}
                  </button>
                ))
              ) : (
                <p className="px-2 py-4 text-xs text-fg-subtle text-center">
                  No matching files or code lines.
                </p>
              )
            ) : (
              renderTreeNodes(tree)
            )}
          </div>

          {dependencyEntries.length > 0 && (
            <div className="pt-3 border-t border-border space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-fg-subtle">
                Dependencies
              </p>
              <div className="space-y-1">
                {dependencyEntries.map(([name, version]) => (
                  <div key={name} className="flex items-center justify-between text-xs font-mono">
                    <span className="text-fg-secondary truncate">{name}</span>
                    <span className="text-fg-subtle tabular-nums">{version}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        {/* Right Pane: Tabs + Action Toolbar + Monaco Editor */}
        <Card padding="none" className="lg:col-span-8 xl:col-span-9 flex flex-col overflow-hidden">
          {/* Open File Tabs */}
          <div className="flex items-center overflow-x-auto border-b border-border bg-bg-subtle">
            {openTabs.map((tabPath) => {
              const tabFile = fileMap.get(tabPath);
              if (!tabFile) return null;
              const isSelected = activePath === tabPath;
              const tabDirty =
                drafts[tabPath] !== undefined && drafts[tabPath] !== tabFile.content;
              return (
                <div
                  key={tabPath}
                  role="tab"
                  aria-selected={isSelected}
                  onClick={() => setActivePath(tabPath)}
                  className={cn(
                    'group inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-mono border-r border-border cursor-pointer whitespace-nowrap shrink-0 transition-colors',
                    isSelected
                      ? 'bg-surface text-fg font-medium border-b-2 border-b-primary -mb-px'
                      : 'text-fg-muted hover:text-fg hover:bg-surface-hover'
                  )}
                >
                  <span>{tabFile.fileName}</span>
                  {tabDirty && (
                    <span className="text-warning-text font-bold text-[11px]" title="Unsaved changes">
                      *
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => closeTab(tabPath, e)}
                    aria-label={`Close ${tabFile.fileName}`}
                    className="p-0.5 rounded text-fg-subtle hover:text-fg hover:bg-surface-hover cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
          </div>

          {activeFile ? (
            <>
              {/* Active File Toolbar */}
              <div className="px-4 py-2 border-b border-border bg-surface flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-fg-muted min-w-0">
                  <span className="font-mono font-medium text-fg truncate">{activeFile.path}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{activeFile.language}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{formatBytes(activeFile.sizeBytes)}</span>
                  {isDirty && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-warning-text font-semibold">Unsaved</span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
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
                      {copied ? 'Copied' : 'Copy Code'}
                    </Button>
                  )}

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => downloadSingleFile(activeFile, activeContent)}
                    leftIcon={<FileDown className="w-3.5 h-3.5" />}
                  >
                    Download File
                  </Button>

                  {!isImageAsset && (
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => void handleSave()}
                      disabled={!isDirty}
                      isLoading={isSaving}
                      leftIcon={<Save className="w-3.5 h-3.5" />}
                    >
                      Save &amp; Refresh
                    </Button>
                  )}
                </div>
              </div>

              {isImageAsset ? (
                <div className="p-8 flex flex-col items-center justify-center gap-4 bg-bg-canvas min-h-[500px]">
                  <img
                    src={activeFile.content}
                    alt={activeFile.fileName}
                    referrerPolicy="no-referrer"
                    className="max-w-full max-h-[360px] rounded-lg border border-border shadow-device"
                  />
                  <p className="text-xs text-fg-muted font-mono">
                    Extracted PNG asset saved in project filesystem ({activeFile.path})
                  </p>
                </div>
              ) : (
                <div className="h-[540px] w-full bg-surface">
                  <Editor
                    key={activeFile.path}
                    height="100%"
                    path={activeFile.path}
                    language={resolveMonacoLanguage(activeFile)}
                    value={activeContent}
                    theme={monacoThemeName}
                    onMount={handleEditorMount}
                    onChange={(val) => {
                      const nextVal = val ?? '';
                      setDrafts((prev) => {
                        if (nextVal === activeFile.content) {
                          const copy = { ...prev };
                          delete copy[activeFile.path];
                          return copy;
                        }
                        return { ...prev, [activeFile.path]: nextVal };
                      });
                    }}
                    options={{
                      fontFamily: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, monospace",
                      fontSize: 13,
                      lineHeight: 20,
                      minimap: { enabled: false },
                      scrollBeyondLastLine: false,
                      smoothScrolling: true,
                      tabSize: 2,
                      wordWrap: 'on',
                      automaticLayout: true,
                      padding: { top: 12, bottom: 12 },
                    }}
                  />
                </div>
              )}
            </>
          ) : (
            <div className="p-12 text-center text-xs text-fg-muted">
              Select a file from the explorer tree to inspect or edit it in Monaco.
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

      {/* Honest Coming Soon Modal for GitHub & Hosting Deploy */}
      <Modal
        open={comingSoonAction !== null}
        onClose={() => setComingSoonAction(null)}
        title={
          comingSoonAction === 'github'
            ? 'GitHub Repository Export — Coming Soon'
            : 'One-Click Hosting Deployment — Coming Soon'
        }
        description="This integration is planned for a future release and is not connected yet."
      >
        <div className="space-y-4 text-xs text-fg-muted leading-relaxed">
          <p>
            {comingSoonAction === 'github'
              ? 'Direct OAuth repository creation and push to GitHub is not yet wired. Nothing was pushed.'
              : 'Automated hosting deployment (Firebase Hosting / Vercel / Netlify) is not yet wired. No live deployment was created.'}
          </p>
          <p className="text-fg-secondary">
            In the meantime, click <strong className="text-fg">Download Project ZIP</strong> to export a complete, standalone project (including source code, styles, decoded assets,{' '}
            <code className="font-mono text-fg">package.json</code>, and{' '}
            <code className="font-mono text-fg">README.md</code>) ready to push or deploy from your own machine.
          </p>
          <div className="flex justify-end pt-1">
            <Button variant="primary" size="sm" onClick={() => setComingSoonAction(null)}>
              Got it
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
