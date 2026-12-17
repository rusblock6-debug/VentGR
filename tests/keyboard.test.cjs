const { createHarness } = require('./dom-harness.cjs');
const {
  assert,
  fs,
  vm,
  source,
  dom,
  w,
  context,
  downloads,
  model,
  requests,
  run,
  change,
  click,
  tick,
  waitFor,
} = createHarness();

const parse = (text) => {
  const box = w.document.createElement('div');
  box.innerHTML = run('readerText(' + JSON.stringify(text) + ',true)');
  return box;
};
const text = 'Для отмены нажмите Ctrl+Z. Повторите Ctrl+Shift+Z или Ctrl+Y.';
const box = parse(text);
assert.deepEqual(
  [...box.querySelectorAll('kbd')].map((n) => n.textContent),
  ['Ctrl', 'Z', 'Ctrl', 'Shift', 'Z', 'Ctrl', 'Y'],
);
assert.equal(box.querySelectorAll('.key-combination').length, 3);
assert.equal(box.textContent, text.replace(/\+/g, ' + '));
assert.equal(box.querySelectorAll('kbd kbd').length, 0);
assert.deepEqual(
  [
    ...parse('Enter Esc Delete Tab Ctrl Shift Alt F1 F12 ↑ и ↓; клавишами W, A, S, D.').querySelectorAll(
      'kbd',
    ),
  ].map((n) => n.textContent),
  ['Enter', 'Esc', 'Delete', 'Tab', 'Ctrl', 'Shift', 'Alt', 'F1', 'F12', '↑', '↓', 'W', 'A', 'S', 'D'],
);
const plain =
  'X, Y и Z; R и S; «Горячие клавиши». Controller Escaping CtrlText F120 <img src=x onerror=alert(1)>';
assert.equal(parse(plain).querySelectorAll('kbd,img').length, 0);
assert.equal(parse(plain).textContent, plain);
const content = {
  paragraphs: ['Ctrl+Z'],
  warnings: ['Esc'],
  note: 'Enter',
  items: ['Delete'],
  table: { columns: ['Клавиша'], rows: [['Ctrl+Shift+Z']] },
  steps: [],
  images: [],
  videos: [],
};
const holder = w.document.createElement('div');
holder.innerHTML = run('renderBody(' + JSON.stringify(content) + ')');
assert.equal(holder.querySelectorAll('kbd').length, 8);
holder.innerHTML = run(
  'tableHtml({columns:["Команда","Исходное сочетание"],rows:[["Показать всё","Home"],["Показать выделенное","F"]]})',
);
assert.deepEqual(
  [...holder.querySelectorAll('kbd')].map((n) => n.textContent),
  ['Home', 'F'],
);
const data = fs.existsSync('/content/data.json')
  ? JSON.parse(fs.readFileSync('/content/data.json', 'utf8'))
  : model;
w.guideData = data;
run('appData=guideData');
let articles = 0,
  occurrences = 0;
for (const section of data.sections)
  for (const article of section.articles) {
    if (section.hidden || article.hidden) continue;
    w.guideArticle = article;
    const articleBox = w.document.createElement('div');
    articleBox.innerHTML = run('renderArticle(guideArticle,true)');
    assert.equal(articleBox.querySelectorAll('kbd kbd').length, 0, article.id);
    // Every named key and chord in rendered body text must be inside a keycap.
    const walker = w.document.createTreeWalker(articleBox, w.NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode()))
      if (!node.parentElement.closest('kbd,script,style,h1,h2,h3,h4,h5,h6,a,button')) {
        assert.equal(
          parse(node.textContent).querySelectorAll('kbd').length,
          0,
          article.id + ': ' + node.textContent,
        );
      }
    occurrences += articleBox.querySelectorAll('kbd').length;
    articles++;
  }
console.log(JSON.stringify({ articles, keycaps: occurrences }));
