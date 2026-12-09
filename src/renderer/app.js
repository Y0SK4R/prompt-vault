/* Prompt Vault — renderer */
(function () {
  'use strict';

  const PV = window.PV;
  const I = window.ICONS;
  const api = window.api || createBrowserMock();

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const els = {
    sidebar: $('#sidebar-content'),
    list: $('#list'),
    listHeader: $('#list-header'),
    detail: $('#detail'),
    search: $('#search'),
    searchClear: $('#search-clear'),
    sortBtn: $('#sort-btn'),
    newBtn: $('#new-btn'),
    settingsBtn: $('#settings-btn'),
    newCategoryBtn: $('#new-category-btn'),
    overlay: $('#overlay-root')
  };

  const state = {
    lib: null,
    view: 'all',
    query: '',
    selectedId: null,
    info: {},
    hotkeyOk: true,
    varValues: new Map(),
    menu: null,
    sheet: null,
    dragId: null,
    lastClosedAnchor: null,
    lastClosedAt: 0
  };

  const HOTKEYS = [
    { value: 'CommandOrControl+Shift+Space', label: 'Ctrl + Shift + Space' },
    { value: 'CommandOrControl+Alt+Space', label: 'Ctrl + Alt + Space' },
    { value: 'CommandOrControl+Shift+P', label: 'Ctrl + Shift + P' },
    { value: 'CommandOrControl+Alt+P', label: 'Ctrl + Alt + P' },
    { value: '', label: 'Off' }
  ];

  const SORT_LABELS = { updated: 'Date Edited', created: 'Date Created', title: 'Title', used: 'Most Used' };

  /* ============================================================
     Helpers
     ============================================================ */

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function plural(n, word, pluralWord) {
    return `${n.toLocaleString()} ${n === 1 ? word : pluralWord || word + 's'}`;
  }

  function settings() {
    return state.lib.settings;
  }

  function findPrompt(id) {
    return id ? state.lib.prompts.find((p) => p.id === id) || null : null;
  }

  function findCategory(id) {
    return id ? state.lib.categories.find((c) => c.id === id) || null : null;
  }

  function selected() {
    return findPrompt(state.selectedId);
  }

  function visible() {
    return PV.getVisiblePrompts(state.lib, { view: state.view, query: state.query, sort: settings().sort });
  }

  function viewTitle(view) {
    if (view === 'all') return 'All Prompts';
    if (view === 'favorites') return 'Favorites';
    if (view === 'recent') return 'Recently Used';
    if (view === 'uncategorized') return 'Uncategorized';
    if (view === 'trash') return 'Recently Deleted';
    if (view.startsWith('cat:')) {
      const c = findCategory(view.slice(4));
      return c ? c.name : 'Category';
    }
    if (view.startsWith('tag:')) return '#' + view.slice(4);
    return 'Prompts';
  }

  function isEditable(el) {
    return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
  }

  /* ============================================================
     Saving
     ============================================================ */

  let saveTimer = null;
  let dirty = false;

  function scheduleSave() {
    dirty = true;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flush, 350);
  }

  async function flush() {
    clearTimeout(saveTimer);
    if (!dirty) return;
    dirty = false;
    try {
      await api.save(state.lib);
    } catch (err) {
      dirty = true;
      console.error(err);
      hud('Couldn’t save your changes', 'warn');
    }
  }

  function flushSync() {
    if (!dirty) return;
    clearTimeout(saveTimer);
    try {
      if (api.saveSync(state.lib) !== false) dirty = false;
    } catch (err) {
      console.error(err);
    }
  }

  window.addEventListener('beforeunload', flushSync);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush();
  });

  function touch(p) {
    p.updatedAt = Date.now();
    scheduleSave();
  }

  /* ============================================================
     Selection
     ============================================================ */

  /** Changes the selection; throws away the previously selected prompt if it was left empty. */
  function changeSelection(id) {
    const prev = selected();
    state.selectedId = id;
    if (prev && prev.id !== id && !prev.deletedAt && PV.isEmptyPrompt(prev)) {
      state.lib.prompts = state.lib.prompts.filter((p) => p !== prev);
      scheduleSave();
      renderSidebar();
      return true;
    }
    return false;
  }

  function ensureSelection() {
    const list = visible();
    if (!list.some((p) => p.id === state.selectedId)) {
      changeSelection(list.length ? list[0].id : null);
      return true;
    }
    return false;
  }

  function select(id) {
    if (id === state.selectedId) return;
    // Update the existing rows in place (re-rendering would break dragging and double-clicks).
    if (changeSelection(id)) renderList();
    else
      $$('.row', els.list).forEach((r) => {
        const on = r.dataset.id === id;
        r.classList.toggle('selected', on);
        r.setAttribute('aria-selected', String(on));
      });
    renderDetail();
  }

  function moveSelection(delta) {
    const list = visible();
    if (!list.length) return;
    let i = list.findIndex((p) => p.id === state.selectedId);
    i = i === -1 ? 0 : Math.min(list.length - 1, Math.max(0, i + delta));
    select(list[i].id);
    const row = els.list.querySelector(`.row[data-id="${CSS.escape(list[i].id)}"]`);
    if (row) row.scrollIntoView({ block: 'nearest' });
  }

  function setView(view) {
    closeMenu();
    state.view = view;
    ensureSelection();
    renderAll();
    els.list.scrollTop = 0;
  }

  /* ============================================================
     Rendering
     ============================================================ */

  function renderAll() {
    renderSidebar();
    renderList();
    renderDetail();
  }

  function sideItem(view, iconHtml, label, count, extra) {
    const o = extra || {};
    return `<button class="side-item${state.view === view ? ' selected' : ''}" data-view="${esc(view)}"${
      o.drop ? ` data-drop="${esc(view)}"` : ''
    }${o.ctx ? ` data-ctx="${o.ctx}" data-ctx-id="${esc(o.ctxId)}"` : ''} title="${esc(label)}">${iconHtml}<span class="label">${esc(
      label
    )}</span><span class="count">${count ? count.toLocaleString() : ''}</span></button>`;
  }

  function renderSidebar() {
    const lib = state.lib;
    const c = PV.countViews(lib);
    const tags = PV.allTags(lib);

    let html = '<div class="side-section">';
    html += sideItem('all', I.list, 'All Prompts', c.all);
    html += sideItem('favorites', I.star, 'Favorites', c.favorites, { drop: true });
    html += sideItem('recent', I.clock, 'Recently Used', c.recent);
    html += sideItem('uncategorized', I.tray, 'Uncategorized', c.uncategorized, { drop: true });
    html += '</div>';

    html += `<div class="side-section"><div class="side-heading"><span>Categories</span><button data-action="new-category" title="New Category" aria-label="New category">${I.plus}</button></div>`;
    if (!lib.categories.length) html += '<div class="side-empty">No categories yet</div>';
    lib.categories.forEach((cat) => {
      html += sideItem(`cat:${cat.id}`, `<span class="dot c-${cat.color}"></span>`, cat.name, c.cat[cat.id], {
        drop: true,
        ctx: 'category',
        ctxId: cat.id
      });
    });
    html += '</div>';

    if (tags.length) {
      html += '<div class="side-section"><div class="side-heading"><span>Tags</span></div>';
      tags.forEach((t) => {
        html += sideItem(`tag:${t.name}`, '<span class="hash">#</span>', t.name, t.count, { drop: true, ctx: 'tag', ctxId: t.name });
      });
      html += '</div>';
    }

    html += '<div class="side-section">';
    html += sideItem('trash', I.trash, 'Recently Deleted', c.trash, { drop: true });
    html += '</div>';

    els.sidebar.innerHTML = html;
  }

  function dateFor(p) {
    if (state.view === 'recent') return p.lastUsedAt;
    if (state.view === 'trash') return p.deletedAt;
    if (settings().sort === 'created') return p.createdAt;
    return p.updatedAt;
  }

  function rowHtml(p) {
    const sel = p.id === state.selectedId;
    const cat = findCategory(p.categoryId);
    const showCat = cat && state.view !== `cat:${cat.id}`;
    const meta = [];
    if (showCat) meta.push(`<span class="cat"><span class="dot c-${cat.color}"></span>${esc(cat.name)}</span>`);
    if (p.tags.length) meta.push(`<span class="tg">${p.tags.map((t) => '#' + esc(t)).join('  ')}</span>`);
    return `<div class="row${sel ? ' selected' : ''}" data-id="${esc(p.id)}" draggable="true" role="option" aria-selected="${sel}">
      <div class="row-title">${p.favorite ? `<span class="fav">${I.starFill}</span>` : ''}<span class="t">${esc(PV.displayTitle(p))}</span></div>
      <div class="row-sub"><span class="date">${esc(PV.formatDate(dateFor(p)))}</span><span class="snip">${esc(
        PV.snippet(p) || 'No additional text'
      )}</span></div>
      ${meta.length ? `<div class="row-meta">${meta.join('')}</div>` : ''}
    </div>`;
  }

  function emptyListHtml() {
    let title = 'No Prompts';
    let text = 'Press <kbd>Ctrl</kbd> <kbd>N</kbd> to write one.';
    if (state.query) {
      title = 'No Results';
      text = `Nothing matches “${esc(state.query)}”.`;
    } else if (state.view === 'trash') {
      title = 'Nothing Here';
      text = `Deleted prompts stay here for ${PV.TRASH_DAYS} days.`;
    } else if (state.view === 'favorites') {
      title = 'No Favorites';
      text = 'Click the star on a prompt to keep it here.';
    } else if (state.view === 'recent') {
      title = 'Nothing Copied Yet';
      text = 'Prompts you copy will show up here.';
    } else if (state.view.startsWith('tag:')) {
      title = 'No Prompts';
      text = 'No prompts have this tag any more.';
    }
    return `<div class="list-empty"><strong>${title}</strong><span>${text}</span></div>`;
  }

  function renderList() {
    const list = visible();
    const fixedOrder = state.view === 'recent' || state.view === 'trash';
    els.sortBtn.disabled = fixedOrder;
    els.sortBtn.title = fixedOrder ? 'Sort' : `Sort: ${SORT_LABELS[settings().sort]}`;

    let sub = state.query ? plural(list.length, 'result') : plural(list.length, 'prompt');
    let action = '';
    if (state.view === 'trash' && list.length && !state.query) {
      action = '<button class="btn" data-action="empty-trash">Empty</button>';
      sub = '';
    }
    els.listHeader.innerHTML = `<h1>${esc(viewTitle(state.view))}</h1>${action || `<span class="sub">${sub}</span>`}`;
    els.list.innerHTML = list.length ? list.map(rowHtml).join('') : emptyListHtml();
  }

  function longDate(ts) {
    return new Date(ts).toLocaleString([], { dateStyle: 'long', timeStyle: 'short' });
  }

  function metaText(p) {
    if (p.deletedAt) return `Deleted ${longDate(p.deletedAt)}`;
    let s = `Edited ${longDate(p.updatedAt)}`;
    if (p.useCount) s += ` · Copied ${p.useCount === 1 ? 'once' : p.useCount.toLocaleString() + ' times'}`;
    return s;
  }

  function catPickerHtml(p) {
    const cat = findCategory(p.categoryId);
    const inner = cat
      ? `<span class="dot c-${cat.color}"></span><span class="name">${esc(cat.name)}</span>`
      : `<span class="dot"></span><span class="name muted">No Category</span>`;
    return `<button class="cat-picker" data-action="pick-category" title="Category">${inner}${I.chevronDown}</button>`;
  }

  function renderDetail() {
    const p = selected();
    if (!p) {
      const none = state.view === 'trash';
      els.detail.innerHTML = `<div class="toolbar drag detail-toolbar"></div>
        <div class="detail-empty"><strong>No Prompt Selected</strong>
        <span>${none ? 'Pick a deleted prompt to restore it.' : 'Pick a prompt on the left, or write a new one.'}</span>
        ${none ? '' : `<button class="btn btn-primary btn-pill" data-action="new">${I.compose}New Prompt</button>`}</div>`;
      return;
    }
    const trash = !!p.deletedAt;
    const toolbarRight = trash
      ? `<button class="btn" data-action="restore">${I.restore}Restore</button>
         <button class="btn btn-danger" data-action="delete-forever">Delete</button>`
      : `<button class="icon-btn${p.favorite ? ' on' : ''}" data-action="toggle-fav" title="${
          p.favorite ? 'Remove from Favorites' : 'Add to Favorites'
        }" aria-pressed="${p.favorite}">${p.favorite ? I.starFill : I.star}</button>
         <button class="icon-btn" data-action="export-md" title="Export as Markdown (Ctrl+E)" aria-label="Export as Markdown">${I.exportDoc}</button>
         <button class="icon-btn" data-action="more" title="More" aria-label="More actions">${I.ellipsis}</button>
         <button class="btn btn-primary btn-pill" data-action="copy" title="Copy prompt (Ctrl+Enter)">${I.copy}Copy</button>`;

    const days = PV.daysLeftInTrash(p);
    els.detail.innerHTML = `
      <div class="toolbar drag detail-toolbar">
        ${trash ? '' : catPickerHtml(p)}
        <div class="spacer"></div>
        ${toolbarRight}
      </div>
      <div class="detail-body">
        ${
          trash
            ? `<div class="trash-banner">${I.trash}<span class="grow">This prompt will be deleted for good in ${plural(
                days,
                'day'
              )}. Restore it to edit it.</span></div>`
            : ''
        }
        <div class="meta" id="meta">${esc(metaText(p))}</div>
        <input class="title-input" id="title-input" placeholder="Title" aria-label="Title" ${trash ? 'readonly' : ''} />
        <div class="tags-editor" id="tags-editor"></div>
        <textarea class="content-input" id="content-input" aria-label="Prompt" spellcheck="true" ${trash ? 'readonly' : ''}
          placeholder="Write your prompt here…&#10;&#10;Tip: type {{something}} to add a blank you fill in each time you copy."></textarea>
        <div class="detail-footer"><div class="vars" id="vars"></div><div class="stats" id="stats"></div></div>
      </div>`;

    const title = $('#title-input');
    const content = $('#content-input');
    title.value = p.title;
    content.value = p.content;
    renderTags(p);
    renderFooter(p);

    if (trash) return;

    title.addEventListener('input', () => {
      p.title = title.value;
      touch(p);
      renderList();
    });
    title.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
        e.preventDefault();
        content.focus();
        content.setSelectionRange(0, 0);
      }
    });
    content.addEventListener('input', () => {
      p.content = content.value;
      touch(p);
      renderList();
      renderFooter(p);
    });
    content.addEventListener('keydown', (e) => {
      if (e.key === 'Tab' && !e.shiftKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        document.execCommand('insertText', false, '\t');
      }
    });
  }

  function renderTags(p) {
    const box = $('#tags-editor');
    if (!box) return;
    const trash = !!p.deletedAt;
    box.innerHTML =
      p.tags
        .map((t) =>
          trash
            ? `<span class="chip static">#${esc(t)}</span>`
            : `<span class="chip">#${esc(t)}<button data-action="remove-tag" data-tag="${esc(t)}" title="Remove tag" aria-label="Remove tag ${esc(
                t
              )}">${I.plus.replace('<path', '<path transform="rotate(45 12 12)"')}</button></span>`
        )
        .join('') + (trash ? '' : `<input class="tag-input" id="tag-input" placeholder="${p.tags.length ? 'Add tag' : 'Add tags…'}" aria-label="Add tag" spellcheck="false" />`);

    if (trash) return;
    const input = $('#tag-input');
    const commit = () => {
      const parts = input.value.split(',').map(PV.normalizeTag).filter(Boolean);
      if (!parts.length) {
        input.value = '';
        return false;
      }
      p.tags = PV.uniqueTags(p.tags.concat(parts));
      input.value = '';
      touch(p);
      renderTags(p);
      renderSidebar();
      renderList();
      return true;
    };
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ',') {
        e.preventDefault();
        if (commit()) $('#tag-input').focus();
      } else if (e.key === 'Backspace' && !input.value && p.tags.length) {
        e.preventDefault();
        p.tags = p.tags.slice(0, -1);
        touch(p);
        renderTags(p);
        renderSidebar();
        renderList();
        $('#tag-input').focus();
      } else if (e.key === 'Escape') {
        input.value = '';
        input.blur();
      }
    });
    input.addEventListener('blur', () => {
      if (input.value.trim()) commit();
    });
    box.onclick = (e) => {
      if (e.target === box) input.focus();
    };
  }

  function renderFooter(p) {
    const vars = PV.extractVariables(p.content);
    const s = PV.textStats(p.content);
    const varsEl = $('#vars');
    const statsEl = $('#stats');
    if (!varsEl || !statsEl) return;
    varsEl.innerHTML = vars.length
      ? `${I.braces}${vars
          .slice(0, 8)
          .map((v) => `<span class="var-chip">${esc(v)}</span>`)
          .join('')}${vars.length > 8 ? `<span>+${vars.length - 8}</span>` : ''}`
      : '';
    varsEl.title = vars.length ? 'Blanks you’ll fill in when you copy' : '';
    statsEl.textContent = `${plural(s.words, 'word')} · ${plural(s.chars, 'character')} · ~${plural(s.tokens, 'token')}`;
  }

  function updateMeta(p) {
    const m = $('#meta');
    if (m && selected() === p) m.textContent = metaText(p);
  }

  /* ============================================================
     Actions on prompts
     ============================================================ */

  function createPrompt() {
    closeMenu();
    if (state.sheet) return;
    if (state.view === 'trash' || state.view === 'recent') state.view = 'all';
    const fields = {};
    if (state.view.startsWith('cat:')) fields.categoryId = state.view.slice(4);
    if (state.view.startsWith('tag:')) fields.tags = [state.view.slice(4)];
    if (state.view === 'favorites') fields.favorite = true;
    state.query = '';
    els.search.value = '';
    els.searchClear.hidden = true;
    const p = PV.newPrompt(fields);
    state.lib.prompts.unshift(p);
    changeSelection(p.id);
    scheduleSave();
    renderAll();
    els.list.scrollTop = 0;
    const t = $('#title-input');
    if (t) t.focus();
  }

  function duplicatePrompt(p) {
    if (!p || p.deletedAt) return;
    const now = Date.now();
    const copy = PV.newPrompt(
      {
        title: p.title.trim() ? `${p.title} copy` : '',
        content: p.content,
        categoryId: p.categoryId,
        tags: p.tags.slice(),
        favorite: p.favorite
      },
      now
    );
    if (PV.isEmptyPrompt(copy)) return;
    const i = state.lib.prompts.indexOf(p);
    state.lib.prompts.splice(i + 1, 0, copy);
    changeSelection(copy.id);
    scheduleSave();
    ensureSelection();
    renderAll();
    hud('Duplicated');
  }

  function neighbourAfterRemoving(p) {
    const list = visible();
    const i = list.findIndex((x) => x.id === p.id);
    if (i === -1) return state.selectedId;
    const next = list[i + 1] || list[i - 1];
    return next ? next.id : null;
  }

  function trashPrompt(p) {
    if (!p || p.deletedAt) return;
    const nextId = state.selectedId === p.id ? neighbourAfterRemoving(p) : state.selectedId;
    if (PV.isEmptyPrompt(p)) {
      state.lib.prompts = state.lib.prompts.filter((x) => x !== p);
      state.selectedId = nextId;
      scheduleSave();
      renderAll();
      return;
    }
    p.deletedAt = Date.now();
    state.selectedId = nextId;
    scheduleSave();
    ensureSelection();
    renderAll();
    hud('Moved to Recently Deleted', 'trash');
  }

  function restorePrompt(p) {
    if (!p || !p.deletedAt) return;
    const nextId = state.view === 'trash' ? neighbourAfterRemoving(p) : p.id;
    p.deletedAt = null;
    state.selectedId = nextId;
    scheduleSave();
    ensureSelection();
    renderAll();
    hud('Restored');
  }

  async function deleteForever(p) {
    if (!p) return;
    const ok = await confirmSheet({
      title: `Delete “${PV.displayTitle(p)}” for good?`,
      message: 'You can’t undo this.',
      confirm: 'Delete',
      danger: true
    });
    if (!ok) return;
    const nextId = neighbourAfterRemoving(p);
    state.lib.prompts = state.lib.prompts.filter((x) => x !== p);
    state.selectedId = nextId;
    scheduleSave();
    ensureSelection();
    renderAll();
  }

  async function emptyTrash() {
    const n = state.lib.prompts.filter((p) => p.deletedAt).length;
    if (!n) return;
    const ok = await confirmSheet({
      title: `Delete ${plural(n, 'prompt')} for good?`,
      message: 'Everything in Recently Deleted will be removed. You can’t undo this.',
      confirm: 'Empty',
      danger: true
    });
    if (!ok) return;
    state.lib.prompts = state.lib.prompts.filter((p) => !p.deletedAt);
    scheduleSave();
    ensureSelection();
    renderAll();
  }

  function toggleFavorite(p) {
    if (!p || p.deletedAt) return;
    p.favorite = !p.favorite;
    scheduleSave();
    ensureSelection();
    renderAll();
  }

  function setCategory(p, categoryId) {
    if (!p) return;
    if (p.categoryId === categoryId) return;
    p.categoryId = categoryId;
    touch(p);
    ensureSelection();
    renderAll();
  }

  function removeTagFromPrompt(p, tag) {
    const before = p.tags.length;
    p.tags = p.tags.filter((t) => t.toLowerCase() !== tag.toLowerCase());
    if (p.tags.length === before) return;
    touch(p);
    renderTags(p);
    renderSidebar();
    if (state.view.startsWith('tag:') && ensureSelection()) renderDetail();
    renderList();
  }

  /* ---------- copying ---------- */

  async function copyPrompt(p, raw) {
    if (!p || p.deletedAt) return;
    if (!p.content.trim()) {
      hud('This prompt is empty', 'warn');
      return;
    }
    const vars = PV.extractVariables(p.content);
    if (vars.length && !raw) {
      const values = await fillSheet(p, vars);
      if (!values) return;
      state.varValues.set(p.id, values);
      await finishCopy(p, PV.fillVariables(p.content, values));
    } else {
      await finishCopy(p, p.content);
    }
  }

  /** Saves the prompt as a .md file. Blanks are filled in first, like copying, unless raw. */
  async function exportMarkdown(p, raw) {
    if (!p || p.deletedAt) return;
    if (!p.title.trim() && !p.content.trim()) {
      hud('This prompt is empty', 'warn');
      return;
    }
    let text = p.content;
    const vars = PV.extractVariables(p.content);
    if (vars.length && !raw) {
      const values = await fillSheet(p, vars, 'export');
      if (!values) return;
      state.varValues.set(p.id, values);
      text = PV.fillVariables(p.content, values);
    }
    let res;
    try {
      res = await api.exportMarkdown(PV.markdownFileName(p), PV.toMarkdown(p, text));
    } catch (err) {
      console.error(err);
      res = { ok: false, error: err && err.message };
    }
    if (!res) return; // the save dialog was cancelled
    if (res.ok) hud('Saved ' + res.name);
    else await alertSheet('Couldn’t save the file', res.error || 'The Markdown file could not be written.');
  }

  async function finishCopy(p, text) {
    try {
      await api.copy(text);
    } catch (err) {
      console.error(err);
      hud('Couldn’t copy', 'warn');
      return;
    }
    p.useCount += 1;
    p.lastUsedAt = Date.now();
    scheduleSave();
    renderSidebar();
    renderList();
    updateMeta(p);
    hud('Copied to Clipboard');
  }

  function previewHtml(content, values) {
    const re = /\{\{\s*([^{}\n]+?)\s*\}\}/g;
    let out = '';
    let last = 0;
    let m;
    while ((m = re.exec(content)) !== null) {
      out += esc(content.slice(last, m.index));
      const v = values[m[1].trim()];
      out += v ? `<span class="filled">${esc(v)}</span>` : `<mark>${esc(m[0])}</mark>`;
      last = m.index + m[0].length;
    }
    return out + esc(content.slice(last));
  }

  function autosize(t) {
    t.style.height = 'auto';
    t.style.height = Math.min(t.scrollHeight + 2, 160) + 'px';
  }

  /** verb: 'copy' or 'export', which sets the confirm button. */
  function fillSheet(p, vars, verb = 'copy') {
    const saved = state.varValues.get(p.id) || {};
    const html = `
      <h2>Fill in the blanks</h2>
      <p>“${esc(PV.displayTitle(p))}” has ${plural(vars.length, 'blank')}. Anything you leave empty stays as it is.</p>
      ${vars
        .map(
          (v, i) => `<label class="field var-field"><span><code>{{${esc(v)}}}</code></span>
          <textarea class="text-field" rows="1" data-var="${i}" spellcheck="true"></textarea></label>`
        )
        .join('')}
      <div class="preview" id="fill-preview" aria-label="Preview"></div>`;

    return openSheet({
      html,
      wide: true,
      actions: [
        { label: 'Cancel', value: null },
        verb === 'export'
          ? { label: 'Export', value: 'copy', primary: true, icon: I.exportDoc }
          : { label: 'Copy', value: 'copy', primary: true, icon: I.copy }
      ],
      onMount(sheet, submit) {
        const fields = $$('textarea[data-var]', sheet);
        const preview = $('#fill-preview', sheet);
        const read = () => {
          const values = {};
          fields.forEach((f) => {
            values[vars[Number(f.dataset.var)]] = f.value;
          });
          return values;
        };
        const update = () => {
          preview.innerHTML = previewHtml(p.content, read());
        };
        fields.forEach((f, i) => {
          f.value = saved[vars[i]] || '';
          autosize(f);
          f.addEventListener('input', () => {
            autosize(f);
            update();
          });
          f.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              if (e.ctrlKey || e.metaKey || i === fields.length - 1) submit('copy');
              else fields[i + 1].focus();
            }
          });
        });
        update();
        if (fields[0]) {
          fields[0].focus();
          fields[0].select();
        }
        return read;
      }
    }).then((res) => (res && res.value === 'copy' ? res.data : null));
  }

  /* ============================================================
     Categories & tags
     ============================================================ */

  function categorySheet(existing) {
    const color = existing ? existing.color : PV.COLORS[state.lib.categories.length % PV.COLORS.length];
    const html = `
      <h2>${existing ? 'Edit Category' : 'New Category'}</h2>
      <label class="field"><span>Name</span><input class="text-field" id="cat-name" maxlength="60" placeholder="e.g. Coding, Marketing, Skills" spellcheck="false" /></label>
      <div class="field"><span>Color</span><div class="color-row" id="cat-colors">${PV.COLORS.map(
        (c) => `<button class="color-btn c-${c}${c === color ? ' selected' : ''}" data-color="${c}" title="${c}" aria-label="${c}"></button>`
      ).join('')}</div></div>
      <p class="field-error" id="cat-error" hidden></p>`;
    return openSheet({
      html,
      actions: [
        { label: 'Cancel', value: null },
        { label: existing ? 'Save' : 'Create', value: 'ok', primary: true }
      ],
      onMount(sheet) {
        const input = $('#cat-name', sheet);
        input.value = existing ? existing.name : '';
        let picked = color;
        $('#cat-colors', sheet).addEventListener('click', (e) => {
          const b = e.target.closest('[data-color]');
          if (!b) return;
          e.preventDefault();
          picked = b.dataset.color;
          $$('.color-btn', sheet).forEach((x) => x.classList.toggle('selected', x === b));
        });
        input.focus();
        input.select();
        return () => ({ name: input.value.trim(), color: picked });
      },
      validate(value, data, sheet) {
        if (value !== 'ok') return true;
        const err = $('#cat-error', sheet);
        let msg = '';
        if (!data.name) msg = 'Give the category a name.';
        else if (state.lib.categories.some((c) => c !== existing && c.name.toLowerCase() === data.name.toLowerCase()))
          msg = 'You already have a category with that name.';
        err.textContent = msg;
        err.hidden = !msg;
        if (msg) $('#cat-name', sheet).focus();
        return !msg;
      }
    }).then((res) => (res && res.value === 'ok' ? res.data : null));
  }

  async function newCategory(assignTo) {
    closeMenu();
    const data = await categorySheet(null);
    if (!data) return null;
    const cat = PV.normalizeCategory({ id: PV.uid(), name: data.name, color: data.color });
    state.lib.categories.push(cat);
    scheduleSave();
    if (assignTo) setCategory(assignTo, cat.id);
    else renderAll();
    return cat;
  }

  async function editCategory(cat) {
    const data = await categorySheet(cat);
    if (!data) return;
    cat.name = data.name;
    cat.color = data.color;
    scheduleSave();
    renderAll();
  }

  async function deleteCategory(cat) {
    const n = state.lib.prompts.filter((p) => p.categoryId === cat.id).length;
    const ok = await confirmSheet({
      title: `Delete the “${cat.name}” category?`,
      message: n
        ? `${plural(n, 'prompt')} in it won’t be deleted. ${n === 1 ? 'It moves' : 'They move'} to Uncategorized.`
        : 'There are no prompts in it.',
      confirm: 'Delete Category',
      danger: true
    });
    if (!ok) return;
    state.lib.prompts.forEach((p) => {
      if (p.categoryId === cat.id) p.categoryId = null;
    });
    state.lib.categories = state.lib.categories.filter((c) => c !== cat);
    if (state.view === `cat:${cat.id}`) state.view = 'all';
    scheduleSave();
    ensureSelection();
    renderAll();
  }

  async function renameTagFlow(tag) {
    const res = await openSheet({
      html: `<h2>Rename Tag</h2><p>Renames #${esc(tag)} on every prompt that uses it.</p>
        <label class="field"><span>New name</span><input class="text-field" id="tag-name" maxlength="40" spellcheck="false" /></label>`,
      actions: [
        { label: 'Cancel', value: null },
        { label: 'Rename', value: 'ok', primary: true }
      ],
      onMount(sheet) {
        const input = $('#tag-name', sheet);
        input.value = tag;
        input.focus();
        input.select();
        return () => PV.normalizeTag(input.value);
      },
      validate: (value, data) => value !== 'ok' || !!data
    });
    if (!res || res.value !== 'ok' || res.data === tag) return;
    PV.renameTag(state.lib, tag, res.data);
    if (state.view.toLowerCase() === `tag:${tag.toLowerCase()}`) state.view = `tag:${res.data}`;
    scheduleSave();
    ensureSelection();
    renderAll();
  }

  async function deleteTagFlow(tag) {
    const n = state.lib.prompts.filter((p) => p.tags.some((t) => t.toLowerCase() === tag.toLowerCase())).length;
    const ok = await confirmSheet({
      title: `Remove the tag #${tag}?`,
      message: `It will be taken off ${plural(n, 'prompt')}. The prompts themselves stay.`,
      confirm: 'Remove Tag',
      danger: true
    });
    if (!ok) return;
    PV.removeTag(state.lib, tag);
    if (state.view.toLowerCase() === `tag:${tag.toLowerCase()}`) state.view = 'all';
    scheduleSave();
    ensureSelection();
    renderAll();
  }

  /* ============================================================
     Menus
     ============================================================ */

  function categoryMenuItems(p) {
    return [
      { label: 'No Category', checked: !p.categoryId, action: () => setCategory(p, null) },
      state.lib.categories.length ? { sep: true } : null,
      ...state.lib.categories.map((c) => ({
        label: c.name,
        dot: c.color,
        checked: p.categoryId === c.id,
        action: () => setCategory(p, c.id)
      })),
      { sep: true },
      { label: 'New Category…', action: () => newCategory(p) }
    ];
  }

  function promptMenuItems(p) {
    if (p.deletedAt) {
      return [
        { label: 'Restore', icon: I.restore, action: () => restorePrompt(p) },
        { sep: true },
        { label: 'Delete Permanently…', danger: true, action: () => deleteForever(p) }
      ];
    }
    return [
      { label: 'Copy Prompt', icon: I.copy, hint: 'Ctrl+Enter', action: () => copyPrompt(p) },
      PV.extractVariables(p.content).length ? { label: 'Copy Without Filling Blanks', action: () => copyPrompt(p, true) } : null,
      { label: 'Export as Markdown…', icon: I.exportDoc, hint: 'Ctrl+E', action: () => exportMarkdown(p) },
      PV.extractVariables(p.content).length ? { label: 'Export Without Filling Blanks…', action: () => exportMarkdown(p, true) } : null,
      { sep: true },
      { label: p.favorite ? 'Remove from Favorites' : 'Add to Favorites', icon: p.favorite ? I.starFill : I.star, action: () => toggleFavorite(p) },
      { label: 'Move to Category…', icon: I.folder, action: (pos) => openMenu(categoryMenuItems(p), pos) },
      { label: 'Duplicate', icon: I.duplicate, hint: 'Ctrl+D', action: () => duplicatePrompt(p) },
      { sep: true },
      { label: 'Delete', icon: I.trash, hint: 'Del', danger: true, action: () => trashPrompt(p) }
    ];
  }

  function closeMenu() {
    if (!state.menu) return;
    state.menu.el.remove();
    if (state.menu.anchor) state.menu.anchor.classList.remove('active');
    state.lastClosedAnchor = state.menu.anchor || null;
    state.lastClosedAt = Date.now();
    state.menu = null;
  }

  /** anchor: an element (menu opens below it) or {x, y} (context menu). */
  function openMenu(items, anchor) {
    const anchorEl = anchor instanceof Element ? anchor : null;
    if (anchorEl && state.lastClosedAnchor === anchorEl && Date.now() - state.lastClosedAt < 250) {
      state.lastClosedAnchor = null;
      return; // the click that closed this menu shouldn't re-open it
    }
    closeMenu();
    const m = document.createElement('div');
    m.className = 'menu';
    m.setAttribute('role', 'menu');
    let pos = { x: 0, y: 0 };
    const actions = [];

    items.filter(Boolean).forEach((it) => {
      if (it.sep) {
        if (m.lastElementChild && !m.lastElementChild.classList.contains('menu-sep')) {
          const s = document.createElement('div');
          s.className = 'menu-sep';
          m.append(s);
        }
        return;
      }
      if (it.colors) {
        const row = document.createElement('div');
        row.className = 'menu-colors';
        row.innerHTML = PV.COLORS.map(
          (c) =>
            `<button class="color-btn c-${c}${c === it.selected ? ' selected' : ''}" data-color="${c}" title="${c}" aria-label="${c}"></button>`
        ).join('');
        row.addEventListener('click', (e) => {
          const b = e.target.closest('[data-color]');
          if (!b) return;
          closeMenu();
          it.onPick(b.dataset.color);
        });
        m.append(row);
        return;
      }
      if (it.heading) {
        const h = document.createElement('div');
        h.className = 'menu-heading';
        h.textContent = it.heading;
        m.append(h);
        return;
      }
      const b = document.createElement('button');
      b.className = 'menu-item' + (it.danger ? ' danger' : '');
      b.setAttribute('role', 'menuitem');
      const lead = it.checked ? I.check : it.dot ? `<span class="dot c-${it.dot}"></span>` : it.icon || '';
      b.innerHTML = `<span class="check">${lead}</span><span class="label">${esc(it.label)}</span>${
        it.hint ? `<span class="hint">${esc(it.hint)}</span>` : ''
      }`;
      b.addEventListener('click', () => {
        closeMenu();
        it.action(pos);
      });
      b.addEventListener('mousemove', () => focusMenuItem(actions.indexOf(b)));
      actions.push(b);
      m.append(b);
    });
    if (m.lastElementChild && m.lastElementChild.classList.contains('menu-sep')) m.lastElementChild.remove();

    els.overlay.append(m);
    const w = m.offsetWidth;
    const h = m.offsetHeight;
    let x;
    let y;
    if (anchorEl) {
      const r = anchorEl.getBoundingClientRect();
      x = r.left;
      y = r.bottom + 4;
      if (y + h > window.innerHeight - 8) y = Math.max(8, r.top - h - 4);
      anchorEl.classList.add('active');
    } else {
      x = anchor.x;
      y = anchor.y;
      if (y + h > window.innerHeight - 8) y = Math.max(8, window.innerHeight - h - 8);
    }
    if (x + w > window.innerWidth - 8) x = Math.max(8, window.innerWidth - w - 8);
    m.style.left = x + 'px';
    m.style.top = y + 'px';
    pos = { x, y };
    state.menu = { el: m, anchor: anchorEl, actions, focus: -1 };
  }

  function focusMenuItem(i) {
    if (!state.menu) return;
    state.menu.actions.forEach((b, j) => b.classList.toggle('focus', j === i));
    state.menu.focus = i;
  }

  function handleMenuKey(e) {
    const menu = state.menu;
    const n = menu.actions.length;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeMenu();
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!n) return;
      const d = e.key === 'ArrowDown' ? 1 : -1;
      focusMenuItem(menu.focus === -1 ? (d === 1 ? 0 : n - 1) : (menu.focus + d + n) % n);
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (menu.focus >= 0) menu.actions[menu.focus].click();
    }
  }

  function sortMenu(anchor) {
    openMenu(
      [
        { heading: 'Sort By' },
        ...Object.keys(SORT_LABELS).map((k) => ({
          label: SORT_LABELS[k],
          checked: settings().sort === k,
          action: () => {
            settings().sort = k;
            scheduleSave();
            renderList();
          }
        }))
      ],
      anchor
    );
  }

  /* ============================================================
     Sheets
     ============================================================ */

  /**
   * Opens a modal sheet. Resolves to { value, data } for the clicked action, or null when dismissed.
   * onMount(sheet, submit) may return a function that reads the sheet's data.
   */
  function openSheet({ html, wide, actions, onMount, validate }) {
    closeMenu();
    return new Promise((resolve) => {
      const prevFocus = document.activeElement;
      const scrim = document.createElement('div');
      scrim.className = 'scrim';
      scrim.innerHTML = `<div class="sheet${wide ? ' wide' : ''}" role="dialog" aria-modal="true" tabindex="-1">
        <div class="sheet-body">${html}</div>
        <div class="sheet-actions">${actions
          .map(
            (a, i) =>
              `<button class="btn${a.primary ? ' btn-primary' : ''}${a.danger ? ' btn-danger' : ''}${a.left ? ' left' : ''}" data-sheet-action="${i}">${
                a.icon || ''
              }${esc(a.label)}</button>`
          )
          .join('')}</div></div>`;
      els.overlay.append(scrim);
      const sheet = scrim.firstElementChild;
      let reader = null;
      let done = false;

      const finish = (result) => {
        if (done) return;
        done = true;
        state.sheet = null;
        scrim.classList.add('closing');
        setTimeout(() => scrim.remove(), 140);
        if (prevFocus && document.contains(prevFocus) && typeof prevFocus.focus === 'function') prevFocus.focus();
        resolve(result);
      };

      const submit = (value) => {
        const data = reader ? reader() : undefined;
        if (validate && !validate(value, data, sheet)) return;
        finish(value === null || value === undefined ? null : { value, data });
      };

      sheet.addEventListener('click', (e) => {
        const b = e.target.closest('[data-sheet-action]');
        if (b) submit(actions[Number(b.dataset.sheetAction)].value);
      });
      scrim.addEventListener('mousedown', (e) => {
        if (e.target === scrim) finish(null);
      });
      scrim.addEventListener('keydown', (e) => {
        // Keys pressed inside a sheet never reach the app's global shortcuts.
        e.stopPropagation();
        if (state.menu) {
          handleMenuKey(e);
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          finish(null);
        } else if (e.key === 'Enter' && e.target.tagName === 'INPUT') {
          e.preventDefault();
          const primary = actions.find((a) => a.primary);
          if (primary) submit(primary.value);
        }
      });

      state.sheet = { finish };
      if (onMount) reader = onMount(sheet, submit) || null;
      if (!sheet.contains(document.activeElement)) {
        const primary = $('.btn-primary', sheet) || $('.btn', sheet);
        if (primary) primary.focus();
      }
    });
  }

  function confirmSheet({ title, message, confirm, danger }) {
    return openSheet({
      html: `<div class="alert-icon">${danger ? I.trash : I.warning}</div><h2>${esc(title)}</h2><p>${esc(message)}</p>`,
      actions: [
        { label: 'Cancel', value: null },
        { label: confirm || 'OK', value: 'ok', primary: !danger, danger: !!danger }
      ]
    }).then((r) => !!(r && r.value === 'ok'));
  }

  function alertSheet(title, message) {
    return openSheet({
      html: `<div class="alert-icon">${I.warning}</div><h2>${esc(title)}</h2><p>${esc(message)}</p>`,
      actions: [{ label: 'OK', value: 'ok', primary: true }]
    });
  }

  /* ---------- settings ---------- */

  function openSettings() {
    if (state.sheet) return;
    let body;
    const render = () => {
      const s = settings();
      const hk = HOTKEYS.find((h) => h.value === s.hotkey) || { label: s.hotkey || 'Off' };
      body.innerHTML = `
        <h2>Settings</h2>
        <div class="settings-group"><h3>General</h3><div class="settings-card">
          <div class="settings-row"><div class="lbl">Appearance</div>
            <div class="segmented" role="radiogroup" aria-label="Appearance">${['system', 'light', 'dark']
              .map(
                (t) =>
                  `<button class="${s.theme === t ? 'on' : ''}" data-set-theme="${t}" role="radio" aria-checked="${s.theme === t}">${
                    t[0].toUpperCase() + t.slice(1)
                  }</button>`
              )
              .join('')}</div></div>
          <div class="settings-row"><div class="lbl">Quick open shortcut<small>${
            state.hotkeyOk ? 'Opens Prompt Vault from anywhere in Windows.' : '<span class="warn">Another app is using this shortcut. Pick a different one.</span>'
          }</small></div>
            <button class="select-btn" data-set="hotkey">${esc(hk.label)}${I.chevronDown}</button></div>
          <div class="settings-row"><div class="lbl">Keep running in the tray<small>Closing the window keeps Prompt Vault ready in the system tray.</small></div>
            <button class="switch${s.closeToTray ? ' on' : ''}" data-set="closeToTray" role="switch" aria-checked="${s.closeToTray}" aria-label="Keep running in the tray"></button></div>
          ${
            state.info.portable
              ? ''
              : `<div class="settings-row"><div class="lbl">Open at login<small>Starts quietly in the tray when you sign in to Windows.</small></div>
            <button class="switch${s.launchAtLogin ? ' on' : ''}" data-set="launchAtLogin" role="switch" aria-checked="${s.launchAtLogin}" aria-label="Open at login"></button></div>`
          }
        </div></div>
        <div class="settings-group"><h3>Your Library</h3><div class="settings-card">
          <div class="settings-row"><div class="lbl">Back up or move your prompts<small>Saves everything to a .json file you can import later.</small></div>
            <button class="btn" data-set="export">Export…</button></div>
          <div class="settings-row"><div class="lbl">Import prompts<small>Adds prompts from a Prompt Vault export. Nothing is overwritten unless the import is newer.</small></div>
            <button class="btn" data-set="import">Import…</button></div>
          <div class="settings-row"><div class="lbl">Data folder<small>Your library is saved automatically, with a backup copy.</small></div>
            <button class="btn" data-set="folder">Show</button></div>
        </div></div>
        <div class="about">Prompt Vault ${esc(state.info.version || '')}</div>`;
    };

    const apply = async () => {
      scheduleSave();
      try {
        const r = await api.applySettings(settings());
        state.hotkeyOk = !r || r.hotkeyOk !== false;
      } catch (err) {
        console.error(err);
      }
      render();
      // Re-rendering removes the focused control; keep keyboard focus inside the sheet.
      const sheetEl = body.closest('.sheet');
      if (sheetEl && !sheetEl.contains(document.activeElement)) sheetEl.focus();
    };

    openSheet({
      html: '<div id="settings-body"></div>',
      actions: [{ label: 'Done', value: 'done', primary: true }],
      onMount(sheet) {
        body = $('#settings-body', sheet);
        render();
        body.addEventListener('click', async (e) => {
          const t = e.target.closest('[data-set-theme]');
          if (t) {
            settings().theme = t.dataset.setTheme;
            await apply();
            return;
          }
          const b = e.target.closest('[data-set]');
          if (!b) return;
          const key = b.dataset.set;
          if (key === 'closeToTray' || key === 'launchAtLogin') {
            settings()[key] = !settings()[key];
            await apply();
          } else if (key === 'hotkey') {
            openMenu(
              HOTKEYS.map((h) => ({
                label: h.label,
                checked: settings().hotkey === h.value,
                action: async () => {
                  settings().hotkey = h.value;
                  await apply();
                }
              })),
              b
            );
            // Menus sit above sheets.
            if (state.menu) state.menu.el.style.zIndex = 70;
          } else if (key === 'export') {
            await flush();
            const ok = await api.exportFile(state.lib);
            if (ok) hud('Library Exported');
          } else if (key === 'import') {
            await importFlow();
          } else if (key === 'folder') {
            await api.openDataFolder();
          }
        });
      }
    });
  }

  async function importFlow() {
    const res = await api.importFile();
    if (!res) return;
    if (!res.ok) {
      state.sheet && state.sheet.finish(null);
      await alertSheet('Couldn’t import that file', res.error || 'The file could not be read.');
      return;
    }
    const raw = res.data;
    const looksValid = Array.isArray(raw) || (raw && typeof raw === 'object' && Array.isArray(raw.prompts));
    if (!looksValid) {
      state.sheet && state.sheet.finish(null);
      await alertSheet('Couldn’t import that file', 'It doesn’t look like a Prompt Vault library.');
      return;
    }
    const { lib, added, updated, categoriesAdded } = PV.mergeLibraries(state.lib, raw);
    state.lib = lib;
    scheduleSave();
    ensureSelection();
    renderAll();
    const parts = [];
    if (added) parts.push(`${plural(added, 'prompt')} added`);
    if (updated) parts.push(`${updated} updated`);
    if (categoriesAdded) parts.push(`${plural(categoriesAdded, 'category', 'categories')} added`);
    hud(parts.length ? parts.join(', ') : 'Nothing new to import');
  }

  /* ============================================================
     HUD
     ============================================================ */

  let hudTimer = null;
  function hud(text, kind) {
    $$('.hud', els.overlay).forEach((h) => h.remove());
    clearTimeout(hudTimer);
    const h = document.createElement('div');
    h.className = 'hud' + (kind === 'warn' ? ' warn' : '');
    h.setAttribute('role', 'status');
    h.innerHTML = `${kind === 'warn' ? I.warning : kind === 'trash' ? I.trash : I.checkBig}<span>${esc(text)}</span>`;
    els.overlay.append(h);
    hudTimer = setTimeout(() => {
      h.classList.add('out');
      setTimeout(() => h.remove(), 260);
    }, 1400);
  }

  /* ============================================================
     Events
     ============================================================ */

  function focusSearch() {
    if (state.sheet) return;
    els.search.focus();
    els.search.select();
  }

  function onSearchInput() {
    state.query = els.search.value;
    els.searchClear.hidden = !state.query;
    const changed = ensureSelection();
    renderList();
    if (changed) renderDetail();
  }

  function applyDrop(target, id) {
    const p = findPrompt(id);
    if (!p) return;
    if (target === 'trash') {
      trashPrompt(p);
      return;
    }
    if (p.deletedAt) p.deletedAt = null;
    if (target === 'favorites') p.favorite = true;
    else if (target === 'uncategorized') p.categoryId = null;
    else if (target.startsWith('cat:')) p.categoryId = target.slice(4);
    else if (target.startsWith('tag:')) p.tags = PV.uniqueTags(p.tags.concat(target.slice(4)));
    touch(p);
    ensureSelection();
    renderAll();
    if (target.startsWith('cat:')) hud(`Moved to ${viewTitle(target)}`);
  }

  function clearDropTargets() {
    $$('.drop-target', els.sidebar).forEach((x) => x.classList.remove('drop-target'));
  }

  const ACTIONS = {
    new: () => createPrompt(),
    'new-category': () => newCategory(null),
    copy: () => copyPrompt(selected()),
    'export-md': () => exportMarkdown(selected()),
    'toggle-fav': () => toggleFavorite(selected()),
    'pick-category': (el) => {
      const p = selected();
      if (p) openMenu(categoryMenuItems(p), el);
    },
    more: (el) => {
      const p = selected();
      if (!p) return;
      openMenu(
        [
          PV.extractVariables(p.content).length ? { label: 'Copy Without Filling Blanks', icon: I.copy, action: () => copyPrompt(p, true) } : null,
          { label: 'Export as Markdown…', icon: I.exportDoc, hint: 'Ctrl+E', action: () => exportMarkdown(p) },
          PV.extractVariables(p.content).length ? { label: 'Export Without Filling Blanks…', action: () => exportMarkdown(p, true) } : null,
          { sep: true },
          { label: 'Duplicate', icon: I.duplicate, hint: 'Ctrl+D', action: () => duplicatePrompt(p) },
          { label: 'Move to Category…', icon: I.folder, action: () => openMenu(categoryMenuItems(p), $('[data-action="pick-category"]') || el) },
          { sep: true },
          { label: 'Delete', icon: I.trash, hint: 'Del', danger: true, action: () => trashPrompt(p) }
        ],
        el
      );
    },
    restore: () => restorePrompt(selected()),
    'delete-forever': () => deleteForever(selected()),
    'empty-trash': () => emptyTrash(),
    'remove-tag': (el) => {
      const p = selected();
      if (p) removeTagFromPrompt(p, el.dataset.tag);
    }
  };

  function bindEvents() {
    // window controls
    $$('[data-win]').forEach((b) =>
      b.addEventListener('click', () => {
        const a = b.dataset.win;
        if (a === 'close') api.window.close();
        else if (a === 'minimize') api.window.minimize();
        else api.window.toggleMaximize();
      })
    );

    els.searchClear.innerHTML = I.clear;
    $('.search-icon').innerHTML = I.search;
    els.sortBtn.innerHTML = I.sort;
    els.newBtn.innerHTML = I.compose;
    els.settingsBtn.innerHTML = I.sliders;
    els.newCategoryBtn.innerHTML = `${I.plus}<span>New Category</span>`;

    els.search.addEventListener('input', onSearchInput);
    els.searchClear.addEventListener('click', (e) => {
      e.preventDefault();
      els.search.value = '';
      onSearchInput();
      els.search.focus();
    });
    els.sortBtn.addEventListener('click', () => sortMenu(els.sortBtn));
    els.newBtn.addEventListener('click', createPrompt);
    els.settingsBtn.addEventListener('click', openSettings);
    els.newCategoryBtn.addEventListener('click', () => newCategory(null));

    // delegated [data-action] buttons
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-action]');
      if (!b || !document.contains(b) || b.closest('.sheet')) return;
      const fn = ACTIONS[b.dataset.action];
      if (fn) {
        e.preventDefault();
        fn(b);
      }
    });

    // sidebar
    els.sidebar.addEventListener('click', (e) => {
      if (e.target.closest('[data-action]')) return;
      const item = e.target.closest('[data-view]');
      if (item) setView(item.dataset.view);
    });

    // list
    els.list.addEventListener('mousedown', (e) => {
      const row = e.target.closest('.row');
      if (row && e.button === 0) select(row.dataset.id);
    });
    els.list.addEventListener('dblclick', (e) => {
      const row = e.target.closest('.row');
      if (!row) return;
      const t = $('#content-input');
      if (t && !t.readOnly) t.focus();
    });

    // context menus
    document.addEventListener('contextmenu', (e) => {
      if (isEditable(e.target)) return; // native edit menu (cut / copy / paste / spelling)
      e.preventDefault();
      if (state.sheet) return;
      const pos = { x: e.clientX, y: e.clientY };
      const row = e.target.closest('.row');
      if (row) {
        select(row.dataset.id);
        const p = findPrompt(row.dataset.id);
        if (p) openMenu(promptMenuItems(p), pos);
        return;
      }
      const side = e.target.closest('[data-ctx]');
      if (side && side.dataset.ctx === 'category') {
        const cat = findCategory(side.dataset.ctxId);
        if (!cat) return;
        openMenu(
          [
            { label: 'Edit Category…', icon: I.pencil, action: () => editCategory(cat) },
            { heading: 'Color' },
            {
              colors: true,
              selected: cat.color,
              onPick: (c) => {
                cat.color = c;
                scheduleSave();
                renderAll();
              }
            },
            { sep: true },
            { label: 'Delete Category…', icon: I.trash, danger: true, action: () => deleteCategory(cat) }
          ],
          pos
        );
        return;
      }
      if (side && side.dataset.ctx === 'tag') {
        const tag = side.dataset.ctxId;
        openMenu(
          [
            { label: 'Rename Tag…', icon: I.pencil, action: () => renameTagFlow(tag) },
            { sep: true },
            { label: 'Remove Tag…', icon: I.trash, danger: true, action: () => deleteTagFlow(tag) }
          ],
          pos
        );
        return;
      }
      if (e.target.closest('#sidebar')) {
        openMenu([{ label: 'New Category…', icon: I.plus, action: () => newCategory(null) }], pos);
      } else if (e.target.closest('#list-pane')) {
        openMenu([{ label: 'New Prompt', icon: I.compose, hint: 'Ctrl+N', action: createPrompt }], pos);
      }
    });

    // drag & drop prompts onto the sidebar
    els.list.addEventListener('dragstart', (e) => {
      const row = e.target.closest('.row');
      if (!row) return;
      state.dragId = row.dataset.id;
      e.dataTransfer.setData('application/x-prompt-vault-id', row.dataset.id);
      e.dataTransfer.effectAllowed = 'move';
      row.classList.add('dragging');
    });
    els.list.addEventListener('dragend', () => {
      state.dragId = null;
      $$('.row.dragging', els.list).forEach((r) => r.classList.remove('dragging'));
      clearDropTargets();
    });
    els.sidebar.addEventListener('dragover', (e) => {
      const t = e.target.closest('[data-drop]');
      if (!t || !state.dragId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (!t.classList.contains('drop-target')) {
        clearDropTargets();
        t.classList.add('drop-target');
      }
    });
    els.sidebar.addEventListener('dragleave', (e) => {
      const t = e.target.closest('[data-drop]');
      if (t && !t.contains(e.relatedTarget)) t.classList.remove('drop-target');
    });
    els.sidebar.addEventListener('drop', (e) => {
      const t = e.target.closest('[data-drop]');
      clearDropTargets();
      if (!t || !state.dragId) return;
      e.preventDefault();
      const id = state.dragId;
      state.dragId = null;
      applyDrop(t.dataset.drop, id);
    });

    // close menus
    document.addEventListener(
      'mousedown',
      (e) => {
        if (state.menu && !state.menu.el.contains(e.target)) closeMenu();
      },
      true
    );
    window.addEventListener('blur', closeMenu);
    window.addEventListener('resize', closeMenu);

    // keyboard
    document.addEventListener('keydown', onKeyDown);

    // events from the main process
    api.on('focus-search', () => {
      if (state.sheet) return;
      focusSearch();
    });
    api.on('new-prompt', createPrompt);
    api.on('window-focus', (focused) => {
      document.documentElement.classList.toggle('inactive', !focused);
      if (focused) renderList(); // refresh relative dates
    });
  }

  function onKeyDown(e) {
    if (state.menu) {
      handleMenuKey(e);
      return;
    }
    if (state.sheet) {
      // Normally the sheet handles its own keys; this covers focus having dropped to the page.
      if (e.key === 'Escape') {
        e.preventDefault();
        state.sheet.finish(null);
      }
      return;
    }

    const a = document.activeElement;
    const editable = isEditable(a);
    const inSearch = a === els.search;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    let handled = true;

    if (mod && !e.altKey) {
      if (k === 'n' && !e.shiftKey) createPrompt();
      else if (k === 'f' || k === 'k') focusSearch();
      else if (k === 'enter') copyPrompt(selected());
      else if (k === 'c' && e.shiftKey) copyPrompt(selected());
      else if (k === ',') openSettings();
      else if (k === 'd' && !e.shiftKey) duplicatePrompt(selected());
      else if (k === 'e' && !e.shiftKey) exportMarkdown(selected());
      else if ((k === 'delete' || k === 'backspace') && !editable) trashPrompt(selected());
      else handled = false;
    } else if (!e.altKey) {
      if ((k === 'arrowdown' || k === 'arrowup') && (!editable || inSearch)) moveSelection(k === 'arrowdown' ? 1 : -1);
      else if (k === 'enter' && (inSearch || (!editable && a && a.closest && a.closest('#list')))) copyPrompt(selected());
      else if ((k === 'delete' || (k === 'backspace' && a === els.list)) && !editable) trashPrompt(selected());
      else if (k === 'escape' && inSearch) {
        if (els.search.value) {
          els.search.value = '';
          onSearchInput();
        } else {
          els.search.blur();
          els.list.focus();
        }
      } else handled = false;
    } else handled = false;

    if (handled) e.preventDefault();
  }

  /* ============================================================
     Browser fallback (lets the UI run in a normal browser for testing)
     ============================================================ */

  function createBrowserMock() {
    const KEY = 'prompt-vault-library';
    const save = (d) => {
      localStorage.setItem(KEY, JSON.stringify(d));
      return true;
    };
    return {
      info: async () => ({ version: 'browser preview', materialSupported: false, platform: 'web', portable: false }),
      load: async () => {
        const s = localStorage.getItem(KEY);
        return s ? JSON.parse(s) : null;
      },
      save: async (d) => save(d),
      saveSync: save,
      copy: async (t) => {
        window.__lastCopied = t;
        try {
          await navigator.clipboard.writeText(t);
        } catch {
          /* clipboard may be unavailable in previews */
        }
        return true;
      },
      applySettings: async () => ({ hotkeyOk: true }),
      exportFile: async () => false,
      importFile: async () => null,
      exportMarkdown: async (name, text) => {
        window.__lastExport = { name, text };
        return { ok: true, name };
      },
      openDataFolder: async () => {},
      window: { minimize() {}, toggleMaximize() {}, close() {} },
      on: () => () => {}
    };
  }

  /* ============================================================
     Start
     ============================================================ */

  async function init() {
    try {
      state.info = (await api.info()) || {};
      document.documentElement.classList.toggle('material', !!state.info.materialSupported);

      const raw = await api.load();
      state.lib = raw ? PV.normalizeLibrary(raw) : PV.createDefaultLibrary(Date.now());
      // Tidy up: old deleted prompts and blank prompts left over from a previous session.
      const before = state.lib.prompts.length;
      PV.purgeTrash(state.lib, Date.now());
      state.lib.prompts = state.lib.prompts.filter((p) => p.deletedAt || !PV.isEmptyPrompt(p));
      if (!raw || state.lib.prompts.length !== before) scheduleSave();

      try {
        const r = await api.applySettings(state.lib.settings);
        state.hotkeyOk = !r || r.hotkeyOk !== false;
      } catch (err) {
        console.error(err);
      }

      bindEvents();
      ensureSelection();
      renderAll();
    } catch (err) {
      console.error(err);
      document.body.innerHTML = `<div class="detail-empty" style="height:100vh"><strong>Prompt Vault couldn’t start</strong><span>${esc(
        err && err.message
      )}</span></div>`;
    }
  }

  init();
})();
