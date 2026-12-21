const { createHarness } = require('./dom-harness.cjs');
const { assert, dom, w, run, click, tick } = createHarness();

(async () => {
  run(`
    appData=JSON.parse(JSON.stringify(fixture));
    const section=appData.sections[0];
    section.layout='articles';
    section.navigation_groups=[{id:'topic-first',title:'Проекты'},{id:'topic-second',title:'Настройки'}];
    section.articles[0].navigation_group='topic-first';
    section.articles[1].navigation_group='topic-second';
    section.articles[0].steps[0].navigation_title='Открыть проект';
    section.articles[0].steps.push({id:'step-follow',title:'Продолжение',navigation_title:'Продолжить',text:''});
  `);
  w.location.hash = '#article-one';
  await tick();
  const nav = w.document.getElementById('sidebar-nav'),
    content = w.document.getElementById('content-view'),
    dynamic = w.document.getElementById('dynamic-content'),
    tree = nav.querySelector('[data-toc="section-one"]'),
    topic = nav.querySelector('[data-toc="topic-first"]'),
    sibling = nav.querySelector('[data-toc="topic-second"]'),
    references = nav.querySelector('[data-toc="@references"]'),
    anchors = [...nav.querySelectorAll('[data-anchor]')].map(a=>a.dataset.anchor),
    treePositions = new Map([['article-one',800],['article-two',2200]]),
    contentPositions = new Map([['article-one',80],['step-start',300],['step-follow',900],['article-two',80]]),
    originalRect = w.HTMLElement.prototype.getBoundingClientRect,
    rect = (top, height) => ({top,bottom:top+height,height,left:0,right:288,width:288});
  Object.defineProperties(nav, {clientHeight:{value:300},clientWidth:{value:288}});
  w.HTMLElement.prototype.getBoundingClientRect = function () {
    if (this === nav) return rect(100,300);
    if (this === content) return rect(0,600);
    if (nav.contains(this) && treePositions.has(this.dataset.anchor))
      return rect(100+treePositions.get(this.dataset.anchor)-nav.scrollTop,24);
    if (dynamic.contains(this) && contentPositions.has(this.id))
      return rect(contentPositions.get(this.id)-content.scrollTop,40);
    return originalRect.call(this);
  };
  const active = (id) => {
    const links = [...nav.querySelectorAll('[aria-current]')];
    assert.equal(links.length,1);
    assert.equal(links[0].dataset.anchor,id);
    assert.ok(links[0].classList.contains('nav-active'));
    const item = links[0].getBoundingClientRect(), viewport = nav.getBoundingClientRect();
    assert.ok(item.top >= viewport.top && item.bottom <= viewport.bottom,'Current item is outside the tree viewport');
  };
  assert.equal(nav.querySelector('[data-toc="article-one"]'),null);
  for (const id of ['step-start','step-follow']) assert.equal(nav.querySelector('[data-anchor="'+id+'"]'),null);
  for (const branch of [tree,topic,sibling,references]) {
    branch.open = false;
    branch.dispatchEvent(new w.Event('toggle'));
  }
  run('updateActiveNav(true)');
  active('article-one');
  assert.equal(tree.open,true);
  assert.equal(topic.open,true);
  assert.equal(sibling.open,false);
  assert.equal(references.open,false);
  assert.equal(content.scrollTop,0);
  const articleScroll = nav.scrollTop;

  content.scrollTop = 350;
  content.dispatchEvent(new w.Event('scroll'));
  active('article-one');
  assert.equal(sibling.open,false);
  assert.equal(references.open,false);
  assert.equal(nav.scrollTop,articleScroll,'Scrolling through steps should keep the article selected');
  assert.equal(content.scrollTop,350);
  const stepScroll = nav.scrollTop;
  run('updateActiveNav(true)');
  assert.equal(nav.scrollTop,stepScroll,'An already visible current item should stay in place');

  nav.scrollTop = 0;
  content.dispatchEvent(new w.Event('scroll'));
  assert.equal(nav.scrollTop,0,'Manual tree scrolling should remain possible while the current article is unchanged');
  run('updateActiveNav(true)');
  active('article-one');

  click('#article-one .reader-related a[href="#article-two"]');
  await tick();
  active('article-two');
  assert.equal(sibling.open,true);
  assert.equal(references.open,false);
  assert.equal(content.scrollTop,0);
  assert.equal(nav.querySelector('[data-toc="section-one"]'),tree);
  assert.deepEqual([...nav.querySelectorAll('[data-anchor]')].map(a=>a.dataset.anchor),anchors);

  w.location.hash = '#article-one';
  await tick();
  active('article-one');
  assert.equal(content.scrollTop,350);
  click('#sidebar-hide');
  const hiddenScroll = nav.scrollTop;
  w.location.hash = '#article-two';
  await tick();
  assert.equal(nav.scrollTop,hiddenScroll);
  click('#sidebar-show-btn');
  active('article-two');
  assert.equal(content.scrollTop,0);

  w.location.hash = '#section-one/step-follow';
  await tick();
  active('article-one');
  assert.equal(nav.querySelector('[data-toc="section-one"]'),tree);
  contentPositions.set('article-two',2000);
  run('appData.sections[0].layout="continuous";history.replaceState({},"","#section-one");renderRoute()');
  content.scrollTop = 0;
  content.dispatchEvent(new w.Event('scroll'));
  active('article-one');
  content.scrollTop = 2100;
  content.dispatchEvent(new w.Event('scroll'));
  active('article-two');
  assert.equal(content.scrollTop,2100);
  console.log('Navigation follow DOM: article-level selection, no step nodes, automatic reveal, ancestor expansion, retained sibling branches, independent scrolling, hidden panel, direct step links and continuous reading - OK');
  dom.window.close();
})().catch(error => {
  console.error(error);
  dom.window.close();
  process.exitCode = 1;
});
