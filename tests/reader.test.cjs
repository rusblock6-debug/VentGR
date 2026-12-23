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
  run('appData=fixture;sessionContext={editor:true,authenticated:true};renderRoute();');
  assert.ok(w.document.querySelector('.home-cover'));
  assert.equal(w.document.querySelectorAll('.home-cover p').length, 0);
  w.location.hash = '#article-one';
  await tick();
  assert.ok(w.document.getElementById('article-one'));
  assert.equal(w.document.querySelectorAll('.breadcrumbs').length, 1);
  assert.equal(w.document.querySelectorAll('img[src="x"]').length, 0);
  assert.ok(w.document.querySelector('.term'));
  assert.ok(w.document.querySelector('details[data-toc="section-one"]'));
  assert.equal(w.document.querySelector('details[data-toc="article-one"]'), null);
  assert.ok(w.document.querySelector('#sidebar-nav [data-anchor="article-one"]'));
  assert.ok(w.document.querySelector('#sidebar-nav [data-anchor="article-two"]'));
  click('[data-term="term-air"]');
  assert.ok(w.document.getElementById('term-dialog').open);
  assert.ok(w.document.getElementById('term-dialog').textContent.includes('Смесь газов'));

  click('[data-image="media/a.png"]');
  assert.ok(w.document.getElementById('img-modal').open);
  click('#img-nav-next');
  assert.equal(w.document.getElementById('img-modal-counter').textContent, '2 / 2');
  click('.img-zoom-btn[aria-label="Увеличить"]');
  assert.ok(w.document.getElementById('img-modal-src').style.transform.includes('1.5'));
  assert.equal(w.document.getElementById('img-zoom-level').textContent, '150%');
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  assert.equal(w.document.getElementById('img-modal-counter').textContent, '1 / 2');
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: '0', bubbles: true }));
  assert.equal(w.document.getElementById('img-zoom-level').textContent, '100%');
  run('closeImageModal()');
  const inlineVideo = w.document.querySelector('.demo-inline video');
  click('.demo-inline .demo-toggle');
  assert.equal(inlineVideo.paused, false);
  assert.equal(w.document.querySelector('.demo-inline .demo-toggle').dataset.state, 'pause');
  inlineVideo.currentTime = 20;
  inlineVideo.dispatchEvent(new w.Event('timeupdate'));
  assert.ok(w.document.querySelector('.demo-inline .demo-time').textContent.includes('0:20'));
  click('[data-video="media/a.mp4"]');
  assert.ok(w.document.getElementById('demo-player').open);
  assert.equal(w.document.querySelector('#demo-player-stage video'), inlineVideo);
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { code: 'ArrowRight', bubbles: true }));
  assert.equal(inlineVideo.currentTime, 25);
  click('#demo-rate-btn');
  assert.ok(w.document.getElementById('demo-rate').classList.contains('open'));
  click('[data-rate="1.5"]');
  assert.equal(inlineVideo.playbackRate, 1.5);
  assert.equal(w.document.getElementById('demo-rate-btn').textContent, '1,5×');
  click('#demo-player-fs');
  await tick();
  assert.equal(w.document.fullscreenElement, w.document.getElementById('demo-player-frame'));
  run('closeDemoPlayer()');
  assert.equal(inlineVideo.closest('.demo-inline')?.querySelector('video'), inlineVideo);
  assert.equal(inlineVideo.currentTime, 25);
  assert.equal(inlineVideo.paused, true);
  click('#section-tabs a[href="#@references/parameters"]');
  await tick();
  assert.equal(w.location.hash, '#@references/parameters');
  assert.ok(w.document.getElementById('reference-results'));
  assert.equal(w.document.getElementById('reference-index-results'), null);
  run('openReferences()');
  assert.ok(w.document.getElementById('references-dialog').classList.contains('dir-panel'));
  change('panel-reference-search', 'не найдено', 'input');
  assert.equal(w.document.querySelectorAll('#panel-reference-results article').length, 0);
  change('panel-reference-search', 'Расход', 'input');
  assert.ok(w.document.querySelector('#panel-reference-results #ref-one'));
  w.document.getElementById('references-dialog').close();
  click('#pdf-header-btn');
  assert.ok(w.document.getElementById('pdf-export-modal').open);
  assert.ok(w.document.getElementById('pdf-export-download-btn').disabled);
  assert.equal(w.document.querySelectorAll('#pdf-export-modal select').length, 0);
  click('.pdf-export-group-cb');
  assert.equal(w.document.querySelectorAll('.pdf-export-cb:checked').length, 2);
  assert.ok(w.document.getElementById('pdf-export-selectall').checked);
  click('.pdf-export-cb[value="article-two"]');
  assert.ok(w.document.getElementById('pdf-export-selectall').indeterminate);
  assert.ok(run('exportQuery().get("articles")') === 'article-one');
  const savedFetch = w.fetch;
  let resolveExport;
  w.fetch = (url, options) =>
    url.startsWith('api/export/')
      ? new Promise((resolve) => {
          requests.push({ url, options });
          resolveExport = resolve;
        })
      : savedFetch(url, options);
  click('#pdf-export-download-btn');
  assert.ok(w.document.querySelector('#pdf-export-download-btn .pdf-spinner'));
  assert.ok(w.document.getElementById('pdf-export-word-btn').disabled);
  run('closePdfExportModal()');
  assert.ok(w.document.getElementById('pdf-export-modal').open);
  resolveExport({
    ok: true,
    status: 200,
    headers: new Map([['content-disposition', "attachment; filename*=UTF-8''" + encodeURIComponent('Первая_статья.pdf')]]),
    blob: async () => new w.Blob(['pdf']),
  });
  await tick();
  assert.ok(!w.document.getElementById('pdf-export-modal').open);
  assert.ok(downloads.some((x) => x.name === 'Первая_статья.pdf'));
  w.fetch = async (...args) => {
    const response = await savedFetch(...args);
    if (args[0] === 'api/export/html') {
      response.headers = new Map([['content-disposition', "attachment; filename*=UTF-8''" + encodeURIComponent('Справочный_центр.html')]]);
    }
    return response;
  };
  click('#pdf-header-btn');
  click('#pdf-export-selectall');
  await run('downloadSelectedDocx()');
  assert.ok(requests.some((r) => r.url === 'api/export/word'));
  assert.ok(downloads.some((x) => x.name.endsWith('.docx')));
  click('#pdf-header-btn');
  click('#pdf-export-selectall');
  await run('downloadStandaloneHtml()');
  assert.ok(requests.some((r) => r.url === 'api/export/html'));
  assert.ok(downloads.some((x) => x.name === 'Справочный_центр.html'));
  w.fetch = savedFetch;
  click('#pdf-header-btn');
  click('#pdf-export-selectall');
  w.fetch = async () => ({ ok: false, status: 403, json: async () => ({ detail: 'HTML запрещён' }) });
  await run('downloadStandaloneHtml()');
  assert.ok(w.document.getElementById('pdf-export-modal').open);
  assert.ok(w.document.getElementById('pdf-export-hint').textContent.includes('HTML запрещён'));
  assert.ok(!w.document.querySelector('#pdf-export-html-btn .pdf-spinner'));
  assert.ok(run('appData'));
  run('closePdfExportModal()');
  w.fetch = savedFetch;
  change('searchInput', 'Расход', 'input');
  run('search("Расход")');
  assert.ok(w.document.getElementById('searchDropdown').textContent.includes('Справочники'));
  run('openResult(0)');
  await tick();
  assert.ok(w.document.getElementById('ref-one'));
  w.location.hash = '#article-one';
  await tick();
  run('byId("content-view").scrollTop=123');
  w.location.hash = '#article-two';
  await tick();
  w.location.hash = '#article-one';
  await tick();
  assert.equal(w.document.getElementById('content-view').scrollTop, 123);
  w.location.hash = '#@library';
  await tick();
  assert.ok(w.document.getElementById('pdocs').open);
  assert.ok(w.document.querySelector('[data-library-id="file-one"]'));
  assert.ok(w.document.querySelector('.pdocs-group').textContent.includes('Категория'));
  click('[data-library-id="file-one"]');
  assert.ok(w.document.getElementById('document-frame').src.includes('api/documents/file-one/preview'));
  click('.pdocs-check');
  assert.equal(w.document.getElementById('pdocs-get').textContent, 'Скачать (1)');
  click('#pdocs-get');
  await tick();
  assert.ok(requests.some((r) => r.url === 'api/documents/file-one/download'));

  w.location.hash = '#@catalog';
  await tick();
  assert.ok(w.document.getElementById('module-one'));

  w.location.hash = '#article-one';
  await tick();
  assert.equal(w.document.querySelector('[data-toc="@references"]'), null);
  run('renderRoute()');
  assert.equal(w.document.querySelector('[data-toc="@references"]'), null);
  assert.ok(w.document.querySelector('[data-toc="section-one"]'));
  w.document.getElementById('content-view').scrollTop = 45;
  click('#sidebar-hide');
  assert.ok(w.document.getElementById('sidebar-wrapper').classList.contains('collapsed'));
  click('#sidebar-show-btn');
  assert.ok(!w.document.getElementById('sidebar-wrapper').classList.contains('collapsed'));
  const separator = w.document.getElementById('resize-handle');
  const widthBefore = parseInt(w.document.getElementById('sidebar-wrapper').style.width);
  separator.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  assert.equal(parseInt(w.document.getElementById('sidebar-wrapper').style.width), widthBefore + 16);
  change('searchInput', 'Воздух', 'input');
  run('search("Воздух")');
  assert.ok(w.document.querySelector('mark.search-hl'));
  run('openResult(0)');
  await tick();
  assert.ok(run('historyQueries().includes("Воздух")'));
  run('clearSearch()');
  assert.equal(w.document.querySelectorAll('mark.search-hl').length, 0);
  w.location.hash = '#home';
  await tick();
  click('[data-changed]');
  await tick();
  assert.ok(w.document.querySelector('#article-one.changed-article'));
  run(
    'appData=JSON.parse(JSON.stringify(appData));appData.sections[0].articles[0].title="Переименованная статья";appData.sections[0].articles.reverse();renderRoute()',
  );
  assert.ok(w.document.getElementById('article-one'));
  assert.ok(w.document.querySelector('.breadcrumbs').textContent.includes('Переименованная статья'));
  run('appData=JSON.parse(JSON.stringify(fixture));changedArticles.clear();renderRoute()');

  w.location.hash = '#@editor';
  await tick();
  await tick();
  assert.ok(w.document.getElementById('editor-page'));
  const title = w.document.querySelector('[data-field="sections/0/articles/0/title"]');
  assert.ok(title);
  title.value = 'Новое название';
  title.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(run('editorState.data.sections[0].articles[0].title'), 'Новое название');
  assert.ok(run('editorState.dirty'));
  const table = w.document.querySelector('[data-table]');
  table.value = 'Колонка\tЗаголовок\nЯчейка\tВторая';
  table.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(run('editorState.data.sections[0].articles[0].table.columns.length'), 2);
  click('[data-add="step"]');
  await tick();
  assert.equal(run('editorState.data.sections[0].articles[0].steps.length'), 2);
  change('editor-variant', 'mvp');
  click('[data-variant-create]');
  await tick();
  assert.ok(run('editorState.data.sections[0].articles[0].variants.mvp'));
  click('[data-editor-action="validate"]');
  await tick();
  assert.ok(w.document.getElementById('editor-status').textContent.includes('Проверка пройдена'));
  click('[data-editor-action="preview"]');
  await tick();
  assert.ok(w.document.getElementById('editor-preview-content').textContent.includes('Статья'));
  w.document.getElementById('editor-preview-dialog').close();
  click('[data-editor-action="save"]');
  await tick();
  await tick();
  const save = requests.find((x) => x.url === 'api/editor' && x.options.method === 'PUT');
  assert.ok(save);
  assert.equal(save.options.headers['If-Match'], 'a'.repeat(64));
  assert.equal(JSON.parse(save.options.body).sections[0].articles[0].title, 'Новое название');
  change('editor-page', 'json');
  const advanced = w.document.getElementById('editor-json');
  advanced.value = '{bad';
  advanced.dispatchEvent(new w.Event('input', { bubbles: true }));
  click('[data-editor-action="save"]');
  await tick();
  assert.ok(w.document.getElementById('editor-status').textContent.includes('синтаксическая ошибка'));
  run('editorState=null');
  w.location.hash = '#home';
  await tick();
  run(
    'offline={data:fixture,media:{"media/a.png":"data:image/png;base64,abc"},previews:{}};sessionContext={};appData=fixture;renderRoute()',
  );
  assert.ok(!w.document.querySelector('[data-action="export"]'));
  assert.equal(run('mediaHref("media/a.png")'), 'data:image/png;base64,abc');
  let offlineFetches = 0;
  w.fetch = async () => {
    offlineFetches++;
    throw Error('Network disabled');
  };
  await run('init()');
  assert.equal(offlineFetches, 0);
  assert.ok(w.document.querySelector('.home-cover'));
  w.fetch = async () => ({
    ok: false,
    status: 403,
    json: async () => ({ detail: 'Автономная выдача запрещена' }),
  });
  await run('api("api/export/html").catch(()=>{})');
  assert.ok(run('appData')); // policy failure does not log the reader out

  run(
    'offline=null;appData=fixture;sessionContext={editor:true,authenticated:true};renderRoute();openLibrary();openImage("media/a.png");openPdfExportModal();openReferences()',
  );

  w.fetch = async () => ({ ok: false, status: 401, json: async () => ({ detail: 'Сеанс истёк' }) });
  await run('api("api/context").catch(()=>{})');
  assert.equal(run('appData'), null);
  assert.equal(run('editorState'), null);
  assert.equal(w.document.getElementById('sidebar-nav').childElementCount, 0);
  assert.equal(run('galleryEls.length'), 0);
  assert.equal(w.document.getElementById('pdf-export-list').childElementCount, 0);
  assert.equal(w.document.getElementById('references-dialog'), null);
  assert.equal(w.document.getElementById('pdocs-list').childElementCount, 0);
  assert.equal(w.document.getElementById('img-modal-src').getAttribute('src'), null);
  run(`
    appData=JSON.parse(JSON.stringify(fixture));
    sessionContext={editor:false,authenticated:false};
    appData.sections[0].layout='articles';
    appData.sections[0].navigation_groups=[{id:'topic-actions',title:'Действия'}];
    Object.assign(appData.sections[0].articles[0],{
      navigation_group:'topic-actions',
      paragraphs:[],items:[],blocks:[],images:[],videos:[],table:null,note:null,
      steps:[
        {id:'sign-in-action',title:'Введите данные и нажмите «Войти».',navigation_title:'Войти',text:'',
         images:[{src:'media/login-full.png',preview_src:'media/login-fields.png',caption:'Вход'}]},
        {id:'sign-out-action',title:'Выберите «Выйти».',navigation_title:'Выйти',text:''},
        {id:'detailed-step',title:'Проверьте параметры',navigation_title:'Проверить параметры',text:'',
         items:['Включить «Редактирование».','Нажать «Сценарии проветривания».'],ordered:false}
      ]
    });
    history.replaceState({},'','#article-one');renderRoute();
  `);
  assert.equal(w.document.querySelectorAll('#article-one .reader-action-line').length,2);
  assert.equal(w.document.querySelectorAll('#sign-in-action :is(h2,h3),#sign-out-action :is(h2,h3)').length,0);
  assert.ok(w.document.querySelector('#sign-in-action').textContent.includes('Введите данные и нажмите «Войти».'));
  assert.ok(w.document.querySelector('#detailed-step :is(h2,h3)'));
  assert.equal(w.document.querySelectorAll('#detailed-step ul.reader-list > li').length,2);
  assert.equal(w.document.querySelector('#detailed-step li strong').textContent,'«Редактирование»');
  assert.equal(w.document.querySelector('#sign-in-action img').getAttribute('src'),'media/login-fields.png');
  click('#sign-in-action [data-image]');
  assert.equal(w.document.getElementById('img-modal-src').getAttribute('src'),'media/login-full.png');
  run('closeImageModal()');
  assert.equal(w.document.querySelector('#sidebar-nav [data-page-anchor="sign-out-action"]'), null);
  w.location.hash = '#section-one/sign-out-action';
  await tick();
  assert.equal(w.document.querySelector('#sidebar-nav [aria-current]').dataset.anchor, 'article-one');
  assert.ok(w.document.getElementById('sign-out-action'));
  console.log(
    'DOM: reader routes, XSS, terms, source gallery/player/icons/export modal and spinner, PDF/Word/HTML selections and failures, reference panel, search, reading position, library, catalog, editor forms, variants, preview, conflict header, invalid JSON, offline controls and access loss — OK',
  );
  dom.window.close();
})().catch((error) => {
  console.error(error);
  dom.window.close();
  process.exitCode = 1;
});
