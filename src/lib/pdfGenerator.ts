import jsPDF from 'jspdf';
import { marked, Tokens } from 'marked';
import { DocxThemeSettings, DEFAULT_THEME_SETTINGS } from '../types';
import { renderMermaidSvg, isMermaidCode, rasterizeSvgToPngDataUrl, normalizeMermaidInMarkdown } from './mermaidRenderer';
import { loadImageData, extractImageInfoFromToken, extractImageInfoFromHtml } from './imageLoader';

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
 * Sanitizes Unicode characters, box-drawing glyphs, arrows, and extended symbols
 * into crisp standard ASCII equivalents compatible with standard PDF fonts (WinAnsi encoding)
 * to prevent corruption into '%' or illegible characters.
 */
function cleanPdfText(text: string): string {
  if (!text) return '';
  return text
    // Box drawing corners, intersections, junctions -> '+'
    .replace(/[┌┐└┘╔╗╚╝┬┴┼├┤╦╩╬╠╣╒╕╘╛╓╖╙╜╞╡╫╪╭╮╯╰╱╲╳]/g, '+')
    // Box drawing horizontal lines and dashes -> '-'
    .replace(/[─═━┄┅┈┉╍—–˗‒―]/g, '-')
    // Box drawing vertical lines and pipes -> '|'
    .replace(/[│║┃┆┊╎╏╽╿]/g, '|')
    // Bidirectional and directional arrows - preserve exact single-character column width for ASCII art!
    .replace(/[↔⇄⇋⇌⬄⇔]/g, '<>')
    .replace(/[→⇒⇢⇨➔➜➝➞➡⇾]/g, '>')
    .replace(/[←⇐⇠⇦⬅]/g, '<')
    .replace(/[↑⇑⇧⬆▲]/g, '^')
    .replace(/[↓⇓⇩⬇▼]/g, 'v')
    .replace(/[▶►]/g, '>')
    .replace(/[◀◄]/g, '<')
    // Checkmarks and crosses
    .replace(/[✓✔☑]/g, '[x]')
    .replace(/[✗✘✕☒✖]/g, '[ ]')
    // Bullets, stars, and markers
    .replace(/[•●○◦∙⦿⦾★☆✦✧]/g, '*')
    // Blocks, shades, and bars
    .replace(/[█▓▒░▀▄▌▐■□▪▫▬▭▮▯▰▱]/g, '#')
    // Quotes & typographic punctuation
    .replace(/[“”„«»]/g, '"')
    .replace(/[‘’‚‹›′]/g, "'")
    .replace(/…/g, '...')
    .replace(/·/g, '.')
    // Math & common symbols
    .replace(/©/g, '(c)')
    .replace(/®/g, '(R)')
    .replace(/™/g, '(TM)')
    .replace(/°/g, ' deg')
    .replace(/±/g, '+/-')
    .replace(/×/g, 'x')
    .replace(/÷/g, '/')
    .replace(/≠/g, '!=')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/≈/g, '~')
    .replace(/∞/g, 'inf')
    .replace(/µ/g, 'u')
    .replace(/π/g, 'pi')
    // Strip zero-width, byte order marks, and non-printable control codes
    .replace(/[\u200B-\u200F\u2028-\u202F\uFEFF\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/🎓/g, '')
    .replace(/[ℹ💡⚠️❗🚨📌📝⚡🎯🚀🔍]/g, '')
    // Fallback for any other unsupported Unicode characters
    .replace(/[^\x00-\x7F\xA0-\xFF]/g, ' ');
}


interface InlineChunk {
  text: string;
  bold: boolean;
  italic: boolean;
  isCode: boolean;
  link: string | null;
  isSpace: boolean;
  isBreak?: boolean;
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
    if (!tokenList || !Array.isArray(tokenList)) return;

    for (const t of tokenList) {
      if (!t) continue;

      // Skip block-level tokens inside inline extractor to prevent markdown code leakage
      if (
        t.type === 'code' ||
        t.type === 'list' ||
        t.type === 'table' ||
        t.type === 'blockquote' ||
        t.type === 'hr' ||
        t.type === 'space'
      ) {
        continue;
      }

      if (t.type === 'strong') {
        const subTokens =
          t.tokens && t.tokens.length > 0
            ? t.tokens
            : t.text
            ? marked.Lexer.lexInline(t.text)
            : [];
        walk(subTokens, { ...inherited, bold: true });
      } else if (t.type === 'em') {
        const subTokens =
          t.tokens && t.tokens.length > 0
            ? t.tokens
            : t.text
            ? marked.Lexer.lexInline(t.text)
            : [];
        walk(subTokens, { ...inherited, italic: true });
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
        const subTokens =
          t.tokens && t.tokens.length > 0
            ? t.tokens
            : t.text
            ? marked.Lexer.lexInline(t.text)
            : [];
        walk(subTokens, { ...inherited, link: t.href || inherited.link });
      } else if (t.type === 'del') {
        const subTokens =
          t.tokens && t.tokens.length > 0
            ? t.tokens
            : t.text
            ? marked.Lexer.lexInline(t.text)
            : [];
        walk(subTokens, inherited);
      } else if (t.type === 'br') {
        chunks.push({
          text: '',
          bold: inherited.bold,
          italic: inherited.italic,
          isCode: inherited.isCode,
          link: inherited.link,
          isSpace: false,
          isBreak: true,
        });
      } else if (t.tokens && t.tokens.length > 0) {
        // Recurse into nested token array
        walk(t.tokens, inherited);
      } else if (t.type === 'text') {
        const raw = t.text || '';
        // If text contains unparsed markdown symbols (e.g. **bold**, *italic*, `code`), lex inline
        if (/(\*\*|__|\*|_|`|\[|~~)/.test(raw)) {
          const inlines = marked.Lexer.lexInline(raw);
          if (inlines.length > 1 || (inlines.length === 1 && inlines[0].type !== 'text')) {
            walk(inlines, inherited);
            continue;
          }
        }
        const cleaned = cleanPdfText(raw);
        const parts = cleaned.split(/(\s+)/);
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
      } else if (t.raw || t.text) {
        const raw = t.raw || t.text || '';
        if (/(\*\*|__|\*|_|`|\[|~~)/.test(raw)) {
          const inlines = marked.Lexer.lexInline(raw);
          if (inlines.length > 1 || (inlines.length === 1 && inlines[0].type !== 'text')) {
            walk(inlines, inherited);
            continue;
          }
        }
        const cleaned = cleanPdfText(raw);
        const parts = cleaned.split(/(\s+)/);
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

  // Helper to wrap measured inline chunks strictly within maxWidth, splitting overly long words/URLs/paths so text never overflows the page
  type MeasuredChunk = InlineChunk & {
    width: number;
    style: 'normal' | 'bold' | 'italic' | 'bolditalic';
    font: 'helvetica' | 'times' | 'courier';
    size: number;
  };

  const splitChunkToFit = (chunk: MeasuredChunk, limitWidth: number): MeasuredChunk[] => {
    const safeLimit = Math.max(6, limitWidth);
    if (chunk.isSpace || chunk.isBreak || chunk.width <= safeLimit || chunk.text.length <= 1) {
      return [chunk];
    }

    setFont(chunk.style, chunk.size, chunk.font);
    const segments: MeasuredChunk[] = [];
    let remaining = chunk.text;

    while (remaining.length > 0) {
      const fullWidth = doc.getTextWidth(remaining);
      if (fullWidth <= safeLimit) {
        segments.push({ ...chunk, text: remaining, width: fullWidth });
        break;
      }

      // Binary search for the longest prefix that fits within safeLimit
      let low = 1;
      let high = remaining.length;
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        if (doc.getTextWidth(remaining.slice(0, mid)) <= safeLimit) {
          low = mid;
        } else {
          high = mid - 1;
        }
      }

      let cutIdx = Math.max(1, low);

      // Prefer breaking after natural delimiters (/, -, _, ., ?, &, =, ,, :) in the second half of the slice
      if (cutIdx < remaining.length && cutIdx > 4) {
        const slice = remaining.slice(0, cutIdx);
        const delimIdx = Math.max(
          slice.lastIndexOf('/'),
          slice.lastIndexOf('-'),
          slice.lastIndexOf('_'),
          slice.lastIndexOf('.'),
          slice.lastIndexOf('?'),
          slice.lastIndexOf('&'),
          slice.lastIndexOf('='),
          slice.lastIndexOf(','),
          slice.lastIndexOf(':')
        );
        if (delimIdx >= Math.floor(cutIdx * 0.45)) {
          cutIdx = delimIdx + 1;
        }
      }

      const part = remaining.slice(0, cutIdx);
      const partWidth = doc.getTextWidth(part);
      segments.push({ ...chunk, text: part, width: partWidth });
      remaining = remaining.slice(cutIdx);
    }

    return segments;
  };

  const wrapMeasuredChunks = (measuredChunks: MeasuredChunk[], maxWidth: number): MeasuredChunk[][] => {
    // Keep a small right safety buffer (0.8mm) to account for inline code pills and kerning
    const safeMaxWidth = Math.max(8, maxWidth - 0.8);
    const lines: MeasuredChunk[][] = [];
    let curLine: MeasuredChunk[] = [];
    let curLineWidth = 0;

    for (const rawChunk of measuredChunks) {
      if (rawChunk.isBreak) {
        lines.push(curLine);
        curLine = [];
        curLineWidth = 0;
        continue;
      }

      // Skip leading whitespace at the beginning of a line
      if (rawChunk.isSpace && curLine.length === 0) {
        continue;
      }

      // Account for inline code background padding (+0.8mm) when checking fit
      const effectiveWidth = rawChunk.isCode && !rawChunk.isSpace ? rawChunk.width + 0.8 : rawChunk.width;

      // If this single token alone is wider than the entire available line width, break it into fitting pieces
      if (!rawChunk.isSpace && effectiveWidth > safeMaxWidth) {
        const pieces = splitChunkToFit(rawChunk, rawChunk.isCode ? safeMaxWidth - 0.8 : safeMaxWidth);
        for (const piece of pieces) {
          const pieceEffectiveW = piece.isCode ? piece.width + 0.8 : piece.width;
          if (curLineWidth + pieceEffectiveW > safeMaxWidth && curLine.length > 0) {
            lines.push(curLine);
            curLine = [piece];
            curLineWidth = pieceEffectiveW;
          } else {
            curLine.push(piece);
            curLineWidth += pieceEffectiveW;
          }
        }
        continue;
      }

      if (curLineWidth + effectiveWidth > safeMaxWidth && curLine.length > 0) {
        lines.push(curLine);
        curLine = rawChunk.isSpace ? [] : [rawChunk];
        curLineWidth = rawChunk.isSpace ? 0 : effectiveWidth;
      } else {
        curLine.push(rawChunk);
        curLineWidth += effectiveWidth;
      }
    }

    if (curLine.length > 0) {
      lines.push(curLine);
    }

    return lines;
  };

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
    const measuredChunks: MeasuredChunk[] = chunks.map((c) => {
      const style: 'normal' | 'bold' | 'italic' | 'bolditalic' =
        forcedStyle || (c.bold && c.italic ? 'bolditalic' : c.bold ? 'bold' : c.italic ? 'italic' : 'normal');
      const font = c.isCode ? 'courier' : baseFont;
      const size = c.isCode ? fontSizePt * 0.92 : fontSizePt;
      setFont(style, size, font);
      const width = c.isBreak ? 0 : doc.getTextWidth(c.text);
      return { ...c, width, style, font, size };
    });

    // Strict word + long-token wrapping within page bounds
    const lines = wrapMeasuredChunks(measuredChunks, maxWidth);

    // Render lines into PDF stream
    for (const line of lines) {
      checkPageBreak(lineHeightMm);

      let curX = startX;
      for (const item of line) {
        setFont(item.style, item.size, item.font);

        if (item.isCode) {
          // Inline Code: render soft background pill (only for non-space words)
          if (!item.isSpace) {
            doc.setFillColor(241, 245, 249);
            doc.roundedRect(curX - 0.4, currentY - item.size * 0.28, item.width + 0.8, item.size * 0.38, 0.4, 0.4, 'F');
          }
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

  // 4. Render Code Block (Mermaid Diagram or Formatted Syntax Box with Pagination)
  const renderCodeBlock = async (
    codeText: string,
    lang: string | undefined,
    startX = MARGIN_LEFT,
    blockWidth = CONTENT_WIDTH
  ) => {
    const isMermaid = (lang && /mermaid/i.test(lang)) || isMermaidCode(codeText);

    if (isMermaid) {
      try {
        const svgMarkup = await renderMermaidSvg(codeText);
        const pngResult = await rasterizeSvgToPngDataUrl(svgMarkup);

        if (pngResult && pngResult.width > 0 && pngResult.height > 0) {
          const maxW = blockWidth - 4;
          const maxH = PAGE_HEIGHT - MARGIN_TOP - MARGIN_BOTTOM - 20;
          const aspect = pngResult.height / pngResult.width;
          let renderW = Math.min(maxW, pngResult.width * 0.264583);
          if (renderW < 100) renderW = Math.min(maxW, 140);
          let renderH = renderW * aspect;

          if (renderH > maxH) {
            renderH = maxH;
            renderW = renderH / aspect;
          }

          checkPageBreak(renderH + 10);

          // Diagram background card
          doc.setFillColor(255, 255, 255);
          doc.setDrawColor(226, 232, 240);
          doc.setLineWidth(0.3);
          doc.roundedRect(startX, currentY, blockWidth, renderH + 8, 2, 2, 'FD');

          const imgX = startX + (blockWidth - renderW) / 2;
          doc.addImage(pngResult.dataUrl, 'PNG', imgX, currentY + 4, renderW, renderH, undefined, 'FAST');

          currentY += renderH + 12;
          return;
        }
      } catch (e) {
        console.warn('Mermaid PDF render fallback to code:', e);
      }
    }

    // Standard Code Block
    const rawLines = (codeText || '').split('\n');
    const cleanedRawLines = rawLines.map((rawLine) =>
      cleanPdfText(rawLine).replace(/\t/g, '    ')
    );

    // Detect if this block contains ASCII box drawings, architecture diagrams, arrows, or tables
    const isAsciiDiagram = cleanedRawLines.some(
      (line) =>
        /^[+\-|│─┌┐└┘═║╔╗╚╝\s]{4,}/.test(line) ||
        /[+\-|│─]{3,}/.test(line) ||
        /\|.*\|.*\|/.test(line) ||
        /\+[-=+]+\+/.test(line) ||
        /\[.*\]\s*->\s*\[.*\]/.test(line) ||
        /--+>/.test(line)
    );

    const maxTextWidth = blockWidth - 8;

    // Measure maximum line text width at base 8.5 pt font
    setFont('normal', 8.5, 'courier');
    let maxLineWidthAtBase = 0;
    for (const line of cleanedRawLines) {
      const w = doc.getTextWidth(line);
      if (w > maxLineWidthAtBase) maxLineWidthAtBase = w;
    }

    // Dynamic auto-scaling font size to ensure code / diagram fits without line wrapping
    let codeFontSize = 8.5;
    if (maxLineWidthAtBase > maxTextWidth) {
      // Calculate font size that fits maxLineWidth into maxTextWidth with a 2% buffer
      const scaleRatio = (maxTextWidth * 0.98) / maxLineWidthAtBase;
      const calculatedPt = 8.5 * scaleRatio;
      // For diagrams, allow scaling down to 4.2pt so up to 135+ chars fit per line!
      const minPt = isAsciiDiagram ? 4.2 : 5.5;
      codeFontSize = Math.max(minPt, Math.min(8.5, Math.floor(calculatedPt * 10) / 10));
    }

    setFont('normal', codeFontSize, 'courier');
    const lineHeight = Math.max(2.6, codeFontSize * 0.48);

    const wrappedLines: string[] = [];
    for (const cleanLine of cleanedRawLines) {
      if (doc.getTextWidth(cleanLine) <= maxTextWidth) {
        wrappedLines.push(cleanLine);
      } else {
        // For ASCII diagrams, do not split/wrap lines if possible, because wrapping shatters the box grid
        if (isAsciiDiagram) {
          wrappedLines.push(cleanLine);
        } else {
          const subLines = doc.splitTextToSize(cleanLine, maxTextWidth);
          wrappedLines.push(...subLines);
        }
      }
    }

    // Continuous flow: remove blank page concept by avoiding premature page breaks.
    // Fill current page with code lines and flow seamlessly across page boundaries.
    const minStartRoom = lineHeight + 7.0;
    if (MAX_CONTENT_Y - currentY < minStartRoom) {
      doc.addPage('a4', 'portrait');
      currentY = MARGIN_TOP;
    }

    // Multi-page segmented rendering
    let lineIdx = 0;
    while (lineIdx < wrappedLines.length) {
      const pageRemaining = MAX_CONTENT_Y - currentY;
      const linesPossible = Math.max(1, Math.floor((pageRemaining - 8.0) / lineHeight));
      const countThisPage = Math.min(linesPossible, wrappedLines.length - lineIdx);
      const boxHeightThisPage = countThisPage * lineHeight + 6.0;

      const boxStartY = currentY;

      // Draw background container
      doc.setFillColor(codeBgRgb[0], codeBgRgb[1], codeBgRgb[2]);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.roundedRect(startX, boxStartY, blockWidth, boxHeightThisPage, 1.5, 1.5, 'FD');

      // Left Accent Line
      doc.setFillColor(secondaryRgb[0], secondaryRgb[1], secondaryRgb[2]);
      doc.rect(startX, boxStartY, 1.2, boxHeightThisPage, 'F');

      setFont('normal', codeFontSize, 'courier');
      doc.setTextColor(15, 23, 42);

      let textY = boxStartY + codeFontSize * 0.38 + 1.2;
      for (let l = 0; l < countThisPage; l++) {
        const line = wrappedLines[lineIdx + l];
        doc.text(line, startX + 3.5, textY);
        textY += lineHeight;
      }

      lineIdx += countThisPage;

      if (lineIdx < wrappedLines.length) {
        doc.addPage('a4', 'portrait');
        currentY = MARGIN_TOP;
      } else {
        // Final segment: advance currentY beyond the bottom of the container with proper margin!
        currentY = boxStartY + boxHeightThisPage + 4.5;
      }
    }
  };

  /**
   * Helper to load, scale, and render images (from URLs, base64, or markdown tokens)
   */
  const renderImageBlock = async (imgSrc: string, altText?: string, titleText?: string): Promise<boolean> => {
    try {
      const imgResult = await loadImageData(imgSrc);
      if (!imgResult || imgResult.width <= 0 || imgResult.height <= 0) return false;

      const aspect = imgResult.height / imgResult.width;
      let renderW = Math.min(CONTENT_WIDTH, imgResult.width * 0.264583);
      if (renderW > CONTENT_WIDTH) renderW = CONTENT_WIDTH;
      if (renderW < 75 && imgResult.width > 240) renderW = Math.min(CONTENT_WIDTH, 140);
      let renderH = renderW * aspect;

      const maxH = 175;
      if (renderH > maxH) {
        renderH = maxH;
        renderW = renderH / aspect;
      }

      const caption = titleText || altText;
      const neededHeight = renderH + (caption ? 16 : 8);
      checkPageBreak(neededHeight);

      const imgX = MARGIN_LEFT + (CONTENT_WIDTH - renderW) / 2;

      // Image container border
      doc.setFillColor(255, 255, 255);
      doc.setDrawColor(226, 232, 240);
      doc.setLineWidth(0.3);
      doc.roundedRect(imgX - 0.5, currentY - 0.5, renderW + 1, renderH + 1, 1.2, 1.2, 'FD');

      doc.addImage(imgResult.dataUrl, imgResult.format, imgX, currentY, renderW, renderH, undefined, 'FAST');
      currentY += renderH + 3.5;

      if (caption && caption.trim().length > 0) {
        setFont('italic', 8.5, baseFont);
        doc.setTextColor(100, 116, 139);
        const cleanCaption = cleanPdfText(caption.trim());
        const capLines = doc.splitTextToSize(cleanCaption, renderW + 15);
        for (const cl of capLines) {
          doc.text(cl, MARGIN_LEFT + CONTENT_WIDTH / 2, currentY, { align: 'center' });
          currentY += 3.8;
        }
      }
      currentY += 4.0;
      return true;
    } catch (e) {
      console.warn('PDF image rendering error:', e);
      return false;
    }
  };

  // 5. Parse Markdown into Abstract Syntax Tree (AST) tokens using normalized Markdown text
  const normalizedMarkdown = normalizeMermaidInMarkdown(markdownText);
  const tokens = marked.lexer(normalizedMarkdown);

  // Helper to format tokens into wrapped lines with exact widths and styles
  const formatTokensToWrappedLines = (
    tokenList: any[],
    maxWidth: number,
    fontSizePt = settings.fontSizePt || 10,
    forceItalic = false
  ) => {
    const chunks = extractInlineChunks(tokenList);
    if (chunks.length === 0) return [];

    const measuredChunks: MeasuredChunk[] = chunks.map((c) => {
      const style: 'normal' | 'bold' | 'italic' | 'bolditalic' =
        c.bold && (c.italic || forceItalic)
          ? 'bolditalic'
          : c.bold
          ? 'bold'
          : c.italic || forceItalic
          ? 'italic'
          : 'normal';
      const font = c.isCode ? 'courier' : baseFont;
      const size = c.isCode ? fontSizePt * 0.92 : fontSizePt;
      setFont(style, size, font);
      const width = c.isBreak ? 0 : doc.getTextWidth(c.text);
      return { ...c, width, style, font, size };
    });

    return wrapMeasuredChunks(measuredChunks, maxWidth);
  };

  // 6. Main Sequential Vector Layout Engine
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];

    if (token.type === 'heading') {
      const depth = token.depth;
      const headingTokens = token.tokens || [{ type: 'text', text: token.text }];

      if (depth === 1) {
        checkPageBreak(16);
        if (currentY > MARGIN_TOP) currentY += 4.0;

        renderInlineParagraph(headingTokens, MARGIN_LEFT, CONTENT_WIDTH, 17, 1.25, primaryRgb, 'bold');

        // Crisp underline positioned safely below text baseline (No Descender Clipping!)
        doc.setDrawColor(203, 213, 225);
        doc.setLineWidth(0.35);
        doc.line(MARGIN_LEFT, currentY + 0.5, MARGIN_LEFT + CONTENT_WIDTH, currentY + 0.5);
        currentY += 4.5;
      } else if (depth === 2) {
        checkPageBreak(12);
        if (currentY > MARGIN_TOP) currentY += 3.2;

        renderInlineParagraph(headingTokens, MARGIN_LEFT, CONTENT_WIDTH, 13.5, 1.25, secondaryRgb, 'bold');
        currentY += 2.5;
      } else if (depth === 3) {
        checkPageBreak(10);
        if (currentY > MARGIN_TOP) currentY += 2.5;

        renderInlineParagraph(headingTokens, MARGIN_LEFT, CONTENT_WIDTH, 11.5, 1.25, [30, 41, 59], 'bold');
        currentY += 2.0;
      } else {
        checkPageBreak(8);
        if (currentY > MARGIN_TOP) currentY += 2.0;

        renderInlineParagraph(headingTokens, MARGIN_LEFT, CONTENT_WIDTH, 10.5, 1.25, [51, 65, 85], 'bold');
        currentY += 2.0;
      }
    } else if (token.type === 'image') {
      const imgToken = token as any;
      await renderImageBlock(imgToken.href, imgToken.text, imgToken.title);
    } else if (token.type === 'html') {
      const imgInfo = extractImageInfoFromHtml(token.text);
      if (imgInfo) {
        await renderImageBlock(imgInfo.src, imgInfo.alt, imgInfo.title);
      }
    } else if (token.type === 'paragraph') {
      if (isMermaidCode(token.text || '')) {
        if (currentY > MARGIN_TOP) currentY += 1.5;
        await renderCodeBlock(token.text || '', 'mermaid', MARGIN_LEFT, CONTENT_WIDTH);
        continue;
      }
      const imgInfo = extractImageInfoFromToken(token);
      if (imgInfo) {
        const didRender = await renderImageBlock(imgInfo.src, imgInfo.alt, imgInfo.title);
        if (didRender) continue;
      }
      checkPageBreak(5);
      renderInlineParagraph(token.tokens || [{ type: 'text', text: token.text }], MARGIN_LEFT, CONTENT_WIDTH);
      currentY += 3.0;
    } else if (token.type === 'list') {
      const renderList = async (listToken: Tokens.List, nestLevel = 0) => {
        const isOrdered = listToken.ordered;
        const startNum = listToken.start || 1;
        const baseIndent = MARGIN_LEFT + 2 + Math.min(nestLevel * 6, 48);

        for (let itemIdx = 0; itemIdx < listToken.items.length; itemIdx++) {
          const item = listToken.items[itemIdx];
          checkPageBreak(8);

          const isTask = typeof item.checked === 'boolean';
          const indentX = baseIndent;

          // Identify all sub-tokens inside this list item
          const itemTokens: any[] =
            item.tokens && item.tokens.length > 0
              ? (item.tokens as any[])
              : [{ type: 'text', text: item.text }];

          const firstToken: any = itemTokens[0];
          const subsequentTokens: any[] = itemTokens.slice(1);

          let textX = indentX;
          if (isTask) {
            // Checkbox Task Item: Draw Crisp Vector Checkbox Square
            const boxSize = 3.5;
            const boxY = currentY - 2.8;

            if (item.checked) {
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
              doc.setFillColor(255, 255, 255);
              doc.setDrawColor(148, 163, 184);
              doc.setLineWidth(0.3);
              doc.roundedRect(indentX, boxY, boxSize, boxSize, 0.6, 0.6, 'FD');
            }

            textX = indentX + 5.5;
          } else if (isOrdered) {
            // Numbered list (e.g. "1. ")
            setFont('bold', settings.fontSizePt || 10, baseFont);
            doc.setTextColor(primaryRgb[0], primaryRgb[1], primaryRgb[2]);
            const numLabel = `${startNum + itemIdx}.`;
            doc.text(numLabel, indentX, currentY);
            textX = indentX + 6.5;
          } else {
            // Bullet list (Crisp Vector Bullet Dot)
            doc.setFillColor(secondaryRgb[0], secondaryRgb[1], secondaryRgb[2]);
            doc.circle(indentX + 1.6, currentY - 1.2, 0.75, 'F');
            textX = indentX + 5;
          }

          const textWidth = CONTENT_WIDTH - (textX - MARGIN_LEFT);

          // Render the primary inline token
          if (firstToken.type === 'code') {
            await renderCodeBlock(firstToken.text || '', firstToken.lang, textX, textWidth);
          } else if (firstToken.tokens && firstToken.tokens.length > 0) {
            renderInlineParagraph(firstToken.tokens, textX, textWidth);
          } else {
            renderInlineParagraph([firstToken], textX, textWidth);
          }

          // Render any subsequent block tokens inside this item (e.g. nested code blocks, sublists, paragraphs)
          for (const sub of subsequentTokens) {
            if (sub.type === 'code') {
              currentY += 1.5;
              await renderCodeBlock(sub.text || '', sub.lang, textX, textWidth);
            } else if (sub.type === 'list') {
              currentY += 1.5;
              await renderList(sub as Tokens.List, nestLevel + 1);
            } else if (sub.type === 'paragraph' || sub.type === 'text') {
              currentY += 1.5;
              renderInlineParagraph(sub.tokens || [{ type: 'text', text: sub.text }], textX, textWidth);
            } else if (sub.type === 'blockquote') {
              currentY += 1.5;
              renderInlineParagraph(sub.tokens || [{ type: 'text', text: sub.text }], textX + 2, textWidth - 2, undefined, undefined, [75, 85, 99], 'italic');
            }
          }

          currentY += 2.0;
        }
        if (nestLevel === 0) currentY += 3.0;
      };

      await renderList(token as Tokens.List, 0);
    } else if (token.type === 'blockquote') {
      const rawText = token.text || token.raw || '';

      // Check for GitHub Callout / Alert: [!NOTE], [!TIP], [!IMPORTANT], [!WARNING], [!CAUTION]
      const alertMatch = rawText.match(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\s*([^\n\r]*))?/i);
      const isAlert = !!alertMatch;
      const alertType = isAlert ? alertMatch[1].toLowerCase() : '';
      let alertTitleCandidate = isAlert && alertMatch[2] ? alertMatch[2].trim() : '';

      interface AlertTheme {
        label: string;
        borderColor: [number, number, number];
        bgColor: [number, number, number];
        titleColor: [number, number, number];
        iconSymbol: string;
      }

      const alertThemes: Record<string, AlertTheme> = {
        note: {
          label: 'Note',
          borderColor: [37, 99, 235], // Blue
          bgColor: [239, 246, 255],
          titleColor: [29, 78, 216],
          iconSymbol: 'i',
        },
        tip: {
          label: 'Tip',
          borderColor: [5, 150, 105], // Emerald
          bgColor: [236, 253, 245],
          titleColor: [4, 120, 87],
          iconSymbol: '*',
        },
        important: {
          label: 'Important',
          borderColor: [124, 58, 237], // Purple
          bgColor: [245, 243, 255],
          titleColor: [109, 40, 217],
          iconSymbol: '!',
        },
        warning: {
          label: 'Warning',
          borderColor: [217, 119, 6], // Amber
          bgColor: [255, 251, 235],
          titleColor: [180, 83, 9],
          iconSymbol: '!',
        },
        caution: {
          label: 'Caution',
          borderColor: [220, 38, 38], // Rose/Red
          bgColor: [254, 242, 242],
          titleColor: [185, 28, 28],
          iconSymbol: 'x',
        },
      };

      const theme: AlertTheme = isAlert && alertThemes[alertType]
        ? alertThemes[alertType]
        : {
            label: '',
            borderColor: primaryRgb,
            bgColor: [248, 250, 252],
            titleColor: primaryRgb,
            iconSymbol: '',
          };

      const bqTokens = token.tokens && token.tokens.length > 0
        ? [...token.tokens]
        : [{ type: 'paragraph', tokens: [{ type: 'text', text: token.text || '' }] }];

      // Remove the [!NOTE] tag from the first paragraph
      if (isAlert && bqTokens.length > 0) {
        const first = bqTokens[0] as any;
        if (first.tokens && first.tokens.length > 0) {
          const firstSub = first.tokens[0];
          if (firstSub && typeof firstSub.text === 'string') {
            firstSub.text = firstSub.text.replace(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\s*[^\n\r]*)?[\r\n]*/i, '');
          }
          if (firstSub && !firstSub.text?.trim() && first.tokens.length > 1) {
            first.tokens.shift();
          }
          // If the next token is strong, e.g. **Summary Takeaways**, extract it as the title candidate
          if (!alertTitleCandidate && first.tokens[0]?.type === 'strong') {
            const strongTok = first.tokens.shift();
            alertTitleCandidate = strongTok.text || (strongTok.tokens ? strongTok.tokens.map((t: any) => t.text).join('') : '');
          }
        } else if (typeof first.text === 'string') {
          first.text = first.text.replace(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\s*[^\n\r]*)?[\r\n]*/i, '');
        }
      }

      const alertFinalTitle = isAlert
        ? alertTitleCandidate ? `${theme.label}: ${alertTitleCandidate}` : theme.label
        : '';

      const padLeft = 6.0;
      const padRight = 4.5;
      const padTop = 4.0;
      const padBottom = 4.0;
      const bqTextWidth = CONTENT_WIDTH - padLeft - padRight;
      const fontSizePt = settings.fontSizePt || 10;
      const lineHeightMm = fontSizePt * 0.3528 * (settings.lineSpacing || 1.32);
      const headerHeight = isAlert ? 7.0 : 0;

      // Extract lines for each paragraph
      const paragraphLineGroups: (ReturnType<typeof formatTokensToWrappedLines>)[] = [];

      for (const sub of bqTokens) {
        const subAny = sub as any;
        let subTokens: any[] = [];
        if (subAny.type === 'paragraph' && subAny.tokens) {
          subTokens = subAny.tokens;
        } else if (subAny.tokens && subAny.tokens.length > 0) {
          subTokens = subAny.tokens;
        } else {
          const raw = subAny.text || subAny.raw || '';
          if (raw.trim()) {
            subTokens = marked.Lexer.lexInline(raw);
          }
        }

        if (subTokens.length > 0) {
          const lines = formatTokensToWrappedLines(subTokens, bqTextWidth, fontSizePt, !isAlert);
          if (lines.length > 0) {
            paragraphLineGroups.push(lines);
          }
        }
      }

      // If no lines found, fallback to raw text
      if (paragraphLineGroups.length === 0 && rawText.trim()) {
        const cleaned = cleanPdfText(rawText.replace(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]/i, '').trim());
        if (cleaned) {
          const fallbackTokens = marked.Lexer.lexInline(cleaned);
          const lines = formatTokensToWrappedLines(fallbackTokens, bqTextWidth, fontSizePt, !isAlert);
          if (lines.length > 0) paragraphLineGroups.push(lines);
        }
      }

      // Calculate total height of blockquote
      let totalLinesCount = 0;
      for (const group of paragraphLineGroups) {
        totalLinesCount += group.length;
      }
      const paragraphGapsCount = Math.max(0, paragraphLineGroups.length - 1);
      const totalBlockHeight = padTop + headerHeight + (totalLinesCount * lineHeightMm) + (paragraphGapsCount * 2.2) + padBottom;

      const maxPageRoom = MAX_CONTENT_Y - MARGIN_TOP;

      // CASE A: The blockquote fits entirely on the current page
      if (currentY + totalBlockHeight <= MAX_CONTENT_Y) {
        const boxStartY = currentY;

        // Draw background container
        doc.setFillColor(theme.bgColor[0], theme.bgColor[1], theme.bgColor[2]);
        doc.setDrawColor(226, 232, 240);
        doc.setLineWidth(0.25);
        doc.roundedRect(MARGIN_LEFT, boxStartY, CONTENT_WIDTH, totalBlockHeight, 1.5, 1.5, 'FD');

        // Draw left accent bar
        doc.setFillColor(theme.borderColor[0], theme.borderColor[1], theme.borderColor[2]);
        doc.rect(MARGIN_LEFT, boxStartY, 1.5, totalBlockHeight, 'F');

        let drawY = boxStartY + padTop + 2.5;

        // Render Callout Header
        if (isAlert) {
          const badgeX = MARGIN_LEFT + padLeft;
          const badgeY = drawY - 0.8;

          // Vector badge circle
          doc.setFillColor(theme.borderColor[0], theme.borderColor[1], theme.borderColor[2]);
          doc.circle(badgeX + 1.8, badgeY + 1.2, 2.0, 'F');

          // Vector badge symbol
          setFont('bold', 7.5, 'helvetica');
          doc.setTextColor(255, 255, 255);
          doc.text(theme.iconSymbol, badgeX + 1.8, badgeY + 2.0, { align: 'center' });

          // Callout Title
          setFont('bold', 9.5, baseFont);
          doc.setTextColor(theme.titleColor[0], theme.titleColor[1], theme.titleColor[2]);
          doc.text(cleanPdfText(alertFinalTitle), badgeX + 5.2, badgeY + 2.0);

          drawY += headerHeight;
        }

        // Render Paragraph Lines
        for (let gIdx = 0; gIdx < paragraphLineGroups.length; gIdx++) {
          if (gIdx > 0) drawY += 2.2;
          const lines = paragraphLineGroups[gIdx];

          for (const line of lines) {
            let curX = MARGIN_LEFT + padLeft;
            for (const item of line) {
              setFont(item.style, item.size, item.font);

              if (item.isCode) {
                if (!item.isSpace) {
                  doc.setFillColor(241, 245, 249);
                  doc.roundedRect(curX - 0.4, drawY - item.size * 0.28, item.width + 0.8, item.size * 0.38, 0.4, 0.4, 'F');
                }
                doc.setTextColor(153, 27, 27);
              } else if (item.link) {
                doc.setTextColor(37, 99, 235);
              } else if (isAlert) {
                doc.setTextColor(30, 41, 59); // Crisp slate-800 for callouts
              } else {
                doc.setTextColor(71, 85, 105); // Slate-600 italic for regular quotes
              }

              doc.text(item.text, curX, drawY);

              if (item.link) {
                doc.link(curX, drawY - item.size * 0.35, item.width, item.size * 0.4, { url: item.link });
              }

              curX += item.width;
            }
            drawY += lineHeightMm;
          }
        }

        // Advance currentY beyond the container with consistent rhythm
        currentY = boxStartY + totalBlockHeight + 4.5;
      } else {
        // CASE B: Massive blockquote spanning multiple pages
        const allLines: (typeof paragraphLineGroups[0][0])[] = [];
        for (let gIdx = 0; gIdx < paragraphLineGroups.length; gIdx++) {
          allLines.push(...paragraphLineGroups[gIdx]);
        }

        const minBlockquoteStart = padTop + padBottom + (isAlert ? headerHeight : 0) + lineHeightMm * 1.5;
        if (MAX_CONTENT_Y - currentY < minBlockquoteStart) {
          doc.addPage('a4', 'portrait');
          currentY = MARGIN_TOP;
        }

        let lineIdx = 0;
        let isFirstSegment = true;

        while (lineIdx < allLines.length) {
          const segHeaderH = isFirstSegment && isAlert ? headerHeight : 0;
          const spaceLeft = MAX_CONTENT_Y - currentY - padTop - padBottom - segHeaderH;
          const linesThisSeg = Math.max(1, Math.min(Math.floor(spaceLeft / lineHeightMm), allLines.length - lineIdx));
          const segHeight = padTop + segHeaderH + (linesThisSeg * lineHeightMm) + padBottom;

          const segStartY = currentY;

          // Draw container for this page segment
          doc.setFillColor(theme.bgColor[0], theme.bgColor[1], theme.bgColor[2]);
          doc.setDrawColor(226, 232, 240);
          doc.setLineWidth(0.25);
          doc.roundedRect(MARGIN_LEFT, segStartY, CONTENT_WIDTH, segHeight, 1.5, 1.5, 'FD');

          doc.setFillColor(theme.borderColor[0], theme.borderColor[1], theme.borderColor[2]);
          doc.rect(MARGIN_LEFT, segStartY, 1.5, segHeight, 'F');

          let drawY = segStartY + padTop + 2.5;

          if (isFirstSegment && isAlert) {
            const badgeX = MARGIN_LEFT + padLeft;
            const badgeY = drawY - 0.8;

            doc.setFillColor(theme.borderColor[0], theme.borderColor[1], theme.borderColor[2]);
            doc.circle(badgeX + 1.8, badgeY + 1.2, 2.0, 'F');

            setFont('bold', 7.5, 'helvetica');
            doc.setTextColor(255, 255, 255);
            doc.text(theme.iconSymbol, badgeX + 1.8, badgeY + 2.0, { align: 'center' });

            setFont('bold', 9.5, baseFont);
            doc.setTextColor(theme.titleColor[0], theme.titleColor[1], theme.titleColor[2]);
            doc.text(cleanPdfText(alertFinalTitle), badgeX + 5.2, badgeY + 2.0);

            drawY += headerHeight;
          }

          for (let l = 0; l < linesThisSeg; l++) {
            const line = allLines[lineIdx + l];
            let curX = MARGIN_LEFT + padLeft;
            for (const item of line) {
              setFont(item.style, item.size, item.font);
              if (item.isCode) {
                if (!item.isSpace) {
                  doc.setFillColor(241, 245, 249);
                  doc.roundedRect(curX - 0.4, drawY - item.size * 0.28, item.width + 0.8, item.size * 0.38, 0.4, 0.4, 'F');
                }
                doc.setTextColor(153, 27, 27);
              } else if (item.link) {
                doc.setTextColor(37, 99, 235);
              } else if (isAlert) {
                doc.setTextColor(30, 41, 59);
              } else {
                doc.setTextColor(71, 85, 105);
              }
              doc.text(item.text, curX, drawY);
              curX += item.width;
            }
            drawY += lineHeightMm;
          }

          lineIdx += linesThisSeg;
          isFirstSegment = false;

          if (lineIdx < allLines.length) {
            doc.addPage('a4', 'portrait');
            currentY = MARGIN_TOP;
          } else {
            currentY = segStartY + segHeight + 4.5;
          }
        }
      }
    } else if (token.type === 'code') {
      if (currentY > MARGIN_TOP) currentY += 1.5;
      await renderCodeBlock(token.text || '', token.lang, MARGIN_LEFT, CONTENT_WIDTH);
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

        const measuredChunks: MeasuredChunk[] = chunks.map((c) => {
          const style: 'normal' | 'bold' | 'italic' | 'bolditalic' =
            isHeader ? 'bold' : (c.bold && c.italic ? 'bolditalic' : c.bold ? 'bold' : c.italic ? 'italic' : 'normal');
          const font = c.isCode ? 'courier' : baseFont;
          const size = c.isCode ? fontSizePt * 0.92 : fontSizePt;
          setFont(style, size, font);
          const width = c.isBreak ? 0 : doc.getTextWidth(c.text);
          return { ...c, width, style, font, size };
        });

        const lines = wrapMeasuredChunks(measuredChunks, maxWidth);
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
