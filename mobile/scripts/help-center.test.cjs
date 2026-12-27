const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const loaded = new Map();
function load(file) {
  if (loaded.has(file)) return loaded.get(file).exports;
  const mod = new Module(file, module);
  loaded.set(file, mod);
  mod.paths = module.paths;
  mod.require = name => name.startsWith('.') ? load(path.resolve(path.dirname(file), name + '.ts')) : require(name);
  mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, file);
  return mod.exports;
}
const feature = name => load(path.join(root, 'src/features/help', name + '.ts'));
const data = feature('helpData');
const { markdownBlocks } = feature('helpMarkdown');
const bundle = feature('helpBundle.generated');

test('bundle matches local documents and all four categories', () => {
  assert.equal(bundle.helpIndexText, fs.readFileSync(path.join(root, 'assets/help/index.json'), 'utf8'));
  assert.equal(data.helpData.hasErrors, false);
  assert.equal(data.helpData.articles.length, 9);
  assert.equal(data.helpCategories.length, 4);
  for (const article of data.helpData.articles) {
    assert.equal(bundle.helpArticleText[article.path], fs.readFileSync(path.join(root, 'assets/help', article.path), 'utf8'));
    assert.ok(markdownBlocks(data.articleContent(article.id)).some(block => block.kind === 'heading'));
  }
  for (const category of data.helpCategories) assert.ok(data.helpData.articles.some(a => a.category === category.id));
});
test('search matches Vietnamese with and without accents and case', () => {
  for (const term of ['HÀNH TRÌNH', 'hanh trinh', 'THANH TOAN', 'thanh toán', 'tram sac', 'Trạm sạc'])
    assert.ok(data.searchHelp(data.helpData.articles, term).length, term);
  assert.equal(data.searchHelp(data.helpData.articles, 'zzzzzzzz').length, 0);
  assert.equal(data.searchHelp(data.helpData.articles, '').length, 9);
});
test('invalid index, missing or empty content and duplicate ids are handled', () => {
  assert.equal(data.readHelpData('{', {}).hasErrors, true);
  const entry = data.helpData.articles[0];
  const index = JSON.stringify({ articles: [entry, entry] });
  assert.equal(data.readHelpData(index, bundle.helpArticleText).articles.length, 0);
  assert.equal(data.readHelpData(JSON.stringify({ articles: [entry] }), { [entry.path]: ' ' }).hasErrors, true);
  assert.equal(data.readHelpData(JSON.stringify({ articles: [entry] }), {}).articles.length, 0);
  assert.equal(data.articleContent('missing'), undefined);
});
test('Markdown block types and navigation files exist', () => {
  assert.deepEqual(markdownBlocks('# Tiêu đề\n\nĐoạn **đậm**\n\n- Mục\n1. Mục\n> Trích dẫn').map(b => b.kind),
    ['heading', 'paragraph', 'item', 'item', 'quote']);
  for (const route of ['index.tsx', 'category/[category].tsx', 'article/[id].tsx'])
    assert.ok(fs.existsSync(path.join(root, 'app/help', route)));
});
