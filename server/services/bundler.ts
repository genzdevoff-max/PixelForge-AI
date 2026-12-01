import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';
import type {
  BuildDiagnostic,
  GoogleFontSpec,
  ProjectFile,
  SandboxBuildResult,
} from '../../src/types/index.ts';
import { buildGoogleFontsLinkTag } from '../gemini/fontHelpers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORKSPACE_NODE_MODULES = path.resolve(__dirname, '../../node_modules');

// Read html2canvas-pro UMD bundle once so isolated sandbox iframes can capture real DOM screenshots hermetically
const HTML2CANVAS_PRO_SCRIPT = (() => {
  try {
    const p = path.join(WORKSPACE_NODE_MODULES, 'html2canvas-pro/dist/html2canvas-pro.min.js');
    if (fs.existsSync(p)) {
      return fs.readFileSync(p, 'utf8').replace(/<\/script>/gi, '<\\/script>');
    }
  } catch (err) {
    console.warn('[PixelForge Bundler] Could not load html2canvas-pro.min.js:', err);
  }
  return '';
})();

const ALLOWED_EXTERNAL_PACKAGES = new Set([
  'react',
  'react-dom',
  'react-dom/client',
  'react/jsx-runtime',
  'react/jsx-dev-runtime',
  'lucide-react',
]);

const SANDBOX_CSP_META = `<meta http-equiv="Content-Security-Policy" content="default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob: https:; img-src * data: blob:; font-src * data:; object-src 'none'; base-uri 'none'; form-action 'none';" />`;

const SANDBOX_TELEMETRY_BRIDGE_SCRIPT = `
${SANDBOX_CSP_META}
<script data-pf-inspector="true">
${HTML2CANVAS_PRO_SCRIPT}
</script>
<script data-pf-inspector="true">
(function() {
  var sent = new Set();
  function emit(kind, message, filePath, line, column) {
    var key = kind + '|' + message + '|' + (filePath || '');
    if (sent.has(key)) return;
    sent.add(key);
    try {
      window.parent.postMessage({
        source: 'pixelforge-sandbox',
        type: 'diagnostic',
        kind: kind,
        message: String(message || 'Unknown error'),
        filePath: filePath || null,
        line: typeof line === 'number' ? line : null,
        column: typeof column === 'number' ? column : null,
        diagnostic: {
          kind: kind,
          severity: 'error',
          message: String(message || 'Unknown error'),
          filePath: filePath || null,
          line: typeof line === 'number' ? line : null,
          column: typeof column === 'number' ? column : null
        }
      }, '*');
    } catch (e) {}
  }

  window.addEventListener('error', function(event) {
    var target = event && event.target;
    if (target && target.tagName === 'IMG') {
      var src = target.getAttribute('src') || '(empty src)';
      emit('broken-image', 'Image failed to load: ' + src, src, null, null);
      return;
    }
    emit(
      'runtime-error',
      (event && event.message) || 'Unhandled runtime error',
      (event && event.filename) || null,
      (event && event.lineno) || null,
      (event && event.colno) || null
    );
  }, true);

  window.addEventListener('unhandledrejection', function(event) {
    var reason = event && event.reason;
    var msg = reason && reason.message ? reason.message : String(reason || 'Unhandled promise rejection');
    emit('runtime-error', msg, null, null, null);
  });

  var origConsoleError = console.error;
  console.error = function() {
    try {
      var parts = Array.prototype.slice.call(arguments).map(function(arg) {
        if (arg instanceof Error) return arg.message;
        if (typeof arg === 'object' && arg !== null) {
          try { return JSON.stringify(arg); } catch (e) { return String(arg); }
        }
        return String(arg);
      });
      emit('console-error', parts.join(' '), null, null, null);
    } catch (e) {}
    if (origConsoleError) {
      return origConsoleError.apply(console, arguments);
    }
  };

  // --- Select Element to Edit Inspector ---
  var inspectEnabled = false;
  var overlayEl = null;
  var labelEl = null;
  var lastHovered = null;

  function ensureOverlay() {
    if (!overlayEl) {
      overlayEl = document.createElement('div');
      overlayEl.setAttribute('data-pf-inspector', 'true');
      overlayEl.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483646;border:2px solid #3B82F6;background:rgba(59,130,246,0.12);border-radius:4px;display:none;transition:all 60ms ease-out;';
      document.documentElement.appendChild(overlayEl);
    }
    if (!labelEl) {
      labelEl = document.createElement('div');
      labelEl.setAttribute('data-pf-inspector', 'true');
      labelEl.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483647;background:#0A0E1A;color:#E2E8F0;border:1px solid #3B82F6;font:600 11px/1.3 ui-monospace,SFMono-Regular,Menlo,monospace;padding:3px 7px;border-radius:4px;display:none;white-space:nowrap;box-shadow:0 4px 12px rgba(0,0,0,0.45);';
      document.documentElement.appendChild(labelEl);
    }
  }

  function hideOverlay() {
    if (overlayEl) overlayEl.style.display = 'none';
    if (labelEl) labelEl.style.display = 'none';
    lastHovered = null;
  }

  function computeSelector(el) {
    if (!el || el.nodeType !== 1) return 'body';
    if (el.id) return '#' + el.id;
    var parts = [];
    var curr = el;
    var depth = 0;
    while (curr && curr.nodeType === 1 && depth < 5) {
      var tag = curr.tagName.toLowerCase();
      if (tag === 'html' || tag === 'body') {
        parts.unshift(tag);
        break;
      }
      var seg = tag;
      if (curr.id) {
        seg = '#' + curr.id;
        parts.unshift(seg);
        break;
      }
      var cls = (typeof curr.className === 'string' ? curr.className : '')
        .trim()
        .split(/\\s+/)
        .filter(function(c) { return c && !c.includes(':') && !c.includes('[') && c.length < 28; })
        .slice(0, 2);
      if (cls.length > 0) {
        seg += '.' + cls.join('.');
      } else if (curr.parentElement) {
        var siblings = Array.prototype.filter.call(curr.parentElement.children, function(c) {
          return c.tagName === curr.tagName;
        });
        if (siblings.length > 1) {
          seg += ':nth-of-type(' + (siblings.indexOf(curr) + 1) + ')';
        }
      }
      parts.unshift(seg);
      curr = curr.parentElement;
      depth++;
    }
    return parts.join(' > ');
  }

  function findSourceHint(el) {
    var curr = el;
    while (curr && curr.nodeType === 1) {
      var hint = curr.getAttribute('data-pf-source');
      if (hint) return hint;
      curr = curr.parentElement;
    }
    return null;
  }

  document.addEventListener('mousemove', function(event) {
    if (!inspectEnabled) return;
    var target = event.target;
    if (!target || target.nodeType !== 1 || target.getAttribute('data-pf-inspector') === 'true') return;
    if (target === lastHovered) return;
    lastHovered = target;
    ensureOverlay();
    var rect = target.getBoundingClientRect();
    overlayEl.style.display = 'block';
    overlayEl.style.left = rect.left + 'px';
    overlayEl.style.top = rect.top + 'px';
    overlayEl.style.width = Math.max(0, rect.width) + 'px';
    overlayEl.style.height = Math.max(0, rect.height) + 'px';

    var hint = findSourceHint(target);
    var tagLabel = target.tagName.toLowerCase();
    labelEl.textContent = hint ? (tagLabel + ' · ' + hint) : computeSelector(target);
    labelEl.style.display = 'block';
    labelEl.style.left = Math.max(6, Math.min(window.innerWidth - 220, rect.left)) + 'px';
    labelEl.style.top = Math.max(6, rect.top > 28 ? rect.top - 26 : rect.bottom + 6) + 'px';
  }, true);

  document.addEventListener('click', function(event) {
    if (!inspectEnabled) return;
    var target = event.target;
    if (!target || target.nodeType !== 1 || target.getAttribute('data-pf-inspector') === 'true') return;
    event.preventDefault();
    event.stopPropagation();

    var rect = target.getBoundingClientRect();
    var cs = window.getComputedStyle(target);
    var rawOuter = (target.outerHTML || '').replace(/\\s+data-pf-source="[^"]*"/g, '');
    if (rawOuter.length > 1800) {
      rawOuter = rawOuter.slice(0, 1800) + '...<!-- truncated -->';
    }
    var textPreview = (target.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 160);

    try {
      window.parent.postMessage({
        source: 'pixelforge-sandbox',
        type: 'element-selected',
        element: {
          selector: computeSelector(target),
          tagName: target.tagName.toLowerCase(),
          outerHtml: rawOuter,
          textPreview: textPreview,
          sourceFileHint: findSourceHint(target),
          computedStyles: {
            color: cs.color,
            backgroundColor: cs.backgroundColor,
            fontFamily: cs.fontFamily,
            fontSize: cs.fontSize,
            fontWeight: cs.fontWeight,
            padding: cs.padding,
            margin: cs.margin,
            borderRadius: cs.borderRadius
          },
          boundingRect: {
            x: Math.round(rect.left),
            y: Math.round(rect.top),
            width: Math.round(rect.width),
            height: Math.round(rect.height)
          }
        }
      }, '*');
    } catch (e) {}
  }, true);

  // Block unsafe javascript: / vbscript: links even if dynamically rendered
  document.addEventListener('click', function(event) {
    var anchor = event.target && event.target.closest ? event.target.closest('a[href]') : null;
    if (!anchor) return;
    var rawHref = (anchor.getAttribute('href') || '').trim().toLowerCase();
    if (rawHref.startsWith('javascript:') || rawHref.startsWith('vbscript:') || rawHref.startsWith('data:text/html')) {
      event.preventDefault();
      event.stopPropagation();
    }
  }, true);

  // --- Host-to-Sandbox Commands (Inspector Toggle + Screenshot Capture) ---
  window.addEventListener('message', function(event) {
    var msg = event && event.data;
    if (!msg || msg.source !== 'pixelforge-host') return;

    if (msg.type === 'set-inspect-mode') {
      inspectEnabled = Boolean(msg.enabled);
      document.documentElement.style.cursor = inspectEnabled ? 'crosshair' : '';
      if (!inspectEnabled) hideOverlay();
      return;
    }

    if (msg.type === 'capture-screenshot') {
      var reqId = msg.requestId;
      var reqWidth = Number(msg.width) || window.innerWidth || 1440;
      var reqHeight = Number(msg.height) || Math.max(document.body.scrollHeight, window.innerHeight, 900);
      var wasInspect = inspectEnabled;
      hideOverlay();

      var doCapture = function() {
        try {
          if (typeof window.html2canvas !== 'function') {
            throw new Error('html2canvas-pro capture runtime is unavailable inside sandbox.');
          }
          var bodyBg = window.getComputedStyle(document.body).backgroundColor;
          var htmlBg = window.getComputedStyle(document.documentElement).backgroundColor;
          var resolvedBg = (bodyBg && bodyBg !== 'rgba(0, 0, 0, 0)' && bodyBg !== 'transparent')
            ? bodyBg
            : (htmlBg && htmlBg !== 'rgba(0, 0, 0, 0)' && htmlBg !== 'transparent')
              ? htmlBg
              : '#ffffff';

          window.html2canvas(document.body, {
            backgroundColor: resolvedBg,
            width: reqWidth,
            height: Math.min(reqHeight, Math.max(document.body.scrollHeight, reqHeight, 600)),
            windowWidth: reqWidth,
            windowHeight: reqHeight,
            scale: 1,
            useCORS: true,
            allowTaint: false,
            logging: false,
            ignoreElements: function(el) {
              return Boolean(el && el.getAttribute && el.getAttribute('data-pf-inspector') === 'true');
            }
          }).then(function(canvas) {
            var dataUrl = canvas.toDataURL('image/png');
            window.parent.postMessage({
              source: 'pixelforge-sandbox',
              type: 'screenshot-captured',
              requestId: reqId,
              dataUrl: dataUrl,
              width: canvas.width,
              height: canvas.height
            }, '*');
            inspectEnabled = wasInspect;
          }).catch(function(err) {
            window.parent.postMessage({
              source: 'pixelforge-sandbox',
              type: 'screenshot-error',
              requestId: reqId,
              error: err && err.message ? err.message : String(err)
            }, '*');
            inspectEnabled = wasInspect;
          });
        } catch (err) {
          window.parent.postMessage({
            source: 'pixelforge-sandbox',
            type: 'screenshot-error',
            requestId: reqId,
            error: err && err.message ? err.message : String(err)
          }, '*');
          inspectEnabled = wasInspect;
        }
      };

      setTimeout(doCapture, 120);
    }
  });

  window.addEventListener('load', function() {
    setTimeout(function() {
      var imgs = document.querySelectorAll('img');
      for (var i = 0; i < imgs.length; i++) {
        var img = imgs[i];
        var src = img.getAttribute('src') || '';
        if (!src || (img.complete && img.naturalWidth === 0)) {
          emit('broken-image', 'Broken or empty image element: ' + (src || '(empty src)'), src || null, null, null);
        }
      }
      try {
        window.parent.postMessage({ source: 'pixelforge-sandbox', type: 'ready' }, '*');
      } catch (e) {}
    }, 250);
  });
})();
</script>
`;

function normalizeVfsPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\/+/, '').replace(/^\.\//, '');
}

function makeDiag(
  idx: number,
  kind: BuildDiagnostic['kind'],
  message: string,
  filePath: string | null = null,
  line: number | null = null,
  column: number | null = null
): BuildDiagnostic {
  return {
    id: `diag_${Date.now()}_${idx}`,
    kind,
    severity: 'error',
    filePath,
    line,
    column,
    message,
  };
}

function escapeScriptClose(code: string): string {
  return code.replace(/<\/script>/gi, '<\\/script>');
}

export function sanitizeGeneratedCss(css: string): string {
  return css
    .replace(/<\/style>/gi, '/* blocked-style-close */')
    .replace(/expression\s*\(/gi, '/* blocked-expression */(')
    .replace(/url\(\s*(['"]?)\s*(?:javascript|vbscript):/gi, 'url($1about:invalid#');
}

export function sanitizeGeneratedHtml(html: string): string {
  return html
    .replace(/<base\b[^>]*>/gi, '')
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?(?:refresh|set-cookie)["']?[^>]*>/gi, '')
    .replace(/<(?:object|embed|applet|iframe)\b[\s\S]*?(?:<\/(?:object|embed|applet|iframe)>|\/>|>)/gi, '')
    .replace(
      /(\b(?:href|src|action|formaction)\s*=\s*["'])\s*(?:javascript|vbscript|data:text\/html)[^"']*(["'])/gi,
      '$1#$2'
    );
}

function buildVfsMap(files: ProjectFile[]): Map<string, ProjectFile> {
  const map = new Map<string, ProjectFile>();
  for (const file of files) {
    map.set(normalizeVfsPath(file.path), file);
  }
  return map;
}

function resolveVfsCandidate(
  vfs: Map<string, ProjectFile>,
  basePath: string
): string | null {
  const normalized = normalizeVfsPath(basePath);
  if (vfs.has(normalized)) return normalized;

  const exts = ['.tsx', '.ts', '.jsx', '.js', '.css', '.json', '.vue'];
  for (const ext of exts) {
    if (vfs.has(normalized + ext)) return normalized + ext;
  }
  for (const ext of ['.tsx', '.ts', '.jsx', '.js']) {
    if (vfs.has(`${normalized}/index${ext}`)) return `${normalized}/index${ext}`;
  }
  return null;
}

function isExternalUrl(ref: string): boolean {
  return (
    ref.startsWith('http://') ||
    ref.startsWith('https://') ||
    ref.startsWith('data:') ||
    ref.startsWith('blob:') ||
    ref.startsWith('//') ||
    ref.startsWith('#')
  );
}

function lookupAssetDataUrl(vfs: Map<string, ProjectFile>, refPath: string): string | null {
  const clean = normalizeVfsPath(refPath.split('?')[0] ?? refPath);
  const candidates = [
    clean,
    `public/${clean}`,
    `src/${clean}`,
    `src/assets/${path.posix.basename(clean)}`,
    `assets/${path.posix.basename(clean)}`,
    `public/assets/${path.posix.basename(clean)}`,
  ];
  for (const cand of candidates) {
    const found = vfs.get(cand);
    if (found && found.content.startsWith('data:image/')) {
      return found.content;
    }
  }
  return null;
}

/**
 * Bundles and validates HTML + CSS + JS or Bootstrap 5 projects.
 */
async function buildStaticHtmlProject(
  files: ProjectFile[],
  frameworkId: string,
  entryFile: string,
  googleFonts: Array<string | GoogleFontSpec>
): Promise<SandboxBuildResult> {
  const vfs = buildVfsMap(files);
  const diagnostics: BuildDiagnostic[] = [];
  const normalizedEntry = normalizeVfsPath(entryFile || 'index.html');
  const htmlFile = vfs.get(normalizedEntry) ?? vfs.get('index.html');

  if (!htmlFile) {
    diagnostics.push(
      makeDiag(0, 'missing-import', `Entry HTML file "${normalizedEntry}" was not found in project files.`, normalizedEntry)
    );
    return {
      success: false,
      frameworkId,
      entryFile: normalizedEntry,
      previewHtml: null,
      previewMode: frameworkId === 'bootstrap-html' ? 'compatible' : 'full',
      previewNotice: null,
      diagnostics,
      builtAt: new Date().toISOString(),
    };
  }

  let html = htmlFile.content;
  const htmlDir = path.posix.dirname(htmlFile.path);
  const resolveRel = (rawRef: string) => {
    const clean = rawRef.split('?')[0] ?? rawRef;
    if (clean.startsWith('/')) return normalizeVfsPath(clean);
    return normalizeVfsPath(htmlDir === '.' ? clean : path.posix.join(htmlDir, clean));
  };

  // Validate & inline local <link rel="stylesheet" href="...">
  const linkRegex = /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi;
  const linkMatches = Array.from(html.matchAll(linkRegex));
  for (const match of linkMatches) {
    const fullTag = match[0];
    const href = match[1];
    if (!href || isExternalUrl(href)) continue;

    const targetPath = resolveRel(href);
    const cssFile = vfs.get(targetPath);
    if (!cssFile) {
      diagnostics.push(
        makeDiag(
          diagnostics.length,
          'missing-import',
          `Stylesheet "${href}" referenced in ${htmlFile.path} does not exist in project files.`,
          htmlFile.path
        )
      );
      continue;
    }
    html = html.replace(
      fullTag,
      `<style data-vfs="${targetPath}">\n${sanitizeGeneratedCss(cssFile.content)}\n</style>`
    );
  }

  // Validate syntax & inline local <script src="...">
  const scriptRegex = /<script\b[^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi;
  const scriptMatches = Array.from(html.matchAll(scriptRegex));
  for (const match of scriptMatches) {
    const fullTag = match[0];
    const src = match[1];
    if (!src || isExternalUrl(src)) continue;

    const targetPath = resolveRel(src);
    const jsFile = vfs.get(targetPath);
    if (!jsFile) {
      diagnostics.push(
        makeDiag(
          diagnostics.length,
          'missing-import',
          `Script "${src}" referenced in ${htmlFile.path} does not exist in project files.`,
          htmlFile.path
        )
      );
      continue;
    }

    // Syntax-check JS with esbuild
    try {
      await esbuild.transform(jsFile.content, { loader: 'js', sourcefile: jsFile.path });
    } catch (err) {
      const esbErr = err as { errors?: esbuild.Message[] };
      if (esbErr.errors && esbErr.errors.length > 0) {
        for (const e of esbErr.errors) {
          diagnostics.push(
            makeDiag(
              diagnostics.length,
              'compile-error',
              e.text,
              jsFile.path,
              e.location?.line ?? null,
              e.location?.column ?? null
            )
          );
        }
      } else {
        diagnostics.push(
          makeDiag(
            diagnostics.length,
            'compile-error',
            err instanceof Error ? err.message : 'JavaScript syntax error.',
            jsFile.path
          )
        );
      }
      continue;
    }

    html = html.replace(
      fullTag,
      `<script data-vfs="${targetPath}">\n${escapeScriptClose(jsFile.content)}\n</script>`
    );
  }

  // Validate & inline local <img src="...">
  const imgRegex = /(<img\b[^>]*\bsrc=["'])([^"']+)(["'][^>]*>)/gi;
  html = html.replace(imgRegex, (full, prefix: string, src: string, suffix: string) => {
    if (!src || isExternalUrl(src)) return full;
    const dataUrl = lookupAssetDataUrl(vfs, resolveRel(src)) ?? lookupAssetDataUrl(vfs, src);
    if (!dataUrl) {
      diagnostics.push(
        makeDiag(
          diagnostics.length,
          'broken-image',
          `Image path "${src}" referenced in ${htmlFile.path} was not found in project assets.`,
          htmlFile.path
        )
      );
      return full;
    }
    return `${prefix}${dataUrl}${suffix}`;
  });

  // Ensure Bootstrap CSS CDN if bootstrap-html and not already included
  const bootstrapCdn =
    frameworkId === 'bootstrap-html' && !html.includes('bootstrap')
      ? '<link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet" />'
      : '';

  // Multi-page static HTML sandbox navigation helper when sibling .html files exist
  const extraHtmlPages: Record<string, string> = {};
  for (const sibling of files) {
    if (!sibling.path.endsWith('.html') || sibling.path === htmlFile.path) continue;
    let bodyContent = sibling.content;
    const bodyMatch = sibling.content.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    if (bodyMatch && bodyMatch[1]) bodyContent = bodyMatch[1];
    bodyContent = bodyContent.replace(
      /(<img\b[^>]*\bsrc=["'])([^"']+)(["'][^>]*>)/gi,
      (full, prefix: string, src: string, suffix: string) => {
        if (!src || isExternalUrl(src)) return full;
        const dataUrl = lookupAssetDataUrl(vfs, resolveRel(src)) ?? lookupAssetDataUrl(vfs, src);
        return dataUrl ? `${prefix}${dataUrl}${suffix}` : full;
      }
    );
    const slug = sibling.path.replace(/\.html$/i, '').replace(/^\/+/, '');
    const safeBodyContent = sanitizeGeneratedHtml(bodyContent);
    extraHtmlPages[sibling.path] = safeBodyContent;
    extraHtmlPages[`/${slug}`] = safeBodyContent;
    extraHtmlPages[slug] = safeBodyContent;
  }

  const multiPageScript =
    Object.keys(extraHtmlPages).length > 0
      ? `<script data-pf-inspector="true">
(function() {
  var pages = ${escapeScriptClose(JSON.stringify(extraHtmlPages))};
  var homeBody = null;
  window.addEventListener('DOMContentLoaded', function() {
    homeBody = document.body.innerHTML;
    document.addEventListener('click', function(ev) {
      var a = ev.target && ev.target.closest ? ev.target.closest('a[href]') : null;
      if (!a) return;
      var href = (a.getAttribute('href') || '').trim();
      if (!href || href.startsWith('#') || href.startsWith('http') || href.startsWith('mailto:')) return;
      var clean = href.replace(/^\\.\\//, '');
      if (clean === 'index.html' || clean === '/' || clean === 'home.html') {
        ev.preventDefault();
        if (homeBody !== null) {
          document.body.innerHTML = homeBody;
          window.scrollTo(0, 0);
        }
        return;
      }
      if (pages[clean] || pages['/' + clean.replace(/\\.html$/i, '')]) {
        ev.preventDefault();
        document.body.innerHTML = pages[clean] || pages['/' + clean.replace(/\\.html$/i, '')];
        window.scrollTo(0, 0);
      }
    });
  });
})();
</script>`
      : '';

  // Sanitize AI-generated static HTML before injecting sandbox bridge
  html = sanitizeGeneratedHtml(html);

  // Inject Google Fonts <link> if not already loaded by the generated HTML
  const staticFontLink = html.includes('fonts.googleapis.com')
    ? ''
    : buildGoogleFontsLinkTag(googleFonts);

  // Inject sandbox telemetry bridge + fonts + CSP at top of <head>
  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(
      /<head[^>]*>/i,
      (m) => `${m}\n${SANDBOX_TELEMETRY_BRIDGE_SCRIPT}\n${staticFontLink}\n${multiPageScript}\n${bootstrapCdn}`
    );
  } else {
    html = `<!doctype html><html><head><meta charset="UTF-8" />${SANDBOX_TELEMETRY_BRIDGE_SCRIPT}${staticFontLink}${multiPageScript}${bootstrapCdn}</head><body>${html}</body></html>`;
  }

  return {
    success: diagnostics.length === 0,
    frameworkId,
    entryFile: htmlFile.path,
    previewHtml: diagnostics.length === 0 ? html : null,
    previewMode: frameworkId === 'bootstrap-html' ? 'compatible' : 'full',
    previewNotice:
      frameworkId === 'bootstrap-html'
        ? 'Bootstrap 5 preview loads Bootstrap stylesheet alongside your local styles/ and scripts/ inside an isolated sandbox.'
        : null,
    diagnostics,
    builtAt: new Date().toISOString(),
  };
}

/**
 * Bundles and validates React + Tailwind, React + CSS, and Next.js + Tailwind projects
 * using server-side esbuild virtual filesystem resolution against real node_modules.
 */
async function buildReactFamilyProject(
  files: ProjectFile[],
  frameworkId: string,
  entryFile: string,
  googleFonts: Array<string | GoogleFontSpec>
): Promise<SandboxBuildResult> {
  const vfs = buildVfsMap(files);
  const diagnostics: BuildDiagnostic[] = [];
  const isNextJs = frameworkId === 'nextjs-app-router';
  const usesTailwind = frameworkId === 'react-tailwind-ts' || isNextJs;

  const normalizedEntry = normalizeVfsPath(entryFile || (isNextJs ? 'app/page.tsx' : 'src/App.tsx'));
  const entryTarget =
    resolveVfsCandidate(vfs, normalizedEntry) ??
    resolveVfsCandidate(vfs, isNextJs ? 'app/page.tsx' : 'src/App.tsx') ??
    resolveVfsCandidate(vfs, 'src/main.tsx');

  if (!entryTarget) {
    diagnostics.push(
      makeDiag(
        0,
        'missing-import',
        `Entry file "${normalizedEntry}" not found in generated project files.`,
        normalizedEntry
      )
    );
    return {
      success: false,
      frameworkId,
      entryFile: normalizedEntry,
      previewHtml: null,
      previewMode: isNextJs ? 'compatible' : 'full',
      previewNotice: isNextJs
        ? 'Next.js App Router preview renders app/page.tsx in a client-side React sandbox with shimmed next/link and next/image.'
        : null,
      diagnostics,
      builtAt: new Date().toISOString(),
    };
  }

  // Gather all CSS files from VFS so custom tokens/styles always apply
  const collectedCss: string[] = [];
  for (const file of files) {
    if (file.path.endsWith('.css')) {
      // Strip @import "tailwindcss"; since Tailwind runtime CDN provides utility classes in sandbox
      const sanitized = sanitizeGeneratedCss(
        file.content.replace(/@import\s+["']tailwindcss["']\s*;/g, '')
      );
      collectedCss.push(`/* ${file.path} */\n${sanitized}`);
    }
  }

  // Also check literal string image paths in TSX files that reference local assets
  for (const file of files) {
    if (!/\.(tsx|jsx|ts|js)$/.test(file.path)) continue;
    const literalImgMatches = Array.from(
      file.content.matchAll(/<img\b[^>]*\bsrc=["']([^"'{]+)["']/gi)
    );
    for (const m of literalImgMatches) {
      const src = m[1];
      if (!src || isExternalUrl(src)) continue;
      if (!lookupAssetDataUrl(vfs, src)) {
        diagnostics.push(
          makeDiag(
            diagnostics.length,
            'broken-image',
            `Image src "${src}" in ${file.path} does not match any saved project asset.`,
            file.path
          )
        );
      }
    }
  }

  const virtualEntryCode =
    entryTarget.endsWith('main.tsx') || entryTarget.endsWith('main.jsx')
      ? `import "./${entryTarget}";`
      : `
import React from "react";
import { createRoot } from "react-dom/client";
import * as EntryModule from "./${entryTarget}";

const RootComponent = EntryModule.default || EntryModule.App || EntryModule.Page || Object.values(EntryModule).find((v) => typeof v === "function");
const container = document.getElementById("root");
if (container && RootComponent) {
  createRoot(container).render(React.createElement(RootComponent));
} else if (container) {
  throw new Error("Could not find a default or component export in ${entryTarget}.");
}
`;

  const vfsPlugin: esbuild.Plugin = {
    name: 'pixelforge-vfs',
    setup(build) {
      build.onResolve({ filter: /^__pf_sandbox_entry__$/ }, () => ({
        path: '__pf_sandbox_entry__',
        namespace: 'pf-entry',
      }));

      // Next.js sandbox shims
      build.onResolve({ filter: /^next\/(link|image|navigation|head|font\/.*)$/ }, (args) => ({
        path: args.path,
        namespace: 'pf-next-shim',
      }));

      build.onLoad({ filter: /.*/, namespace: 'pf-next-shim' }, (args) => {
        if (args.path === 'next/link') {
          return {
            loader: 'tsx',
            resolveDir: WORKSPACE_NODE_MODULES,
            contents: `import React from "react";
export default function Link({ href, children, ...rest }: any) {
  return <a href={typeof href === "string" ? href : "#"} onClick={(e) => { if (!href || String(href).startsWith("/")) e.preventDefault(); }} {...rest}>{children}</a>;
}`,
          };
        }
        if (args.path === 'next/image') {
          return {
            loader: 'tsx',
            resolveDir: WORKSPACE_NODE_MODULES,
            contents: `import React from "react";
export default function Image({ src, alt, width, height, fill, priority, ...rest }: any) {
  const resolved = typeof src === "string" ? src : (src && src.src) || "";
  return <img src={resolved} alt={alt || ""} width={fill ? undefined : width} height={fill ? undefined : height} {...rest} />;
}`,
          };
        }
        if (args.path === 'next/navigation') {
          return {
            loader: 'ts',
            resolveDir: WORKSPACE_NODE_MODULES,
            contents: `export const useRouter = () => ({ push: () => {}, replace: () => {}, back: () => {} });
export const usePathname = () => "/";
export const useSearchParams = () => new URLSearchParams();`,
          };
        }
        return {
          loader: 'ts',
          resolveDir: WORKSPACE_NODE_MODULES,
          contents: `export default function Shim() { return null; }`,
        };
      });

      // Local relative or @/ imports inside VFS (ignore node_modules 'file' namespace!)
      build.onResolve({ filter: /^(\.\.?\/|@\/)/ }, (args) => {
        if (args.namespace !== 'pf-vfs' && args.namespace !== 'pf-entry') {
          return null;
        }
        let target: string;
        if (args.path.startsWith('@/')) {
          const stripped = args.path.slice(2);
          target = resolveVfsCandidate(vfs, stripped) ?? resolveVfsCandidate(vfs, `src/${stripped}`) ?? stripped;
        } else {
          const importerDir =
            args.importer && args.importer !== '__pf_sandbox_entry__'
              ? path.posix.dirname(normalizeVfsPath(args.importer))
              : '.';
          const joined =
            importerDir === '.' ? args.path : path.posix.join(importerDir, args.path);
          target = normalizeVfsPath(joined);
        }

        const resolved = resolveVfsCandidate(vfs, target);
        if (resolved) {
          if (resolved.endsWith('.css')) {
            return { path: resolved, namespace: 'pf-css' };
          }
          if (/\.(png|jpe?g|webp|svg|gif)$/i.test(resolved)) {
            return { path: resolved, namespace: 'pf-asset' };
          }
          return { path: resolved, namespace: 'pf-vfs' };
        }

        // Check if it's an asset stored under assets/ or public/assets/
        const assetData = lookupAssetDataUrl(vfs, target);
        if (assetData) {
          return { path: target, namespace: 'pf-asset' };
        }

        return {
          errors: [
            {
              text: `Missing local import "${args.path}" (resolved to "${target}")`,
            },
          ],
        };
      });

      // Bare npm packages: allow only vetted packages from generated code; allow node_modules sub-deps
      build.onResolve({ filter: /^[^./]/ }, (args) => {
        if (args.path === '__pf_sandbox_entry__') return null;
        if (
          args.namespace !== 'pf-vfs' &&
          args.namespace !== 'pf-entry' &&
          args.namespace !== 'pf-next-shim'
        ) {
          return null;
        }
        if (ALLOWED_EXTERNAL_PACKAGES.has(args.path)) {
          return null; // Let esbuild resolve from WORKSPACE_NODE_MODULES
        }
        return {
          errors: [
            {
              text: `Unsupported or missing external dependency "${args.path}". Allowed sandbox packages: react, react-dom, lucide-react.`,
            },
          ],
        };
      });

      build.onLoad({ filter: /.*/, namespace: 'pf-entry' }, () => ({
        contents: virtualEntryCode,
        loader: 'tsx',
        resolveDir: WORKSPACE_NODE_MODULES,
      }));

      build.onLoad({ filter: /.*/, namespace: 'pf-css' }, () => ({
        contents: '',
        loader: 'js',
      }));

      build.onLoad({ filter: /.*/, namespace: 'pf-asset' }, (args) => {
        const file = vfs.get(args.path);
        const dataUrl = file?.content || lookupAssetDataUrl(vfs, args.path) || '';
        return {
          contents: `export default ${JSON.stringify(dataUrl)};`,
          loader: 'js',
        };
      });

      build.onLoad({ filter: /.*/, namespace: 'pf-vfs' }, (args) => {
        const file = vfs.get(args.path);
        if (!file) {
          return {
            errors: [{ text: `Virtual file not found: ${args.path}` }],
          };
        }

        // Rewrite literal local asset src="/assets/..." or src="assets/..." to real cropped data URLs
        let contents = file.content;
        contents = contents.replace(
          /(\bsrc\s*=\s*["'])([^"'{]+)(["'])/gi,
          (full, pre: string, src: string, post: string) => {
            if (!src || isExternalUrl(src)) return full;
            const dataUrl = lookupAssetDataUrl(vfs, src);
            return dataUrl ? `${pre}${dataUrl}${post}` : full;
          }
        );

        const ext = path.posix.extname(args.path).toLowerCase();
        // Annotate primary semantic JSX containers with source file hints for Select-Element-to-Edit inspector
        if (ext === '.tsx' || ext === '.jsx') {
          const safePath = args.path.replace(/"/g, '');
          contents = contents.replace(
            /<(header|nav|main|section|article|aside|footer|form)(\s+[^>]*?)?(\/?)>/g,
            (match, tag: string, attrs: string | undefined, selfClose: string) => {
              const attrStr = attrs ?? '';
              if (attrStr.includes('data-pf-source=')) return match;
              return `<${tag} data-pf-source="${safePath}"${attrStr}${selfClose}>`;
            }
          );
        }
        const loader: esbuild.Loader =
          ext === '.tsx'
            ? 'tsx'
            : ext === '.ts'
            ? 'ts'
            : ext === '.jsx'
            ? 'jsx'
            : ext === '.json'
            ? 'json'
            : 'js';

        return {
          contents,
          loader,
          resolveDir: WORKSPACE_NODE_MODULES,
        };
      });
    },
  };

  let bundledJs = '';
  try {
    const result = await esbuild.build({
      entryPoints: ['__pf_sandbox_entry__'],
      bundle: true,
      write: false,
      format: 'iife',
      platform: 'browser',
      target: ['es2020'],
      jsx: 'automatic',
      nodePaths: [WORKSPACE_NODE_MODULES],
      plugins: [vfsPlugin],
      logLevel: 'silent',
    });

    bundledJs = result.outputFiles[0]?.text ?? '';
  } catch (err) {
    const esbErr = err as { errors?: esbuild.Message[] };
    if (esbErr.errors && esbErr.errors.length > 0) {
      for (const e of esbErr.errors) {
        const filePath = e.location?.file
          ? e.location.file.replace(/^pf-vfs:/, '')
          : null;
        const kind: BuildDiagnostic['kind'] =
          e.text.includes('Missing local import') ||
          e.text.includes('Could not resolve') ||
          e.text.includes('Unsupported or missing external dependency')
            ? 'missing-import'
            : 'compile-error';
        diagnostics.push(
          makeDiag(
            diagnostics.length,
            kind,
            e.text,
            filePath,
            e.location?.line ?? null,
            e.location?.column ?? null
          )
        );
      }
    } else {
      diagnostics.push(
        makeDiag(
          diagnostics.length,
          'compile-error',
          err instanceof Error ? err.message : 'Bundling failed.'
        )
      );
    }
  }

  if (diagnostics.length > 0) {
    return {
      success: false,
      frameworkId,
      entryFile: entryTarget,
      previewHtml: null,
      previewMode: isNextJs ? 'compatible' : 'full',
      previewNotice: isNextJs
        ? 'Live preview renders app/page.tsx in a client-side React sandbox with shimmed next/link and next/image. Exported ZIP preserves the Next.js App Router structure.'
        : null,
      diagnostics,
      builtAt: new Date().toISOString(),
    };
  }

  const fontLink = buildGoogleFontsLinkTag(googleFonts);
  const tailwindTag = usesTailwind
    ? '<script src="https://cdn.tailwindcss.com"></script>'
    : '';

  const previewHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PixelForge Sandbox Preview</title>
  ${SANDBOX_TELEMETRY_BRIDGE_SCRIPT}
  ${fontLink}
  ${tailwindTag}
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; min-height: 100%; }
    ${collectedCss.join('\n\n')}
  </style>
</head>
<body>
  <div id="root"></div>
  <script>
${escapeScriptClose(bundledJs)}
  </script>
</body>
</html>`;

  return {
    success: true,
    frameworkId,
    entryFile: entryTarget,
    previewHtml,
    previewMode: isNextJs ? 'compatible' : 'full',
    previewNotice: isNextJs
      ? 'Live preview renders app/page.tsx in a client-side React sandbox with shimmed next/link and next/image. Exported ZIP preserves the standard Next.js App Router structure.'
      : null,
    diagnostics: [],
    builtAt: new Date().toISOString(),
  };
}

/**
 * Validates Vue 3 SFC files and creates a sandbox-compatible preview using Vue 3 browser runtime
 * (with clear compatibility notice while preserving native .vue files for export).
 */
async function buildVueProject(
  files: ProjectFile[],
  frameworkId: string,
  entryFile: string,
  googleFonts: Array<string | GoogleFontSpec>
): Promise<SandboxBuildResult> {
  const vfs = buildVfsMap(files);
  const diagnostics: BuildDiagnostic[] = [];
  const normalizedEntry = normalizeVfsPath(entryFile || 'src/App.vue');
  const appVue = vfs.get(normalizedEntry) ?? vfs.get('src/App.vue');

  if (!appVue) {
    diagnostics.push(
      makeDiag(0, 'missing-import', `Entry Vue file "${normalizedEntry}" not found.`, normalizedEntry)
    );
    return {
      success: false,
      frameworkId,
      entryFile: normalizedEntry,
      previewHtml: null,
      previewMode: 'compatible',
      previewNotice:
        'Vue.js live preview uses a sandbox-compatible template renderer. Full .vue files are preserved for inspection and ZIP export.',
      diagnostics,
      builtAt: new Date().toISOString(),
    };
  }

  const collectedStyles: string[] = [];
  for (const file of files) {
    if (file.path.endsWith('.css')) {
      collectedStyles.push(
        sanitizeGeneratedCss(file.content.replace(/@import\s+["']tailwindcss["']\s*;/g, ''))
      );
    } else if (file.path.endsWith('.vue')) {
      const styleMatches = Array.from(file.content.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi));
      for (const sm of styleMatches) {
        collectedStyles.push(sanitizeGeneratedCss(sm[1] ?? ''));
      }

      const scriptMatch = file.content.match(/<script[^>]*>([\s\S]*?)<\/script>/i);
      if (scriptMatch && scriptMatch[1]) {
        try {
          await esbuild.transform(scriptMatch[1], { loader: 'ts', sourcefile: file.path });
        } catch (err) {
          const esbErr = err as { errors?: esbuild.Message[] };
          const first = esbErr.errors?.[0];
          diagnostics.push(
            makeDiag(
              diagnostics.length,
              'compile-error',
              first?.text ?? (err instanceof Error ? err.message : 'Vue script syntax error'),
              file.path,
              first?.location?.line ?? null,
              first?.location?.column ?? null
            )
          );
        }
      }
    }
  }

  const templateMatch = appVue.content.match(/<template[^>]*>([\s\S]*?)<\/template>/i);
  if (!templateMatch) {
    diagnostics.push(
      makeDiag(
        diagnostics.length,
        'compile-error',
        `${appVue.path} is missing a <template> block.`,
        appVue.path
      )
    );
  }

  if (diagnostics.length > 0) {
    return {
      success: false,
      frameworkId,
      entryFile: appVue.path,
      previewHtml: null,
      previewMode: 'compatible',
      previewNotice:
        'Vue.js live preview uses a sandbox-compatible template renderer. Full .vue files are preserved for inspection and ZIP export.',
      diagnostics,
      builtAt: new Date().toISOString(),
    };
  }

  let templateHtml = sanitizeGeneratedHtml(templateMatch?.[1] ?? '');
  // Replace local asset paths with real cropped data URLs
  templateHtml = templateHtml.replace(
    /(<img\b[^>]*\bsrc=["'])([^"']+)(["'][^>]*>)/gi,
    (full, pre: string, src: string, post: string) => {
      if (!src || isExternalUrl(src)) return full;
      const dataUrl = lookupAssetDataUrl(vfs, src);
      return dataUrl ? `${pre}${dataUrl}${post}` : full;
    }
  );

  const fontLink = buildGoogleFontsLinkTag(googleFonts);
  const previewHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>PixelForge Vue Sandbox Preview</title>
  ${SANDBOX_TELEMETRY_BRIDGE_SCRIPT}
  ${fontLink}
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    html, body { margin: 0; padding: 0; min-height: 100%; }
    ${collectedStyles.join('\n\n')}
  </style>
</head>
<body>
  <div id="app">${templateHtml}</div>
</body>
</html>`;

  return {
    success: true,
    frameworkId,
    entryFile: appVue.path,
    previewHtml,
    previewMode: 'compatible',
    previewNotice:
      'Live preview renders src/App.vue in sandbox-compatibility mode (dynamic Vue SFC child imports/directives may be simplified in preview). Full Vue 3 single-file components are preserved in the file explorer and ZIP export.',
    diagnostics: [],
    builtAt: new Date().toISOString(),
  };
}

export async function buildAndValidateProject(params: {
  files: ProjectFile[];
  frameworkId: string;
  entryFile: string;
  googleFonts?: Array<string | GoogleFontSpec>;
}): Promise<SandboxBuildResult> {
  const { files, frameworkId, entryFile, googleFonts = [] } = params;

  if (frameworkId === 'html-tailwind' || frameworkId === 'bootstrap-html') {
    return buildStaticHtmlProject(files, frameworkId, entryFile, googleFonts);
  }

  if (frameworkId === 'vue-tailwind') {
    return buildVueProject(files, frameworkId, entryFile, googleFonts);
  }

  return buildReactFamilyProject(files, frameworkId, entryFile, googleFonts);
}
