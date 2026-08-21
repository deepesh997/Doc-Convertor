import React, { useState, useMemo } from 'react';
import {
  FileText,
  Download,
  Trash2,
  Eye,
  FileCheck,
  RefreshCw,
  Archive,
  Folder,
  FileType,
  Loader2,
  FileCode,
  Search,
  CheckCircle2,
  XCircle,
} from 'lucide-react';
import { MarkdownFileItem } from '../types';

interface FileListProps {
  files: MarkdownFileItem[];
  activeFileId: string | null;
  onSelectFile: (id: string) => void;
  onDownloadMarkdown: (file: MarkdownFileItem) => void;
  onDownloadDocx: (file: MarkdownFileItem) => Promise<void> | void;
  onDownloadPdf: (file: MarkdownFileItem) => Promise<void> | void;
  onRemoveFile: (id: string) => void;
  onReconvertFile: (id: string) => void;
  onDownloadAll?: () => void;
  onClearAll?: () => void;
}

export const FileList: React.FC<FileListProps> = ({
  files,
  activeFileId,
  onSelectFile,
  onDownloadMarkdown,
  onDownloadDocx,
  onDownloadPdf,
  onRemoveFile,
  onReconvertFile,
  onDownloadAll,
  onClearAll,
}) => {
  const [downloadingPdfId, setDownloadingPdfId] = useState<string | null>(null);
  const [downloadingDocxId, setDownloadingDocxId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState<'all' | 'markdown' | 'docx' | 'pdf'>('all');
  const [visibleLimit, setVisibleLimit] = useState(25);

  const handlePdfDownload = async (file: MarkdownFileItem) => {
    setDownloadingPdfId(file.id);
    try {
      await onDownloadPdf(file);
    } catch (err) {
      console.error('PDF Download failed:', err);
    } finally {
      setDownloadingPdfId(null);
    }
  };

  const handleDocxDownload = async (file: MarkdownFileItem) => {
    setDownloadingDocxId(file.id);
    try {
      await onDownloadDocx(file);
    } catch (err) {
      console.error('DOCX Download failed:', err);
    } finally {
      setDownloadingDocxId(null);
    }
  };

  // Compute counts
  const mdCount = files.filter((f) => f.sourceType === 'markdown').length;
  const docxCount = files.filter((f) => f.sourceType === 'docx').length;
  const pdfCount = files.filter((f) => f.sourceType === 'pdf').length;

  // Filtered files based on search query & format tab
  const filteredFiles = useMemo(() => {
    return files.filter((file) => {
      const matchesFormat =
        formatFilter === 'all' || file.sourceType === formatFilter;

      if (!matchesFormat) return false;

      if (!searchQuery.trim()) return true;

      const q = searchQuery.toLowerCase();
      return (
        file.name.toLowerCase().includes(q) ||
        (file.relativePath && file.relativePath.toLowerCase().includes(q))
      );
    });
  }, [files, formatFilter, searchQuery]);

  if (files.length === 0) return null;

  const displayedFiles = filteredFiles.slice(0, visibleLimit);
  const hasMore = filteredFiles.length > visibleLimit;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-4">
      {/* Header bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-100 gap-2">
        <div className="flex items-center space-x-2">
          <FileText className="w-5 h-5 text-blue-600" />
          <h2 className="text-sm font-semibold text-slate-900">
            Loaded Documents ({files.length})
          </h2>
          {filteredFiles.length !== files.length && (
            <span className="text-xs font-normal text-slate-500">
              ({filteredFiles.length} filtered)
            </span>
          )}
        </div>

        <div className="flex items-center space-x-2 flex-wrap gap-y-1">
          {onClearAll && files.length > 1 && (
            <button
              onClick={() => {
                if (window.confirm(`Are you sure you want to remove all ${files.length} documents?`)) {
                  onClearAll();
                }
              }}
              className="inline-flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium text-red-600 bg-red-50 hover:bg-red-100 border border-red-200/80 rounded-lg transition-colors cursor-pointer"
              title="Clear all loaded documents"
            >
              <Trash2 className="w-3.5 h-3.5 text-red-500" />
              <span>Clear All</span>
            </button>
          )}

          {onDownloadAll && files.length > 0 && (
            <button
              onClick={onDownloadAll}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 border border-blue-200/80 rounded-lg transition-colors cursor-pointer"
            >
              <Archive className="w-3.5 h-3.5 text-blue-600" />
              <span>Batch Download ({files.length})</span>
            </button>
          )}
        </div>
      </div>

      {/* Search & Filter Toolbar for 100+ documents */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        {/* Format Filter Chips */}
        <div className="flex items-center space-x-1 bg-slate-100/80 p-1 rounded-xl shrink-0 overflow-x-auto">
          <button
            onClick={() => setFormatFilter('all')}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              formatFilter === 'all'
                ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All ({files.length})
          </button>
          {mdCount > 0 && (
            <button
              onClick={() => setFormatFilter('markdown')}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                formatFilter === 'markdown'
                  ? 'bg-white text-indigo-700 shadow-2xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Markdown ({mdCount})
            </button>
          )}
          {docxCount > 0 && (
            <button
              onClick={() => setFormatFilter('docx')}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                formatFilter === 'docx'
                  ? 'bg-white text-blue-700 shadow-2xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Word ({docxCount})
            </button>
          )}
          {pdfCount > 0 && (
            <button
              onClick={() => setFormatFilter('pdf')}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                formatFilter === 'pdf'
                  ? 'bg-white text-rose-700 shadow-2xs font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              PDF ({pdfCount})
            </button>
          )}
        </div>

        {/* Quick Search */}
        <div className="relative flex-1 sm:max-w-xs">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search documents by name or folder..."
            className="w-full pl-8 pr-7 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:ring-2 focus:ring-blue-500 focus:outline-hidden transition-all"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
            >
              <XCircle className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Document Items List */}
      <div className="grid grid-cols-1 divide-y divide-slate-100">
        {displayedFiles.map((file) => {
          const isActive = file.id === activeFileId;

          return (
            <div
              key={file.id}
              className={`py-3 px-3 rounded-xl transition-all flex flex-col lg:flex-row lg:items-center justify-between gap-3 ${
                isActive
                  ? 'bg-blue-50/70 border border-blue-200 shadow-2xs'
                  : 'hover:bg-slate-50/80 border border-transparent'
              }`}
            >
              {/* File Info */}
              <div
                onClick={() => onSelectFile(file.id)}
                className="flex items-center space-x-3 cursor-pointer flex-1 min-w-0"
              >
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                    file.sourceType === 'docx'
                      ? 'bg-blue-100 text-blue-700'
                      : file.sourceType === 'pdf'
                      ? 'bg-rose-100 text-rose-700'
                      : isActive
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {file.sourceType === 'docx' ? (
                    <FileText className="w-4 h-4" />
                  ) : file.sourceType === 'pdf' ? (
                    <FileType className="w-4 h-4" />
                  ) : (
                    <FileCode className="w-4 h-4" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center space-x-2 flex-wrap gap-y-1">
                    <h3
                      className={`text-sm font-medium truncate ${
                        isActive ? 'text-blue-900 font-semibold' : 'text-slate-900'
                      }`}
                    >
                      {file.name}
                    </h3>

                    {/* Source Format Badge */}
                    {file.sourceType === 'docx' && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800 border border-blue-200">
                        DOCX ➔ MD
                      </span>
                    )}
                    {file.sourceType === 'pdf' && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                        PDF ➔ MD
                      </span>
                    )}
                    {file.sourceType === 'markdown' && (
                      <span className="inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200">
                        MD ➔ DOCX/PDF
                      </span>
                    )}

                    {file.relativePath && file.relativePath !== file.name && (
                      <span className="inline-flex items-center space-x-1 px-2 py-0.5 rounded-md text-[10px] font-mono bg-slate-100 text-slate-600 border border-slate-200">
                        <Folder className="w-3 h-3 text-amber-500 shrink-0" />
                        <span className="truncate max-w-[180px]" title={file.relativePath}>
                          {file.relativePath.includes('/')
                            ? file.relativePath.substring(0, file.relativePath.lastIndexOf('/') + 1)
                            : file.relativePath}
                        </span>
                      </span>
                    )}

                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-medium bg-emerald-50 text-emerald-700 border border-emerald-200">
                      <CheckCircle2 className="w-3 h-3 mr-1 text-emerald-600" />
                      Ready
                    </span>
                  </div>

                  <div className="flex items-center space-x-3 text-xs text-slate-500 mt-0.5 truncate">
                    <span>{file.wordCount} words</span>
                    <span>•</span>
                    <span>{(file.size / 1024).toFixed(1)} KB</span>
                    <span>•</span>
                    <span className="text-slate-400">
                      Export available: <strong className="text-slate-600">.md</strong>,{' '}
                      <strong className="text-slate-600">.docx</strong>,{' '}
                      <strong className="text-slate-600">.pdf</strong>
                    </span>
                  </div>
                </div>
              </div>

              {/* Action Buttons: Download MD, DOCX, PDF */}
              <div className="flex items-center space-x-1.5 flex-wrap gap-y-1 self-end lg:self-center shrink-0">
                <button
                  onClick={() => onSelectFile(file.id)}
                  className={`inline-flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-blue-600 text-white shadow-2xs'
                      : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                  }`}
                  title="Open in Workspace Editor & Live Document Preview"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{isActive ? 'Editing' : 'Open'}</span>
                </button>

                {/* Download .md */}
                <button
                  onClick={() => onDownloadMarkdown(file)}
                  className="inline-flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg shadow-2xs transition-colors cursor-pointer"
                  title="Download as Markdown (.md)"
                >
                  <FileCode className="w-3.5 h-3.5 text-slate-600" />
                  <span>.md</span>
                </button>

                {/* Download .docx */}
                <button
                  onClick={() => handleDocxDownload(file)}
                  disabled={downloadingDocxId === file.id}
                  className="inline-flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg shadow-2xs transition-colors cursor-pointer"
                  title="Download formatted Word document (.docx)"
                >
                  {downloadingDocxId === file.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>.docx</span>
                </button>

                {/* Download .pdf */}
                <button
                  onClick={() => handlePdfDownload(file)}
                  disabled={downloadingPdfId === file.id}
                  className="inline-flex items-center space-x-1 px-2.5 py-1.5 text-xs font-medium text-white bg-rose-600 hover:bg-rose-700 disabled:opacity-50 rounded-lg shadow-2xs transition-colors cursor-pointer"
                  title="Download formatted PDF document (.pdf)"
                >
                  {downloadingPdfId === file.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileType className="w-3.5 h-3.5" />
                  )}
                  <span>.pdf</span>
                </button>

                {/* Reconvert */}
                <button
                  onClick={() => onReconvertFile(file.id)}
                  className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                  title="Re-render document"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>

                {/* Remove */}
                <button
                  onClick={() => onRemoveFile(file.id)}
                  className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                  title="Remove document"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pagination / Show More for large batches */}
      {hasMore && (
        <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>
            Showing <strong>{displayedFiles.length}</strong> of{' '}
            <strong>{filteredFiles.length}</strong> documents
          </span>
          <div className="flex items-center space-x-2">
            <button
              onClick={() => setVisibleLimit((prev) => prev + 25)}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-medium rounded-lg transition-colors cursor-pointer"
            >
              Load next 25
            </button>
            <button
              onClick={() => setVisibleLimit(filteredFiles.length)}
              className="px-3 py-1.5 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold rounded-lg transition-colors cursor-pointer"
            >
              Show all ({filteredFiles.length})
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
