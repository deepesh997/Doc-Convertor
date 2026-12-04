import React, { useState, useEffect } from 'react';
import {
  Download,
  Eye,
  Code,
  Layout,
  Clock,
  Check,
  Folder,
  FileType,
  Loader2,
  FileCode,
} from 'lucide-react';
import { marked } from 'marked';
import { MarkdownFileItem, DocxThemeSettings } from '../types';
import { processMermaidInHtml, normalizeMermaidInMarkdown } from '../lib/mermaidRenderer';
import { processAlertsInHtml } from '../lib/calloutRenderer';

interface MarkdownEditorPreviewProps {
  file: MarkdownFileItem;
  themeSettings: DocxThemeSettings;
  onContentChange: (id: string, newContent: string) => void;
  onDownloadMarkdown: (file: MarkdownFileItem) => void;
  onDownloadDocx: (file: MarkdownFileItem) => Promise<void> | void;
  onDownloadPdf: (file: MarkdownFileItem) => Promise<void> | void;
}

export const MarkdownEditorPreview: React.FC<MarkdownEditorPreviewProps> = ({
  file,
  themeSettings,
  onContentChange,
  onDownloadMarkdown,
  onDownloadDocx,
  onDownloadPdf,
}) => {
  const [viewMode, setViewMode] = useState<'split' | 'preview' | 'editor'>('split');
  const [copied, setCopied] = useState(false);
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [isGeneratingDocx, setIsGeneratingDocx] = useState(false);
  const [renderedHtml, setRenderedHtml] = useState<string>('');

  const handleDocxClick = async () => {
    setIsGeneratingDocx(true);
    try {
      await onDownloadDocx(file);
    } catch (err) {
      console.error('DOCX export failed:', err);
    } finally {
      setIsGeneratingDocx(false);
    }
  };

  const handlePdfClick = async () => {
    setIsGeneratingPdf(true);
    try {
      await onDownloadPdf(file);
    } catch (err) {
      console.error('PDF export failed:', err);
    } finally {
      setIsGeneratingPdf(false);
    }
  };

  // Compute stats
  const words = file.wordCount;
  const chars = file.charCount;
  const readingTime = Math.ceil(words / 200);

  // Generate HTML with Mermaid diagram support for live document preview
  useEffect(() => {
    let isMounted = true;
    const updateHtml = async () => {
      try {
        const normalizedContent = normalizeMermaidInMarkdown(file.content);
        const raw = (await marked.parse(normalizedContent)) as string;
        const withAlerts = processAlertsInHtml(raw);
        const withMermaid = await processMermaidInHtml(withAlerts);
        if (isMounted) {
          setRenderedHtml(withMermaid);
        }
      } catch (err) {
        console.error('Failed to parse markdown:', err);
      }
    };
    updateHtml();
    return () => {
      isMounted = false;
    };
  }, [file.content]);

  const handleCopyMarkdown = () => {
    navigator.clipboard.writeText(file.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-xs overflow-hidden flex flex-col h-[780px]">
      {/* Document Workspace Top Toolbar */}
      <div className="bg-slate-50 border-b border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center space-x-3 min-w-0">
          <div
            className={`w-9 h-9 rounded-lg flex items-center justify-center font-bold text-xs shrink-0 ${
              file.sourceType === 'docx'
                ? 'bg-blue-100 text-blue-700'
                : file.sourceType === 'pdf'
                ? 'bg-rose-100 text-rose-700'
                : 'bg-indigo-100 text-indigo-700'
            }`}
          >
            {file.sourceType === 'docx'
              ? 'DOCX'
              : file.sourceType === 'pdf'
              ? 'PDF'
              : '.MD'}
          </div>

          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center space-x-2 flex-wrap">
              <span className="truncate max-w-[240px] sm:max-w-md">{file.name}</span>
              {file.sourceType === 'docx' && (
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800">
                  DOCX Converted to MD
                </span>
              )}
              {file.sourceType === 'pdf' && (
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800">
                  PDF Converted to MD
                </span>
              )}
              {file.relativePath && file.relativePath !== file.name && (
                <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded bg-slate-200/80 text-slate-700 text-[11px] font-mono">
                  <Folder className="w-3 h-3 text-amber-600" />
                  <span className="truncate max-w-[150px]">{file.relativePath}</span>
                </span>
              )}
            </h2>
            <div className="flex items-center space-x-2 text-xs text-slate-500 mt-0.5">
              <span>{words} words</span>
              <span>•</span>
              <span>{chars} characters</span>
              <span>•</span>
              <span className="flex items-center space-x-1">
                <Clock className="w-3 h-3 text-slate-400" />
                <span>~{readingTime} min read</span>
              </span>
            </div>
          </div>
        </div>

        {/* View Mode Switches & Actions */}
        <div className="flex items-center space-x-2 flex-wrap gap-y-1">
          <div className="bg-slate-200/80 p-0.5 rounded-lg flex items-center text-xs">
            <button
              onClick={() => setViewMode('split')}
              className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-md font-medium transition-all cursor-pointer ${
                viewMode === 'split'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Split View (Markdown Source + Document Sheet)"
            >
              <Layout className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Split</span>
            </button>
            <button
              onClick={() => setViewMode('preview')}
              className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-md font-medium transition-all cursor-pointer ${
                viewMode === 'preview'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Formatted Document Preview"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Doc View</span>
            </button>
            <button
              onClick={() => setViewMode('editor')}
              className={`inline-flex items-center space-x-1 px-2.5 py-1 rounded-md font-medium transition-all cursor-pointer ${
                viewMode === 'editor'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Markdown Source Editor"
            >
              <Code className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Source</span>
            </button>
          </div>

          {/* Download .md */}
          <button
            onClick={() => onDownloadMarkdown(file)}
            className="inline-flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg shadow-2xs transition-colors cursor-pointer"
            title="Download Markdown source file (.md)"
          >
            <FileCode className="w-3.5 h-3.5 text-slate-600" />
            <span>.md</span>
          </button>

          {/* Download .docx */}
          <button
            onClick={handleDocxClick}
            disabled={isGeneratingDocx}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg shadow-2xs transition-colors cursor-pointer"
            title="Download formatted Microsoft Word document (.docx)"
          >
            {isGeneratingDocx ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Exporting...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4" />
                <span>.docx</span>
              </>
            )}
          </button>

          {/* Download .pdf */}
          <button
            onClick={handlePdfClick}
            disabled={isGeneratingPdf}
            className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-lg shadow-2xs transition-colors cursor-pointer"
            title="Download formatted PDF document (.pdf)"
          >
            {isGeneratingPdf ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Exporting...</span>
              </>
            ) : (
              <>
                <FileType className="w-4 h-4" />
                <span>.pdf</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Workspace Area */}
      <div className="flex-1 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-slate-200 overflow-hidden bg-slate-100/50">
        {/* Left: Markdown Source Editor */}
        {(viewMode === 'split' || viewMode === 'editor') && (
          <div
            className={`flex flex-col h-full bg-slate-900 text-slate-100 ${
              viewMode === 'editor' ? 'col-span-2' : ''
            }`}
          >
            <div className="bg-slate-950 border-b border-slate-800 px-4 py-2 flex items-center justify-between text-xs text-slate-400">
              <span className="flex items-center space-x-1 font-mono">
                <Code className="w-3.5 h-3.5 text-blue-400" />
                <span>Markdown Editor</span>
              </span>
              <button
                onClick={handleCopyMarkdown}
                className="hover:text-white transition-colors cursor-pointer flex items-center space-x-1"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-emerald-400">Copied to Clipboard!</span>
                  </>
                ) : (
                  <span>Copy Markdown</span>
                )}
              </button>
            </div>
            <textarea
              value={file.content}
              onChange={(e) => onContentChange(file.id, e.target.value)}
              placeholder="Edit Markdown source code here..."
              className="flex-1 p-4 font-mono text-xs leading-relaxed bg-slate-900 text-slate-200 resize-none focus:outline-hidden"
              spellCheck={false}
            />
          </div>
        )}

        {/* Right: Word/PDF Document Sheet Visualizer */}
        {(viewMode === 'split' || viewMode === 'preview') && (
          <div
            className={`flex flex-col h-full min-w-0 overflow-y-auto p-4 sm:p-8 bg-slate-200/60 ${
              viewMode === 'preview' ? 'col-span-2' : ''
            }`}
          >
            {/* Simulated Word / PDF Document Sheet */}
            <div className="max-w-3xl mx-auto w-full min-w-0 overflow-hidden bg-white shadow-md border border-slate-300 rounded-xs p-8 sm:p-12 space-y-6 text-slate-800 relative transition-all">
              {/* Optional Header line */}
              {themeSettings.includeHeader && (
                <div className="flex items-center justify-between text-[10px] border-b border-slate-200 pb-2 mb-6 font-sans">
                  <span className="font-bold text-slate-800 flex items-center space-x-1">
                    {themeSettings.includeTayanaBranding ? '🎓 Tayana Academy' : 'Document'}
                  </span>
                  <span className="text-slate-400 italic">
                    {themeSettings.headerText || (themeSettings.includeTayanaBranding ? 'https://tayanaacademy.com/' : '')}
                  </span>
                </div>
              )}

              {/* Cover Page */}
              {themeSettings.includeCoverPage && (
                <div className="border-b-2 border-dashed border-slate-200 pb-8 mb-8 text-center space-y-3">
                  {themeSettings.includeTayanaBranding && (
                    <div className="inline-block px-3 py-1 bg-blue-50 border border-blue-200 rounded-full text-xs font-bold text-blue-900 mb-2">
                      🎓 TAYANA ACADEMY
                    </div>
                  )}
                  <h1
                    className="text-3xl font-bold tracking-tight"
                    style={{
                      color: `#${themeSettings.headingColor || '1E3A8A'}`,
                    }}
                  >
                    {themeSettings.coverTitle || file.name.replace(/\.[^/.]+$/, '')}
                  </h1>
                  {themeSettings.coverSubtitle && (
                    <p className="text-sm text-slate-600 max-w-md mx-auto">
                      {themeSettings.coverSubtitle}
                    </p>
                  )}
                  <p className="text-xs text-slate-500 pt-2">
                    Prepared by: {themeSettings.authorName || (themeSettings.includeTayanaBranding ? 'Tayana Academy' : '')}
                  </p>
                  {themeSettings.includeTayanaBranding && (
                    <p className="text-[11px] text-blue-600 font-medium">
                      https://tayanaacademy.com/
                    </p>
                  )}
                  <div className="text-[10px] text-slate-400 uppercase tracking-widest pt-2">
                    {new Date().toLocaleDateString('en-US', {
                      month: 'long',
                      year: 'numeric',
                    })}
                  </div>
                </div>
              )}

              {/* Rendered HTML with custom styling matching theme settings */}
              <div
                className="prose prose-slate max-w-none min-w-0 break-words text-sm leading-relaxed prose-headings:font-semibold prose-a:text-blue-600 prose-img:rounded-lg prose-table:border prose-table:border-slate-200"
                style={{
                  fontFamily: themeSettings.fontFamily,
                  color: `#${themeSettings.bodyTextColor || '1F2937'}`,
                }}
                dangerouslySetInnerHTML={{ __html: renderedHtml }}
              />

              {/* Document Running Footer */}
              {(themeSettings.includePageNumbers || themeSettings.includeTayanaBranding || themeSettings.footerText) && (
                <div className="flex items-center justify-between text-[10px] text-slate-500 border-t border-slate-200 pt-4 mt-8 font-sans">
                  <span>
                    {themeSettings.footerText ||
                      'All rights reserved. Tayana Academy • Confidential Document'}
                  </span>
                  {themeSettings.includePageNumbers && <span>Page 1 of 1</span>}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
