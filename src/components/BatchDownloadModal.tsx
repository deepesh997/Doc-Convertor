import React, { useState, useMemo, useRef } from 'react';
import {
  Download,
  X,
  FileCheck,
  CheckCircle2,
  Package,
  Archive,
  Loader2,
  FileType,
  FileCode,
  FileText,
  Layers,
  SlidersHorizontal,
  CheckSquare,
  Square,
  Sparkles,
  ChevronRight,
  FolderArchive,
  AlertCircle,
  Clock,
  StopCircle,
} from 'lucide-react';
import { saveAs } from 'file-saver';
import JSZip from 'jszip';
import { MarkdownFileItem, DocxThemeSettings } from '../types';
import { convertMarkdownToDocx } from '../lib/markdownToDocx';
import { convertMarkdownToPdf } from '../lib/pdfGenerator';

interface BatchDownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
  files: MarkdownFileItem[];
  themeSettings: DocxThemeSettings;
}

type ExportMode = 'batches' | 'all' | 'custom';
type ExportFormat = 'docx' | 'pdf' | 'md' | 'all_formats';

type ItemStatus = 'idle' | 'pending' | 'processing' | 'done' | 'error';

interface ProcessingProgress {
  stage: string;
  completed: number;
  total: number;
  percent: number;
  currentFile: string;
  etaText?: string;
}

// Ultra-responsive concurrency runner with live task start/completion hooks, safe timeouts, and UI yields
async function runWithConcurrency<T extends { id: string; name: string }, R>(
  items: T[],
  concurrency: number,
  task: (item: T, index: number) => Promise<R>,
  callbacks: {
    onStart?: (item: T, index: number) => void;
    onProgress?: (completed: number, total: number, item: T, success: boolean) => void;
    shouldAbort?: () => boolean;
  }
): Promise<{ results: (R | null)[]; completedCount: number }> {
  const results: (R | null)[] = new Array(items.length).fill(null);
  let currentIndex = 0;
  let completedCount = 0;

  const startTime = Date.now();

  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (currentIndex < items.length) {
      if (callbacks.shouldAbort && callbacks.shouldAbort()) {
        break;
      }

      const index = currentIndex++;
      const item = items[index];

      // Notify item start immediately for 0-latency UI updates
      if (callbacks.onStart) {
        callbacks.onStart(item, index);
      }

      // Small yield to let React render the active spinner and progress text
      await new Promise((resolve) => setTimeout(resolve, 8));

      let success = true;
      try {
        // Individual item timeout guard: never hang more than 8 seconds per file
        const itemPromise = task(item, index);
        const timeoutPromise = new Promise<R>((_, reject) =>
          setTimeout(() => reject(new Error('Document conversion timed out')), 8000)
        );

        results[index] = await Promise.race([itemPromise, timeoutPromise]);
      } catch (err) {
        console.warn(`Conversion fallback for ${item.name}:`, err);
        success = false;
        results[index] = null;
      }

      completedCount++;

      if (callbacks.onProgress) {
        callbacks.onProgress(completedCount, items.length, item, success);
      }

      // Micro-yield to maintain 60fps browser animations
      await new Promise((resolve) => setTimeout(resolve, 4));
    }
  });

  await Promise.all(workers);
  return { results, completedCount };
}

export const BatchDownloadModal: React.FC<BatchDownloadModalProps> = ({
  isOpen,
  onClose,
  files,
  themeSettings,
}) => {
  const [exportMode, setExportMode] = useState<ExportMode>('batches');
  const [batchSize, setBatchSize] = useState<number>(25);
  const [selectedBatchIndex, setSelectedBatchIndex] = useState<number>(0);
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(() => new Set(files.map((f) => f.id)));

  // Processing & progress states
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStatus, setProcessingStatus] = useState<ProcessingProgress | null>(null);
  const [fileStatuses, setFileStatuses] = useState<Record<string, ItemStatus>>({});

  const [downloadedIds, setDownloadedIds] = useState<string[]>([]);
  const [downloadingPdfId, setDownloadingPdfId] = useState<string | null>(null);
  const [downloadingDocxId, setDownloadingDocxId] = useState<string | null>(null);

  // Cancellation ref
  const isAbortedRef = useRef(false);

  // Split files into chunked batches
  const batches = useMemo(() => {
    const chunks: MarkdownFileItem[][] = [];
    for (let i = 0; i < files.length; i += batchSize) {
      chunks.push(files.slice(i, i + batchSize));
    }
    return chunks;
  }, [files, batchSize]);

  // Current active batch of files for the "batches" view
  const currentBatchFiles = batches[selectedBatchIndex] || batches[0] || [];

  // Toggle selection for custom export mode
  const toggleFileSelection = (id: string) => {
    setSelectedFileIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const selectAll = () => {
    setSelectedFileIds(new Set(files.map((f) => f.id)));
  };

  const deselectAll = () => {
    setSelectedFileIds(new Set());
  };

  // Helper to calculate dynamic ETA
  const calculateEta = (completed: number, total: number, startTime: number): string => {
    if (completed === 0) return 'Estimating...';
    const elapsedMs = Date.now() - startTime;
    const msPerItem = elapsedMs / completed;
    const remainingMs = msPerItem * (total - completed);
    const seconds = Math.ceil(remainingMs / 1000);
    if (seconds <= 1) return 'Almost done...';
    if (seconds < 60) return `~${seconds}s remaining`;
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `~${mins}m ${secs}s remaining`;
  };

  // Cancel running job
  const handleCancelExport = () => {
    isAbortedRef.current = true;
    setProcessingStatus((prev) =>
      prev
        ? {
            ...prev,
            stage: 'Cancelling export...',
            currentFile: 'Stopping active workers...',
          }
        : null
    );
  };

  // Helper to build and download a zip for a given array of files and format
  const generateAndDownloadZip = async (
    targetFiles: MarkdownFileItem[],
    format: ExportFormat,
    zipFilename: string
  ) => {
    if (targetFiles.length === 0) return;
    setIsProcessing(true);
    isAbortedRef.current = false;

    // Reset live file statuses
    const initialStatuses: Record<string, ItemStatus> = {};
    targetFiles.forEach((f) => {
      initialStatuses[f.id] = 'pending';
    });
    setFileStatuses(initialStatuses);

    const startTime = Date.now();

    try {
      const zip = new JSZip();
      const usedNames = new Set<string>();

      if (format === 'md') {
        setProcessingStatus({
          stage: 'Packaging Markdown documents (.md)...',
          completed: 0,
          total: targetFiles.length,
          percent: 5,
          currentFile: targetFiles[0]?.name || '',
          etaText: 'Starting...',
        });

        targetFiles.forEach((file, idx) => {
          if (isAbortedRef.current) return;

          const rawPath = file.relativePath || file.name;
          let relativeMdPath = rawPath.replace(/\.(docx|doc|pdf)$/i, '');
          if (!relativeMdPath.endsWith('.md')) relativeMdPath += '.md';
          relativeMdPath = relativeMdPath.replace(/\\/g, '/').replace(/^\/+/, '');

          let finalPath = relativeMdPath;
          let counter = 1;
          while (usedNames.has(finalPath)) {
            finalPath = relativeMdPath.replace(/\.md$/, `_${counter}.md`);
            counter++;
          }
          usedNames.add(finalPath);
          zip.file(finalPath, file.content);

          setFileStatuses((prev) => ({ ...prev, [file.id]: 'done' }));

          const completed = idx + 1;
          const percent = Math.round((completed / targetFiles.length) * 90);
          setProcessingStatus({
            stage: `Bundling Markdown sources (${completed} of ${targetFiles.length})...`,
            completed,
            total: targetFiles.length,
            percent,
            currentFile: file.name,
            etaText: calculateEta(completed, targetFiles.length, startTime),
          });
        });
      } else if (format === 'docx') {
        setProcessingStatus({
          stage: `Converting Word Documents (0 of ${targetFiles.length})...`,
          completed: 0,
          total: targetFiles.length,
          percent: 2,
          currentFile: targetFiles[0]?.name || '',
          etaText: 'Starting...',
        });

        // Run DOCX conversion with concurrency of 8
        const { results: docxBlobs } = await runWithConcurrency(
          targetFiles,
          8,
          async (file) => {
            if (file.docxBlob) return file.docxBlob;
            const blob = await convertMarkdownToDocx(file.content, themeSettings);
            file.docxBlob = blob; // Cache
            return blob;
          },
          {
            onStart: (item, index) => {
              setFileStatuses((prev) => ({ ...prev, [item.id]: 'processing' }));
              setProcessingStatus((prev) => ({
                stage: `Converting Word DOCX (${(prev?.completed || 0) + 1} of ${targetFiles.length})...`,
                completed: prev?.completed || 0,
                total: targetFiles.length,
                percent: Math.max(3, Math.round(((prev?.completed || 0) / targetFiles.length) * 90)),
                currentFile: item.name,
                etaText: prev?.etaText,
              }));
            },
            onProgress: (completed, total, item, success) => {
              setFileStatuses((prev) => ({ ...prev, [item.id]: success ? 'done' : 'error' }));
              const percent = Math.round((completed / total) * 90);
              setProcessingStatus({
                stage: `Generating Word Document (${completed} of ${total})...`,
                completed,
                total,
                percent,
                currentFile: item.name,
                etaText: calculateEta(completed, total, startTime),
              });
            },
            shouldAbort: () => isAbortedRef.current,
          }
        );

        if (isAbortedRef.current) {
          setIsProcessing(false);
          setProcessingStatus(null);
          return;
        }

        targetFiles.forEach((file, idx) => {
          const blob = docxBlobs[idx];
          if (!blob) return;

          const rawPath = file.relativePath || file.name;
          let relativeDocxPath = rawPath.replace(/\.(md|markdown|txt|pdf)$/i, '') + '.docx';
          relativeDocxPath = relativeDocxPath.replace(/\\/g, '/').replace(/^\/+/, '');

          let finalPath = relativeDocxPath;
          let counter = 1;
          while (usedNames.has(finalPath)) {
            const extIndex = relativeDocxPath.lastIndexOf('.docx');
            if (extIndex !== -1) {
              finalPath = relativeDocxPath.substring(0, extIndex) + `_${counter}.docx`;
            } else {
              finalPath = `${relativeDocxPath}_${counter}`;
            }
            counter++;
          }
          usedNames.add(finalPath);
          zip.file(finalPath, blob);
        });
      } else if (format === 'pdf') {
        setProcessingStatus({
          stage: `Converting Vector PDFs (0 of ${targetFiles.length})...`,
          completed: 0,
          total: targetFiles.length,
          percent: 2,
          currentFile: targetFiles[0]?.name || '',
          etaText: 'Starting...',
        });

        // Concurrency of 4 for PDF with real-time UI updates
        const { results: pdfBlobs } = await runWithConcurrency(
          targetFiles,
          4,
          async (file) => {
            if (file.pdfBlob) return file.pdfBlob;
            const blob = await convertMarkdownToPdf(file.content, themeSettings);
            file.pdfBlob = blob; // Cache
            return blob;
          },
          {
            onStart: (item, index) => {
              setFileStatuses((prev) => ({ ...prev, [item.id]: 'processing' }));
              setProcessingStatus((prev) => ({
                stage: `Converting PDF (${(prev?.completed || 0) + 1} of ${targetFiles.length})...`,
                completed: prev?.completed || 0,
                total: targetFiles.length,
                percent: Math.max(3, Math.round(((prev?.completed || 0) / targetFiles.length) * 90)),
                currentFile: item.name,
                etaText: prev?.etaText,
              }));
            },
            onProgress: (completed, total, item, success) => {
              setFileStatuses((prev) => ({ ...prev, [item.id]: success ? 'done' : 'error' }));
              const percent = Math.round((completed / total) * 90);
              setProcessingStatus({
                stage: `Generating PDF (${completed} of ${total})...`,
                completed,
                total,
                percent,
                currentFile: item.name,
                etaText: calculateEta(completed, total, startTime),
              });
            },
            shouldAbort: () => isAbortedRef.current,
          }
        );

        if (isAbortedRef.current) {
          setIsProcessing(false);
          setProcessingStatus(null);
          return;
        }

        targetFiles.forEach((file, idx) => {
          const blob = pdfBlobs[idx];
          if (!blob) return;

          const rawPath = file.relativePath || file.name;
          let relativePdfPath = rawPath.replace(/\.(md|markdown|txt|docx)$/i, '') + '.pdf';
          relativePdfPath = relativePdfPath.replace(/\\/g, '/').replace(/^\/+/, '');

          let finalPath = relativePdfPath;
          let counter = 1;
          while (usedNames.has(finalPath)) {
            const extIndex = relativePdfPath.lastIndexOf('.pdf');
            if (extIndex !== -1) {
              finalPath = relativePdfPath.substring(0, extIndex) + `_${counter}.pdf`;
            } else {
              finalPath = `${relativePdfPath}_${counter}`;
            }
            counter++;
          }
          usedNames.add(finalPath);
          zip.file(finalPath, blob);
        });
      } else if (format === 'all_formats') {
        const mdFolder = zip.folder('markdown_md');
        const docxFolder = zip.folder('word_docx');
        const pdfFolder = zip.folder('pdf_documents');

        // Step 1: Generate DOCX
        setProcessingStatus({
          stage: 'Step 1/2: Generating Word (.docx) documents...',
          completed: 0,
          total: targetFiles.length,
          percent: 2,
          currentFile: targetFiles[0]?.name || '',
          etaText: 'Starting...',
        });

        const { results: docxBlobs } = await runWithConcurrency(
          targetFiles,
          8,
          async (file) => {
            if (file.docxBlob) return file.docxBlob;
            const blob = await convertMarkdownToDocx(file.content, themeSettings);
            file.docxBlob = blob;
            return blob;
          },
          {
            onStart: (item) => {
              setFileStatuses((prev) => ({ ...prev, [item.id]: 'processing' }));
              setProcessingStatus((prev) => ({
                stage: `Step 1/2: Word (.docx) (${(prev?.completed || 0) + 1} of ${targetFiles.length})...`,
                completed: prev?.completed || 0,
                total: targetFiles.length,
                percent: Math.round(((prev?.completed || 0) / (targetFiles.length * 2)) * 90),
                currentFile: item.name,
                etaText: prev?.etaText,
              }));
            },
            onProgress: (completed, total, item) => {
              const percent = Math.round((completed / (total * 2)) * 90);
              setProcessingStatus({
                stage: `Step 1/2: Word docx (${completed}/${total})...`,
                completed,
                total,
                percent,
                currentFile: item.name,
                etaText: calculateEta(completed, total * 2, startTime),
              });
            },
            shouldAbort: () => isAbortedRef.current,
          }
        );

        if (isAbortedRef.current) {
          setIsProcessing(false);
          setProcessingStatus(null);
          return;
        }

        // Step 2: Generate PDF
        setProcessingStatus({
          stage: 'Step 2/2: Generating PDF (.pdf) documents...',
          completed: 0,
          total: targetFiles.length,
          percent: 48,
          currentFile: targetFiles[0]?.name || '',
          etaText: 'Starting PDF pass...',
        });

        const { results: pdfBlobs } = await runWithConcurrency(
          targetFiles,
          4,
          async (file) => {
            if (file.pdfBlob) return file.pdfBlob;
            const blob = await convertMarkdownToPdf(file.content, themeSettings);
            file.pdfBlob = blob;
            return blob;
          },
          {
            onStart: (item) => {
              setProcessingStatus((prev) => ({
                stage: `Step 2/2: PDF Document (${(prev?.completed || 0) + 1} of ${targetFiles.length})...`,
                completed: prev?.completed || 0,
                total: targetFiles.length,
                percent: 45 + Math.round(((prev?.completed || 0) / (targetFiles.length * 2)) * 90),
                currentFile: item.name,
                etaText: prev?.etaText,
              }));
            },
            onProgress: (completed, total, item, success) => {
              setFileStatuses((prev) => ({ ...prev, [item.id]: success ? 'done' : 'error' }));
              const percent = 45 + Math.round((completed / (total * 2)) * 90);
              setProcessingStatus({
                stage: `Step 2/2: PDF document (${completed}/${total})...`,
                completed,
                total,
                percent,
                currentFile: item.name,
                etaText: calculateEta(targetFiles.length + completed, total * 2, startTime),
              });
            },
            shouldAbort: () => isAbortedRef.current,
          }
        );

        if (isAbortedRef.current) {
          setIsProcessing(false);
          setProcessingStatus(null);
          return;
        }

        targetFiles.forEach((file, index) => {
          const baseName = file.name.replace(/\.[^/.]+$/, '');
          mdFolder?.file(`${baseName}.md`, file.content);
          if (docxBlobs[index]) docxFolder?.file(`${baseName}.docx`, docxBlobs[index]);
          if (pdfBlobs[index]) pdfFolder?.file(`${baseName}.pdf`, pdfBlobs[index]);
        });
      }

      setProcessingStatus({
        stage: 'Finalizing ZIP package...',
        completed: targetFiles.length,
        total: targetFiles.length,
        percent: 92,
        currentFile: zipFilename,
        etaText: 'Almost done...',
      });

      // Ultra-fast ZIP packaging with real-time compression metadata progress
      const zipBlob = await zip.generateAsync(
        {
          type: 'blob',
          compression: format === 'md' ? 'DEFLATE' : 'STORE',
          compressionOptions: format === 'md' ? { level: 1 } : undefined,
        },
        (metadata) => {
          setProcessingStatus((prev) =>
            prev
              ? {
                  ...prev,
                  stage: `Finalizing ZIP archive (${Math.round(metadata.percent)}%)...`,
                  percent: Math.min(99, 90 + Math.round(metadata.percent * 0.09)),
                  etaText: 'Packaging files...',
                }
              : null
          );
        }
      );

      saveAs(zipBlob, zipFilename);

      setDownloadedIds((prev) => [
        ...prev,
        ...targetFiles.map((f) => `${f.id}-${format}`),
      ]);
    } catch (err: any) {
      console.error(`Export failed for ${zipFilename}:`, err);
      alert(`Batch export notice: ${err?.message || 'Export completed with warnings'}`);
    } finally {
      setIsProcessing(false);
      setProcessingStatus(null);
    }
  };

  // Download all batches sequentially with smooth delays
  const handleDownloadAllBatchesSequentially = async (format: ExportFormat) => {
    if (batches.length === 0) return;

    for (let bIdx = 0; bIdx < batches.length; bIdx++) {
      if (isAbortedRef.current) break;

      const batchFiles = batches[bIdx];
      const partNum = bIdx + 1;
      const totalParts = batches.length;
      const filename = `Batch_Part_${partNum}_of_${totalParts}_${format}.zip`;

      await generateAndDownloadZip(batchFiles, format, filename);

      // Brief delay between sequential downloads so browser triggers multiple file downloads gracefully
      if (bIdx < batches.length - 1) {
        await new Promise((resolve) => setTimeout(resolve, 300));
      }
    }
  };

  // Single file downloads
  const handleDownloadSingleMd = (file: MarkdownFileItem) => {
    const mdName = file.name.replace(/\.(docx|doc|pdf)$/i, '') + (file.name.endsWith('.md') ? '' : '.md');
    const blob = new Blob([file.content], { type: 'text/markdown;charset=utf-8' });
    saveAs(blob, mdName);
    setDownloadedIds((prev) => Array.from(new Set([...prev, file.id + '-md'])));
  };

  const handleDownloadSingleDocx = async (file: MarkdownFileItem) => {
    setDownloadingDocxId(file.id);
    try {
      let docxBlob = file.docxBlob;
      if (!docxBlob) {
        docxBlob = await convertMarkdownToDocx(file.content, themeSettings);
        file.docxBlob = docxBlob;
      }
      const docxName = file.name.replace(/\.(md|markdown|txt|pdf)$/i, '') + '.docx';
      saveAs(docxBlob, docxName);
      setDownloadedIds((prev) => Array.from(new Set([...prev, file.id + '-docx'])));
    } catch (err) {
      console.error('Failed to generate Word docx:', err);
    } finally {
      setDownloadingDocxId(null);
    }
  };

  const handleDownloadSinglePdf = async (file: MarkdownFileItem) => {
    setDownloadingPdfId(file.id);
    try {
      let pdfBlob = file.pdfBlob;
      if (!pdfBlob) {
        pdfBlob = await convertMarkdownToPdf(file.content, themeSettings);
        file.pdfBlob = pdfBlob;
      }
      const pdfName = file.name.replace(/\.(md|markdown|txt|docx)$/i, '') + '.pdf';
      saveAs(pdfBlob, pdfName);
      setDownloadedIds((prev) => Array.from(new Set([...prev, file.id + '-pdf'])));
    } catch (err) {
      console.error('Failed to generate PDF:', err);
      alert('Failed to generate PDF for ' + file.name);
    } finally {
      setDownloadingPdfId(null);
    }
  };

  const customSelectedFiles = useMemo(() => {
    return files.filter((f) => selectedFileIds.has(f.id));
  }, [files, selectedFileIds]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col animate-in fade-in zoom-in-95 duration-200">
        {/* Modal Header */}
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="w-10 h-10 rounded-xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shadow-2xs">
              <FolderArchive className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h2 className="text-lg font-bold text-slate-900">
                  Batch Document Export & Download
                </h2>
                <span className="bg-blue-100 text-blue-800 text-[11px] font-semibold px-2 py-0.5 rounded-full">
                  {files.length} documents total
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Low-load chunked batch downloads prevent browser freezing when processing large document libraries.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            disabled={isProcessing}
            className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Real-Time Live Processing Banner / Progress Bar */}
        {processingStatus && (
          <div className="bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 text-white px-6 py-3.5 flex flex-col sm:flex-row items-center justify-between gap-4 shadow-inner border-y border-blue-500/30 animate-in fade-in duration-200">
            <div className="flex items-center space-x-3 min-w-0 flex-1">
              <div className="relative shrink-0">
                <Loader2 className="w-5 h-5 animate-spin text-white" />
                <span className="absolute -top-1 -right-1 flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
                </span>
              </div>
              <div className="min-w-0">
                <div className="flex items-center space-x-2">
                  <p className="text-xs font-bold tracking-wide">{processingStatus.stage}</p>
                  {processingStatus.etaText && (
                    <span className="bg-white/20 text-white text-[10px] font-medium px-1.5 py-0.5 rounded-md flex items-center space-x-1">
                      <Clock className="w-3 h-3 inline mr-0.5" />
                      <span>{processingStatus.etaText}</span>
                    </span>
                  )}
                </div>
                {processingStatus.currentFile && (
                  <p className="text-[11px] text-blue-100 truncate max-w-md font-mono mt-0.5 opacity-90">
                    Active: {processingStatus.currentFile}
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center space-x-4 w-full sm:w-72 justify-end">
              <div className="flex-1">
                <div className="flex justify-between text-[11px] font-medium mb-1 text-blue-100">
                  <span>{processingStatus.percent}% Completed</span>
                  <span className="font-mono">{processingStatus.completed}/{processingStatus.total}</span>
                </div>
                <div className="w-full bg-black/20 rounded-full h-2.5 overflow-hidden p-0.5">
                  <div
                    className="bg-emerald-400 h-1.5 rounded-full transition-all duration-200 shadow-xs"
                    style={{
                      width: `${Math.max(4, Math.min(100, processingStatus.percent))}%`,
                    }}
                  />
                </div>
              </div>

              <button
                onClick={handleCancelExport}
                className="px-2.5 py-1 text-[11px] font-semibold bg-white/15 hover:bg-white/25 text-white rounded-lg transition-colors border border-white/20 flex items-center space-x-1 shrink-0 cursor-pointer"
                title="Cancel batch processing"
              >
                <StopCircle className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            </div>
          </div>
        )}

        {/* Export Mode Tabs */}
        <div className="px-6 pt-4 pb-2 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
          <div className="flex items-center space-x-1 bg-slate-200/70 p-1 rounded-xl">
            <button
              onClick={() => setExportMode('batches')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer flex items-center space-x-1.5 ${
                exportMode === 'batches'
                  ? 'bg-white text-blue-700 shadow-2xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Smart Batches ({batches.length})</span>
            </button>

            <button
              onClick={() => setExportMode('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer flex items-center space-x-1.5 ${
                exportMode === 'all'
                  ? 'bg-white text-blue-700 shadow-2xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Archive className="w-3.5 h-3.5" />
              <span>Single Full ZIP</span>
            </button>

            <button
              onClick={() => setExportMode('custom')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer flex items-center space-x-1.5 ${
                exportMode === 'custom'
                  ? 'bg-white text-blue-700 shadow-2xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span>Custom Selection ({selectedFileIds.size})</span>
            </button>
          </div>

          {/* Batch Size Selector when in Batches mode */}
          {exportMode === 'batches' && (
            <div className="flex items-center space-x-2 text-xs text-slate-600">
              <span className="font-medium">Batch Size:</span>
              <select
                value={batchSize}
                onChange={(e) => {
                  setBatchSize(Number(e.target.value));
                  setSelectedBatchIndex(0);
                }}
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-blue-500 focus:outline-hidden cursor-pointer"
              >
                <option value={10}>10 docs / batch</option>
                <option value={20}>20 docs / batch</option>
                <option value={25}>25 docs / batch (Recommended)</option>
                <option value={50}>50 docs / batch</option>
              </select>
            </div>
          )}
        </div>

        {/* Modal Body */}
        <div className="p-6 overflow-y-auto space-y-6 flex-1">
          {/* MODE 1: SMART BATCHES */}
          {exportMode === 'batches' && (
            <div className="space-y-5">
              {/* Batch Pill Tabs */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
                    Select a Batch to Download or Export
                  </span>
                  <span className="text-xs text-slate-500">
                    Showing batch <strong>{selectedBatchIndex + 1}</strong> of <strong>{batches.length}</strong>
                  </span>
                </div>

                <div className="flex items-center space-x-2 overflow-x-auto pb-2">
                  {batches.map((b, idx) => {
                    const startDoc = idx * batchSize + 1;
                    const endDoc = Math.min((idx + 1) * batchSize, files.length);
                    const isSelected = selectedBatchIndex === idx;

                    return (
                      <button
                        key={idx}
                        onClick={() => setSelectedBatchIndex(idx)}
                        className={`px-3 py-2 rounded-xl text-xs shrink-0 transition-all border text-left cursor-pointer ${
                          isSelected
                            ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                            : 'bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        <div className="font-bold">Batch {idx + 1}</div>
                        <div className={`text-[10px] ${isSelected ? 'text-blue-100' : 'text-slate-400'}`}>
                          Docs {startDoc}–{endDoc} ({b.length})
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Action Cards for Selected Batch */}
              <div className="bg-slate-50/80 border border-slate-200 rounded-2xl p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Download Batch {selectedBatchIndex + 1} ({currentBatchFiles.length} Documents)
                    </h3>
                    <p className="text-xs text-slate-500">
                      Export this specific slice in your preferred format.
                    </p>
                  </div>

                  <div className="flex items-center space-x-2">
                    <button
                      onClick={() => handleDownloadAllBatchesSequentially('docx')}
                      disabled={isProcessing}
                      className="px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                      title="Sequentially downloads all batch parts without browser lockup"
                    >
                      Export All Batches (.docx)
                    </button>
                    <button
                      onClick={() => handleDownloadAllBatchesSequentially('pdf')}
                      disabled={isProcessing}
                      className="px-3 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                      title="Sequentially downloads all batch parts without browser lockup"
                    >
                      Export All Batches (.pdf)
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                  {/* DOCX ZIP */}
                  <button
                    onClick={() =>
                      generateAndDownloadZip(
                        currentBatchFiles,
                        'docx',
                        `Batch_${selectedBatchIndex + 1}_Word_Docs.zip`
                      )
                    }
                    disabled={isProcessing}
                    className="p-3.5 bg-white border border-blue-200 rounded-xl hover:border-blue-400 hover:shadow-xs transition-all flex flex-col justify-between text-left group cursor-pointer disabled:opacity-50"
                  >
                    <div>
                      <div className="flex items-center space-x-2 text-xs font-bold text-blue-950">
                        <FileText className="w-4 h-4 text-blue-600" />
                        <span>Word (.docx) ZIP</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Batch {selectedBatchIndex + 1} as Word docs
                      </p>
                    </div>
                    <span className="mt-3 inline-flex items-center space-x-1 text-xs font-semibold text-blue-600 group-hover:text-blue-700">
                      <Download className="w-3.5 h-3.5" />
                      <span>Download DOCX ZIP</span>
                    </span>
                  </button>

                  {/* PDF ZIP */}
                  <button
                    onClick={() =>
                      generateAndDownloadZip(
                        currentBatchFiles,
                        'pdf',
                        `Batch_${selectedBatchIndex + 1}_PDF_Docs.zip`
                      )
                    }
                    disabled={isProcessing}
                    className="p-3.5 bg-white border border-rose-200 rounded-xl hover:border-rose-400 hover:shadow-xs transition-all flex flex-col justify-between text-left group cursor-pointer disabled:opacity-50"
                  >
                    <div>
                      <div className="flex items-center space-x-2 text-xs font-bold text-rose-950">
                        <FileType className="w-4 h-4 text-rose-600" />
                        <span>PDF (.pdf) ZIP</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Batch {selectedBatchIndex + 1} as clean PDFs
                      </p>
                    </div>
                    <span className="mt-3 inline-flex items-center space-x-1 text-xs font-semibold text-rose-600 group-hover:text-rose-700">
                      <Download className="w-3.5 h-3.5" />
                      <span>Download PDF ZIP</span>
                    </span>
                  </button>

                  {/* Markdown ZIP */}
                  <button
                    onClick={() =>
                      generateAndDownloadZip(
                        currentBatchFiles,
                        'md',
                        `Batch_${selectedBatchIndex + 1}_Markdown_Docs.zip`
                      )
                    }
                    disabled={isProcessing}
                    className="p-3.5 bg-white border border-slate-300 rounded-xl hover:border-slate-400 hover:shadow-xs transition-all flex flex-col justify-between text-left group cursor-pointer disabled:opacity-50"
                  >
                    <div>
                      <div className="flex items-center space-x-2 text-xs font-bold text-slate-900">
                        <FileCode className="w-4 h-4 text-slate-600" />
                        <span>Markdown (.md) ZIP</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Batch {selectedBatchIndex + 1} Markdown source
                      </p>
                    </div>
                    <span className="mt-3 inline-flex items-center space-x-1 text-xs font-semibold text-slate-700 group-hover:text-slate-900">
                      <Download className="w-3.5 h-3.5" />
                      <span>Download MD ZIP</span>
                    </span>
                  </button>

                  {/* All formats bundle */}
                  <button
                    onClick={() =>
                      generateAndDownloadZip(
                        currentBatchFiles,
                        'all_formats',
                        `Batch_${selectedBatchIndex + 1}_All_Formats.zip`
                      )
                    }
                    disabled={isProcessing}
                    className="p-3.5 bg-white border border-indigo-200 rounded-xl hover:border-indigo-400 hover:shadow-xs transition-all flex flex-col justify-between text-left group cursor-pointer disabled:opacity-50"
                  >
                    <div>
                      <div className="flex items-center space-x-2 text-xs font-bold text-indigo-950">
                        <Package className="w-4 h-4 text-indigo-600" />
                        <span>All Formats Bundle</span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        MD + DOCX + PDF in folders
                      </p>
                    </div>
                    <span className="mt-3 inline-flex items-center space-x-1 text-xs font-semibold text-indigo-600 group-hover:text-indigo-700">
                      <Download className="w-3.5 h-3.5" />
                      <span>Download Bundle</span>
                    </span>
                  </button>
                </div>
              </div>

              {/* Documents in Active Batch with Live Real-time Statuses */}
              <div className="space-y-2">
                <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Documents in Batch {selectedBatchIndex + 1} ({currentBatchFiles.length})
                </span>

                <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100 max-h-60 overflow-y-auto">
                  {currentBatchFiles.map((file, idx) => {
                    const status = fileStatuses[file.id] || 'idle';

                    return (
                      <div
                        key={file.id}
                        className={`p-3 flex items-center justify-between gap-2 text-xs transition-colors ${
                          status === 'processing'
                            ? 'bg-blue-50/80'
                            : status === 'done'
                            ? 'bg-emerald-50/30'
                            : 'bg-white hover:bg-slate-50/60'
                        }`}
                      >
                        <div className="flex items-center space-x-2 min-w-0 flex-1">
                          <span className="text-slate-400 font-mono text-[10px] w-6 shrink-0">
                            #{selectedBatchIndex * batchSize + idx + 1}
                          </span>
                          <span className="font-semibold text-slate-800 truncate">
                            {file.name}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            ({file.wordCount} words)
                          </span>

                          {/* Live Status Badge */}
                          {status === 'processing' && (
                            <span className="inline-flex items-center space-x-1 text-[10px] font-semibold text-blue-700 bg-blue-100/90 px-2 py-0.5 rounded-full animate-pulse">
                              <Loader2 className="w-3 h-3 animate-spin text-blue-600" />
                              <span>Converting...</span>
                            </span>
                          )}
                          {status === 'done' && (
                            <span className="inline-flex items-center space-x-0.5 text-[10px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                              <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                              <span>Ready</span>
                            </span>
                          )}
                          {status === 'pending' && (
                            <span className="text-[10px] text-slate-400 bg-slate-100 px-1.5 py-0.5 rounded-full">
                              Queued
                            </span>
                          )}
                          {status === 'error' && (
                            <span className="inline-flex items-center space-x-0.5 text-[10px] font-medium text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded-full">
                              <AlertCircle className="w-3 h-3 text-amber-600" />
                              <span>Fallback</span>
                            </span>
                          )}
                        </div>

                        <div className="flex items-center space-x-1.5 shrink-0">
                          <button
                            onClick={() => handleDownloadSingleMd(file)}
                            className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-medium transition-colors"
                          >
                            .md
                          </button>
                          <button
                            onClick={() => handleDownloadSingleDocx(file)}
                            className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded text-[11px] font-medium transition-colors"
                          >
                            .docx
                          </button>
                          <button
                            onClick={() => handleDownloadSinglePdf(file)}
                            className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded text-[11px] font-medium transition-colors"
                          >
                            .pdf
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* MODE 2: SINGLE FULL ZIP */}
          {exportMode === 'all' && (
            <div className="space-y-4">
              <div className="p-4 bg-amber-50/80 border border-amber-200 rounded-xl text-xs text-amber-900">
                <strong>Note:</strong> Generating all {files.length} documents in a single archive may take a few moments. For maximum performance and structured folders, consider the <strong>Smart Batches</strong> option.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {/* Markdown ZIP */}
                <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex items-center space-x-2 text-xs font-bold text-slate-900">
                      <FileCode className="w-4 h-4 text-slate-600" />
                      <span>Markdown (.md) ZIP</span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      All {files.length} Markdown source files.
                    </p>
                  </div>
                  <button
                    onClick={() => generateAndDownloadZip(files, 'md', 'all_markdown_documents.zip')}
                    disabled={isProcessing}
                    className="w-full py-2 px-3 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg shadow-2xs transition-colors flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export All .MD ZIP</span>
                  </button>
                </div>

                {/* Word DOCX ZIP */}
                <div className="p-4 bg-blue-50/60 border border-blue-200/80 rounded-xl flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex items-center space-x-2 text-xs font-bold text-blue-950">
                      <FileText className="w-4 h-4 text-blue-600" />
                      <span>Word (.docx) ZIP</span>
                    </div>
                    <p className="text-[11px] text-blue-800/80 mt-1">
                      All {files.length} formatted Word documents.
                    </p>
                  </div>
                  <button
                    onClick={() => generateAndDownloadZip(files, 'docx', 'all_word_docx_documents.zip')}
                    disabled={isProcessing}
                    className="w-full py-2 px-3 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-2xs transition-colors flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export All .DOCX ZIP</span>
                  </button>
                </div>

                {/* PDF ZIP */}
                <div className="p-4 bg-rose-50/60 border border-rose-200/80 rounded-xl flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex items-center space-x-2 text-xs font-bold text-rose-950">
                      <FileType className="w-4 h-4 text-rose-600" />
                      <span>PDF (.pdf) ZIP</span>
                    </div>
                    <p className="text-[11px] text-rose-800/80 mt-1">
                      All {files.length} vectorized PDF documents.
                    </p>
                  </div>
                  <button
                    onClick={() => generateAndDownloadZip(files, 'pdf', 'all_pdf_documents.zip')}
                    disabled={isProcessing}
                    className="w-full py-2 px-3 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-2xs transition-colors flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export All .PDF ZIP</span>
                  </button>
                </div>

                {/* Complete All-in-One Bundle */}
                <div className="p-4 bg-linear-to-br from-indigo-50 to-blue-50 border border-indigo-200 rounded-xl flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex items-center space-x-2 text-xs font-bold text-indigo-950">
                      <Package className="w-4 h-4 text-indigo-600" />
                      <span>All Formats Bundle</span>
                    </div>
                    <p className="text-[11px] text-indigo-800/80 mt-1">
                      MD, DOCX, and PDF in categorized folders.
                    </p>
                  </div>
                  <button
                    onClick={() => generateAndDownloadZip(files, 'all_formats', 'all_documents_complete_bundle.zip')}
                    disabled={isProcessing}
                    className="w-full py-2 px-3 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-2xs transition-colors flex items-center justify-center space-x-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Package className="w-3.5 h-3.5" />
                    <span>Download All (Bundle)</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* MODE 3: CUSTOM SELECTION */}
          {exportMode === 'custom' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-slate-100">
                <div className="flex items-center space-x-2">
                  <button
                    onClick={selectAll}
                    className="px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg cursor-pointer transition-colors"
                  >
                    Select All ({files.length})
                  </button>
                  <button
                    onClick={deselectAll}
                    className="px-2.5 py-1 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg cursor-pointer transition-colors"
                  >
                    Deselect All
                  </button>
                </div>

                <div className="flex items-center space-x-2">
                  <button
                    onClick={() =>
                      generateAndDownloadZip(
                        customSelectedFiles,
                        'docx',
                        `Selected_${customSelectedFiles.length}_Docs.zip`
                      )
                    }
                    disabled={customSelectedFiles.length === 0 || isProcessing}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-2xs transition-colors cursor-pointer disabled:opacity-50 flex items-center space-x-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export Selected DOCX ({customSelectedFiles.length})</span>
                  </button>

                  <button
                    onClick={() =>
                      generateAndDownloadZip(
                        customSelectedFiles,
                        'pdf',
                        `Selected_${customSelectedFiles.length}_PDFs.zip`
                      )
                    }
                    disabled={customSelectedFiles.length === 0 || isProcessing}
                    className="px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg shadow-2xs transition-colors cursor-pointer disabled:opacity-50 flex items-center space-x-1"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export Selected PDF ({customSelectedFiles.length})</span>
                  </button>
                </div>
              </div>

              {/* Custom selection checklist with live statuses */}
              <div className="border border-slate-200 rounded-xl overflow-hidden divide-y divide-slate-100 max-h-72 overflow-y-auto">
                {files.map((file) => {
                  const isChecked = selectedFileIds.has(file.id);
                  const status = fileStatuses[file.id] || 'idle';

                  return (
                    <div
                      key={file.id}
                      onClick={() => toggleFileSelection(file.id)}
                      className={`p-3 flex items-center justify-between gap-3 text-xs cursor-pointer transition-colors ${
                        status === 'processing'
                          ? 'bg-blue-50/80'
                          : isChecked
                          ? 'bg-blue-50/40'
                          : 'hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center space-x-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}} // Handled by container click
                          className="rounded border-slate-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                        <span className="font-semibold text-slate-800 truncate">
                          {file.name}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          ({file.wordCount} words)
                        </span>

                        {status === 'processing' && (
                          <span className="inline-flex items-center space-x-1 text-[10px] font-semibold text-blue-700 bg-blue-100 px-2 py-0.5 rounded-full animate-pulse">
                            <Loader2 className="w-3 h-3 animate-spin text-blue-600" />
                            <span>Converting...</span>
                          </span>
                        )}
                        {status === 'done' && (
                          <span className="inline-flex items-center space-x-0.5 text-[10px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            <span>Ready</span>
                          </span>
                        )}
                      </div>

                      <div className="flex items-center space-x-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => handleDownloadSingleMd(file)}
                          className="px-2 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded text-[11px] font-medium transition-colors"
                        >
                          .md
                        </button>
                        <button
                          onClick={() => handleDownloadSingleDocx(file)}
                          className="px-2 py-1 bg-blue-50 hover:bg-blue-100 text-blue-700 rounded text-[11px] font-medium transition-colors"
                        >
                          .docx
                        </button>
                        <button
                          onClick={() => handleDownloadSinglePdf(file)}
                          className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-700 rounded text-[11px] font-medium transition-colors"
                        >
                          .pdf
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span>Tayana Academy High-Throughput Batch Processing Engine</span>
          <button
            onClick={onClose}
            disabled={isProcessing}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer disabled:opacity-50"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};
