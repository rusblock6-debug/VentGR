const { createHarness } = require('./dom-harness.cjs');
const { assert, dom, w, requests, downloads, run, click, tick } = createHarness();

(async () => {
  run(`
    appData=JSON.parse(JSON.stringify(fixture));
    const projects=appData.sections[0];
    Object.assign(projects,{id:'projects',title:'Общее руководство',layout:'articles',
      navigation_groups:[{id:'project-topic',title:'Проекты'}]});
    projects.articles.forEach(a=>a.navigation_group='project-topic');
    const model={id:'model',title:'Построение схемы',layout:'articles',articles:[
      {id:'branch-article',title:'Создать ветвь',steps:[],paragraphs:['Ветвь']} ]};
    const results={id:'results',title:'Расчёт и анализ',layout:'articles',articles:[
      {id:'calculate-article',title:'Выполнить расчёт',steps:[],paragraphs:['Расчёт']} ]};
    const first={id:'first-calculation',title:'Первый расчёт',layout:'articles',articles:[
      {id:'demo-article',title:'Подготовка проекта',steps:[],paragraphs:['Демо']} ]};
    appData.sections=[first,projects,model,results];
    appData.section_groups=[{id:'guide',title:'Руководство',sections:['projects','model','results']}];
  `);
  w.location.hash = '#guide';
  await tick();
  assert.deepEqual([...w.document.querySelectorAll('#section-tabs a')].map(a=>a.textContent),
    ['Главная', 'Руководство', 'Первый расчёт', 'Справочники']);
  assert.deepEqual([...w.document.querySelectorAll('.instruction-index a')].map(a=>a.hash),
    ['#projects', '#model', '#results']);
  assert.ok(w.document.querySelector('#sidebar-nav [data-toc-pdf="guide"][data-toc-section="true"]'));
  const tree = w.document.querySelector('#sidebar-nav [data-toc="guide"]');
  const navigation = w.document.getElementById('sidebar-nav');
  const guideOnly = () => {
    assert.ok(navigation.querySelector('[data-toc="guide"]'));
    assert.equal(navigation.querySelector('[data-toc="first-calculation"]'), null);
    assert.equal(navigation.querySelector('[data-toc="@references"]'), null);
  };
  guideOnly();
  for (const id of ['article-one','branch-article','calculate-article'])
    assert.ok(navigation.querySelector('[data-anchor="'+id+'"]'));
  for (const id of ['demo-article','ref-one'])
    assert.equal(navigation.querySelector('[data-anchor="'+id+'"]'), null);
  for (const branch of navigation.querySelectorAll('details[data-toc]'))
    assert.equal(branch.open, branch === tree);
  const modelTree = navigation.querySelector('[data-toc="model"]');
  modelTree.open = true;
  modelTree.dispatchEvent(new w.Event('toggle'));
  navigation.scrollTop = 111;
  click('.instruction-index a[href="#model"]');
  await tick();
  guideOnly();
  assert.ok(w.document.querySelector('#section-tabs a[href="#guide"][aria-current="page"]'));
  assert.ok(w.document.querySelector('.breadcrumbs a[href="#guide"]'));
  assert.ok(w.document.querySelector('.instruction-index a[href="#branch-article"]'));
  assert.equal(navigation.querySelector('[data-toc="guide"]'), tree);
  assert.equal(navigation.scrollTop, 111);
  assert.equal(modelTree.open, true);
  click('#sidebar-nav .sidebar-return-link');
  await tick();
  assert.equal(w.location.hash, '#guide');
  w.location.hash = '#projects/step-start';
  await tick();
  assert.ok(w.document.getElementById('article-one'));
  assert.equal(navigation.querySelector('[data-toc="projects"]').open,true);
  assert.equal(navigation.querySelector('[data-toc="project-topic"]').open,true);
  assert.ok(w.document.querySelector('.breadcrumbs a[href="#guide"]'));
  click('#sidebar-nav [data-instruction-list]');
  await tick();
  assert.equal(w.location.hash, '#projects');
  assert.ok(w.document.getElementById('project-topic'));
  w.location.hash = '#results';
  await tick();
  click('.instruction-index a[href="#calculate-article"]');
  await tick();
  assert.ok(w.document.getElementById('calculate-article'));
  assert.equal(navigation.querySelector('[data-toc="results"]').open,true);
  assert.equal(navigation.querySelector('[data-anchor="calculate-article"]').getAttribute('aria-current'),'page');
  w.location.hash = '#first-calculation';
  await tick();
  assert.ok(w.document.querySelector('#section-tabs a[href="#first-calculation"][aria-current="page"]'));
  assert.equal(w.document.querySelector('.breadcrumbs a[href="#guide"]'), null);
  assert.equal(navigation.querySelector('[data-toc="guide"]'), null);
  assert.equal(navigation.querySelector('[data-toc="@references"]'), null);
  assert.equal(navigation.querySelector('[data-toc="first-calculation"]').open, true);
  w.location.hash = '#guide';
  await tick();
  guideOnly();
  assert.equal(navigation.querySelector('[data-toc="project-topic"]').open,false);
  w.location.hash = '#@references/parameters/ref-one';
  await tick();
  assert.equal(navigation.querySelector('[data-toc="guide"]'), null);
  assert.equal(navigation.querySelector('[data-toc="first-calculation"]'), null);
  assert.ok(navigation.querySelector('[data-anchor="ref-one"]'));
  assert.equal(navigation.querySelector('[data-toc="@references"]').open,true);
  w.location.hash = '#home';
  await tick();
  const homeTree = navigation.querySelector('[data-toc="guide"]');
  assert.ok(homeTree);
  assert.ok(navigation.querySelector('[data-toc="first-calculation"]'));
  assert.ok(navigation.querySelector('[data-toc="@references"]'));
  for (const branch of navigation.querySelectorAll('details[data-toc]'))
    assert.equal(branch.open,false,'Home branches must start collapsed: '+branch.dataset.toc);
  click('#sidebar-hide');
  click('#sidebar-show-btn');
  assert.equal(navigation.querySelector('[data-toc="guide"]'),homeTree);
  assert.equal(homeTree.open,false);
  w.location.hash = '#guide';
  await tick();
  guideOnly();

  run('openPdfExportModal()');
  const list = w.document.getElementById('pdf-export-list');
  assert.equal(list.querySelector('.pdf-export-role-title').textContent, 'Руководство');
  assert.equal(list.querySelectorAll(':scope > .pdf-export-group').length, 4);
  assert.equal(list.querySelectorAll('.pdf-export-group .pdf-export-group').length, 0);
  assert.equal(list.querySelector('[data-section="guide"]'), null);
  for (const id of ['projects', 'model', 'results'])
    click('[data-section="' + id + '"] > summary > .pdf-export-group-cb');
  assert.equal(list.querySelector('input[value="demo-article"]').checked, false);
  assert.equal(run('exportQuery().get("section")'), 'guide');
  assert.equal(w.document.getElementById('pdf-export-hint').textContent, 'Руководство');
  click('[data-section="model"] > summary > .pdf-export-group-cb');
  assert.equal(w.document.getElementById('pdf-export-selectall').indeterminate, true);
  assert.equal(list.querySelector('input[value="article-one"]').checked, true);
  assert.equal(list.querySelector('input[value="branch-article"]').checked, false);
  click('[data-section="model"] > summary > .pdf-export-group-cb');
  const fetch = w.fetch;
  const filenames = {
    'api/export/word?section=guide': 'Руководство.docx',
    'api/export/pdf?section=guide': 'Руководство.pdf',
  };
  w.fetch = async (...args) => {
    const response = await fetch(...args);
    if (filenames[args[0]]) {
      response.headers = new Map([
        ['content-disposition', "attachment; filename*=UTF-8''" + encodeURIComponent(filenames[args[0]])],
      ]);
    }
    return response;
  };
  await run('downloadSelectedDocx()');
  assert.ok(requests.some(r=>r.url==='api/export/word?section=guide'));
  assert.ok(downloads.some(d=>d.name==='Руководство.docx'));
  await run('downloadTocPdf(document.querySelector(\'[data-toc-pdf="guide"]\'))');
  assert.ok(requests.some(r=>r.url==='api/export/pdf?section=guide'));
  assert.ok(downloads.some(d=>d.name==='Руководство.pdf'));

  run('openPdfExportModal()');
  click('[data-section="model"] > summary > .pdf-export-group-cb');
  assert.equal(run('exportQuery().get("section")'), 'model');
  assert.equal(w.document.getElementById('pdf-export-hint').textContent, 'Построение схемы');
  run('closePdfExportModal()');
  run(`
    editorState={data:JSON.parse(JSON.stringify(appData)),permissions:[],dirty:false};
    sessionContext={editor:true,authenticated:true};
    editorPage='articles';editorSection=2;editorArticle=0;editorVariant='base';
  `);
  w.location.hash = '#@editor';
  await tick();
  click('[data-list-action="up"][data-path="sections"][data-index="2"]');
  assert.equal(run('editorState.data.section_groups[0].sections.join(",")'), 'model,projects,results');
  click('[data-list-action="delete"][data-path="sections"][data-index="1"]');
  assert.equal(run('editorState.data.section_groups[0].sections.join(",")'), 'projects,results');
  run('appData.sections=appData.sections.filter(s=>s.id!=="results")');
  w.location.hash = '#guide';
  await tick();
  assert.equal(w.document.querySelector('.instruction-index a[href="#results"]'), null);
  run('appData.section_groups[0].title="<img src=x onerror=alert(1)>";renderRoute()');
  assert.equal(w.document.querySelector('#section-tabs img,.breadcrumbs img'), null);
  run('appData.sections=appData.sections.filter(s=>s.id==="first-calculation");renderRoute()');
  assert.equal(w.document.querySelector('#section-tabs a[href="#guide"]'), null);
  assert.equal(w.document.querySelector('#sidebar-nav a[href="#model"]'), null);
  console.log('Section groups DOM: four tabs, legacy routes, parent navigation, PGR export headings, section selection and partial copies - OK');
  dom.window.close();
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
