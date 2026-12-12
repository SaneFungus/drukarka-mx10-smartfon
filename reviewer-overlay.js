/**
 * Reviewer Mode Overlay (rev-mode) v2
 * Zero-dependency, Shadow DOM-isolated overlay for hands-on app review:
 * tap any UI element, write a note, export a precise Markdown report for an AI coding assistant.
 *
 * Usage:
 *   import { initReviewerOverlay } from './reviewer-overlay.js';
 *   const rev = initReviewerOverlay({
 *     appName: 'My App',
 *     appVersion: '1.0.0',
 *     triggerSelector: '#app-version-btn',
 *     getAppContext: () => ({ view: 'home', theme: 'dark' })
 *   });
 *   // later (SPA unmount / HMR): rev.destroy();
 *
 * Safe to call more than once: a second call destroys the previous instance first
 * (React Strict Mode, Vite HMR). Does nothing outside a browser (SSR).
 */

const VERSION = '2.0.0';
const GLOBAL_KEY = '__revModeOverlay__';

const DEFAULT_CONFIG = {
  appName: '',
  appVersion: '0.0.0',
  enabled: true,
  // Where the app will be reviewed: 'desktop' (mouse + keyboard), 'mobile' (touch, incl.
  // installed PWA) or 'both' (layout and input style picked per device at runtime).
  devices: 'both',
  locale: 'auto', // 'pl' | 'en' | 'auto' (from <html lang> / navigator.language)
  strings: null, // partial overrides of the UI/report strings
  storagePrefix: '',
  triggerSelector: null, // element to hold for holdDurationMs (delegated, works with SPA re-renders)
  holdDurationMs: 3000,
  holdMoveTolerancePx: 14,
  urlParam: 'review', // ?review=1 turns on, ?review=0 turns off; null disables
  enableHotkey: null, // Ctrl/Cmd+Shift+. toggles the mode; null → on unless devices === 'mobile'
  enablePickHotkey: null, // Ctrl/Cmd+Shift+, starts picking; null → same as enableHotkey
  fabPosition: 'bottom-right', // 'bottom-right' | 'bottom-left'
  zIndex: 2147483000,
  detectComponents: true, // best effort: React / Vue / Svelte / Angular names (mostly dev builds)
  getAppContext: null, // () => ({ view, subview, modals, ...anything })
  getElementHints: null, // (el) => ({ key: value }) extra app-specific info about a picked element
  redact: null, // (value, kind) => value ; kind: 'url' | 'text' | 'attr'
  onNotify: null,
  onHaptic: null
};

const STRINGS = {
  pl: {
    q: (s) => `„${s}”`,
    fab: `Uwagi`,
    fabAria: `Otwórz notatki recenzenta`,
    pickerHint: `Dotknij element, którego dotyczy uwaga`,
    pickerHintDesktop: `Kliknij element, którego dotyczy uwaga`,
    pickerKeysDesktop: `↑/↓ zmienia zakres · Enter zatwierdza · Esc anuluje`,
    pickerAria: `Tryb wskazywania elementu`,
    parent: `↑ Większy`,
    parentAria: `Zaznacz element nadrzędny`,
    child: `↓ Mniejszy`,
    childAria: `Wróć do mniejszego elementu`,
    confirm: `OK`,
    cancel: `Anuluj`,
    title: `Tryb recenzenta`,
    close: `Zamknij`,
    targetLabel: `Wskazany element`,
    clearTarget: `Usuń wskazany element`,
    repick: `Wskaż inny`,
    noteLabel: `Uwaga / poprawka`,
    notePlaceholder: `Opisz, co jest nie tak albo co zmienić…`,
    saveHint: `Ctrl/⌘+Enter zapisuje · Ctrl/⌘+Shift+, wskazuje element · Esc zamyka`,
    save: `Zapisz uwagę`,
    pick: `Wskaż element`,
    savedNotes: `Zapisane uwagi`,
    clearAll: `Wyczyść`,
    clearAllConfirm: (n) => `Na pewno? (${n})`,
    empty: `Brak zapisanych uwag.`,
    deleteNote: `Usuń uwagę`,
    copy: `Kopiuj dla AI`,
    share: `Udostępnij`,
    download: `Pobierz .md`,
    disable: `Wyłącz tryb`,
    toastOn: (v) => `Tryb recenzenta włączony (v${v})`,
    toastOff: `Tryb recenzenta wyłączony`,
    toastSaved: `Uwaga zapisana`,
    toastEmptyNote: `Wpisz treść uwagi przed zapisaniem`,
    toastNoNotes: `Brak zapisanych uwag`,
    toastCopied: (n) => `Skopiowano raport (${n}) do schowka`,
    toastClipboardBlocked: `Schowek zablokowany — użyj „Pobierz .md” lub „Udostępnij”`,
    toastShareFailed: `Nie udało się udostępnić`,
    toastDownloaded: `Pobrano plik z uwagami`,
    toastCleared: `Wyczyszczono uwagi`,
    toastStorageFailed: `Nie udało się zapisać uwagi w localStorage`,
    reportTitle: (app, ver, n) => `### Uwagi z ${app} ${ver} (${n})`,
    reportIntro: `> Raport z trybu recenzenta: autor ręcznie testował aplikację i wskazywał elementy UI. Dla każdej uwagi znajdź element w kodzie (po komponencie, selektorze, nazwie lub tekście) i wprowadź opisaną poprawkę. Uwagi bez elementu dotyczą całego widoku.`,
    rDate: `Data`,
    rEnv: `Środowisko`,
    rView: `Widok`,
    rNote: `Uwaga`,
    rElement: `Element`,
    rSelector: `Selektor`,
    rComponent: `Komponent`,
    rFile: `plik`,
    rCustomElement: `Web component`,
    rSection: `Położenie`,
    rText: `Tekst`,
    rSize: `Rozmiar`,
    rStyle: `Styl`,
    rAttrs: `Atrybuty`,
    rState: `Stan`,
    rHints: `Kontekst aplikacji`,
    rGeneral: `(uwaga ogólna do widoku)`,
    rContextError: `błąd getAppContext`,
    shareTitle: (app, ver) => `${app} v${ver} — uwagi`,
    fileSuffix: `uwagi`
  },
  en: {
    q: (s) => `“${s}”`,
    fab: `Notes`,
    fabAria: `Open reviewer notes`,
    pickerHint: `Tap the element your note is about`,
    pickerHintDesktop: `Click the element your note is about`,
    pickerKeysDesktop: `↑/↓ change scope · Enter confirms · Esc cancels`,
    pickerAria: `Element picking mode`,
    parent: `↑ Larger`,
    parentAria: `Select the parent element`,
    child: `↓ Smaller`,
    childAria: `Go back to the smaller element`,
    confirm: `OK`,
    cancel: `Cancel`,
    title: `Reviewer mode`,
    close: `Close`,
    targetLabel: `Picked element`,
    clearTarget: `Remove picked element`,
    repick: `Pick another`,
    noteLabel: `Note / requested change`,
    notePlaceholder: `Describe what is wrong or what to change…`,
    saveHint: `Ctrl/⌘+Enter saves · Ctrl/⌘+Shift+, picks an element · Esc closes`,
    save: `Save note`,
    pick: `Pick element`,
    savedNotes: `Saved notes`,
    clearAll: `Clear`,
    clearAllConfirm: (n) => `Sure? (${n})`,
    empty: `No saved notes.`,
    deleteNote: `Delete note`,
    copy: `Copy for AI`,
    share: `Share`,
    download: `Download .md`,
    disable: `Turn off`,
    toastOn: (v) => `Reviewer mode on (v${v})`,
    toastOff: `Reviewer mode off`,
    toastSaved: `Note saved`,
    toastEmptyNote: `Type a note before saving`,
    toastNoNotes: `No saved notes`,
    toastCopied: (n) => `Copied report (${n}) to clipboard`,
    toastClipboardBlocked: `Clipboard blocked — use “Download .md” or “Share”`,
    toastShareFailed: `Sharing failed`,
    toastDownloaded: `Notes file downloaded`,
    toastCleared: `Notes cleared`,
    toastStorageFailed: `Could not save the note to localStorage`,
    reportTitle: (app, ver, n) => `### Review notes for ${app} ${ver} (${n})`,
    reportIntro: `> Reviewer-mode report: the author tested the app by hand and pointed at UI elements. For each note, find the element in the code (by component, selector, name or text) and make the requested change. Notes without an element apply to the whole view.`,
    rDate: `Date`,
    rEnv: `Environment`,
    rView: `View`,
    rNote: `Note`,
    rElement: `Element`,
    rSelector: `Selector`,
    rComponent: `Component`,
    rFile: `file`,
    rCustomElement: `Web component`,
    rSection: `Location`,
    rText: `Text`,
    rSize: `Size`,
    rStyle: `Style`,
    rAttrs: `Attributes`,
    rState: `State`,
    rHints: `App context`,
    rGeneral: `(general note about the view)`,
    rContextError: `getAppContext error`,
    shareTitle: (app, ver) => `${app} v${ver} — review notes`,
    fileSuffix: `review-notes`
  }
};

const NOOP_API = Object.freeze({
  enable() {}, disable() {}, toggle() {}, open() {}, destroy() {},
  getNotes: () => [], getReport: () => '', isActive: () => false, version: VERSION
});

/* ------------------------------------------------------------------ helpers */

// Kept identical to v1 so existing notes stay under the same localStorage key.
function legacySlug(str) {
  return String(str || 'app')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'app';
}

function fileSlug(str) {
  return String(str || 'app')
    .replace(/ł/g, 'l').replace(/Ł/g, 'L')
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'app';
}

function trunc(str, max) {
  const s = String(str ?? '');
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function squash(str) {
  return String(str ?? '').replace(/\s+/g, ' ').trim();
}

function uniq(arr) {
  return [...new Set(arr)];
}

function fmtVal(v) {
  if (v == null) return '';
  if (Array.isArray(v)) return v.map(fmtVal).join(', ');
  if (typeof v === 'object') {
    try { return trunc(JSON.stringify(v), 120); } catch { return '[object]'; }
  }
  return String(v);
}

function mdCode(value) {
  const s = String(value ?? '').replace(/\r?\n/g, ' ');
  const runs = s.match(/`+/g);
  const n = runs ? Math.max(...runs.map((r) => r.length)) + 1 : 1;
  const fence = '`'.repeat(n);
  return n > 1 ? `${fence} ${s} ${fence}` : `${fence}${s}${fence}`;
}

function cssEscape(s) {
  if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(s);
  return String(s).replace(/[^a-zA-Z0-9_-]/g, (c) => `\\${c}`);
}

function attrSel(name, value) {
  return `[${name}="${String(value).replace(/["\\]/g, '\\$&')}"]`;
}

function localStamp(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return { date: '', time: '' };
  const p = (n) => String(n).padStart(2, '0');
  return {
    date: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`,
    time: `${p(d.getHours())}:${p(d.getMinutes())}`
  };
}

function defaultRedact(value, kind) {
  if (kind === 'url' || kind === 'attr') {
    return String(value).replace(
      /([?&#;]|^)((?:access_|id_|refresh_)?token|code|key|secret|password|session|sig|signature|auth)=([^&#;]*)/gi,
      (m, sep, k) => `${sep}${k}=***`
    );
  }
  return value;
}

function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
  return el;
}

function eventTarget(e) {
  const path = typeof e.composedPath === 'function' ? e.composedPath() : null;
  const t = path && path.length ? path[0] : e.target;
  if (!t) return null;
  if (t.nodeType === 1) return t;
  return t.parentElement || null;
}

function composedParent(el) {
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode ? el.getRootNode() : null;
  return root && root.host ? root.host : null;
}

/* ------------------------------------------------------ element description */

const INTERACTIVE_SELECTOR = [
  'button', 'a[href]', 'input', 'select', 'textarea', 'summary', 'label',
  '[role="button"]', '[role="link"]', '[role="tab"]', '[role="menuitem"]',
  '[role="checkbox"]', '[role="radio"]', '[role="switch"]', '[role="option"]',
  '[contenteditable=""]', '[contenteditable="true"]', '[data-action]'
].join(', ');
const SMART_CLIMB_LIMIT = 4;

const LANDMARK_SELECTOR = [
  'dialog', '[role="dialog"]', '[role="alertdialog"]', 'nav', 'header', 'footer', 'main',
  'aside', 'form', 'section', 'article', 'fieldset', 'details', '[role="region"]',
  '[role="tabpanel"]', '[role="navigation"]', '[role="menu"]', '[role="listbox"]', '[role="toolbar"]'
].join(', ');

const TEST_ID_ATTRS = ['data-testid', 'data-test', 'data-test-id', 'data-cy', 'data-qa'];

const UNSTABLE_CLASS = [
  /[:/[\]()!@%#.,=]/, // Tailwind variants / arbitrary values
  /^(css|sc|jsx|svelte|emotion|chakra|mantine|astro)-/, // CSS-in-JS / scoped hashes
  /__[a-zA-Z0-9_-]{5,}$/, // CSS Modules
  /^_[a-zA-Z0-9]{4,}/,
  /^(?=.*\d)(?=.*[a-zA-Z])[a-zA-Z0-9_-]{6,}$/, // random-looking hashes
  /^(active|open|opened|selected|focus|focused|hover|hovered|disabled|visible|hidden|show|shown|current)$/,
  /^(is|has)-/
];

const GENERATED_ID = /^[:«]r|^(radix|headlessui|react-aria|mui|mantine|chakra|v|ember|el|ng)[-:]|\d{3,}|^[a-f0-9-]{16,}$/i;

const IMPLICIT_ROLES = {
  button: 'button', select: 'combobox', textarea: 'textbox', nav: 'navigation', main: 'main',
  header: 'banner', footer: 'contentinfo', aside: 'complementary', form: 'form', dialog: 'dialog',
  img: 'img', ul: 'list', ol: 'list', li: 'listitem', table: 'table', section: 'region',
  article: 'article', fieldset: 'group', details: 'group', summary: 'button', progress: 'progressbar',
  h1: 'heading', h2: 'heading', h3: 'heading', h4: 'heading', h5: 'heading', h6: 'heading'
};

function implicitRole(el) {
  const tag = el.tagName.toLowerCase();
  if (tag === 'a') return el.hasAttribute('href') ? 'link' : null;
  if (tag === 'input') {
    const type = (el.getAttribute('type') || 'text').toLowerCase();
    if (['checkbox', 'radio'].includes(type)) return type;
    if (['button', 'submit', 'reset', 'image'].includes(type)) return 'button';
    if (type === 'range') return 'slider';
    return 'textbox';
  }
  return IMPLICIT_ROLES[tag] || null;
}

function textOf(node) {
  if (!node) return '';
  return squash(node.innerText ?? node.textContent ?? '');
}

function accessibleName(el) {
  const aria = el.getAttribute('aria-label');
  if (aria && aria.trim()) return squash(aria);
  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    const t = labelledBy.split(/\s+/)
      .map((id) => textOf(el.ownerDocument.getElementById(id)))
      .filter(Boolean).join(' ');
    if (t) return t;
  }
  if (el.labels && el.labels.length) {
    const t = [...el.labels].map(textOf).filter(Boolean).join(' ');
    if (t) return t;
  }
  const alt = el.getAttribute('alt');
  if (alt) return squash(alt);
  const tag = el.tagName.toLowerCase();
  if (tag === 'input' && ['button', 'submit', 'reset'].includes((el.type || '').toLowerCase()) && el.value) {
    return squash(el.value);
  }
  if (!['input', 'textarea', 'select'].includes(tag)) {
    const svgTitle = tag === 'svg' ? el.querySelector('title') : null;
    if (svgTitle && textOf(svgTitle)) return textOf(svgTitle);
    const own = textOf(el);
    if (own && own.length <= 120) return own;
  }
  return squash(el.getAttribute('title') || el.getAttribute('placeholder') || '');
}

function sectionsOf(el) {
  const out = [];
  let cur = composedParent(el);
  while (cur && cur !== document.body && cur !== document.documentElement && out.length < 3) {
    if (cur.matches && cur.matches(LANDMARK_SELECTOR)) {
      const role = cur.getAttribute('role') || implicitRole(cur) || cur.tagName.toLowerCase();
      let name = cur.getAttribute('aria-label') || '';
      const lb = cur.getAttribute('aria-labelledby');
      if (!name && lb) name = textOf(cur.ownerDocument.getElementById(lb.split(/\s+/)[0]));
      if (!name) {
        // Only a heading that belongs to this landmark, not one from a nested section.
        const owner = cur;
        const heading = [...cur.querySelectorAll('h1, h2, h3, h4, h5, h6, [role="heading"], legend, summary')]
          .find((hd) => hd.parentElement && hd.parentElement.closest(LANDMARK_SELECTOR) === owner);
        if (heading) name = textOf(heading);
      }
      if (!name && cur.id && !GENERATED_ID.test(cur.id)) name = `#${cur.id}`;
      out.push({ role, name: trunc(name, 60) });
    }
    cur = composedParent(cur);
  }
  return out;
}

function stableClasses(el) {
  const cls = typeof el.className === 'string' ? el.className : (el.getAttribute('class') || '');
  return cls.split(/\s+/).filter((c) => c && !UNSTABLE_CLASS.some((re) => re.test(c)));
}

function selectorSegment(el) {
  for (const a of TEST_ID_ATTRS) {
    const v = el.getAttribute(a);
    if (v) return { seg: attrSel(a, v), anchor: true };
  }
  if (el.id && !GENERATED_ID.test(el.id)) return { seg: `#${cssEscape(el.id)}`, anchor: true };
  const tag = el.tagName.toLowerCase();
  const cls = stableClasses(el).slice(0, 2);
  return { seg: cls.length ? `${tag}.${cls.map(cssEscape).join('.')}` : tag, anchor: false };
}

function isUniqueSelector(sel, el) {
  try {
    const found = document.querySelectorAll(sel);
    return found.length === 1 && found[0] === el;
  } catch {
    return false;
  }
}

function buildSelector(el) {
  const parts = [];
  let cur = el;
  for (let depth = 0; depth < 6 && cur && cur.nodeType === 1; depth++) {
    if (cur === document.body || cur === document.documentElement) break;
    let { seg, anchor } = selectorSegment(cur);
    const parent = cur.parentElement;
    if (!anchor && parent) {
      const sameTag = [...parent.children].filter((c) => c.tagName === cur.tagName);
      if (sameTag.length > 1) {
        const matching = sameTag.filter((c) => { try { return c.matches(seg); } catch { return true; } });
        if (matching.length > 1) seg += `:nth-of-type(${sameTag.indexOf(cur) + 1})`;
      }
    }
    parts.unshift(seg);
    if (isUniqueSelector(parts.join(' > '), el)) break;
    cur = parent;
  }
  return parts.join(' > ');
}

const IGNORED_COMPONENT_NAMES = new Set([
  'Fragment', 'StrictMode', 'Suspense', 'Profiler', 'Provider', 'Consumer', 'Context',
  'ForwardRef', 'Memo', 'Anonymous', 'Component', 'Transition', 'TransitionGroup',
  'KeepAlive', 'Teleport', 'RouterView', 'RouterLink', 'BaseTransition'
]);

function usefulName(n) {
  return typeof n === 'string' && n.length > 2 && !IGNORED_COMPONENT_NAMES.has(n) ? n : null;
}

function detectComponent(el) {
  try {
    // React (names survive in dev builds; production names are usually minified and skipped)
    const fiberKey = Object.keys(el).find((k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$'));
    if (fiberKey) {
      const names = [];
      let f = el[fiberKey];
      for (let i = 0; f && i < 60 && names.length < 3; i++) {
        const t = f.type;
        if (t && typeof t !== 'string') {
          const n = usefulName(t.displayName) || usefulName(t.name) ||
            usefulName(t.render && (t.render.displayName || t.render.name)) ||
            usefulName(t.type && (t.type.displayName || t.type.name));
          if (n && !names.includes(n)) names.push(n);
        }
        f = f.return;
      }
      if (names.length) return { framework: 'react', name: names[0], parents: names.slice(1) };
    }

    // Vue 3 (dev builds or __VUE_PROD_DEVTOOLS__)
    let node = el;
    for (let i = 0; node && i < 12; i++, node = node.parentElement) {
      const inst = node.__vueParentComponent;
      if (inst) {
        const names = [];
        let cur = inst;
        while (cur && names.length < 3) {
          const n = usefulName(cur.type && (cur.type.__name || cur.type.name));
          if (n && !names.includes(n)) names.push(n);
          cur = cur.parent;
        }
        const file = inst.type && inst.type.__file;
        if (names.length || file) return { framework: 'vue', name: names[0] || null, parents: names.slice(1), file: file || null };
        break;
      }
    }

    // Svelte (dev builds expose source location)
    node = el;
    for (let i = 0; node && i < 12; i++, node = node.parentElement) {
      const meta = node.__svelte_meta;
      if (meta && meta.loc && meta.loc.file) {
        const file = meta.loc.file;
        const base = file.split('/').pop().replace(/\.svelte$/, '');
        return { framework: 'svelte', name: base, parents: [], file, line: meta.loc.line || null };
      }
    }

    // Angular (dev mode)
    const ng = window.ng;
    if (ng && typeof ng.getOwningComponent === 'function') {
      const comp = ng.getOwningComponent(el);
      const n = comp && comp.constructor && usefulName(comp.constructor.name);
      if (n) return { framework: 'angular', name: n, parents: [] };
    }
  } catch {
    // best effort only
  }
  return null;
}

function nearestCustomElement(el) {
  let cur = el;
  for (let i = 0; cur && i < 15; i++, cur = composedParent(cur)) {
    if (cur.tagName && cur.tagName.includes('-')) return cur.tagName.toLowerCase();
  }
  return null;
}

function isTransparent(color) {
  return !color || color === 'transparent' || /rgba?\([^)]*,\s*0\)$/.test(color) || /\/\s*0\)$/.test(color);
}

function styleSnapshot(el) {
  try {
    const cs = getComputedStyle(el);
    let bg = cs.backgroundColor;
    let cur = el;
    for (let i = 0; isTransparent(bg) && cur && i < 12; i++) {
      cur = composedParent(cur);
      if (cur) bg = getComputedStyle(cur).backgroundColor;
    }
    return {
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      color: cs.color,
      background: isTransparent(bg) ? 'transparent' : bg
    };
  } catch {
    return null;
  }
}

function statesOf(el) {
  const out = {};
  if (el.disabled || el.getAttribute('aria-disabled') === 'true') out.disabled = true;
  for (const a of ['aria-expanded', 'aria-selected', 'aria-checked', 'aria-pressed', 'aria-current', 'aria-invalid']) {
    const v = el.getAttribute(a);
    if (v != null) out[a.replace('aria-', '')] = v;
  }
  if (typeof el.checked === 'boolean' && ['checkbox', 'radio'].includes((el.type || '').toLowerCase())) out.checked = el.checked;
  return out;
}

/* -------------------------------------------------------------------- styles */

function createShadowStyles(zIndex, fabPosition) {
  const side = fabPosition === 'bottom-left' ? 'left' : 'right';
  return `
    :host {
      all: initial;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      color-scheme: dark light;
      --rev-bg: #181a1f;
      --rev-surface: #22252c;
      --rev-border: #343944;
      --rev-text: #eef0f4;
      --rev-muted: #9aa2b1;
      --rev-accent: #7aa2f7;
      --rev-accent-bg: rgba(122, 162, 247, 0.14);
      --rev-warn: #e0af68;
      --rev-ok: #73daca;
      --rev-shadow: 0 10px 28px rgba(0, 0, 0, 0.36);
    }
    @media (prefers-color-scheme: light) {
      :host {
        --rev-bg: #f6f4ef;
        --rev-surface: #ffffff;
        --rev-border: #d7d2c8;
        --rev-text: #1f2328;
        --rev-muted: #5c6470;
        --rev-accent: #2f5fb8;
        --rev-accent-bg: rgba(47, 95, 184, 0.1);
        --rev-warn: #9a5b00;
        --rev-ok: #1b6e4c;
        --rev-shadow: 0 10px 28px rgba(0, 0, 0, 0.16);
      }
    }
    * { box-sizing: border-box; }
    .hidden { display: none !important; }

    .fab {
      position: fixed;
      ${side}: 16px;
      bottom: calc(20px + env(safe-area-inset-bottom, 0px));
      z-index: ${zIndex};
      display: none;
      align-items: center;
      gap: 8px;
      min-height: 46px;
      padding: 0 14px;
      border-radius: 999px;
      border: 1px solid var(--rev-accent);
      background: var(--rev-surface);
      color: var(--rev-text);
      font: inherit;
      font-size: 14px;
      font-weight: 600;
      box-shadow: var(--rev-shadow);
      cursor: pointer;
    }
    .fab.visible { display: inline-flex; }
    .count {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 22px;
      height: 22px;
      padding: 0 6px;
      border-radius: 999px;
      background: var(--rev-accent-bg);
      color: var(--rev-accent);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
    }

    .hl {
      position: fixed;
      z-index: ${zIndex + 1};
      display: none;
      pointer-events: none;
      border: 2px solid var(--rev-warn);
      border-radius: 4px;
      background: rgba(224, 175, 104, 0.12);
      box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.35);
    }
    .hl.visible { display: block; }
    .hl-label {
      position: absolute;
      left: -2px;
      bottom: calc(100% + 4px);
      max-width: min(80vw, 420px);
      padding: 2px 6px;
      border-radius: 4px;
      background: var(--rev-warn);
      color: #111;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 11px;
      line-height: 1.4;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .hl.label-below .hl-label { bottom: auto; top: calc(100% + 4px); }

    .picker-banner {
      position: fixed;
      left: 12px;
      right: 12px;
      bottom: calc(16px + env(safe-area-inset-bottom, 0px));
      z-index: ${zIndex + 1};
      display: none;
      flex-direction: column;
      gap: 8px;
      padding: 10px 12px;
      border-radius: 12px;
      border: 1px solid var(--rev-warn);
      background: var(--rev-surface);
      color: var(--rev-text);
      font-size: 14px;
      box-shadow: var(--rev-shadow);
    }
    .picker-banner.visible { display: flex; }
    .picker-banner.compact {
      left: 50%;
      right: auto;
      transform: translateX(-50%);
      width: min(560px, calc(100vw - 24px));
    }
    .picker-keys { font-size: 12px; color: var(--rev-muted); }
    .picker-text { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .btn-row { display: flex; flex-wrap: wrap; gap: 8px; }
    .btn-row .btn { flex: 1 1 auto; }

    .backdrop {
      position: fixed;
      inset: 0;
      z-index: ${zIndex + 2};
      display: none;
      align-items: center;
      justify-content: center;
      padding: 14px;
      background: rgba(0, 0, 0, 0.58);
    }
    .backdrop.open { display: flex; }

    /* desktop: panel docked on the right, page stays visible and usable */
    .backdrop.docked {
      align-items: flex-start;
      justify-content: flex-end;
      padding: 12px;
      background: transparent;
      pointer-events: none;
    }
    .backdrop.docked .modal {
      pointer-events: auto;
      width: min(400px, calc(100vw - 24px));
      max-width: none;
      max-height: calc(100vh - 24px);
    }

    /* mobile: bottom sheet */
    .backdrop.sheet { align-items: flex-end; padding: 0; }
    .backdrop.sheet .modal {
      max-width: 100%;
      max-height: 90vh;
      border-radius: 18px 18px 0 0;
      padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px));
    }

    .modal {
      width: 100%;
      max-width: 480px;
      max-height: 88vh;
      overflow-y: auto;
      padding: 16px;
      border-radius: 16px;
      border: 1px solid var(--rev-border);
      background: var(--rev-surface);
      color: var(--rev-text);
      box-shadow: var(--rev-shadow);
    }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
    .grow { flex: 1; min-width: 0; }
    .title { font-size: 17px; font-weight: 700; }
    .muted { color: var(--rev-muted); font-size: 12px; }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
    .break { word-break: break-word; }
    .strong { font-size: 14px; font-weight: 700; }

    .target-box {
      margin: 12px 0;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--rev-accent);
      background: var(--rev-accent-bg);
    }
    .target-name { margin: 2px 0; font-size: 14px; font-weight: 600; }
    .field { margin: 12px 0; }
    .field label { display: block; margin-bottom: 6px; font-size: 13px; color: var(--rev-muted); }
    textarea {
      width: 100%;
      min-height: 86px;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--rev-border);
      background: var(--rev-bg);
      color: var(--rev-text);
      font-family: inherit;
      font-size: 16px;
      line-height: 1.45;
      resize: vertical;
    }

    .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
    .btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      padding: 0 12px;
      border-radius: 10px;
      border: 1px solid var(--rev-border);
      background: var(--rev-bg);
      color: var(--rev-text);
      font-family: inherit;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
    }
    .btn:focus-visible, .fab:focus-visible, textarea:focus-visible {
      outline: 2px solid var(--rev-accent);
      outline-offset: 2px;
    }
    .btn-sm { min-height: 36px; padding: 0 10px; font-size: 13px; }
    .btn-icon { min-width: 44px; min-height: 44px; padding: 0; font-size: 16px; }
    .btn-primary { border-color: var(--rev-ok); color: var(--rev-ok); }
    .btn-accent { border-color: var(--rev-accent); color: var(--rev-accent); }
    .btn-warn { border-color: var(--rev-warn); color: var(--rev-warn); }

    .section { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--rev-border); }
    .notes-list {
      display: flex;
      flex-direction: column;
      gap: 8px;
      max-height: 210px;
      overflow-y: auto;
      margin-top: 8px;
    }
    .note-item {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--rev-border);
      background: var(--rev-bg);
    }
    .note-text { margin-top: 4px; font-size: 14px; line-height: 1.4; white-space: pre-wrap; }

    .toast {
      position: fixed;
      left: 50%;
      top: calc(16px + env(safe-area-inset-top, 0px));
      transform: translateX(-50%);
      z-index: ${zIndex + 3};
      display: none;
      max-width: calc(100vw - 24px);
      padding: 10px 14px;
      border-radius: 10px;
      border: 1px solid var(--rev-border);
      background: var(--rev-surface);
      color: var(--rev-text);
      font-size: 14px;
      box-shadow: var(--rev-shadow);
    }
    .toast.visible { display: block; }
  `;
}

function applyStyles(root, css) {
  // Constructable stylesheets are not blocked by CSP style-src the way inline <style> is.
  try {
    if ('adoptedStyleSheets' in root && typeof CSSStyleSheet === 'function' && 'replaceSync' in CSSStyleSheet.prototype) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(css);
      root.adoptedStyleSheets = [sheet];
      return;
    }
  } catch {
    // fall through
  }
  root.append(h('style', { text: css }));
}

/* ---------------------------------------------------------------------- main */

export function initReviewerOverlay(userConfig = {}) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return NOOP_API;

  const previous = window[GLOBAL_KEY];
  if (previous && typeof previous.destroy === 'function') {
    try { previous.destroy(); } catch { /* ignore */ }
  }
  if (userConfig.enabled === false) return NOOP_API;

  const cfg = {
    ...DEFAULT_CONFIG,
    ...userConfig,
    appName: userConfig.appName || document.title || 'Web App'
  };
  cfg.devices = ['desktop', 'mobile', 'both'].includes(cfg.devices) ? cfg.devices : 'both';
  if (cfg.enableHotkey == null) cfg.enableHotkey = cfg.devices !== 'mobile';
  if (cfg.enablePickHotkey == null) cfg.enablePickHotkey = cfg.enableHotkey;
  if (cfg.devices !== 'desktop' && !cfg.triggerSelector && cfg.urlParam) {
    console.info('[rev-mode] No triggerSelector: on a phone or in an installed PWA the mode can only be turned on with ?' + cfg.urlParam + '=1.');
  }

  const lang = cfg.locale && cfg.locale !== 'auto'
    ? cfg.locale
    : (document.documentElement.lang || navigator.language || 'en');
  const S = { ...(String(lang).toLowerCase().startsWith('pl') ? STRINGS.pl : STRINGS.en), ...(cfg.strings || {}) };

  const prefix = cfg.storagePrefix || `rev_mode_${legacySlug(cfg.appName)}`;
  const MODE_KEY = `${prefix}_active`;
  const NOTES_KEY = `${prefix}_notes`;

  let active = false;
  let destroyed = false;
  let pendingTarget = null;
  let hostEl = null;
  let shadow = null;
  const ui = {};
  let toastTimer = null;
  let clearArmedUntil = 0;
  let lastFocused = null;

  let layout = 'desktop';

  // picker state
  let pickerActive = false;
  let chain = [];
  let chainIdx = 0;
  let hoverEl = null;
  let rafId = 0;

  // hold-trigger state
  let holdTimer = null;
  let holdStart = null;
  let suppressTriggerClickUntil = 0;

  const cleanups = [];
  function listen(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    cleanups.push(() => target.removeEventListener(type, fn, opts));
  }

  function detectLayout() {
    if (cfg.devices !== 'both') return cfg.devices;
    const coarse = window.matchMedia?.('(pointer: coarse)').matches;
    const noHover = window.matchMedia?.('(hover: none)').matches;
    return (coarse && noHover) || window.innerWidth < 600 ? 'mobile' : 'desktop';
  }

  // Desktop: docked side panel, keyboard hints, no share sheet.
  // Mobile: bottom sheet, larger touch flow, share sheet when available.
  function applyLayout() {
    layout = detectLayout();
    if (!shadow) return;
    const desktop = layout === 'desktop';
    ui.backdrop.classList.toggle('docked', desktop);
    ui.backdrop.classList.toggle('sheet', !desktop);
    ui.backdrop.setAttribute('aria-modal', desktop ? 'false' : 'true');
    ui.picker.classList.toggle('compact', desktop);
    ui.pickerKeys.classList.toggle('hidden', !desktop);
    ui.saveHint.classList.toggle('hidden', !desktop);
    ui.shareBtn.classList.toggle('hidden', desktop || typeof navigator.share !== 'function');
  }

  function redact(value, kind) {
    if (value == null || value === '') return value;
    const base = defaultRedact(value, kind);
    if (typeof cfg.redact === 'function') {
      try { return cfg.redact(base, kind); } catch { return base; }
    }
    return base;
  }

  /* ---------------- notifications */

  function notify(msg) {
    if (typeof cfg.onNotify === 'function') {
      try { cfg.onNotify(msg); return; } catch { /* fall back */ }
    }
    if (!mountShadow()) return;
    ui.toast.textContent = msg;
    ui.toast.classList.add('visible');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ui.toast.classList.remove('visible'), 3800);
  }

  function vibrate(pattern) {
    if (typeof cfg.onHaptic === 'function') {
      try { cfg.onHaptic(pattern); } catch { /* ignore */ }
      return;
    }
    try { navigator.vibrate?.(pattern); } catch { /* ignore */ }
  }

  /* ---------------- storage */

  function loadNotes() {
    try {
      const raw = localStorage.getItem(NOTES_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  function saveNotes(notes) {
    try {
      localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
      return true;
    } catch {
      notify(S.toastStorageFailed);
      return false;
    }
  }

  /* ---------------- context & description */

  function captureContext() {
    let custom = {};
    let contextError = null;
    if (typeof cfg.getAppContext === 'function') {
      try {
        custom = cfg.getAppContext() || {};
      } catch (err) {
        contextError = String((err && err.message) || err);
      }
    }
    const standalone = window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
    const dark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
    return {
      timestamp: new Date().toISOString(),
      appName: cfg.appName,
      appVersion: cfg.appVersion,
      url: redact(`${location.pathname}${location.search}${location.hash}`, 'url'),
      device: detectLayout(),
      displayMode: standalone ? 'pwa-standalone' : 'browser',
      viewport: `${window.innerWidth}×${window.innerHeight} @${window.devicePixelRatio || 1}x`,
      colorScheme: dark ? 'dark' : 'light',
      scrollY: Math.round(window.scrollY),
      custom,
      contextError
    };
  }

  function describeElement(el) {
    const rect = el.getBoundingClientRect();
    const tag = el.tagName.toLowerCase();
    const attrs = {};
    for (const a of el.attributes) {
      const name = a.name;
      if (name.startsWith('data-rev')) continue;
      const keep = name.startsWith('data-') ||
        ['role', 'name', 'type', 'href', 'for', 'aria-controls', 'aria-haspopup'].includes(name);
      if (!keep || Object.keys(attrs).length >= 10) continue;
      attrs[name] = trunc(redact(a.value, 'attr'), 80);
    }
    const text = trunc(redact(textOf(el), 'text'), 100);
    const name = trunc(redact(accessibleName(el), 'text'), 100);
    const root = el.getRootNode ? el.getRootNode() : document;

    let hints = null;
    if (typeof cfg.getElementHints === 'function') {
      try {
        const res = cfg.getElementHints(el);
        if (res && typeof res === 'object' && Object.keys(res).length) hints = res;
      } catch { /* ignore */ }
    }

    return {
      tag,
      id: el.id ? `#${el.id}` : null,
      role: el.getAttribute('role') || implicitRole(el),
      name,
      text,
      selector: buildSelector(el),
      inShadow: root !== document,
      attrs,
      state: statesOf(el),
      component: cfg.detectComponents ? detectComponent(el) : null,
      customElement: nearestCustomElement(el),
      sections: sectionsOf(el),
      style: styleSnapshot(el),
      rect: {
        w: Math.round(rect.width),
        h: Math.round(rect.height),
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        pageY: Math.round(rect.top + window.scrollY)
      },
      hints
    };
  }

  function summarizeTarget(t) {
    if (!t) return '';
    const name = t.name || t.text;
    return `${t.tag}${name ? ` ${S.q(trunc(name, 40))}` : ''}`;
  }

  function formatLocation(ctx) {
    const parts = [];
    const c = ctx.custom || {};
    parts.push(c.view ? fmtVal(c.view) : (ctx.url || '/'));
    if (c.subview) parts.push(fmtVal(c.subview));
    const modals = Array.isArray(c.modals) ? c.modals : (c.modals ? [c.modals] : []);
    if (modals.length) parts.push(`[${modals.map(fmtVal).join(', ')}]`);
    return parts.join(' → ');
  }

  function envOf(ctx) {
    return [ctx.device, ctx.displayMode, ctx.viewport, ctx.colorScheme].filter(Boolean).join(' · ');
  }

  function formatMarkdownReport(notes) {
    if (!notes.length) return '';
    const ctxs = notes.map((n) => n.context || {});
    const latest = ctxs[ctxs.length - 1];
    const versions = uniq(ctxs.map((c) => c.appVersion).filter(Boolean));
    const envs = uniq(ctxs.map(envOf));
    const dates = uniq(ctxs.map((c) => localStamp(c.timestamp).date).filter(Boolean));
    const verLabel = versions.map((v) => `v${v}`).join(', ');

    const customSummary = Object.entries(latest.custom || {})
      .filter(([k, v]) => !['view', 'subview', 'modals'].includes(k) && v != null && v !== '')
      .map(([k, v]) => `${k}: ${fmtVal(v)}`)
      .join(' · ');

    const lines = [S.reportTitle(latest.appName || cfg.appName, verLabel, notes.length), '', S.reportIntro, ''];
    if (dates.length) lines.push(`${S.rDate}: ${dates.length > 1 ? `${dates[0]} – ${dates[dates.length - 1]}` : dates[0]}`);
    if (envs.length === 1) lines.push(`${S.rEnv}: ${envs[0]}${customSummary ? ` · ${customSummary}` : ''}`);
    else if (customSummary) lines.push(`${S.rEnv}: ${customSummary}`);
    lines.push('');

    notes.forEach((note, idx) => {
      const c = note.context || {};
      const head = [`${S.rView}: ${formatLocation(c)}`];
      const stamp = localStamp(c.timestamp);
      if (stamp.time) head.push(stamp.time);
      if (versions.length > 1 && c.appVersion) head.push(`v${c.appVersion}`);
      if (envs.length > 1) head.push(envOf(c));
      if (c.scrollY) head.push(`scrollY ${c.scrollY}`);
      if (c.contextError) head.push(`${S.rContextError}: ${c.contextError}`);
      lines.push(`${idx + 1}. **${head.join(' · ')}**`);

      lines.push(`   - ${S.rNote}:`);
      for (const l of String(note.text || '').split(/\r?\n/)) lines.push(`     > ${l}`);

      const t = note.target;
      if (!t) {
        lines.push(`   - ${S.rGeneral}`);
        lines.push('');
        return;
      }

      const role = t.role && t.role !== t.tag ? ` (role=${t.role})` : '';
      lines.push(`   - ${S.rElement}: ${mdCode(t.tag || '?')}${role}${t.name ? ` ${S.q(t.name)}` : ''}`);
      if (t.selector || t.id) lines.push(`   - ${S.rSelector}: ${mdCode(t.selector || t.id)}${t.inShadow ? ' (shadow DOM)' : ''}`);
      if (t.component) {
        const comp = t.component;
        const chainNames = [comp.name, ...(comp.parents || [])].filter(Boolean).map(mdCode).join(' ← ');
        const file = comp.file ? ` · ${S.rFile} ${mdCode(`${comp.file}${comp.line ? `:${comp.line}` : ''}`)}` : '';
        lines.push(`   - ${S.rComponent}: ${chainNames || '?'} (${comp.framework})${file}`);
      }
      if (t.customElement && t.customElement !== t.tag) lines.push(`   - ${S.rCustomElement}: ${mdCode(t.customElement)}`);
      if (t.sections && t.sections.length) {
        lines.push(`   - ${S.rSection}: ${t.sections.map((s) => (s.name ? `${s.role} ${S.q(s.name)}` : s.role)).join(' ⊂ ')}`);
      }
      if (t.text && t.text !== t.name) lines.push(`   - ${S.rText}: ${S.q(t.text)}`);
      if (t.rect) {
        const pos = t.rect.x != null ? `x=${t.rect.x}, y=${t.rect.y}` : `y=${t.rect.y}`;
        lines.push(`   - ${S.rSize}: ${t.rect.w}×${t.rect.h} px (${pos})`);
      }
      if (t.style) {
        lines.push(`   - ${S.rStyle}: font ${t.style.fontSize}/${t.style.fontWeight} · color ${t.style.color} · bg ${t.style.background}`);
      }
      const attrStr = Object.entries(t.attrs || {}).map(([k, v]) => `${k}="${v}"`).join(' ');
      if (attrStr) lines.push(`   - ${S.rAttrs}: ${mdCode(attrStr)}`);
      const stateStr = Object.entries(t.state || {}).map(([k, v]) => `${k}=${v}`).join(', ');
      if (stateStr) lines.push(`   - ${S.rState}: ${stateStr}`);
      if (t.hints) {
        lines.push(`   - ${S.rHints}: ${Object.entries(t.hints).map(([k, v]) => `${k}: ${fmtVal(v)}`).join(' · ')}`);
      }
      lines.push('');
    });

    return lines.join('\n');
  }

  /* ---------------- shadow DOM UI */

  function topModalDialog() {
    try {
      const list = document.querySelectorAll('dialog:modal');
      return list.length ? list[list.length - 1] : null;
    } catch {
      return null;
    }
  }

  // A modal <dialog> sits in the browser top layer and makes everything else inert,
  // so the overlay moves inside the topmost open modal dialog while one exists.
  function placeHost() {
    if (!hostEl || !document.body) return;
    const parent = topModalDialog() || document.body;
    if (hostEl.parentNode !== parent) parent.appendChild(hostEl);
  }

  function mountShadow() {
    if (shadow) return true;
    if (!document.body || destroyed) return false;

    hostEl = h('div', { 'data-rev-mode-host': '' });
    shadow = hostEl.attachShadow({ mode: 'open' });
    applyStyles(shadow, createShadowStyles(cfg.zIndex, cfg.fabPosition));

    ui.toast = h('div', { class: 'toast', role: 'status', 'aria-live': 'polite' });
    ui.count = h('span', { class: 'count', text: '0' });
    ui.fab = h('button', { type: 'button', class: 'fab', 'data-rev-action': 'open', 'aria-label': S.fabAria }, S.fab, ' ', ui.count);

    ui.hlLabel = h('div', { class: 'hl-label' });
    ui.hl = h('div', { class: 'hl', 'aria-hidden': 'true' }, ui.hlLabel);

    ui.pickerText = h('div', { class: 'picker-text', text: S.pickerHint });
    ui.pickerSelectRow = h('div', { class: 'btn-row hidden' },
      h('button', { type: 'button', class: 'btn btn-sm', 'data-rev-action': 'pick-parent', 'aria-label': S.parentAria, text: S.parent }),
      h('button', { type: 'button', class: 'btn btn-sm', 'data-rev-action': 'pick-child', 'aria-label': S.childAria, text: S.child }),
      h('button', { type: 'button', class: 'btn btn-sm btn-primary', 'data-rev-action': 'pick-confirm', text: S.confirm })
    );
    ui.pickerKeys = h('div', { class: 'picker-keys hidden', text: S.pickerKeysDesktop });
    ui.picker = h('div', { class: 'picker-banner', role: 'region', 'aria-label': S.pickerAria },
      h('div', { class: 'row' },
        ui.pickerText,
        h('button', { type: 'button', class: 'btn btn-sm', 'data-rev-action': 'cancel-picker', text: S.cancel })
      ),
      ui.pickerSelectRow,
      ui.pickerKeys
    );

    ui.ctx = h('div', { class: 'muted' });
    ui.targetName = h('div', { class: 'target-name break' });
    ui.targetMeta = h('div', { class: 'mono muted break' });
    ui.targetBox = h('div', { class: 'target-box hidden' },
      h('div', { class: 'row' },
        h('div', { class: 'grow' },
          h('div', { class: 'muted', text: S.targetLabel }),
          ui.targetName,
          ui.targetMeta
        ),
        h('button', { type: 'button', class: 'btn btn-icon', 'aria-label': S.clearTarget, 'data-rev-action': 'clear-target', text: '✕' })
      )
    );
    ui.input = h('textarea', { id: 'rev-input', placeholder: S.notePlaceholder });
    ui.pickBtn = h('button', { type: 'button', class: 'btn btn-accent', 'data-rev-action': 'pick', text: S.pick });
    ui.listCount = h('span', { text: '0' });
    ui.clearBtn = h('button', { type: 'button', class: 'btn btn-sm', 'data-rev-action': 'clear-all', text: S.clearAll });
    ui.list = h('div', { class: 'notes-list' });
    ui.shareBtn = h('button', { type: 'button', class: 'btn', 'data-rev-action': 'share', text: S.share });
    ui.saveHint = h('div', { class: 'muted', text: S.saveHint });

    ui.modal = h('div', { class: 'modal' },
      h('div', { class: 'row' },
        h('div', { class: 'grow' },
          h('div', { id: 'rev-title', class: 'title', text: S.title }),
          ui.ctx
        ),
        h('button', { type: 'button', class: 'btn btn-icon', 'aria-label': S.close, 'data-rev-action': 'close', text: '✕' })
      ),
      ui.targetBox,
      h('div', { class: 'field' },
        h('label', { for: 'rev-input', text: S.noteLabel }),
        ui.input,
        ui.saveHint
      ),
      h('div', { class: 'grid-2' },
        h('button', { type: 'button', class: 'btn btn-primary', 'data-rev-action': 'save', text: S.save }),
        ui.pickBtn
      ),
      h('div', { class: 'section' },
        h('div', { class: 'row' },
          h('span', { class: 'strong' }, `${S.savedNotes} (`, ui.listCount, ')'),
          ui.clearBtn
        ),
        ui.list
      ),
      h('div', { class: 'section grid-2' },
        h('button', { type: 'button', class: 'btn btn-warn', 'data-rev-action': 'copy', text: S.copy }),
        ui.shareBtn,
        h('button', { type: 'button', class: 'btn', 'data-rev-action': 'download', text: S.download }),
        h('button', { type: 'button', class: 'btn', 'data-rev-action': 'disable', text: S.disable })
      )
    );
    ui.backdrop = h('div', { class: 'backdrop', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'rev-title' }, ui.modal);

    shadow.append(ui.toast, ui.fab, ui.hl, ui.picker, ui.backdrop);
    placeHost();
    applyLayout();

    shadow.addEventListener('click', (e) => {
      if (e.target === ui.backdrop) {
        closeModal();
        return;
      }
      const btn = e.target.closest && e.target.closest('[data-rev-action]');
      if (!btn) return;
      handleAction(btn.dataset.revAction, btn);
    });

    shadow.addEventListener('keydown', (e) => {
      if (ui.backdrop.classList.contains('open')) {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeModal();
        } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && e.target === ui.input) {
          e.preventDefault();
          handleAction('save');
        } else if (e.key === 'Tab' && layout === 'mobile') {
          trapFocus(e); // the docked desktop panel is non-modal, Tab may leave it
        }
      }
    });

    // Keep typing in the overlay from reaching the app's own keyboard shortcuts.
    for (const type of ['keydown', 'keyup', 'keypress']) {
      hostEl.addEventListener(type, (e) => e.stopPropagation());
    }
    return true;
  }

  function trapFocus(e) {
    const focusables = [...ui.modal.querySelectorAll('button:not(.hidden), textarea')]
      .filter((el) => el.offsetParent !== null);
    if (!focusables.length) return;
    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    const current = shadow.activeElement;
    if (e.shiftKey && (current === first || !current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && current === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function syncUi() {
    if (!shadow) return;
    placeHost();
    ui.count.textContent = String(loadNotes().length);
    ui.fab.classList.toggle('visible', active && !pickerActive);
    ui.picker.classList.toggle('visible', active && pickerActive);
  }

  function renderModal() {
    if (!shadow) return;
    const ctx = captureContext();
    ui.ctx.textContent = `v${ctx.appVersion} · ${formatLocation(ctx)}`;

    if (pendingTarget) {
      ui.targetName.textContent = summarizeTarget(pendingTarget);
      const meta = [pendingTarget.selector];
      if (pendingTarget.component && pendingTarget.component.name) meta.push(`<${pendingTarget.component.name}>`);
      meta.push(`${pendingTarget.rect.w}×${pendingTarget.rect.h} px`);
      ui.targetMeta.textContent = meta.join(' · ');
      ui.targetBox.classList.remove('hidden');
      ui.pickBtn.textContent = S.repick;
    } else {
      ui.targetBox.classList.add('hidden');
      ui.pickBtn.textContent = S.pick;
    }

    const notes = loadNotes();
    ui.listCount.textContent = String(notes.length);
    ui.clearBtn.textContent = Date.now() < clearArmedUntil ? S.clearAllConfirm(notes.length) : S.clearAll;
    ui.list.replaceChildren();
    if (!notes.length) {
      ui.list.append(h('div', { class: 'muted', text: S.empty }));
    } else {
      for (const n of [...notes].reverse()) {
        const target = n.target ? ` · ${summarizeTarget(n.target)}` : '';
        ui.list.append(h('div', { class: 'note-item' },
          h('div', { class: 'grow' },
            h('div', { class: 'muted mono break', text: `${formatLocation(n.context || {})}${target}` }),
            h('div', { class: 'note-text break', text: n.text })
          ),
          h('button', { type: 'button', class: 'btn btn-icon', 'aria-label': S.deleteNote, 'data-rev-action': 'delete', dataset: { noteId: n.id }, text: '✕' })
        ));
      }
    }
    syncUi();
  }

  function openModal() {
    if (!mountShadow()) return;
    if (!ui.backdrop.classList.contains('open')) {
      const ae = document.activeElement;
      lastFocused = ae && ae !== hostEl ? ae : lastFocused;
    }
    applyLayout();
    renderModal();
    ui.backdrop.classList.add('open');
    setTimeout(() => ui.input && ui.input.focus(), 40);
  }

  function closeModal() {
    if (!ui.backdrop || !ui.backdrop.classList.contains('open')) return;
    ui.backdrop.classList.remove('open');
    if (lastFocused && typeof lastFocused.focus === 'function' && lastFocused.isConnected) {
      try { lastFocused.focus({ preventScroll: true }); } catch { /* ignore */ }
    }
    lastFocused = null;
  }

  /* ---------------- picker */

  function isFromOverlay(e) {
    return !!hostEl && typeof e.composedPath === 'function' && e.composedPath().includes(hostEl);
  }

  function smartTarget(el) {
    let cur = el;
    for (let i = 0; cur && i <= SMART_CLIMB_LIMIT; i++, cur = composedParent(cur)) {
      if (cur === document.body) break;
      if (cur.matches && cur.matches(INTERACTIVE_SELECTOR)) return cur;
    }
    return el;
  }

  function buildChain(el) {
    const out = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && cur !== document.body && cur !== document.documentElement) {
      out.push(cur);
      cur = composedParent(cur);
    }
    return out.length ? out : [el];
  }

  function currentPick() {
    return chain.length ? chain[chainIdx] : null;
  }

  function quickLabel(el) {
    if (!el) return '';
    const name = trunc(accessibleName(el), 40);
    const sel = selectorSegment(el).seg;
    return `${sel}${name ? ` ${S.q(name)}` : ''} · ${Math.round(el.getBoundingClientRect().width)}×${Math.round(el.getBoundingClientRect().height)}`;
  }

  function drawHighlight() {
    rafId = 0;
    if (!pickerActive || !shadow) return;
    const el = currentPick() || hoverEl;
    if (!el || !el.isConnected) {
      ui.hl.classList.remove('visible');
    } else {
      const r = el.getBoundingClientRect();
      Object.assign(ui.hl.style, {
        left: `${r.left - 2}px`,
        top: `${r.top - 2}px`,
        width: `${r.width + 4}px`,
        height: `${r.height + 4}px`
      });
      ui.hl.classList.toggle('label-below', r.top < 28);
      ui.hl.classList.add('visible');
    }
    rafId = requestAnimationFrame(drawHighlight);
  }

  function updatePickerBanner() {
    const el = currentPick();
    if (el) {
      const label = quickLabel(el);
      ui.pickerText.textContent = label;
      ui.hlLabel.textContent = label;
      ui.pickerSelectRow.classList.remove('hidden');
      ui.pickerSelectRow.querySelector('[data-rev-action="pick-parent"]').disabled = chainIdx >= chain.length - 1;
      ui.pickerSelectRow.querySelector('[data-rev-action="pick-child"]').disabled = chainIdx <= 0;
    } else {
      ui.pickerText.textContent = layout === 'desktop' ? S.pickerHintDesktop : S.pickerHint;
      ui.hlLabel.textContent = hoverEl ? quickLabel(hoverEl) : '';
      ui.pickerSelectRow.classList.add('hidden');
    }
  }

  function onPickerEvent(e) {
    if (!pickerActive || isFromOverlay(e)) return;
    e.stopImmediatePropagation();
    // Touch events stay default so the page can still scroll and the browser still emits a click.
    if (e.cancelable && !e.type.startsWith('touch')) e.preventDefault();

    if (e.type === 'click') {
      const raw = eventTarget(e);
      if (!raw) return;
      const picked = smartTarget(raw);
      chain = buildChain(raw);
      chainIdx = Math.max(0, chain.indexOf(picked));
      hoverEl = null;
      vibrate(20);
      updatePickerBanner();
    }
  }

  function onPickerHover(e) {
    if (!pickerActive || chain.length || e.pointerType !== 'mouse' || isFromOverlay(e)) return;
    const raw = eventTarget(e);
    const next = raw ? smartTarget(raw) : null;
    if (next !== hoverEl) {
      hoverEl = next;
      updatePickerBanner();
    }
  }

  function onPickerKey(e) {
    if (!pickerActive) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      handleAction('cancel-picker');
    } else if (e.key === 'Enter' && chain.length && !isFromOverlay(e)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      handleAction('pick-confirm');
    } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && chain.length && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      e.stopImmediatePropagation();
      handleAction(e.key === 'ArrowUp' ? 'pick-parent' : 'pick-child');
    }
  }

  const PICKER_EVENTS = [
    'pointerdown', 'pointerup', 'mousedown', 'mouseup', 'touchstart', 'touchend',
    'click', 'dblclick', 'auxclick', 'contextmenu', 'change', 'input', 'submit'
  ];

  function enablePicker() {
    if (pickerActive || !mountShadow()) return;
    applyLayout();
    pickerActive = true;
    chain = [];
    chainIdx = 0;
    hoverEl = null;
    for (const type of PICKER_EVENTS) {
      window.addEventListener(type, onPickerEvent, { capture: true, passive: type.startsWith('touch') });
    }
    window.addEventListener('pointermove', onPickerHover, true);
    window.addEventListener('keydown', onPickerKey, true);
    updatePickerBanner();
    syncUi();
    if (!rafId) rafId = requestAnimationFrame(drawHighlight);
  }

  function disablePicker() {
    if (!pickerActive) return;
    pickerActive = false;
    for (const type of PICKER_EVENTS) {
      window.removeEventListener(type, onPickerEvent, { capture: true, passive: type.startsWith('touch') });
    }
    window.removeEventListener('pointermove', onPickerHover, true);
    window.removeEventListener('keydown', onPickerKey, true);
    if (rafId) cancelAnimationFrame(rafId);
    rafId = 0;
    chain = [];
    hoverEl = null;
    if (ui.hl) ui.hl.classList.remove('visible');
    syncUi();
  }

  /* ---------------- actions */

  async function handleAction(action, el) {
    if (action === 'open') return openModal();
    if (action === 'close') return closeModal();
    if (action === 'clear-target') { pendingTarget = null; return renderModal(); }
    if (action === 'pick') { closeModal(); return enablePicker(); }
    if (action === 'cancel-picker') { disablePicker(); return openModal(); }
    if (action === 'pick-parent') {
      if (chainIdx < chain.length - 1) chainIdx++;
      return updatePickerBanner();
    }
    if (action === 'pick-child') {
      if (chainIdx > 0) chainIdx--;
      return updatePickerBanner();
    }
    if (action === 'pick-confirm') {
      const picked = currentPick();
      if (picked) pendingTarget = describeElement(picked);
      disablePicker();
      return openModal();
    }
    if (action === 'disable') return setActive(false);

    if (action === 'save') {
      const text = ui.input.value.trim();
      if (!text) return notify(S.toastEmptyNote);
      const notes = loadNotes();
      notes.push({
        id: `note_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        context: captureContext(),
        target: pendingTarget,
        text
      });
      if (!saveNotes(notes)) return undefined;
      ui.input.value = '';
      pendingTarget = null;
      vibrate(20);
      renderModal();
      return notify(S.toastSaved);
    }

    if (action === 'delete') {
      const id = el && el.dataset.noteId;
      saveNotes(loadNotes().filter((n) => n.id !== id));
      return renderModal();
    }

    if (action === 'clear-all') {
      const notes = loadNotes();
      if (!notes.length) return undefined;
      if (Date.now() > clearArmedUntil) {
        clearArmedUntil = Date.now() + 3000;
        renderModal();
        setTimeout(() => { if (ui.backdrop && ui.backdrop.classList.contains('open')) renderModal(); }, 3100);
        return undefined;
      }
      clearArmedUntil = 0;
      saveNotes([]);
      renderModal();
      return notify(S.toastCleared);
    }

    const notes = loadNotes();
    if (!notes.length) return notify(S.toastNoNotes);
    const md = formatMarkdownReport(notes);

    if (action === 'copy') {
      try {
        await navigator.clipboard.writeText(md);
        vibrate(25);
        notify(S.toastCopied(notes.length));
      } catch {
        notify(S.toastClipboardBlocked);
      }
      return undefined;
    }

    if (action === 'share') {
      try {
        await navigator.share({ title: S.shareTitle(cfg.appName, cfg.appVersion), text: md });
      } catch (err) {
        if (!err || err.name !== 'AbortError') notify(S.toastShareFailed);
      }
      return undefined;
    }

    if (action === 'download') {
      const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${fileSlug(cfg.appName)}-${S.fileSuffix}-v${fileSlug(cfg.appVersion)}.md`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      notify(S.toastDownloaded);
    }
    return undefined;
  }

  function setActive(next, silent = false) {
    if (destroyed) return;
    active = Boolean(next);
    try { localStorage.setItem(MODE_KEY, active ? '1' : '0'); } catch { /* ignore */ }
    if (active) {
      if (!mountShadow()) return;
      syncUi();
      if (!silent) notify(S.toastOn(cfg.appVersion));
    } else {
      disablePicker();
      closeModal();
      syncUi();
      if (!silent) notify(S.toastOff);
    }
  }

  /* ---------------- activation triggers */

  function triggerFrom(e) {
    if (!cfg.triggerSelector) return null;
    const t = eventTarget(e);
    try {
      return t && t.closest ? t.closest(cfg.triggerSelector) : null;
    } catch {
      return null;
    }
  }

  function cancelHold() {
    if (holdTimer) clearTimeout(holdTimer);
    holdTimer = null;
    holdStart = null;
  }

  function bindHoldTrigger() {
    if (!cfg.triggerSelector) return;
    // Delegated on window: survives SPA re-renders and triggers rendered after init.
    listen(window, 'pointerdown', (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      if (!triggerFrom(e)) return;
      cancelHold();
      holdStart = { x: e.clientX, y: e.clientY, id: e.pointerId };
      holdTimer = setTimeout(() => {
        holdTimer = null;
        holdStart = null;
        suppressTriggerClickUntil = Date.now() + 1500;
        vibrate([30, 50, 30]);
        setActive(!active);
      }, cfg.holdDurationMs);
    }, true);
    listen(window, 'pointermove', (e) => {
      if (!holdTimer || !holdStart || e.pointerId !== holdStart.id) return;
      if (Math.hypot(e.clientX - holdStart.x, e.clientY - holdStart.y) > cfg.holdMoveTolerancePx) cancelHold();
    }, true);
    listen(window, 'pointerup', cancelHold, true);
    listen(window, 'pointercancel', cancelHold, true);
    listen(window, 'blur', cancelHold);
    listen(window, 'click', (e) => {
      if (Date.now() < suppressTriggerClickUntil && triggerFrom(e)) {
        suppressTriggerClickUntil = 0;
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    }, true);
    listen(window, 'contextmenu', (e) => { if (triggerFrom(e)) e.preventDefault(); }, true);
    listen(window, 'selectstart', (e) => { if (triggerFrom(e)) e.preventDefault(); }, true);
  }

  function bindHotkey() {
    if (!cfg.enableHotkey && !cfg.enablePickHotkey) return;
    listen(window, 'keydown', (e) => {
      // e.code, not e.key: Shift+. gives ">" and Shift+, gives "<" on most layouts.
      if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.altKey || e.repeat) return;
      if (cfg.enableHotkey && e.code === 'Period') {
        e.preventDefault();
        setActive(!active);
      } else if (cfg.enablePickHotkey && e.code === 'Comma') {
        e.preventDefault();
        if (pickerActive) {
          handleAction('cancel-picker');
          return;
        }
        if (!active) setActive(true, true);
        closeModal();
        enablePicker();
      }
    }, true);
  }

  function watchModalDialogs() {
    if (typeof MutationObserver !== 'function') return;
    let queued = false;
    const observer = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      queueMicrotask(() => { queued = false; placeHost(); });
    });
    observer.observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['open'] });
    cleanups.push(() => observer.disconnect());
  }

  /* ---------------- lifecycle */

  function destroy() {
    if (destroyed) return;
    disablePicker();
    cancelHold();
    destroyed = true;
    if (toastTimer) clearTimeout(toastTimer);
    for (const fn of cleanups.splice(0)) {
      try { fn(); } catch { /* ignore */ }
    }
    if (hostEl) hostEl.remove();
    hostEl = null;
    shadow = null;
    if (window[GLOBAL_KEY] === api) delete window[GLOBAL_KEY];
  }

  const api = {
    enable: () => setActive(true),
    disable: () => setActive(false),
    toggle: () => setActive(!active),
    open: () => { if (!active) setActive(true, true); openModal(); },
    destroy,
    getNotes: loadNotes,
    getReport: () => formatMarkdownReport(loadNotes()),
    isActive: () => active,
    version: VERSION
  };
  window[GLOBAL_KEY] = api;

  bindHoldTrigger();
  bindHotkey();
  watchModalDialogs();

  function start() {
    if (destroyed) return;
    let saved = false;
    try { saved = localStorage.getItem(MODE_KEY) === '1'; } catch { saved = false; }
    const param = cfg.urlParam ? new URLSearchParams(location.search).get(cfg.urlParam) : null;
    if (param === '0') setActive(false, true);
    else if (saved || param === '1') setActive(true, true);
  }
  if (document.body) start();
  else listen(document, 'DOMContentLoaded', start, { once: true });

  return api;
}

export default initReviewerOverlay;
