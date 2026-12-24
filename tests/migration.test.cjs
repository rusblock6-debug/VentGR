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
  async function bounded(p) {
    let timer;
    try {
      return await Promise.race([
        p,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('Office check timeout')), 10000);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  run(
    'appData=JSON.parse(JSON.stringify(fixture));sessionContext={editor:true,authenticated:true};renderRoute();',
  );
  assert.ok(w.document.querySelector('#section-tabs a[href="#@references/parameters"]'));
  w.location.hash = '#@references';
  await tick();
  assert.equal(
    w.document.querySelector('#section-tabs a[href="#@references/parameters"]').getAttribute('aria-current'),
    'page',
  );
  assert.equal(w.location.hash, '#@references/parameters');
  assert.ok(w.document.querySelector('#reference-search'));
  assert.equal(w.document.getElementById('reference-index-results'), null);
  assert.equal(w.document.querySelector('.directory-back-btn'), null);
  run(
    'appData.references.push({...appData.references[0],id:"ref-other-book",directory:"other",directory_title:"Другой справочник"})',
  );
  w.location.hash = '#@references';
  await tick();
  assert.equal(w.document.querySelectorAll('#reference-index-results a').length, 2);
  run('appData.references.pop()');
  w.location.hash = '#@references/parameters';
  await tick();
  w.location.hash = '#article-one';
  await tick();
  run(
    'appData.references[0].directory="formulas";appData.references[0].directory_title="Формулы";appData.sections[0].articles[0].reference_ids=["ref-one"];renderRoute()',
  );
  const articleReference = '#article-one .reference-title-row > a.reference-corner';
  assert.ok(w.document.querySelector(articleReference));
  assert.equal(w.document.querySelector(articleReference).getAttribute('aria-label'), 'Формулы');
  click(articleReference);
  assert.equal(w.document.querySelector('#references-dialog .dir-panel-title').textContent, 'Формулы');
  assert.deepEqual(
    [...w.document.querySelectorAll('#references-dialog thead th')].map((e) => e.textContent),
    ['Параметр', 'Обозначения'],
  );
  click('#references-dialog .pdocs-link');
  await tick();
  assert.equal(w.location.hash, '#@references/formulas');
  assert.ok(!w.document.getElementById('references-dialog').open);
  assert.ok(w.document.querySelector('#sidebar-nav a[href="#@references/formulas/ref-one"]'));
  run('appData.references[0].formula="Q_r = <img src=x onerror=alert(1)>";renderRoute()');
  assert.equal(w.document.querySelector('#reference-results sub').textContent, 'r');
  assert.equal(w.document.querySelector('#reference-results img'), null);
  assert.equal(run('referenceMath("L_план²")'), 'L<sub>план</sub>²');
  run(
    'Object.assign(appData.references[0],{title:"Ячейка",group:"Расчёт",influence:"Условие применения",source:"Источник расчёта"});appData.references.push({...appData.references[0],id:"ref-alpha",title:"Баланс"},{...appData.references[0],id:"ref-geometry",title:"Длина",group:"Геометрия"});renderRoute()',
  );
  assert.deepEqual(
    [...w.document.querySelectorAll('#reference-results .dir-param-row')].map((e) => e.id),
    ['ref-alpha', 'ref-one', 'ref-geometry'],
  );
  assert.deepEqual(
    [...w.document.querySelectorAll('#reference-results .dir-formula-group > h2')].map((e) => e.textContent),
    ['Расчёт', 'Геометрия'],
  );
  assert.deepEqual(
    [...w.document.querySelectorAll('#sidebar-nav [data-page-anchor]')].map((e) => e.dataset.pageAnchor),
    ['ref-alpha', 'ref-one', 'ref-geometry'],
  );
  assert.ok(!w.document.querySelector('#ref-one td:nth-child(2)').textContent.includes('Условие применения'));
  assert.equal(w.document.querySelectorAll('#reference-results #ref-one td').length, 2);
  assert.ok(w.document.querySelector('#ref-one td:nth-child(2) .dir-reference-links .doc-link'));
  assert.ok(!w.document.querySelector('#ref-one').textContent.includes('Источник расчёта'));
  assert.ok(!w.document.querySelector('#reference-results').textContent.includes('В руководстве'));
  run('appData.references[0].group="Единицы измерения";renderRoute()');
  assert.equal(w.document.querySelector('#reference-results #ref-one .dir-reference-links'), null);
  assert.ok(w.document.querySelector('#reference-results #ref-alpha .dir-reference-links'));
  run('appData.references[0].group="Расчёт";renderRoute()');
  w.document.getElementById('reference-search').value = 'Длина';
  w.document.getElementById('reference-search').dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(w.document.querySelectorAll('#reference-results .dir-param-row').length, 1);
  assert.equal(w.document.querySelector('#reference-results .dir-formula-group > h2').textContent, 'Геометрия');
  click('[data-reading-return]');
  await tick();
  assert.equal(w.location.hash, '#article-one');
  run('appData=JSON.parse(JSON.stringify(fixture));renderRoute()');
  const key = (extra) => {
    const e = new w.KeyboardEvent('keydown', {
      code: 'KeyO',
      key: 'Щ',
      ctrlKey: true,
      shiftKey: true,
      bubbles: true,
      cancelable: true,
      ...extra,
    });
    w.dispatchEvent(e);
    return e;
  };
  run('appData.documents=[];closeLibrary(false,true)');
  assert.equal(key().defaultPrevented, true);
  assert.ok(w.document.getElementById('pdocs').open);
  key({ repeat: true });
  assert.ok(w.document.getElementById('pdocs').open);
  key();
  assert.ok(!w.document.getElementById('pdocs').open);
  key({ altKey: true });
  assert.ok(!w.document.getElementById('pdocs').open);
  run('appData=JSON.parse(JSON.stringify(fixture));renderRoute();');
  run('search("requires")');
  assert.equal(run('searchResults.filter(r=>!r.completion).length'), 0);
  run('search("Воздух сеть")');
  assert.ok(run('searchResults.some(r=>r.href==="#article-one")'));
  run('search("Во")');
  assert.ok(run('getCompletions("Во").includes("Воздух")'));
  assert.ok(w.document.querySelector('[data-completion="Воздух"]'));
  w.document.getElementById('searchInput').value = 'Во';
  const tab = new w.KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
  w.document.getElementById('searchInput').dispatchEvent(tab);
  assert.ok(tab.defaultPrevented);
  assert.equal(w.document.getElementById('searchInput').value, 'Воздух ');
  run('clearSearch()');
  w.location.hash = '#article-one';
  await tick();
  run(
    'appData.sections[0].articles[0].images=Array.from({length:5},(_,i)=>({src:"media/image-"+i+".png",caption:"Image "+i}));renderRoute()',
  );
  assert.equal(w.document.querySelectorAll('.shot-tile.is-hidden').length, 2);
  click('[data-shot-more]');
  assert.equal(w.document.querySelectorAll('.shot-tile.is-hidden').length, 0);
  click('[data-shot-more]');
  assert.equal(w.document.querySelectorAll('.shot-tile.is-hidden').length, 2);
  run('appData.sections[0].articles[0].images_export_only=true;renderRoute()');
  assert.equal(w.document.querySelectorAll('#article-one > .shot-grid .shot-tile').length, 0);
  assert.equal(w.document.querySelectorAll('#step-start .shot-tile').length, 1);
  run('appData.sections[0].articles[0].steps[0].images_export_only=true;renderRoute()');
  assert.equal(w.document.querySelectorAll('#article-one .shot-tile').length, 0);
  run(
    'appData.sections[0].articles[0].images_export_only=false;appData.sections[0].articles[0].steps[0].images_export_only=false;renderRoute()',
  );
  run('appData.sections[0].articles[0].images=[{src:"media/a.gif",caption:"GIF_CAPTION"}];renderRoute()');
  click('[data-image="media/a.gif"]');
  assert.equal(w.document.getElementById('img-modal-caption').textContent, 'GIF_CAPTION');
  run('closeImageModal()');
  const observations = [];
  w.IntersectionObserver = class {
    constructor(cb) {
      this.cb = cb;
      observations.push(this);
    }
    observe(el) {
      this.el = el;
    }
    disconnect() {}
    unobserve() {}
  };
  run(
    'appData.sections[0].articles[0].videos=[{src:"media/a.mp4",caption:"Video",tab:"Part 1"},{src:"media/b.mp4",caption:"Video",tab:"Part 2"}];renderRoute()',
  );
  assert.equal(w.document.querySelectorAll('.demo-tab').length, 2);
  const figure = w.document.querySelector('.demo-inline'),
    video = figure.querySelector('video');
  observations.at(-1).cb([{ target: figure, intersectionRatio: 0.5 }]);
  assert.equal(video.paused, false);
  observations.at(-1).cb([{ target: figure, intersectionRatio: 0 }]);
  assert.equal(video.paused, true);
  observations.at(-1).cb([{ target: figure, intersectionRatio: 0.6 }]);
  assert.equal(video.paused, false);
  click('.demo-tab[data-src="media/b.mp4"]');
  assert.ok(video.src.includes('media/b.mp4'));
  assert.equal(
    w.document.querySelector('.demo-tab[data-src="media/b.mp4"]').getAttribute('aria-selected'),
    'true',
  );
  run('appData.sections[0].articles[0].reference_ids=["ref-one"];renderRoute()');
  w.document.getElementById('content-view').scrollTop = 77;
  click('[data-reference-ids]');
  assert.ok(w.document.querySelector('#references-dialog table.dir-table #ref-one'));
  assert.equal(w.document.querySelectorAll('#references-dialog .reference-card').length, 0);
  click('#references-dialog .doc-link');
  await tick();
  assert.ok(!w.document.getElementById('references-dialog').open);
  w.location.hash = '#@references/ref-one';
  await tick();
  click('[data-reading-return]');
  await tick();
  assert.equal(w.location.hash, '#article-one');
  assert.equal(w.document.getElementById('content-view').scrollTop, 77);
  const beforeCounts = w.fetch;
  w.fetch = async (url, options) =>
    url === 'api/export/pages'
      ? {
          ok: true,
          status: 200,
          json: async () => ({
            sections: { 'section-one': 7 },
            articles: { 'article-one': 4, 'article-two': 3 },
          }),
        }
      : beforeCounts(url, options);
  run('pdfPageCounts=null;pdfPageCountsRun=null;openPdfExportModal()');
  await tick();
  assert.equal(w.document.querySelector('.pdf-export-group summary .pdf-export-count').textContent, '7 стр.');
  assert.equal(w.document.querySelectorAll('.pdf-export-item > .pdf-export-count').length, 1);
  assert.equal(
    w.document.querySelector('.pdf-export-cb[value="article-one"]').closest('label').querySelector('.pdf-export-count'),
    null,
  );
  run('closePdfExportModal()');
  w.fetch = beforeCounts;
  const requestCount = requests.length;
  click('[data-toc-menu]');
  assert.ok(w.document.querySelector('.toc-item-download.visible'));
  click('.toc-item-download.visible');
  await tick();
  assert.ok(requests.slice(requestCount).some((r) => r.url.startsWith('api/export/pdf?section=')));
  run('appData.changelog[0].highlights={"article-one":["Исходный порядок"]};');
  w.location.hash = '#home';
  await tick();
  const change = w.document.querySelector('[data-peek-article]');
  change.dispatchEvent(new w.Event('pointerover', { bubbles: true }));
  assert.ok(w.document.querySelector('#log-peek.show'));
  change.click();
  await tick();
  assert.ok(w.document.querySelector('#article-one .log-hl-line'));
  run(
    'appData.changelog[0].changes=[{label:"Changed",articles:["article-one","article-two"],removed:["OLD_TITLE"]}];appData.changelog.push({...appData.changelog[0],changes:[]},{...appData.changelog[0],changes:[]})',
  );
  w.location.hash = '#home';
  await tick();
  assert.equal(w.document.querySelectorAll('.guide-log-more.hidden').length, 1);
  click('[data-guide-log-more]');
  assert.equal(w.document.querySelectorAll('.guide-log-more.hidden').length, 0);
  click('[data-guide-log-more]');
  assert.equal(w.document.querySelectorAll('.guide-log-more.hidden').length, 1);
  click('[data-change-entry]');
  assert.ok(w.document.querySelector('#log-list.show'));
  assert.equal(w.document.querySelectorAll('#log-list .log-ref').length, 2);
  assert.ok(w.document.querySelector('#log-list .log-list-gone').textContent.includes('OLD_TITLE'));
  click('#log-list .log-ref');
  await tick();
  assert.equal(w.location.hash, '#article-one');
  assert.ok(!w.document.querySelector('#log-list.show'));
  assert.ok(w.document.querySelector('#article-one .log-hl-line'));
  run('closeLibrary(false,true);openLibrary("file-one")');
  await tick();
  const retained = w.document.querySelector('#document-frame');
  key();
  key();
  assert.equal(w.document.querySelector('#document-frame'), retained);
  run('closeLibrary(false,true);appData=JSON.parse(JSON.stringify(fixture));');
  w.location.hash = '#@editor';
  await tick();
  click('[data-block-convert="sections/0/articles/0"]');
  assert.ok(run('editorState.data.sections[0].articles[0].blocks.length>0'));
  assert.equal(run('editorState.data.sections[0].articles[0].steps.length'), 0);
  const priorFetch = w.fetch;
  w.fetch = async (url, options = {}) =>
    url === 'api/editor/preview'
      ? { ok: true, status: 200, json: async () => JSON.parse(options.body).data }
      : priorFetch(url, options);
  run('editorState.data.references[0].title="DRAFT_REFERENCE_UNIQUE"');
  click('[data-editor-action="preview"]');
  await tick();
  assert.ok(
    w.document.getElementById('editor-preview-content').textContent.includes('DRAFT_REFERENCE_UNIQUE'),
  );
  assert.ok(w.document.querySelector('#editor-preview-content #ref-one'));
  assert.ok(w.document.querySelector('#editor-preview-content #module-one'));
  assert.ok(w.document.querySelector('[data-draft-document="file-one"]'));
  run(
    'byId("editor-preview-dialog").previewData.documents.push({id:"draft-only",title:"DRAFT_ONLY",category:"Draft",src:"documents/draft.txt"});openLibrary(null,byId("editor-preview-dialog").previewData);librarySelected=new Set(["file-one","draft-only"]);librarySelection()',
  );
  const draftRequests = requests.length;
  click('#pdocs-get');
  await tick();
  assert.ok(requests.slice(draftRequests).some((r) => r.url.startsWith('api/editor/documents.zip?files=')));
  run('closeLibrary(false,true)');
  w.document.getElementById('editor-preview-dialog').close();
  w.HTMLElement.prototype.scrollTo = function () {};
  w.setImmediate = setImmediate;
  w.clearImmediate = clearImmediate;
  for (const name of ['jszip.min.js', 'docx-preview.min.js', 'xlsx.mini.min.js'])
    vm.runInContext(fs.readFileSync('/web/assets/vendor/' + name, 'utf8'), context);
  const wb = w.XLSX.utils.book_new(),
    ws = w.XLSX.utils.aoa_to_sheet([[12.5, 'MERGED'], ['LOWER']]);
  ws.A1.z = '0.00';
  ws.U1 = { t: 's', v: 'COLUMN_21' };
  ws.A201 = { t: 's', v: 'ROW_201' };
  ws['!ref'] = 'A1:U201';
  ws['!cols'] = [{ width: 24 }];
  ws['!merges'] = [{ s: { r: 1, c: 0 }, e: { r: 1, c: 1 } }];
  w.XLSX.utils.book_append_sheet(wb, ws, 'First');
  w.XLSX.utils.book_append_sheet(wb, w.XLSX.utils.aoa_to_sheet([['SECOND_SHEET']]), 'Second');
  const binary = w.XLSX.write(wb, { type: 'array', bookType: 'xlsx', cellStyles: true });
  w.officeBinary = binary;
  await run('officeViewer.show({arrayBuffer:async()=>officeBinary},"xlsx")');
  assert.equal(w.document.querySelectorAll('#pdocs-sheets .pdocs-sheet').length, 2);
  assert.ok(w.document.getElementById('pdocs-view').textContent.includes('COLUMN_21'));
  assert.ok(w.document.getElementById('pdocs-view').textContent.includes('ROW_201'));
  assert.ok(w.document.getElementById('pdocs-view').textContent.includes('12.50'));
  assert.ok(w.document.querySelector('#pdocs-view td[colspan="2"]'));
  click('#pdocs-sheets .pdocs-sheet:nth-child(2)');
  assert.ok(w.document.getElementById('pdocs-view').textContent.includes('SECOND_SHEET'));

  const word = new w.JSZip();
  word.file(
    '[Content_Types].xml',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>',
  );
  word.file(
    '_rels/.rels',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
  );
  word.file(
    'word/_rels/document.xml.rels',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rNum" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>',
  );
  word.file(
    'word/numbering.xml',
    '<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1."/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>',
  );
  word.file(
    'word/document.xml',
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' +
      ['FIRST_ACTION', 'SECOND_ACTION']
        .map(
          (text) =>
            '<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>' +
            text +
            '</w:t></w:r></w:p>',
        )
        .join('') +
      '<w:sectPr/></w:body></w:document>',
  );
  const wordBytes = await bounded(word.generateAsync({ type: 'uint8array' }));
  w.wordBlob = new w.Blob([wordBytes]);
  run('officeViewer.clear()');
  await bounded(run('officeViewer.show(wordBlob,"docx")'));
  const wordView = w.document.getElementById('pdocs-view');
  assert.ok(wordView.textContent.includes('FIRST_ACTION'));
  assert.ok(wordView.innerHTML.includes('counter-increment'));
  assert.ok(wordView.textContent.includes('SECOND_ACTION'));
  console.log(
    'Migration DOM: empty-library shortcut, retained document, search, completions, image folding, viewport video, parts, contextual references, reading return, TOC PDF, journal, blocks/editor preview and actual XLSX/DOCX libraries — OK',
  );
  w.close();
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
