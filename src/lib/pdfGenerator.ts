import jsPDF from 'jspdf';
import { marked, Tokens } from 'marked';
import { DocxThemeSettings, DEFAULT_THEME_SETTINGS } from '../types';
import { renderMermaidSvg, isMermaidCode } from './mermaidRenderer';

/**
 * Converts a hex color (#1E3A8A or 1E3A8A) to [r, g, b] numbers
 */
function hexToRgb(hex: string): [number, number, number] {
  const clean = (hex || '000000').replace(/^#/, '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16) || 0;
    const g = parseInt(clean[1] + clean[1], 16) || 0;
    const b = parseInt(clean[2] + clean[2], 16) || 0;
    return [r, g, b];
  }
  const r = parseInt(clean.substring(0, 2), 16) || 0;
  const g = parseInt(clean.substring(2, 4), 16) || 0;
  const b = parseInt(clean.substring(4, 6), 16) || 0;
  return [r, g, b];
}

/**
 * Maps configured UI font name to standard jsPDF core font
 */
function getJsPdfFontName(fontFamily?: string): 'helvetica' | 'times' | 'courier' {
  if (fontFamily === 'Times New Roman' || fontFamily === 'Georgia') {
    return 'times';
  }
  if (fontFamily === 'Fira Code' || fontFamily === 'JetBrains Mono' || fontFamily === 'Courier New') {
    return 'courier';
  }
  return 'helvetica';
}

/**
 * Converts Mermaid SVG markup into a raster PNG DataURL for native embedding in jsPDF
 */
async function svgToPngDataUrl(svgString: string): Promise<{ dataUrl: string; width: number; height: number } | null> {
  return new Promise((resolve) => {
    try {
      // Ensure SVG has proper dimensions / namespaces
      const parser = new DOMParser();
      const doc = parser.parseFromString(svgString, 'image/svg+xml');
      const svgEl = doc.querySelector('svg');
      if (!svgEl) {
        resolve(null);
        return;
      }

      // Read or assign width & height
      let width = 700;
      let height = 350;
      const viewBox = svgEl.getAttribute('viewBox');
      if (viewBox) {
        const parts = viewBox.split(/[\s,]+/).map(Number);
        if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
          width = parts[2];
          height = parts[3];
        }
      } else {
        const wAttr = parseFloat(svgEl.getAttribute('width') || '');
        const hAttr = parseFloat(svgEl.getAttribute('height') || '');
        if (wAttr && hAttr) {
          width = wAttr;
          height = hAttr;
        }
      }

      svgEl.setAttribute('width', width.toString());
      svgEl.setAttribute('height', height.toString());
      svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg');

      const serialized = new XMLSerializer().serializeToString(svgEl);
      const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(blob);

      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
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
          URL.revokeObjectURL(url);
          resolve({ dataUrl, width, height });
          return;
        }
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    } catch {
      resolve(null);
    }
  });
}

/**
 * Sanitizes Unicode characters and converts extended glyphs/symbols into
 * standard ASCII equivalents compatible with standard PDF fonts (WinAnsi encoding)
 */
function cleanPdfText(text: string): string {
  if (!text) return '';
  return text
    .replace(/⇄/g, ' <-> ')
    .replace(/↔/g, ' <-> ')
    .replace(/➔|→/g, ' -> ')
    .replace(/←/g, ' <- ')
    .replace(/⇒/g, ' => ')
    .replace(/⇐/g, ' <= ')
    .replace(/•/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/—/g, ' - ')
    .replace(/–/g, '-')
    .replace(/…/g, '...')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/🎓/g, '')
    .replace(/✓/g, '[x]')
    .replace(/✗|✕/g, '[ ]')
    .replace(/[^\x00-\x7F\xA0-\xFF]/g, ' ');
}

interface InlineChunk {
  text: string;
  bold: boolean;
  italic: boolean;
  isCode: boolean;
  link: string | null;
  isSpace: boolean;
}

/**
 * Recursively extracts and tokenizes inline Markdown tokens into word-level styled chunks
 */
function extractInlineChunks(tokens?: any[]): InlineChunk[] {
  if (!tokens || tokens.length === 0) return [];
  const chunks: InlineChunk[] = [];

  function walk(
    tokenList: any[],
    inherited: { bold: boolean; italic: boolean; isCode: boolean; link: string | null }
  ) {
    for (const t of tokenList) {
      if (!t) continue;
      if (t.type === 'text') {
        let raw = cleanPdfText(t.text || '');
        // Strip residual unparsed markdown bold markers like **text**
        if (raw.startsWith('**') && raw.endsWith('**') && raw.length > 4) {
          raw = raw.slice(2, -2);
          walk(marked.Lexer.lexInline(raw), { ...inherited, bold: true });
          continue;
        }
        // Split by words while preserving spaces
        const parts = raw.split(/(\s+)/);
        for (const part of parts) {
          if (!part) continue;
          const isSpace = /^\s+$/.test(part);
          chunks.push({
            text: isSpace ? ' ' : part,
            bold: inherited.bold,
            italic: inherited.italic,
            isCode: inherited.isCode,
            link: inherited.link,
            isSpace,
          });
        }
      } else if (t.type === 'strong') {
        walk(t.tokens || (t.text ? [{ type: 'text', text: t.text }] : []), { ...inherited, bold: true });
      } else if (t.type === 'em') {
        walk(t.tokens || (t.text ? [{ type: 'text', text: t.text }] : []), { ...inherited, italic: true });
      } else if (t.type === 'codespan') {
        const raw = cleanPdfText(t.text || '');
        const parts = raw.split(/(\s+)/);
        for (const part of parts) {
          if (!part) continue;
          const isSpace = /^\s+$/.test(part);
          chunks.push({
            text: isSpace ? ' ' : part,
            bold: inherited.bold,
            italic: inherited.italic,
            isCode: true,
            link: inherited.link,
            isSpace,
          });
        }
      } else if (t.type === 'link') {
        walk(t.tokens || (t.text ? [{ type: 'text', text: t.text }] : []), { ...inherited, link: t.href || null });
      } else if (t.type === 'del') {
        walk(t.tokens || (t.text ? [{ type: 'text', text: t.text }] : []), inherited);
      } else if (t.tokens) {
        walk(t.tokens, inherited);
      } else if (t.raw || t.text) {
        const content = cleanPdfText(t.raw || t.text || '');
        chunks.push({
          text: content,
          bold: inherited.bold,
          italic: inherited.italic,
          isCode: inherited.isCode,
          link: inherited.link,
          isSpace: /^\s+$/.test(content),
        });
      }
    }
  }

  walk(tokens, { bold: false, italic: false, isCode: false, link: null });
  return chunks;
}

/**
 * Converts Markdown string into a 100% Vector PDF with REAL selectable,
 * searchable, copyable text, high-res vector graphics, and native page layout.
 */
export async function convertMarkdownToPdf(
  markdownText: string,
  settings: DocxThemeSettings = DEFAULT_THEME_SETTINGS
): Promise<Blob> {
  // 1. Initialize jsPDF in A4 Portrait mode (Unit: mm)
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  const PAGE_WIDTH = 210;
  const PAGE_HEIGHT = 297;
  const MARGIN_LEFT = 18;
  const MARGIN_RIGHT = 18;
  const MARGIN_TOP = settings.includeHeader ? 22 : 18;
  const MARGIN_BOTTOM = 22;
  const CONTENT_WIDTH = PAGE_WIDTH - MARGIN_LEFT - MARGIN_RIGHT; // 174mm
  const MAX_CONTENT_Y = PAGE_HEIGHT - MARGIN_BOTTOM; // 275mm

  const baseFont = getJsPdfFontName(settings.fontFamily);
  const primaryRgb = hexToRgb(settings.headingColor || '1E3A8A');
  const secondaryRgb = hexToRgb(settings.heading2Color || '2563EB');
  const bodyRgb = hexToRgb(settings.bodyTextColor || '1F2937');
  const tableHeaderBgRgb = hexToRgb(settings.tableHeaderBg || 'F3F4F6');
  const codeBgRgb = hexToRgb(settings.codeBlockBackground || 'F8FAFC');

  let currentY = MARGIN_TOP;

  // Helper to ensure clean page breaks
  const checkPageBreak = (neededHeight: number) => {
    if (currentY + neededHeight > MAX_CONTENT_Y) {
      doc.addPage('a4', 'portrait');
      currentY = MARGIN_TOP;
      return true;
    }
    return false;
  };

  // Helper to apply font styling
  const setFont = (
    style: 'normal' | 'bold' | 'italic' | 'bolditalic' = 'normal',
    sizePt = 10,
    fontFamily: 'helvetica' | 'times' | 'courier' = baseFont
  ) => {
    doc.setFont(fontFamily, style);
    doc.setFontSize(sizePt);
  };

  // 2. Render Cover Page if enabled
  if (settings.includeCoverPage) {
    // Background / Frame
    doc.setFillColor(248, 250, 252);
    doc.rect(0, 0, PAGE_WIDTH, PAGE_HEIGHT, 'F');

    // Decorative Top Accent Bar
    doc.setFillColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
    doc.rect(0, 0, PAGE_WIDTH, 7, 'F');

    // Tayana Academy Badge
    doc.setFillColor(239, 246, 255);
    doc.setDrawColor(191, 219, 254);
    doc.setLineWidth(0.3);
    doc.roundedRect(MARGIN_LEFT + 40, 50, CONTENT_WIDTH - 80, 10, 3, 3, 'FD');

    setFont('bold', 10.5, 'helvetica');
    doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
    doc.text('TAYANA ACADEMY', PAGE_WIDTH / 2, 56.5, { align: 'center' });

    // Main Cover Title
    setFont('bold', 24, baseFont);
    doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
    const coverTitle = settings.coverTitle || 'Document Title';
    const splitTitle = doc.splitTextToSize(coverTitle, CONTENT_WIDTH - 20);
    doc.text(splitTitle, PAGE_WIDTH / 2, 85, { align: 'center' });

    let coverY = 85 + splitTitle.length * 10;

    // Subtitle
    if (settings.coverSubtitle) {
      setFont('italic', 13, baseFont);
      doc.setTextColor(100, 116, 139);
      const splitSubtitle = doc.splitTextToSize(settings.coverSubtitle, CONTENT_WIDTH - 24);
      doc.text(splitSubtitle, PAGE_WIDTH / 2, coverY, { align: 'center' });
      coverY += splitSubtitle.length * 7 + 10;
    } else {
      coverY += 15;
    }

    // Divider
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.4);
    doc.line(MARGIN_LEFT + 30, coverY, PAGE_WIDTH - MARGIN_RIGHT - 30, coverY);
    coverY += 20;

    // Prepared By Metadata
    setFont('bold', 11, baseFont);
    doc.setTextColor(51, 65, 85);
    doc.text(
      `Prepared by: ${settings.authorName || (settings.includeTayanaBranding ? 'Tayana Academy' : 'Author')}`,
      PAGE_WIDTH / 2,
      coverY,
      { align: 'center' }
    );
    coverY += 6.5;

    if (settings.includeTayanaBranding) {
      setFont('normal', 10, 'helvetica');
      doc.setTextColor(37, 99, 235);
      doc.text('https://tayanaacademy.com/', PAGE_WIDTH / 2, coverY, { align: 'center' });
      coverY += 6.5;
    }

    setFont('normal', 9, baseFont);
    doc.setTextColor(148, 163, 184);
    const dateStr = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    doc.text(dateStr.toUpperCase(), PAGE_WIDTH / 2, coverY + 8, { align: 'center' });

    // Move to next page for document content
    doc.addPage('a4', 'portrait');
    currentY = MARGIN_TOP;
  }

  // 3. Render Inline Text Paragraph / List Item with Mixed Styles (Vector Selectable)
  const renderInlineParagraph = (
    tokens: any[],
    startX: number,
    maxWidth: number,
    fontSizePt = settings.fontSizePt || 10,
    lineSpacingMultiplier = settings.lineSpacing || 1.35,
    customColor?: [number, number, number],
    forcedStyle?: 'normal' | 'bold' | 'italic'
  ): number => {
    const chunks = extractInlineChunks(tokens);
    if (chunks.length === 0) return 0;

    // Line height in mm: (pt * 0.3528) * spacing
    const lineHeightMm = fontSizePt * 0.3528 * lineSpacingMultiplier;

    // Measure each chunk
    const measuredChunks = chunks.map((c) => {
      const style: 'normal' | 'bold' | 'italic' | 'bolditalic' =
        forcedStyle || (c.bold && c.italic ? 'bolditalic' : c.bold ? 'bold' : c.italic ? 'italic' : 'normal');
      const font = c.isCode ? 'courier' : baseFont;
      const size = c.isCode ? fontSizePt * 0.92 : fontSizePt;
      setFont(style, size, font);
      const width = doc.getTextWidth(c.text);
      return { ...c, width, style, font, size };
    });

    // Word wrap into lines
    const lines: (typeof measuredChunks)[] = [];
    let curLine: typeof measuredChunks = [];
    let curLineWidth = 0;

    for (const chunk of measuredChunks) {
      if (curLineWidth + chunk.width > maxWidth && curLine.length > 0) {
        lines.push(curLine);
        curLine = chunk.isSpace ? [] : [chunk];
        curLineWidth = chunk.isSpace ? 0 : chunk.width;
      } else {
        curLine.push(chunk);
        curLineWidth += chunk.width;
      }
    }
    if (curLine.length > 0) {
      lines.push(curLine);
    }

    // Render lines into PDF stream
    for (const line of lines) {
      checkPageBreak(lineHeightMm);

      let curX = startX;
      for (const item of line) {
        setFont(item.style, item.size, item.font);

        if (item.isCode) {
          // Inline Code: render soft background pill
          doc.setFillColor(241, 245, 249);
          doc.roundedRect(curX - 0.4, currentY - item.size * 0.28, item.width + 0.8, item.size * 0.38, 0.4, 0.4, 'F');
          doc.setTextColor(153, 27, 27); // Dark red for code
        } else if (item.link) {
          doc.setTextColor(37, 99, 235); // Blue
        } else if (customColor) {
          doc.setTextColor(customColor[0], customColor[1], customColor[2]);
        } else {
          doc.setTextColor(bodyRgb[0], bodyRgb[1], bodyRgb[2]);
        }

        doc.text(item.text, curX, currentY);

        if (item.link) {
          doc.link(curX, currentY - item.size * 0.35, item.width, item.size * 0.4, { url: item.link });
        }

        curX += item.width;
      }

      currentY += lineHeightMm;
    }

    return lines.length * lineHeightMm;
  };

  // 4. Parse Markdown into Abstract Syntax Tree (AST) tokens
  const cleanMd = cleanPdfText(markdownText);
  const tokens = marked.lexer(cleanMd);

  // 5. Main Sequential Vector Layout Engine
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];

    if (token.type === 'heading') {
      const depth = token.depth;
      const headingTokens = token.tokens || [{ type: 'text', text: token.text }];

      if (depth === 1) {
        checkPageBreak(25);
        if (currentY > MARGIN_TOP) currentY += 4;

        renderInlineParagraph(headingTokens, MARGIN_LEFT, CONTENT_WIDTH, 17, 1.25, primaryRgb, 'bold');

        // Crisp underline positioned safely 2.5mm below text baseline (No Descender Clipping!)
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.35);
        doc.line(MARGIN_LEFT, currentY - 0.5, MARGIN_LEFT + CONTENT_WIDTH, currentY - 0.5);
        currentY += 4.5;
      } else if (depth === 2) {
        checkPageBreak(18);
        if (currentY > MARGIN_TOP) currentY += 3.5;

        renderInlineParagraph(headingTokens, MARGIN_LEFT, CONTENT_WIDTH, 13.5, 1.25, secondaryRgb, 'bold');
        currentY += 2.5;
      } else if (depth === 3) {
        checkPageBreak(14);
        if (currentY > MARGIN_TOP) currentY += 3;

        renderInlineParagraph(headingTokens, MARGIN_LEFT, CONTENT_WIDTH, 11.5, 1.25, [30, 41, 59], 'bold');
        currentY += 2;
      } else {
        checkPageBreak(12);
        if (currentY > MARGIN_TOP) currentY += 2;

        renderInlineParagraph(headingTokens, MARGIN_LEFT, CONTENT_WIDTH, 10.5, 1.25, [51, 65, 85], 'bold');
        currentY += 1.5;
      }
    } else if (token.type === 'paragraph') {
      checkPageBreak(10);
      renderInlineParagraph(token.tokens || [{ type: 'text', text: token.text }], MARGIN_LEFT, CONTENT_WIDTH);
      currentY += 2.5;
    } else if (token.type === 'list') {
      const renderList = (listToken: Tokens.List, nestLevel = 0) => {
        const isOrdered = listToken.ordered;
        const startNum = listToken.start || 1;
        const baseIndent = MARGIN_LEFT + 2 + nestLevel * 6;

        for (let itemIdx = 0; itemIdx < listToken.items.length; itemIdx++) {
          const item = listToken.items[itemIdx];
          checkPageBreak(8);

          const isTask = typeof item.checked === 'boolean';
          const indentX = baseIndent;

          // Separate inline content from nested sub-lists
          const inlineTokens: any[] = [];
          const nestedLists: Tokens.List[] = [];

          if (item.tokens) {
            for (const sub of item.tokens) {
              if (sub.type === 'list') {
                nestedLists.push(sub as Tokens.List);
              } else {
                inlineTokens.push(sub);
              }
            }
          } else {
            inlineTokens.push({ type: 'text', text: item.text });
          }

          if (isTask) {
            // Checkbox Task Item: Draw Crisp Vector Checkbox Square
            const boxSize = 3.5;
            const boxY = currentY - 2.8;

            if (item.checked) {
              // Checked Box (Blue fill with white vector checkmark)
              doc.setFillColor(37, 99, 235);
              doc.setDrawColor(37, 99, 235);
              doc.setLineWidth(0.2);
              doc.roundedRect(indentX, boxY, boxSize, boxSize, 0.6, 0.6, 'FD');

              // Vector checkmark (✓)
              doc.setDrawColor(255, 255, 255);
              doc.setLineWidth(0.45);
              doc.line(indentX + 0.8, boxY + 1.8, indentX + 1.4, boxY + 2.6);
              doc.line(indentX + 1.4, boxY + 2.6, indentX + 2.7, boxY + 0.9);
            } else {
              // Unchecked Box (Light gray rounded border)
              doc.setFillColor(255, 255, 255);
              doc.setDrawColor(148, 163, 184);
              doc.setLineWidth(0.3);
              doc.roundedRect(indentX, boxY, boxSize, boxSize, 0.6, 0.6, 'FD');
            }

            // Render item text with proper hanging indent
            const textX = indentX + 5.5;
            const textWidth = CONTENT_WIDTH - (textX - MARGIN_LEFT);
            renderInlineParagraph(inlineTokens, textX, textWidth);
          } else if (isOrdered) {
            // Numbered list (e.g. "1. ")
            setFont('bold', settings.fontSizePt || 10, baseFont);
            doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
            const numLabel = `${startNum + itemIdx}.`;
            doc.text(numLabel, indentX, currentY);

            const textX = indentX + 6.5;
            const textWidth = CONTENT_WIDTH - (textX - MARGIN_LEFT);
            renderInlineParagraph(inlineTokens, textX, textWidth);
          } else {
            // Bullet list (Crisp Vector Bullet Dot)
            doc.setFillColor(secondaryRgb[0], secondaryRgb[1], secondaryRgb[2]);
            doc.circle(indentX + 1.6, currentY - 1.2, 0.75, 'F');

            const textX = indentX + 5;
            const textWidth = CONTENT_WIDTH - (textX - MARGIN_LEFT);
            renderInlineParagraph(inlineTokens, textX, textWidth);
          }

          currentY += 1.5;

          // Render nested sub-lists with increased indentation
          for (const nested of nestedLists) {
            renderList(nested, nestLevel + 1);
          }
        }
        if (nestLevel === 0) currentY += 2;
      };

      renderList(token as Tokens.List, 0);
    } else if (token.type === 'blockquote') {
      checkPageBreak(18);
      const bqTokens = token.tokens || [{ type: 'paragraph', tokens: [{ type: 'text', text: token.text }] }];

      const startBqY = currentY;
      const bqPaddingLeft = 4.5;
      const bqTextX = MARGIN_LEFT + bqPaddingLeft;
      const bqTextWidth = CONTENT_WIDTH - bqPaddingLeft - 2;

      // Extract raw or sub-token text to measure approximate height
      const rawText = token.text || '';
      setFont('italic', settings.fontSizePt || 10, baseFont);
      const bqLines = doc.splitTextToSize(rawText, bqTextWidth);
      const approxHeight = Math.max(bqLines.length * 4.8 + 3, 10);

      // Background soft fill
      doc.setFillColor(248, 250, 252);
      doc.roundedRect(MARGIN_LEFT, startBqY - 2.5, CONTENT_WIDTH, approxHeight, 1.5, 1.5, 'F');

      // Left Accent Bar (Primary Color)
      doc.setFillColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
      doc.rect(MARGIN_LEFT, startBqY - 2.5, 1.3, approxHeight, 'F');

      // Render tokens inside blockquote with italic font
      for (const sub of bqTokens) {
        const subAny = sub as any;
        if (subAny.type === 'paragraph' && subAny.tokens) {
          renderInlineParagraph(subAny.tokens, bqTextX, bqTextWidth, undefined, undefined, [75, 85, 99], 'italic');
        } else {
          setFont('italic', settings.fontSizePt || 10, baseFont);
          doc.setTextColor(75, 85, 99);
          const rawContent = subAny.raw || subAny.text || '';
          const split = doc.splitTextToSize(rawContent, bqTextWidth);
          for (const line of split) {
            checkPageBreak(5);
            doc.text(line, bqTextX, currentY);
            currentY += 4.8;
          }
        }
      }

      currentY += 3.5;
    } else if (token.type === 'code') {
      const codeText = token.text || '';
      const isMermaid = token.lang === 'mermaid' || isMermaidCode(codeText);

      if (isMermaid) {
        // Render Mermaid Diagram as vector-crisp high-DPI image
        try {
          const svgMarkup = await renderMermaidSvg(codeText);
          const pngResult = await svgToPngDataUrl(svgMarkup);

          if (pngResult) {
            // Scale diagram to fit page nicely
            const maxW = CONTENT_WIDTH - 8;
            const aspect = pngResult.height / pngResult.width;
            let renderW = Math.min(maxW, pngResult.width * 0.264583); // px to mm
            if (renderW < 80) renderW = Math.min(maxW, 120);
            const renderH = renderW * aspect;

            checkPageBreak(renderH + 12);

            // Container Frame
            doc.setFillColor(248, 250, 252);
            doc.setDrawColor(226, 232, 240);
            doc.setLineWidth(0.3);
            doc.roundedRect(MARGIN_LEFT, currentY, CONTENT_WIDTH, renderH + 8, 2, 2, 'FD');

            // Embed Image
            const imgX = MARGIN_LEFT + (CONTENT_WIDTH - renderW) / 2;
            doc.addImage(pngResult.dataUrl, 'PNG', imgX, currentY + 4, renderW, renderH, undefined, 'FAST');

            currentY += renderH + 14;
            continue;
          }
        } catch (e) {
          console.warn('Mermaid PDF render fallback to code:', e);
        }
      }

      // Standard Code Block
      const codeLines = codeText.split('\n');
      const lineHeight = 4.2;
      const boxHeight = codeLines.length * lineHeight + 6;

      checkPageBreak(Math.min(boxHeight, 40));

      const startCodeY = currentY;
      // Container Background
      doc.setFillColor(codeBgRgb[0], codeBgRgb[1], codeBgRgb[2]);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.roundedRect(MARGIN_LEFT, startCodeY - 2, CONTENT_WIDTH, boxHeight, 1.5, 1.5, 'FD');

      // Left Accent Line
      doc.setFillColor(secondaryRgb[0], secondaryRgb[1], secondaryRgb[2]);
      doc.rect(MARGIN_LEFT, startCodeY - 2, 1.2, boxHeight, 'F');

      // Render Code Lines
      setFont('normal', 8.5, 'courier');
      doc.setTextColor(15, 23, 42);

      for (const line of codeLines) {
        checkPageBreak(lineHeight);
        doc.text(line.replace(/\t/g, '  '), MARGIN_LEFT + 3.5, currentY + 1.5);
        currentY += lineHeight;
      }

      currentY += 4;
    } else if (token.type === 'table') {
      const headers = token.header || [];
      const rows = token.rows || [];
      const numCols = headers.length || 1;

      // 1. Calculate weights based on text length in each column to dynamically allocate column widths
      const colWeights: number[] = [];
      for (let c = 0; c < numCols; c++) {
        let maxLen = cleanPdfText(headers[c]?.text || '').length;
        for (let r = 0; r < rows.length; r++) {
          const cellLen = cleanPdfText(rows[r][c]?.text || '').length;
          if (cellLen > maxLen) maxLen = cellLen;
        }
        // Give minimum weight of 12 and cap max weight at 55
        colWeights.push(Math.max(12, Math.min(maxLen, 55)));
      }

      const totalWeight = colWeights.reduce((a, b) => a + b, 0);
      const minColWidth = Math.min(22, CONTENT_WIDTH / numCols);

      // Distribute column widths proportionally
      let colWidths = colWeights.map((w) => Math.max((w / totalWeight) * CONTENT_WIDTH, minColWidth));
      const currentSum = colWidths.reduce((a, b) => a + b, 0);
      colWidths = colWidths.map((w) => (w / currentSum) * CONTENT_WIDTH);

      const cellPadding = 2.2;
      const rowLineHeightMm = 3.8;

      // Helper to format each cell into wrapped lines of styled chunks
      const formatCellContent = (
        cellTokens: any[] | undefined,
        cellRawText: string,
        maxWidth: number,
        isHeader = false
      ) => {
        let effectiveTokens = cellTokens;
        if (!effectiveTokens || effectiveTokens.length === 0) {
          const cleanText = cleanPdfText(cellRawText || '');
          effectiveTokens = marked.Lexer.lexInline(cleanText);
        }
        const chunks = extractInlineChunks(effectiveTokens);
        const fontSizePt = isHeader ? 8.5 : 8.0;

        const measuredChunks = chunks.map((c) => {
          const style: 'normal' | 'bold' | 'italic' | 'bolditalic' =
            isHeader ? 'bold' : (c.bold && c.italic ? 'bolditalic' : c.bold ? 'bold' : c.italic ? 'italic' : 'normal');
          const font = c.isCode ? 'courier' : baseFont;
          const size = c.isCode ? fontSizePt * 0.92 : fontSizePt;
          setFont(style, size, font);
          const width = doc.getTextWidth(c.text);
          return { ...c, width, style, font, size };
        });

        const lines: (typeof measuredChunks)[] = [];
        let curLine: typeof measuredChunks = [];
        let curLineWidth = 0;

        for (const chunk of measuredChunks) {
          if (curLineWidth + chunk.width > maxWidth && curLine.length > 0) {
            lines.push(curLine);
            curLine = chunk.isSpace ? [] : [chunk];
            curLineWidth = chunk.isSpace ? 0 : chunk.width;
          } else {
            curLine.push(chunk);
            curLineWidth += chunk.width;
          }
        }
        if (curLine.length > 0) {
          lines.push(curLine);
        }
        if (lines.length === 0) {
          lines.push([
            {
              text: '',
              width: 0,
              style: isHeader ? 'bold' : 'normal',
              font: baseFont,
              size: fontSizePt,
              isCode: false,
              link: null,
              isSpace: false,
              bold: isHeader,
              italic: false,
            },
          ]);
        }
        return lines;
      };

      // 2. Render Header Row
      let headerMaxLines = 1;
      const formattedHeaders = headers.map((h, c) => {
        const lines = formatCellContent(h.tokens, h.text, colWidths[c] - cellPadding * 2, true);
        if (lines.length > headerMaxLines) headerMaxLines = lines.length;
        return lines;
      });

      const headerHeight = Math.max(headerMaxLines * rowLineHeightMm + 4, 8);
      checkPageBreak(headerHeight + 10);

      // Header background fill
      doc.setFillColor(tableHeaderBgRgb[0], tableHeaderBgRgb[1], tableHeaderBgRgb[2]);
      doc.rect(MARGIN_LEFT, currentY, CONTENT_WIDTH, headerHeight, 'F');

      // Draw header cells and text
      let curColX = MARGIN_LEFT;
      for (let c = 0; c < numCols; c++) {
        const colW = colWidths[c];
        const lines = formattedHeaders[c];

        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.25);
        doc.rect(curColX, currentY, colW, headerHeight, 'S');

        let textY = currentY + 4.2;
        for (const line of lines) {
          let itemX = curColX + cellPadding;
          for (const item of line) {
            if (!item.text) continue;
            setFont(item.style, item.size, item.font);
            doc.setTextColor(15, 23, 42); // Dark slate header text
            doc.text(item.text, itemX, textY);
            itemX += item.width;
          }
          textY += rowLineHeightMm;
        }
        curColX += colW;
      }
      currentY += headerHeight;

      // 3. Render Data Rows (Alternating Zebra Striping & Word-wrapped cells)
      for (let r = 0; r < rows.length; r++) {
        const row = rows[r];
        let rowMaxLines = 1;

        const formattedRowCells = [];
        for (let c = 0; c < numCols; c++) {
          const cell = row[c] || { text: '' };
          const lines = formatCellContent(cell.tokens, cell.text, colWidths[c] - cellPadding * 2, false);
          if (lines.length > rowMaxLines) rowMaxLines = lines.length;
          formattedRowCells.push(lines);
        }

        const cellHeight = Math.max(rowMaxLines * rowLineHeightMm + 3.4, 7);
        checkPageBreak(cellHeight);

        // Zebra background fill
        if (r % 2 === 1) {
          doc.setFillColor(248, 250, 252);
          doc.rect(MARGIN_LEFT, currentY, CONTENT_WIDTH, cellHeight, 'F');
        }

        let cellX = MARGIN_LEFT;
        for (let c = 0; c < numCols; c++) {
          const colW = colWidths[c];
          const lines = formattedRowCells[c];

          // Cell border
          doc.setDrawColor(226, 232, 240);
          doc.setLineWidth(0.2);
          doc.rect(cellX, currentY, colW, cellHeight, 'S');

          // Render formatted lines
          let textY = currentY + 3.8;
          for (const line of lines) {
            let itemX = cellX + cellPadding;
            for (const item of line) {
              if (!item.text) continue;
              setFont(item.style, item.size, item.font);

              if (item.isCode) {
                doc.setFillColor(241, 245, 249);
                doc.roundedRect(itemX - 0.3, textY - item.size * 0.28, item.width + 0.6, item.size * 0.36, 0.3, 0.3, 'F');
                doc.setTextColor(153, 27, 27);
              } else if (item.link) {
                doc.setTextColor(37, 99, 235);
              } else {
                doc.setTextColor(bodyRgb[0], bodyRgb[1], bodyRgb[2]);
              }

              doc.text(item.text, itemX, textY);
              itemX += item.width;
            }
            textY += rowLineHeightMm;
          }

          cellX += colW;
        }

        currentY += cellHeight;
      }

      currentY += 4;
    } else if (token.type === 'hr') {
      checkPageBreak(6);
      doc.setDrawColor(203, 213, 225);
      doc.setLineWidth(0.3);
      doc.line(MARGIN_LEFT, currentY + 1.5, MARGIN_LEFT + CONTENT_WIDTH, currentY + 1.5);
      currentY += 5;
    } else if (token.type === 'space') {
      currentY += 1.5;
    }
  }

  // 6. Running Header and Footer Pass across all content pages
  const totalPages = doc.getNumberOfPages();
  const startPage = settings.includeCoverPage ? 2 : 1;
  const totalContentPages = settings.includeCoverPage ? Math.max(1, totalPages - 1) : totalPages;

  for (let p = startPage; p <= totalPages; p++) {
    doc.setPage(p);
    const contentPageNum = p - (settings.includeCoverPage ? 1 : 0);

    // 1. Running Header
    if (settings.includeHeader) {
      setFont('bold', 8.5, 'helvetica');
      doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);

      if (settings.includeTayanaBranding) {
        const brandTitle = 'Tayana Academy';
        doc.text(brandTitle, MARGIN_LEFT, 12.5);
        const brandW = doc.getTextWidth(brandTitle);

        setFont('normal', 7.5, 'helvetica');
        doc.setTextColor(100, 116, 139);
        doc.text('|', MARGIN_LEFT + brandW + 2.5, 12.5);
        doc.text('tayanaacademy.com', MARGIN_LEFT + brandW + 5.5, 12.5);
      } else {
        doc.text('Document', MARGIN_LEFT, 12.5);
      }

      const headerRight = settings.headerText || (settings.includeTayanaBranding ? 'https://tayanaacademy.com/' : '');
      if (headerRight) {
        setFont('normal', 7.5, 'helvetica');
        doc.setTextColor(100, 116, 139);
        doc.text(headerRight, PAGE_WIDTH - MARGIN_RIGHT, 12.5, { align: 'right' });
      }

      // Divider Line
      doc.setDrawColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
      doc.setLineWidth(0.35);
      doc.line(MARGIN_LEFT, 15, PAGE_WIDTH - MARGIN_RIGHT, 15);
    }

    // 2. Running Footer
    if (settings.includePageNumbers || settings.footerText || settings.includeTayanaBranding) {
      // Divider Line
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.line(MARGIN_LEFT, 283, PAGE_WIDTH - MARGIN_RIGHT, 283);

      setFont('normal', 7.5, 'helvetica');
      doc.setTextColor(100, 116, 139);

      const footerLeft =
        settings.footerText ||
        (settings.includeTayanaBranding
          ? 'All rights reserved. Tayana Academy | Confidential Document'
          : 'All rights reserved.');
      doc.text(footerLeft, MARGIN_LEFT, 288);

      if (settings.includePageNumbers) {
        doc.text(`Page ${contentPageNum} of ${totalContentPages}`, PAGE_WIDTH - MARGIN_RIGHT, 288, { align: 'right' });
      }
    }
  }

  // 7. Output Final PDF as Blob
  return doc.output('blob');
}
