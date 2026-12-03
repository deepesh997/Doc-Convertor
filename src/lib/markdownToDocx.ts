import {
  Document,
  Packer,
  Paragraph,
  TextRun,
  HeadingLevel,
  Table,
  TableRow,
  TableCell,
  WidthType,
  BorderStyle,
  AlignmentType,
  ShadingType,
  ExternalHyperlink,
  Header,
  Footer,
  PageNumber,
  convertInchesToTwip,
  PageBreak,
  TabStopType,
  TabStopPosition,
  ImageRun,
} from 'docx';
import { marked } from 'marked';
import { DocxThemeSettings, DEFAULT_THEME_SETTINGS } from '../types';
import { renderMermaidSvg, isMermaidCode, rasterizeSvgToPngDataUrl, normalizeMermaidInMarkdown } from './mermaidRenderer';
import { loadImageData, extractImageInfoFromToken, extractImageInfoFromHtml } from './imageLoader';

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1];
  const binaryString = atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

async function createDocxMermaidParagraph(codeText: string): Promise<Paragraph | null> {
  try {
    const svgMarkup = await renderMermaidSvg(codeText);
    const pngResult = await rasterizeSvgToPngDataUrl(svgMarkup);
    if (pngResult && pngResult.width > 0 && pngResult.height > 0) {
      const maxW = 550; // max width in docx pt
      const aspect = pngResult.height / pngResult.width;
      let renderW = Math.min(maxW, pngResult.width * 0.6);
      if (renderW < 240) renderW = Math.min(maxW, 360);
      let renderH = renderW * aspect;

      if (renderH > 520) {
        renderH = 520;
        renderW = renderH / aspect;
      }

      const imageBytes = dataUrlToUint8Array(pngResult.dataUrl);
      return new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 180, after: 180 },
        children: [
          new ImageRun({
            data: imageBytes,
            transformation: {
              width: Math.round(renderW),
              height: Math.round(renderH),
            },
            type: 'png',
          }),
        ],
      });
    }
  } catch (e) {
    console.warn('Mermaid DOCX render fallback to code:', e);
  }
  return null;
}

async function createDocxImageParagraphs(
  imgSrc: string,
  altText?: string,
  titleText?: string,
  settings: DocxThemeSettings = DEFAULT_THEME_SETTINGS
): Promise<Paragraph[]> {
  try {
    const imgData = await loadImageData(imgSrc);
    if (!imgData || imgData.width <= 0 || imgData.height <= 0) return [];

    const imageBytes = dataUrlToUint8Array(imgData.dataUrl);
    const maxW = 520;
    const aspect = imgData.height / imgData.width;
    let renderW = Math.min(maxW, imgData.width * 0.75);
    if (renderW < 200 && imgData.width > 200) renderW = 380;
    if (renderW > maxW) renderW = maxW;
    let renderH = renderW * aspect;
    if (renderH > 500) {
      renderH = 500;
      renderW = renderH / aspect;
    }

    const caption = titleText || altText;
    const result: Paragraph[] = [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 160, after: caption ? 60 : 160 },
        children: [
          new ImageRun({
            data: imageBytes,
            transformation: {
              width: Math.round(renderW),
              height: Math.round(renderH),
            },
            type: imgData.format === 'JPEG' ? 'jpg' : 'png',
          }),
        ],
      }),
    ];

    if (caption && caption.trim().length > 0) {
      result.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 40, after: 160 },
          children: [
            new TextRun({
              text: caption.trim(),
              font: settings.fontFamily,
              size: Math.max(14, (settings.fontSizePt - 1.5) * 2),
              italics: true,
              color: '64748B',
            }),
          ],
        })
      );
    }

    return result;
  } catch (e) {
    console.warn('Docx image generation error:', e);
    return [];
  }
}

/**
 * Ultra-fast word and character count calculation with zero string allocation
 */
export function getMarkdownStats(text: string) {
  if (!text) return { words: 0, chars: 0 };
  let words = 0;
  let inWord = false;
  const len = text.length;
  for (let i = 0; i < len; i++) {
    const code = text.charCodeAt(i);
    // Non-whitespace character (space=32, \t=9, \n=10, \r=13)
    if (code > 32) {
      if (!inWord) {
        words++;
        inWord = true;
      }
    } else {
      inWord = false;
    }
  }
  return { words, chars: len };
}

/**
 * Helper to get margins in twips (1 inch = 1440 twips)
 */
function getMarginTwips(preset: DocxThemeSettings['marginPreset']) {
  switch (preset) {
    case 'narrow':
      return { top: 720, bottom: 720, left: 720, right: 720 };
    case 'wide':
      return { top: 1440, bottom: 1440, left: 2160, right: 2160 };
    case 'standard':
    default:
      return { top: 1440, bottom: 1440, left: 1440, right: 1440 };
  }
}

/**
 * Helper to convert line spacing multiplier to docx twips line setting
 */
function getLineSpacingTwips(spacing: number) {
  return Math.round(spacing * 240);
}

/**
 * Recursively parses inline markdown tokens into docx TextRun or ExternalHyperlink objects.
 */
function parseInlineTokens(
  tokens: any[] | undefined,
  settings: DocxThemeSettings,
  inheritedStyle: {
    bold?: boolean;
    italics?: boolean;
    strike?: boolean;
    code?: boolean;
    color?: string;
  } = {}
): (TextRun | ExternalHyperlink)[] {
  if (!tokens || tokens.length === 0) return [];

  const runs: (TextRun | ExternalHyperlink)[] = [];

  for (const token of tokens) {
    if (
      token.type === 'code' ||
      token.type === 'list' ||
      token.type === 'table' ||
      token.type === 'blockquote' ||
      token.type === 'hr' ||
      token.type === 'space'
    ) {
      continue;
    }

    switch (token.type) {
      case 'text':
      case 'escape': {
        if (token.tokens && token.tokens.length > 0) {
          runs.push(...parseInlineTokens(token.tokens, settings, inheritedStyle));
        } else {
          const rawText = token.text || token.raw || '';
          if (/(\*\*|__|\*|_|`|\[|~~)/.test(rawText)) {
            const inlines = marked.Lexer.lexInline(rawText);
            if (inlines.length > 1 || (inlines.length === 1 && inlines[0].type !== 'text')) {
              runs.push(...parseInlineTokens(inlines, settings, inheritedStyle));
              break;
            }
          }
          runs.push(
            new TextRun({
              text: rawText,
              font: inheritedStyle.code ? settings.codeFontFamily : settings.fontFamily,
              size: settings.fontSizePt * 2,
              color: inheritedStyle.color || settings.bodyTextColor,
              bold: inheritedStyle.bold,
              italics: inheritedStyle.italics,
              strike: inheritedStyle.strike,
              shading: inheritedStyle.code
                ? { fill: settings.codeBlockBackground, type: ShadingType.CLEAR }
                : undefined,
            })
          );
        }
        break;
      }
      case 'strong': {
        runs.push(
          ...parseInlineTokens(token.tokens || [{ type: 'text', text: token.text }], settings, {
            ...inheritedStyle,
            bold: true,
          })
        );
        break;
      }
      case 'em': {
        runs.push(
          ...parseInlineTokens(token.tokens || [{ type: 'text', text: token.text }], settings, {
            ...inheritedStyle,
            italics: true,
          })
        );
        break;
      }
      case 'codespan': {
        runs.push(
          new TextRun({
            text: token.text || '',
            font: settings.codeFontFamily,
            size: (settings.fontSizePt - 1) * 2,
            color: '991B1B',
            shading: { fill: settings.codeBlockBackground, type: ShadingType.CLEAR },
            bold: inheritedStyle.bold,
          })
        );
        break;
      }
      case 'del': {
        runs.push(
          ...parseInlineTokens(token.tokens || [{ type: 'text', text: token.text }], settings, {
            ...inheritedStyle,
            strike: true,
          })
        );
        break;
      }
      case 'link': {
        const linkRuns = parseInlineTokens(token.tokens || [{ type: 'text', text: token.text }], settings, {
          ...inheritedStyle,
          color: '2563EB',
        });
        if (token.href) {
          runs.push(
            new ExternalHyperlink({
              children: linkRuns as TextRun[],
              link: token.href,
            })
          );
        } else {
          runs.push(...linkRuns);
        }
        break;
      }
      case 'br': {
        runs.push(
          new TextRun({
            text: '',
            break: 1,
          })
        );
        break;
      }
      default: {
        if (token.text) {
          runs.push(
            new TextRun({
              text: token.text,
              font: settings.fontFamily,
              size: settings.fontSizePt * 2,
              color: settings.bodyTextColor,
              bold: inheritedStyle.bold,
              italics: inheritedStyle.italics,
              strike: inheritedStyle.strike,
            })
          );
        }
        break;
      }
    }
  }

  return runs;
}

/**
 * Converts Markdown string into a styled Word Document (.docx) Blob
 */
export async function convertMarkdownToDocx(
  markdownText: string,
  settings: DocxThemeSettings = DEFAULT_THEME_SETTINGS
): Promise<Blob> {
  const normalizedMarkdown = normalizeMermaidInMarkdown(markdownText);
  const tokens = marked.lexer(normalizedMarkdown);
  const childrenElements: (Paragraph | Table)[] = [];

  const lineSpacingTwips = getLineSpacingTwips(settings.lineSpacing);

  // Optional Cover Page
  if (settings.includeCoverPage) {
    if (settings.includeTayanaBranding) {
      childrenElements.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 1800, after: 360 },
          children: [
            new TextRun({
              text: 'TAYANA ACADEMY',
              font: settings.fontFamily,
              size: 26,
              bold: true,
              color: settings.headingColor || '1E3A8A',
            }),
          ],
        })
      );
    }

    childrenElements.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: settings.includeTayanaBranding ? 720 : 2880, after: 360 },
        children: [
          new TextRun({
            text: settings.coverTitle || 'Document Title',
            font: settings.fontFamily,
            size: 64,
            bold: true,
            color: settings.headingColor,
          }),
        ],
      })
    );

    if (settings.coverSubtitle) {
      childrenElements.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 720 },
          children: [
            new TextRun({
              text: settings.coverSubtitle,
              font: settings.fontFamily,
              size: 32,
              italics: true,
              color: '4B5563',
            }),
          ],
        })
      );
    }

    const authorDisplay = settings.authorName || (settings.includeTayanaBranding ? 'Tayana Academy' : '');
    if (authorDisplay) {
      childrenElements.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 1440, after: 360 },
          children: [
            new TextRun({
              text: `Prepared by: ${authorDisplay}`,
              font: settings.fontFamily,
              size: 24,
              color: '6B7280',
            }),
          ],
        })
      );
    }

    if (settings.includeTayanaBranding) {
      childrenElements.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 200, after: 720 },
          children: [
            new TextRun({
              text: 'https://tayanaacademy.com/',
              font: settings.fontFamily,
              size: 20,
              color: '2563EB',
            }),
          ],
        })
      );
    }

    // Page break after cover page
    childrenElements.push(new Paragraph({ children: [new PageBreak()] }));
  }

  // Parse Block Tokens
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];

    switch (token.type) {
      case 'heading': {
        const depth = token.depth;
        let headingLevel: (typeof HeadingLevel)[keyof typeof HeadingLevel] = HeadingLevel.HEADING_1;
        let fontSizePt = settings.fontSizePt + 10;
        let color = settings.headingColor;

        if (depth === 2) {
          headingLevel = HeadingLevel.HEADING_2;
          fontSizePt = settings.fontSizePt + 6;
          color = settings.heading2Color;
        } else if (depth === 3) {
          headingLevel = HeadingLevel.HEADING_3;
          fontSizePt = settings.fontSizePt + 3;
          color = '1F2937';
        } else if (depth === 4) {
          headingLevel = HeadingLevel.HEADING_4;
          fontSizePt = settings.fontSizePt + 1;
          color = '374151';
        } else if (depth >= 5) {
          headingLevel = HeadingLevel.HEADING_5;
          fontSizePt = settings.fontSizePt;
          color = '4B5563';
        }

        const inlineRuns = parseInlineTokens(token.tokens, settings, {
          bold: true,
          color,
        });

        childrenElements.push(
          new Paragraph({
            heading: headingLevel,
            spacing: { before: depth === 1 ? 360 : 240, after: 120 },
            keepNext: true,
            children: inlineRuns.length > 0 ? inlineRuns : [
              new TextRun({
                text: token.text,
                font: settings.fontFamily,
                size: fontSizePt * 2,
                bold: true,
                color,
              }),
            ],
          })
        );
        break;
      }

      case 'image': {
        const imgToken = token as any;
        const imgParagraphs = await createDocxImageParagraphs(imgToken.href, imgToken.text, imgToken.title, settings);
        if (imgParagraphs && imgParagraphs.length > 0) {
          childrenElements.push(...imgParagraphs);
        }
        break;
      }

      case 'html': {
        const imgInfo = extractImageInfoFromHtml(token.text);
        if (imgInfo) {
          const imgParagraphs = await createDocxImageParagraphs(imgInfo.src, imgInfo.alt, imgInfo.title, settings);
          if (imgParagraphs && imgParagraphs.length > 0) {
            childrenElements.push(...imgParagraphs);
            break;
          }
        }
        if (token.raw) {
          childrenElements.push(
            new Paragraph({
              spacing: { before: 80, after: 120, line: lineSpacingTwips },
              children: [
                new TextRun({
                  text: token.raw.trim(),
                  font: settings.fontFamily,
                  size: settings.fontSizePt * 2,
                  color: settings.bodyTextColor,
                }),
              ],
            })
          );
        }
        break;
      }

      case 'paragraph': {
        if (isMermaidCode(token.text || '')) {
          const mermaidPara = await createDocxMermaidParagraph(token.text || '');
          if (mermaidPara) {
            childrenElements.push(mermaidPara);
            break;
          }
        }
        const imgInfo = extractImageInfoFromToken(token);
        if (imgInfo) {
          const imgParagraphs = await createDocxImageParagraphs(imgInfo.src, imgInfo.alt, imgInfo.title, settings);
          if (imgParagraphs && imgParagraphs.length > 0) {
            childrenElements.push(...imgParagraphs);
            break;
          }
        }
        const inlineRuns = parseInlineTokens(token.tokens, settings);
        childrenElements.push(
          new Paragraph({
            spacing: { before: 80, after: 140, line: lineSpacingTwips },
            children: inlineRuns,
          })
        );
        break;
      }

      case 'blockquote': {
        const quoteText = token.text || token.raw || '';
        const alertMatch = quoteText.match(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\s*([^\n\r]*))?/i);
        const isAlert = !!alertMatch;
        const alertType = isAlert ? alertMatch[1].toLowerCase() : '';
        let alertTitleCandidate = isAlert && alertMatch[2] ? alertMatch[2].trim() : '';

        const alertThemes: Record<string, { label: string; borderColor: string; bgColor: string; titleColor: string }> = {
          note: { label: 'Note', borderColor: '2563EB', bgColor: 'EFF6FF', titleColor: '1D4ED8' },
          tip: { label: 'Tip', borderColor: '059669', bgColor: 'ECFDF5', titleColor: '047857' },
          important: { label: 'Important', borderColor: '7C3AED', bgColor: 'F5F3FF', titleColor: '6D28D9' },
          warning: { label: 'Warning', borderColor: 'D97706', bgColor: 'FFFBEB', titleColor: 'B45309' },
          caution: { label: 'Caution', borderColor: 'DC2626', bgColor: 'FEF2F2', titleColor: 'B91C1C' },
        };

        const theme = isAlert && alertThemes[alertType]
          ? alertThemes[alertType]
          : { label: '', borderColor: settings.headingColor || '2563EB', bgColor: 'F8FAFC', titleColor: settings.headingColor || '2563EB' };

        let cleanQuote = quoteText;
        if (isAlert) {
          cleanQuote = cleanQuote.replace(/^\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\s*[^\n\r]*)?[\r\n]*/i, '');
          const strongMatch = cleanQuote.match(/^\s*\*\*([^*]+)\*\*[\r\n]*/);
          if (strongMatch && !alertTitleCandidate) {
            alertTitleCandidate = strongMatch[1].trim();
            cleanQuote = cleanQuote.substring(strongMatch[0].length);
          }
        }

        const alertFinalTitle = isAlert
          ? alertTitleCandidate ? `${theme.label}: ${alertTitleCandidate}` : theme.label
          : '';

        const lines = cleanQuote.split('\n').filter((l: string) => l.trim().length > 0);

        // Header paragraph for callout
        if (isAlert && alertFinalTitle) {
          childrenElements.push(
            new Paragraph({
              indent: { left: convertInchesToTwip(0.35) },
              spacing: { before: 140, after: 40 },
              border: {
                left: {
                  color: theme.borderColor,
                  space: 12,
                  style: BorderStyle.SINGLE,
                  size: 24,
                },
              },
              children: [
                new TextRun({
                  text: alertFinalTitle,
                  font: settings.fontFamily,
                  size: (settings.fontSizePt || 10) * 2,
                  bold: true,
                  color: theme.titleColor,
                }),
              ],
            })
          );
        }

        lines.forEach((line: string, index: number) => {
          const blockquoteTokens = marked.lexer(line);
          let inlineRuns: (TextRun | ExternalHyperlink)[] = [];
          if (blockquoteTokens[0] && (blockquoteTokens[0] as any).tokens) {
            inlineRuns = parseInlineTokens((blockquoteTokens[0] as any).tokens, settings, {
              italics: !isAlert,
              color: isAlert ? '1E293B' : '4B5563',
            });
          } else {
            inlineRuns = [
              new TextRun({
                text: line,
                font: settings.fontFamily,
                size: settings.fontSizePt * 2,
                italics: !isAlert,
                color: isAlert ? '1E293B' : '4B5563',
              }),
            ];
          }

          childrenElements.push(
            new Paragraph({
              indent: { left: convertInchesToTwip(0.35) },
              spacing: {
                before: !isAlert && index === 0 ? 140 : 40,
                after: index === lines.length - 1 ? 140 : 40,
              },
              border: {
                left: {
                  color: theme.borderColor,
                  space: 12,
                  style: BorderStyle.SINGLE,
                  size: 24,
                },
              },
              children: inlineRuns,
            })
          );
        });
        break;
      }

      case 'code': {
        const codeText = token.text || '';
        const isMermaid = (token.lang && /mermaid/i.test(token.lang)) || isMermaidCode(codeText);

        if (isMermaid) {
          const mermaidPara = await createDocxMermaidParagraph(codeText);
          if (mermaidPara) {
            childrenElements.push(mermaidPara);
            break;
          }
        }

        const codeLines = codeText.split('\n');
        const cleanedDocxLines = codeLines.map((l: string) => l.replace(/\t/g, '    '));

        let maxDocxLineLen = 0;
        for (const l of cleanedDocxLines) {
          if (l.length > maxDocxLineLen) maxDocxLineLen = l.length;
        }

        // Auto-scale font size for wide ASCII diagrams in Word
        let docxCodeFontSize = (settings.fontSizePt - 1.5) * 2;
        if (maxDocxLineLen > 70) {
          const ratio = 70 / maxDocxLineLen;
          docxCodeFontSize = Math.max(13, Math.round(docxCodeFontSize * ratio));
        }

        const codeParagraphs = cleanedDocxLines.map((line: string) => {
          return new Paragraph({
            spacing: { before: 15, after: 15, line: 220 },
            indent: { left: convertInchesToTwip(0.12) },
            children: [
              new TextRun({
                text: line || ' ',
                font: settings.codeFontFamily || 'Consolas',
                size: docxCodeFontSize,
                color: '1E293B',
              }),
            ],
          });
        });

        const codeTable = new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              cantSplit: false,
              children: [
                new TableCell({
                  shading: { fill: settings.codeBlockBackground, type: ShadingType.CLEAR },
                  margins: {
                    top: convertInchesToTwip(0.12),
                    bottom: convertInchesToTwip(0.12),
                    left: convertInchesToTwip(0.15),
                    right: convertInchesToTwip(0.15),
                  },
                  borders: {
                    top: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
                    bottom: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
                    left: { style: BorderStyle.SINGLE, size: 12, color: settings.heading2Color },
                    right: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
                  },
                  children: codeParagraphs,
                }),
              ],
            }),
          ],
        });

        childrenElements.push(codeTable);

        childrenElements.push(
          new Paragraph({ spacing: { before: 60, after: 120 }, children: [] })
        );
        break;
      }

      case 'list': {
        const items = token.items || [];
        const isOrdered = token.ordered;

        for (let idx = 0; idx < items.length; idx++) {
          const item = items[idx];
          const itemTokens =
            item.tokens && item.tokens.length > 0
              ? item.tokens
              : [{ type: 'text', text: item.text }];

          const firstToken = itemTokens[0];
          const subsequentTokens = itemTokens.slice(1);

          let firstInlineRuns: (TextRun | ExternalHyperlink)[] = [];
          if (firstToken.type === 'code') {
            firstInlineRuns = [
              new TextRun({
                text: firstToken.text || '',
                font: settings.codeFontFamily,
                size: (settings.fontSizePt - 1) * 2,
                color: '1E293B',
              }),
            ];
          } else if (firstToken.tokens && firstToken.tokens.length > 0) {
            firstInlineRuns = parseInlineTokens(firstToken.tokens, settings);
          } else {
            firstInlineRuns = parseInlineTokens(marked.Lexer.lexInline(firstToken.text || ''), settings);
          }

          const prefixRuns: TextRun[] = [];
          if (typeof item.checked === 'boolean') {
            prefixRuns.push(
              new TextRun({
                text: item.checked ? '[✓] ' : '[  ] ',
                font: settings.codeFontFamily,
                bold: true,
                color: item.checked ? '16A34A' : '9CA3AF',
              })
            );
          } else if (isOrdered) {
            prefixRuns.push(
              new TextRun({
                text: `${(token.start || 1) + idx}. `,
                font: settings.fontFamily,
                bold: true,
                color: settings.heading2Color,
              })
            );
          } else {
            prefixRuns.push(
              new TextRun({
                text: '• ',
                font: settings.fontFamily,
                bold: true,
                size: (settings.fontSizePt + 2) * 2,
                color: settings.heading2Color,
              })
            );
          }

          childrenElements.push(
            new Paragraph({
              indent: { left: convertInchesToTwip(0.3) },
              spacing: { before: 40, after: 60, line: lineSpacingTwips },
              children: [...prefixRuns, ...firstInlineRuns],
            })
          );

          // Handle subsequent tokens (e.g. code blocks or Mermaid diagrams inside list items)
          for (const sub of subsequentTokens) {
            if (sub.type === 'code') {
              const subCodeText = sub.text || '';
              const isSubMermaid = (sub.lang && /mermaid/i.test(sub.lang)) || isMermaidCode(subCodeText);
              if (isSubMermaid) {
                const mermaidPara = await createDocxMermaidParagraph(subCodeText);
                if (mermaidPara) {
                  childrenElements.push(mermaidPara);
                  continue;
                }
              }

              const codeLines = subCodeText.split('\n');
              const codeParagraphs = codeLines.map((line: string) => {
                return new Paragraph({
                  spacing: { before: 20, after: 20, line: 240 },
                  indent: { left: convertInchesToTwip(0.15) },
                  children: [
                    new TextRun({
                      text: line || ' ',
                      font: settings.codeFontFamily,
                      size: (settings.fontSizePt - 1.5) * 2,
                      color: '1E293B',
                    }),
                  ],
                });
              });

              const codeTable = new Table({
                width: { size: 95, type: WidthType.PERCENTAGE },
                rows: [
                  new TableRow({
                    children: [
                      new TableCell({
                        shading: { fill: settings.codeBlockBackground, type: ShadingType.CLEAR },
                        margins: {
                          top: convertInchesToTwip(0.1),
                          bottom: convertInchesToTwip(0.1),
                          left: convertInchesToTwip(0.15),
                          right: convertInchesToTwip(0.15),
                        },
                        borders: {
                          top: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
                          bottom: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
                          left: { style: BorderStyle.SINGLE, size: 12, color: settings.heading2Color },
                          right: { style: BorderStyle.SINGLE, size: 4, color: 'E2E8F0' },
                        },
                        children: codeParagraphs,
                      }),
                    ],
                  }),
                ],
              });

              childrenElements.push(codeTable);
              childrenElements.push(
                new Paragraph({ spacing: { before: 40, after: 60 }, children: [] })
              );
            } else if (sub.type === 'paragraph' || sub.type === 'text') {
              const subRuns = parseInlineTokens(sub.tokens || marked.Lexer.lexInline(sub.text || ''), settings);
              childrenElements.push(
                new Paragraph({
                  indent: { left: convertInchesToTwip(0.4) },
                  spacing: { before: 30, after: 40, line: lineSpacingTwips },
                  children: subRuns,
                })
              );
            }
          }
        }

        childrenElements.push(new Paragraph({ spacing: { after: 100 }, children: [] }));
        break;
      }

      case 'table': {
        const headerRow = token.header || [];
        const rowsData = token.rows || [];

        const tableRows: TableRow[] = [];

        if (headerRow.length > 0) {
          const headerCells = headerRow.map((cell: any) => {
            const inlineRuns = parseInlineTokens(cell.tokens, settings, { bold: true, color: '111827' });
            return new TableCell({
              shading: { fill: settings.tableHeaderBg, type: ShadingType.CLEAR },
              margins: {
                top: convertInchesToTwip(0.1),
                bottom: convertInchesToTwip(0.1),
                left: convertInchesToTwip(0.12),
                right: convertInchesToTwip(0.12),
              },
              children: [
                new Paragraph({
                  alignment: AlignmentType.LEFT,
                  children: inlineRuns.length > 0 ? inlineRuns : [
                    new TextRun({
                      text: cell.text,
                      font: settings.fontFamily,
                      bold: true,
                      size: settings.fontSizePt * 2,
                    }),
                  ],
                }),
              ],
            });
          });

          tableRows.push(
            new TableRow({
              tableHeader: true,
              children: headerCells,
            })
          );
        }

        rowsData.forEach((row: any[], rIdx: number) => {
          const isZebra = rIdx % 2 === 1;
          const dataCells = row.map((cell: any) => {
            const inlineRuns = parseInlineTokens(cell.tokens, settings);
            return new TableCell({
              shading: isZebra ? { fill: 'F9FAFB', type: ShadingType.CLEAR } : undefined,
              margins: {
                top: convertInchesToTwip(0.08),
                bottom: convertInchesToTwip(0.08),
                left: convertInchesToTwip(0.12),
                right: convertInchesToTwip(0.12),
              },
              children: [
                new Paragraph({
                  children: inlineRuns.length > 0 ? inlineRuns : [
                    new TextRun({
                      text: cell.text,
                      font: settings.fontFamily,
                      size: settings.fontSizePt * 2,
                      color: settings.bodyTextColor,
                    }),
                  ],
                }),
              ],
            });
          });

          tableRows.push(new TableRow({ children: dataCells }));
        });

        const docxTable = new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: {
            top: { style: BorderStyle.SINGLE, size: 6, color: 'D1D5DB' },
            bottom: { style: BorderStyle.SINGLE, size: 6, color: 'D1D5DB' },
            left: { style: BorderStyle.SINGLE, size: 6, color: 'D1D5DB' },
            right: { style: BorderStyle.SINGLE, size: 6, color: 'D1D5DB' },
            insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: 'E5E7EB' },
            insideVertical: { style: BorderStyle.SINGLE, size: 4, color: 'E5E7EB' },
          },
          rows: tableRows,
        });

        childrenElements.push(docxTable);
        childrenElements.push(new Paragraph({ spacing: { after: 140 }, children: [] }));
        break;
      }

      case 'hr': {
        childrenElements.push(
          new Paragraph({
            spacing: { before: 200, after: 200 },
            border: {
              bottom: {
                color: 'CBD5E1',
                space: 1,
                style: BorderStyle.SINGLE,
                size: 12,
              },
            },
            children: [],
          })
        );
        break;
      }

      case 'space': {
        break;
      }

      default: {
        if (token.raw) {
          childrenElements.push(
            new Paragraph({
              spacing: { before: 80, after: 120, line: lineSpacingTwips },
              children: [
                new TextRun({
                  text: token.raw.trim(),
                  font: settings.fontFamily,
                  size: settings.fontSizePt * 2,
                  color: settings.bodyTextColor,
                }),
              ],
            })
          );
        }
        break;
      }
    }
  }

  const headersObj: any = {};
  const footersObj: any = {};

  if (settings.includeHeader) {
    const headerRuns: TextRun[] = [];

    if (settings.includeTayanaBranding) {
      headerRuns.push(
        new TextRun({
          text: 'Tayana Academy',
          font: settings.fontFamily,
          size: 17,
          bold: true,
          color: settings.headingColor || '1E3A8A',
        })
      );

      const subHeader = settings.headerText || 'https://tayanaacademy.com/';
      headerRuns.push(
        new TextRun({
          text: `\t${subHeader}`,
          font: settings.fontFamily,
          size: 16,
          color: '94A3B8',
          italics: true,
        })
      );
    } else if (settings.headerText) {
      headerRuns.push(
        new TextRun({
          text: settings.headerText,
          font: settings.fontFamily,
          size: 17,
          color: '94A3B8',
          italics: true,
        })
      );
    }

    if (headerRuns.length > 0) {
      headersObj.default = new Header({
        children: [
          new Paragraph({
            tabStops: [
              {
                type: TabStopType.RIGHT,
                position: TabStopPosition.MAX,
              },
            ],
            border: {
              bottom: {
                color: 'E2E8F0',
                style: BorderStyle.SINGLE,
                size: 4,
                space: 4,
              },
            },
            children: headerRuns,
          }),
        ],
      });
    }
  }

  if (settings.includePageNumbers || settings.includeTayanaBranding || settings.footerText) {
    const footerRuns: TextRun[] = [];

    if (settings.includeTayanaBranding || settings.footerText) {
      const footText =
        settings.footerText || 'All rights reserved. Tayana Academy • Confidential Document';
      if (footText) {
        footerRuns.push(
          new TextRun({
            text: footText,
            font: settings.fontFamily,
            size: 16,
            color: '64748B',
          })
        );
      }
    }

    if (settings.includePageNumbers) {
      footerRuns.push(
        new TextRun({
          text: footerRuns.length > 0 ? '\tPage ' : 'Page ',
          font: settings.fontFamily,
          size: 16,
          color: '64748B',
        }),
        new TextRun({
          children: [PageNumber.CURRENT],
          font: settings.fontFamily,
          size: 16,
          color: '64748B',
        }),
        new TextRun({
          text: ' of ',
          font: settings.fontFamily,
          size: 16,
          color: '64748B',
        }),
        new TextRun({
          children: [PageNumber.TOTAL_PAGES],
          font: settings.fontFamily,
          size: 16,
          color: '64748B',
        })
      );
    }

    if (footerRuns.length > 0) {
      footersObj.default = new Footer({
        children: [
          new Paragraph({
            tabStops: [
              {
                type: TabStopType.RIGHT,
                position: TabStopPosition.MAX,
              },
            ],
            border: {
              top: {
                color: 'E2E8F0',
                style: BorderStyle.SINGLE,
                size: 4,
                space: 4,
              },
            },
            children: footerRuns,
          }),
        ],
      });
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {
          page: {
            margin: getMarginTwips(settings.marginPreset),
          },
        },
        headers: Object.keys(headersObj).length > 0 ? headersObj : undefined,
        footers: Object.keys(footersObj).length > 0 ? footersObj : undefined,
        children: childrenElements,
      },
    ],
  });

  return await Packer.toBlob(doc);
}
