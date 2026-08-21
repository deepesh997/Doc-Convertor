import React, { useRef } from 'react';
import {
  FileCode,
  Settings,
  Plus,
  Sparkles,
  CheckCircle2,
  Archive,
  FolderPlus,
  GraduationCap,
  ExternalLink,
  ArrowLeftRight,
} from 'lucide-react';
import { isSupportedDocument } from './Dropzone';

interface HeaderProps {
  totalFiles: number;
  convertedCount: number;
  onOpenSettings: () => void;
  onDownloadAll: () => void;
  onNewFile: () => void;
  onLoadSample: () => void;
  onFolderAdded?: (files: File[]) => void;
}

export const Header: React.FC<HeaderProps> = ({
  totalFiles,
  convertedCount,
  onOpenSettings,
  onDownloadAll,
  onNewFile,
  onLoadSample,
  onFolderAdded,
}) => {
  const folderInputRef = useRef<HTMLInputElement>(null);

  const handleFolderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0 && onFolderAdded) {
      const rawFiles = Array.from(e.target.files) as File[];
      const validFiles = rawFiles.filter(isSupportedDocument);
      if (validFiles.length > 0) {
        onFolderAdded(validFiles);
      } else {
        alert(
          `Scanned ${rawFiles.length} files in the folder, but found no supported (.docx, .pdf, .md, .txt) files.`
        );
      }
      e.target.value = '';
    }
  };

  return (
    <header className="bg-white border-b border-slate-200/90 sticky top-0 z-30 shadow-xs">
      <input
        type="file"
        ref={folderInputRef}
        onChange={handleFolderChange}
        {...({ webkitdirectory: '', directory: '' } as any)}
        multiple
        className="hidden"
      />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-4">
          {/* Logo & Branding */}
          <div className="flex items-center space-x-3.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-linear-to-br from-blue-600 via-blue-700 to-indigo-700 flex items-center justify-center text-white shadow-sm shadow-blue-500/20 shrink-0">
              <ArrowLeftRight className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center space-x-2.5 flex-nowrap">
                <h1 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight whitespace-nowrap">
                  Universal Document Converter
                </h1>
                <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-blue-50 text-blue-700 border border-blue-200/70 whitespace-nowrap">
                  DOCX ⇄ PDF ⇄ MD
                </span>
                <a
                  href="https://tayanaacademy.com/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hidden xl:inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-900 border border-amber-200/80 hover:bg-amber-100 transition-colors whitespace-nowrap"
                  title="Tayana Academy"
                >
                  <GraduationCap className="w-3.5 h-3.5 text-amber-600" />
                  <span>Tayana Academy</span>
                  <ExternalLink className="w-3 h-3 text-amber-500" />
                </a>
              </div>
              <p className="text-xs text-slate-500 truncate hidden md:block mt-0.5">
                Convert Word & PDF to Markdown, and Markdown to styled Word & PDF
              </p>
            </div>
          </div>

          {/* Action Toolbar */}
          <div className="flex items-center space-x-2 shrink-0">
            {/* Tayana Academy Link for smaller screens */}
            <a
              href="https://tayanaacademy.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex xl:hidden items-center space-x-1.5 px-2.5 py-1.5 text-xs font-medium text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200/80 rounded-lg transition-colors whitespace-nowrap"
              title="Visit Tayana Academy"
            >
              <GraduationCap className="w-3.5 h-3.5 text-amber-600" />
              <span className="hidden sm:inline">Tayana Academy</span>
            </a>

            {totalFiles > 0 && (
              <div className="hidden 2xl:flex items-center space-x-1.5 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 whitespace-nowrap">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>
                  <strong>{convertedCount}</strong> / <strong>{totalFiles}</strong>
                </span>
              </div>
            )}

            {onFolderAdded && (
              <button
                onClick={() => folderInputRef.current?.click()}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-lg shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
                title="Upload Folder (.docx, .pdf, .md)"
              >
                <FolderPlus className="w-4 h-4 text-blue-600" />
                <span className="hidden sm:inline">Upload Folder</span>
              </button>
            )}

            <button
              onClick={onLoadSample}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-lg shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
              title="Try Sample Document"
            >
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span className="hidden md:inline">Try Sample</span>
            </button>

            <button
              onClick={onNewFile}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-lg shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
              title="Paste or Create New Markdown"
            >
              <Plus className="w-4 h-4 text-slate-600" />
              <span className="hidden md:inline">New / Paste</span>
            </button>

            <button
              onClick={onOpenSettings}
              className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg border border-slate-200 transition-colors cursor-pointer"
              title="Document Styling Settings"
            >
              <Settings className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
            </button>

            {totalFiles > 0 && (
              <button
                onClick={onDownloadAll}
                className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-colors cursor-pointer whitespace-nowrap"
              >
                <Archive className="w-4 h-4" />
                <span>Batch Export</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
