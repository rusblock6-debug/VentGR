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

(async () => {
  run(
    'appData=JSON.parse(JSON.stringify(fixture));const s=appData.sections[0];s.layout="articles";s.navigation_groups=[{id:"topic-first",title:"Projects"},{id:"topic-second",title:"Settings"}];s.articles[0].navigation_group="topic-first";s.articles[1].navigation_group="topic-second";s.articles[0].navigation_title="Create project";s.articles[0].steps[0].navigation_title="Open project";s.articles[0].table.id="table-first";s.articles[0].table.navigation_title="Check values";sessionContext={editor:true,authenticated:true};',
  );
  w.location.hash = '#section-one';
  await tick();
  assert.equal(w.document.querySelectorAll('.instruction-topic').length, 2);
  assert.equal(w.document.querySelectorAll('.instruction-index li').length, 2);
  assert.equal(w.document.querySelectorAll('#sidebar-nav [data-page-anchor^="topic-"]').length, 2);
  assert.ok(w.document.querySelector('#sidebar-nav [data-anchor="article-one"]'));
  assert.equal(w.document.querySelector('#sidebar-nav [data-page-anchor="step-start"]'), null);
  assert.equal(w.document.querySelector('#sidebar-nav [data-page-anchor="table-first"]'), null);
  assert.equal(w.document.querySelector('#sidebar-nav [data-toc="article-one"]'), null);
  const tree = w.document.querySelector('#sidebar-nav [data-toc="section-one"]');
  const treeAnchors = [...w.document.querySelectorAll('#sidebar-nav [data-anchor]')].map(a=>a.dataset.anchor);
  w.document.getElementById('sidebar-nav').scrollTop = 177;
  const sibling = w.document.querySelector('#sidebar-nav [data-toc="topic-second"]');
  sibling.open = false;
  sibling.dispatchEvent(new w.Event('toggle'));
  const index = w.document.querySelector('.instruction-index'),
    length = w.history.length;
  w.HTMLElement.prototype.scrollIntoView = function () {
    w.lastScrolled = this.id;
  };
  click('#sidebar-nav [data-page-anchor="topic-second"]');
  assert.equal(w.lastScrolled, 'topic-second');
  assert.equal(w.history.length, length);
  assert.equal(w.document.querySelector('.instruction-index'), index);
  assert.equal(sibling.open, true);
  sibling.open = false;
  sibling.dispatchEvent(new w.Event('toggle'));
  click('.instruction-index a[href="#article-one"]');
  await tick();
  assert.ok(w.document.getElementById('article-one'));
  assert.equal(w.document.querySelector('#sidebar-nav [data-toc="section-one"]'), tree);
  assert.deepEqual([...w.document.querySelectorAll('#sidebar-nav [data-anchor]')].map(a=>a.dataset.anchor), treeAnchors);
  assert.equal(w.document.getElementById('sidebar-nav').scrollTop, 177);
  assert.equal(sibling.open, false);
  assert.ok(w.document.getElementById('table-first'));
  assert.equal(w.document.querySelector('#step-start h2').textContent.trim(), '1. Начало');
  w.location.hash = '#section-one/step-start';
  await tick();
  assert.equal(w.lastScrolled, 'step-start');
  assert.ok(w.document.getElementById('article-one'));
  assert.equal(w.document.querySelector('#sidebar-nav [aria-current]').dataset.anchor, 'article-one');
  assert.equal(w.document.querySelector('#sidebar-nav [data-toc="section-one"]'), tree);
  w.location.hash = '#section-one/table-first';
  await tick();
  assert.equal(w.lastScrolled, 'table-first');
  assert.ok(w.document.getElementById('article-one'));
  assert.equal(w.document.querySelector('#sidebar-nav [aria-current]').dataset.anchor, 'article-one');
  click('#sidebar-nav [data-instruction-list]');
  await tick();
  assert.equal(w.document.querySelectorAll('.instruction-topic').length, 2);
  w.location.hash = '#section-one/table-first';
  await tick();
  assert.ok(w.document.getElementById('article-one'));
  assert.equal(w.lastScrolled, 'table-first');
  w.location.hash = '#section-one/topic-second';
  await waitFor(() => w.document.querySelectorAll('.instruction-topic').length === 2);
  assert.equal(w.document.querySelectorAll('#dynamic-content article').length, 0);
  assert.equal(w.document.querySelectorAll('.instruction-topic').length, 2);
  run('appData.sections[0].navigation_groups[0].title="<img src=x onerror=alert(1)>";renderRoute()');
  assert.equal(w.document.querySelectorAll('.instruction-topic img,#sidebar-nav img').length, 0);
  run('appData.sections[0].articles[0].audiences=["reader"];audience="reader";renderRoute()');
  assert.equal(w.document.querySelectorAll('.instruction-topic').length, 1);
  assert.equal(w.document.querySelectorAll('#sidebar-nav [data-page-anchor^="topic-"]').length, 1);
  assert.equal(w.document.querySelector('#sidebar-nav [data-anchor="article-two"]'), null);
  assert.ok(w.document.querySelector('#sidebar-nav [data-anchor="article-one"]'));
  run(
    'audience="";editorState={data:appData,permissions:[],dirty:false};editorPage="articles";editorSection=0;editorArticle=0;',
  );
  w.location.hash = '#@editor';
  await tick();
  assert.ok(w.document.querySelector('[data-field="sections/0/navigation_groups/0/title"]'));
  assert.ok(w.document.querySelector('[data-field="sections/0/articles/0/navigation_group"]'));
  assert.ok(w.document.querySelector('[data-field="sections/0/articles/0/steps/0/navigation_title"]'));
  const table = w.document.querySelector('[data-table="sections/0/articles/0/table"]');
  table.value = 'Value\tUnit\nTwo\tm';
  table.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(run('editorState.data.sections[0].articles[0].table.id'), 'table-first');
  assert.equal(run('editorState.data.sections[0].articles[0].table.navigation_title'), 'Check values');
  console.log(
    'Navigation topics DOM: grouped index, article-level tree, retained branch state and scroll, unchanged instructions, stable page during jumps, history, table anchors, audience filtering, escaping and retained editor metadata - OK',
  );
  dom.window.close();
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
