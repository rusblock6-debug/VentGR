const { createHarness } = require('./dom-harness.cjs');
const { assert, w, run, click } = createHarness();

run(`
  appData = fixture;
  const article = appData.sections[0].articles[0];
  const step = JSON.parse(JSON.stringify(article.steps[0]));
  step.videos = [
    {src:'media/nested-a.mp4',caption:'Вложенная первая',tab:'Первая'},
    {src:'media/nested-b.mp4',caption:'Вложенная вторая',tab:'Вторая'}
  ];
  article.steps = [];
  article.blocks = [
    {type:'video',video:{src:'media/a.mp4',caption:'Построение ствола',tab:'Построение',poster:'media/a.png'}},
    {type:'video',video:{src:'media/b.mp4',caption:'Проверка сечения',tab:'Сечение',poster:'media/b.png'}},
    {type:'paragraph',text:'Отдельная операция'},
    {type:'video',video:{src:'media/c.mp4',caption:'Одиночный ролик'}},
    {type:'step',step}
  ];
  document.getElementById('dynamic-content').innerHTML =
    '<article id="video-article"><h1>Ствол между горизонтами</h1>' + renderBody(article) + '</article>';
  armInlineDemos(document.getElementById('dynamic-content'));
`);

const groups = w.document.querySelectorAll('.demo-tabbed');
assert.equal(groups.length, 2, 'Adjacent video blocks and nested legacy videos use tabs');
assert.equal(w.document.querySelectorAll('.demo-inline').length, 3, 'One player per group and a separate standalone video');
assert.equal(groups[0].querySelectorAll('video').length, 1);
assert.ok(groups[0].nextElementSibling.textContent.includes('Отдельная операция'));
const video = groups[0].querySelector('video');
click('.demo-tab[data-src="media/b.mp4"]');
assert.equal(groups[0].querySelector('video'), video, 'Switching reuses the same video element');
assert.ok(video.src.includes('media/b.mp4'));
assert.equal(video.getAttribute('aria-label'), 'Проверка сечения');
assert.ok(video.poster.includes('media/b.png'));
assert.equal(groups[0].querySelector('.demo-badge').textContent, 'Проверка сечения');
assert.equal(groups[0].querySelector('[data-video]').dataset.video, 'media/b.mp4');
assert.equal(groups[0].querySelector('[data-video]').dataset.caption, 'Проверка сечения');
assert.equal(video.paused, false);
click('.demo-inline [data-video="media/b.mp4"]');
assert.equal(w.document.querySelector('#demo-player-stage video'), video);
assert.equal(w.document.getElementById('demo-player-subtitle').textContent, 'Сечение');
assert.equal(w.document.getElementById('demo-player-title').textContent, 'Ствол между горизонтами');
run('closeDemoPlayer()');

let selected = groups[0].querySelector('[aria-selected="true"]');
selected.focus();
selected.dispatchEvent(new w.KeyboardEvent('keydown', {key:'ArrowRight',bubbles:true}));
assert.equal(groups[0].querySelector('[aria-selected="true"]').dataset.src, 'media/a.mp4');
assert.equal(groups[0].querySelectorAll('.demo-tab[tabindex="0"]').length, 1);
assert.equal(w.document.activeElement.dataset.src, 'media/a.mp4');
w.document.activeElement.dispatchEvent(new w.KeyboardEvent('keydown', {key:'End',bubbles:true}));
assert.equal(groups[0].querySelector('[aria-selected="true"]').dataset.src, 'media/b.mp4');

click('.demo-tab[data-src="media/nested-b.mp4"]');
assert.ok(groups[1].querySelector('video').src.includes('media/nested-b.mp4'));
assert.ok(groups[0].querySelector('video').src.includes('media/b.mp4'), 'Other player groups stay independent');
console.log('Video parts: block grouping, nested steps, boundaries, selected media metadata and keyboard switching — OK');
w.close();
