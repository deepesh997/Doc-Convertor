import TurndownService from 'turndown';
// @ts-ignore
import { gfm } from 'turndown-plugin-gfm';
import mammoth from 'mammoth';
import { normalizeMermaidInMarkdown } from './mermaidRenderer';

// Initialize Turndown service with GFM plugin for tables, strikethrough, etc.
const turndownService = new TurndownService({
  headingStyle: 'atx',
  hr: '---',
  bulletListMarker: '-',
  codeBlockStyle: 'fenced',
  emDelimiter: '_',
  strongDelimiter: '**',
});

turndownService.use(gfm);

// Custom Turndown rules for improved markdown formatting
turndownService.addRule('underline', {
  filter: ['u', 'ins'],
  replacement: (content) => `<u>${content}</u>`,
});

turndownService.addRule('highlight', {
  filter: ['mark'],
  replacement: (content) => `==${content}==`,
});

/**
 * Converts a Word (.docx) file ArrayBuffer into Markdown string.
 */
export async function convertDocxToMarkdown(arrayBuffer: ArrayBuffer): Promise<string> {
  const result = await mammoth.convertToHtml(
    { arrayBuffer },
    {
      styleMap: [
        "p[style-name='Heading 1'] => h1:fresh",
        "p[style-name='Heading 2'] => h2:fresh",
        "p[style-name='Heading 3'] => h3:fresh",
        "p[style-name='Heading 4'] => h4:fresh",
        "p[style-name='Heading 5'] => h5:fresh",
        "p[style-name='Heading 6'] => h6:fresh",
        "p[style-name='Title'] => h1:fresh",
        "p[style-name='Subtitle'] => p.subtitle:fresh",
        "p[style-name='Quote'] => blockquote:fresh",
        "p[style-name='Code'] => pre > code:fresh",
        "r[style-name='Strong'] => strong",
        "r[style-name='Emphasis'] => em",
        "r[style-name='Code'] => code",
      ],
    }
  );

  const html = result.value || '';
  if (!html.trim()) {
    return '# Converted Document\n\n*(Empty Word document)*';
  }

  let markdown = turndownService.turndown(html);

  // Post-clean markdown
  markdown = markdown
    .replace(/\n{3,}/g, '\n\n') // Remove excessive empty lines
    .trim();

  return normalizeMermaidInMarkdown(markdown);
}
