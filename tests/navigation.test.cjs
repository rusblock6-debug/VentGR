/* Separate article navigation regression checks. Existing suites are unchanged. */
const fs=require('node:fs');
const harness=fs.readFileSync('/tests/reader.test.cjs','utf8').split('(async()=>{')[0];
new Function('require',harness+String.raw`
return (async()=>{
 run('appData=JSON.parse(JSON.stringify(fixture));appData.sections[0].layout="articles";appData.sections[0].articles[0].navigation_title="Создать проект";appData.sections[0].articles[1].navigation_title="Открыть проект";sessionContext={editor:true,authenticated:true};');
 w.location.hash='#section-one';await tick();run('renderRoute()');
 assert.equal(w.document.querySelectorAll('.instruction-index li').length,2);
 assert.equal(w.document.querySelectorAll('#dynamic-content article').length,0);
 assert.equal(w.document.querySelectorAll('#dynamic-content video').length,0);
 assert.equal(w.document.querySelectorAll('#sidebar-nav .sidebar-link-child').length,0);
 assert.equal(w.document.querySelectorAll('#sidebar-nav details').length,0);
 assert.equal(w.document.querySelector('#sidebar-nav [data-anchor="article-one"]').textContent,'Создать проект');
 assert.equal(w.document.querySelector('#sidebar-nav [aria-current="page"]').dataset.anchor,'section-one');
 click('.instruction-index a[href="#article-one"]');await tick();
 assert.equal(w.document.querySelectorAll('#dynamic-content article').length,1);
 assert.equal(w.document.querySelector('#article-one h2').textContent,'Статья');
 assert.ok(w.document.getElementById('step-start'));
 w.document.getElementById('content-view').dispatchEvent(new w.Event('scroll'));assert.equal(w.document.querySelector('#sidebar-nav [aria-current="page"]').dataset.anchor,'article-one');
 click('#article-one .reader-related a');await tick();
 assert.equal(w.document.querySelectorAll('#dynamic-content article').length,1);
 assert.ok(w.document.getElementById('article-two'));assert.equal(w.document.getElementById('article-one'),null);
 w.location.hash='#section-one/step-start';await tick();
 assert.ok(w.document.getElementById('step-start'));assert.equal(w.document.querySelectorAll('#dynamic-content article').length,1);
 run('search("Создать проект")');assert.ok(run('searchResults.some(r=>r.href==="#article-one")'));run('search("Воздух сеть")');assert.ok(run('searchResults.some(r=>r.href==="#article-one")'));run('clearSearch()');
 click('.breadcrumbs a[href="#section-one"]');await tick();assert.equal(w.document.querySelectorAll('.instruction-index li').length,2);
 run('appData.sections[0].articles[0].navigation_title="<img src=x onerror=alert(1)>";renderRoute()');
 assert.equal(w.document.querySelectorAll('.instruction-index img,#sidebar-nav img').length,0);
 assert.ok(w.document.querySelector('.instruction-index').textContent.includes('<img src=x'));
 run('editorState={data:appData,permissions:[],dirty:false};editorPage="articles";editorSection=0;editorArticle=0;byId("dynamic-content").innerHTML=editorPageHtml();');
 assert.ok(w.document.querySelector('[data-field="sections/0/layout"]'));assert.ok(w.document.querySelector('[data-field="sections/0/articles/0/navigation_title"]'));
 run('appData.sections[0].layout="continuous";renderRoute()');assert.equal(w.document.querySelectorAll('#dynamic-content article').length,2);assert.equal(w.document.querySelectorAll('#sidebar-nav details.toc-group').length,2);
 console.log('Navigation DOM: instruction index, isolated article, infinitive labels, unchanged body, old step links, related links, search, active selection, escaped labels and editor fields - OK');dom.window.close();
})();
`)(require).catch(error=>{console.error(error);process.exitCode=1;});
