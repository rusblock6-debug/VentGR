const {createHarness} = require('./dom-harness.cjs');
const {assert, w, run, model, click} = createHarness();
function rect(left, top, width, height) {
  return {left, top, width, height, right:left+width, bottom:top+height};
}
function verify(anchor, preview, viewport, expected) {
  w.placementInput = {anchor, preview, viewport};
  const result = run('guidePeekPlacement(placementInput.anchor, placementInput.preview, placementInput.viewport, true)');
  const box = rect(result.left, result.top, preview.width, Math.min(preview.height, result.maxHeight));
  assert.ok(box.left >= 16 && box.right <= viewport.width-16, JSON.stringify(box));
  assert.ok(box.top >= 8 && box.bottom <= viewport.height-8, JSON.stringify(box));
  assert.ok(box.right <= anchor.left-8 || box.left >= anchor.right+8 || box.bottom <= anchor.top-8 || box.top >= anchor.bottom+8, 'Preview overlaps the open list');
  if(expected==='right') assert.equal(box.left, anchor.right+8);
  if(expected==='left') assert.equal(box.right, anchor.left-8);
  if(expected==='below') assert.equal(box.top, anchor.bottom+8);
  if(expected==='above') assert.equal(box.bottom, anchor.top-8);
}
verify(rect(284,90,462,370), {width:396,height:520}, {width:940,height:832}, 'below');
verify(rect(284,90,462,370), {width:396,height:520}, {width:1440,height:900}, 'right');
verify(rect(1000,90,420,370), {width:396,height:520}, {width:1440,height:900}, 'left');
verify(rect(284,480,462,300), {width:396,height:320}, {width:940,height:832}, 'above');
verify(rect(280,8,420,700), {width:396,height:530}, {width:940,height:760}, 'below');
verify(rect(16,8,420,300), {width:396,height:900}, {width:1200,height:500}, 'right');

w.matchMedia = () => ({matches:false});
w.innerWidth = 940;
w.innerHeight = 832;
model.changelog[0].changes = [{label:'Изменено',articles:['article-one','article-two'],removed:[]}];
run('appData=fixture;sessionContext={editor:false,authenticated:false};renderRoute();');
click('[data-change-entry]');
const list = w.document.querySelector('#log-list.show');
list.getBoundingClientRect = () => rect(284,90,462,370);
const measure = w.HTMLElement.prototype.getBoundingClientRect;
w.HTMLElement.prototype.getBoundingClientRect = function() {
  return this.id === 'log-peek' ? rect(0,0,396,520) : measure.call(this);
};
const links = list.querySelectorAll('[data-peek-article]');
links[0].dispatchEvent(new w.Event('pointerover',{bubbles:true}));
const peek = w.document.querySelector('#log-peek.show');
assert.ok(peek);
assert.ok(peek.querySelector('.reader-callout-list li'), 'Introduction keeps its callout');
assert.equal(peek.querySelector('.reader-step h3').textContent.trim(), '1. Начало');
assert.equal(peek.querySelectorAll('.reader-step ol.reader-list > li').length, 2);
assert.equal(peek.querySelector('.doc-table td').textContent, 'Значение');
assert.equal(peek.querySelectorAll('.log-peek-img').length, 1);
assert.equal(peek.querySelectorAll('.log-peek-body img, .log-peek-body video').length, 0);
assert.equal(peek.querySelectorAll('[id]').length, 0, 'Preview does not duplicate article anchors');
assert.equal(peek.style.top, '468px');
const style = w.getComputedStyle(peek);
const edges = ['paddingTop','paddingBottom','borderTopWidth','borderBottomWidth'].reduce((sum,key)=>sum+(parseFloat(style[key])||0),0);
assert.equal(parseFloat(peek.style.maxHeight) + edges,356);
links[1].dispatchEvent(new w.Event('pointerover',{bubbles:true}));
assert.equal(w.document.querySelectorAll('#log-peek').length,1);
assert.ok(peek.textContent.includes('Вторая статья'));
list.dispatchEvent(new w.Event('scroll'));
assert.equal(peek.classList.contains('show'), false);
links[0].dispatchEvent(new w.Event('pointerover',{bubbles:true}));
run('hideGuideList()');
assert.equal(peek.classList.contains('show'), false);
assert.equal(list.classList.contains('show'), false);
w.innerWidth=767;
links[0].dispatchEvent(new w.Event('pointerover',{bubbles:true}));
assert.equal(peek.classList.contains('show'), false);
console.log('Change previews stay outside the list and viewport edges; switching and closing work.');


w.previewBlocks = {
  blocks: [
    {type:'note',text:'Первая строка\nВторая строка'},
    {type:'list',ordered:false,items:['Пункт А','Пункт Б']},
    {type:'warning',text:'Проверьте значения'},
    {type:'step',step:{id:'preview-step',title:'Откройте проект',text:'Нажмите Ctrl + S',steps:[{id:'preview-substep',title:'Проверьте результат',text:'Сохранение завершено'}]}},
    {type:'table',table:{id:'preview-table',columns:['Название'],rows:[['Значение']]}},
    {type:'image',image:{src:'media/example.png',caption:'Схема'}},
    {type:'video',video:{src:'media/example.mp4',caption:'Ролик'}},
    {type:'paragraph',text:'Текст <img src=x onerror=alert(1)> после таблицы'},
  ],
};
const formattedBody = w.document.createElement('div');
formattedBody.innerHTML = run('guidePeekBodyHtml(previewBlocks)');
assert.equal(formattedBody.querySelectorAll('.reader-callout-list li').length,2);
assert.equal(formattedBody.querySelectorAll('ul.reader-list > li').length,2);
assert.equal(formattedBody.querySelector('.reader-warning').textContent,'Проверьте значения');
assert.equal(formattedBody.querySelectorAll('.reader-step').length,2);
assert.equal(formattedBody.querySelector('.reader-step .reader-step h3').textContent.trim(),'1.1. Проверьте результат');
assert.equal(formattedBody.querySelectorAll('kbd').length,2);
assert.equal(formattedBody.querySelector('.doc-table td').textContent,'Значение');
assert.equal(formattedBody.querySelectorAll('[id], img, video').length,0);
assert.ok(formattedBody.lastElementChild.textContent.includes('<img src=x onerror=alert(1)>'));
assert.equal(w.previewBlocks.blocks[3].step.id,'preview-step','Rendering leaves source content unchanged');
console.log('Preview preserves headings, nested numbering, lists, callouts, keyboard keys and tables for both article formats.');

(async () => {
  const pause = () => new Promise(resolve => w.setTimeout(resolve,350));
  const move = (from, to) => {
    from?.dispatchEvent(new w.MouseEvent('pointerout',{bubbles:true,relatedTarget:to}));
    to?.dispatchEvent(new w.MouseEvent('pointerover',{bubbles:true,relatedTarget:from}));
  };
  w.innerWidth = 940;
  model.changelog[0].changes.push({label:'Добавлено',articles:['article-two'],removed:[]});
  run('renderRoute();');
  const buttons = w.document.querySelectorAll('[data-change-entry]');
  move(null,buttons[0]);
  const openList = w.document.querySelector('#log-list.show');
  assert.ok(openList, 'Hover opens the list');
  move(buttons[0],w.document.body);
  assert.ok(openList.classList.contains('show'), 'The list stays open while crossing the gap');
  move(w.document.body,openList);
  await pause();
  assert.ok(openList.classList.contains('show'), 'Entering the list cancels delayed closing');
  const firstLink = openList.querySelector('[data-peek-article]');
  move(openList,firstLink);
  assert.ok(peek.classList.contains('show'));
  move(firstLink,openList.querySelector('.log-list-head'));
  assert.equal(peek.classList.contains('show'),false,'Leaving a title hides its preview');
  await pause();
  assert.ok(openList.classList.contains('show'), 'Moving inside the list keeps it open');
  move(openList,firstLink);
  openList.scrollTop = 100;
  openList.dispatchEvent(new w.Event('scroll'));
  assert.ok(openList.classList.contains('show'), 'Scrolling lower items keeps the list open');
  assert.equal(peek.classList.contains('show'),false);
  move(firstLink,buttons[1]);
  assert.equal(w.document.querySelectorAll('#log-list.show').length,1);
  assert.equal(openList.querySelectorAll('[data-peek-article]').length,1);
  assert.ok(openList.textContent.includes('Добавлено'));
  assert.equal(buttons[0].classList.contains('open'),false);
  assert.equal(buttons[1].classList.contains('open'),true);
  await pause();
  assert.ok(openList.classList.contains('show'),'Switching lists cancels the previous closing timer');
  const secondLink = openList.querySelector('[data-peek-article]');
  move(buttons[1],secondLink);
  assert.ok(peek.classList.contains('show'));
  move(secondLink,w.document.body);
  await pause();
  assert.equal(openList.classList.contains('show'),false,'Leaving the list closes it without a click');
  assert.equal(peek.classList.contains('show'),false,'Leaving the list closes its preview');
  assert.equal(buttons[1].classList.contains('open'),false);

  move(w.document.body,buttons[0]);
  move(buttons[0],null);
  await pause();
  assert.equal(openList.classList.contains('show'),false,'Leaving the browser closes the hover list');
  move(null,buttons[0]);
  const buttonChild = buttons[0].querySelector('b');
  assert.ok(buttonChild);
  move(buttons[0],buttonChild);
  await pause();
  assert.ok(openList.classList.contains('show'),'Moving within the trigger keeps the list open');
  move(buttonChild,w.document.body);
  const inlineLink = w.document.querySelector('#dynamic-content [data-peek-article]');
  assert.ok(inlineLink);
  move(w.document.body,inlineLink);
  assert.equal(openList.classList.contains('show'),false,'An inline article preview closes the previous list');
  assert.ok(peek.classList.contains('show'),'The new article preview stays visible');
  await pause();
  assert.ok(peek.classList.contains('show'),'An old closing timer cannot hide the new preview');
  move(inlineLink,w.document.body);
  assert.equal(peek.classList.contains('show'),false);

  buttons[0].click();
  const focusedLink = openList.querySelector('[data-peek-article]');
  focusedLink.focus();
  assert.ok(peek.classList.contains('show'));
  buttons[0].focus();
  assert.equal(peek.classList.contains('show'),false,'Moving keyboard focus outside a title hides its preview');
  move(buttons[0],w.document.body);
  await pause();
  assert.ok(openList.classList.contains('show'),'Clicking pins the list for reading');
  buttons[0].click();
  assert.equal(openList.classList.contains('show'),false,'Repeated click closes the list');
  move(w.document.body,buttons[1]);
  move(buttons[1],openList.querySelector('[data-peek-article]'));
  w.document.body.dispatchEvent(new w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert.equal(openList.classList.contains('show'),false);
  assert.equal(peek.classList.contains('show'),false);
  assert.equal(w.document.activeElement,buttons[1]);
  move(w.document.body,buttons[0]);
  w.document.body.click();
  assert.equal(openList.classList.contains('show'),false,'Outside click closes the list');
  buttons[0].click();
  openList.querySelector('[data-change-close]').click();
  assert.equal(openList.classList.contains('show'),false,'Close button closes the list');
  buttons[0].click();
  openList.querySelector('[data-peek-article]').click();
  assert.equal(openList.classList.contains('show'),false,'Selecting an article closes the list');
  w.innerWidth = 767;
  move(w.document.body,buttons[0]);
  assert.equal(openList.classList.contains('show'),false,'Mobile has no hover opening');
  buttons[0].click();
  assert.ok(openList.classList.contains('show'));
  assert.ok(openList.classList.contains('sheet'));
  openList.querySelector('[data-change-close]').click();
  assert.equal(openList.classList.contains('show'),false);
  console.log('Hover lists close on exit and switch cleanly; reading, pinned lists, keyboard and mobile controls work.');
})().catch(error => { console.error(error); process.exitCode = 1; });
