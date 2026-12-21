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
    'appData=JSON.parse(JSON.stringify(fixture));appData.sections[0].layout="articles";appData.sections[0].articles[0].navigation_title="Создать проект";appData.sections[0].articles[1].navigation_title="Открыть проект";sessionContext={editor:true,authenticated:true};',
  );
  w.location.hash = '#section-one';
  await tick();
  run('renderRoute()');
  assert.equal(w.document.querySelectorAll('.instruction-index li').length, 2);
  assert.equal(w.document.querySelectorAll('#dynamic-content article').length, 0);
  assert.equal(w.document.querySelectorAll('#dynamic-content video').length, 0);
  assert.equal(w.document.querySelector('#sidebar-nav [data-page-anchor="step-start"]'), null);
  assert.ok(w.document.querySelector('#sidebar-nav details[data-toc="section-one"]'));
  assert.equal(w.document.querySelector('#sidebar-nav details[data-toc="article-one"]'), null);
  assert.equal(
    w.document.querySelector('#sidebar-nav [data-anchor="article-one"]').textContent,
    'Создать проект',
  );
  assert.equal(w.document.querySelector('#sidebar-nav [aria-current="page"]').dataset.anchor, 'section-one');
  click('.instruction-index a[href="#article-one"]');
  await tick();
  assert.equal(w.document.querySelectorAll('#dynamic-content article').length, 1);
  assert.equal(w.document.querySelector('#article-one h2').textContent, 'Статья');
  assert.ok(w.document.getElementById('step-start'));
  w.document.getElementById('content-view').dispatchEvent(new w.Event('scroll'));
  const active = w.document.querySelector('#sidebar-nav [aria-current]');
  assert.equal(active.dataset.anchor, 'article-one');
  click('#article-one .reader-related a');
  await tick();
  assert.equal(w.document.querySelectorAll('#dynamic-content article').length, 1);
  assert.ok(w.document.getElementById('article-two'));
  assert.equal(w.document.getElementById('article-one'), null);
  w.location.hash = '#section-one/step-start';
  await tick();
  assert.ok(w.document.getElementById('step-start'));
  assert.equal(w.document.querySelectorAll('#dynamic-content article').length, 1);
  run('search("Создать проект")');
  assert.ok(run('searchResults.some(r=>r.href==="#article-one")'));
  run('search("Воздух сеть")');
  assert.ok(run('searchResults.some(r=>r.href==="#article-one")'));
  run('clearSearch()');
  click('.breadcrumbs a[href="#section-one"]');
  await tick();
  assert.equal(w.document.querySelectorAll('.instruction-index li').length, 2);
  run('appData.sections[0].articles[0].navigation_title="<img src=x onerror=alert(1)>";renderRoute()');
  assert.equal(w.document.querySelectorAll('.instruction-index img,#sidebar-nav img').length, 0);
  assert.ok(w.document.querySelector('.instruction-index').textContent.includes('<img src=x'));
  run(
    'editorState={data:appData,permissions:[],dirty:false};editorPage="articles";editorSection=0;editorArticle=0;byId("dynamic-content").innerHTML=editorPageHtml();',
  );
  assert.ok(w.document.querySelector('[data-field="sections/0/layout"]'));
  assert.ok(w.document.querySelector('[data-field="sections/0/articles/0/navigation_title"]'));
  run('appData.sections[0].layout="continuous";renderRoute()');
  assert.equal(w.document.querySelectorAll('#dynamic-content article').length, 2);
  assert.equal(w.document.querySelector('#sidebar-nav details[data-toc="article-one"]'), null);
  assert.ok(w.document.querySelector('#sidebar-nav [data-anchor="article-two"]'));
  run(
    'appData=JSON.parse(JSON.stringify(fixture));appData.sections[0].layout="articles";Object.assign(appData.references[0],{directory:"formulas",directory_title:"Формулы"});readingReturn=null;referenceReturn=null;pendingReferenceReturn=null;history.replaceState({},"","#@references/formulas");renderRoute()',
  );
  const field = w.document.getElementById('reference-search');
  field.value = 'Расход';
  field.dispatchEvent(new w.Event('input', { bubbles: true }));
  w.document.getElementById('content-view').scrollTop = 137;
  click('#reference-results #ref-one .doc-link');
  await waitFor(() => !!w.document.querySelector('#dynamic-content #article-one'));
  assert.equal(
    w.document.querySelectorAll('[data-reference-return]').length,
    3,
    JSON.stringify({
      hash: w.location.hash,
      state: w.history.state,
      origin: run('referenceReturn'),
      pending: run('pendingReferenceReturn'),
    }),
  );
  assert.equal(w.document.querySelectorAll('[data-instruction-list]').length, 0);
  assert.equal(
    w.document.querySelector('#dynamic-content [data-reference-return]').getAttribute('href'),
    '#@references/formulas/ref-one',
  );
  assert.equal(w.document.querySelector('#dynamic-content [data-reference-return]').textContent, '← Назад');
  run('referenceReturn=null;pendingReferenceReturn=null;renderRoute()');
  assert.ok(w.document.querySelector('[data-reference-return]'));
  w.location.hash = '#section-one/step-start';
  await tick();
  assert.ok(w.document.querySelector('[data-reference-return]'));
  click('#article-one .reader-related a');
  await tick();
  assert.ok(w.document.getElementById('article-two'));
  assert.ok(w.document.querySelector('[data-reference-return]'));
  click('#dynamic-content [data-reference-return]');
  await tick();
  assert.equal(w.location.hash, '#@references/formulas/ref-one');
  assert.equal(w.document.getElementById('reference-search').value, 'Расход');
  assert.equal(w.document.getElementById('content-view').scrollTop, 137);
  w.history.back();
  await tick();
  await tick();
  assert.ok(w.document.getElementById('article-two'));
  assert.ok(w.document.querySelector('[data-reference-return]'));
  w.history.forward();
  await tick();
  await tick();
  assert.equal(w.location.hash, '#@references/formulas/ref-one');
  assert.equal(w.document.getElementById('reference-search').value, 'Расход');
  click('#section-tabs a[href="#section-one"]');
  await tick();
  click('.instruction-index a[href="#article-one"]');
  await tick();
  assert.equal(w.document.querySelectorAll('[data-reference-return]').length, 0);
  assert.ok(w.document.querySelector('[data-instruction-list]'));
  run('appData.sections[0].articles[0].reference_ids=["ref-one"];renderRoute()');
  click('[data-reference-ids]');
  click('#references-dialog #ref-one .doc-link');
  await tick();
  assert.ok(!w.document.getElementById('references-dialog').open);
  assert.ok(w.document.querySelector('[data-reference-return]'));
  click('#dynamic-content [data-reference-return]');
  await tick();
  assert.equal(w.location.hash, '#@references/formulas/ref-one');
  console.log(
    'Navigation DOM: article routes, reference origin, selected formula, retained filter/scroll, history, reload context, related articles and panel links - OK',
  );
  dom.window.close();
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
