import mermaid from 'mermaid';

// Initialize mermaid with clean theme settings
let isInitialized = false;

export function initMermaid() {
  if (isInitialized) return;
  try {
    mermaid.initialize({
      startOnLoad: false,
      theme: 'default',
      themeVariables: {
        primaryColor: '#EFF6FF',
        primaryTextColor: '#1E3A8A',
        primaryBorderColor: '#3B82F6',
        lineColor: '#64748B',
        secondaryColor: '#F8FAFC',
        tertiaryColor: '#FFFFFF',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
        fontSize: '13px',
      },
      securityLevel: 'loose',
      flowchart: {
        curve: 'basis',
        htmlLabels: true,
        padding: 15,
      },
    });
    isInitialized = true;
  } catch (err) {
    console.warn('Failed to initialize mermaid:', err);
  }
}

/**
 * Checks if a code block looks like a Mermaid diagram definition
 */
export function isMermaidCode(code: string): boolean {
  const trimmed = code.trim();
  const keywords = [
    'graph ',
    'graph\n',
    'flowchart ',
    'flowchart\n',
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
  ];
  return keywords.some((kw) => trimmed.startsWith(kw) || trimmed.includes(`\n${kw}`));
}

let diagramCounter = 0;

/**
 * Renders a mermaid string to an SVG string.
 */
export async function renderMermaidSvg(code: string): Promise<string> {
  initMermaid();
  const id = `mermaid-svg-${Date.now()}-${++diagramCounter}`;
  try {
    const cleanCode = code.trim();
    const { svg } = await mermaid.render(id, cleanCode);
    return svg;
  } catch (err) {
    console.error('Mermaid render error:', err);
    // Remove any leftover error element in DOM created by mermaid
    const errEl = document.getElementById(id) || document.getElementById(`d${id}`);
    if (errEl && errEl.parentNode) {
      errEl.parentNode.removeChild(errEl);
    }
    // Return a styled fallback message with code
    return `<div class="mermaid-fallback" style="padding: 12px; background-color: #FEF2F2; border: 1px solid #FECACA; border-radius: 6px; color: #991B1B; font-family: monospace; font-size: 11px; white-space: pre-wrap;">[Mermaid Diagram]\n${escapeHtml(code)}</div>`;
  }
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
  // Matches <pre><code class="language-mermaid">...</code></pre> or any <pre><code> that contains mermaid syntax
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const preElements = Array.from(doc.querySelectorAll('pre'));

  for (const pre of preElements) {
    const codeEl = pre.querySelector('code');
    const textContent = codeEl ? codeEl.textContent || '' : pre.textContent || '';
    const isExplicitMermaid = codeEl && (codeEl.classList.contains('language-mermaid') || codeEl.classList.contains('lang-mermaid'));

    if (isExplicitMermaid || isMermaidCode(textContent)) {
      const svg = await renderMermaidSvg(textContent);
      const container = doc.createElement('div');
      container.className = 'mermaid-diagram-wrapper';
      container.style.cssText =
        'display: flex; justify-content: center; align-items: center; margin: 16px 0; padding: 14px; background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; overflow-x: auto;';
      container.innerHTML = svg;

      // Adjust svg attributes for clean scaling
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

  return doc.body.innerHTML;
}
