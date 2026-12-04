import React, { useRef, useState } from 'react';
import {
  Upload,
  FileText,
  Sparkles,
  Clipboard,
  ArrowRight,
  FolderPlus,
  FolderSearch,
  CheckCircle2,
  FileType,
  ArrowLeftRight,
  AlertCircle,
} from 'lucide-react';
import { SAMPLE_MARKDOWN_FILES } from '../lib/sampleFiles';

interface DropzoneProps {
  onFilesAdded: (files: File[]) => void;
  onSelectSample: (sampleIndex: number) => void;
}

export const isSupportedDocument = (file: File) => {
  const name = file.name.toLowerCase();
  return (
    name.endsWith('.md') ||
    name.endsWith('.markdown') ||
    name.endsWith('.mdown') ||
    name.endsWith('.mkd') ||
    name.endsWith('.txt') ||
    name.endsWith('.docx') ||
    name.endsWith('.doc') ||
    name.endsWith('.pdf') ||
    file.type === 'text/markdown' ||
    file.type === 'text/plain' ||
    file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
    file.type === 'application/pdf'
  );
};

const getFilesFromDataTransferItems = async (
  items: DataTransferItemList
): Promise<File[]> => {
  const files: File[] = [];

  const readEntry = (entry: any): Promise<File[]> => {
    return new Promise((resolve) => {
      if (!entry) return resolve([]);
      if (entry.isFile) {
        entry.file(
          (file: File) => {
            if (entry.fullPath) {
              (file as any).relativePath = entry.fullPath.replace(/^\/+/, '');
            }
            resolve([file]);
          },
          () => resolve([])
        );
      } else if (entry.isDirectory) {
        const dirReader = entry.createReader();
        const allEntries: any[] = [];

        const readAllEntries = () => {
          dirReader.readEntries(
            async (entries: any[]) => {
              if (entries.length === 0) {
                const filePromises = allEntries.map((e) => readEntry(e));
                const fileArrays = await Promise.all(filePromises);
                resolve(fileArrays.flat());
              } else {
                allEntries.push(...entries);
                readAllEntries();
              }
            },
            () => resolve([])
          );
        };

        readAllEntries();
      } else {
        resolve([]);
      }
    });
  };

  const entryPromises: Promise<File[]>[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (item.kind === 'file') {
      if (typeof item.webkitGetAsEntry === 'function') {
        const entry = item.webkitGetAsEntry();
        if (entry) {
          entryPromises.push(readEntry(entry));
          continue;
        }
      }
      const file = item.getAsFile();
      if (file) files.push(file);
    }
  }

  const resultArrays = await Promise.all(entryPromises);
  return [...files, ...resultArrays.flat()];
};

export const Dropzone: React.FC<DropzoneProps> = ({
  onFilesAdded,
  onSelectSample,
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [showPasteModal, setShowPasteModal] = useState(false);
  const [pastedContent, setPastedContent] = useState('');
  const [pastedFilename, setPastedFilename] = useState('untitled.md');
  const [lastUploadedCount, setLastUploadedCount] = useState<number | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    let droppedFiles: File[] = [];

    if (e.dataTransfer.items && e.dataTransfer.items.length > 0) {
      droppedFiles = await getFilesFromDataTransferItems(e.dataTransfer.items);
    } else if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      droppedFiles = Array.from(e.dataTransfer.files);
    }

    const validFiles = droppedFiles.filter(isSupportedDocument);

    if (validFiles.length > 0) {
      setUploadError(null);
      setLastUploadedCount(validFiles.length);
      onFilesAdded(validFiles);
    } else {
      setUploadError('No supported files (.docx, .pdf, .md, .txt) were found in the dropped item.');
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const validFiles = Array.from(e.target.files).filter(isSupportedDocument);
      if (validFiles.length > 0) {
        setUploadError(null);
        setLastUploadedCount(validFiles.length);
        onFilesAdded(validFiles);
      } else {
        setUploadError('No valid Word (.docx), PDF (.pdf), or Markdown (.md) files were selected.');
      }
      e.target.value = '';
    }
  };

  const handleFolderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const rawFiles = Array.from(e.target.files);
      const validFiles = rawFiles.filter(isSupportedDocument);
      if (validFiles.length > 0) {
        setUploadError(null);
        setLastUploadedCount(validFiles.length);
        onFilesAdded(validFiles);
      } else {
        setUploadError(
          `Scanned ${rawFiles.length} files in the folder, but found no supported (.docx, .pdf, .md) documents.`
        );
      }
      e.target.value = '';
    }
  };

  const handleSubmitPastedText = () => {
    if (!pastedContent.trim()) return;
    let filename = pastedFilename.trim() || 'pasted_document.md';
    if (!filename.endsWith('.md') && !filename.endsWith('.markdown')) {
      filename += '.md';
    }
    const blob = new Blob([pastedContent], { type: 'text/markdown' });
    const file = new File([blob], filename, { type: 'text/markdown' });
    onFilesAdded([file]);
    setPastedContent('');
    setShowPasteModal(false);
  };

  return (
    <div className="space-y-6">
      {/* Primary Drag & Drop Zone */}
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        className={`relative border-2 border-dashed rounded-2xl p-8 sm:p-12 text-center transition-all duration-200 ${
          isDragging
            ? 'border-blue-500 bg-blue-50/80 scale-[1.005] shadow-lg shadow-blue-500/10'
            : 'border-slate-300/90 hover:border-blue-400 bg-white hover:bg-slate-50/70 shadow-xs'
        }`}
      >
        {/* Hidden File Input (Multiple Files: docx, pdf, md) */}
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileChange}
          accept=".docx,.doc,.pdf,.md,.markdown,.mdown,.mkd,.txt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/pdf,text/markdown,text/plain"
          multiple
          className="hidden"
        />

        {/* Hidden Folder Input (Directory Picker) */}
        <input
          type="file"
          ref={folderInputRef}
          onChange={handleFolderChange}
          {...({ webkitdirectory: '', directory: '' } as any)}
          multiple
          className="hidden"
        />

        <div className="max-w-2xl mx-auto space-y-4">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-600 shadow-xs">
            {isDragging ? (
              <FolderSearch className="w-7 h-7 animate-bounce text-blue-600" />
            ) : (
              <ArrowLeftRight className="w-7 h-7 text-blue-600" />
            )}
          </div>

          <div>
            <h3 className="text-xl font-bold text-slate-900 tracking-tight">
              Universal Document Converter: Word • PDF • Markdown
            </h3>
            <p className="text-sm text-slate-500 mt-1.5 max-w-lg mx-auto leading-relaxed">
              Drop <strong className="text-blue-700 font-semibold">Word (.docx)</strong> or <strong className="text-rose-700 font-semibold">PDF (.pdf)</strong> to convert into clean <strong>Markdown (.md)</strong>, or upload <strong className="text-indigo-700 font-semibold">Markdown (.md)</strong> to convert into styled Word & PDF.
            </p>
          </div>

          {/* Action Buttons */}
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center space-x-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Select Files (DOCX, PDF, MD)</span>
            </button>

            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center space-x-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 active:bg-slate-100 rounded-xl shadow-2xs transition-colors cursor-pointer"
            >
              <FolderPlus className="w-4 h-4 text-blue-600" />
              <span>Upload Folder</span>
            </button>

            <button
              type="button"
              onClick={() => setShowPasteModal(true)}
              className="inline-flex items-center space-x-2 px-4 py-2.5 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 active:bg-slate-300 rounded-xl transition-colors cursor-pointer"
            >
              <Clipboard className="w-4 h-4 text-slate-600" />
              <span>Paste Text</span>
            </button>
          </div>

          {/* Supported Format Badges */}
          <div className="flex flex-wrap items-center justify-center gap-2 text-xs pt-2">
            <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/70 font-mono text-[11px] font-semibold">
              <span>DOCX ➔ MD</span>
            </span>
            <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200/70 font-mono text-[11px] font-semibold">
              <span>PDF ➔ MD</span>
            </span>
            <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200/70 font-mono text-[11px] font-semibold">
              <span>MD ➔ DOCX & PDF</span>
            </span>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 border border-slate-200/60 font-mono text-[11px] font-medium">
              Recursive Folders
            </span>
          </div>

          {uploadError && (
            <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-800 text-xs font-medium">
              <AlertCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
              <span>{uploadError}</span>
            </div>
          )}

          {lastUploadedCount !== null && !uploadError && (
            <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
              <span>Successfully imported {lastUploadedCount} document(s)</span>
            </div>
          )}
        </div>
      </div>

      {/* Quick Sample Presets (Balanced 6-Card Grid) */}
      <div className="bg-slate-50 border border-slate-200/80 rounded-2xl p-5 sm:p-6">
        <div className="flex items-center space-x-2 text-slate-800 font-semibold text-sm mb-3.5">
          <Sparkles className="w-4 h-4 text-amber-500" />
          <span>Try our instant multi-format sample documents:</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {SAMPLE_MARKDOWN_FILES.map((sample, idx) => (
            <button
              key={idx}
              onClick={() => onSelectSample(idx)}
              className="flex items-start justify-between p-3.5 bg-white hover:bg-blue-50/40 border border-slate-200/90 hover:border-blue-300 rounded-xl transition-all text-left group shadow-2xs hover:shadow-xs cursor-pointer"
            >
              <div className="space-y-1.5 pr-2 min-w-0 flex-1">
                <div className="flex items-center space-x-2">
                  {sample.sourceType === 'docx' ? (
                    <FileText className="w-4 h-4 text-blue-600 shrink-0" />
                  ) : sample.sourceType === 'pdf' ? (
                    <FileType className="w-4 h-4 text-rose-600 shrink-0" />
                  ) : (
                    <FileText className="w-4 h-4 text-indigo-600 shrink-0" />
                  )}
                  <span className="text-xs font-semibold text-slate-900 group-hover:text-blue-700 truncate">
                    {sample.name}
                  </span>
                </div>
                <div className="flex items-center space-x-1">
                  <span
                    className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-semibold uppercase tracking-wider ${
                      sample.sourceType === 'docx'
                        ? 'bg-blue-100 text-blue-800'
                        : sample.sourceType === 'pdf'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-indigo-100 text-indigo-800'
                    }`}
                  >
                    {sample.category}
                  </span>
                </div>
                <p className="text-[10px] text-slate-500 font-mono truncate">
                  {sample.filename}
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-slate-300 group-hover:text-blue-600 group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
            </button>
          ))}
        </div>
      </div>

      {/* Paste Modal */}
      {showPasteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl p-6 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-semibold text-slate-900 flex items-center space-x-2">
                <Clipboard className="w-5 h-5 text-blue-600" />
                <span>Paste Markdown or Plain Text</span>
              </h3>
              <button
                onClick={() => setShowPasteModal(false)}
                className="text-slate-400 hover:text-slate-600 text-sm font-medium cursor-pointer"
              >
                Cancel
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Document Filename
                </label>
                <input
                  type="text"
                  value={pastedFilename}
                  onChange={(e) => setPastedFilename(e.target.value)}
                  placeholder="e.g. my_notes.md"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Source Text
                </label>
                <textarea
                  rows={10}
                  value={pastedContent}
                  onChange={(e) => setPastedContent(e.target.value)}
                  placeholder="# Hello World&#10;&#10;Write or paste your **Markdown** here..."
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>
            </div>

            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                onClick={() => setShowPasteModal(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleSubmitPastedText}
                disabled={!pastedContent.trim()}
                className="px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg shadow-xs cursor-pointer"
              >
                Create Document
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
