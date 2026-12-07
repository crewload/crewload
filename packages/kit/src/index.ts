// The markup helpers of the screens of Crewload: one home for buttons, banners, badges, code blocks, the header and the tabs.
// The helpers return HTML as a string. Only `esc`, `aiHelp` (its prompt), `tabs` (its label) and `page` (its title) escape; the other
// arguments are markup of the caller and must be escaped by the caller.
export type ButtonVariant = 'primary' | 'accent-outline' | 'neutral-outline';
export type ButtonSize = 'sm' | 'md';
export interface ButtonOptions {
  v?: ButtonVariant;
  s?: ButtonSize;
  href?: string | null;
  attrs?: string;
}
export type BannerType = 'warning' | 'error' | 'success' | 'info';
export interface BannerOptions {
  role?: string;
  attrs?: string;
}
export type BadgeTone = 'neutral' | 'ok' | 'warn' | 'fail' | 'run';
export interface CodeBlockOptions {
  id?: string;
  prose?: boolean;
  cls?: string;
}
export type TabItem = readonly [name: string, href: string];
export interface PageOptions {
  title: string;
  body: string;
  bodyAttrs?: string;
  styles: string;
  themeScript: string;
  /** Markup for the end of <head>, after the viewport (card N3b: the <meta> of the launch token). */
  head?: string;
}

export const esc = (s: unknown): string => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);

export function btn(label: string, { v = 'primary', s = 'md', href = null, attrs = '' }: ButtonOptions = {}): string {
  const cls = `wa-btn wa-btn--${v} wa-btn--${s}`;
  const inner = `<span class="wa-btn__content">${label}</span>`;
  return href ? `<a class="${cls}" href="${href}" data-keep${attrs ? ' ' + attrs : ''}>${inner}</a>` : `<button type="button" class="${cls}"${attrs ? ' ' + attrs : ''}>${inner}</button>`;
}
const BANNER_ICON: Record<BannerType, string> = {
  warning: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 2.5 20h19L12 3Z"/><path d="M12 10v4.5M12 17.5v.01"/></svg>',
  error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/></svg>',
  success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.5 9.5"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/></svg>',
};
export function banner(type: BannerType, message: string, description = '', action = '', { role = 'status', attrs = '' }: BannerOptions = {}): string {
  return `<div class="portal-banner portal-banner--${type}" role="${role}"${attrs ? ' ' + attrs : ''}><span class="portal-banner__icon" aria-hidden="true">${BANNER_ICON[type]}</span><div class="portal-banner__body"><div class="portal-banner__message">${message}</div>${description ? `<div class="portal-banner__description">${description}</div>` : ''}${action ? `<div class="portal-banner__action">${action.replace(/class="wa-btn /g, 'class="wa-btn wa-btn--wrap ')}</div>` : ''}</div></div>`;
}
export const badge = (tone: BadgeTone, inner: string): string => `<span class="tfu-badge" data-tone="${tone}">${inner}</span>`;
export function aiHelp(title: string, id: string, prompt: string): string {
  return `<details class="ai-help__box"><summary class="ai-help__summary"><span class="ai-help__icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z"/><path d="M9 10.5h6M9 14h4"/></svg></span><span class="ai-help__heads"><span class="ai-help__title">${title}</span></span><svg class="ai-help__chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>`
    + `<div class="ai-help__body"><div class="portal-code-block portal-code-block--prose"><pre id="${id}">${esc(prompt)}</pre></div>${btn('Copy prompt', { v: 'neutral-outline', s: 'sm', attrs: `data-copy="${id}"` })}</div></details>`;
}
export const codeBlock = (inner: string, { id = '', prose = false, cls = '' }: CodeBlockOptions = {}): string => `<div class="portal-code-block${prose ? ' portal-code-block--prose' : ''}${cls ? ' ' + cls : ''}"><pre${id ? ` id="${id}"` : ''}>${inner}</pre></div>`;
export const themeSwitch = (): string => `<button type="button" class="theme-switcher" role="switch" aria-checked="false" aria-label="Dark theme" data-theme-switch></button>`;
export function siteHeader(left: string, right = ''): string {
  return `<header class="header"><div class="header-left">${left}</div><div class="header-right">${right}${themeSwitch()}</div></header>`;
}
export function tabs(items: readonly TabItem[], cur: string, label = 'Sections'): string {
  return `<nav class="aeo-tabs" aria-label="${esc(label)}">${items.map(([n, h]) => `<a class="aeo-tabs__tab${n === cur ? ' is-active' : ''}" href="${h}" data-keep${n === cur ? ' aria-current="page"' : ''}>${n}</a>`).join('')}</nav>`;
}
// The shell of a page. The theme script runs in the head, before the first paint; the sheets (fonts, tokens, resets,
// base, then the host's own) come as one string in the order the caller chose, so the page asks nothing from outside.
export function page({ title, body, bodyAttrs = '', styles, themeScript, head = '' }: PageOptions): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${head}
<title>${esc(title)}</title>
<script>${themeScript}</script>
<style>${styles}</style></head>
<body${bodyAttrs ? ' ' + bodyAttrs : ''}>
${body}
</body></html>
`;
}
