import React from 'react';
import { KeyRound, RefreshCw, Server, Terminal } from 'lucide-react';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle } from '../ui';

export interface ApiKeySetupNoticeProps {
  model: string;
  onRecheck: () => void;
  checking?: boolean;
}

export function ApiKeySetupNotice({
  model,
  onRecheck,
  checking = false,
}: ApiKeySetupNoticeProps) {
  return (
    <Card className="border-warning-soft-border bg-surface" padding="lg">
      <CardHeader>
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-warning-soft border border-warning-soft-border text-warning-text">
            <KeyRound className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <p className="text-xs font-semibold text-warning-text">Server Configuration Required</p>
            <CardTitle className="mt-0.5 text-lg">
              GEMINI_API_KEY is not configured on the server
            </CardTitle>
            <CardDescription className="mt-1">
              PixelForge AI executes all Gemini multimodal calls strictly server-side via{' '}
              <span className="font-mono text-fg-secondary">POST /api/analyze</span>. No mock
              responses are substituted when the server key is absent.
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-lg border border-border bg-bg-subtle p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-fg">
              <Server className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
              <span>Option 1: Hosted Environment Secrets</span>
            </div>
            <ol className="text-xs text-fg-muted space-y-1.5 list-decimal list-inside leading-relaxed">
              <li>
                Open the <strong className="text-fg">Settings &gt; Secrets</strong> panel in
                your workspace.
              </li>
              <li>
                Add a secret named <span className="font-mono text-fg">GEMINI_API_KEY</span>{' '}
                with your Gemini API key.
              </li>
              <li>Restart the server or click Recheck below.</li>
            </ol>
          </div>

          <div className="rounded-lg border border-border bg-bg-subtle p-4 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-fg">
              <Terminal className="w-3.5 h-3.5 text-accent" aria-hidden="true" />
              <span>Option 2: Local Development (.env)</span>
            </div>
            <p className="text-xs text-fg-muted leading-relaxed">
              Create a <span className="font-mono text-fg">.env</span> file at the project
              root (never committed to git) with:
            </p>
            <pre className="rounded-md bg-bg-canvas border border-border px-3 py-2 font-mono text-[11px] text-fg-secondary overflow-x-auto">
{`GEMINI_API_KEY="your_key_here"
GEMINI_MODEL="${model}"`}
            </pre>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
          <p className="text-xs text-fg-muted">
            Active server model setting:{' '}
            <span className="font-mono font-medium text-fg">{model}</span>
          </p>
          <Button
            variant="secondary"
            size="sm"
            isLoading={checking}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" />}
            onClick={onRecheck}
          >
            Recheck Server Configuration
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
