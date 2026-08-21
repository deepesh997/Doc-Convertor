export interface MarkdownFileItem {
  id: string;
  name: string;
  relativePath?: string;
  sourceType: 'markdown' | 'docx' | 'pdf';
  size: number;
  content: string;
  updatedAt: Date;
  status: 'idle' | 'converting' | 'converted' | 'error';
  docxBlob?: Blob;
  pdfBlob?: Blob;
  wordCount: number;
  charCount: number;
  errorMessage?: string;
}

export type FontPreset = 'Calibri' | 'Arial' | 'Times New Roman' | 'Georgia' | 'Aptos' | 'Segoe UI' | 'Garamond';

export type MarginPreset = 'standard' | 'narrow' | 'wide';

export type LineSpacingPreset = 1.0 | 1.15 | 1.5 | 2.0;

export interface DocxThemeSettings {
  fontFamily: FontPreset;
  codeFontFamily: string;
  fontSizePt: number; // e.g. 11
  headingColor: string; // Hex color without #, e.g. '1E3A8A'
  heading2Color: string;
  bodyTextColor: string; // e.g. '1F2937'
  lineSpacing: LineSpacingPreset;
  marginPreset: MarginPreset;
  includeCoverPage: boolean;
  coverTitle?: string;
  coverSubtitle?: string;
  authorName?: string;
  includePageNumbers: boolean;
  includeHeader: boolean;
  headerText?: string;
  footerText?: string;
  includeTayanaBranding: boolean;
  codeBlockBackground: string; // e.g. 'F3F4F6'
  tableHeaderBg: string; // e.g. 'E5E7EB'
  highlightColor: string; // e.g. 'FEF08A'
}

export const DEFAULT_THEME_SETTINGS: DocxThemeSettings = {
  fontFamily: 'Calibri',
  codeFontFamily: 'Consolas',
  fontSizePt: 11,
  headingColor: '1E3A8A', // Deep navy blue
  heading2Color: '2563EB', // Royal blue
  bodyTextColor: '1F2937', // Dark slate gray
  lineSpacing: 1.15,
  marginPreset: 'standard',
  includeCoverPage: false,
  coverTitle: '',
  coverSubtitle: '',
  authorName: 'Tayana Academy',
  includePageNumbers: true,
  includeHeader: true,
  headerText: 'https://tayanaacademy.com/',
  footerText: 'All rights reserved. Tayana Academy • Confidential Document',
  includeTayanaBranding: true,
  codeBlockBackground: 'F3F4F6',
  tableHeaderBg: 'E5E7EB',
  highlightColor: 'FEF08A',
};
