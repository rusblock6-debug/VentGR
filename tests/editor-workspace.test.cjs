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
  const articlePath = 'sections/0/articles/0';
  const put = (path, value) => {
    const input = w.document.querySelector('[data-field="' + path + '"]');
    assert.ok(input, path);
    input.value = value;
    input.dispatchEvent(new w.Event('input', { bubbles: true }));
  };
  const select = (path) => click('[data-editor-target="' + path + '"]');
  const active = () => [...w.document.querySelectorAll('[data-editor-panel]')].filter((el) => !el.hidden);
  const snapshot = JSON.stringify(model);
  run('appData=JSON.parse(JSON.stringify(fixture));sessionContext={editor:true,authenticated:true};');
  w.location.hash = '#@editor';
  await tick();
  await tick();
  assert.equal(active().length, 1);
  assert.equal(active()[0].dataset.editorPanel, articlePath + '/steps/0');
  assert.equal(run('JSON.stringify(editorState.data)'), snapshot);
  assert.equal(run('editorState.dirty'), false);
  put(articlePath + '/steps/0/text', 'Изменённый первый шаг');
  select(articlePath);
  assert.equal(active().length, 1);
  put(articlePath + '/paragraphs/0', 'Изменённое введение');
  select(articlePath + '/steps/0');
  assert.equal(
    w.document.querySelector('[data-field="' + articlePath + '/steps/0/text"]').value,
    'Изменённый первый шаг',
  );
  assert.ok(run('editorState.dirty'));
  click('[data-add="step"]');
  await tick();
  assert.equal(active()[0].dataset.editorPanel, articlePath + '/steps/1');
  put(articlePath + '/steps/1/title', 'Новый второй шаг');
  put(articlePath + '/steps/1/text', 'Текст второго шага');
  const selectedStep = run('editorState.data.sections[0].articles[0].steps[1]');
  click('[data-list-action="up"][data-path="' + articlePath + '/steps"][data-index="1"]');
  assert.equal(run('editorState.data.sections[0].articles[0].steps[0]'), selectedStep);
  assert.equal(active()[0].dataset.editorPanel, articlePath + '/steps/0');
  assert.equal(
    w.document.querySelector('[data-field="' + articlePath + '/steps/0/text"]').value,
    'Текст второго шага',
  );
  click('[data-add="substep"][data-path="' + articlePath + '/steps/0/steps"]');
  assert.equal(active()[0].dataset.editorPanel, articlePath + '/steps/0/steps/0');
  assert.ok(
    w.document
      .querySelector('[data-editor-target="' + articlePath + '/steps/0/steps/0"]')
      .textContent.startsWith('1.1.'),
  );
  click('[data-list-action="delete"][data-path="' + articlePath + '/steps/0/steps"][data-index="0"]');
  assert.equal(active().length, 1);
  change('editor-article', '1');
  assert.equal(active()[0].dataset.editorPanel, 'sections/0/articles/1');
  change('editor-article', '0');
  assert.equal(run('editorState.data.sections[0].articles[0].paragraphs[0]'), 'Изменённое введение');
  click('[data-editor-action="save"]');
  await tick();
  await tick();
  const save = requests.find((r) => r.url === 'api/editor' && r.options.method === 'PUT');
  assert.ok(save);
  const saved = JSON.parse(save.options.body);
  assert.equal(saved.sections[0].articles[0].steps[0].text, 'Текст второго шага');
  assert.equal(save.options.headers['If-Match'], 'a'.repeat(64));

  run(
    'editorState.data.sections[0].articles[0].blocks=[{type:"paragraph",text:"Вступление <img src=x onerror=alert(1)>"},{type:"video",video:{src:"media/a.mp4",caption:"Видео"}},{type:"step",step:{...JSON.parse(JSON.stringify(fixture.sections[0].articles[0].steps[0])),blocks:[{type:"paragraph",text:"Абзац внутри шага"}]}},{type:"table",table:{columns:["A"],rows:[["B"]],id:"stable-table",navigation_title:"Проверить таблицу"}}];editorSelection=null;renderEditor();',
  );
  const blockBefore = run('JSON.stringify(editorState.data)');
  assert.equal(active()[0].dataset.editorPanel, articlePath + '/blocks/2/step');
  select(articlePath + '/blocks/0');
  assert.equal(active().length, 1);
  assert.equal(w.document.querySelector('.editor-outline img'), null);
  assert.equal(run('JSON.stringify(editorState.data)'), blockBefore);
  assert.ok(w.document.querySelector('[data-field="' + articlePath + '/images_export_only"]'));
  put(articlePath + '/blocks/0/text', 'Новое вступление');
  select(articlePath + '/blocks/1');
  assert.ok(active()[0].querySelector('[data-field$="/video/caption"]'));
  select(articlePath + '/blocks/3');
  const table = w.document.querySelector('[data-table="' + articlePath + '/blocks/3/table"]');
  table.value = 'A\tB\nC\tD';
  table.dispatchEvent(new w.Event('input', { bubbles: true }));
  assert.equal(run('editorState.data.sections[0].articles[0].blocks[3].table.id'), 'stable-table');
  select(articlePath + '/blocks/2/step/blocks/0');
  assert.equal(active().length, 1);
  click('[data-editor-step-add="' + articlePath + '"]');
  assert.equal(active()[0].dataset.editorPanel, articlePath + '/blocks/4/step');
  put(articlePath + '/blocks/4/step/title', 'Добавленный шаг');
  const newBlock = run('editorState.data.sections[0].articles[0].blocks[4]');
  click('[data-list-action="up"][data-path="' + articlePath + '/blocks"][data-index="4"]');
  assert.equal(run('editorState.data.sections[0].articles[0].blocks[3]'), newBlock);
  assert.equal(active()[0].dataset.editorPanel, articlePath + '/blocks/3/step');
  change('editor-variant', 'mvp');
  click('[data-variant-create]');
  await tick();
  assert.ok(active()[0].dataset.editorPanel.includes('/variants/mvp/'));
  const variantPath = active()[0].dataset.editorPanel;
  put(variantPath + '/text', 'Только MVP');
  change('editor-variant', 'base');
  assert.notEqual(run('editorState.data.sections[0].articles[0].blocks[2].step.text'), 'Только MVP');
  change('editor-variant', 'mvp');
  assert.equal(w.document.querySelector('[data-field="' + variantPath + '/text"]').value, 'Только MVP');
  click('[data-add="article"]');
  assert.equal(run('editorArticle'), 2);
  assert.equal(run('editorVariant'), 'base');
  assert.equal(active()[0].dataset.editorPanel, 'sections/0/articles/2');
  assert.equal(run('editorState.data.sections[0].articles[0].blocks[0].text'), 'Новое вступление');
  while (run('editorState.data.sections[0].articles.length')) {
    click('[data-list-action="delete"][data-path="sections/0/articles"]');
  }
  assert.equal(w.document.querySelectorAll('[data-editor-panel]').length, 0);
  click('[data-list-action="delete"][data-path="sections"]');
  assert.equal(run('editorState.data.sections.length'), 0);
  click('[data-add="section"]');
  assert.equal(run('editorState.data.sections.length'), 1);
  click('[data-add="article"]');
  assert.equal(active().length, 1);
  console.log(
    'Editor workspace DOM: one selected pane, legacy and block articles, nested steps, retained edits, ordering, deletion, variants, table anchors, safe labels, new articles and conflict-aware save - OK',
  );
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
