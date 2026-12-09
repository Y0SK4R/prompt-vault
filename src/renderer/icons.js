/* SF Symbols–inspired line icons (original drawings). */
(function () {
  'use strict';
  const wrap = (body, extra) =>
    `<svg class="icon${extra ? ' ' + extra : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

  window.ICONS = {
    search: wrap('<circle cx="10.5" cy="10.5" r="6.25"/><path d="M15.2 15.2 20 20"/>'),
    compose: wrap(
      '<path d="M12 4.5H6.75A2.25 2.25 0 0 0 4.5 6.75v10.5a2.25 2.25 0 0 0 2.25 2.25h10.5a2.25 2.25 0 0 0 2.25-2.25V12"/><path d="M18.1 3.9a1.9 1.9 0 0 1 2.7 2.7l-8.1 8.1-3.4.7.7-3.4z"/>'
    ),
    sort: wrap('<path d="M7.5 4.5v15M4.5 16.5l3 3 3-3M16.5 19.5v-15M13.5 7.5l3-3 3 3"/>'),
    sliders: wrap(
      '<path d="M4 7h9M18 7h2M4 17h3M11 17h9"/><circle cx="15.5" cy="7" r="2.25"/><circle cx="8.5" cy="17" r="2.25"/>'
    ),
    list: wrap(
      '<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="4.75" cy="6.5" r=".6" fill="currentColor"/><circle cx="4.75" cy="12" r=".6" fill="currentColor"/><circle cx="4.75" cy="17.5" r=".6" fill="currentColor"/>'
    ),
    star: wrap('<path d="M12 3.6l2.55 5.2 5.7.82-4.12 4.03.97 5.68L12 16.64l-5.1 2.69.97-5.68L3.75 9.62l5.7-.82z"/>'),
    starFill: `<svg class="icon" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.6l2.55 5.2 5.7.82-4.12 4.03.97 5.68L12 16.64l-5.1 2.69.97-5.68L3.75 9.62l5.7-.82z"/></svg>`,
    clock: wrap('<circle cx="12" cy="12" r="8.25"/><path d="M12 7.5V12l3 2"/>'),
    folder: wrap(
      '<path d="M3.75 7.25A1.75 1.75 0 0 1 5.5 5.5h3.9l2 2h7.1a1.75 1.75 0 0 1 1.75 1.75v8A1.75 1.75 0 0 1 18.5 19h-13a1.75 1.75 0 0 1-1.75-1.75z"/>'
    ),
    tray: wrap(
      '<path d="M4 13.5 6.1 6.6A2 2 0 0 1 8 5.2h8a2 2 0 0 1 1.9 1.4L20 13.5v4a1.75 1.75 0 0 1-1.75 1.75H5.75A1.75 1.75 0 0 1 4 17.5z"/><path d="M4 13.5h4.25l1.25 2h5l1.25-2H20"/>'
    ),
    tag: wrap(
      '<path d="M3.75 12.1V5.25a1.5 1.5 0 0 1 1.5-1.5h6.85l8.15 8.15a1.5 1.5 0 0 1 0 2.12l-6.73 6.73a1.5 1.5 0 0 1-2.12 0z"/><circle cx="8.25" cy="8.25" r="1.25"/>'
    ),
    trash: wrap(
      '<path d="M4.5 6.75h15M9.5 6.75V5.25a1.5 1.5 0 0 1 1.5-1.5h2a1.5 1.5 0 0 1 1.5 1.5v1.5M6.5 6.75l.8 11.6a1.75 1.75 0 0 0 1.75 1.65h5.9a1.75 1.75 0 0 0 1.75-1.65l.8-11.6M10 10.5v5.75M14 10.5v5.75"/>'
    ),
    ellipsis: wrap(
      '<circle cx="6" cy="12" r="1.1" fill="currentColor"/><circle cx="12" cy="12" r="1.1" fill="currentColor"/><circle cx="18" cy="12" r="1.1" fill="currentColor"/>',
      'icon-ellipsis'
    ),
    copy: wrap(
      '<rect x="8.25" y="8.25" width="11.5" height="11.5" rx="2"/><path d="M15.75 8.25V6a1.75 1.75 0 0 0-1.75-1.75H6A1.75 1.75 0 0 0 4.25 6v8A1.75 1.75 0 0 0 6 15.75h2.25"/>'
    ),
    check: wrap('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    checkBig: `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>`,
    chevronDown: wrap('<path d="M7 10l5 5 5-5"/>'),
    clear: `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="currentColor"/><path d="M9.25 9.25l5.5 5.5M14.75 9.25l-5.5 5.5" stroke="var(--clear-x)" stroke-width="1.75" stroke-linecap="round"/></svg>`,
    restore: wrap('<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
    plus: wrap('<path d="M12 5v14M5 12h14"/>'),
    braces: wrap(
      '<path d="M8.5 4.5c-1.9 0-2.75.9-2.75 2.75v2c0 1.5-.75 2.5-2 2.75 1.25.25 2 1.25 2 2.75v2c0 1.85.85 2.75 2.75 2.75M15.5 4.5c1.9 0 2.75.9 2.75 2.75v2c0 1.5.75 2.5 2 2.75-1.25.25-2 1.25-2 2.75v2c0 1.85-.85 2.75-2.75 2.75"/>'
    ),
    warning: wrap('<path d="M12 4 2.75 19.5h18.5z"/><path d="M12 10v4.25M12 17.1v.1"/>'),
    duplicate: wrap(
      '<rect x="8.25" y="8.25" width="11.5" height="11.5" rx="2"/><path d="M15.75 8.25V6a1.75 1.75 0 0 0-1.75-1.75H6A1.75 1.75 0 0 0 4.25 6v8A1.75 1.75 0 0 0 6 15.75h2.25M14 11.5v5M11.5 14h5"/>'
    ),
    exportDoc: wrap(
      '<path d="M13.25 3.75H7.5A1.75 1.75 0 0 0 5.75 5.5v13a1.75 1.75 0 0 0 1.75 1.75h9a1.75 1.75 0 0 0 1.75-1.75V9.25z"/><path d="M13.25 3.75V8.5a.75.75 0 0 0 .75.75h4.25"/><path d="M12 11.75v5.5M9.6 14.9 12 17.3l2.4-2.4"/>'
    ),
    pencil: wrap('<path d="M15.6 4.4a2 2 0 0 1 2.9 2.9L8.25 17.6l-3.9 1 1-3.9z"/>')
  };
})();
