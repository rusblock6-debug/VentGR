let editorState = null,
  editorPage = 'articles',
  editorSection = 0,
  editorArticle = 0,
  editorVariant = 'base',
  editorLoading = false,
  editorSelection = null;
const clone = (value) => JSON.parse(JSON.stringify(value));
function pathGet(path) {
  return path
    .split('/')
    .filter(Boolean)
    .reduce((a, k) => a?.[k], editorState.data);
}
function pathSet(path, value) {
  const keys = path.split('/').filter(Boolean),
    last = keys.pop();
  let target = editorState.data;
  for (const key of keys) target = target[key];
  target[last] = value;
  editorState.dirty = true;
  editorStatus('Есть несохранённые изменения.');
}
function editorStatus(text) {
  const node = byId('editor-status');
  if (node) node.textContent = text;
}
function field(label, path, type = 'text', options = {}) {
  const value = pathGet(path),
    base = '<label class="editor-field"><span>' + escapeHtml(label) + '</span>';
  const attrs = ' data-field="' + escapeHtml(path) + '" data-type="' + type + '"';
  if (type === 'tags')
    return (
      '<fieldset><legend>' +
      label +
      '</legend>' +
      array(value)
        .map(
          (_, i) =>
            '<div class="editor-row">' +
            field('Метка', path + '/' + i + '/tag') +
            field('Текст', path + '/' + i + '/text', 'area') +
            controls(path, i) +
            '</div>',
        )
        .join('') +
      '<button type="button" data-add="reference-item" data-path="' +
      path +
      '">Добавить</button></fieldset>'
    );
  if (type === 'checkbox')
    return base + '<input type="checkbox"' + attrs + (value ? ' checked' : '') + '></label>';
  if (type === 'select')
    return (
      base +
      '<select' +
      attrs +
      '>' +
      options.values
        .map(
          (v) =>
            '<option value="' +
            escapeHtml(v[0]) +
            '"' +
            (v[0] === value ? ' selected' : '') +
            '>' +
            escapeHtml(v[1]) +
            '</option>',
        )
        .join('') +
      '</select></label>'
    );
  if (type === 'text' || type === 'date')
    return (
      base +
      '<input type="' +
      type +
      '"' +
      attrs +
      ' value="' +
      escapeHtml(value ?? '') +
      '"' +
      (options.readonly ? ' readonly' : '') +
      '></label>'
    );
  return (
    base +
    '<textarea rows="' +
    (type === 'area' ? 4 : 2) +
    '"' +
    attrs +
    '>' +
    escapeHtml(
      type === 'csv'
        ? array(value).join(', ')
        : type === 'json'
          ? JSON.stringify(value ?? {}, null, 2)
          : (value ?? ''),
    ) +
    '</textarea></label>'
  );
}
function controls(path, index) {
  return (
    '<div class="editor-row-actions"><button type="button" data-list-action="up" data-path="' +
    path +
    '" data-index="' +
    index +
    '" aria-label="Выше">↑</button><button type="button" data-list-action="down" data-path="' +
    path +
    '" data-index="' +
    index +
    '" aria-label="Ниже">↓</button><button type="button" data-list-action="delete" data-path="' +
    path +
    '" data-index="' +
    index +
    '">Удалить</button></div>'
  );
}
function stringsForm(label, path) {
  return (
    '<fieldset><legend>' +
    label +
    '</legend>' +
    array(pathGet(path))
      .map(
        (_, i) =>
          '<div class="editor-row">' +
          field(String(i + 1), path + '/' + i, 'area') +
          controls(path, i) +
          '</div>',
      )
      .join('') +
    '<button type="button" data-add="string" data-path="' +
    path +
    '">Добавить</button></fieldset>'
  );
}
function accessForm(path) {
  const a = pathGet(path) || {};
  if (!pathGet(path)) pathSet(path, { authenticated: false, all: [], any: [] });
  return (
    '<details><summary>Доступ</summary>' +
    field('Требуется вход', path + '/authenticated', 'checkbox') +
    field('Все разрешения (коды через запятую)', path + '/all', 'csv') +
    field('Любое из разрешений (коды через запятую)', path + '/any', 'csv') +
    '<details><summary>Доступные коды</summary><div class="permission-catalog">' +
    editorState.permissions.map((c) => '<code>' + escapeHtml(c) + '</code>').join(' ') +
    '</div></details></details>'
  );
}
function mediaForm(path, kind) {
  const label = kind === 'images' ? 'Изображения' : 'Видео';
  return (
    '<fieldset><legend>' +
    label +
    '</legend>' +
    array(pathGet(path + '/' + kind))
      .map(
        (x, i) =>
          '<div class="editor-row">' +
          field('Файл', path + '/' + kind + '/' + i + '/src') +
          field('Подпись', path + '/' + kind + '/' + i + '/caption', 'area') +
          (kind === 'videos'
            ? field('Часть ролика', path + '/' + kind + '/' + i + '/tab') +
              field('Постер', path + '/' + kind + '/' + i + '/poster')
            : '') +
          controls(path + '/' + kind, i) +
          '</div>',
      )
      .join('') +
    '<label class="upload-label">Добавить файл <input type="file" data-upload="' +
    path +
    '/' +
    kind +
    '" accept="' +
    (kind === 'images' ? '.png,.jpg,.jpeg,.webp,.gif' : '.mp4,.webm') +
    '"></label></fieldset>'
  );
}
function tableForm(path) {
  const value = pathGet(path);
  return (
    '<fieldset><legend>Таблица</legend>' +
    (value
      ? field('Идентификатор для оглавления', path + '/id') +
        field('Название в оглавлении', path + '/navigation_title') +
        '<label class="editor-field"><span>Первая строка — заголовки; столбцы разделяются табуляцией</span><textarea rows="7" data-table="' +
        path +
        '">' +
        escapeHtml([value.columns, ...value.rows].map((row) => row.join('\t')).join('\n')) +
        '</textarea></label><button type="button" data-table-remove="' +
        path +
        '">Удалить таблицу</button>'
      : '<button type="button" data-table-add="' + path + '">Добавить таблицу</button>') +
    '</fieldset>'
  );
}
function blockForm(path) {
  const body = pathGet(path);
  return (
    '<fieldset><legend>Порядок блоков</legend>' +
    array(body.blocks)
      .map((b, i) => {
        const bp = path + '/blocks/' + i;
        return (
          '<details><summary>' +
          (i + 1) +
          '. ' +
          escapeHtml(blockLabels[b.type]) +
          '</summary>' +
          (['paragraph', 'warning', 'note'].includes(b.type)
            ? field('Текст', bp + '/text', 'area')
            : b.type === 'list'
              ? stringsForm('Пункты', bp + '/items') +
                field('Нумерованный перечень', bp + '/ordered', 'checkbox')
              : b.type === 'table'
                ? tableForm(bp + '/table')
                : b.type === 'step'
                  ? field('Идентификатор', bp + '/step/id') +
                    field('Заголовок', bp + '/step/title') +
                    field('Название в навигации', bp + '/step/navigation_title') +
                    field('Текст', bp + '/step/text', 'area') +
                    field('Справочники (идентификаторы)', bp + '/step/reference_ids', 'csv') +
                    bodyForm(bp + '/step', true)
                  : field('Файл', bp + '/' + b.type + '/src') +
                    field('Подпись', bp + '/' + b.type + '/caption', 'area') +
                    (b.type === 'video'
                      ? field('Часть ролика', bp + '/video/tab') + field('Постер', bp + '/video/poster')
                      : '') +
                    '<input type="file" data-upload-single="' +
                    bp +
                    '/' +
                    b.type +
                    '" accept="' +
                    (b.type === 'image' ? '.png,.jpg,.jpeg,.webp,.gif' : '.mp4,.webm') +
                    '">') +
          controls(path + '/blocks', i) +
          '</details>'
        );
      })
      .join('') +
    '<select data-block-kind="' +
    path +
    '">' +
    Object.entries(blockLabels)
      .map(([id, title]) => '<option value="' + id + '">' + title + '</option>')
      .join('') +
    '</select><button type="button" data-block-add="' +
    path +
    '">Добавить блок</button></fieldset>'
  );
}
const blockLabels = {
  paragraph: 'Абзац',
  warning: 'Предупреждение',
  note: 'Примечание',
  list: 'Перечень',
  table: 'Таблица',
  image: 'Изображение',
  video: 'Видео',
  step: 'Шаг',
};
function bodyForm(path, insideStep = false) {
  const value = pathGet(path);
  if (value.blocks?.length)
    return field('Снимки только для выгрузки', path + '/images_export_only', 'checkbox') + blockForm(path);
  return (
    field('Снимки только для выгрузки', path + '/images_export_only', 'checkbox') +
    (!insideStep ? stringsForm('Абзацы', path + '/paragraphs') : '') +
    stringsForm('Перечень', path + '/items') +
    field('Нумерованный перечень', path + '/ordered', 'checkbox') +
    '<fieldset><legend>Шаги</legend>' +
    array(value.steps)
      .map(
        (s, i) =>
          '<details class="editor-step"><summary>' +
          (i + 1) +
          '. ' +
          escapeHtml(s.title) +
          '</summary>' +
          field('Идентификатор', path + '/steps/' + i + '/id') +
          field('Заголовок', path + '/steps/' + i + '/title') +
          field('Название в навигации', path + '/steps/' + i + '/navigation_title') +
          field('Текст', path + '/steps/' + i + '/text', 'area') +
          field('Справочники (идентификаторы)', path + '/steps/' + i + '/reference_ids', 'csv') +
          bodyForm(path + '/steps/' + i, true) +
          controls(path + '/steps', i) +
          '</details>',
      )
      .join('') +
    '<button type="button" data-add="' +
    (insideStep ? 'substep' : 'step') +
    '" data-path="' +
    path +
    '/steps">' +
    (insideStep ? 'Добавить подшаг' : 'Добавить шаг') +
    '</button></fieldset>' +
    stringsForm('Предупреждения', path + '/warnings') +
    field('Примечание', path + '/note', 'nullable') +
    tableForm(path + '/table') +
    mediaForm(path, 'images') +
    mediaForm(path, 'videos') +
    '<button type="button" data-block-convert="' +
    path +
    '">Изменить порядок блоков</button>'
  );
}
function legacyBlocks(body) {
  const blocks = [];
  for (const text of array(body.paragraphs)) blocks.push({ type: 'paragraph', text });
  if (body.items?.length) blocks.push({ type: 'list', items: clone(body.items), ordered: body.ordered });
  for (const step of array(body.steps)) blocks.push({ type: 'step', step: clone(step) });
  for (const text of array(body.warnings)) blocks.push({ type: 'warning', text });
  if (body.note) blocks.push({ type: 'note', text: body.note });
  if (body.table) blocks.push({ type: 'table', table: clone(body.table) });
  for (const image of array(body.images)) blocks.push({ type: 'image', image: clone(image) });
  for (const video of array(body.videos)) blocks.push({ type: 'video', video: clone(video) });
  return blocks;
}
function emptyBody() {
  return {
    paragraphs: [],
    steps: [],
    note: null,
    warnings: [],
    table: null,
    images: [],
    videos: [],
    items: [],
    ordered: false,
    blocks: [],
    images_export_only: false,
  };
}
function newID(prefix) {
  return prefix + '-' + crypto.getRandomValues(new Uint32Array(2)).join('-');
}
function defaultItem(kind) {
  if (kind === 'navigation-group') return { id: newID('topic'), title: '' };
  if (kind === 'string') return '';
  if (kind === 'reference-item') return { tag: '', text: '' };
  if (kind === 'step' || kind === 'substep')
    return {
      id: newID('step'),
      title: '',
      text: '',
      images: [],
      videos: [],
      items: [],
      ordered: true,
      steps: [],
      warnings: [],
      note: null,
      table: null,
      blocks: [],
      reference_ids: [],
    };
  if (kind === 'article')
    return {
      ...emptyBody(),
      id: newID('article'),
      title: '',
      description: '',
      links: [],
      requires: { authenticated: false, all: [], any: [] },
      variants: {},
      audiences: [],
      offline_allowed: true,
      reference_ids: [],
    };
  if (kind === 'section')
    return {
      id: newID('section'),
      title: '',
      description: '',
      icon: 'book',
      requires: { authenticated: false, all: [], any: [] },
      articles: [],
    };
  const common = { id: newID(kind), requires: { authenticated: false, all: [], any: [] } };
  if (kind === 'terms') return { ...common, term: '', definition: '' };
  if (kind === 'references')
    return {
      ...common,
      title: '',
      symbol: '',
      unit: '',
      description: '',
      formula: '',
      influence: '',
      links: [],
      group: '',
      shown_in: [],
      impact: [],
      color: '',
    };
  if (kind === 'catalog') return { ...common, title: '', description: '', links: [], related: [] };
  if (kind === 'audiences') return { id: newID('audience'), title: '' };
  if (kind === 'changelog')
    return {
      date: new Date().toISOString().slice(0, 10),
      version: '',
      section: '',
      text: '',
      articles: [],
      highlights: {},
      changes: [],
      requires: { authenticated: false, all: [], any: [] },
    };
}
async function renderEditor() {
  if (!editorState) {
    if (editorLoading) return;
    editorLoading = true;
    byId('dynamic-content').textContent = 'Загрузка редактора…';
    try {
      const result = await (await api('api/editor')).json();
      editorState = { ...result, dirty: false };
    } catch (e) {
      notice(e.message);
      return;
    } finally {
      editorLoading = false;
    }
  }
  if (!location.hash.startsWith('#@editor')) return;
  const pages = [
    ['articles', 'Статьи'],
    ['metadata', 'Обложка и версии'],
    ['references', 'Справочники'],
    ['terms', 'Термины'],
    ['documents', 'Библиотека'],
    ['catalog', 'Каталог'],
    ['audiences', 'Аудитории'],
    ['changelog', 'История изменений'],
    ['json', 'JSON'],
    ['history', 'Сохранённые версии'],
  ];
  byId('dynamic-content').innerHTML =
    '<div class="editor"><div class="editor-toolbar"><h1>Редактор документации</h1><label>Материалы <select id="editor-page">' +
    pages
      .map(
        ([id, title]) =>
          '<option value="' + id + '"' + (editorPage === id ? ' selected' : '') + '>' + title + '</option>',
      )
      .join('') +
    '</select></label><div class="editor-primary-actions"><button data-editor-action="preview">Предпросмотр</button><button class="editor-save" data-editor-action="save">Сохранить</button><details class="editor-options"><summary>Действия</summary><div><button data-editor-action="validate">Проверить</button><button data-editor-action="reload">Загрузить текущую версию</button></div></details></div></div><p id="editor-status" role="status">' +
    (editorState.dirty ? 'Есть несохранённые изменения.' : 'Версия загружена.') +
    '</p><div id="editor-form">' +
    editorPageHtml() +
    '</div></div>';
  bindEditor();
  if (editorPage === 'history') loadHistory();
}
function editorPageHtml() {
  if (editorPage === 'json')
    return (
      '<label class="editor-field"><span>JSON</span><textarea id="editor-json" class="json-editor" spellcheck="false">' +
      escapeHtml(JSON.stringify(editorState.data, null, 2)) +
      '</textarea></label>'
    );
  if (editorPage === 'history') return '<div id="editor-history">Загрузка…</div>';
  if (editorPage === 'metadata')
    return (
      field('Название документации', 'title') +
      field('Продукт', 'product') +
      field('Описание', 'description', 'area') +
      field('Версия документации', 'version') +
      field('Версия продукта', 'product_version') +
      field('Дата обновления', 'updated', 'date') +
      field('Доступ', 'access', 'select', {
        values: [
          ['public', 'Открытая документация'],
          ['authenticated', 'После входа'],
        ],
      }) +
      stringsForm('Вступление', 'introduction')
    );
  if (editorPage === 'articles') return editorArticlePage();
  const collection = editorPage;
  let html = '';
  if (collection === 'documents')
    html +=
      '<label class="upload-label">Добавить документ <input type="file" data-upload-document accept=".pdf,.docx,.xlsx,.csv,.txt"></label>';
  const definitions = {
    terms: [
      ['Термин', 'term', 'text'],
      ['Определение', 'definition', 'area'],
    ],
    references: [
      ['Справочник', 'directory', 'text'],
      ['Название справочника', 'directory_title', 'text'],
      ['Группа', 'group', 'text'],
      ['Название', 'title', 'text'],
      ['Обозначение', 'symbol', 'text'],
      ['Единица измерения', 'unit', 'text'],
      ['Описание', 'description', 'area'],
      ['Формула', 'formula', 'area'],
      ['Примечание / влияние на расчёт', 'influence', 'area'],
      ['Где видно', 'shown_in', 'tags'],
      ['На что влияет', 'impact', 'tags'],
      ['Цвет', 'color', 'text'],
      ['Статьи', 'links', 'csv'],
    ],
    documents: [
      ['Название', 'title', 'text'],
      ['Категория', 'category', 'text'],
      ['Группировки', 'groups', 'json'],
      ['Архивный документ', 'archived', 'checkbox'],
      ['Файл', 'src', 'text'],
      ['Разрешить автономный HTML', 'offline_allowed', 'checkbox'],
    ],
    catalog: [
      ['Название', 'title', 'text'],
      ['Описание', 'description', 'area'],
      ['Статьи', 'links', 'csv'],
      ['Связанные элементы', 'related', 'csv'],
    ],
    audiences: [['Название', 'title', 'text']],
    changelog: [
      ['Дата', 'date', 'date'],
      ['Версия', 'version', 'text'],
      ['Раздел', 'section', 'text'],
      ['Изменение', 'text', 'area'],
      ['Статьи', 'articles', 'csv'],
      ['Подсвечиваемый текст по идентификаторам статей', 'highlights', 'json'],
      ['Группы изменений', 'changes', 'json'],
    ],
  };
  html += array(editorState.data[collection])
    .map((v, i) => {
      const path = collection + '/' + i;
      return (
        '<details class="editor-record"><summary>' +
        escapeHtml(v.title || v.term || v.version || v.id || String(i + 1)) +
        '</summary>' +
        (collection === 'changelog' ? '' : field('Идентификатор', path + '/id')) +
        (collection === 'references'
          ? field('Скрыть запись для читателей', path + '/hidden', 'checkbox')
          : '') +
        definitions[collection].map(([label, key, type]) => field(label, path + '/' + key, type)).join('') +
        (collection === 'audiences' ? '' : accessForm(path + '/requires')) +
        controls(collection, i) +
        '</details>'
      );
    })
    .join('');
  if (collection !== 'documents')
    html += '<button data-add="' + collection + '" data-path="' + collection + '">Добавить</button>';
  return html;
}
function parseAdvanced() {
  for (const field of document.querySelectorAll('#editor-form [data-type=json]'))
    pathSet(field.dataset.field, JSON.parse(field.value));
  const input = byId('editor-json');
  if (input) {
    try {
      editorState.data = JSON.parse(input.value);
    } catch {
      throw new Error('В JSON есть синтаксическая ошибка. Исправьте её перед продолжением.');
    }
  }
}
function bindEditor() {
  const form = byId('dynamic-content');
  byId('editor-page').onchange = (e) => {
    try {
      parseAdvanced();
      editorPage = e.target.value;
      editorSelection = null;
      renderEditor();
    } catch (err) {
      editorStatus(err.message);
      e.target.value = editorPage;
    }
  };
  const section = byId('editor-section');
  if (section)
    section.onchange = (e) => {
      editorSection = Number(e.target.value);
      editorArticle = 0;
      editorVariant = 'base';
      editorSelection = null;
      renderEditor();
    };
  const article = byId('editor-article');
  if (article)
    article.onchange = (e) => {
      editorArticle = Number(e.target.value);
      editorVariant = 'base';
      editorSelection = null;
      renderEditor();
    };
  const variant = byId('editor-variant');
  if (variant)
    variant.onchange = (e) => {
      editorVariant = e.target.value;
      editorSelection = null;
      renderEditor();
    };
  const editorJSON = byId('editor-json');
  if (editorJSON)
    editorJSON.oninput = () => {
      editorState.dirty = true;
      editorStatus('Есть несохранённые изменения.');
    };
  form.oninput = (e) => {
    const target = e.target,
      path = target.dataset.field;
    if (path) {
      const type = target.dataset.type;
      if (type === 'json') {
        try {
          pathSet(path, JSON.parse(target.value));
        } catch {
          editorStatus('В поле JSON есть синтаксическая ошибка.');
        }
        return;
      }
      pathSet(
        path,
        type === 'checkbox'
          ? target.checked
          : type === 'csv'
            ? target.value
                .split(',')
                .map((x) => x.trim())
                .filter(Boolean)
            : type === 'nullable'
              ? target.value || null
              : target.value,
      );
    }
    if (target.dataset.table) {
      const rows = target.value.split('\n').map((line) => line.split('\t'));
      pathSet(target.dataset.table, {
        ...pathGet(target.dataset.table),
        columns: rows[0],
        rows: rows.slice(1),
      });
    }
  };
  form.onclick = async (e) => {
    const target = e.target.closest('button');
    if (!target) return;
    try {
      if (target.dataset.editorTarget) {
        editorSelectNode(target.dataset.editorTarget);
        return;
      }
      if (target.dataset.editorStepAdd) {
        const path = target.dataset.editorStepAdd,
          blocks = pathGet(path + '/blocks');
        blocks.push({ type: 'step', step: defaultItem('step') });
        pathSet(path + '/blocks', blocks);
        editorSelection = path + '/blocks/' + (blocks.length - 1) + '/step';
        renderEditor();
        return;
      }
      if (target.dataset.editorAction) await editorAction(target.dataset.editorAction);
      if (target.dataset.blockConvert) {
        const value = pathGet(target.dataset.blockConvert),
          blocks = legacyBlocks(value);
        for (const name of ['paragraphs', 'items', 'steps', 'warnings', 'images', 'videos'])
          if (name in value) value[name] = [];
        value.note = null;
        value.table = null;
        value.blocks = blocks.length ? blocks : [{ type: 'paragraph', text: '' }];
        editorState.dirty = true;
        renderEditor();
      }
      if (target.dataset.blockAdd) {
        const path = target.dataset.blockAdd,
          type = form.querySelector('[data-block-kind="' + path + '"]').value,
          item = { type };
        if (['paragraph', 'warning', 'note'].includes(type)) item.text = '';
        else if (type === 'list') {
          item.items = [''];
          item.ordered = false;
        } else if (type === 'table') item.table = { columns: [''], rows: [] };
        else if (type === 'step') item.step = defaultItem('step');
        else item[type] = { src: '', caption: '', ...(type === 'video' ? { tab: '', poster: '' } : {}) };
        const values = pathGet(path + '/blocks');
        values.push(item);
        pathSet(path + '/blocks', values);
        editorSelection = path + '/blocks/' + (values.length - 1) + (type === 'step' ? '/step' : '');
        renderEditor();
      }
      if (target.dataset.add) {
        const path = target.dataset.path,
          kind = target.dataset.add,
          items = pathGet(path) || [];
        items.push(defaultItem(kind));
        pathSet(path, items);
        if (kind === 'step' || kind === 'substep') editorSelection = path + '/' + (items.length - 1);
        if (kind === 'article') {
          editorArticle = items.length - 1;
          editorVariant = 'base';
          editorSelection = null;
        }
        if (kind === 'section') {
          editorSection = items.length - 1;
          editorArticle = 0;
          editorVariant = 'base';
          editorSelection = null;
        }
        renderEditor();
      }
      if (target.dataset.listAction) {
        const path = target.dataset.path,
          index = Number(target.dataset.index),
          items = pathGet(path),
          action = target.dataset.listAction,
          current = editorPage === 'articles' ? editorArticleContext() : null,
          selected = editorSelection ? pathGet(editorSelection) : null;
        if (action === 'delete') {
          if (!confirm('Удалить выбранный элемент из черновика?')) return;
          items.splice(index, 1);
        } else {
          const other = index + (action === 'up' ? -1 : 1);
          if (other < 0 || other >= items.length) return;
          [items[index], items[other]] = [items[other], items[index]];
        }
        pathSet(path, items);
        if (path === 'sections' && editorState.data.section_groups) {
          const groups = editorState.data.section_groups;
          for (const group of groups)
            group.sections = items.filter((section) => group.sections.includes(section.id)).map((section) => section.id);
          pathSet('section_groups', groups.filter((group) => group.sections.length));
        }
        if (current) {
          const si = editorState.data.sections.indexOf(current.section);
          if (si >= 0) editorSection = si;
          const next = editorArticleContext(),
            ai = next.section?.articles.indexOf(current.article);
          if (ai >= 0) editorArticle = ai;
          editorKeepSelected(selected);
        }
        renderEditor();
      }
      if (target.dataset.tableAdd) {
        pathSet(target.dataset.tableAdd, { columns: [''], rows: [] });
        renderEditor();
      }
      if (target.dataset.tableRemove) {
        pathSet(target.dataset.tableRemove, null);
        renderEditor();
      }
      if (target.dataset.variantCreate) {
        const a = pathGet(target.dataset.variantCreate);
        a.variants[editorVariant] = Object.fromEntries(
          bodyFields.map((k) => [k, clone(a[k] === undefined ? emptyBody()[k] : a[k])]),
        );
        editorState.dirty = true;
        renderEditor();
      }
      if (target.dataset.variantRemove) {
        delete pathGet(target.dataset.variantRemove).variants[editorVariant];
        editorState.dirty = true;
        renderEditor();
      }
      if (target.dataset.restore) {
        if (editorState.dirty && !confirm('Заменить черновик сохранённой версией?')) return;
        await api('api/history/' + target.dataset.restore, {
          method: 'POST',
          headers: { 'If-Match': editorState.revision },
        });
        editorState = null;
        await loadReader();
      }
    } catch (err) {
      editorStatus(err.message);
    }
  };
  form.onchange = async (e) => {
    const input = e.target;
    if (input.type !== 'file' || !input.files[0]) return;
    const file = input.files[0];
    editorStatus('Загрузка файла…');
    try {
      const result = await (
        await api('api/files?name=' + encodeURIComponent(file.name), {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: file,
        })
      ).json();
      if (input.hasAttribute('data-upload-document')) {
        editorState.data.documents.push({
          id: newID('document'),
          title: file.name,
          category: '',
          src: result.src,
          requires: { authenticated: false, all: [], any: [] },
          offline_allowed: true,
        });
        editorState.dirty = true;
      } else if (input.dataset.uploadSingle) {
        pathSet(input.dataset.uploadSingle + '/src', result.src);
      } else {
        const path = input.dataset.upload,
          items = pathGet(path) || [];
        items.push({ src: result.src, caption: '' });
        pathSet(path, items);
      }
      renderEditor();
    } catch (err) {
      editorStatus(err.message);
    }
  };
}
async function editorAction(action) {
  parseAdvanced();
  if (action === 'reload') {
    if (editorState.dirty && !confirm('Загрузить сохранённую версию и заменить черновик?')) return;
    editorState = null;
    await renderEditor();
    return;
  }
  if (action === 'validate') {
    const result = await (await api('api/editor/validate', jsonOptions(editorState.data))).json();
    editorStatus('Проверка пройдена. Статей: ' + result.articles + '.');
  }
  if (action === 'save') {
    editorStatus('Сохранение…');
    const result = await (
      await api('api/editor', jsonOptions(editorState.data, 'PUT', { 'If-Match': editorState.revision }))
    ).json();
    editorState.revision = result.revision;
    editorState.dirty = false;
    await loadReader();
    editorStatus('Сохранено.');
  }
  if (action === 'preview') previewEditor();
}
function previewEditor() {
  const d = dialog(
    'editor-preview-dialog',
    'Предпросмотр',
    '<div class="reader-actions"><label>Вариант <select id="preview-variant"><option value="full">Полный</option><option value="mvp">MVP</option></select></label><details><summary>Разрешения для просмотра</summary><div class="permission-checks">' +
      editorState.permissions
        .map(
          (c) =>
            '<label><input type="checkbox" value="' +
            escapeHtml(c) +
            '" checked> ' +
            escapeHtml(c) +
            '</label>',
        )
        .join('') +
      '</div></details><button id="preview-refresh">Показать</button></div><p id="preview-status" role="status"></p><div id="editor-preview-content"></div>',
  );
  async function refresh() {
    try {
      const codes = [...d.querySelectorAll('input:checked')].map((e) => e.value);
      const data = await (
        await api(
          'api/editor/preview',
          jsonOptions({
            data: editorState.data,
            permissions: codes,
            ui_variant: byId('preview-variant').value,
          }),
        )
      ).json();
      const previous = appData;
      try {
        closeDemoPlayer();
        releaseInlineDemos();
        d.previewData = data;
        appData = data;
        byId('editor-preview-content').innerHTML =
          renderHome() +
          data.sections
            .map(
              (s) => sectionHeader(s.title, s.description, s.icon) + s.articles.map(renderArticle).join(''),
            )
            .join('') +
          (data.references?.length ? sectionHeader('Справочники', '', 'book') + referencesHtml() : '') +
          (data.terms?.length
            ? sectionHeader('Термины', '', 'book') +
              data.terms
                .map(
                  (t) =>
                    '<h3>' +
                    escapeHtml(t.term) +
                    '</h3><p class="reader-paragraph">' +
                    escapeHtml(t.definition) +
                    '</p>',
                )
                .join('')
            : '') +
          (data.catalog?.length ? catalogHtml() : '') +
          (data.documents?.length
            ? sectionHeader('Библиотека', '', 'book') +
              data.documents
                .map(
                  (doc) =>
                    '<div class="pdocs-row" data-draft-document="' +
                    doc.id +
                    '"><span class="pdocs-name">' +
                    escapeHtml(doc.title) +
                    '</span><span class="pdocs-meta">' +
                    escapeHtml(doc.category) +
                    '</span></div>',
                )
                .join('')
            : '');
        armInlineDemos(byId('editor-preview-content'));
      } finally {
        appData = previous;
      }
      byId('preview-status').textContent = 'Предпросмотр с выбранными разрешениями.';
    } catch (err) {
      byId('preview-status').textContent = err.message;
    }
  }
  d.addEventListener('click', (e) => {
    const image = e.target.closest('[data-image]'),
      video = e.target.closest('[data-video]'),
      ref = e.target.closest('[data-reference-ids]'),
      doc = e.target.closest('[data-draft-document]');
    if (image) openImage(image.dataset.image, byId('editor-preview-content'));
    if (video) openVideo(video.dataset.video, video.dataset.caption, video.closest('.demo-inline'));
    if (doc) openLibrary(doc.dataset.draftDocument, d.previewData);
    if (ref) {
      e.preventDefault();
      const previous = appData;
      appData = d.previewData;
      try {
        openReferences(
          ref.dataset.referenceIds.split(','),
          ref.dataset.referenceTitle,
          d.previewData,
          byId('editor-preview-content'),
        );
      } finally {
        appData = previous;
      }
    } else {
      const link = e.target.closest('#editor-preview-content a');
      if (link && link.getAttribute('href')?.startsWith('#')) {
        e.preventDefault();
        const key = decodeURIComponent(link.getAttribute('href').split('/').at(-1).replace(/^#/, '')),
          target = byId('editor-preview-content').querySelector('[id="' + key + '"]');
        target?.scrollIntoView({ block: 'start' });
      }
    }
  });
  d.onclose = () => {
    closeDemoPlayer();
    releaseInlineDemos();
  };
  byId('preview-refresh').onclick = refresh;
  refresh();
}
async function loadHistory() {
  try {
    const items = await (await api('api/history')).json();
    if (!byId('editor-history')) return;
    byId('editor-history').innerHTML = items.length
      ? items
          .map(
            (item) =>
              '<div class="history-version"><span>' +
              escapeHtml(new Date(item.modified * 1000).toLocaleString('ru-RU')) +
              '</span><code>' +
              item.revision.slice(0, 12) +
              '</code><button data-restore="' +
              item.revision +
              '">Восстановить</button></div>',
          )
          .join('')
      : 'Сохранённых предыдущих версий пока нет.';
  } catch (err) {
    editorStatus(err.message);
  }
}
function editorArticleContext() {
  const sections = editorState.data.sections;
  editorSection = Math.max(0, Math.min(editorSection, sections.length - 1));
  const section = sections[editorSection],
    sp = 'sections/' + editorSection;
  if (!section) return { sections, sp };
  editorArticle = Math.max(0, Math.min(editorArticle, section.articles.length - 1));
  const article = section.articles[editorArticle],
    ap = sp + '/articles/' + editorArticle;
  return {
    sections,
    section,
    sp,
    article,
    ap,
    bp: editorVariant === 'base' ? ap : ap + '/variants/' + editorVariant,
  };
}
function editorOutlineNodes(path) {
  const nodes = [];
  if (!path) return nodes;
  function walk(bodyPath, prefix = '', depth = 0) {
    const body = pathGet(bodyPath);
    if (!body) return;
    if (body.blocks?.length) {
      let stepNumber = 0;
      body.blocks.forEach((block, index) => {
        const blockPath = bodyPath + '/blocks/' + index;
        if (block.type === 'step') {
          const number = prefix + ++stepNumber,
            stepPath = blockPath + '/step';
          nodes.push({
            path: stepPath,
            kind: 'step',
            label: number + '. ' + (block.step.title || 'Новый шаг'),
            number,
            depth,
            list: bodyPath + '/blocks',
            index,
          });
          walk(stepPath, number + '.', depth + 1);
        } else {
          const caption = block.text || block.image?.caption || block.video?.caption || '';
          nodes.push({
            path: blockPath,
            kind: block.type,
            label:
              (blockLabels[block.type] || block.type) +
              (caption ? ' · ' + caption.replace(/\s+/g, ' ').slice(0, 48) : ''),
            depth,
            list: bodyPath + '/blocks',
            index,
          });
        }
      });
    } else {
      if (depth === 0) nodes.push({ path: bodyPath, kind: 'intro', label: 'Вводный текст', depth: 0 });
      array(body.steps).forEach((step, index) => {
        const number = prefix + (index + 1),
          stepPath = bodyPath + '/steps/' + index;
        nodes.push({
          path: stepPath,
          kind: 'step',
          label: number + '. ' + (step.title || 'Новый шаг'),
          number,
          depth,
          list: bodyPath + '/steps',
          index,
        });
        walk(stepPath, number + '.', depth + 1);
      });
    }
  }
  walk(path);
  return nodes;
}
function editorMediaDetails(path, kind) {
  const title = kind === 'images' ? 'Изображения' : 'Видео',
    count = array(pathGet(path + '/' + kind)).length;
  return (
    '<details class="editor-attachment"><summary>' +
    title +
    (count ? ' (' + count + ')' : '') +
    '</summary>' +
    mediaForm(path, kind) +
    '</details>'
  );
}
function editorBodyExtras(path) {
  const body = pathGet(path);
  if (body.blocks?.length) return '';
  return (
    '<div class="editor-attachments">' +
    editorMediaDetails(path, 'images') +
    editorMediaDetails(path, 'videos') +
    '<details class="editor-attachment"><summary>Таблица</summary>' +
    tableForm(path + '/table') +
    '</details></div>' +
    '<details class="editor-more-content"><summary>Перечни, предупреждения и примечание</summary>' +
    stringsForm('Перечень', path + '/items') +
    field('Нумерованный перечень', path + '/ordered', 'checkbox') +
    stringsForm('Предупреждения', path + '/warnings') +
    field('Примечание', path + '/note', 'nullable') +
    '</details>'
  );
}
function editorNodeForm(node) {
  const path = node.path,
    value = pathGet(path);
  let html = '';
  if (node.kind === 'intro')
    html =
      '<h2>Вводный текст</h2>' +
      stringsForm('Абзацы', path + '/paragraphs') +
      editorBodyExtras(path) +
      '<details class="editor-properties"><summary>Дополнительные свойства</summary>' +
      field('Снимки только для выгрузки', path + '/images_export_only', 'checkbox') +
      '<button type="button" data-block-convert="' +
      path +
      '">Изменить порядок блоков</button></details>';
  else if (node.kind === 'step') {
    html =
      field('Заголовок шага', path + '/title') +
      field('Текст', path + '/text', 'area') +
      editorBodyExtras(path) +
      '<details class="editor-properties"><summary>Дополнительные свойства шага</summary>' +
      field('Название в навигации', path + '/navigation_title') +
      field('Идентификатор', path + '/id') +
      field('Справочники (идентификаторы)', path + '/reference_ids', 'csv') +
      field('Снимки только для выгрузки', path + '/images_export_only', 'checkbox') +
      (value.blocks?.length
        ? ''
        : '<button type="button" data-block-convert="' + path + '">Изменить порядок блоков</button>') +
      '</details>' +
      '<details class="editor-more-content"><summary>Вложенные шаги и блоки</summary>' +
      editorAddContent(path, true) +
      '</details>';
  } else if (['paragraph', 'warning', 'note'].includes(node.kind))
    html = '<h2>' + blockLabels[node.kind] + '</h2>' + field('Текст', path + '/text', 'area');
  else if (node.kind === 'list')
    html =
      '<h2>Перечень</h2>' +
      stringsForm('Пункты', path + '/items') +
      field('Нумерованный перечень', path + '/ordered', 'checkbox');
  else if (node.kind === 'table') html = tableForm(path + '/table');
  else if (['image', 'video'].includes(node.kind)) {
    const mp = path + '/' + node.kind;
    html =
      '<h2>' +
      blockLabels[node.kind] +
      '</h2>' +
      field('Файл', mp + '/src') +
      field('Подпись', mp + '/caption', 'area') +
      (node.kind === 'video' ? field('Часть ролика', mp + '/tab') + field('Постер', mp + '/poster') : '') +
      '<label class="upload-label">Добавить файл<input type="file" data-upload-single="' +
      mp +
      '" accept="' +
      (node.kind === 'image' ? '.png,.jpg,.jpeg,.webp,.gif' : '.mp4,.webm') +
      '"></label>';
  }
  if (node.list)
    html +=
      '<details class="editor-node-actions"><summary>Порядок и удаление</summary>' +
      controls(node.list, node.index) +
      '</details>';
  return html;
}
function editorAddContent(path, nested = false) {
  const body = pathGet(path),
    label = nested ? 'Добавить подшаг' : 'Добавить шаг';
  const stepButton = body.blocks?.length
    ? '<button type="button" data-editor-step-add="' + path + '">' + label + '</button>'
    : '<button type="button" data-add="' +
      (nested ? 'substep' : 'step') +
      '" data-path="' +
      path +
      '/steps">' +
      label +
      '</button>';
  const blockButton = body.blocks?.length
    ? '<details class="editor-add-block"><summary>Добавить блок</summary><select aria-label="Тип нового блока" data-block-kind="' +
      path +
      '">' +
      Object.entries(blockLabels)
        .map(([id, title]) => '<option value="' + id + '">' + title + '</option>')
        .join('') +
      '</select><button type="button" data-block-add="' +
      path +
      '">Добавить блок</button></details>'
    : '';
  return '<div class="editor-add-content">' + stepButton + blockButton + '</div>';
}
function editorSectionProperties(section, path) {
  return (
    field('Скрыть раздел для читателей', path + '/hidden', 'checkbox') +
    field('Идентификатор', path + '/id') +
    field('Заголовок', path + '/title') +
    field('Описание', path + '/description', 'area') +
    field('Отображение раздела', path + '/layout', 'select', {
      values: [
        ['continuous', 'Все статьи подряд'],
        ['articles', 'Список инструкций и отдельные статьи'],
      ],
    }) +
    '<fieldset><legend>Темы навигации</legend>' +
    array(section.navigation_groups)
      .map(
        (g, i) =>
          '<div class="editor-row">' +
          field('Идентификатор', path + '/navigation_groups/' + i + '/id') +
          field('Название', path + '/navigation_groups/' + i + '/title') +
          controls(path + '/navigation_groups', i) +
          '</div>',
      )
      .join('') +
    '<button type="button" data-add="navigation-group" data-path="' +
    path +
    '/navigation_groups">Добавить тему</button></fieldset>' +
    field('Значок', path + '/icon', 'select', {
      values: [
        'folder',
        'model',
        'results',
        'settings',
        'book',
        'file-text',
        'rocket',
        'circle-play',
        'workflow',
        'gauge',
        'sigma',
        'messages-square',
      ].map((x) => [x, x]),
    }) +
    accessForm(path + '/requires')
  );
}
function editorArticleProperties(section, article, path) {
  return (
    field('Скрыть статью для читателей', path + '/hidden', 'checkbox') +
    field('Заголовок', path + '/title') +
    field('Название в навигации', path + '/navigation_title') +
    (section.navigation_groups?.length
      ? field('Тема навигации', path + '/navigation_group', 'select', {
          values: [['', 'Без темы'], ...section.navigation_groups.map((g) => [g.id, g.title])],
        })
      : '') +
    field('Описание', path + '/description', 'area') +
    '<details><summary>Ссылки и идентификаторы</summary>' +
    field('Постоянный идентификатор', path + '/id') +
    field('Ссылки на статьи (идентификаторы через запятую)', path + '/links', 'csv') +
    field('Справочники (идентификаторы)', path + '/reference_ids', 'csv') +
    '</details>' +
    field('Аудитории (идентификаторы через запятую)', path + '/audiences', 'csv') +
    field('Разрешить автономный HTML', path + '/offline_allowed', 'checkbox') +
    accessForm(path + '/requires')
  );
}
function editorArticlePage() {
  const { sections, section, sp, article, ap, bp } = editorArticleContext();
  let html =
    '<div class="editor-article-selectors"><label>Раздел<select id="editor-section">' +
    sections
      .map(
        (s, i) =>
          '<option value="' +
          i +
          '"' +
          (i === editorSection ? ' selected' : '') +
          '>' +
          escapeHtml(s.title || s.id) +
          '</option>',
      )
      .join('') +
    '</select></label>';
  if (!section)
    return (
      html + '</div><button type="button" data-add="section" data-path="sections">Добавить раздел</button>'
    );
  html +=
    '<label>Статья<select id="editor-article">' +
    section.articles
      .map(
        (a, i) =>
          '<option value="' +
          i +
          '"' +
          (i === editorArticle ? ' selected' : '') +
          '>' +
          escapeHtml(a.title || a.id) +
          '</option>',
      )
      .join('') +
    '</select></label></div>';
  html +=
    '<div class="editor-settings"><details class="editor-properties"><summary>Свойства раздела</summary>' +
    editorSectionProperties(section, sp) +
    '<div class="editor-management"><button type="button" data-add="section" data-path="sections">Добавить раздел</button>' +
    controls('sections', editorSection) +
    '</div></details>';
  if (!article)
    return (
      html +
      '</div><button type="button" data-add="article" data-path="' +
      sp +
      '/articles">Добавить статью</button>'
    );
  html +=
    '<details class="editor-properties"><summary>Свойства статьи</summary>' +
    editorArticleProperties(section, article, ap) +
    '<label class="editor-field"><span>Вариант материала</span><select id="editor-variant">' +
    [
      ['base', 'Основной'],
      ['full', 'Полный'],
      ['mvp', 'MVP'],
    ]
      .map(
        ([id, title]) =>
          '<option value="' +
          id +
          '"' +
          (id === editorVariant ? ' selected' : '') +
          '>' +
          title +
          '</option>',
      )
      .join('') +
    '</select></label>' +
    (pathGet(bp)?.blocks?.length
      ? field('Снимки только для выгрузки', bp + '/images_export_only', 'checkbox')
      : '') +
    (editorVariant !== 'base' && article.variants[editorVariant]
      ? '<button type="button" data-variant-remove="' + ap + '">Удалить вариант</button>'
      : '') +
    '<div class="editor-management"><button type="button" data-add="article" data-path="' +
    sp +
    '/articles">Добавить статью</button>' +
    controls(sp + '/articles', editorArticle) +
    '</div></details></div>';
  if (!pathGet(bp))
    return (
      html +
      '<div class="editor-empty"><button data-variant-create="' +
      ap +
      '">Создать вариант на основе основного</button></div>'
    );
  const nodes = editorOutlineNodes(bp);
  if (!nodes.some((n) => n.path === editorSelection))
    editorSelection = (nodes.find((n) => n.kind === 'step') || nodes[0])?.path;
  html +=
    '<div class="editor-workspace"><nav class="editor-outline" aria-label="Содержание статьи"><div class="editor-outline-caption">Содержание статьи</div>' +
    nodes
      .map(
        (node, i) =>
          '<button type="button" data-editor-target="' +
          node.path +
          '" aria-controls="editor-node-' +
          i +
          '"' +
          (node.path === editorSelection ? ' aria-current="true"' : '') +
          ' style="--editor-node-depth:' +
          node.depth +
          '"><span class="editor-outline-label">' +
          escapeHtml(node.label) +
          '</span></button>',
      )
      .join('') +
    editorAddContent(bp) +
    '</nav><div class="editor-detail">' +
    nodes
      .map(
        (node, i) =>
          '<section id="editor-node-' +
          i +
          '" data-editor-panel="' +
          node.path +
          '" aria-label="' +
          escapeHtml(node.label) +
          '"' +
          (node.path === editorSelection ? '' : ' hidden') +
          '>' +
          editorNodeForm(node) +
          '</section>',
      )
      .join('') +
    '</div></div>';
  return html;
}
function editorSelectNode(path) {
  editorSelection = path;
  document.querySelectorAll('[data-editor-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.editorPanel !== path;
  });
  document.querySelectorAll('[data-editor-target]').forEach((button) => {
    if (button.dataset.editorTarget === path) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  });
}
function editorKeepSelected(value) {
  if (editorPage !== 'articles' || !value) return;
  const { bp } = editorArticleContext();
  editorSelection = editorOutlineNodes(bp).find((node) => pathGet(node.path) === value)?.path || null;
}
window.addEventListener('beforeunload', (event) => {
  if (editorState?.dirty) {
    event.preventDefault();
    event.returnValue = '';
  }
});
