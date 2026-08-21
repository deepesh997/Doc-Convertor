import React from 'react';
import {
  X,
  Sliders,
  Type,
  Palette,
  AlignLeft,
  FileText,
  FileSpreadsheet,
  Check,
  RotateCcw,
  GraduationCap,
} from 'lucide-react';
import { DocxThemeSettings, FontPreset, MarginPreset, LineSpacingPreset, DEFAULT_THEME_SETTINGS } from '../types';

interface SettingsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  settings: DocxThemeSettings;
  onUpdateSettings: (newSettings: DocxThemeSettings) => void;
}

const FONT_OPTIONS: FontPreset[] = [
  'Calibri',
  'Arial',
  'Times New Roman',
  'Georgia',
  'Aptos',
  'Segoe UI',
  'Garamond',
];

const HEADING_COLOR_PRESETS = [
  { name: 'Navy Blue', h1: '1E3A8A', h2: '2563EB' },
  { name: 'Emerald', h1: '065F46', h2: '059669' },
  { name: 'Slate Gray', h1: '1F2937', h2: '4B5563' },
  { name: 'Burgundy', h1: '881337', h2: 'BE123C' },
  { name: 'Deep Purple', h1: '581C87', h2: '7E22CE' },
];

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
}) => {
  if (!isOpen) return null;

  const handleChange = <K extends keyof DocxThemeSettings>(
    key: K,
    value: DocxThemeSettings[K]
  ) => {
    onUpdateSettings({
      ...settings,
      [key]: value,
    });
  };

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-slate-900/40 backdrop-blur-xs flex justify-end">
      <div className="w-full max-w-md bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col animate-in slide-in-from-right duration-200">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center space-x-2">
            <Sliders className="w-5 h-5 text-blue-600" />
            <h2 className="text-base font-semibold text-slate-900">
              Word (.docx) Styling Settings
            </h2>
          </div>
          <button
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-200 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Settings Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Typography */}
          <div className="space-y-3">
            <div className="flex items-center space-x-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
              <Type className="w-4 h-4 text-blue-600" />
              <span>Typography</span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Document Font Family
              </label>
              <div className="grid grid-cols-2 gap-2">
                {FONT_OPTIONS.map((font) => (
                  <button
                    key={font}
                    onClick={() => handleChange('fontFamily', font)}
                    className={`px-3 py-2 text-xs rounded-lg border text-left flex items-center justify-between transition-colors cursor-pointer ${
                      settings.fontFamily === font
                        ? 'border-blue-600 bg-blue-50/60 font-semibold text-blue-900'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <span>{font}</span>
                    {settings.fontFamily === font && (
                      <Check className="w-3.5 h-3.5 text-blue-600" />
                    )}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1">
                <span>Base Font Size</span>
                <span className="font-mono">{settings.fontSizePt} pt</span>
              </div>
              <input
                type="range"
                min={9}
                max={15}
                step={1}
                value={settings.fontSizePt}
                onChange={(e) => handleChange('fontSizePt', Number(e.target.value))}
                className="w-full accent-blue-600 cursor-pointer"
              />
            </div>
          </div>

          <hr className="border-slate-100" />

          {/* Heading Palette */}
          <div className="space-y-3">
            <div className="flex items-center space-x-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
              <Palette className="w-4 h-4 text-blue-600" />
              <span>Heading Color Palette</span>
            </div>

            <div className="space-y-2">
              {HEADING_COLOR_PRESETS.map((preset) => {
                const isSelected =
                  settings.headingColor === preset.h1 &&
                  settings.heading2Color === preset.h2;
                return (
                  <button
                    key={preset.name}
                    onClick={() => {
                      onUpdateSettings({
                        ...settings,
                        headingColor: preset.h1,
                        heading2Color: preset.h2,
                      });
                    }}
                    className={`w-full p-2.5 rounded-xl border flex items-center justify-between transition-all cursor-pointer ${
                      isSelected
                        ? 'border-blue-600 bg-blue-50/50 shadow-2xs'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center space-x-3">
                      <div className="flex -space-x-1">
                        <span
                          className="w-4 h-4 rounded-full border border-white"
                          style={{ backgroundColor: `#${preset.h1}` }}
                        />
                        <span
                          className="w-4 h-4 rounded-full border border-white"
                          style={{ backgroundColor: `#${preset.h2}` }}
                        />
                      </div>
                      <span className="text-xs font-medium text-slate-800">
                        {preset.name}
                      </span>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-blue-600" />}
                  </button>
                );
              })}
            </div>
          </div>

          <hr className="border-slate-100" />

          {/* Page Layout & Margins */}
          <div className="space-y-3">
            <div className="flex items-center space-x-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
              <AlignLeft className="w-4 h-4 text-blue-600" />
              <span>Page Layout & Margins</span>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Line Spacing
              </label>
              <div className="grid grid-cols-4 gap-2">
                {([1.0, 1.15, 1.5, 2.0] as LineSpacingPreset[]).map((spacing) => (
                  <button
                    key={spacing}
                    onClick={() => handleChange('lineSpacing', spacing)}
                    className={`py-1.5 text-xs rounded-lg border font-mono transition-colors cursor-pointer ${
                      settings.lineSpacing === spacing
                        ? 'border-blue-600 bg-blue-600 text-white font-semibold'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    {spacing}x
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Margin Size
              </label>
              <div className="grid grid-cols-3 gap-2">
                {(['standard', 'narrow', 'wide'] as MarginPreset[]).map((margin) => (
                  <button
                    key={margin}
                    onClick={() => handleChange('marginPreset', margin)}
                    className={`py-1.5 text-xs capitalize rounded-lg border transition-colors cursor-pointer ${
                      settings.marginPreset === margin
                        ? 'border-blue-600 bg-blue-50/70 text-blue-900 font-semibold'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    {margin}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <hr className="border-slate-100" />

          {/* Document Header & Footer */}
          <div className="space-y-3">
            <div className="flex items-center space-x-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
              <FileText className="w-4 h-4 text-blue-600" />
              <span>Document Headers & Footers</span>
            </div>

            {/* Tayana Academy Document Branding */}
            <div className="p-3 bg-amber-50/70 border border-amber-200/80 rounded-xl space-y-2">
              <label className="flex items-center justify-between cursor-pointer">
                <div className="flex items-center space-x-2">
                  <GraduationCap className="w-4 h-4 text-amber-600 shrink-0" />
                  <span className="text-xs font-semibold text-amber-950">
                    Tayana Academy Document Identity
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={settings.includeTayanaBranding}
                  onChange={(e) => handleChange('includeTayanaBranding', e.target.checked)}
                  className="rounded border-amber-300 text-amber-600 focus:ring-amber-500 cursor-pointer"
                />
              </label>
              <p className="text-[11px] text-amber-800">
                Embeds Tayana Academy branding & verified link (tayanaacademy.com) in document headers, title pages & footers.
              </p>
            </div>

            <label className="flex items-center space-x-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.includePageNumbers}
                onChange={(e) => handleChange('includePageNumbers', e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-xs font-medium text-slate-700">
                Include Footer Page Numbers ("Page X of Y")
              </span>
            </label>

            <label className="flex items-center space-x-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.includeHeader}
                onChange={(e) => handleChange('includeHeader', e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-xs font-medium text-slate-700">
                Include Top Running Header
              </span>
            </label>

            {settings.includeHeader && (
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Header Right Text / URL
                </label>
                <input
                  type="text"
                  value={settings.headerText || ''}
                  onChange={(e) => handleChange('headerText', e.target.value)}
                  placeholder="e.g. https://tayanaacademy.com/"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>
            )}

            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                Footer Left Text (Confidentiality / Copyright Notice)
              </label>
              <input
                type="text"
                value={settings.footerText || ''}
                onChange={(e) => handleChange('footerText', e.target.value)}
                placeholder="e.g. All rights reserved. Tayana Academy • Confidential Document"
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
              />
            </div>
          </div>

          <hr className="border-slate-100" />

          {/* Cover Page Options */}
          <div className="space-y-3">
            <div className="flex items-center space-x-2 text-xs font-semibold text-slate-500 uppercase tracking-wider">
              <FileSpreadsheet className="w-4 h-4 text-blue-600" />
              <span>Cover Page</span>
            </div>

            <label className="flex items-center space-x-2 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.includeCoverPage}
                onChange={(e) => handleChange('includeCoverPage', e.target.checked)}
                className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
              />
              <span className="text-xs font-medium text-slate-700">
                Generate Title Cover Page
              </span>
            </label>

            {settings.includeCoverPage && (
              <div className="space-y-2 pt-1">
                <input
                  type="text"
                  value={settings.coverTitle || ''}
                  onChange={(e) => handleChange('coverTitle', e.target.value)}
                  placeholder="Cover Title (Leave blank for file name)"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
                <input
                  type="text"
                  value={settings.coverSubtitle || ''}
                  onChange={(e) => handleChange('coverSubtitle', e.target.value)}
                  placeholder="Cover Subtitle (Optional)"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
                <input
                  type="text"
                  value={settings.authorName || ''}
                  onChange={(e) => handleChange('authorName', e.target.value)}
                  placeholder="Author Name"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:outline-hidden"
                />
              </div>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between shrink-0">
          <button
            onClick={() => onUpdateSettings(DEFAULT_THEME_SETTINGS)}
            className="inline-flex items-center space-x-1 text-xs text-slate-500 hover:text-slate-800 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Defaults</span>
          </button>
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-xs transition-colors cursor-pointer"
          >
            Apply Settings
          </button>
        </div>
      </div>
    </div>
  );
};
