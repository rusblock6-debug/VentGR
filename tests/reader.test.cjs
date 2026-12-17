/* DOM interaction tests. This is a DOM emulator, not a visual browser check. */
const {JSDOM}=require('/tmp/dom/node_modules/jsdom');
const fs=require('node:fs');const vm=require('node:vm');const assert=require('node:assert/strict');
const source=fs.readFileSync('/web/index.html','utf8');
const dom=new JSDOM(source,{url:'http://localhost/',runScripts:'outside-only',pretendToBeVisual:true});
const w=dom.window,context=dom.getInternalVMContext();
w.matchMedia=()=>({matches:true});w.HTMLElement.prototype.scrollIntoView=function(){};
w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'));};w.confirm=()=>true;w.setInterval=()=>0;

w.crypto.getRandomValues ||= a=>a.fill(1);
const mediaState=new WeakMap();
Object.defineProperty(w.HTMLMediaElement.prototype,'paused',{get(){return mediaState.get(this)!==true;}});
Object.defineProperty(w.HTMLMediaElement.prototype,'duration',{get(){return 120;}});
Object.defineProperty(w.HTMLMediaElement.prototype,'buffered',{get(){return {length:0};}});
w.HTMLMediaElement.prototype.play=function(){mediaState.set(this,true);this.dispatchEvent(new w.Event('play'));return Promise.resolve();};
w.HTMLMediaElement.prototype.pause=function(){mediaState.set(this,false);this.dispatchEvent(new w.Event('pause'));};
w.Element.prototype.setPointerCapture=function(){};w.Element.prototype.releasePointerCapture=function(){};
let fullscreen=null;Object.defineProperty(w.document,'fullscreenElement',{get:()=>fullscreen});
w.Element.prototype.requestFullscreen=function(){fullscreen=this;w.document.dispatchEvent(new w.Event('fullscreenchange'));return Promise.resolve();};
w.document.exitFullscreen=()=>{fullscreen=null;w.document.dispatchEvent(new w.Event('fullscreenchange'));return Promise.resolve();};
const downloads=[];w.URL.createObjectURL=()=> 'blob:test';w.URL.revokeObjectURL=()=>{};
const nativeAnchorClick=w.HTMLAnchorElement.prototype.click;w.HTMLAnchorElement.prototype.click=function(){if(this.download)downloads.push({href:this.href,name:this.download});else nativeAnchorClick.call(this);};

const scripts=[...source.matchAll(/<script(?: [^>]*)?>([\s\S]*?)<\/script>/g)].map(x=>x[1]).filter(x=>x.includes("'use strict'"));
assert.equal(scripts.length,1);vm.runInContext(scripts[0],context);
vm.runInContext(fs.readFileSync('/web/assets/js/features.js','utf8'),context);
vm.runInContext(fs.readFileSync('/web/assets/js/editor.js','utf8'),context);
vm.runInContext(fs.readFileSync('/web/assets/js/pgr-controls.js','utf8'),context);
const body={paragraphs:['Воздух поступает в сеть. <img src=x onerror=alert(1)>'],steps:[{id:'step-start',title:'Начало',text:'Исходный порядок',items:['Один','Два'],ordered:true,images:[{src:'media/a.png',caption:'Схема'}],videos:[]}],note:null,table:{columns:['Параметр'],rows:[['Значение']]},images:[{src:'media/b.png',caption:'Вторая'}],videos:[{src:'media/a.mp4',caption:'Видео'}],items:[],ordered:false};
const model={schema_version:2,access:'public',title:'Документация',product:'ВентГРАФ',version:'1',product_version:'',updated:'2026-12-07',introduction:[],changelog:[{date:'2026-12-07',version:'1',section:'Раздел',text:'Правка',articles:['article-one']}],sections:[{id:'section-one',title:'Раздел',description:'',icon:'book',requires:{authenticated:false,all:[],any:[]},articles:[{...body,id:'article-one',title:'Статья',description:'',links:['article-two'],requires:{authenticated:false,all:[],any:[]},variants:{},audiences:[],offline_allowed:true},{...body,steps:[],images:[],videos:[],paragraphs:['Другая статья'],id:'article-two',title:'Вторая статья',description:'',links:[],requires:{authenticated:false,all:[],any:[]},variants:{},audiences:[],offline_allowed:true}]}],terms:[{id:'term-air',term:'Воздух',definition:'Смесь газов'}],references:[{id:'ref-one',title:'Расход',symbol:'Q',unit:'м³/с',description:'Описание расхода',formula:'Q = vA',influence:'Влияние',links:['article-one']}],documents:[{id:'file-one',title:'Файл',category:'Категория',src:'documents/a.txt'}],catalog:[{id:'module-one',title:'Модуль',description:'Функция',links:['article-one'],related:[]}],audiences:[]};
w.fixture=model;
let requests=[];
w.fetch=async (url,options={})=>{requests.push({url,options});let payload=url==='api/context'?{editor:true,authenticated:true}:url==='api/editor'?{data:structuredClone(model),revision:'a'.repeat(64),permissions:['model','documentation.edit']}:url==='api/editor/preview'?structuredClone(model):url==='api/editor/validate'?{ok:true,articles:2}:url==='api/history'?[]:url==='data.json'?structuredClone(model):{revision:'b'.repeat(64)};return {ok:true,status:200,json:async()=>payload,blob:async()=>new w.Blob(['document'])};};
function run(code){return vm.runInContext(code,context);}
function change(id,value,type='change'){const element=w.document.getElementById(id);assert.ok(element,id);element.value=value;element.dispatchEvent(new w.Event(type,{bubbles:true}));return element;}
function click(selector){const element=w.document.querySelector(selector);assert.ok(element,selector);element.click();return element;}
const tick=()=>new Promise(resolve=>setTimeout(resolve,10));
(async()=>{
 run('appData=fixture;sessionContext={editor:true,authenticated:true};renderRoute();');
 assert.ok(w.document.querySelector('.home-cover'));assert.equal(w.document.querySelectorAll('.home-cover p').length,1); // existing sectionHeader only
 w.location.hash='#article-one';await tick();
 assert.ok(w.document.getElementById('article-one'));assert.equal(w.document.querySelectorAll('.breadcrumbs').length,1);
 assert.equal(w.document.querySelectorAll('img[src="x"]').length,0);assert.ok(w.document.querySelector('.term'));
 assert.equal(w.document.querySelectorAll('details.toc-group').length,2);
 click('[data-term="term-air"]');assert.ok(w.document.getElementById('term-dialog').open);assert.ok(w.document.getElementById('term-dialog').textContent.includes('Смесь газов'));

 click('[data-image="media/a.png"]');assert.ok(w.document.getElementById('img-modal').open);
 click('#img-nav-next');assert.equal(w.document.getElementById('img-modal-counter').textContent,'2 / 2');
 click('.img-zoom-btn[aria-label="Увеличить"]');assert.ok(w.document.getElementById('img-modal-src').style.transform.includes('1.5'));
 assert.equal(w.document.getElementById('img-zoom-level').textContent,'150%');
 w.document.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowLeft',bubbles:true}));assert.equal(w.document.getElementById('img-modal-counter').textContent,'1 / 2');
 w.document.dispatchEvent(new w.KeyboardEvent('keydown',{key:'0',bubbles:true}));assert.equal(w.document.getElementById('img-zoom-level').textContent,'100%');
 run('closeImageModal()');
 const inlineVideo=w.document.querySelector('.demo-inline video');click('.demo-inline .demo-toggle');assert.equal(inlineVideo.paused,false);
 assert.equal(w.document.querySelector('.demo-inline .demo-toggle').dataset.state,'pause');
 inlineVideo.currentTime=20;inlineVideo.dispatchEvent(new w.Event('timeupdate'));
 assert.ok(w.document.querySelector('.demo-inline .demo-time').textContent.includes('0:20'));
 click('[data-video="media/a.mp4"]');assert.ok(w.document.getElementById('demo-player').open);
 assert.equal(w.document.querySelector('#demo-player-stage video'),inlineVideo);
 w.document.dispatchEvent(new w.KeyboardEvent('keydown',{code:'ArrowRight',bubbles:true}));assert.equal(inlineVideo.currentTime,25);
 click('#demo-rate-btn');assert.ok(w.document.getElementById('demo-rate').classList.contains('open'));click('[data-rate="1.5"]');assert.equal(inlineVideo.playbackRate,1.5);assert.equal(w.document.getElementById('demo-rate-btn').textContent,'1,5×');
 click('#demo-player-fs');await tick();assert.equal(fullscreen,w.document.getElementById('demo-player-frame'));
 run('closeDemoPlayer()');assert.equal(inlineVideo.closest('.demo-inline')?.querySelector('video'),inlineVideo);assert.equal(inlineVideo.currentTime,25);assert.equal(inlineVideo.paused,true);
 click('#section-tabs a[href="#@references/parameters"]');await tick();assert.equal(w.location.hash,'#@references/parameters');assert.ok(w.document.getElementById('reference-results'));assert.equal(w.document.getElementById('reference-index-results'),null);
 run('openReferences()');assert.ok(w.document.getElementById('references-dialog').classList.contains('dir-panel'));
 change('panel-reference-search','не найдено','input');assert.equal(w.document.querySelectorAll('#panel-reference-results article').length,0);
 change('panel-reference-search','Расход','input');assert.ok(w.document.querySelector('#panel-reference-results #ref-one'));w.document.getElementById('references-dialog').close();
 click('#pdf-header-btn');assert.ok(w.document.getElementById('pdf-export-modal').open);assert.ok(w.document.getElementById('pdf-export-download-btn').disabled);
 assert.equal(w.document.querySelectorAll('#pdf-export-modal select').length,0);
 click('.pdf-export-group-cb');assert.equal(w.document.querySelectorAll('.pdf-export-cb:checked').length,2);assert.ok(w.document.getElementById('pdf-export-selectall').checked);
 click('.pdf-export-cb[value="article-two"]');assert.ok(w.document.getElementById('pdf-export-selectall').indeterminate);
 assert.ok(run('exportQuery().get("articles")')==='article-one');
 const savedFetch=w.fetch;let resolveExport;
 w.fetch=(url,options)=>url.startsWith('api/export/')?new Promise(resolve=>{requests.push({url,options});resolveExport=resolve;}):savedFetch(url,options);
 click('#pdf-export-download-btn');assert.ok(w.document.querySelector('#pdf-export-download-btn .pdf-spinner'));assert.ok(w.document.getElementById('pdf-export-word-btn').disabled);
 run('closePdfExportModal()');assert.ok(w.document.getElementById('pdf-export-modal').open);
 resolveExport({ok:true,status:200,blob:async()=>new w.Blob(['pdf'])});await tick();assert.ok(!w.document.getElementById('pdf-export-modal').open);assert.ok(downloads.some(x=>x.name.endsWith('.pdf')));
 w.fetch=savedFetch;click('#pdf-header-btn');click('#pdf-export-selectall');await run('downloadSelectedDocx()');assert.ok(requests.some(r=>r.url==='api/export/word'));assert.ok(downloads.some(x=>x.name.endsWith('.docx')));
 click('#pdf-header-btn');click('#pdf-export-selectall');await run('downloadStandaloneHtml()');assert.ok(requests.some(r=>r.url==='api/export/html'));assert.ok(downloads.some(x=>x.name.endsWith('.html')));
 click('#pdf-header-btn');click('#pdf-export-selectall');w.fetch=async()=>({ok:false,status:403,json:async()=>({detail:'HTML запрещён'})});
 await run('downloadStandaloneHtml()');assert.ok(w.document.getElementById('pdf-export-modal').open);assert.ok(w.document.getElementById('pdf-export-hint').textContent.includes('HTML запрещён'));assert.ok(!w.document.querySelector('#pdf-export-html-btn .pdf-spinner'));assert.ok(run('appData'));run('closePdfExportModal()');w.fetch=savedFetch;
 change('searchInput','Расход','input');run('search("Расход")');assert.ok(w.document.getElementById('searchDropdown').textContent.includes('Справочники'));run('openResult(0)');await tick();assert.ok(w.document.getElementById('ref-one'));
 w.location.hash='#article-one';await tick();run('byId("content-view").scrollTop=123');w.location.hash='#article-two';await tick();w.location.hash='#article-one';await tick();assert.equal(w.document.getElementById('content-view').scrollTop,123);
 w.location.hash='#@library';await tick();
assert.ok(w.document.getElementById('pdocs').open);assert.ok(w.document.querySelector('[data-library-id="file-one"]'));assert.ok(w.document.querySelector('.pdocs-group').textContent.includes('Категория'));click('[data-library-id="file-one"]');assert.ok(w.document.getElementById('document-frame').src.includes('api/documents/file-one/preview'));click('.pdocs-check');assert.equal(w.document.getElementById('pdocs-get').textContent,'Скачать (1)');click('#pdocs-get');await tick();assert.ok(requests.some(r=>r.url==='api/documents/file-one/download'));

 w.location.hash='#@catalog';await tick();assert.ok(w.document.getElementById('module-one'));

 w.location.hash='#article-one';await tick();
 const details=w.document.querySelector('[data-toc="article-one"]');details.open=false;details.dispatchEvent(new w.Event('toggle',{bubbles:false}));
 run('renderRoute()');assert.equal(w.document.querySelector('[data-toc="article-one"]').open,false);
 w.document.getElementById('content-view').scrollTop=45;
 click('#sidebar-hide');assert.ok(w.document.getElementById('sidebar-wrapper').classList.contains('collapsed'));
 click('#sidebar-show-btn');assert.ok(!w.document.getElementById('sidebar-wrapper').classList.contains('collapsed'));
 const separator=w.document.getElementById('resize-handle');const widthBefore=parseInt(w.document.getElementById('sidebar-wrapper').style.width);
 separator.dispatchEvent(new w.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true}));assert.equal(parseInt(w.document.getElementById('sidebar-wrapper').style.width),widthBefore+16);
 change('searchInput','Воздух','input');run('search("Воздух")');assert.ok(w.document.querySelector('mark.search-hl'));
 run('openResult(0)');await tick();assert.ok(run('historyQueries().includes("Воздух")'));
 run('clearSearch()');assert.equal(w.document.querySelectorAll('mark.search-hl').length,0);
 w.location.hash='#home';await tick();click('[data-changed]');await tick();assert.ok(w.document.querySelector('#article-one.changed-article'));
 run('appData=JSON.parse(JSON.stringify(appData));appData.sections[0].articles[0].title="Переименованная статья";appData.sections[0].articles.reverse();renderRoute()');
 assert.ok(w.document.getElementById('article-one'));assert.ok(w.document.querySelector('.breadcrumbs').textContent.includes('Переименованная статья'));
 run('appData=JSON.parse(JSON.stringify(fixture));changedArticles.clear();renderRoute()');

 w.location.hash='#@editor';await tick();await tick();assert.ok(w.document.getElementById('editor-page'));
 const title=w.document.querySelector('[data-field="sections/0/articles/0/title"]');assert.ok(title);title.value='Новое название';title.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(run('editorState.data.sections[0].articles[0].title'),'Новое название');assert.ok(run('editorState.dirty'));
 const table=w.document.querySelector('[data-table]');table.value='Колонка\tЗаголовок\nЯчейка\tВторая';table.dispatchEvent(new w.Event('input',{bubbles:true}));assert.equal(run('editorState.data.sections[0].articles[0].table.columns.length'),2);
 click('[data-add="step"]');await tick();assert.equal(run('editorState.data.sections[0].articles[0].steps.length'),2);
 change('editor-variant','mvp');click('[data-variant-create]');await tick();assert.ok(run('editorState.data.sections[0].articles[0].variants.mvp'));
 click('[data-editor-action="validate"]');await tick();assert.ok(w.document.getElementById('editor-status').textContent.includes('Проверка пройдена'));
 click('[data-editor-action="preview"]');await tick();assert.ok(w.document.getElementById('editor-preview-content').textContent.includes('Статья'));w.document.getElementById('editor-preview-dialog').close();
 click('[data-editor-action="save"]');await tick();await tick();const save=requests.find(x=>x.url==='api/editor'&&x.options.method==='PUT');assert.ok(save);assert.equal(save.options.headers['If-Match'],'a'.repeat(64));assert.equal(JSON.parse(save.options.body).sections[0].articles[0].title,'Новое название');
 change('editor-page','json');const advanced=w.document.getElementById('editor-json');advanced.value='{bad';advanced.dispatchEvent(new w.Event('input',{bubbles:true}));click('[data-editor-action="save"]');await tick();assert.ok(w.document.getElementById('editor-status').textContent.includes('синтаксическая ошибка'));
 run('editorState=null');w.location.hash='#home';await tick();
 run('offline={data:fixture,media:{"media/a.png":"data:image/png;base64,abc"},previews:{}};sessionContext={};appData=fixture;renderRoute()');assert.ok(!w.document.querySelector('[data-action="export"]'));assert.equal(run('mediaHref("media/a.png")'),'data:image/png;base64,abc');
 let offlineFetches=0;w.fetch=async()=>{offlineFetches++;throw Error('Network disabled');};await run('init()');assert.equal(offlineFetches,0);assert.ok(w.document.querySelector('.home-cover'));
 w.fetch=async()=>({ok:false,status:403,json:async()=>({detail:'Автономная выдача запрещена'})});await run('api("api/export/html").catch(()=>{})');assert.ok(run('appData')); // policy failure does not log the reader out

 run('offline=null;appData=fixture;sessionContext={editor:true,authenticated:true};renderRoute();openLibrary();openImage("media/a.png");openPdfExportModal();openReferences()');

 w.fetch=async()=>({ok:false,status:401,json:async()=>({detail:'Сеанс истёк'})});await run('api("api/context").catch(()=>{})');assert.equal(run('appData'),null);assert.equal(run('editorState'),null);assert.equal(w.document.getElementById('sidebar-nav').childElementCount,0);assert.equal(run('galleryEls.length'),0);assert.equal(w.document.getElementById('pdf-export-list').childElementCount,0);assert.equal(w.document.getElementById('references-dialog'),null);assert.equal(w.document.getElementById('pdocs-list').childElementCount,0);assert.equal(w.document.getElementById('img-modal-src').getAttribute('src'),null);
 console.log('DOM: reader routes, XSS, terms, source gallery/player/icons/export modal and spinner, PDF/Word/HTML selections and failures, reference panel, search, reading position, library, catalog, editor forms, variants, preview, conflict header, invalid JSON, offline controls and access loss — OK');
 dom.window.close();
})().catch(error=>{console.error(error);dom.window.close();process.exitCode=1;});
