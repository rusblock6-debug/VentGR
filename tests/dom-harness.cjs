/* Isolated browser fixtures and asynchronous DOM checks. */
function createHarness() {
  /* DOM interaction tests. This is a DOM emulator, not a visual browser check. */
  const { JSDOM } = require('/tmp/dom/node_modules/jsdom');
  const fs = require('node:fs');
  const vm = require('node:vm');
  const assert = require('node:assert/strict');
  const source = fs.readFileSync('/web/index.html', 'utf8');
  const dom = new JSDOM(source, {
    url: 'http://localhost/',
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  });
  const w = dom.window,
    context = dom.getInternalVMContext();
  w.matchMedia = () => ({ matches: true });
  w.HTMLElement.prototype.scrollIntoView = function () {};
  w.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  w.HTMLDialogElement.prototype.close = function () {
    this.open = false;
    this.dispatchEvent(new w.Event('close'));
  };
  w.confirm = () => true;
  w.setInterval = () => 0;

  w.crypto.getRandomValues ||= (a) => a.fill(1);
  const mediaState = new WeakMap();
  Object.defineProperty(w.HTMLMediaElement.prototype, 'paused', {
    get() {
      return mediaState.get(this) !== true;
    },
  });
  Object.defineProperty(w.HTMLMediaElement.prototype, 'duration', {
    get() {
      return 120;
    },
  });
  Object.defineProperty(w.HTMLMediaElement.prototype, 'buffered', {
    get() {
      return { length: 0 };
    },
  });
  w.HTMLMediaElement.prototype.play = function () {
    mediaState.set(this, true);
    this.dispatchEvent(new w.Event('play'));
    return Promise.resolve();
  };
  w.HTMLMediaElement.prototype.pause = function () {
    mediaState.set(this, false);
    this.dispatchEvent(new w.Event('pause'));
  };
  w.Element.prototype.setPointerCapture = function () {};
  w.Element.prototype.releasePointerCapture = function () {};
  let fullscreen = null;
  Object.defineProperty(w.document, 'fullscreenElement', { get: () => fullscreen });
  w.Element.prototype.requestFullscreen = function () {
    fullscreen = this;
    w.document.dispatchEvent(new w.Event('fullscreenchange'));
    return Promise.resolve();
  };
  w.document.exitFullscreen = () => {
    fullscreen = null;
    w.document.dispatchEvent(new w.Event('fullscreenchange'));
    return Promise.resolve();
  };
  const downloads = [];
  w.URL.createObjectURL = () => 'blob:test';
  w.URL.revokeObjectURL = () => {};
  const nativeAnchorClick = w.HTMLAnchorElement.prototype.click;
  w.HTMLAnchorElement.prototype.click = function () {
    if (this.download) downloads.push({ href: this.href, name: this.download });
    else nativeAnchorClick.call(this);
  };

  const scripts = [...source.matchAll(/<script(?: [^>]*)?>([\s\S]*?)<\/script>/g)]
    .map((x) => x[1])
    .filter((x) => x.includes("'use strict'"));
  assert.equal(scripts.length, 1);
  vm.runInContext(scripts[0], context);
  vm.runInContext(fs.readFileSync('/web/assets/js/features.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('/web/assets/js/editor.js', 'utf8'), context);
  vm.runInContext(fs.readFileSync('/web/assets/js/pgr-controls.js', 'utf8'), context);
  const body = {
    paragraphs: ['Воздух поступает в сеть. <img src=x onerror=alert(1)>'],
    steps: [
      {
        id: 'step-start',
        title: 'Начало',
        text: 'Исходный порядок',
        items: ['Один', 'Два'],
        ordered: true,
        images: [{ src: 'media/a.png', caption: 'Схема' }],
        videos: [],
      },
    ],
    note: null,
    table: { columns: ['Параметр'], rows: [['Значение']] },
    images: [{ src: 'media/b.png', caption: 'Вторая' }],
    videos: [{ src: 'media/a.mp4', caption: 'Видео' }],
    items: [],
    ordered: false,
  };
  const model = {
    schema_version: 2,
    access: 'public',
    title: 'Документация',
    product: 'НИРВентГраф',
    version: '1',
    product_version: '',
    updated: '2026-12-07',
    introduction: [],
    changelog: [
      { date: '2026-12-07', version: '1', section: 'Раздел', text: 'Правка', articles: ['article-one'] },
    ],
    sections: [
      {
        id: 'section-one',
        title: 'Раздел',
        description: '',
        icon: 'book',
        requires: { authenticated: false, all: [], any: [] },
        articles: [
          {
            ...body,
            id: 'article-one',
            title: 'Статья',
            description: '',
            links: ['article-two'],
            requires: { authenticated: false, all: [], any: [] },
            variants: {},
            audiences: [],
            offline_allowed: true,
          },
          {
            ...body,
            steps: [],
            images: [],
            videos: [],
            paragraphs: ['Другая статья'],
            id: 'article-two',
            title: 'Вторая статья',
            description: '',
            links: [],
            requires: { authenticated: false, all: [], any: [] },
            variants: {},
            audiences: [],
            offline_allowed: true,
          },
        ],
      },
    ],
    terms: [{ id: 'term-air', term: 'Воздух', definition: 'Смесь газов' }],
    references: [
      {
        id: 'ref-one',
        title: 'Расход',
        symbol: 'Q',
        unit: 'м³/с',
        description: 'Описание расхода',
        formula: 'Q = vA',
        influence: 'Влияние',
        links: ['article-one'],
      },
    ],
    documents: [{ id: 'file-one', title: 'Файл', category: 'Категория', src: 'documents/a.txt' }],
    catalog: [
      { id: 'module-one', title: 'Модуль', description: 'Функция', links: ['article-one'], related: [] },
    ],
    audiences: [],
  };
  w.fixture = model;
  let requests = [];
  w.fetch = async (url, options = {}) => {
    requests.push({ url, options });
    let payload =
      url === 'api/context'
        ? { editor: true, authenticated: true }
        : url === 'api/editor'
          ? {
              data: structuredClone(model),
              revision: 'a'.repeat(64),
              permissions: ['model', 'documentation.edit'],
            }
          : url === 'api/editor/preview'
            ? structuredClone(model)
            : url === 'api/editor/validate'
              ? { ok: true, articles: 2 }
              : url === 'api/history'
                ? []
                : url === 'data.json'
                  ? structuredClone(model)
                  : { revision: 'b'.repeat(64) };
    return { ok: true, status: 200, json: async () => payload, blob: async () => new w.Blob(['document']) };
  };
  function run(code) {
    return vm.runInContext(code, context);
  }
  function change(id, value, type = 'change') {
    const element = w.document.getElementById(id);
    assert.ok(element, id);
    element.value = value;
    element.dispatchEvent(new w.Event(type, { bubbles: true }));
    return element;
  }
  function click(selector) {
    const element = w.document.querySelector(selector);
    assert.ok(element, selector);
    element.click();
    return element;
  }

  async function waitFor(check, description = 'Expected DOM state', timeout = 3000) {
    const deadline = Date.now() + timeout;
    let lastError;
    while (Date.now() < deadline) {
      try {
        if (check() !== false) return;
      } catch (error) {
        lastError = error;
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw lastError || new Error(description);
  }
  async function tick() {
    await new Promise((resolve) => w.setTimeout(resolve, 0));
    await waitFor(() => {
      let hash;
      try {
        hash = decodeURIComponent(w.location.hash.slice(1)) || 'home';
      } catch {
        hash = 'home';
      }
      assert.equal(run('activeRoute'), hash, 'Route rendering has not completed');
    });
  }

  return {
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
  };
}
module.exports = { createHarness };
