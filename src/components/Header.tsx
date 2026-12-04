import React from 'react';
import {
  Settings,
  Archive,
  GraduationCap,
  ExternalLink,
} from 'lucide-react';

interface HeaderProps {
  totalFiles: number;
  onOpenSettings: () => void;
  onDownloadAll: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  totalFiles,
  onOpenSettings,
  onDownloadAll,
}) => {
  return (
    <header className="bg-white border-b border-slate-200/90 sticky top-0 z-30 shadow-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-4">
          {/* Logo & Branding */}
          <div className="flex items-center space-x-3 min-w-0">
            <img
              src="/favicon.svg"
              alt="Universal Document Converter"
              className="w-10 h-10 rounded-xl shadow-sm shadow-blue-500/20 shrink-0"
            />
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
                  className="hidden lg:inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-900 border border-amber-200/80 hover:bg-amber-100 transition-colors whitespace-nowrap"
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

          {/* Global Action Toolbar (Single Source of Truth for Settings & Batch Export) */}
          <div className="flex items-center space-x-2 shrink-0">
            <button
              onClick={onOpenSettings}
              className="inline-flex items-center space-x-1.5 px-3 py-1.5 text-xs sm:text-sm font-medium text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 hover:border-slate-300 rounded-lg shadow-2xs transition-colors cursor-pointer whitespace-nowrap"
              title="Configure Typography, Margins, Header/Footer & Branding"
            >
              <Settings className="w-4 h-4 text-slate-600" />
              <span className="hidden sm:inline">Style Settings</span>
            </button>

            {totalFiles > 0 && (
              <button
                onClick={onDownloadAll}
                className="inline-flex items-center space-x-1.5 px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-colors cursor-pointer whitespace-nowrap"
                title="Export all loaded documents as a ZIP archive"
              >
                <Archive className="w-4 h-4" />
                <span>Batch Export ({totalFiles})</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </header>
  );
};
