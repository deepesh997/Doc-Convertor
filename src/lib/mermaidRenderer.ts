import mermaid from 'mermaid';

// Initialize mermaid with clean theme settings and pure SVG vector text output
let isInitialized = false;

export function initMermaid() {
  if (isInitialized) return;
  try {
    mermaid.initialize({
      startOnLoad: false,
      theme: 'default',
      htmlLabels: false, // Force pure SVG text globally across all diagram types
      themeVariables: {
        primaryColor: '#EFF6FF',
        primaryTextColor: '#1E3A8A',
        primaryBorderColor: '#3B82F6',
        lineColor: '#64748B',
        secondaryColor: '#F8FAFC',
        tertiaryColor: '#FFFFFF',
        actorBkg: '#EFF6FF',
        actorBorder: '#3B82F6',
        actorTextColor: '#1E3A8A',
        actorLineColor: '#64748B',
        signalColor: '#1E293B',
        signalTextColor: '#1E293B',
        labelBoxBkgColor: '#F8FAFC',
        labelBoxBorderColor: '#CBD5E1',
        labelTextColor: '#1E3A8A',
        loopTextColor: '#1E3A8A',
        noteBkgColor: '#FEFCE8',
        noteTextColor: '#713F12',
        noteBorderColor: '#FDE047',
        fontFamily: 'Inter, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
        fontSize: '13px',
      },
      securityLevel: 'loose',
      flowchart: {
        curve: 'basis',
        htmlLabels: false, // Pure SVG text for reliable canvas rasterization and PDF/DOCX image export
        padding: 15,
        useMaxWidth: false,
      },
      sequence: {
        useMaxWidth: false,
        wrap: true,
        width: 185,
        height: 52,
        boxMargin: 10,
        boxTextMargin: 6,
        noteMargin: 10,
        messageMargin: 36,
        mirrorActors: true,
        actorMargin: 60,
        diagramMarginX: 25,
        diagramMarginY: 15,
      },
      gantt: {
        useMaxWidth: false,
      },
      journey: {
        useMaxWidth: false,
      },
    });
    isInitialized = true;
  } catch (err) {
    console.warn('Failed to initialize mermaid:', err);
  }
}

/**
 * Detects running header/footer/page-break artifact lines from paginated PDFs or Word docs
 */
export function isPageArtifactLine(line: string): boolean {
  const t = line.trim();
  if (!t) return false;
  if (/^All rights reserved\.\s*Tayana Academy/i.test(t)) return true;
  if (/^All rights reserved\.?$/i.test(t)) return true;
  if (/^Page\s+\d+\s+of\s+\d+$/i.test(t)) return true;
  if (/^Tayana Academy\s*[|•]\s*tayanaacademy\.com$/i.test(t)) return true;
  if (/^(?:🎓\s*)?Tayana Academy$/i.test(t)) return true;
  if (/^https?:\/\/(?:www\.)?tayanaacademy\.com\/?$/i.test(t)) return true;
  return false;
}

/**
 * Checks if a line is a valid statement inside a Mermaid sequenceDiagram
 */
function isSequenceStatementLine(line: string): boolean {
  const t = line.trim();
  if (!t) return false;
  if (t.startsWith('%%')) return true;
  if (
    /^(?:autonumber|participant|actor|create|destroy|box|end|Note|loop|alt|else|opt|par|par_over|and|critical|option|break|rect|activate|deactivate|title|links|link|properties|details|accTitle|accDescr)\b/i.test(
      t
    )
  ) {
    return true;
  }
  // Sequence diagram arrows: ->>, -->>, ->, -->, -x, --x, -), --), <<->>, <<-->>
  if (/[^\s]+\s*(?:<<->>|<<-->>|->>|-->>|->|-->|-x|--x|-\)|--\))\s*[+-]?[^\s]+/.test(t)) {
    return true;
  }
  return false;
}

/**
 * Checks if a line is a valid statement inside a Mermaid flowchart / graph
 */
function isFlowchartStatementLine(line: string): boolean {
  const t = line.trim();
  if (!t) return false;
  if (t.startsWith('%%')) return true;
  if (/^(?:subgraph|end|style|classDef|class|click|linkStyle|direction)\b/i.test(t)) {
    return true;
  }
  if (/-->|---|-\.-|==>|--o|--x|<-->/.test(t)) {
    return true;
  }
  if (/^[A-Za-z0-9_]+\s*[\[\(\{>]/.test(t)) {
    return true;
  }
  return false;
}

/**
 * Sanitizes Mermaid diagram source code so that special characters (such as `;` or `#`
 * inside sequenceDiagram messages/notes, unquoted parentheses/quotes in flowchart labels,
 * or running header/footer page-break artifacts from PDFs) never cause syntax errors.
 */
export function sanitizeMermaidCode(rawCode: string): string {
  if (!rawCode) return '';
  let lines = rawCode.replace(/\r\n/g, '\n').split('\n');

  // 1. Strip running header/footer/page-break artifacts injected by PDF/DOCX pagination
  lines = lines.filter((line) => {
    const t = line.trim();
    if (!t) return true;
    if (isPageArtifactLine(t)) return false;
    if (/^---+$/.test(t)) return false;
    return true;
  });

  const joined = lines.join('\n').trim();
  const isSequence = /^\s*sequenceDiagram\b/m.test(joined);
  const isFlowchart = /^\s*(?:flowchart|graph)\b/m.test(joined);

  if (isSequence) {
    lines = lines.map((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('%%') || /^sequenceDiagram\b/.test(trimmed)) {
        return line;
      }

      // Handle participant / actor aliases: participant X as Alias
      const partMatch = line.match(/^(\s*(?:participant|actor)\s+[^\s]+?\s+as\s+)(.+)$/i);
      if (partMatch) {
        const prefix = partMatch[1];
        let alias = partMatch[2].trim();
        if (
          (alias.startsWith('"') && alias.endsWith('"')) ||
          (alias.startsWith("'") && alias.endsWith("'"))
        ) {
          alias = alias.slice(1, -1);
        }
        alias = alias
          .replace(/#(?![a-zA-Z0-9]+;)/g, '#35;')
          .replace(/;/g, '#59;')
          .replace(/:/g, '#58;')
          .replace(/,/g, '#44;')
          .replace(/</g, '#60;')
          .replace(/>/g, '#62;')
          .replace(/@/g, '#64;');
        return prefix + alias;
      }

      // Handle lines with a colon (messages: A->>B: text, Note ...: text, title: text)
      const colonIdx = line.indexOf(':');
      if (colonIdx !== -1) {
        const beforeColon = line.substring(0, colonIdx + 1);
        let afterColon = line.substring(colonIdx + 1);
        // Encode literal # (not already an entity) and literal ; (which Mermaid sequence lexer treats as NEWLINE)
        afterColon = afterColon
          .replace(/#(?![a-zA-Z0-9]+;)/g, '#35;')
          .replace(/;/g, (match, offset, str) => {
            const before = str.substring(Math.max(0, offset - 8), offset);
            if (/#[a-zA-Z0-9]+$/.test(before)) return match;
            return '#59;';
          });
        return beforeColon + afterColon;
      }

      // Handle loop, alt, else, opt, par, and, critical, option, break, title without colon
      const blockMatch = line.match(
        /^(\s*(?:loop|alt|else|opt|par|par_over|and|critical|option|break|title)\s+)(.+)$/i
      );
      if (blockMatch) {
        const prefix = blockMatch[1];
        let rest = blockMatch[2];
        rest = rest
          .replace(/#(?![a-zA-Z0-9]+;)/g, '#35;')
          .replace(/;/g, (match, offset, str) => {
            const before = str.substring(Math.max(0, offset - 8), offset);
            if (/#[a-zA-Z0-9]+$/.test(before)) return match;
            return '#59;';
          });
        return prefix + rest;
      }

      return line;
    });
  } else if (isFlowchart) {
    lines = lines.map((line) => {
      const trimmed = line.trim();
      if (
        !trimmed ||
        trimmed.startsWith('%%') ||
        /^(?:flowchart|graph|subgraph|end|style|classDef|class|click|linkStyle|direction)\b/i.test(
          trimmed
        )
      ) {
        return line;
      }
      // Quote unquoted rectangular node labels NodeId[Label] if Label has parentheses, quotes, or semicolons
      return line.replace(
        /(\b[A-Za-z0-9_]+)\[(?!["(\[/\\])([^\]]+)\]/g,
        (match, id, label: string) => {
          if (/[()";]/.test(label)) {
            const safeLabel = label.replace(/"/g, '#quot;').replace(/;/g, '#59;');
            return `${id}["${safeLabel}"]`;
          }
          return match;
        }
      );
    });
  }

  return lines.join('\n').trim();
}

/**
 * Preprocesses a Markdown document to:
 * 1. Clean page-break headers/footers inside existing ```mermaid fenced blocks
 * 2. Detect unfenced Mermaid diagrams (e.g. `sequenceDiagram`, `flowchart TD`, `graph TD`)
 *    even if interrupted by PDF page-break headers/footers, and wrap them in ```mermaid fences.
 */
export function normalizeMermaidInMarkdown(markdown: string): string {
  if (!markdown) return '';
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const out: string[] = [];

  let i = 0;
  let inFence = false;
  let fenceMarker = '';
  let fenceLang = '';
  let fenceLines: string[] = [];

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Handle existing fenced code blocks
    const fenceMatch = trimmed.match(/^(`{3,}|~{3,})(.*)$/);
    if (fenceMatch) {
      if (!inFence) {
        inFence = true;
        fenceMarker = fenceMatch[1];
        fenceLang = (fenceMatch[2] || '').trim();
        fenceLines = [];
        out.push(line);
        i++;
        continue;
      } else if (trimmed.startsWith(fenceMarker[0].repeat(fenceMarker.length)) && !fenceMatch[2]?.trim()) {
        // Closing fence
        const rawBlock = fenceLines.join('\n');
        if (/mermaid/i.test(fenceLang) || isMermaidCode(rawBlock)) {
          out.push(sanitizeMermaidCode(rawBlock));
        } else {
          out.push(...fenceLines);
        }
        out.push(line);
        inFence = false;
        fenceMarker = '';
        fenceLang = '';
        fenceLines = [];
        i++;
        continue;
      }
    }

    if (inFence) {
      fenceLines.push(line);
      i++;
      continue;
    }

    // Outside fenced code blocks: check if this line starts an unfenced Mermaid diagram
    const isUnfencedSequence = /^sequenceDiagram\b/.test(trimmed);
    const isUnfencedFlowchart = /^(?:flowchart|graph)\s+(?:TD|TB|BT|RL|LR)\b/.test(trimmed);

    if (isUnfencedSequence || isUnfencedFlowchart) {
      const diagramLines: string[] = [trimmed];
      i++;

      while (i < lines.length) {
        const curLine = lines[i];
        const curTrim = curLine.trim();

        // Skip page-break artifact lines inside the diagram
        if (isPageArtifactLine(curTrim)) {
          i++;
          continue;
        }

        // If blank line, peek ahead to see if the diagram continues after blank/artifact lines
        if (!curTrim) {
          let lookahead = i + 1;
          while (lookahead < lines.length && (!lines[lookahead].trim() || isPageArtifactLine(lines[lookahead].trim()))) {
            lookahead++;
          }
          if (lookahead < lines.length) {
            const nextLine = lines[lookahead];
            const continues = isUnfencedSequence
              ? isSequenceStatementLine(nextLine)
              : isFlowchartStatementLine(nextLine);
            if (continues) {
              i = lookahead;
              continue;
            }
          }
          break;
        }

        const isValidStatement = isUnfencedSequence
          ? isSequenceStatementLine(curLine)
          : isFlowchartStatementLine(curLine);

        if (isValidStatement) {
          diagramLines.push(curLine);
          i++;
        } else {
          break;
        }
      }

      if (diagramLines.length >= 2) {
        out.push('```mermaid');
        out.push(sanitizeMermaidCode(diagramLines.join('\n')));
        out.push('```');
        continue;
      } else {
        out.push(...diagramLines);
        continue;
      }
    }

    out.push(line);
    i++;
  }

  // If file ended while inside an unclosed fence
  if (inFence && fenceLines.length > 0) {
    const rawBlock = fenceLines.join('\n');
    if (/mermaid/i.test(fenceLang) || isMermaidCode(rawBlock)) {
      out.push(sanitizeMermaidCode(rawBlock));
      out.push(fenceMarker || '```');
    } else {
      out.push(...fenceLines);
    }
  }

  return out.join('\n');
}

/**
 * Checks if a code block looks like a Mermaid diagram definition
 */
export function isMermaidCode(code: string): boolean {
  if (!code) return false;
  const trimmed = code.trim();
  const keywords = [
    'graph ',
    'graph\n',
    'graph\r\n',
    'flowchart ',
    'flowchart\n',
    'flowchart\r\n',
    'sequenceDiagram',
    'classDiagram',
    'stateDiagram',
    'erDiagram',
    'journey',
    'gantt',
    'pie',
    'gitGraph',
    'C4Context',
    'mindmap',
    'timeline',
    'quadrantChart',
    'xychart-beta',
    'block-beta',
    'architecture-beta',
  ];
  return keywords.some(
    (kw) =>
      trimmed.startsWith(kw) ||
      trimmed.includes(`\n${kw}`) ||
      trimmed.includes(`\r\n${kw}`)
  );
}

let diagramCounter = 0;
const svgCache = new Map<string, string>();

// Serialization queue mutex for Mermaid to prevent concurrent DOM mutations
let mermaidRenderQueue = Promise.resolve();

/**
 * Renders a mermaid string to an SVG string with concurrency mutex and safe timeout
 */
export async function renderMermaidSvg(code: string): Promise<string> {
  const sanitizedCode = sanitizeMermaidCode(code);
  if (svgCache.has(sanitizedCode)) {
    return svgCache.get(sanitizedCode)!;
  }

  // Queue up to serialize mermaid execution
  const currentTask = mermaidRenderQueue.then(async () => {
    initMermaid();
    const id = `mermaid-svg-${Date.now()}-${++diagramCounter}`;

    try {
      // 4-second timeout guard to allow complex multi-node diagrams to render smoothly
      const renderPromise = mermaid.render(id, sanitizedCode);
      const timeoutPromise = new Promise<{ svg: string }>((_, reject) =>
        setTimeout(() => reject(new Error('Mermaid rendering timed out')), 4000)
      );

      const { svg } = await Promise.race([renderPromise, timeoutPromise]);
      svgCache.set(sanitizedCode, svg);
      return svg;
    } catch (err) {
      console.warn('Mermaid render error/timeout, using fallback:', err);
      // Remove any leftover error element in DOM created by mermaid
      const errEl = document.getElementById(id) || document.getElementById(`d${id}`);
      if (errEl && errEl.parentNode) {
        errEl.parentNode.removeChild(errEl);
      }
      // Return a styled fallback message with code
      const fallback = `<div class="mermaid-fallback" style="padding: 12px; background-color: #FEF2F2; border: 1px solid #FECACA; border-radius: 6px; color: #991B1B; font-family: monospace; font-size: 11px; white-space: pre-wrap;">[Mermaid Diagram]\n${escapeHtml(sanitizedCode)}</div>`;
      return fallback;
    }
  });

  mermaidRenderQueue = currentTask.then(
    () => {},
    () => {}
  );
  return currentTask;
}

/**
 * Converts Mermaid SVG markup into a raster PNG DataURL for native embedding in jsPDF / DOCX.
 * Preserves high-fidelity text placement, node centering, and styling on a crisp 2x retina Canvas.
 */
export async function rasterizeSvgToPngDataUrl(
  svgString: string
): Promise<{ dataUrl: string; width: number; height: number } | null> {
  return new Promise((resolve) => {
    let resolved = false;
    const safeResolve = (val: { dataUrl: string; width: number; height: number } | null) => {
      if (!resolved) {
        resolved = true;
        resolve(val);
      }
    };

    // 4-second safe timeout
    const timeoutId = setTimeout(() => {
      safeResolve(null);
    }, 4000);

    try {
      if (!svgString || !svgString.includes('<svg')) {
        clearTimeout(timeoutId);
        safeResolve(null);
        return;
      }

      // Normalize named HTML entities that are invalid in strict XML
      const xmlSafeSvg = svgString
        .replace(/&nbsp;/g, '&#160;')
        .replace(/&bull;/g, '&#8226;')
        .replace(/&mdash;/g, '&#8212;')
        .replace(/&ndash;/g, '&#8211;')
        .replace(/<br\s*>/gi, '<br/>');

      const parser = new DOMParser();
      let doc = parser.parseFromString(xmlSafeSvg, 'image/svg+xml');
      let svgEl = doc.querySelector('svg');

      // Fallback to text/html parser if strict XML parser encountered any error
      if (!svgEl || doc.querySelector('parsererror')) {
        doc = parser.parseFromString(xmlSafeSvg, 'text/html');
        svgEl = doc.querySelector('svg');
      }

      if (!svgEl) {
        clearTimeout(timeoutId);
        safeResolve(null);
        return;
      }

      // Ensure xmlns and xlink namespaces are present for standalone image decoding
      svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      svgEl.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');

      // Ensure all foreignObject elements have valid xhtml namespaces for their contents
      const foreignObjects = Array.from(svgEl.querySelectorAll('foreignObject'));
      foreignObjects.forEach((fo) => {
        const children = Array.from(fo.children);
        children.forEach((child) => {
          if (!child.getAttribute('xmlns')) {
            child.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
          }
        });
      });

      // Compute width and height from viewBox or attributes
      let width = 750;
      let height = 400;
      const viewBox = svgEl.getAttribute('viewBox');
      if (viewBox) {
        const parts = viewBox.trim().split(/[\s,]+/).map(Number);
        if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
          width = Math.ceil(parts[2]);
          height = Math.ceil(parts[3]);
        }
      } else {
        const wAttr = parseFloat(svgEl.getAttribute('width') || '');
        const hAttr = parseFloat(svgEl.getAttribute('height') || '');
        if (wAttr > 0 && hAttr > 0) {
          width = Math.ceil(wAttr);
          height = Math.ceil(hAttr);
        }
      }

      // Explicit width and height for crisp scaling
      svgEl.setAttribute('width', width.toString());
      svgEl.setAttribute('height', height.toString());
      svgEl.removeAttribute('style');

      const serialized = new XMLSerializer().serializeToString(svgEl);
      // Data URI works seamlessly inside iframe environments without blob URL origin issues
      const svgDataUrl = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(serialized)}`;

      const img = new Image();
      img.crossOrigin = 'anonymous';

      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const scale = 2; // Crisp 2x retina render
          canvas.width = width * scale;
          canvas.height = height * scale;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.fillStyle = '#FFFFFF';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const dataUrl = canvas.toDataURL('image/png');
            clearTimeout(timeoutId);
            safeResolve({ dataUrl, width, height });
            return;
          }
        } catch (err) {
          console.warn('Canvas rasterize error:', err);
        }
        clearTimeout(timeoutId);
        safeResolve(null);
      };

      img.onerror = (e) => {
        console.warn('SVG image load error for rasterization:', e);
        clearTimeout(timeoutId);
        safeResolve(null);
      };

      img.src = svgDataUrl;
    } catch (err) {
      console.warn('rasterizeSvgToPngDataUrl error:', err);
      clearTimeout(timeoutId);
      safeResolve(null);
    }
  });
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * Converts all mermaid code blocks in a Markdown string into rendered SVGs
 * or replaces them in parsed HTML.
 */
export async function processMermaidInHtml(html: string): Promise<string> {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const preElements = Array.from(doc.querySelectorAll('pre'));

  for (const pre of preElements) {
    const codeEl = pre.querySelector('code');
    const textContent = codeEl ? codeEl.textContent || '' : pre.textContent || '';
    const isExplicitMermaid =
      codeEl &&
      (codeEl.classList.contains('language-mermaid') ||
        codeEl.classList.contains('lang-mermaid'));

    if (isExplicitMermaid || isMermaidCode(textContent)) {
      const svg = await renderMermaidSvg(textContent);
      const container = doc.createElement('div');
      container.className = 'mermaid-diagram-wrapper';
      container.style.cssText =
        'display: flex; justify-content: center; align-items: center; margin: 16px 0; padding: 14px; background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; overflow-x: auto;';
      container.innerHTML = svg;

      const svgEl = container.querySelector('svg');
      if (svgEl) {
        svgEl.style.maxWidth = '100%';
        svgEl.style.height = 'auto';
        svgEl.style.display = 'block';
        svgEl.style.margin = '0 auto';
      }

      if (pre.parentNode) {
        pre.parentNode.replaceChild(container, pre);
      }
    }
  }

  // Also check if any <p> elements contain unfenced Mermaid definitions
  const pElements = Array.from(doc.querySelectorAll('p'));
  for (const p of pElements) {
    const textContent = p.textContent || '';
    if (isMermaidCode(textContent) && textContent.includes('\n')) {
      const svg = await renderMermaidSvg(textContent);
      const container = doc.createElement('div');
      container.className = 'mermaid-diagram-wrapper';
      container.style.cssText =
        'display: flex; justify-content: center; align-items: center; margin: 16px 0; padding: 14px; background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; overflow-x: auto;';
      container.innerHTML = svg;

      const svgEl = container.querySelector('svg');
      if (svgEl) {
        svgEl.style.maxWidth = '100%';
        svgEl.style.height = 'auto';
        svgEl.style.display = 'block';
        svgEl.style.margin = '0 auto';
      }

      if (p.parentNode) {
        p.parentNode.replaceChild(container, p);
      }
    }
  }

  return doc.body.innerHTML;
}
