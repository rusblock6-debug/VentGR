let tocOpen = new Map(),
  pageAnchorSelection = null;
/* Reader tools use the server-filtered model. No permission decisions are made here. */
let sessionContext = {},
  offline = window.__VENTGR_OFFLINE__ || null,
  activeRoute = '',
  positions = new Map(),
  changedArticles = new Set(),
  changedHighlights = {},
  changeHighlightTimer = null,
  changeHighlightRoute = '',
  audience = '';
const bodyFields = [
  'paragraphs',
  'steps',
  'note',
  'warnings',
  'table',
  'images',
  'videos',
  'items',
  'ordered',
  'blocks',
  'images_export_only',
];
function mediaHref(src) {
  return offline ? offline.media[src] || '' : src;
}
function array(value) {
  return Array.isArray(value) ? value : [];
}
function listHtml(items, ordered, enhanced = false) {
  return items?.length
    ? '<' +
        (ordered ? 'ol' : 'ul') +
        ' class="reader-list">' +
        items.map((t) => '<li>' + readerText(t, enhanced) + '</li>').join('') +
        '</' +
        (ordered ? 'ol' : 'ul') +
        '>'
    : '';
}
function allSteps(body) {
  return [
    ...array(body.steps).flatMap((s) => [s, ...allSteps(s)]),
    ...array(body.blocks).flatMap((b) => (b.step ? [b.step, ...allSteps(b.step)] : [])),
  ];
}
function mediaHtml(body, inStep = false) {
  const images = array(body.images),
    still = body.images_export_only ? [] : images.filter((i) => !i.src.endsWith('.gif')),
    demos = [...images.filter((i) => i.src.endsWith('.gif')), ...array(body.videos)];
  return renderShotGrid(still, inStep) + renderDemos(demos);
}
function tableHtml(table) {
  return (
    '<div class="doc-table-scroll"' +
    (table.id ? ' id="' + table.id + '"' : '') +
    '><table class="doc-table' +
    (table.id?.startsWith('reference-formulas-') ? ' dir-table' : '') +
    '"><thead><tr>' +
    table.columns.map((c) => '<th scope="col">' + readerText(c) + '</th>').join('') +
    '</tr></thead><tbody>' +
    table.rows
      .map(
        (row) =>
          '<tr>' +
          row
            .map(
              (c, i) =>
                '<td>' + readerText(c, false, false, /(?:клавиш|сочетани)/i.test(table.columns[i])) + '</td>',
            )
            .join('') +
          '</tr>',
      )
      .join('') +
    '</tbody></table></div>'
  );
}
function keyboardHtml(value, keyColumn = false) {
  if (keyColumn && /^[A-Z0-9]$/.test(value)) return '<kbd>' + value + '</kbd>';
  const keys =
    /(^|[^\p{L}\p{N}_])((?:(?:Ctrl|Alt|Shift|Meta)\s*\+\s*)+(?:[A-Z0-9]|F(?:1[0-2]|[1-9])|Enter|Esc|Delete|Tab|Space|Backspace|Home|End|PageUp|PageDown|Insert)|Ctrl|Shift|Alt|Meta|Enter|Esc|Delete|Tab|Backspace|Home|End|PageUp|PageDown|Insert|Пробел|F(?:1[0-2]|[1-9])|[↑↓←→])(?=$|[^\p{L}\p{N}_])/gu;
  return value
    .replace(
      keys,
      (_, before, key) =>
        before +
        (key.includes('+')
          ? '<span class="key-combination">' +
            key
              .split(/\s*\+\s*/)
              .map((k) => '<kbd>' + k + '</kbd>')
              .join(' + ') +
            '</span>'
          : '<kbd>' + key + '</kbd>'),
    )
    .replace(
      /(клавишами\s+)(W, A, S, D)(?=$|[^\p{L}\p{N}_])/gu,
      (_, before, keys) =>
        before +
        keys
          .split(', ')
          .map((k) => '<kbd>' + k + '</kbd>')
          .join(', '),
    );
}
function readerText(text, enhanced = false, introduction = false, keyColumn = false) {
  const escaped = keyboardHtml(
    escapeHtml(text).replace(
      /!!([^!]+)!!/g,
      '<span class="review-correction" style="color:#b91c1c">$1</span>',
    ),
    keyColumn,
  );
  if (!enhanced) return escaped;
  const inline = (value) => value.replace(/«[^»]+»/g, (m) => '<strong>' + m + '</strong>');
  const lines = escaped.split('\n');
  return lines
    .map((line, i) =>
      introduction && i > 0 ? '<span class="prerequisite">' + inline(line) + '</span>' : inline(line),
    )
    .join('\n');
}
function referenceTitle(heading, ids, title) {
  const reference = referenceCorner(ids, title);
  return reference ? '<div class="reference-title-row">' + heading + reference + '</div>' : heading;
}
function renderStep(s, number, level = 0) {
  const heading = 'h' + (level || 3);
  const actionOnly = !s.text?.trim() && !s.note?.trim() && !s.table &&
    !array(s.items).length && !array(s.warnings).length && !array(s.steps).length &&
    array(s.blocks).every((block) => ['image', 'video'].includes(block.type));
  const title = actionOnly
    ? '<p class="reader-action-line"><span class="reader-step-number">' + number +
      '.</span><span class="reader-action-text">' + readerText(s.title, !!level) + '</span></p>'
    : '<' + heading + '><span>' + number + '.</span> ' + escapeHtml(s.title) + '</' + heading + '>';
  return (
    '<section id="' + s.id + '" class="reader-step' +
    (actionOnly ? ' reader-action' : '') +
    (s.reference_ids?.length ? ' has-reference' : '') + '">' +
    referenceTitle(title, s.reference_ids, s.title) +
    (s.text ? '<p class="reader-paragraph">' + readerText(s.text, !!level) + '</p>' : '') +
    renderBody(s, number + '.', level ? Math.min(level + 1, 6) : 0) +
    '</section>'
  );
}
function noteHtml(text) {
  const lines = text.split('\n').map((line) => line.trim()).filter(Boolean);
  return (
    '<aside class="reader-callout my-3 px-4 border-l-2 border-pgr-orange bg-pgr-orange/5 rounded-r-lg py-3 text-sm text-pgr-text leading-relaxed" aria-label="Подсказки">' +
    '<span class="reader-callout-icon" aria-hidden="true"><svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 22h4M9 18v-1c0-1-.31-1.78-1-2.26a7 7 0 1 1 8 0c-.69.48-1 1.26-1 2.26v1"/></svg></span>' +
    '<ul class="reader-callout-list mt-2 mb-0 pl-5 list-disc space-y-1">' +
    lines.map((line) => '<li>' + readerText(line) + '</li>').join('') +
    '</ul></aside>'
  );
}
function renderBody(body, prefix = '', level = 0) {
  if (body.blocks?.length) {
    let n = 0;
    return body.blocks
      .map((b, index, blocks) => {
        if (b.type === 'step') return renderStep(b.step, prefix + ++n, level);
        if (b.type === 'note') return noteHtml(b.text);
        if (!prefix && b.type === 'paragraph' && blocks.slice(0, index).every((item) => ['paragraph', 'note'].includes(item.type)))
          return noteHtml(b.text);
        if (['paragraph', 'warning', 'note'].includes(b.type))
          return (
            '<p class="' +
            { paragraph: 'reader-paragraph', warning: 'reader-warning', note: 'reader-note' }[b.type] +
            '">' +
            readerText(b.text, !!level, !prefix && b.type === 'paragraph') +
            '</p>'
          );
        if (b.type === 'list') return listHtml(b.items, b.ordered, !!prefix);
        if (b.table) return tableHtml(b.table);
        if (b.image)
          return mediaHtml({ images: [b.image], images_export_only: body.images_export_only }, !!prefix);
        if (b.video) {
          if (index && blocks[index - 1].video) return '';
          const videos = [];
          for (let i = index; i < blocks.length && blocks[i].video; i++)
            videos.push(blocks[i].video);
          return renderDemos(videos);
        }
        return '';
      })
      .join('');
  }
  return (
    array(body.paragraphs)
      .map((p) => !prefix ? noteHtml(p) : '<p class="reader-paragraph">' + readerText(p, !!level) + '</p>')
      .join('') +
    listHtml(body.items, body.ordered, !!prefix) +
    array(body.steps)
      .map((s, i) => renderStep(s, prefix + (i + 1), level))
      .join('') +
    array(body.warnings)
      .map((t) => '<p class="reader-warning" role="note">' + readerText(t) + '</p>')
      .join('') +
    (body.note ? noteHtml(body.note) : '') +
    (body.table ? tableHtml(body.table) : '') +
    mediaHtml(body, !!prefix)
  );
}
function articleHref(id) {
  return articleById(id) ? '#' + id : '#home';
}
function renderArticle(a, singlePage = false) {
  singlePage = singlePage === true;
  const heading = singlePage ? 'h1' : 'h2';
  const title = '<' + heading + ' class="' +
    (singlePage ? 'doc-section-title text-2xl font-bold text-pgr-bright' : 'text-xl font-semibold text-pgr-bright mb-2') +
    '">' + escapeHtml(a.title) + '</' + heading + '>';
  let out = '<article id="' + a.id + '" class="' +
    (singlePage ? 'reader-article-page' : 'glass-card rounded-xl p-6 mb-6') +
    (changedArticles.has(a.id) ? ' changed-article' : '') +
    (a.reference_ids?.length ? ' has-reference' : '') + '">' +
    referenceTitle(title, a.reference_ids, a.title);
  if (a.description)
    out +=
      '<p class="' +
      (singlePage ? 'reader-article-summary' : 'text-sm text-pgr-muted mb-5') +
      '">' +
      readerText(a.description) +
      '</p>';
  out += renderBody(a, '', singlePage ? 2 : 0);
  if (a.links?.length)
    out +=
      '<div class="reader-related">См. также: ' +
      a.links
        .map((id) => {
          const x = articleById(id);
          return x
            ? '<a class="doc-link" href="' + articleHref(id) + '">' + escapeHtml(x.article.title) + '</a>'
            : '';
        })
        .join(' ') +
      '</div>';
  return out + '</article>';
}

function renderHome() {
  let out = renderHomeShell();
  const holder = document.createElement('div');
  holder.innerHTML = out;
  holder.querySelectorAll('.home-log tbody tr').forEach((row, i) => {
    const change = appData.changelog[i];
    if (!change) return;
    if (i >= 2) row.classList.add('guide-log-more', 'hidden');
    const cell = row.lastElementChild;
    if (array(change.changes).length) cell.textContent = '';
    array(change.changes).forEach((group, j) => {
      const count = array(group.articles).length + array(group.removed).length;
      if (!count) return;
      const wrap = document.createElement('div'),
        button = document.createElement('button');
      button.type = 'button';
      button.className = 'log-count';
      button.dataset.changeEntry = i;
      button.dataset.changeGroup = j;
      button.innerHTML = '<span>' + escapeHtml(group.label) + ': <b>' + count + '</b></span>';
      wrap.append(button);
      cell.append(wrap);
    });
    array(change.articles).forEach((id) => {
      const x = articleById(id);
      if (!x) return;
      const a = document.createElement('a');
      a.className = 'doc-link change-link';
      a.href = articleHref(id);
      a.dataset.changed = 'true';
      a.dataset.articles = change.articles.join(',');
      a.dataset.highlights = JSON.stringify(change.highlights || {});
      a.dataset.peekArticle = id;
      a.title = x.article.description || x.article.title;
      a.textContent = x.article.title;
      cell.append(a);
    });
  });
  if (appData.changelog.length > 2) {
    const more = 'Ещё ' + (appData.changelog.length - 2),
      button = document.createElement('button');
    button.type = 'button';
    button.className = 'shot-more';
    button.dataset.guideLogMore = '';
    button.dataset.more = more;
    button.textContent = more;
    holder.querySelector('.home-log table')?.after(button);
  }
  return holder.innerHTML;
}
function visibleArticles(section) {
  return section.articles.filter((a) => !audience || array(a.audiences).includes(audience));
}
function sectionGroups() {
  return array(appData.section_groups)
    .map((group) => {
      const sections = group.sections
        .map((id) => appData.sections.find((section) => section.id === id))
        .filter(Boolean);
      return { ...group, sections, articles: sections.flatMap((section) => section.articles) };
    })
    .filter((group) => group.sections.length);
}
function sectionGroupFor(id) {
  return sectionGroups().find((group) => group.sections.some((section) => section.id === id));
}
function navigationSections() {
  const groups = sectionGroups(),
    grouped = new Set(groups.flatMap((group) => group.sections.map((section) => section.id)));
  return [...groups, ...appData.sections.filter((section) => !grouped.has(section.id))];
}
function visibleNavigationGroups(section) {
  const articles = visibleArticles(section);
  return array(section.navigation_groups)
    .map((group) => ({ ...group, articles: articles.filter((a) => a.navigation_group === group.id) }))
    .filter((group) => group.articles.length);
}
function instructionContents(body) {
  const result = [],
    step = (s) => {
      if (s.navigation_title) result.push({ id: s.id, title: s.navigation_title });
      result.push(...instructionContents(s));
    },
    table = (t) => {
      if (t?.id && t.navigation_title) result.push({ id: t.id, title: t.navigation_title });
    };
  if (body.blocks?.length) {
    for (const block of body.blocks) {
      if (block.step) step(block.step);
      else if (block.table) table(block.table);
    }
  } else {
    array(body.steps).forEach(step);
    table(body.table);
  }
  return result;
}
function sidebarReturnLink(href, label, attribute = '', beforeContents = false) {
  return (
    '<div class="sidebar-return' + (beforeContents ? ' sidebar-return-top' : '') +
    '"><a class="sidebar-link sidebar-return-link" href="' + escapeHtml(href) + '"' +
    (attribute ? ' ' + attribute : '') + '>' +
    icon('arrow-left', 16) +
    '<span>' + escapeHtml(label) + '</span></a></div>'
  );
}
function sidebarHomeLink() {
  return sidebarReturnLink('#home', 'На главную');
}
function sidebarParentLink(section) {
  const group = sectionGroupFor(section.id);
  return group ? sidebarReturnLink('#' + group.id, 'Назад') : sidebarHomeLink();
}
function sectionGroupSidebar(group) {
  return (
    '<div class="sidebar-section" style="position:relative"><a href="#' + group.id +
    '" data-anchor="' + group.id + '">' + escapeHtml(group.title) + '</a>' +
    tocDownloadHtml(group.id, true) + '</div>' +
    group.sections.map((section) =>
      '<a class="sidebar-link" href="#' + section.id + '">' + escapeHtml(section.title) + '</a>',
    ).join('') + sidebarHomeLink()
  );
}
function contextualSidebar(section, article) {
  const groups = visibleNavigationGroups(section);
  return (
    '<div class="sidebar-section" style="position:relative"><a href="#' +
    section.id +
    '" data-anchor="' +
    section.id +
    '">' +
    escapeHtml(section.title) +
    '</a>' +
    (article ? '' : tocDownloadHtml(section.id, true)) +
    '</div>' +
    (article
      ? '<div class="sidebar-section toc-article">Содержание' +
        tocDownloadHtml(article.id) +
        '</div>' +
        instructionContents(article)
          .map(
            (item) =>
              '<a class="sidebar-link" href="#' +
              section.id +
              '/' +
              item.id +
              '" data-anchor="' +
              item.id +
              '" data-page-anchor="' +
              item.id +
              '">' +
              escapeHtml(item.title) +
              '</a>',
          )
          .join('') +
        instructionListLink(section, 'sidebar-link')
      : groups
          .map(
            (group) =>
              '<a class="sidebar-link" href="#' +
              section.id +
              '/' +
              group.id +
              '" data-anchor="' +
              group.id +
              '" data-page-anchor="' +
              group.id +
              '">' +
              escapeHtml(group.title) +
              '</a>',
          )
          .join('') + sidebarParentLink(section))
  );
}
function renderSidebar(section, article = null) {
  if (section?.layout === 'articles' && section.navigation_groups?.length)
    return contextualSidebar(section, article);
  if (!section)
    return (
      '<div class="sidebar-section">Разделы</div>' +
      navigationSections()
        .map((s) => '<a class="sidebar-link" href="#' + s.id + '">' + escapeHtml(s.title) + '</a>')
        .join('')
    );
  if (section.layout === 'articles')
    return (
      '<div class="sidebar-section" style="position:relative"><a href="#' +
      section.id +
      '" data-anchor="' +
      section.id +
      '">' +
      escapeHtml(section.title) +
      '</a>' +
      (article ? '' : tocDownloadHtml(section.id, true)) +
      '</div>' +
      (article ? [article] : visibleArticles(section))
        .map(
          (a) =>
            '<div class="toc-article"><a class="sidebar-link" href="' +
            articleHref(a.id) +
            '" data-anchor="' +
            a.id +
            '">' +
            escapeHtml(a.navigation_title || a.title) +
            '</a>' +
            tocDownloadHtml(a.id) +
            '</div>',
        )
        .join('') +
      (article
        ? instructionListLink(section, 'sidebar-link')
        : sidebarParentLink(section))
    );
  return (
    '<div class="sidebar-section" style="position:relative">' +
    escapeHtml(section.title) +
    tocDownloadHtml(section.id, true) +
    '</div>' +
    visibleArticles(section)
      .map(
        (a) =>
          '<details class="toc-group" data-toc="' +
          a.id +
          '"' +
          (tocOpen.get(a.id) === false ? '' : ' open') +
          '><summary style="position:relative"><a class="sidebar-link" href="' +
          articleHref(a.id) +
          '" data-anchor="' +
          a.id +
          '">' +
          escapeHtml(a.title) +
          '</a>' +
          tocDownloadHtml(a.id) +
          '</summary><div class="sidebar-group">' +
          allSteps(a)
            .map(
              (s) =>
                '<a href="#' +
                s.id +
                '" class="sidebar-link-child" data-anchor="' +
                s.id +
                '">' +
                escapeHtml(s.title) +
                '</a>',
            )
            .join('') +
          '</div></details>',
      )
      .join('') +
    sidebarHomeLink()
  );
}
byId('sidebar-nav').addEventListener('click', (e) => {
  if (e.target.closest('[data-reading-return]')) {
    e.preventDefault();
    returnToReading();
    return;
  }
  const link = e.target.closest('[data-page-anchor]');
  if (!link || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  const node = byId(link.dataset.pageAnchor);
  if (!node || !byId('dynamic-content').contains(node)) return;
  e.preventDefault();
  positions.set(activeRoute, byId('content-view').scrollTop);
  clearChangeHighlights();
  history.replaceState(history.state, '', link.getAttribute('href'));
  activeRoute = decodeURIComponent(location.hash.slice(1));
  node.scrollIntoView({ block: 'start' });
  pageAnchorSelection = { id: link.dataset.pageAnchor, scroll: byId('content-view').scrollTop };
  const section = appData.sections.find((s) => s.id === currentSection);
  if (section?.layout === 'articles' && byId('dynamic-content').querySelector('.instruction-index'))
    positions.set(section.id, byId('content-view').scrollTop);
  updateActiveNav();
  if (innerWidth <= 760) setSidebar(true);
});
byId('sidebar-nav').addEventListener(
  'toggle',
  (e) => {
    if (e.target.dataset.toc) tocOpen.set(e.target.dataset.toc, e.target.open);
  },
  true,
);
function instructionListLink(section, className = 'instruction-back') {
  if (className === 'sidebar-link')
    return sidebarReturnLink(
      referenceReturn ? referenceReturn.hash : '#' + section.id,
      'Назад',
      referenceReturn ? 'data-reference-return' : 'data-instruction-list',
    );
  if (referenceReturn)
    return (
      '<a class="' +
      className +
      '" href="' +
      escapeHtml(referenceReturn.hash) +
      '" data-reference-return>← Назад</a>'
    );
  return '<a class="' + className + '" href="#' + section.id + '" data-instruction-list>← Назад</a>';
}
function instructionLinks(articles, href = articleHref) {
  return (
    '<ul class="instruction-index">' +
    articles
      .map(
        (a) =>
          '<li><a href="' +
          href(a.id) +
          '"><span>' +
          escapeHtml(a.navigation_title || a.title) +
          '</span><span class="instruction-link-icon" aria-hidden="true"><svg width="16" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Z"/><path d="M14 2v6h6M8 13h8M8 17h6"/></svg></span></a></li>',
      )
      .join('') +
    '</ul>'
  );
}
function instructionIndex(section) {
  const groups = visibleNavigationGroups(section);
  if (!groups.length) return instructionLinks(visibleArticles(section));
  const assigned = new Set(groups.flatMap((g) => g.articles.map((a) => a.id))),
    other = visibleArticles(section).filter((a) => !assigned.has(a.id));
  return (
    groups
      .map(
        (group) =>
          '<section class="instruction-topic" id="' +
          group.id +
          '"><h2 class="text-xl font-semibold text-pgr-bright mb-3">' +
          escapeHtml(group.title) +
          '</h2>' +
          instructionLinks(group.articles) +
          '</section>',
      )
      .join('') + (other.length ? instructionLinks(other) : '')
  );
}

function updateActiveNav() {
  if (location.hash.startsWith('#@references')) {
    const root = byId('content-view'),
      links = [...byId('sidebar-nav').querySelectorAll('[data-page-anchor]')],
      threshold = root.getBoundingClientRect().top + 32;
    let selected = links[0]?.dataset.pageAnchor;
    for (const link of links) {
      const node = byId(link.dataset.pageAnchor);
      if (node && node.getBoundingClientRect().top <= threshold) selected = node.id;
    }
    if (pageAnchorSelection && Math.abs(root.scrollTop - pageAnchorSelection.scroll) < 2)
      selected = pageAnchorSelection.id;
    for (const link of links) {
      const active = link.dataset.pageAnchor === selected;
      link.classList.toggle('nav-active', active);
      if (active) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
    return;
  }
  const section = appData?.sections.find((s) => s.id === currentSection);
  if (section?.layout !== 'articles') return updateContinuousActiveNav();
  if (section.navigation_groups?.length) {
    const root = byId('content-view'),
      article = byId('dynamic-content').querySelector('article[id]'),
      entries = article
        ? instructionContents(visibleArticles(section).find((a) => a.id === article.id) || {})
        : visibleNavigationGroups(section),
      threshold = root.getBoundingClientRect().top + 32;
    let selected = entries[0]?.id || section.id;
    for (const entry of entries) {
      const node = byId(entry.id);
      if (node && node.getBoundingClientRect().top <= threshold) selected = entry.id;
    }
    if (
      pageAnchorSelection &&
      entries.some((entry) => entry.id === pageAnchorSelection.id) &&
      Math.abs(root.scrollTop - pageAnchorSelection.scroll) < 2
    )
      selected = pageAnchorSelection.id;
    else pageAnchorSelection = null;
    byId('sidebar-nav')
      .querySelectorAll('[data-anchor]')
      .forEach((link) => {
        const active = link.dataset.anchor === selected;
        link.classList.toggle('nav-active', active);
        if (active) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
      });
    return;
  }
  const selected = byId('dynamic-content').querySelector('article[id]')?.id || section.id;
  byId('sidebar-nav')
    .querySelectorAll('[data-anchor]')
    .forEach((link) => {
      const active = link.dataset.anchor === selected;
      link.classList.toggle('nav-active', active && selected !== section.id);
      if (active) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
}
function breadcrumbs(section, article) {
  const group = section && sectionGroupFor(section.id);
  return (
    '<nav class="breadcrumbs" aria-label="Путь к материалу"><a href="#home">Главная</a>' +
    (group ? ' / <a href="#' + group.id + '">' + escapeHtml(group.title) + '</a>' : '') +
    (section ? ' / <a href="#' + section.id + '">' + escapeHtml(section.title) + '</a>' : '') +
    (article ? ' / ' + escapeHtml(article.title) : '') +
    '</nav>'
  );
}
function linksHtml(ids) {
  return array(ids)
    .map((id) => {
      const x = articleById(id);
      return x
        ? '<a class="doc-link" href="' + articleHref(id) + '">' + escapeHtml(x.article.title) + '</a>'
        : '';
    })
    .join(' · ');
}
let readingReturn = null;
let referenceReturn = null,
  pendingReferenceReturn = null,
  pendingReferenceView = null;
function referenceArticleAt(hash) {
  let key;
  try {
    key = decodeURIComponent(hash.replace(/^#/, '')).split('/').at(-1);
  } catch {
    return null;
  }
  return (
    allArticles().find(
      (x) =>
        x.article.id === key ||
        allSteps(x.article).some((s) => s.id === key) ||
        instructionContents(x.article).some((n) => n.id === key),
    )?.article || null
  );
}
function syncReferenceReturn(article) {
  const saved =
    pendingReferenceReturn?.article === article?.id && pendingReferenceReturn
      ? pendingReferenceReturn
      : history.state?.ventgrReferenceOrigin ||
        (referenceReturn?.article === article?.id ? referenceReturn : null);
  referenceReturn =
    saved &&
    article &&
    saved.article === article.id &&
    array(appData.references).some((r) => r.id === saved.referenceId)
      ? saved
      : null;
  pendingReferenceReturn = null;
  const state = { ...history.state, ventgrReferenceOrigin: referenceReturn };
  if (pendingReferenceView && !article) state.ventgrReferenceView = pendingReferenceView;
  pendingReferenceView = null;
  history.replaceState(state, '');
}
function referenceViewState(directory) {
  const view = history.state?.ventgrReferenceView;
  return view && directory.records.some((r) => r.id === view.referenceId) ? view : null;
}
document.addEventListener(
  'click',
  (e) => {
    if (
      !appData ||
      e.button !== 0 ||
      e.ctrlKey ||
      e.metaKey ||
      e.shiftKey ||
      e.altKey ||
      location.hash.startsWith('#@editor')
    )
      return;
    const link = e.target.closest('a[href^="#"]');
    if (!link) return;
    if (
      referenceReturn &&
      (link.hasAttribute('data-reference-return') || link.getAttribute('href').startsWith('#@references'))
    ) {
      pendingReferenceView = referenceReturn;
      history.replaceState({ ...history.state, ventgrReferenceView: referenceReturn }, '');
      return;
    }
    const hash = link.getAttribute('href'),
      article = referenceArticleAt(hash);
    if (!article) return;
    const row = link.closest('.dir-param-row'),
      table = link.closest('#reference-results,#panel-reference-results'),
      record = table && array(appData.references).find((r) => r.id === row?.id);
    if (record) {
      const panel = table.id === 'panel-reference-results';
      pendingReferenceReturn = {
        article: article.id,
        referenceId: record.id,
        hash: referenceHref(record),
        title: record.directory_title || 'Параметры',
        query: byId(panel ? 'panel-reference-search' : 'reference-search')?.value || '',
        scroll: panel ? null : byId('content-view').scrollTop,
      };
      history.replaceState({ ...history.state, ventgrReferenceView: pendingReferenceReturn }, '');
    } else if (referenceReturn && link.closest('#dynamic-content'))
      pendingReferenceReturn = { ...referenceReturn, article: article.id };
    if (pendingReferenceReturn && hash === location.hash) setTimeout(() => renderRoute(), 0);
  },
  true,
);
function referenceCorner(ids, title) {
  if (!ids?.length) return '';
  const r = array(appData.references).find((r) => r.id === ids[0]),
    label = r?.directory_title || 'Открыть справочник';
  return (
    '<a href="' +
    referenceHref(r) +
    '" data-reference-ids="' +
    ids.join(',') +
    '" data-reference-title="' +
    escapeHtml(title) +
    '" title="' +
    escapeHtml(label) +
    '" aria-label="' +
    escapeHtml(label) +
    '" class="reference-corner text-pgr-link opacity-70 hover:opacity-100 transition-all"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none"><text x="12" y="17" text-anchor="middle" textLength="21" lengthAdjust="spacingAndGlyphs" font-family="Georgia, serif" font-style="italic" font-size="15" fill="currentColor">f(x)</text></svg></a>'
  );
}
function renderReadingReturnButton() {
  if (!readingReturn) return '';
  return '<button type="button" data-reading-return class="reading-back-btn"><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg> Назад</button>';
}
function returnToReading() {
  if (!readingReturn) return;
  const saved = readingReturn;
  readingReturn = null;
  positions.set(saved.hash.replace(/^#/, ''), saved.scroll);
  if (location.hash === saved.hash) renderRoute();
  else location.hash = saved.hash;
}
function referenceDirectories(data = appData) {
  const dirs = new Map();
  for (const r of array(data.references)) {
    const key = r.directory || 'parameters';
    if (!dirs.has(key)) dirs.set(key, { id: key, title: r.directory_title || 'Параметры', records: [] });
    dirs.get(key).records.push(r);
  }
  return [...dirs.values()];
}
function referenceHomeHref() {
  const dirs = referenceDirectories();
  return '#@references' + (dirs.length === 1 ? '/' + dirs[0].id : '');
}
function referenceHref(r) {
  return r ? '#@references/' + (r.directory ? r.directory + '/' : '') + r.id : '#@references';
}
function referenceRoute(parts) {
  const key = parts[1],
    record = array(appData.references).find((r) => r.id === key || r.id === parts[2]);
  return (
    referenceDirectories().find(
      (d) => d.id === key || (record && d.id === (record.directory || 'parameters')),
    ) || null
  );
}
function referenceSearchText(r) {
  return [
    r.group,
    r.title,
    r.symbol,
    r.unit,
    r.description,
    r.formula,
    ...(r.directory === 'formulas' ? [] : [r.influence]),
    ...array(r.shown_in).map((i) => i.tag + ' ' + i.text),
    ...array(r.impact).map((i) => i.tag + ' ' + i.text),
  ].join(' ');
}
function referenceInlineMath(text) {
  const line = appData?.math_inline?.[text]?.[0];
  if (!line) return escapeHtml(text);
  return '<span class="reference-inline-math" role="math" aria-label="' + escapeHtml(text) +
    '" style="--math-width:' + line.width / 16 + 'em;--math-height:' + line.height / 16 +
    'em;--math-baseline:' + -line.depth / 16 + 'em">' + line.svg + '</span>';
}
function referenceMath(text) {
  const lines = appData?.math_formulas?.[text];
  if (Array.isArray(lines)) {
    return (
      '<span class="reference-formula" role="math" aria-label="' + escapeHtml(text) + '">' +
      lines.map(line => '<span class="reference-formula-line">' + line.svg + '</span>').join('') +
      '</span>'
    );
  }
  const parts = appData?.math_annotations?.[text];
  if (Array.isArray(parts)) return parts.map(part => part.math ? referenceInlineMath(part.math) : escapeHtml(part.text)).join('').replace(/\n/g, '<br>');
  if (appData?.math_inline?.[text]) return referenceInlineMath(text);
  return escapeHtml(text)
    .replace(
      /_\(([^)]+)\)|_([\p{L}\p{Nd}]+(?:,[\p{L}\p{Nd}]+)?)/gu,
      (_, group, word) => '<sub>' + (group || word) + '</sub>',
    )
    .replace(
      /\^\(([^)]+)\)|\^([0-9]+(?:,[0-9]+)?)/g,
      (_, group, number) => '<sup>' + (group || number) + '</sup>',
    )
    .replace(/\n/g, '<br>');
}
function referenceSearchInput(id, value = '') {
  return (
    '<div class="mb-4 dir-search-wrap"><span class="dir-search-icon"><svg xmlns="http://www.w3.org/2000/svg" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg></span><input id="' +
    id +
    '" type="search" value="' +
    escapeHtml(value) +
    '" class="dir-search" placeholder="Поиск" aria-label="Поиск"></div>'
  );
}
function referenceIndexRows(query = '') {
  const q = normalize(query),
    dirs = referenceDirectories().filter((d) =>
      normalize(d.title + ' ' + d.records.map(referenceSearchText).join(' ')).includes(q),
    );
  return dirs.length
    ? '<div class="dir-list">' +
        dirs
          .map(
            (d) =>
              '<a href="#@references/' +
              d.id +
              '" class="dir-list-row"><span class="dir-list-title">' +
              escapeHtml(d.title) +
              '</span><span class="dir-list-dots"></span><span class="dir-list-count">' +
              d.records.length +
              ' ' +
              pluralParameters(d.records.length) +
              '</span></a>',
          )
          .join('') +
        '</div>'
    : '<div class="empty-state">По запросу ничего не найдено</div>';
}
function pluralParameters(n) {
  return n % 10 === 1 && n % 100 !== 11
    ? 'параметр'
    : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14)
      ? 'параметра'
      : 'параметров';
}
function referenceIndexHtml() {
  const dirs = referenceDirectories();
  return (
    '<div id="dir-view">' +
    renderReadingReturnButton() +
    '<div id="dir-index" class="reference-heading"><div class="doc-heading-with-icon">' + sectionIcon('book') + '<h1>Справочники параметров</h1></div><span class="text-xs text-pgr-muted">Справочников: ' +
    dirs.length +
    ' · параметров: ' +
    array(appData.references).length +
    '</span></div>' +
    referenceSearchInput('reference-index-search') +
    '<div id="reference-index-results">' +
    referenceIndexRows() +
    '</div></div>'
  );
}
function referenceSummary(title, count, inPanel = false) {
  return (
    '<div class="reference-heading">' +
    (inPanel ? '' : '<div class="doc-heading-with-icon">' + sectionIcon('book') + '<h1>' + escapeHtml(title) + '</h1></div>') +
    '<p class="text-pgr-text leading-relaxed">Параметры справочника и их влияние на систему.</p><span class="text-xs text-pgr-muted">Всего параметров: ' +
    count +
    '</span></div>'
  );
}
function referenceGroups(records) {
  const compare = new Intl.Collator('ru', { numeric: true, sensitivity: 'base' }).compare,
    groups = new Map();
  for (const r of records) {
    const title = r.group || 'Другие параметры';
    if (!groups.has(title)) groups.set(title, []);
    groups.get(title).push(r);
  }
  return [...groups].map(([title, items]) => ({
    title,
    records: items.sort((a, b) => compare(a.title, b.title)),
  }));
}
function referencesHtml(query = '', ids = null) {
  const q = normalize(query),
    records = array(appData.references).filter(
      (r) => (!ids || ids.includes(r.id)) && normalize(referenceSearchText(r)).includes(q),
    );
  if (!records.length) return '<div class="empty-state">По запросу ничего не найдено</div>';
  const formula = records.every((r) => r.directory === 'formulas');
  const list = (items) =>
    '<ul class="dir-cell-list">' +
    items
      .filter(Boolean)
      .map((t) => '<li>' + referenceMath(t) + '</li>')
      .join('') +
    '</ul>';
  const row = (r) =>
    '<tr id="' +
    r.id +
    '" class="dir-param-row"><td class="p-4 align-top"><div class="flex items-center flex-wrap gap-1">' +
    (r.color ? '<span class="dir-color-dot" style="background:' + escapeHtml(r.color) + '"></span>' : '') +
    '<span class="font-semibold text-pgr-bright text-[15px]">' +
    escapeHtml(r.title) +
    '</span>' +
    (!formula && r.symbol ? '<span class="param-tag">' + referenceMath(r.symbol) + '</span>' : '') +
    (r.unit ? '<span class="param-tag">' + referenceMath(r.unit) + '</span>' : '') +
    '</div><div class="text-sm mt-1.5 leading-relaxed text-pgr-text">' +
    (formula
      ? referenceMath(r.formula)
      : referenceMath(r.description) + (r.formula ? '<br>' + referenceMath(r.formula) : '')) +
    '</div></td><td class="p-4 align-top">' +
    list(formula ? r.description.split(/;\s*/) : [r.influence, ...array(r.impact).map((i) => i.text)]) +
    (r.links?.length && (!formula || r.group !== 'Единицы измерения')
      ? '<div class="dir-reference-links"><div>' + linksHtml(r.links) + '</div></div>'
      : '') +
    '</td></tr>';
  const table = (items, title = '') => (
    '<div class="glass-card rounded-xl overflow-hidden"><div class="dir-table-wrap"><table class="w-full border-collapse dir-table' +
    (formula ? ' dir-formula-table' : '') +
    '"' + (title ? ' aria-label="' + escapeHtml(title) + '"' : '') +
    '><thead><tr><th scope="col" class="text-left p-4 text-xs font-semibold text-pgr-muted uppercase tracking-wider">Параметр</th><th scope="col" class="text-left p-4 text-xs font-semibold text-pgr-muted uppercase tracking-wider">' +
    (formula ? 'Обозначения' : 'Влияние на результаты') +
    '</th></tr></thead><tbody>' +
    items.map(row).join('') + '</tbody>' +
    '</table></div></div>'
  );
  return formula
    ? '<div class="dir-formula-groups">' + referenceGroups(records).map((g) =>
        '<section class="dir-formula-group"><h2>' + escapeHtml(g.title) + '</h2>' +
        table(g.records, g.title) + '</section>',
      ).join('') + '</div>'
    : table(records);
}
function referencePageHtml(directory) {
  const view = referenceViewState(directory),
    query = view?.query || '',
    multiple = referenceDirectories().length > 1,
    back = multiple
      ? '<a class="directory-back-btn" href="#@references">' +
        referenceBackIcon() +
        ' Назад</a><nav class="breadcrumbs"><a href="#@references">Справочники параметров</a> / ' +
        escapeHtml(directory.title) +
        '</nav>'
      : '';
  return (
    '<div id="dir-view">' +
    (readingReturn || multiple
      ? '<div class="reference-toolbar">' + renderReadingReturnButton() + back + '</div>'
      : '') +
    referenceSummary(directory.title, directory.records.length) +
    referenceSearchInput('reference-search', query) +
    '<div id="reference-results">' +
    referencesHtml(
      query,
      directory.records.map((r) => r.id),
    ) +
    '</div></div>'
  );
}
function referenceBackIcon() {
  return '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m15 18-6-6 6-6"/></svg>';
}
function referenceSidebar(directory) {
  const saved = readingReturn
    ? sidebarReturnLink(readingReturn.hash, 'Назад', 'data-reading-return', true)
    : '';
  const entries = directory
    ? referenceGroups(directory.records)
        .map(
          (g) =>
            '<div class="sidebar-section reference-topic">' +
            escapeHtml(g.title) +
            '</div>' +
            g.records
              .map(
                (r) =>
                  '<a class="sidebar-link" href="' +
                  referenceHref(r) +
                  '" data-anchor="' +
                  r.id +
                  '" data-page-anchor="' +
                  r.id +
                  '">' +
                  escapeHtml(r.title) +
                  '</a>',
              )
              .join(''),
        )
        .join('')
    : '';
  return (
    saved +
    '<div class="sidebar-section">' +
    escapeHtml(directory?.title || 'Справочники параметров') +
    '</div>' +
    (directory
      ? (referenceDirectories().length > 1 ? sidebarReturnLink('#@references', 'Назад', '', true) : '') +
        entries
      : referenceDirectories()
          .map(
            (d) => '<a class="sidebar-link" href="#@references/' + d.id + '">' + escapeHtml(d.title) + '</a>',
          )
          .join(''))
  );
}
function catalogHtml() {
  return (
    sectionHeader('Каталог', '', 'book') +
    array(appData.catalog)
      .map(
        (c) =>
          '<article id="' +
          c.id +
          '" class="reference-card"><h2>' +
          escapeHtml(c.title) +
          '</h2><p>' +
          escapeHtml(c.description) +
          '</p>' +
          linksHtml(c.links) +
          '<div>' +
          array(c.related)
            .map((id) => {
              const n = appData.catalog.find((x) => x.id === id);
              return n
                ? '<a class="doc-link" href="#@catalog/' + id + '">' + escapeHtml(n.title) + '</a>'
                : '';
            })
            .join(' · ') +
          '</div></article>',
      )
      .join('')
  );
}
function renderContentRoute() {
  if (!appData) return;
  pageAnchorSelection = null;
  let hash;
  try {
    hash = decodeURIComponent(location.hash.slice(1)) || 'home';
  } catch {
    hash = 'home';
  }
  if (activeRoute && activeRoute !== hash) {
    const scroll = byId('content-view').scrollTop;
    positions.set(activeRoute, scroll);
    const previous = appData.sections.find((s) => s.id === currentSection);
    if (previous?.layout === 'articles' && byId('dynamic-content').querySelector('.instruction-index'))
      positions.set(previous.id, scroll);
  }
  if (/^(?:results\/)?reference-formulas(?:$|-)/.test(hash)) {
    hash = '@references/formulas';
    history.replaceState(null, '', '#' + hash);
  }
  if (hash === '@references' && referenceDirectories().length === 1) {
    hash = referenceHomeHref().slice(1);
    history.replaceState(null, '', '#' + hash);
  }
  if (changeHighlightRoute && hash !== changeHighlightRoute) clearChangeHighlights();
  activeRoute = hash;
  let parts = hash.split('/'),
    key = parts.at(-1),
    section = appData.sections.find((s) => s.id === parts[0]),
    item = allArticles().find(
      (x) =>
        x.article.id === key ||
        allSteps(x.article).some((s) => s.id === key) ||
        instructionContents(x.article).some((n) => n.id === key),
    );
  if (item) section = item.section;
  if (!section) section = appData.sections.find((s) => array(s.navigation_groups).some((g) => g.id === key));
  const group = !section && sectionGroups().find((group) => group.id === parts[0]);
  syncReferenceReturn(item?.article);
  const directory = parts[0] === '@references' ? referenceRoute(parts) : null;
  const special = parts[0].startsWith('@');
  currentSection = section ? section.id : group ? group.id : 'home';
  const navigationSection = sectionGroupFor(currentSection)?.id || currentSection;
  byId('section-tabs').innerHTML = [
    { id: 'home', title: 'Главная' },
    ...navigationSections(),
    ...(appData.references?.length ? [{ id: '@references', title: 'Справочники' }] : []),
  ]
    .map((s) => {
      const selected =
        s.id === '@references' ? parts[0] === '@references' : s.id === navigationSection && !special;
      return (
        '<a href="' +
        (s.id === '@references' ? referenceHomeHref() : '#' + s.id) +
        '" class="role-btn px-4 py-1.5 rounded-md text-sm font-medium text-pgr-gray' +
        (selected ? ' active' : '') +
        '"' +
        (selected ? ' aria-current="page"' : '') +
        '>' +
        escapeHtml(s.title) +
        '</a>'
      );
    })
    .join('');
  byId('sidebar-nav').innerHTML =
    parts[0] === '@references'
      ? referenceSidebar(directory)
      : group ? sectionGroupSidebar(group) : renderSidebar(
          section,
          section?.layout === 'articles'
            ? visibleArticles(section).find((a) => a.id === item?.article.id)
            : null,
        );
  renderTools();
  let content;
  if (parts[0] === '@library') content = renderHome();
  else if (parts[0] === '@catalog') content = catalogHtml();
  else if (parts[0] === '@references')
    content = directory ? referencePageHtml(directory) : referenceIndexHtml();
  else if (parts[0] === '@editor') {
    if (sessionContext.editor && !offline) {
      renderEditor();
      return;
    }
    content = '<p>Требуется право редактирования документации.</p>';
  } else if (group) {
    content = breadcrumbs(group) + sectionHeader(group.title, '', 'book') + instructionLinks(group.sections, (id) => '#' + id);
  } else if (section) {
    const articles = visibleArticles(section),
      selected = articles.find((a) => a.id === item?.article.id);
    content =
      breadcrumbs(section, selected) +
      (section.layout === 'articles'
        ? selected
          ? instructionListLink(section) +
            renderArticle(selected, !!section.navigation_groups?.length) +
            instructionListLink(section)
          : sectionHeader(section.title, section.description, section.icon) + instructionIndex(section)
        : sectionHeader(section.title, section.description, section.icon) +
          articles.map(renderArticle).join(''));
  } else content = renderHome();
  byId('dynamic-content').innerHTML = content;
  document.title =
    (parts[0] === '@references'
      ? directory?.title || 'Справочники параметров'
      : group ? group.title : section
        ? section.title
        : appData.title) + ' | ВентГРАФ';
  annotateTerms();
  applyChangeHighlights();
  highlightCurrent();
  const savedReferenceView = directory && referenceViewState(directory);
  if (
    savedReferenceView &&
    typeof savedReferenceView.scroll === 'number' &&
    (savedReferenceView.hash === '#' + hash || !positions.has(hash))
  )
    byId('content-view').scrollTop = savedReferenceView.scroll;
  else if (positions.has(hash)) byId('content-view').scrollTop = positions.get(hash);
  else {
    byId('content-view').scrollTop = 0;
    const anchor = byId(key);
    if (
      key !== section?.id &&
      anchor &&
      byId('dynamic-content').contains(anchor) &&
      !(section?.layout === 'articles' && key === item?.article.id)
    ) {
      anchor.scrollIntoView({ block: 'start' });
      if (
        section?.navigation_groups?.length &&
        byId('sidebar-nav').querySelector('[data-page-anchor="' + key + '"]')
      )
        pageAnchorSelection = { id: key, scroll: byId('content-view').scrollTop };
    }
  }
  updateActiveNav();
  if (innerWidth <= 760) setSidebar(true);
}
function renderTools() {
  byId('reader-tools').innerHTML =
    (appData.audiences?.length
      ? '<label class="audience-label">Для <select id="audience"><option value="">Всех</option>' +
        appData.audiences
          .map(
            (a) =>
              '<option value="' +
              a.id +
              '"' +
              (audience === a.id ? ' selected' : '') +
              '>' +
              escapeHtml(a.title) +
              '</option>',
          )
          .join('') +
        '</select></label>'
      : '') +
    (appData.documents?.length ? '<a href="#@library">Библиотека</a>' : '') +
    (appData.catalog?.length ? '<a href="#@catalog">Каталог</a>' : '') +
    (!offline
      ? '<div class="doc-header-tools"><button id="pdf-header-btn" data-action="export" title="Скачать документацию" aria-label="Скачать документацию"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">\r\n                        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>\r\n                        <polyline points="7 10 12 15 17 10"/>\r\n                        <line x1="12" y1="15" x2="12" y2="3"/>\r\n                    </svg></button></div>'
      : '') +
    (sessionContext.editor && !offline ? '<a href="#@editor">Редактор</a>' : '') +
    (!offline && sessionContext.authenticated ? '<button data-action="logout">Выйти</button>' : '');
}
async function api(url, options = {}) {
  const response = await fetch(url, {
    cache: 'no-store',
    credentials: 'same-origin',
    ...options,
    headers: { 'X-Ventgr-Action': 'edit', ...(options.headers || {}) },
  });
  if (!response.ok) {
    let detail;
    try {
      detail = (await response.json()).detail;
    } catch {}
    let message =
      typeof detail === 'string'
        ? detail
        : detail
          ? detail.map((e) => (e.loc || []).join('.') + ': ' + e.msg).join('\n')
          : 'Ошибка ' + response.status;
    const error = new Error(message);
    error.status = response.status;
    if (response.status === 401 || (response.status === 503 && ['api/context', 'data.json'].includes(url)))
      invalidateReader(message);
    throw error;
  }
  return response;
}
function invalidateReader(message) {
  sessionContext = {};
  appData = null;
  editorState = null;
  readingReturn = null;
  referenceReturn = null;
  pendingReferenceReturn = null;
  pendingReferenceView = null;
  clearChangeHighlights();
  byId('log-peek')?.remove();
  hideGuideList();
  byId('log-list')?.remove();
  positions.clear();
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  for (const d of document.querySelectorAll('.reader-dialog')) d.remove();
  closeImageModal();
  closeDemoPlayer();
  releaseInlineDemos();
  byId('img-modal-src').removeAttribute('src');
  byId('img-modal-caption').textContent = '';
  byId('references-dialog')?.remove();
  byId('pdf-export-modal').classList.remove('active');
  galleryEls = [];
  galleryIndex = -1;
  byId('pdf-export-list').replaceChildren();
  pdfPageCounts = null;
  pdfPageCountsRun = null;
  byId('pdf-export-hint').textContent = '';
  byId('demo-player-title').textContent = '';
  byId('demo-player-subtitle').textContent = '';
  closeLibrary(false, true);
  byId('sidebar-nav').replaceChildren();
  byId('section-tabs').replaceChildren();
  byId('dynamic-content').textContent = message || 'Материалы недоступны.';
  byId('reader-tools').replaceChildren();
  clearSearch();
  try {
    localStorage.removeItem('ventgr-search-history');
  } catch {}
}
function jsonOptions(data, method = 'POST', headers = {}) {
  return { method, headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(data) };
}
function dialog(id, title, body) {
  let d = byId(id);
  if (!d) {
    d = document.createElement('dialog');
    d.id = id;
    d.className = 'reader-dialog';
    document.body.append(d);
    d.addEventListener('click', (e) => {
      if (e.target === d) d.close();
    });
  }
  d.innerHTML =
    '<header><h2>' +
    escapeHtml(title) +
    '</h2><button data-close aria-label="Закрыть"><svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg></button></header>' +
    body;
  d.querySelector('[data-close]').onclick = () => d.close();
  d.showModal();
  return d;
}
function notice(message) {
  dialog('notice-dialog', 'Сообщение', '<p class="reader-paragraph">' + escapeHtml(message) + '</p>');
}
function loginDialog() {
  const d = dialog(
    'login-dialog',
    'Вход',
    '<form id="login-form"><label>Ключ доступа <input name="token" type="password" autocomplete="off" required></label><p class="form-error" role="alert"></p><button>Войти</button></form>',
  );
  d.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const token = new FormData(e.target).get('token');
    try {
      await api('api/session', jsonOptions({ token }));
      d.close();
      await init();
    } catch (err) {
      d.querySelector('.form-error').textContent = err.message;
    }
  };
}
function bodySearchText(body) {
  if (body.blocks?.length)
    return [
      body.text,
      ...body.blocks.map((b) =>
        b.step
          ? b.step.title + ' ' + bodySearchText(b.step)
          : b.text ||
            array(b.items).join(' ') ||
            (b.table ? [...b.table.columns, ...b.table.rows.flat()].join(' ') : '') ||
            b.image?.caption ||
            b.video?.caption ||
            '',
      ),
    ]
      .filter(Boolean)
      .join(' ');
  return [
    body.text,
    ...array(body.paragraphs),
    ...array(body.items),
    ...array(body.warnings),
    body.note,
    ...(body.table ? [...body.table.columns, ...body.table.rows.flat()] : []),
    ...array(body.images).map((i) => i.caption),
    ...array(body.videos).map((i) => i.caption),
    ...array(body.steps).map((s) => s.title + ' ' + bodySearchText(s)),
    ...array(body.blocks).map((b) =>
      b.step
        ? b.step.title + ' ' + bodySearchText(b.step)
        : b.text ||
          array(b.items).join(' ') ||
          (b.table ? [...b.table.columns, ...b.table.rows.flat()].join(' ') : '') ||
          b.image?.caption ||
          b.video?.caption ||
          '',
    ),
  ]
    .filter(Boolean)
    .join(' ');
}
function searchEntries() {
  return [
    ...allArticles().map((x) => ({
      href: articleHref(x.article.id),
      title: x.article.title,
      group: x.section.title,
      icon: x.section.icon,
      text: [
        x.article.title,
        x.article.navigation_title,
        x.article.description,
        bodySearchText(x.article),
      ].join(' '),
    })),
    ...array(appData.references).map((r) => ({
      href: referenceHref(r),
      title: r.title,
      group: r.group || 'Справочники',
      text: [
        r.title,
        r.symbol,
        r.unit,
        r.description,
        r.formula,
        r.influence,
        ...array(r.shown_in).map((i) => i.tag + ' ' + i.text),
        ...array(r.impact).map((i) => i.tag + ' ' + i.text),
      ].join(' '),
    })),
    ...array(appData.terms).map((t) => ({
      href: '#@term/' + t.id,
      title: t.term,
      group: 'Термины',
      text: t.term + ' ' + t.definition,
    })),
    ...array(appData.documents).map((d) => ({
      href: '#@library/' + d.id,
      title: d.title,
      group: d.category,
      text: d.title + ' ' + d.category,
    })),
    ...array(appData.catalog).map((c) => ({
      href: '#@catalog/' + c.id,
      title: c.title,
      group: 'Каталог',
      text: c.title + ' ' + c.description,
    })),
  ];
}
function historyQueries() {
  try {
    return JSON.parse(localStorage.getItem('ventgr-search-history') || '[]')
      .filter((x) => typeof x === 'string')
      .slice(0, 10);
  } catch {
    return [];
  }
}
function rememberQuery(q) {
  if (!q.trim()) return;
  try {
    localStorage.setItem(
      'ventgr-search-history',
      JSON.stringify([q, ...historyQueries().filter((x) => x !== q)].slice(0, 10)),
    );
  } catch {}
}
function getCompletions(query, entries = searchEntries()) {
  const prefix = normalize(query.trim().split(/\s+/).at(-1) || '');
  if (prefix.length < 2) return [];
  const words = new Map();
  for (const e of entries)
    for (const [text, weight] of [
      [e.title, 5],
      [e.text, 1],
    ])
      for (const word of text.match(/[A-Za-zА-Яа-яЁё][A-Za-zА-Яа-яЁё-]{2,}/g) || []) {
        const key = normalize(word);
        if (key.startsWith(prefix) && key !== prefix) {
          const old = words.get(key);
          words.set(key, { word: old?.word || word, count: (old?.count || 0) + weight });
        }
      }
  return [...words.values()]
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, 6)
    .map((x) => x.word);
}
function applyCompletion(word) {
  const input = byId('searchInput'),
    tokens = input.value.split(/(\s+)/);
  let i = tokens.length - 1;
  while (i >= 0 && !tokens[i].trim()) i--;
  if (i >= 0) tokens[i] = word;
  else tokens.push(word);
  input.value = tokens.join('') + ' ';
  search(input.value);
  input.focus();
}
function removeRecentSearch(query) {
  try {
    localStorage.setItem(
      'ventgr-search-history',
      JSON.stringify(historyQueries().filter((x) => x !== query)),
    );
  } catch {}
  search(byId('searchInput').value);
}
function search(query) {
  if (!appData) {
    closeSearch();
    return;
  }
  const q = normalize(query.trim()),
    terms = q.split(/\s+/).filter(Boolean),
    entries = searchEntries();
  lastSearchQuery = q;
  selectedResult = 0;
  byId('searchClear').classList.toggle('hidden', !query);
  const ranked = entries
    .map((e) => {
      const title = normalize(e.title),
        text = normalize(e.text);
      let score = 0;
      for (const term of terms) {
        const whole = (value) => value.split(/[^\p{L}\p{N}_-]+/u).includes(term);
        score +=
          title === term
            ? 100
            : title.startsWith(term)
              ? 50
              : whole(title)
                ? 40
                : title.includes(term)
                  ? 30
                  : whole(text)
                    ? 15
                    : text.includes(term)
                      ? 10
                      : 0;
      }
      if (terms.length > 1 && terms.every((t) => text.includes(t) || title.includes(t))) score += 20;
      return { ...e, score };
    })
    .filter((e) => e.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 50);
  searchResults = q
    ? [
        ...ranked,
        ...getCompletions(query, entries).map((word) => ({
          title: word,
          completion: true,
          group: 'Быстрый добор',
        })),
      ]
    : historyQueries().map((x) => ({ title: x, history: true, group: 'Недавние запросы' }));
  if (!searchResults.length && !q) {
    closeSearch();
    highlightCurrent();
    return;
  }
  const results = searchResults
    .map((r, i) =>
      r.completion
        ? ''
        : '<div class="search-dropdown-item' +
          (i === 0 ? ' search-dropdown-item-active' : '') +
          '" role="option" aria-selected="' +
          (i === 0) +
          '" id="search-result-' +
          i +
          '" data-result="' +
          i +
          '"><span class="search-dropdown-item-icon">' +
          icon(r.icon || 'book', 14) +
          '</span><span class="search-dropdown-item-text"><span class="search-dropdown-item-title block">' +
          escapeHtml(r.title) +
          '</span><span class="search-dropdown-item-meta block">' +
          escapeHtml(r.group) +
          '</span></span>' +
          (r.history
            ? '<button type="button" class="recent-remove" data-remove-query="' +
              escapeHtml(r.title) +
              '" title="Убрать из недавних">✕</button>'
            : '') +
          '</div>',
    )
    .join('');
  const chips = searchResults
    .map((r, i) =>
      r.completion
        ? '<span class="search-suggest-chip" role="option" aria-selected="false" data-result="' +
          i +
          '" data-completion="' +
          escapeHtml(r.title) +
          '" id="search-result-' +
          i +
          '">' +
          escapeHtml(r.title) +
          '</span>'
        : '',
    )
    .join('');
  byId('searchDropdown').innerHTML =
    (results || (!chips ? '<p class="search-dropdown-empty">По запросу ничего не найдено</p>' : '')) +
    (chips
      ? '<div class="search-dropdown-group search-suggest-group"><div class="search-dropdown-group-title">Быстрый добор <span class="search-suggest-hint">↑↓ выбрать · Enter / Tab подставить</span></div><div class="search-suggest-row">' +
        chips +
        '</div></div>'
      : '');
  byId('searchDropdown').classList.add('active');
  byId('searchInput').setAttribute('aria-expanded', 'true');
  if (searchResults.length) byId('searchInput').setAttribute('aria-activedescendant', 'search-result-0');
  highlightCurrent();
}
function openResult(index) {
  const r = searchResults[index];
  if (!r) return;
  if (r.completion) {
    applyCompletion(r.title);
    return;
  }
  if (r.history) {
    byId('searchInput').value = r.title;
    search(r.title);
    return;
  }
  rememberQuery(byId('searchInput').value.trim());
  closeSearch();
  if (r.href.startsWith('#@term/')) {
    openTerm(r.href.split('/')[1]);
    return;
  }
  if (location.hash === r.href) renderRoute();
  else location.hash = r.href;
}
byId('searchDropdown').addEventListener(
  'click',
  (e) => {
    const button = e.target.closest('[data-remove-query]');
    if (button) {
      e.stopImmediatePropagation();
      removeRecentSearch(button.dataset.removeQuery);
    }
  },
  true,
);
byId('searchInput').addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'Tab' && byId('searchDropdown').classList.contains('active')) {
      const selected = searchResults[selectedResult],
        completion = selected?.completion ? selected : searchResults.find((x) => x.completion);
      if (completion) {
        e.preventDefault();
        e.stopImmediatePropagation();
        applyCompletion(completion.title);
      }
    }
  },
  true,
);
byId('searchInput').addEventListener('focus', function () {
  if (appData) search(this.value);
});
function highlightCurrent() {
  const container = byId('dynamic-content');
  container
    .querySelectorAll('mark.search-hl')
    .forEach((mark) => mark.replaceWith(document.createTextNode(mark.textContent)));
  container.normalize();
  currentMatch = -1;
  const terms = [...new Set(normalize(byId('searchInput').value.trim()).split(/\s+/).filter(Boolean))].sort(
    (a, b) => b.length - a.length,
  );
  if (terms.length) {
    const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT),
      nodes = [];
    let n;
    while ((n = walker.nextNode()))
      if (!n.parentElement.closest('script,style,input,textarea')) nodes.push(n);
    for (const node of nodes) {
      const text = node.textContent,
        normalized = normalize(text),
        fragment = document.createDocumentFragment();
      let pos = 0,
        found = false;
      while (pos < text.length) {
        let at = -1,
          word = '';
        for (const term of terms) {
          const i = normalized.indexOf(term, pos);
          if (i >= 0 && (at < 0 || i < at)) {
            at = i;
            word = term;
          }
        }
        if (at < 0) {
          fragment.append(text.slice(pos));
          break;
        }
        fragment.append(text.slice(pos, at));
        const mark = document.createElement('mark');
        mark.className = 'search-hl';
        mark.textContent = text.slice(at, at + word.length);
        fragment.append(mark);
        pos = at + word.length;
        found = true;
      }
      if (found) node.replaceWith(fragment);
    }
  }
  updateMatchCounter();
}
function annotateTerms() {
  if (!appData.terms?.length) return;
  const terms = [...appData.terms].sort((a, b) => b.term.length - a.term.length);
  const walker = document.createTreeWalker(byId('dynamic-content'), NodeFilter.SHOW_TEXT);
  const nodes = [];
  let n;
  while ((n = walker.nextNode()))
    if (!n.parentElement.closest('a,button,input,textarea,select,script,style,h1,h2,h3,mark')) nodes.push(n);
  for (const node of nodes) {
    const value = node.textContent,
      norm = normalize(value),
      fragment = document.createDocumentFragment();
    let pos = 0,
      found = false;
    while (pos < value.length) {
      let winner = null,
        at = value.length;
      for (const t of terms) {
        let i = norm.indexOf(normalize(t.term), pos);
        while (i >= 0) {
          const before = i ? norm[i - 1] : '',
            after = norm[i + t.term.length] || '';
          if (!/[\p{L}\p{N}_]/u.test(before) && !/[\p{L}\p{N}_]/u.test(after)) break;
          i = norm.indexOf(normalize(t.term), i + 1);
        }
        if (i >= 0 && i < at) {
          at = i;
          winner = t;
        }
      }
      if (!winner) {
        fragment.append(value.slice(pos));
        break;
      }
      fragment.append(value.slice(pos, at));
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'term';
      b.dataset.term = winner.id;
      b.title = winner.definition;
      b.textContent = value.slice(at, at + winner.term.length);
      fragment.append(b);
      pos = at + winner.term.length;
      found = true;
    }
    if (found) node.replaceWith(fragment);
  }
}
function openTerm(id) {
  const t = appData.terms.find((t) => t.id === id);
  if (t) dialog('term-dialog', t.term, '<p class="reader-paragraph">' + escapeHtml(t.definition) + '</p>');
}
async function downloadFile(url, fallback) {
  try {
    const res = await api(url);
    const blob = await res.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fallback;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  } catch (e) {
    notice(e.message);
  }
}
byId('dynamic-content').addEventListener('click', (e) => {
  const ref = e.target.closest('[data-reference-ids]');
  if (ref) {
    e.preventDefault();
    openReferences(ref.dataset.referenceIds.split(','), ref.dataset.referenceTitle);
    return;
  }
  if (e.target.closest('[data-reading-return]')) {
    returnToReading();
    return;
  }
  const image = e.target.closest('[data-image]'),
    video = e.target.closest('[data-video]'),
    term = e.target.closest('[data-term]'),
    preview = e.target.closest('[data-preview]'),
    change = e.target.closest('[data-changed]');
  if (image) openImage(image.dataset.image);
  if (video) openVideo(video.dataset.video, video.dataset.caption, video.closest('.demo-inline'));
  if (term) openTerm(term.dataset.term);
  if (change) {
    selectChangeHighlights(change);
    hideGuideList();
    hideGuidePeek();
  }
});
byId('dynamic-content').addEventListener('input', (e) => {
  if (e.target.id === 'reference-search') {
    const directory = referenceRoute(activeRoute.split('/'));
    byId('reference-results').innerHTML = referencesHtml(
      e.target.value,
      directory?.records.map((r) => r.id),
    );
  }
  if (e.target.id === 'reference-index-search')
    byId('reference-index-results').innerHTML = referenceIndexRows(e.target.value);
});
window.addEventListener(
  'keydown',
  (e) => {
    if (offline || !e.ctrlKey || !e.shiftKey || e.altKey || e.metaKey || e.isComposing) return;
    if (e.code !== 'KeyR' && e.key.toLowerCase() !== 'r') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    if (sessionContext.editor) {
      location.hash = '@editor';
      return;
    }
    if (!byId('login-dialog')?.open) loginDialog();
    byId('login-dialog').querySelector('input').focus();
  },
  true,
);
byId('reader-tools').addEventListener('change', (e) => {
  if (e.target.id === 'audience') {
    audience = e.target.value;
    renderRoute();
  }
});
byId('reader-tools').addEventListener('click', async (e) => {
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'references') openReferences();
  if (action === 'export') exportDialog();
  if (action === 'login') loginDialog();
  if (action === 'logout') {
    try {
      await api('api/session', { method: 'DELETE' });
      localStorage.removeItem('ventgr-search-history');
      positions.clear();
      location.hash = 'home';
      await init();
    } catch (err) {
      notice(err.message);
    }
  }
});
document.addEventListener('click', (e) => {
  const a = e.target.closest('#references-dialog a');
  if (a) byId('references-dialog').close();
});
let contextFingerprint = '',
  refreshing = false;
async function loadReader() {
  const context = offline ? { ui_variant: 'full' } : await (await api('api/context')).json();
  const fingerprint = JSON.stringify(context);
  if (contextFingerprint && fingerprint !== contextFingerprint) {
    invalidateReader('');
    positions.clear();
    try {
      localStorage.removeItem('ventgr-search-history');
    } catch {}
  }
  contextFingerprint = fingerprint;
  if (!context.editor) editorState = null;
  sessionContext = context;
  appData = offline ? offline.data : await (await api('data.json')).json();
  const params = new URLSearchParams(location.search);
  if (!location.hash && params.get('article'))
    history.replaceState(
      null,
      '',
      location.pathname +
        location.search +
        '#' +
        encodeURIComponent(params.get('step') || params.get('article')),
    );
  if (params.get('sidebar') === 'collapsed') setSidebar(true);
  if (appData.audiences?.some((a) => a.id === params.get('audience'))) audience = params.get('audience');
  for (const name of ['terms', 'references', 'documents', 'catalog', 'audiences', 'changelog'])
    appData[name] = array(appData[name]);
  renderRoute();
}
function renderReaderError(error) {
  invalidateReader(error.message);
  const status = Number.isInteger(error.status) && error.status >= 400 && error.status <= 599
    ? error.status : null;
  const title = status === 404 ? 'Справка не найдена' : 'Не удалось открыть справку';
  const description = error.message === 'Ошибка проверки материалов'
    ? 'В материалах справки найдена ошибка. Повторите загрузку. Если ошибка сохранится, сообщите администратору.'
    : status === 404
      ? 'Проверьте адрес справки. Если адрес верный, сообщите администратору.'
      : 'Повторите загрузку. Если ошибка сохранится, сообщите администратору.';
  byId('dynamic-content').innerHTML =
    '<section class="reader-error" aria-labelledby="reader-error-title">' +
    '<div class="reader-error-code"' + (status ? ' aria-label="Ошибка ' + status + '"' : ' aria-hidden="true"') + '>' +
    (status || '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v4m0 4h.01"/></svg>') +
    '</div><h1 id="reader-error-title">' + escapeHtml(title) + '</h1>' +
    '<p class="reader-error-description">' + escapeHtml(description) + '</p>' +
    '<div class="reader-error-actions"><button id="retry-load">Повторить загрузку</button></div>' +
    (error.message
      ? '<details class="reader-error-details"><summary>Подробности ошибки</summary><p>' + escapeHtml(error.message) + '</p></details>'
      : '') +
    '</section>';
  byId('retry-load').onclick = init;
  byId('content-view').scrollTop = 0;
  document.title = (status ? 'Ошибка ' + status : 'Ошибка загрузки') + ' | ВентГРАФ';
}
async function init() {
  try {
    const ticket = location.hash.match(/^#author=([A-Za-z0-9_-]+)$/);
    if (ticket && !offline) {
      history.replaceState(null, '', location.pathname + location.search + '#@editor');
      await api('api/session', jsonOptions({ ticket: ticket[1] }));
    }
    await loadReader();
  } catch (error) {
    renderReaderError(error);
  }
}
setInterval(async () => {
  if (offline || refreshing || document.hidden) return;
  refreshing = true;
  try {
    const context = await (await api('api/context')).json();
    if (JSON.stringify(context) !== contextFingerprint) await loadReader();
  } catch (error) {
    renderReaderError(error);
  } finally {
    refreshing = false;
  }
}, 30000);

function clearChangeHighlights() {
  clearTimeout(changeHighlightTimer);
  changeHighlightTimer = null;
  changeHighlightRoute = '';
  changedArticles.clear();
  changedHighlights = {};
  for (const element of document.querySelectorAll('.changed-article, .log-hl-line'))
    element.classList.remove('changed-article', 'log-hl-line');
}
function selectChangeHighlights(link) {
  clearChangeHighlights();
  changedArticles = new Set(link.dataset.articles.split(','));
  try {
    changedHighlights = JSON.parse(link.dataset.highlights || '{}');
  } catch {
    changedHighlights = {};
  }
  changeHighlightRoute = decodeURIComponent(link.hash.slice(1));
  changeHighlightTimer = setTimeout(clearChangeHighlights, 3000);
}
function applyChangeHighlights(root = byId('dynamic-content')) {
  for (const [id, lines] of Object.entries(changedHighlights)) {
    const article = root.querySelector('[id="' + id + '"]');
    if (!article) continue;
    const wanted = new Set(lines.map(normalize));
    for (const el of article.querySelectorAll('p,li,td,span'))
      if (
        wanted.has(normalize(el.textContent)) &&
        !Array.from(el.children).some((child) => wanted.has(normalize(child.textContent)))
      )
        el.classList.add('log-hl-line');
  }
}
function guidePeekBodyHtml(article) {
  const textBody = (body) => ({
    ...body,
    images: [],
    videos: [],
    steps: array(body.steps).map(textBody),
    blocks: array(body.blocks)
      .filter((block) => !block.image && !block.video)
      .map((block) => block.step ? { ...block, step: textBody(block.step) } : block),
  });
  const template = document.createElement('template');
  template.innerHTML = renderBody(textBody(article));
  // Preview headings and tables must not duplicate the open article's anchors.
  template.content.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
  return template.innerHTML;
}
function guidePeekHtml(item) {
  const a = item.article,
    images = [
      ...array(a.images),
      ...allSteps(a).flatMap((s) => array(s.images)),
      ...array(a.blocks)
        .filter((b) => b.image)
        .map((b) => b.image),
    ],
    image = images[0];
  return (
    '<div class="log-peek-path">' +
    escapeHtml(item.section.title) +
    '</div><div class="log-peek-title">' +
    escapeHtml(a.title) +
    '</div>' +
    (a.description ? '<div class="log-peek-sub">' + readerText(a.description) + '</div>' : '') +
    (image ? '<img class="log-peek-img" src="' + escapeHtml(mediaHref(image.src)) + '" alt="">' : '') +
    '<div class="log-peek-body">' +
    guidePeekBodyHtml(a) +
    '</div>'
  );
}
function guidePeekPlacement(anchor, preview, viewport, beside = false) {
  const marginX = 16, marginY = 8, gap = 8;
  const height = Math.min(preview.height, viewport.height - 2 * marginY);
  const left = Math.min(Math.max(marginX, anchor.left), Math.max(marginX, viewport.width - preview.width - marginX));
  if (beside) {
    const top = Math.max(marginY, Math.min(anchor.top, viewport.height - height - marginY));
    if (anchor.right + gap + preview.width <= viewport.width - marginX)
      return { left: anchor.right + gap, top, maxHeight: viewport.height - 2 * marginY };
    if (anchor.left - gap - preview.width >= marginX)
      return { left: anchor.left - gap - preview.width, top, maxHeight: viewport.height - 2 * marginY };
  }
  const below = viewport.height - marginY - anchor.bottom - gap;
  const above = anchor.top - gap - marginY;
  const putBelow = below >= height || (below >= above && above < height);
  const maxHeight = Math.max(0, putBelow ? below : above);
  return {
    left,
    top: putBelow ? anchor.bottom + gap : anchor.top - gap - Math.min(height, maxHeight),
    maxHeight,
  };
}
function showGuidePeek(link) {
  if (innerWidth <= 767 || !appData) return;
  const item = articleById(link.dataset.peekArticle);
  if (!item) return;
  if (!link.closest('#log-list.show')) hideGuideList();
  let peek = byId('log-peek');
  if (!peek) {
    peek = document.createElement('div');
    peek.id = 'log-peek';
    peek.className = 'log-peek';
    document.body.append(peek);
  }
  peek.innerHTML = guidePeekHtml(item);
  peek.style.maxHeight = '';
  peek.style.overflow = '';
  peek.classList.add('show');
  const list = link.closest('#log-list.show');
  const placement = guidePeekPlacement(
    (list || link).getBoundingClientRect(),
    peek.getBoundingClientRect(),
    { width: innerWidth, height: innerHeight },
    !!list,
  );
  const style = getComputedStyle(peek);
  const edges = style.boxSizing === 'border-box' ? 0 :
    ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth']
      .reduce((sum, key) => sum + (parseFloat(style[key]) || 0), 0);
  if (placement.maxHeight <= edges) {
    hideGuidePeek();
    return;
  }
  peek.style.left = placement.left + 'px';
  peek.style.top = placement.top + 'px';
  peek.style.maxHeight = placement.maxHeight - edges + 'px';
  peek.style.overflow = 'hidden';
}
function hideGuidePeek() {
  byId('log-peek')?.classList.remove('show');
}
document.addEventListener('pointerover', (e) => {
  const link = e.target.closest('[data-peek-article]');
  if (link) showGuidePeek(link);
});
document.addEventListener('focusin', (e) => {
  const link = e.target.closest('[data-peek-article]');
  if (link) showGuidePeek(link);
});
document.addEventListener('pointerout', (e) => {
  const link = e.target.closest('[data-peek-article]');
  if (link && !link.contains(e.relatedTarget)) hideGuidePeek();
});
document.addEventListener('focusout', (e) => {
  const link = e.target.closest('[data-peek-article]');
  if (!link || !link.contains(e.relatedTarget)) hideGuidePeek();
});
byId('content-view').addEventListener('scroll', hideGuidePeek);
window.addEventListener('resize', hideGuidePeek);

let guideListFor = null,
  guideListPinned = false,
  guideListHideTimer = null;
function guideListContains(target) {
  return target instanceof Node &&
    (guideListFor?.contains(target) || byId('log-list')?.contains(target));
}
function hideGuideList() {
  clearTimeout(guideListHideTimer);
  guideListHideTimer = null;
  byId('log-list')?.classList.remove('show');
  guideListFor?.classList.remove('open');
  guideListFor = null;
  guideListPinned = false;
  hideGuidePeek();
}
function showGuideList(button, pin = false) {
  clearTimeout(guideListHideTimer);
  guideListHideTimer = null;
  if (guideListFor === button) {
    if (pin) guideListPinned = !guideListPinned;
    if (!guideListPinned && pin) hideGuideList();
    return;
  }
  hideGuideList();
  const change = appData?.changelog[Number(button.dataset.changeEntry)],
    group = change?.changes?.[Number(button.dataset.changeGroup)];
  if (!group) return;
  let list = byId('log-list');
  if (!list) {
    list = document.createElement('div');
    list.id = 'log-list';
    list.className = 'log-list';
    list.addEventListener('scroll', hideGuidePeek);
    document.body.append(list);
  }
  const ids = array(group.articles),
    groups = new Map();
  for (const id of ids) {
    const item = articleById(id);
    if (!item) continue;
    const key = item.section.title;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  list.innerHTML =
    '<div class="log-list-head"><span>' +
    escapeHtml(group.label) +
    ': <b>' +
    (ids.length + array(group.removed).length) +
    '</b></span><button type="button" class="log-list-close" data-change-close>Закрыть</button></div>' +
    [...groups]
      .map(
        ([title, items]) =>
          '<div class="log-list-group">' +
          escapeHtml(title) +
          '</div>' +
          items
            .map(
              (item) =>
                '<a class="log-ref" href="' +
                articleHref(item.article.id) +
                '" data-changed="true" data-articles="' +
                ids.join(',') +
                '" data-highlights="' +
                escapeHtml(JSON.stringify(change.highlights || {})) +
                '" data-peek-article="' +
                item.article.id +
                '">' +
                escapeHtml(item.article.title) +
                '</a>',
            )
            .join(''),
      )
      .join('') +
    array(group.removed)
      .map((title) => '<span class="log-list-gone">' + escapeHtml(title) + '</span>')
      .join('');
  const touch = innerWidth <= 767 || matchMedia('(hover: none)').matches;
  list.classList.toggle('sheet', touch);
  list.classList.add('show');
  button.classList.add('open');
  guideListFor = button;
  guideListPinned = pin;
  if (!touch) {
    const a = button.getBoundingClientRect(),
      p = list.getBoundingClientRect();
    list.style.left = Math.max(16, Math.min(a.right + 8, innerWidth - p.width - 16)) + 'px';
    list.style.top = Math.max(8, Math.min(a.top - 8, innerHeight - p.height - 8)) + 'px';
  }
}
document.addEventListener('click', (e) => {
  const button = e.target.closest('[data-change-entry]');
  if (button) {
    showGuideList(button, true);
    return;
  }
  const link = e.target.closest('#log-list [data-changed]');
  if (link) {
    selectChangeHighlights(link);
    hideGuideList();
    return;
  }
  if (e.target.closest('[data-change-close]') || !e.target.closest('#log-list')) hideGuideList();
});
document.addEventListener('pointerover', (e) => {
  const button = e.target.closest('[data-change-entry]');
  if (button && innerWidth > 767 && !matchMedia('(hover: none)').matches) showGuideList(button);
  if (guideListContains(e.target)) {
    clearTimeout(guideListHideTimer);
    guideListHideTimer = null;
  }
});
document.addEventListener('pointerout', (e) => {
  if (guideListFor && !guideListPinned && guideListContains(e.target) && !guideListContains(e.relatedTarget)) {
    clearTimeout(guideListHideTimer);
    guideListHideTimer = setTimeout(hideGuideList, 200);
  }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && guideListFor) {
    e.preventDefault();
    const button = guideListFor;
    hideGuideList();
    button.focus();
  }
});

document.addEventListener('click', (e) => {
  const button = e.target.closest('[data-guide-log-more]');
  if (!button) return;
  const rows = button.previousElementSibling.querySelectorAll('.guide-log-more'),
    expand = rows[0]?.classList.contains('hidden');
  rows.forEach((row) => row.classList.toggle('hidden', !expand));
  button.textContent = expand ? 'Свернуть' : button.dataset.more;
});
