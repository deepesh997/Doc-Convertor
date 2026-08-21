import React, { useState, useEffect, useCallback } from 'react';
import { saveAs } from 'file-saver';
import { GraduationCap, ExternalLink, ShieldCheck, ArrowLeftRight } from 'lucide-react';
import {
  MarkdownFileItem,
  DocxThemeSettings,
  DEFAULT_THEME_SETTINGS,
} from './types';
import {
  convertMarkdownToDocx,
  getMarkdownStats,
} from './lib/markdownToDocx';
import { convertMarkdownToPdf } from './lib/pdfGenerator';
import { convertDocxToMarkdown } from './lib/docxToMarkdown';
import { convertPdfToMarkdown } from './lib/pdfToMarkdown';
import { SAMPLE_MARKDOWN_FILES } from './lib/sampleFiles';
import { Header } from './components/Header';
import { Dropzone } from './components/Dropzone';
import { FileList } from './components/FileList';
import { MarkdownEditorPreview } from './components/MarkdownEditorPreview';
import { SettingsPanel } from './components/SettingsPanel';
import { BatchDownloadModal } from './components/BatchDownloadModal';

export default function App() {
  const [files, setFiles] = useState<MarkdownFileItem[]>([]);
  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [themeSettings, setThemeSettings] = useState<DocxThemeSettings>(
    DEFAULT_THEME_SETTINGS
  );
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isBatchModalOpen, setIsBatchModalOpen] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [importProgress, setImportProgress] = useState<{
    current: number;
    total: number;
    filename: string;
  } | null>(null);

  // Fast helper to construct markdown item without eager blocking DOCX generation
  const createMarkdownItem = useCallback(
    (
      id: string,
      name: string,
      size: number,
      content: string,
      sourceType: 'markdown' | 'docx' | 'pdf',
      relativePath?: string
    ): MarkdownFileItem => {
      const stats = getMarkdownStats(content);
      return {
        id,
        name,
        relativePath: relativePath || name,
        sourceType,
        size,
        content,
        updatedAt: new Date(),
        status: 'converted',
        docxBlob: undefined, // Lazy on-demand generation
        wordCount: stats.words,
        charCount: stats.chars,
      };
    },
    []
  );

  // Load an initial sample on first launch so user sees instant conversion!
  useEffect(() => {
    const initSample = () => {
      const sample = SAMPLE_MARKDOWN_FILES[0];
      const initialItem = createMarkdownItem(
        'sample-0',
        sample.filename,
        sample.content.length,
        sample.content,
        sample.sourceType || 'markdown',
        sample.filename
      );
      setFiles([initialItem]);
      setActiveFileId(initialItem.id);
    };
    initSample();
  }, [createMarkdownItem]);

  // Handle multi-format file uploads: Word (.docx), PDF (.pdf), Markdown (.md)
  // Ultra-fast parallel ingestion pipeline (sub-second load for 100+ documents)
  const handleFilesAdded = async (uploadedFiles: File[]) => {
    if (!uploadedFiles || uploadedFiles.length === 0) return;

    setIsProcessing(true);
    const totalFiles = uploadedFiles.length;
    setImportProgress({ current: 0, total: totalFiles, filename: uploadedFiles[0]?.name || '' });

    const timestamp = Date.now();

    // Process single file with fast path for Markdown/Text
    const processSingleFile = async (file: File, index: number): Promise<MarkdownFileItem | null> => {
      const fileNameLower = file.name.toLowerCase();
      const id = `f-${timestamp}-${index}`;
      const relPath =
        (file as any).relativePath ||
        file.webkitRelativePath ||
        file.name;

      try {
        let markdownContent = '';
        let sourceType: 'markdown' | 'docx' | 'pdf' = 'markdown';

        if (
          fileNameLower.endsWith('.docx') ||
          fileNameLower.endsWith('.doc') ||
          file.type ===
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        ) {
          sourceType = 'docx';
          const buffer = await file.arrayBuffer();
          markdownContent = await convertDocxToMarkdown(buffer);
        } else if (fileNameLower.endsWith('.pdf') || file.type === 'application/pdf') {
          sourceType = 'pdf';
          const buffer = await file.arrayBuffer();
          markdownContent = await convertPdfToMarkdown(buffer);
        } else {
          // Ultra-fast path for Markdown / Text (99% of documents)
          sourceType = 'markdown';
          markdownContent = await file.text();
        }

        return createMarkdownItem(
          id,
          file.name,
          file.size,
          markdownContent,
          sourceType,
          relPath
        );
      } catch (err: any) {
        console.error(`Failed to process ${file.name}:`, err);
        return null;
      }
    };

    // Fast parallel processing with concurrency of 32
    const CHUNK_SIZE = 32;
    const allProcessedItems: MarkdownFileItem[] = [];
    let completedCount = 0;

    for (let i = 0; i < totalFiles; i += CHUNK_SIZE) {
      const chunk = uploadedFiles.slice(i, i + CHUNK_SIZE);
      const results = await Promise.all(
        chunk.map((f, idx) => processSingleFile(f, i + idx))
      );

      for (const item of results) {
        if (item) allProcessedItems.push(item);
      }

      completedCount += chunk.length;
      setImportProgress({
        current: Math.min(completedCount, totalFiles),
        total: totalFiles,
        filename: chunk[chunk.length - 1]?.name || '',
      });
    }

    if (allProcessedItems.length > 0) {
      setFiles((prev) => [...allProcessedItems, ...prev]);
      setActiveFileId(allProcessedItems[0].id);
    }

    setIsProcessing(false);
    setImportProgress(null);
  };

  // Handle loading sample file
  const handleSelectSample = (sampleIndex: number) => {
    const sample = SAMPLE_MARKDOWN_FILES[sampleIndex];
    if (!sample) return;

    const id = `sample-${Date.now()}-${sampleIndex}`;
    const item = createMarkdownItem(
      id,
      sample.filename,
      sample.content.length,
      sample.content,
      sample.sourceType || 'markdown'
    );

    setFiles((prev) => [item, ...prev]);
    setActiveFileId(item.id);
  };

  // Handle content edit in active file
  const handleContentChange = (id: string, newContent: string) => {
    const target = files.find((f) => f.id === id);
    if (!target) return;

    const stats = getMarkdownStats(newContent);

    // Fast local state update; invalidates previous docxBlob cache so it regenerates on download
    setFiles((prev) =>
      prev.map((item) =>
        item.id === id
          ? {
              ...item,
              content: newContent,
              docxBlob: undefined,
              pdfBlob: undefined,
              wordCount: stats.words,
              charCount: stats.chars,
            }
          : item
      )
    );
  };

  // Invalidate cached blobs when theme settings change so they regenerate on demand with new theme
  const handleUpdateSettings = (newSettings: DocxThemeSettings) => {
    setThemeSettings(newSettings);
    setFiles((prev) =>
      prev.map((file) => ({
        ...file,
        docxBlob: undefined,
        pdfBlob: undefined,
      }))
    );
  };

  // Download single markdown
  const handleDownloadMarkdown = (file: MarkdownFileItem) => {
    const mdName =
      file.name.replace(/\.(docx|doc|pdf)$/i, '') +
      (file.name.endsWith('.md') ? '' : '.md');
    const blob = new Blob([file.content], { type: 'text/markdown;charset=utf-8' });
    saveAs(blob, mdName);
  };

  // Download single docx (Generates lazily on-demand in ~30ms if not cached)
  const handleDownloadDocx = async (file: MarkdownFileItem) => {
    let blob = file.docxBlob;
    if (!blob) {
      blob = await convertMarkdownToDocx(file.content, themeSettings);
      setFiles((prev) =>
        prev.map((f) => (f.id === file.id ? { ...f, docxBlob: blob } : f))
      );
    }
    const docxName = file.name.replace(/\.(md|markdown|txt|pdf)$/i, '') + '.docx';
    saveAs(blob, docxName);
  };

  // Download single pdf (Generates lazily on-demand in ~200ms if not cached)
  const handleDownloadPdf = async (file: MarkdownFileItem) => {
    let pdfBlob = file.pdfBlob;
    if (!pdfBlob) {
      pdfBlob = await convertMarkdownToPdf(file.content, themeSettings);
      setFiles((prev) =>
        prev.map((f) => (f.id === file.id ? { ...f, pdfBlob } : f))
      );
    }
    const pdfName = file.name.replace(/\.(md|markdown|txt|docx)$/i, '') + '.pdf';
    saveAs(pdfBlob, pdfName);
  };

  // Remove file
  const handleRemoveFile = (id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
    if (activeFileId === id) {
      const remaining = files.filter((f) => f.id !== id);
      setActiveFileId(remaining.length > 0 ? remaining[0].id : null);
    }
  };

  // Clear all files
  const handleClearAllFiles = () => {
    setFiles([]);
    setActiveFileId(null);
  };

  // Reconvert single file
  const handleReconvertFile = async (id: string) => {
    const target = files.find((f) => f.id === id);
    if (!target) return;
    const newBlob = await convertMarkdownToDocx(target.content, themeSettings);
    setFiles((prev) =>
      prev.map((f) => (f.id === id ? { ...f, docxBlob: newBlob } : f))
    );
  };

  const activeFile = files.find((f) => f.id === activeFileId);
  const convertedCount = files.filter((f) => !!f.docxBlob).length;

  return (
    <div className="min-h-screen bg-slate-100/70 font-sans text-slate-900 flex flex-col selection:bg-blue-500 selection:text-white">
      {/* Navbar */}
      <Header
        totalFiles={files.length}
        convertedCount={convertedCount}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onDownloadAll={() => setIsBatchModalOpen(true)}
        onNewFile={() => setActiveFileId(null)}
        onLoadSample={() => handleSelectSample(0)}
        onFolderAdded={handleFilesAdded}
      />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        {/* Top Universal Upload Dropzone */}
        <Dropzone
          onFilesAdded={handleFilesAdded}
          onSelectSample={handleSelectSample}
          onPasteText={(text) => {
            const blob = new Blob([text], { type: 'text/markdown' });
            const file = new File([blob], 'pasted_document.md', {
              type: 'text/markdown',
            });
            handleFilesAdded([file]);
          }}
        />

        {/* Bulk Upload Progress Overlay / Banner */}
        {importProgress && (
          <div className="bg-blue-600 text-white rounded-2xl p-4 shadow-lg flex flex-col sm:flex-row items-center justify-between gap-3 animate-in fade-in slide-in-from-top duration-300">
            <div className="flex items-center space-x-3 min-w-0">
              <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
                <ArrowLeftRight className="w-4 h-4 animate-spin text-white" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center space-x-2">
                  <span className="font-semibold text-sm">
                    Processing Documents: {importProgress.current} / {importProgress.total}
                  </span>
                  <span className="text-xs bg-white/20 px-2 py-0.5 rounded-full font-mono">
                    {Math.round((importProgress.current / importProgress.total) * 100)}%
                  </span>
                </div>
                <p className="text-xs text-blue-100 truncate max-w-md">
                  Reading: {importProgress.filename}
                </p>
              </div>
            </div>

            <div className="w-full sm:w-48 bg-white/20 rounded-full h-2.5 overflow-hidden">
              <div
                className="bg-white h-2.5 rounded-full transition-all duration-150"
                style={{
                  width: `${Math.round((importProgress.current / importProgress.total) * 100)}%`,
                }}
              />
            </div>
          </div>
        )}

        {/* Uploaded File Items */}
        <FileList
          files={files}
          activeFileId={activeFileId}
          onSelectFile={(id) => setActiveFileId(id)}
          onDownloadMarkdown={handleDownloadMarkdown}
          onDownloadDocx={handleDownloadDocx}
          onDownloadPdf={handleDownloadPdf}
          onRemoveFile={handleRemoveFile}
          onReconvertFile={handleReconvertFile}
          onDownloadAll={() => setIsBatchModalOpen(true)}
          onClearAll={handleClearAllFiles}
        />

        {/* Markdown Source & Document Preview Workspace */}
        {activeFile && (
          <div className="pt-2">
            <MarkdownEditorPreview
              file={activeFile}
              themeSettings={themeSettings}
              onContentChange={handleContentChange}
              onDownloadMarkdown={handleDownloadMarkdown}
              onDownloadDocx={handleDownloadDocx}
              onDownloadPdf={handleDownloadPdf}
              onOpenSettings={() => setIsSettingsOpen(true)}
            />
          </div>
        )}
      </main>

      {/* Footer with Tayana Academy Identity */}
      <footer className="bg-white border-t border-slate-200 py-8 text-xs text-slate-500 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6 pb-6 border-b border-slate-100">
            {/* Tayana Academy Brand */}
            <div className="flex items-center space-x-3 text-left">
              <a
                href="https://tayanaacademy.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="w-10 h-10 rounded-xl bg-linear-to-br from-blue-600 to-indigo-700 flex items-center justify-center text-white font-bold text-sm shadow-xs hover:opacity-95 transition-opacity shrink-0"
              >
                <GraduationCap className="w-5 h-5 text-white" />
              </a>
              <div>
                <a
                  href="https://tayanaacademy.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-slate-900 hover:text-blue-600 transition-colors inline-flex items-center space-x-1 text-sm"
                >
                  <span>Tayana Academy</span>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400" />
                </a>
                <p className="text-[11px] text-slate-500">
                  Empowering digital learning, productivity & developer workflows
                </p>
              </div>
            </div>

            {/* Middle info & links */}
            <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-6 text-xs text-slate-600">
              <a
                href="https://tayanaacademy.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-blue-600 hover:text-blue-700 font-medium hover:underline inline-flex items-center space-x-1"
              >
                <span>Visit tayanaacademy.com</span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <span className="text-slate-300 hidden sm:inline">•</span>
              <span className="text-slate-600 font-medium">
                Word ⇄ PDF ⇄ Markdown Universal Suite
              </span>
              <span className="text-slate-300 hidden sm:inline">•</span>
              <span className="inline-flex items-center space-x-1 text-emerald-700 font-medium bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200/60">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>100% Client-Side Privacy</span>
              </span>
            </div>
          </div>

          {/* Bottom sub-footer */}
          <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-slate-400 text-[11px]">
            <p>
              © {new Date().getFullYear()}{' '}
              <a
                href="https://tayanaacademy.com/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-slate-600 hover:text-blue-600 font-medium"
              >
                Tayana Academy
              </a>
              . All rights reserved.
            </p>
            <p className="text-center sm:text-right">
              Bidirectional Word, PDF & Markdown conversion processed securely in browser.
            </p>
          </div>
        </div>
      </footer>

      {/* Modals & Panels */}
      <SettingsPanel
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        settings={themeSettings}
        onUpdateSettings={handleUpdateSettings}
      />

      <BatchDownloadModal
        isOpen={isBatchModalOpen}
        onClose={() => setIsBatchModalOpen(false)}
        files={files}
        themeSettings={themeSettings}
      />
    </div>
  );
}
