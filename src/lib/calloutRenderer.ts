/**
 * Utility to process GitHub-style callouts / alerts in rendered HTML:
 * > [!NOTE]
 * > [!TIP]
 * > [!IMPORTANT]
 * > [!WARNING]
 * > [!CAUTION]
 */

interface AlertStyle {
  label: string;
  borderColor: string;
  bgColor: string;
  textColor: string;
  badgeBg: string;
  badgeText: string;
  iconSvg: string;
}

const ALERT_STYLES: Record<string, AlertStyle> = {
  note: {
    label: 'Note',
    borderColor: 'border-l-blue-600 border-blue-200',
    bgColor: 'bg-blue-50/70',
    textColor: 'text-blue-950',
    badgeBg: 'bg-blue-100',
    badgeText: 'text-blue-700',
    iconSvg: `<svg class="w-4 h-4 text-blue-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`,
  },
  tip: {
    label: 'Tip',
    borderColor: 'border-l-emerald-600 border-emerald-200',
    bgColor: 'bg-emerald-50/70',
    textColor: 'text-emerald-950',
    badgeBg: 'bg-emerald-100',
    badgeText: 'text-emerald-700',
    iconSvg: `<svg class="w-4 h-4 text-emerald-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"/></svg>`,
  },
  important: {
    label: 'Important',
    borderColor: 'border-l-purple-600 border-purple-200',
    bgColor: 'bg-purple-50/70',
    textColor: 'text-purple-950',
    badgeBg: 'bg-purple-100',
    badgeText: 'text-purple-700',
    iconSvg: `<svg class="w-4 h-4 text-purple-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M5 3v4M3 5h4M6 17v4m-2-2h4m5-16l2.286 6.857L21 12l-5.714 2.143L13 21l-2.286-6.857L5 12l5.714-2.143L13 3z"/></svg>`,
  },
  warning: {
    label: 'Warning',
    borderColor: 'border-l-amber-600 border-amber-200',
    bgColor: 'bg-amber-50/70',
    textColor: 'text-amber-950',
    badgeBg: 'bg-amber-100',
    badgeText: 'text-amber-800',
    iconSvg: `<svg class="w-4 h-4 text-amber-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"/></svg>`,
  },
  caution: {
    label: 'Caution',
    borderColor: 'border-l-rose-600 border-rose-200',
    bgColor: 'bg-rose-50/70',
    textColor: 'text-rose-950',
    badgeBg: 'bg-rose-100',
    badgeText: 'text-rose-700',
    iconSvg: `<svg class="w-4 h-4 text-rose-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="2"><path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`,
  },
};

/**
 * Transforms blockquotes containing [!NOTE], [!TIP], [!IMPORTANT], [!WARNING], [!CAUTION]
 * into modern, styled alert/callout containers in HTML.
 */
export function processAlertsInHtml(html: string): string {
  if (!html) return '';

  // Regex to match blockquotes with alert syntax
  const blockquoteRegex = /<blockquote>\s*<p>\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\](?:\s*([^\n<]*))?(?:<br\s*\/?>|\n)?([\s\S]*?)<\/blockquote>/gi;

  return html.replace(blockquoteRegex, (match, alertType, titleCandidate, restOfContent) => {
    const typeKey = alertType.toLowerCase();
    const style = ALERT_STYLES[typeKey] || ALERT_STYLES.note;

    let title = style.label;
    let cleanRest = restOfContent || '';

    if (titleCandidate && titleCandidate.trim().length > 0) {
      title = `${style.label}: ${titleCandidate.trim()}`;
    }

    // Check if the content starts with <strong>...</strong> title
    const strongMatch = cleanRest.match(/^\s*<strong>(.*?)<\/strong>(?:<br\s*\/?>|\n)?/i);
    if (strongMatch && (!titleCandidate || titleCandidate.trim().length === 0)) {
      title = `${style.label}: ${strongMatch[1]}`;
      cleanRest = cleanRest.substring(strongMatch[0].length);
    }

    return `
      <div class="my-5 rounded-xl border ${style.borderColor} ${style.bgColor} border-l-4 p-4.5 shadow-2xs not-prose transition-all">
        <div class="flex items-center space-x-2 font-bold text-xs uppercase tracking-wider ${style.badgeText} mb-2">
          ${style.iconSvg}
          <span>${title}</span>
        </div>
        <div class="text-sm leading-relaxed ${style.textColor} prose-p:my-1.5 prose-p:text-inherit">
          <p>${cleanRest}</p>
        </div>
      </div>
    `;
  });
}
