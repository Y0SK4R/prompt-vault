/*
 * Prompt Vault — shared, dependency-free logic.
 * Loaded as a plain <script> in the renderer (exposes window.PV)
 * and via require() in Node for tests.
 */
(function (root, factory) {
  const lib = factory();
  if (typeof module === 'object' && module.exports) module.exports = lib;
  else root.PV = lib;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const SCHEMA_VERSION = 1;
  const TRASH_DAYS = 30;
  const DAY = 24 * 60 * 60 * 1000;
  const COLORS = ['blue', 'purple', 'pink', 'red', 'orange', 'yellow', 'green', 'teal', 'indigo', 'gray'];
  const THEMES = ['system', 'light', 'dark'];
  const SORTS = ['updated', 'created', 'title', 'used'];
  const DEFAULT_HOTKEY = 'CommandOrControl+Shift+Space';
  const DEFAULT_SETTINGS = Object.freeze({
    theme: 'system',
    hotkey: DEFAULT_HOTKEY,
    closeToTray: true,
    launchAtLogin: false,
    sort: 'updated'
  });

  // {{ name }} — any characters except braces and newlines.
  const VAR_SOURCE = '\\{\\{\\s*([^{}\\n]+?)\\s*\\}\\}';

  function uid() {
    const c = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12);
  }

  function str(v) {
    return typeof v === 'string' ? v : v == null ? '' : String(v);
  }

  function toTime(v, fallback) {
    if (typeof v === 'number' && Number.isFinite(v)) return v;
    if (typeof v === 'string' && v.trim() !== '') {
      const n = Number(v);
      if (Number.isFinite(n)) return n;
      const d = Date.parse(v);
      if (!Number.isNaN(d)) return d;
    }
    return fallback;
  }

  /* ---------- variables ---------- */

  function extractVariables(text) {
    const re = new RegExp(VAR_SOURCE, 'g');
    const out = [];
    const seen = new Set();
    let m;
    const s = str(text);
    while ((m = re.exec(s)) !== null) {
      const name = m[1].trim();
      if (name && !seen.has(name)) {
        seen.add(name);
        out.push(name);
      }
    }
    return out;
  }

  function fillVariables(text, values) {
    const vals = values || {};
    return str(text).replace(new RegExp(VAR_SOURCE, 'g'), (whole, name) => {
      const key = name.trim();
      const v = Object.prototype.hasOwnProperty.call(vals, key) ? vals[key] : undefined;
      return v === undefined || v === null || v === '' ? whole : String(v);
    });
  }

  /* ---------- tags ---------- */

  function normalizeTag(t) {
    return str(t)
      .replace(/[,\n\r\t]/g, ' ')
      .trim()
      .replace(/^#+/, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40);
  }

  function uniqueTags(list) {
    const out = [];
    const seen = new Set();
    (Array.isArray(list) ? list : []).forEach((t) => {
      const n = normalizeTag(t);
      if (n && !seen.has(n.toLowerCase())) {
        seen.add(n.toLowerCase());
        out.push(n);
      }
    });
    return out;
  }

  /* ---------- model ---------- */

  function newPrompt(fields, now) {
    const t = typeof now === 'number' ? now : Date.now();
    return normalizePrompt(Object.assign({ id: uid(), createdAt: t, updatedAt: t }, fields || {}), t);
  }

  function normalizePrompt(p, now) {
    const t = typeof now === 'number' ? now : Date.now();
    const src = p && typeof p === 'object' ? p : {};
    const createdAt = toTime(src.createdAt, t);
    const useCount = Number.isFinite(Number(src.useCount)) ? Math.max(0, Math.floor(Number(src.useCount))) : 0;
    return {
      id: str(src.id) || uid(),
      title: str(src.title),
      content: str(src.content),
      categoryId: src.categoryId ? str(src.categoryId) : null,
      tags: uniqueTags(src.tags),
      favorite: !!src.favorite,
      createdAt,
      updatedAt: toTime(src.updatedAt, createdAt),
      useCount,
      lastUsedAt: toTime(src.lastUsedAt, null),
      deletedAt: toTime(src.deletedAt, null)
    };
  }

  function normalizeCategory(c) {
    const src = c && typeof c === 'object' ? c : {};
    return {
      id: str(src.id) || uid(),
      name: str(src.name).trim().slice(0, 60) || 'Untitled',
      color: COLORS.includes(src.color) ? src.color : 'blue'
    };
  }

  function normalizeSettings(s) {
    const src = s && typeof s === 'object' ? s : {};
    return {
      theme: THEMES.includes(src.theme) ? src.theme : DEFAULT_SETTINGS.theme,
      hotkey: typeof src.hotkey === 'string' ? src.hotkey : DEFAULT_SETTINGS.hotkey,
      closeToTray: typeof src.closeToTray === 'boolean' ? src.closeToTray : DEFAULT_SETTINGS.closeToTray,
      launchAtLogin: typeof src.launchAtLogin === 'boolean' ? src.launchAtLogin : DEFAULT_SETTINGS.launchAtLogin,
      sort: SORTS.includes(src.sort) ? src.sort : DEFAULT_SETTINGS.sort
    };
  }

  /** Accepts a library object, or a bare array of prompts. Never throws. */
  function normalizeLibrary(raw, now) {
    const t = typeof now === 'number' ? now : Date.now();
    const src = Array.isArray(raw) ? { prompts: raw } : raw && typeof raw === 'object' ? raw : {};

    const categories = [];
    const catIds = new Set();
    (Array.isArray(src.categories) ? src.categories : []).forEach((c) => {
      const n = normalizeCategory(c);
      if (catIds.has(n.id)) n.id = uid();
      catIds.add(n.id);
      categories.push(n);
    });

    const prompts = [];
    const ids = new Set();
    (Array.isArray(src.prompts) ? src.prompts : []).forEach((p) => {
      const n = normalizePrompt(p, t);
      if (ids.has(n.id)) n.id = uid();
      ids.add(n.id);
      if (n.categoryId && !catIds.has(n.categoryId)) n.categoryId = null;
      prompts.push(n);
    });

    return {
      version: SCHEMA_VERSION,
      categories,
      prompts,
      settings: normalizeSettings(src.settings)
    };
  }

  /** Permanently removes prompts that have been in Recently Deleted longer than TRASH_DAYS. */
  function purgeTrash(lib, now) {
    const t = typeof now === 'number' ? now : Date.now();
    const before = lib.prompts.length;
    lib.prompts = lib.prompts.filter((p) => !(p.deletedAt && t - p.deletedAt > TRASH_DAYS * DAY));
    return before - lib.prompts.length;
  }

  function daysLeftInTrash(p, now) {
    if (!p.deletedAt) return null;
    const t = typeof now === 'number' ? now : Date.now();
    return Math.max(0, Math.ceil((p.deletedAt + TRASH_DAYS * DAY - t) / DAY));
  }

  function isEmptyPrompt(p) {
    return !p.title.trim() && !p.content.trim() && p.tags.length === 0;
  }

  /* ---------- querying ---------- */

  function categoryName(lib, id) {
    const c = id ? lib.categories.find((x) => x.id === id) : null;
    return c ? c.name : '';
  }

  /** Returns 0 when the prompt doesn't match, otherwise a relevance score. */
  function matchScore(p, tokens, catName) {
    if (!tokens.length) return 1;
    const title = p.title.toLowerCase();
    const content = p.content.toLowerCase();
    const tags = p.tags.map((x) => x.toLowerCase());
    const cat = (catName || '').toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      if (tok.startsWith('#') && tok.length > 1) {
        const want = tok.slice(1);
        if (!tags.some((x) => x.includes(want))) return 0;
        score += 5;
        continue;
      }
      let s = 0;
      if (title.includes(tok)) s += 10;
      if (tags.some((x) => x.includes(tok))) s += 5;
      if (cat.includes(tok)) s += 3;
      if (content.includes(tok)) s += 1;
      if (!s) return 0;
      score += s;
    }
    return score;
  }

  function tokenize(query) {
    return str(query).toLowerCase().split(/\s+/).filter(Boolean);
  }

  function compareBy(sort) {
    switch (sort) {
      case 'created':
        return (a, b) => b.createdAt - a.createdAt;
      case 'title':
        return (a, b) => {
          const ta = displayTitle(a).toLowerCase();
          const tb = displayTitle(b).toLowerCase();
          return ta.localeCompare(tb) || b.updatedAt - a.updatedAt;
        };
      case 'used':
        return (a, b) => b.useCount - a.useCount || (b.lastUsedAt || 0) - (a.lastUsedAt || 0) || b.updatedAt - a.updatedAt;
      case 'updated':
      default:
        return (a, b) => b.updatedAt - a.updatedAt;
    }
  }

  function inView(p, view) {
    if (view === 'trash') return !!p.deletedAt;
    if (p.deletedAt) return false;
    if (!view || view === 'all') return true;
    if (view === 'favorites') return p.favorite;
    if (view === 'recent') return !!p.lastUsedAt;
    if (view === 'uncategorized') return !p.categoryId;
    if (view.startsWith('cat:')) return p.categoryId === view.slice(4);
    if (view.startsWith('tag:')) {
      const want = view.slice(4).toLowerCase();
      return p.tags.some((x) => x.toLowerCase() === want);
    }
    return true;
  }

  function getVisiblePrompts(lib, opts) {
    const o = opts || {};
    const view = o.view || 'all';
    const tokens = tokenize(o.query);
    let cmp;
    if (view === 'recent') cmp = (a, b) => (b.lastUsedAt || 0) - (a.lastUsedAt || 0);
    else if (view === 'trash') cmp = (a, b) => (b.deletedAt || 0) - (a.deletedAt || 0);
    else cmp = compareBy(o.sort);

    const scored = [];
    for (const p of lib.prompts) {
      if (!inView(p, view)) continue;
      const score = matchScore(p, tokens, categoryName(lib, p.categoryId));
      if (score > 0) scored.push({ p, score });
    }
    scored.sort((a, b) => (tokens.length ? b.score - a.score : 0) || cmp(a.p, b.p));
    let list = scored.map((x) => x.p);
    if (view === 'recent') list = list.slice(0, 50);
    return list;
  }

  function countViews(lib) {
    const counts = { all: 0, favorites: 0, recent: 0, uncategorized: 0, trash: 0, cat: {}, tag: {} };
    lib.categories.forEach((c) => (counts.cat[c.id] = 0));
    for (const p of lib.prompts) {
      if (p.deletedAt) {
        counts.trash++;
        continue;
      }
      counts.all++;
      if (p.favorite) counts.favorites++;
      if (p.lastUsedAt) counts.recent++;
      if (!p.categoryId) counts.uncategorized++;
      else if (p.categoryId in counts.cat) counts.cat[p.categoryId]++;
    }
    counts.recent = Math.min(counts.recent, 50);
    return counts;
  }

  /** All tags used by non-deleted prompts: [{ name, count }] sorted by name. */
  function allTags(lib) {
    const map = new Map();
    for (const p of lib.prompts) {
      if (p.deletedAt) continue;
      for (const t of p.tags) {
        const k = t.toLowerCase();
        const e = map.get(k);
        if (e) e.count++;
        else map.set(k, { name: t, count: 1 });
      }
    }
    return [...map.values()].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
  }

  function renameTag(lib, from, to) {
    const f = from.toLowerCase();
    const n = normalizeTag(to);
    if (!n) return 0;
    let changed = 0;
    for (const p of lib.prompts) {
      if (!p.tags.some((x) => x.toLowerCase() === f)) continue;
      p.tags = uniqueTags(p.tags.map((x) => (x.toLowerCase() === f ? n : x)));
      changed++;
    }
    return changed;
  }

  function removeTag(lib, tag) {
    const f = tag.toLowerCase();
    let changed = 0;
    for (const p of lib.prompts) {
      const next = p.tags.filter((x) => x.toLowerCase() !== f);
      if (next.length !== p.tags.length) {
        p.tags = next;
        changed++;
      }
    }
    return changed;
  }

  /* ---------- display helpers ---------- */

  function firstLine(text) {
    const line = str(text).split('\n').find((l) => l.trim());
    return line ? line.trim() : '';
  }

  function displayTitle(p) {
    const t = p.title.trim();
    if (t) return t;
    const l = firstLine(p.content);
    return l ? (l.length > 80 ? l.slice(0, 80) + '…' : l) : 'New Prompt';
  }

  function snippet(p) {
    let body = p.content;
    if (!p.title.trim()) {
      const lines = body.split('\n');
      const i = lines.findIndex((l) => l.trim());
      body = i >= 0 ? lines.slice(i + 1).join('\n') : '';
    }
    const s = body.replace(/\s+/g, ' ').trim();
    return s.length > 140 ? s.slice(0, 140) + '…' : s;
  }

  /* ---------- Markdown export ---------- */

  const HEADING_RE = /^#{1,6}\s/;
  const FRONT_MATTER_RE = /^---[ \t]*\n/;

  /**
   * The prompt as a Markdown document: "# Title", a blank line, then the prompt text.
   * No heading is added when the prompt has no title (its first line already acts as one),
   * when the text starts with its own heading, or when it starts with YAML front matter
   * (as in a SKILL.md), which must stay on the first line.
   */
  function toMarkdown(p, text) {
    const body = str(text === undefined ? p.content : text)
      .replace(/\r\n?/g, '\n')
      .replace(/^\s*\n/, '')
      .replace(/\s+$/, '');
    const title = str(p.title).trim().replace(/\s+/g, ' ');
    if (!title || HEADING_RE.test(firstLine(body)) || FRONT_MATTER_RE.test(body)) return body + '\n';
    return body ? `# ${title}\n\n${body}\n` : `# ${title}\n`;
  }

  const RESERVED_NAME_RE = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

  /** A file name that is safe on Windows, built from the prompt's title, ending in .md. */
  function markdownFileName(p) {
    let name = (str(p.title).trim() || firstLine(p.content).replace(/^#+\s*/, ''))
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (name.length > 80) name = name.slice(0, 80).trim();
    name = name.replace(/[. ]+$/, '');
    if (!name) name = 'Prompt';
    if (RESERVED_NAME_RE.test(name)) name += ' prompt';
    return name + '.md';
  }

  function textStats(text) {
    const s = str(text);
    const words = (s.trim().match(/\S+/g) || []).length;
    return { chars: s.length, words, tokens: Math.ceil(s.length / 4) };
  }

  function startOfDay(t) {
    const d = new Date(t);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }

  /** Apple Notes–style relative date: time today, "Yesterday", weekday, or date. */
  function formatDate(ts, now) {
    if (!ts) return '';
    const n = typeof now === 'number' ? now : Date.now();
    const days = Math.round((startOfDay(n) - startOfDay(ts)) / DAY);
    const d = new Date(ts);
    if (days <= 0) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (days === 1) return 'Yesterday';
    if (days < 7) return d.toLocaleDateString([], { weekday: 'long' });
    return d.toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });
  }

  /* ---------- import / merge ---------- */

  /**
   * Merges an imported library into `base` without mutating either.
   * Categories match by id, then by name. Prompts with an existing id are
   * replaced only if the imported copy was edited more recently.
   */
  function mergeLibraries(base, incoming) {
    const lib = JSON.parse(JSON.stringify(base));
    const inc = normalizeLibrary(incoming);
    const catMap = new Map();
    let categoriesAdded = 0;
    for (const c of inc.categories) {
      let target = lib.categories.find((x) => x.id === c.id);
      if (!target) target = lib.categories.find((x) => x.name.toLowerCase() === c.name.toLowerCase());
      if (!target) {
        target = Object.assign({}, c);
        lib.categories.push(target);
        categoriesAdded++;
      }
      catMap.set(c.id, target.id);
    }
    let added = 0;
    let updated = 0;
    for (const p of inc.prompts) {
      const copy = Object.assign({}, p, { categoryId: p.categoryId ? catMap.get(p.categoryId) || null : null });
      const i = lib.prompts.findIndex((x) => x.id === p.id);
      if (i === -1) {
        lib.prompts.push(copy);
        added++;
      } else if (p.updatedAt > lib.prompts[i].updatedAt) {
        lib.prompts[i] = copy;
        updated++;
      }
    }
    return { lib, added, updated, categoriesAdded };
  }

  /* ---------- first run ---------- */

  function createDefaultLibrary(now) {
    const t = typeof now === 'number' ? now : Date.now();
    const cats = {
      skills: { id: uid(), name: 'Skills', color: 'purple' },
      instructions: { id: uid(), name: 'Instructions', color: 'blue' },
      writing: { id: uid(), name: 'Writing', color: 'orange' },
      coding: { id: uid(), name: 'Coding', color: 'green' }
    };
    const prompts = [
      {
        title: 'Welcome to Prompt Vault',
        favorite: true,
        tags: ['tips'],
        content:
          'Prompt Vault keeps all your chatbot prompts in one place.\n\n' +
          '• Press Ctrl+N to write a new prompt, Ctrl+F to search.\n' +
          '• Click Copy (or press Ctrl+Enter) to put a prompt on your clipboard, then paste it into ChatGPT, Claude, Gemini or any chatbot.\n' +
          '• Write {{blanks}} like {{this}} and Prompt Vault asks you to fill them in each time you copy.\n' +
          '• Press Ctrl+Shift+Space from anywhere in Windows to open Prompt Vault instantly.\n' +
          '• Drag prompts onto a category in the sidebar to file them. Right-click for more options.\n\n' +
          'You can delete this prompt whenever you like.'
      },
      {
        title: 'Explain it simply',
        categoryId: cats.instructions.id,
        tags: ['learning'],
        content:
          'Explain {{topic}} to me like I am a smart beginner.\n\n' +
          '- Start with a one-sentence summary.\n' +
          '- Use one everyday analogy.\n' +
          '- Then go one level deeper, with a short example.\n' +
          '- End with the three things I should remember.'
      },
      {
        title: 'Senior code reviewer',
        categoryId: cats.coding.id,
        tags: ['review'],
        content:
          'You are a senior {{language}} engineer reviewing a pull request.\n\n' +
          'Review the code below for bugs, security problems and readability. ' +
          'List the most serious issues first. For each one, quote the line, explain the problem in one sentence and show the fix.\n\n' +
          '```\n{{code}}\n```'
      },
      {
        title: 'Rewrite in my voice',
        categoryId: cats.writing.id,
        tags: ['editing'],
        content:
          'Rewrite the text below so it sounds {{tone}}. Keep my meaning and any facts exactly the same, ' +
          'keep it about the same length, and do not add new claims.\n\n{{text}}'
      },
      {
        title: 'Brainstorm partner skill',
        categoryId: cats.skills.id,
        tags: ['thinking'],
        content:
          'For this conversation, act as my brainstorming partner.\n\n' +
          'Rules:\n' +
          '1. Ask me one question at a time.\n' +
          '2. Build on my answers instead of changing the subject.\n' +
          '3. When I say "summarize", give me the best ideas so far as a short list.\n\n' +
          'The topic is: {{topic}}'
      }
    ];
    return normalizeLibrary(
      {
        categories: Object.values(cats),
        prompts: prompts.map((p, i) => Object.assign({ id: uid(), createdAt: t - i * 60000, updatedAt: t - i * 60000 }, p)),
        settings: DEFAULT_SETTINGS
      },
      t
    );
  }

  return {
    SCHEMA_VERSION,
    TRASH_DAYS,
    COLORS,
    THEMES,
    SORTS,
    DEFAULT_HOTKEY,
    DEFAULT_SETTINGS,
    uid,
    extractVariables,
    fillVariables,
    normalizeTag,
    uniqueTags,
    newPrompt,
    normalizePrompt,
    normalizeCategory,
    normalizeSettings,
    normalizeLibrary,
    purgeTrash,
    daysLeftInTrash,
    isEmptyPrompt,
    categoryName,
    matchScore,
    getVisiblePrompts,
    countViews,
    allTags,
    renameTag,
    removeTag,
    displayTitle,
    snippet,
    toMarkdown,
    markdownFileName,
    textStats,
    formatDate,
    mergeLibraries,
    createDefaultLibrary
  };
});
