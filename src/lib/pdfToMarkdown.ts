import * as pdfjsLib from 'pdfjs-dist';
import { isPageArtifactLine, normalizeMermaidInMarkdown } from './mermaidRenderer';

// Configure PDF.js worker using unpkg / cdnjs or local asset fallback
if (typeof window !== 'undefined') {
  try {
    // Try setting workerSrc with modern unpkg/cdnjs fallback matching pdfjsLib version
    const version = pdfjsLib.version || '4.10.38';
    pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${version}/pdf.worker.min.mjs`;
  } catch (e) {
    console.warn('PDF.js worker initialization warning:', e);
  }
}

interface TextItemObj {
  str: string;
  dir?: string;
  width?: number;
  height: number;
  transform: number[]; // [scaleX, skewY, skewX, scaleY, transX, transY]
  fontName?: string;
  hasEOL?: boolean;
}

/**
 * Converts a PDF file ArrayBuffer into structured Markdown.
 */
export async function convertPdfToMarkdown(arrayBuffer: ArrayBuffer): Promise<string> {
  const loadingTask = pdfjsLib.getDocument({
    data: arrayBuffer,
    useSystemFonts: true,
  });

  const pdf = await loadingTask.promise;
  const numPages = pdf.numPages;
  const pageMarkdownList: string[] = [];

  // Determine average body font size across the document to infer headings
  let allFontHeights: number[] = [];

  for (let pageNum = 1; pageNum <= Math.min(numPages, 5); pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    for (const item of textContent.items as TextItemObj[]) {
      if (item.str && item.str.trim() && item.height) {
        allFontHeights.push(Math.round(item.height));
      }
    }
  }

  // Calculate median/mode font size
  let bodyFontSize = 10;
  if (allFontHeights.length > 0) {
    allFontHeights.sort((a, b) => a - b);
    bodyFontSize = allFontHeights[Math.floor(allFontHeights.length / 2)] || 10;
  }

  for (let pageNum = 1; pageNum <= numPages; pageNum++) {
    const page = await pdf.getPage(pageNum);
    const textContent = await page.getTextContent();
    const items = textContent.items as TextItemObj[];

    if (items.length === 0) {
      continue;
    }

    // Group items by line based on Y-coordinate (transform[5])
    interface LineGroup {
      y: number;
      fontSize: number;
      text: string;
      isBold: boolean;
    }

    const lines: LineGroup[] = [];
    const yTolerance = 4; // points tolerance to consider on the same line

    for (const item of items) {
      if (!item.str) continue;
      const text = item.str;
      const y = Math.round(item.transform ? item.transform[5] : 0);
      const fontSize = Math.round(item.height || (item.transform ? Math.abs(item.transform[0]) : 10));
      const fontName = (item.fontName || '').toLowerCase();
      const isBold = fontName.includes('bold') || fontName.includes('black') || fontName.includes('heavy') || fontName.includes('700');

      // Find if line exists within tolerance
      const existingLine = lines.find((l) => Math.abs(l.y - y) <= yTolerance);
      if (existingLine) {
        // Append text with a space if needed
        const needsSpace = !existingLine.text.endsWith(' ') && !text.startsWith(' ');
        existingLine.text += (needsSpace ? ' ' : '') + text;
        if (fontSize > existingLine.fontSize) {
          existingLine.fontSize = fontSize;
        }
        if (isBold) existingLine.isBold = true;
      } else {
        lines.push({
          y,
          fontSize,
          text,
          isBold,
        });
      }
    }

    // Sort lines top to bottom (higher Y in PDF coordinate space is higher up on page)
    lines.sort((a, b) => b.y - a.y);

    const pageLines: string[] = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      let lineText = line.text.trim();
      if (!lineText) continue;

      // Skip running headers, footers, and page numbers
      if (isPageArtifactLine(lineText)) continue;

      // Detect Headings based on font size comparison with body font
      const ratio = line.fontSize / (bodyFontSize || 10);

      if (ratio >= 1.6 && lineText.length < 120) {
        pageLines.push(`\n# ${lineText}\n`);
      } else if (ratio >= 1.3 && lineText.length < 140) {
        pageLines.push(`\n## ${lineText}\n`);
      } else if (ratio >= 1.15 && (line.isBold || lineText.length < 100)) {
        pageLines.push(`\n### ${lineText}\n`);
      } else if (line.isBold && lineText.length < 90 && !lineText.endsWith('.')) {
        pageLines.push(`\n#### ${lineText}\n`);
      } else if (/^([•\-\*]|\d+\.)\s+/.test(lineText)) {
        // List item
        pageLines.push(lineText);
      } else if (/^[•\-\*]/.test(lineText)) {
        pageLines.push(`- ${lineText.replace(/^[•\-\*]\s*/, '')}`);
      } else {
        pageLines.push(lineText);
      }
    }

    const pageContent = pageLines.join('\n');
    if (pageContent.trim()) {
      pageMarkdownList.push(pageContent);
    }
  }

  if (pageMarkdownList.length === 0) {
    return '# Converted PDF Document\n\n*(No text content extracted from PDF)*';
  }

  // Join pages seamlessly without artificial dividers breaking multi-page diagrams/code blocks
  let result = pageMarkdownList.join('\n\n');

  // Clean up duplicate spaces and extra blank lines
  result = result
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return normalizeMermaidInMarkdown(result);
}
