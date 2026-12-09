'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const PV = require('../src/shared/lib.js');

const DAY = 24 * 60 * 60 * 1000;

function lib(prompts, categories) {
  return PV.normalizeLibrary({ prompts, categories: categories || [] });
}

test('extractVariables finds unique {{names}} in order, trimming spaces', () => {
  assert.deepEqual(PV.extractVariables('Hi {{ name }}, about {{topic}} and {{name}} again'), ['name', 'topic']);
  assert.deepEqual(PV.extractVariables('no blanks here'), []);
  assert.deepEqual(PV.extractVariables('{{}} {{ }} {single}'), []);
  assert.deepEqual(PV.extractVariables('{{two words}}'), ['two words']);
  assert.deepEqual(PV.extractVariables('{{a\nb}}'), []);
  assert.deepEqual(PV.extractVariables(undefined), []);
});

test('fillVariables replaces filled blanks and leaves empty ones untouched', () => {
  const t = 'Explain {{topic}} to a {{ level }} reader. {{topic}}!';
  assert.equal(PV.fillVariables(t, { topic: 'DNS', level: 'new' }), 'Explain DNS to a new reader. DNS!');
  assert.equal(PV.fillVariables(t, { topic: 'DNS' }), 'Explain DNS to a {{ level }} reader. DNS!');
  assert.equal(PV.fillVariables(t, { topic: '' }), t);
});

test('fillVariables does not interpret $ patterns in values', () => {
  assert.equal(PV.fillVariables('Cost: {{x}}', { x: '$& and $1' }), 'Cost: $& and $1');
});

test('fillVariables ignores inherited object keys', () => {
  assert.equal(PV.fillVariables('{{toString}}', {}), '{{toString}}');
});

test('tags are normalized and de-duplicated case-insensitively', () => {
  assert.equal(PV.normalizeTag('  #Coding  '), 'Coding');
  assert.equal(PV.normalizeTag('a,b'), 'a b');
  assert.deepEqual(PV.uniqueTags(['AI', 'ai', ' #ai', 'ml', '', null]), ['AI', 'ml']);
});

test('normalizeLibrary repairs bad data without throwing', () => {
  const l = PV.normalizeLibrary({
    categories: [{ id: 'c1', name: '  Work ', color: 'neon' }, { id: 'c1', name: 'Dup' }],
    prompts: [
      { id: 'p1', title: 5, content: null, categoryId: 'missing', tags: 'notarray', useCount: -3 },
      { id: 'p1', title: 'dup id' },
      'garbage'
    ],
    settings: { theme: 'purple', sort: 'title', closeToTray: false }
  });
  assert.equal(l.categories.length, 2);
  assert.equal(l.categories[0].name, 'Work');
  assert.equal(l.categories[0].color, 'blue');
  assert.notEqual(l.categories[1].id, 'c1');
  assert.equal(l.prompts.length, 3);
  assert.equal(l.prompts[0].title, '5');
  assert.equal(l.prompts[0].content, '');
  assert.equal(l.prompts[0].categoryId, null);
  assert.deepEqual(l.prompts[0].tags, []);
  assert.equal(l.prompts[0].useCount, 0);
  assert.notEqual(l.prompts[1].id, 'p1');
  assert.equal(l.settings.theme, 'system');
  assert.equal(l.settings.sort, 'title');
  assert.equal(l.settings.closeToTray, false);
  assert.equal(l.settings.hotkey, PV.DEFAULT_HOTKEY);
});

test('normalizeLibrary accepts a bare array of prompts', () => {
  const l = PV.normalizeLibrary([{ title: 'A', content: 'x' }]);
  assert.equal(l.prompts.length, 1);
  assert.equal(l.version, PV.SCHEMA_VERSION);
  assert.deepEqual(PV.normalizeLibrary(null).prompts, []);
  assert.deepEqual(PV.normalizeLibrary('nope').prompts, []);
});

test('dates given as ISO strings are converted to timestamps', () => {
  const p = PV.normalizePrompt({ createdAt: '2026-01-02T03:04:05Z' });
  assert.equal(p.createdAt, Date.parse('2026-01-02T03:04:05Z'));
  assert.equal(p.updatedAt, p.createdAt);
});

test('getVisiblePrompts filters by view', () => {
  const l = lib(
    [
      { id: 'a', title: 'A', categoryId: 'c', favorite: true, updatedAt: 3 },
      { id: 'b', title: 'B', tags: ['Code'], lastUsedAt: 50, updatedAt: 2 },
      { id: 'c', title: 'C', deletedAt: 10, updatedAt: 1 }
    ],
    [{ id: 'c', name: 'Cat' }]
  );
  const ids = (view) => PV.getVisiblePrompts(l, { view }).map((p) => p.id);
  assert.deepEqual(ids('all'), ['a', 'b']);
  assert.deepEqual(ids('favorites'), ['a']);
  assert.deepEqual(ids('recent'), ['b']);
  assert.deepEqual(ids('uncategorized'), ['b']);
  assert.deepEqual(ids('cat:c'), ['a']);
  assert.deepEqual(ids('tag:code'), ['b']);
  assert.deepEqual(ids('trash'), ['c']);
});

test('getVisiblePrompts sorts by each sort option', () => {
  const l = lib([
    { id: 'x', title: 'banana', createdAt: 1, updatedAt: 9, useCount: 1 },
    { id: 'y', title: 'Apple', createdAt: 3, updatedAt: 5, useCount: 7 },
    { id: 'z', title: 'cherry', createdAt: 2, updatedAt: 7, useCount: 0 }
  ]);
  const ids = (sort) => PV.getVisiblePrompts(l, { view: 'all', sort }).map((p) => p.id);
  assert.deepEqual(ids('updated'), ['x', 'z', 'y']);
  assert.deepEqual(ids('created'), ['y', 'z', 'x']);
  assert.deepEqual(ids('title'), ['y', 'x', 'z']);
  assert.deepEqual(ids('used'), ['y', 'x', 'z']);
});

test('search needs every word to match and ranks title matches first', () => {
  const l = lib(
    [
      { id: 'body', title: 'Other', content: 'talks about email marketing', updatedAt: 9 },
      { id: 'title', title: 'Email writer', content: 'write marketing copy', updatedAt: 1 },
      { id: 'cat', title: 'Plain', content: 'nothing', categoryId: 'm', updatedAt: 5 },
      { id: 'none', title: 'Unrelated', content: 'zzz', updatedAt: 8 }
    ],
    [{ id: 'm', name: 'Marketing' }]
  );
  const q = (query) => PV.getVisiblePrompts(l, { view: 'all', query }).map((p) => p.id);
  assert.deepEqual(q('email marketing'), ['title', 'body']);
  assert.deepEqual(q('MARKETING'), ['cat', 'body', 'title']); // category name beats body text; ties by date
  assert.deepEqual(q('nomatch'), []);
});

test('search with #tag only matches tags', () => {
  const l = lib([
    { id: 'a', title: 'seo tips', tags: [] },
    { id: 'b', title: 'x', tags: ['SEO'] }
  ]);
  assert.deepEqual(PV.getVisiblePrompts(l, { query: '#seo' }).map((p) => p.id), ['b']);
});

test('countViews and allTags ignore deleted prompts', () => {
  const l = lib(
    [
      { title: 'a', tags: ['x', 'Y'], categoryId: 'c', favorite: true },
      { title: 'b', tags: ['x'] },
      { title: 'c', tags: ['z'], deletedAt: 5 }
    ],
    [{ id: 'c', name: 'C' }]
  );
  const c = PV.countViews(l);
  assert.equal(c.all, 2);
  assert.equal(c.trash, 1);
  assert.equal(c.favorites, 1);
  assert.equal(c.uncategorized, 1);
  assert.equal(c.cat.c, 1);
  assert.deepEqual(PV.allTags(l), [
    { name: 'x', count: 2 },
    { name: 'Y', count: 1 }
  ]);
});

test('purgeTrash removes only prompts deleted more than 30 days ago', () => {
  const now = 100 * DAY;
  const l = lib([
    { id: 'old', title: 'o', deletedAt: now - 31 * DAY },
    { id: 'new', title: 'n', deletedAt: now - 29 * DAY },
    { id: 'live', title: 'l' }
  ]);
  assert.equal(PV.purgeTrash(l, now), 1);
  assert.deepEqual(l.prompts.map((p) => p.id).sort(), ['live', 'new']);
  assert.equal(PV.daysLeftInTrash(l.prompts.find((p) => p.id === 'new'), now), 1);
});

test('renameTag and removeTag update every prompt', () => {
  const l = lib([
    { title: 'a', tags: ['Old', 'keep'] },
    { title: 'b', tags: ['old', 'New'] }
  ]);
  assert.equal(PV.renameTag(l, 'old', 'new'), 2);
  assert.deepEqual(l.prompts[0].tags, ['new', 'keep']);
  assert.deepEqual(l.prompts[1].tags, ['new']);
  assert.equal(PV.removeTag(l, 'NEW'), 2);
  assert.deepEqual(l.prompts[0].tags, ['keep']);
  assert.deepEqual(l.prompts[1].tags, []);
});

test('displayTitle and snippet fall back to the content', () => {
  const p = PV.normalizePrompt({ title: '  ', content: '\n\nFirst line\nSecond   line\nthird' });
  assert.equal(PV.displayTitle(p), 'First line');
  assert.equal(PV.snippet(p), 'Second line third');
  assert.equal(PV.displayTitle(PV.normalizePrompt({})), 'New Prompt');
  const q = PV.normalizePrompt({ title: 'T', content: 'body' });
  assert.equal(PV.snippet(q), 'body');
});

test('textStats counts words, characters and estimated tokens', () => {
  assert.deepEqual(PV.textStats('hello  world\n'), { chars: 13, words: 2, tokens: 4 });
  assert.deepEqual(PV.textStats(''), { chars: 0, words: 0, tokens: 0 });
});

test('formatDate says Yesterday for the previous calendar day', () => {
  const now = new Date(2026, 11, 7, 9, 0).getTime();
  assert.equal(PV.formatDate(new Date(2026, 11, 6, 23, 0).getTime(), now), 'Yesterday');
  assert.equal(PV.formatDate(0, now), '');
  assert.notEqual(PV.formatDate(new Date(2026, 11, 7, 1, 0).getTime(), now), 'Yesterday');
});

test('mergeLibraries adds new prompts, keeps newer edits and maps categories', () => {
  const base = lib(
    [
      { id: 'same', title: 'mine', updatedAt: 10 },
      { id: 'older', title: 'mine is newer', updatedAt: 50 }
    ],
    [{ id: 'cb', name: 'Writing', color: 'red' }]
  );
  const incoming = {
    categories: [
      { id: 'ci', name: 'writing' },
      { id: 'cn', name: 'Brand New' }
    ],
    prompts: [
      { id: 'same', title: 'theirs', updatedAt: 20, categoryId: 'ci' },
      { id: 'older', title: 'theirs is older', updatedAt: 40 },
      { id: 'fresh', title: 'new one', categoryId: 'cn' }
    ]
  };
  const r = PV.mergeLibraries(base, incoming);
  assert.equal(r.added, 1);
  assert.equal(r.updated, 1);
  assert.equal(r.categoriesAdded, 1);
  const byId = (id) => r.lib.prompts.find((p) => p.id === id);
  assert.equal(byId('same').title, 'theirs');
  assert.equal(byId('same').categoryId, 'cb');
  assert.equal(byId('older').title, 'mine is newer');
  assert.equal(byId('fresh').categoryId, r.lib.categories.find((c) => c.name === 'Brand New').id);
  // base is untouched
  assert.equal(base.prompts.find((p) => p.id === 'same').title, 'mine');
});

test('the first-run library is valid and uses variables', () => {
  const l = PV.createDefaultLibrary(Date.now());
  assert.ok(l.prompts.length >= 4);
  assert.ok(l.categories.length >= 3);
  for (const p of l.prompts) {
    if (p.categoryId) assert.ok(l.categories.some((c) => c.id === p.categoryId));
  }
  assert.ok(l.prompts.some((p) => PV.extractVariables(p.content).length > 0));
  assert.deepEqual(PV.normalizeLibrary(JSON.parse(JSON.stringify(l))), l);
});

test('isEmptyPrompt', () => {
  assert.equal(PV.isEmptyPrompt(PV.normalizePrompt({ title: ' ', content: '\n' })), true);
  assert.equal(PV.isEmptyPrompt(PV.normalizePrompt({ tags: ['x'] })), false);
});

test('toMarkdown puts the title as a heading above the prompt text', () => {
  const p = PV.normalizePrompt({ title: '  Code   Reviewer ', content: '\r\n\r\nReview this:\r\n\r\n- bugs\r\n- style\r\n\r\n' });
  assert.equal(PV.toMarkdown(p), '# Code Reviewer\n\nReview this:\n\n- bugs\n- style\n');
});

test('toMarkdown adds no heading when the text already has one, has none, or starts with front matter', () => {
  const own = PV.normalizePrompt({ title: 'Skill', content: '## Writing skill\nBe brief.' });
  assert.equal(PV.toMarkdown(own), '## Writing skill\nBe brief.\n');
  const untitled = PV.normalizePrompt({ title: '', content: 'Summarize this text.\nUse bullets.' });
  assert.equal(PV.toMarkdown(untitled), 'Summarize this text.\nUse bullets.\n');
  const skill = PV.normalizePrompt({ title: 'My skill', content: '---\nname: my-skill\ndescription: Does things\n---\n\nSteps…' });
  assert.equal(PV.toMarkdown(skill), '---\nname: my-skill\ndescription: Does things\n---\n\nSteps…\n');
  const indented = PV.normalizePrompt({ title: '', content: '\n    code first' });
  assert.equal(PV.toMarkdown(indented), '    code first\n');
});

test('toMarkdown can export filled-in text and handles a title with no text', () => {
  const p = PV.normalizePrompt({ title: 'Email', content: 'Write to {{name}}.' });
  assert.equal(PV.toMarkdown(p, PV.fillVariables(p.content, { name: 'Sam' })), '# Email\n\nWrite to Sam.\n');
  assert.equal(PV.toMarkdown(PV.normalizePrompt({ title: 'Just a title' })), '# Just a title\n');
});

test('markdownFileName makes a safe Windows file name', () => {
  const name = (title, content) => PV.markdownFileName(PV.normalizePrompt({ title, content: content || '' }));
  assert.equal(name('Code Reviewer'), 'Code Reviewer.md');
  assert.equal(name('What/is: this? <a|b> "x"*'), 'What is this a b x.md');
  assert.equal(name('Ends with dots...'), 'Ends with dots.md');
  assert.equal(name('', '\n## Heading line\nbody'), 'Heading line.md');
  assert.equal(name('', ''), 'Prompt.md');
  assert.equal(name('???'), 'Prompt.md');
  assert.equal(name('con'), 'con prompt.md');
  assert.equal(name('COM1'), 'COM1 prompt.md');
  assert.equal(name('x'.repeat(200)).length, 83);
});
