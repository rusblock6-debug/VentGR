/* Элементы АСУ ПГР: исходные SVG, галерея, видеоплеер и состояния загрузки. Адаптеры — к серверной модели ВентГРАФ. */
const DEMO_ICONS = {
  play: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11.2-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z"/></svg>',
  pause:
    '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4.5" width="4.2" height="15" rx="1.3"/><rect x="13.8" y="4.5" width="4.2" height="15" rx="1.3"/></svg>',
  replay:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>',
  open: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/></svg>',
  fullscreen:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/></svg>',
  exitFullscreen:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/></svg>',
};
const DEMO_TOGGLE_LABELS = { play: 'Воспроизвести', pause: 'Пауза', replay: 'Смотреть заново' };

function setDemoToggle(btn, state) {
  if (!btn || btn.dataset.state === state) return;
  btn.dataset.state = state;
  btn.innerHTML = DEMO_ICONS[state];
  btn.title = DEMO_TOGGLE_LABELS[state];
  btn.setAttribute('aria-label', DEMO_TOGGLE_LABELS[state]);
}

const demoToggleHtml = (onclick) =>
  `<button type="button" class="demo-toggle" data-state="play" title="Воспроизвести" aria-label="Воспроизвести"${onclick ? ` onclick="${onclick}"` : ''}>${DEMO_ICONS.play}</button>`;

function formatClock(sec) {
  const s = Math.max(0, Math.floor(Number.isFinite(sec) ? sec : 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function bindDemoControls(video, root, opts = {}) {
  const listen = (el, type, fn) => el.addEventListener(type, fn, { signal: opts.signal });
  const toggleBtn = root.querySelector('.demo-toggle');
  const seek = root.querySelector('.demo-seek');
  const fill = seek.querySelector('.demo-seek-fill');
  const buffer = seek.querySelector('.demo-seek-buffer');
  const thumb = seek.querySelector('.demo-seek-thumb');
  const tip = seek.querySelector('.demo-seek-tip');
  const timeEl = root.querySelector('.demo-time');
  const touched = opts.onUser || (() => {});
  let dragging = false,
    dragTime = 0,
    resumeAfterDrag = false;
  let pendingSeek = null,
    raf = 0,
    waitTimer = 0,
    shownText = '';

  const duration = () => (Number.isFinite(video.duration) ? video.duration : 0);
  const isPlaying = () => !video.paused && !video.ended;
  const shownTime = () => (dragging ? dragTime : (pendingSeek ?? video.currentTime));

  function render() {
    const d = duration();
    const t = Math.min(shownTime(), d);
    const pct = d ? (t / d) * 100 : 0;
    fill.style.width = pct + '%';
    thumb.style.left = pct + '%';
    const text = `${formatClock(t)} / ${formatClock(d)}`;
    if (text === shownText) return;
    shownText = text;
    if (timeEl) timeEl.textContent = text;
    seek.setAttribute('aria-valuemax', String(Math.round(d)));
    seek.setAttribute('aria-valuenow', String(Math.floor(t)));
    seek.setAttribute('aria-valuetext', `${formatClock(t)} из ${formatClock(d)}`);
  }

  function renderBuffer() {
    const d = duration(),
      t = video.currentTime,
      ranges = video.buffered;
    let end = 0;
    for (let i = 0; i < ranges.length; i++) {
      if (ranges.start(i) <= t + 0.5 && ranges.end(i) >= t) end = ranges.end(i);
    }
    buffer.style.width = (d ? (end / d) * 100 : 0) + '%';
  }

  function renderState() {
    const ended = video.ended && !dragging;
    const playing = isPlaying() || (dragging && resumeAfterDrag);
    setDemoToggle(toggleBtn, ended ? 'replay' : playing ? 'pause' : 'play');
    root.classList.toggle('is-playing', playing);
    root.classList.toggle('is-ended', ended);
  }

  function tick() {
    render();
    raf = isPlaying() ? requestAnimationFrame(tick) : 0;
  }

  function play() {
    const started = video.play();
    if (started && started.catch) started.catch(() => {});
  }

  function toggle() {
    touched();
    if (isPlaying()) {
      video.pause();
      return;
    }
    if (video.ended) video.currentTime = 0;
    play();
  }

  function flushSeek() {
    if (pendingSeek === null) return;
    video.currentTime = pendingSeek;
    pendingSeek = null;
  }

  // Ключевой кадр в записях раз в ~8 с, и каждая перемотка декодирует от него заново:
  // пока одна перемотка идёт, из новых ждёт только последняя.
  function seekTo(t) {
    const d = duration();
    if (!d) return;
    pendingSeek = Math.max(0, Math.min(d, t));
    if (!video.seeking) flushSeek();
    render();
  }

  const timeAt = (clientX) => {
    const r = seek.getBoundingClientRect();
    return r.width ? Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * duration() : 0;
  };

  function moveTip(clientX) {
    const r = seek.getBoundingClientRect();
    tip.textContent = formatClock(timeAt(clientX));
    const half = tip.offsetWidth / 2;
    tip.style.left = Math.max(half, Math.min(r.width - half, clientX - r.left)) + 'px';
  }

  listen(seek, 'pointerdown', (e) => {
    if (e.button !== 0 || !duration()) return;
    e.preventDefault();
    touched();
    seek.setPointerCapture(e.pointerId);
    dragging = true;
    resumeAfterDrag = isPlaying();
    seek.classList.add('dragging');
    root.classList.add('is-dragging');
    video.pause();
    dragTime = timeAt(e.clientX);
    moveTip(e.clientX);
    seekTo(dragTime);
  });
  listen(seek, 'pointermove', (e) => {
    moveTip(e.clientX);
    if (!dragging) return;
    dragTime = timeAt(e.clientX);
    seekTo(dragTime);
  });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    seek.classList.remove('dragging');
    root.classList.remove('is-dragging');
    // Дотянутая до конца запись после play() началась бы сначала.
    if (resumeAfterDrag && dragTime < duration() - 0.1) play();
    renderState();
    render();
  };
  listen(seek, 'pointerup', endDrag);
  listen(seek, 'pointercancel', endDrag);

  if (opts.keys)
    listen(seek, 'keydown', (e) => {
      const step = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 }[e.key];
      if (step) seekTo(shownTime() + step);
      else if (e.key === 'Home') seekTo(0);
      else if (e.key === 'End') seekTo(duration());
      else return;
      e.preventDefault();
      touched();
    });

  listen(video, 'play', () => {
    renderState();
    if (!raf) raf = requestAnimationFrame(tick);
  });
  ['pause', 'ended'].forEach((type) =>
    listen(video, type, () => {
      renderState();
      render();
    }),
  );
  ['loadedmetadata', 'durationchange', 'timeupdate'].forEach((type) => listen(video, type, render));
  listen(video, 'progress', renderBuffer);
  listen(video, 'seeked', () => {
    flushSeek();
    render();
    renderBuffer();
    renderState();
  });
  // Крутилка с задержкой: иначе мигает на каждой короткой догрузке.
  listen(video, 'waiting', () => {
    clearTimeout(waitTimer);
    waitTimer = setTimeout(() => root.classList.add('is-waiting'), 250);
  });
  ['playing', 'canplay', 'seeked', 'pause'].forEach((type) =>
    listen(video, type, () => {
      clearTimeout(waitTimer);
      root.classList.remove('is-waiting');
    }),
  );
  if (opts.signal)
    opts.signal.addEventListener('abort', () => {
      clearTimeout(waitTimer);
      if (raf) cancelAnimationFrame(raf);
    });
  if (toggleBtn) listen(toggleBtn, 'click', toggle);

  render();
  renderBuffer();
  renderState();
  if (isPlaying()) raf = requestAnimationFrame(tick);
  return { toggle, seekTo, seekBy: (dt) => seekTo(shownTime() + dt), duration };
}

let galleryEls = [];
let galleryIndex = -1;

const IMG_ZOOM_MIN = 1,
  IMG_ZOOM_MAX = 6,
  IMG_ZOOM_STEP = 0.0015;
let imgZoom = 1,
  imgPanX = 0,
  imgPanY = 0;
let imgPanning = false,
  imgPanStartX = 0,
  imgPanStartY = 0,
  imgDragMoved = false;

function applyImgTransform() {
  const img = document.getElementById('img-modal-src');
  img.style.transform = `translate(${imgPanX}px, ${imgPanY}px) scale(${imgZoom})`;
  img.classList.toggle('zoomed', imgZoom > 1);
  const lvl = document.getElementById('img-zoom-level');
  if (lvl) lvl.textContent = Math.round(imgZoom * 100) + '%';
}

function clampImgPan() {
  const img = document.getElementById('img-modal-src');
  const rect = img.getBoundingClientRect();
  const maxX = Math.max(0, (rect.width - window.innerWidth) / 2 + 60);
  const maxY = Math.max(0, (rect.height - window.innerHeight) / 2 + 60);
  imgPanX = Math.max(-maxX, Math.min(maxX, imgPanX));
  imgPanY = Math.max(-maxY, Math.min(maxY, imgPanY));
}

function resetImageZoom() {
  imgZoom = 1;
  imgPanX = 0;
  imgPanY = 0;
  applyImgTransform();
}

// Зум к точке: pan' = q*(1-ratio) + ratio*pan, q = точка - центр экрана, ratio = newZoom/zoom.
function setImageZoom(newZoom, clientX, clientY) {
  newZoom = Math.max(IMG_ZOOM_MIN, Math.min(IMG_ZOOM_MAX, newZoom));
  if (newZoom === imgZoom) return;
  const cx = window.innerWidth / 2,
    cy = window.innerHeight / 2;
  const qx = (clientX == null ? cx : clientX) - cx;
  const qy = (clientY == null ? cy : clientY) - cy;
  const ratio = newZoom / imgZoom;
  imgPanX = qx * (1 - ratio) + ratio * imgPanX;
  imgPanY = qy * (1 - ratio) + ratio * imgPanY;
  imgZoom = newZoom;
  if (imgZoom === 1) {
    imgPanX = 0;
    imgPanY = 0;
  } else clampImgPan();
  applyImgTransform();
}

function zoomBy(delta) {
  setImageZoom(imgZoom + delta, null, null);
}

function getImageElSrc(el) {
  if (!el) return '';
  if (el.dataset.image) return el.dataset.image;
  if (el.tagName === 'IMG') return el.getAttribute('src') || '';
  const img = el.querySelector('img');
  return img ? img.getAttribute('src') || '' : '';
}

function openImageModal(src, el, container = byId('dynamic-content')) {
  const modal = document.getElementById('img-modal');
  galleryEls = Array.from(container.querySelectorAll('[data-image]'));
  galleryIndex = -1;
  if (el) galleryIndex = galleryEls.indexOf(el);
  if (galleryIndex < 0) galleryIndex = galleryEls.findIndex((e) => getImageElSrc(e) === mediaHref(src));
  showGalleryImage(src);
  modal.classList.add('active');
  if (!modal.open) modal.showModal();
}

function showGalleryImage(src) {
  document.getElementById('img-modal-src').src = mediaHref(src);
  document.getElementById('img-modal-src').alt =
    (galleryEls[galleryIndex] && galleryEls[galleryIndex].dataset.caption) || '';
  resetImageZoom();
  const multiple = galleryEls.length > 1;
  const caption = document.getElementById('img-modal-caption');
  caption.textContent = (galleryEls[galleryIndex] && galleryEls[galleryIndex].dataset.caption) || '';
  caption.hidden = !caption.textContent;
  const counter = document.getElementById('img-modal-counter');
  document.getElementById('img-nav-prev').hidden = !multiple;
  document.getElementById('img-nav-next').hidden = !multiple;
  if (multiple && galleryIndex >= 0) {
    counter.textContent = `${galleryIndex + 1} / ${galleryEls.length}`;
    counter.hidden = false;
  } else {
    counter.hidden = true;
  }
}

function navigateImage(delta) {
  if (galleryIndex < 0 || galleryEls.length < 2) return;
  galleryIndex = (galleryIndex + delta + galleryEls.length) % galleryEls.length;
  showGalleryImage(getImageElSrc(galleryEls[galleryIndex]));
}

function closeImageModal() {
  document.getElementById('img-modal').classList.remove('active');
  document.getElementById('img-modal').close();
  resetImageZoom();
}

document.addEventListener('keydown', (e) => {
  const modal = document.getElementById('img-modal');
  if (!modal.classList.contains('active')) return;
  if (e.key === 'ArrowRight') {
    e.preventDefault();
    navigateImage(1);
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault();
    navigateImage(-1);
  } else if (e.key === 'Escape') {
    e.preventDefault();
    closeImageModal();
  } else if (e.key === '+' || e.key === '=') {
    e.preventDefault();
    zoomBy(0.5);
  } else if (e.key === '-' || e.key === '_') {
    e.preventDefault();
    zoomBy(-0.5);
  } else if (e.key === '0') {
    e.preventDefault();
    resetImageZoom();
  }
});
document.getElementById('img-modal').addEventListener(
  'wheel',
  (e) => {
    e.preventDefault();
    const factor = Math.exp(-e.deltaY * IMG_ZOOM_STEP);
    setImageZoom(imgZoom * factor, e.clientX, e.clientY);
  },
  { passive: false },
);

(function setupImageZoomInteractions() {
  const imgEl = document.getElementById('img-modal-src');
  let downX = 0,
    downY = 0;
  imgEl.addEventListener('pointerdown', (e) => {
    downX = e.clientX;
    downY = e.clientY;
    imgDragMoved = false;
    if (imgZoom <= 1) return;
    e.preventDefault();
    imgPanning = true;
    imgPanStartX = e.clientX - imgPanX;
    imgPanStartY = e.clientY - imgPanY;
    imgEl.classList.add('panning');
    imgEl.setPointerCapture(e.pointerId);
  });
  imgEl.addEventListener('pointermove', (e) => {
    if (!imgPanning) return;
    imgPanX = e.clientX - imgPanStartX;
    imgPanY = e.clientY - imgPanStartY;
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 4) imgDragMoved = true;
    clampImgPan();
    applyImgTransform();
  });
  const endPan = (e) => {
    if (!imgPanning) return;
    imgPanning = false;
    imgEl.classList.remove('panning');
    try {
      imgEl.releasePointerCapture(e.pointerId);
    } catch (_) {}
  };
  imgEl.addEventListener('pointerup', endPan);
  imgEl.addEventListener('pointercancel', endPan);
  imgEl.addEventListener('click', (e) => {
    e.stopPropagation();
    if (imgDragMoved) {
      imgDragMoved = false;
      return;
    }
    if (imgZoom > 1) resetImageZoom();
    else setImageZoom(2, e.clientX, e.clientY);
  });
})();

const DEMO_RATE_KEY = 'ventgr_demo_rate';
const DEMO_RATES = [0.5, 0.75, 1, 1.25, 1.5, 2];
let demoRate = 1;
try {
  const saved = parseFloat(localStorage.getItem(DEMO_RATE_KEY));
  if (DEMO_RATES.includes(saved)) demoRate = saved;
} catch (e) {}

let demoPlayer = null;
let demoOsdTimer = 0;
// Двойной щелчок по записи в карточке: первый открывает плеер, второй не должен тут же поставить паузу или закрыть его.
const demoJustOpened = () => performance.now() - demoPlayer.openedAt < 350;

function openDemoPlayer(fig) {
  const video = fig && fig.querySelector('video[data-demo-src]');
  if (!video || demoPlayer) return;
  const modal = document.getElementById('demo-player');
  fig.dataset.started = '1';
  delete fig.dataset.scrollPaused;

  const card = fig.closest('[id]');
  const heading = card && card.querySelector('h1, h2, h3, h4, h5, h6');
  const caption = heading && heading.nextElementSibling;
  const box = fig.closest('.demo-tabbed');
  const badge =
    (box && box.querySelector('.demo-tab[aria-selected="true"]')) || fig.querySelector('.demo-badge');
  document.getElementById('demo-player-title').textContent = heading ? heading.textContent.trim() : '';
  document.getElementById('demo-player-subtitle').textContent = badge
    ? badge.textContent.trim()
    : caption && caption.matches('p.text-pgr-link')
      ? caption.textContent.trim()
      : '';

  const abort = new AbortController();
  const fitAspect = () => {
    if (video.videoWidth && video.videoHeight)
      modal.style.setProperty('--demo-ar', (video.videoWidth / video.videoHeight).toFixed(4));
  };
  fitAspect();
  video.addEventListener('loadedmetadata', fitAspect, { signal: abort.signal });

  // В плеер переезжает тот же элемент: запись не качается заново и идёт дальше с того же кадра.
  fig.style.height = fig.offsetHeight + 'px';
  document.getElementById('demo-player-stage').prepend(video);

  demoPlayer = { fig, video, abort, returnFocus: document.activeElement, openedAt: performance.now() };
  demoPlayer.ctl = bindDemoControls(video, document.getElementById('demo-player-frame'), {
    signal: abort.signal,
  });
  video.playbackRate = demoRate;
  renderDemoRate();

  modal.classList.add('active');
  if (!modal.open) modal.showModal();
  modal.setAttribute('aria-hidden', 'false');
  document.getElementById('demo-player-shell').focus({ preventScroll: true });
  if (video.ended) video.currentTime = 0;
  const started = video.play();
  if (started && started.catch) started.catch(() => {});
}

function closeDemoPlayer() {
  if (!demoPlayer) return;
  const { fig, video, abort, returnFocus } = demoPlayer;
  demoPlayer = null;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  closeDemoRateMenu();
  abort.abort();
  video.pause();
  video.playbackRate = 1;
  fig.insertBefore(video, fig.querySelector('.demo-bar'));
  fig.style.height = '';
  const modal = document.getElementById('demo-player');
  modal.classList.remove('active');
  modal.close();
  modal.setAttribute('aria-hidden', 'true');
  document
    .getElementById('demo-player-frame')
    .classList.remove('is-playing', 'is-ended', 'is-waiting', 'is-dragging');
  modal.querySelector('.demo-seek').classList.remove('dragging');
  document.getElementById('demo-player-osd').classList.remove('show');
  if (returnFocus && returnFocus.isConnected) returnFocus.focus({ preventScroll: true });
}

function onDemoVideoClick(video) {
  if (!demoPlayer) openDemoPlayer(video.closest('.demo-inline'));
  else if (demoPlayer.video === video && !demoJustOpened()) demoPlayer.ctl.toggle();
}

function onDemoVideoDblClick(video) {
  if (demoPlayer && demoPlayer.video === video && !demoJustOpened()) toggleDemoFullscreen();
}

function renderDemoRate() {
  document.getElementById('demo-rate-btn').textContent = String(demoRate).replace('.', ',') + '×';
  document.querySelectorAll('#demo-rate [data-rate]').forEach((b) => {
    b.setAttribute('aria-checked', String(Number(b.dataset.rate) === demoRate));
  });
}

function setDemoRate(rate) {
  demoRate = rate;
  try {
    localStorage.setItem(DEMO_RATE_KEY, String(rate));
  } catch (e) {}
  if (demoPlayer) demoPlayer.video.playbackRate = rate;
  renderDemoRate();
  closeDemoRateMenu();
}

function toggleDemoRateMenu() {
  const open = document.getElementById('demo-rate').classList.toggle('open');
  document.getElementById('demo-rate-btn').setAttribute('aria-expanded', String(open));
}

function closeDemoRateMenu() {
  const wrap = document.getElementById('demo-rate');
  if (!wrap.classList.contains('open')) return false;
  wrap.classList.remove('open');
  document.getElementById('demo-rate-btn').setAttribute('aria-expanded', 'false');
  return true;
}

function toggleDemoFullscreen() {
  if (!demoPlayer) return;
  const frame = document.getElementById('demo-player-frame');
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else if (frame.requestFullscreen) frame.requestFullscreen().catch(() => {});
  // iPhone не разворачивает на весь экран ничего, кроме самого видео.
  else if (demoPlayer.video.webkitEnterFullscreen) demoPlayer.video.webkitEnterFullscreen();
}

function showDemoOsd(text) {
  const osd = document.getElementById('demo-player-osd');
  osd.textContent = text;
  osd.classList.add('show');
  clearTimeout(demoOsdTimer);
  demoOsdTimer = setTimeout(() => osd.classList.remove('show'), 700);
}

function trapDemoFocus(e) {
  const shell = document.getElementById('demo-player-shell');
  const scope =
    document.fullscreenElement && shell.contains(document.fullscreenElement)
      ? document.fullscreenElement
      : shell;
  const items = Array.from(scope.querySelectorAll('button, [tabindex="0"]')).filter(
    (el) => el.offsetParent !== null,
  );
  if (!items.length) return;
  const first = items[0],
    last = items[items.length - 1];
  const active = document.activeElement;
  if (e.shiftKey && (active === first || active === shell || !scope.contains(active))) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || !scope.contains(active))) {
    e.preventDefault();
    first.focus();
  }
}

document.addEventListener('keydown', (e) => {
  if (!demoPlayer || e.ctrlKey || e.metaKey || e.altKey) return;
  const { ctl } = demoPlayer;
  // e.code, а не e.key: в русской раскладке F — это «а».
  switch (e.code) {
    case 'Escape':
      if (!closeDemoRateMenu()) closeDemoPlayer();
      break;
    case 'Space':
      if (e.target instanceof Element && e.target.closest('button')) return;
      ctl.toggle();
      break;
    case 'ArrowLeft':
      ctl.seekBy(-5);
      showDemoOsd('−5 с');
      break;
    case 'ArrowRight':
      ctl.seekBy(5);
      showDemoOsd('+5 с');
      break;
    case 'Home':
      ctl.seekTo(0);
      break;
    case 'End':
      ctl.seekTo(ctl.duration());
      break;
    case 'KeyF':
      toggleDemoFullscreen();
      break;
    case 'Tab':
      trapDemoFocus(e);
      return;
    default:
      return;
  }
  e.preventDefault();
});

document.addEventListener('fullscreenchange', () => {
  const btn = document.getElementById('demo-player-fs');
  const on = document.fullscreenElement === document.getElementById('demo-player-frame');
  const label = on ? 'Выйти из полноэкранного режима' : 'Во весь экран';
  btn.innerHTML = on ? DEMO_ICONS.exitFullscreen : DEMO_ICONS.fullscreen;
  btn.title = `${label} (F)`;
  btn.setAttribute('aria-label', label);
});

(function setupDemoPlayer() {
  const modal = document.getElementById('demo-player');
  const shell = document.getElementById('demo-player-shell');
  modal.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#demo-rate')) closeDemoRateMenu();
  });
  modal.addEventListener('click', (e) => {
    if (e.target === modal && demoPlayer && !demoJustOpened()) closeDemoPlayer();
  });
  // Кнопка, получив фокус от мыши, перехватывала бы пробел, и вместо паузы нажималась бы снова.
  shell.addEventListener('mousedown', (e) => {
    if (e.target.closest('button')) e.preventDefault();
  });
  if (
    !document.getElementById('demo-player-frame').requestFullscreen &&
    !('webkitEnterFullscreen' in HTMLVideoElement.prototype)
  ) {
    document.getElementById('demo-player-fs').hidden = true;
  }
  renderDemoRate();
})();

let inlineDemoBindings = [];
function openImage(src, container = byId('dynamic-content')) {
  const el = Array.from(container.querySelectorAll('[data-image]')).find((el) => el.dataset.image === src);
  openImageModal(src, el, container);
}
function releaseInlineDemos() {
  inlineDemoObserver?.disconnect();
  for (const entry of inlineDemoBindings) {
    entry.abort.abort();
    entry.video.pause();
  }
  inlineDemoBindings = [];
}
function renderShotGrid(shots, inStep = false) {
  if (!shots.length) return '';
  const collapsed = shots.length > 3;
  let html = '<div class="shot-grid' + (inStep ? ' step-shots' : '') +
    (shots.length === 1 ? ' shot-grid-single' : '') + '">';
  shots.forEach((shot, i) => {
    html +=
      '<button type="button" class="shot-tile text-left' +
      (collapsed && i >= 3 ? ' is-hidden' : '') +
      '" data-image="' +
      escapeHtml(shot.src) +
      '" data-caption="' +
      escapeHtml(shot.caption) +
      '"><img src="' +
      escapeHtml(mediaHref(shot.preview_src || shot.src)) +
      '" loading="lazy"' +
      ' alt="' +
      escapeHtml(shot.caption) +
      '">' +
      (shot.caption ? '<span class="shot-cap">' + escapeHtml(shot.caption) + '</span>' : '') +
      '</button>';
  });
  html += '</div>';
  if (collapsed)
    html +=
      '<button type="button" class="shot-more" data-more="Ещё ' +
      (shots.length - 3) +
      '" data-shot-more>Ещё ' +
      (shots.length - 3) +
      '</button>';
  return html;
}
function toggleShotGrid(btn) {
  const grid = btn.previousElementSibling,
    tiles = Array.from(grid.children),
    expand = tiles.some((t) => t.classList.contains('is-hidden'));
  tiles.forEach((t, i) => t.classList.toggle('is-hidden', !expand && i >= 3));
  btn.textContent = expand ? 'Свернуть' : btn.dataset.more;
  if (!expand) grid.scrollIntoView({ block: 'nearest' });
}
function renderDemoInline(d) {
  const src = escapeHtml(d.src),
    url = escapeHtml(mediaHref(d.src));
  if (d.src.endsWith('.gif'))
    return (
      '<figure class="mt-5 mb-0 rounded-lg border border-pgr-border demo-inline"><img src="' +
      escapeHtml(mediaHref(d.poster || d.src)) +
      '" data-demo-src="' +
      src +
      '" data-demo-poster="' +
      escapeHtml(d.poster || '') +
      '" data-image="' +
      src +
      '" data-caption="' +
      escapeHtml(d.caption) +
      '" alt="' +
      escapeHtml(d.caption) +
      '"><div class="demo-bar">' +
      demoToggleHtml() +
      (d.caption ? '<span class="demo-badge">' + escapeHtml(d.caption) + '</span>' : '') +
      '</div></figure>'
    );
  return (
    '<figure class="mt-5 mb-0 rounded-lg border border-pgr-border demo-inline demo-video">' +
    (d.caption ? '<span class="demo-badge demo-badge-top">' + escapeHtml(d.caption) + '</span>' : '') +
    '<video data-demo-src="' +
    src +
    '" src="' +
    url +
    '#t=0.001"' +
    (d.poster ? ' poster="' + escapeHtml(mediaHref(d.poster)) + '"' : '') +
    ' muted playsinline preload="metadata" disablepictureinpicture disableremoteplayback aria-label="' +
    escapeHtml(d.caption) +
    '"></video><div class="demo-bar">' +
    demoToggleHtml() +
    '<div class="demo-seek" role="slider" tabindex="0" aria-label="Перемотка" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><div class="demo-seek-track"><div class="demo-seek-buffer"></div><div class="demo-seek-fill"></div></div><div class="demo-seek-thumb"></div><div class="demo-seek-tip"></div></div><span class="demo-time">0:00</span><button type="button" class="demo-icon-btn" data-video="' +
    src +
    '" data-caption="' +
    escapeHtml(d.caption) +
    '" title="Открыть в плеере" aria-label="Открыть в плеере">' +
    DEMO_ICONS.open +
    '</button></div></figure>'
  );
}
function renderDemos(demos) {
  const parts = demos.filter((d) => d.tab && !d.src.endsWith('.gif'));
  if (parts.length < 2) return demos.map(renderDemoInline).join('');
  return (
    '<div class="demo-tabbed"><div class="demo-tabs" role="tablist" aria-label="Части ролика">' +
    parts
      .map(
        (d, i) =>
          '<button type="button" role="tab" class="demo-tab" aria-selected="' +
          (i === 0) +
          '" tabindex="' +
          (i === 0 ? '0' : '-1') +
          '" data-src="' +
          escapeHtml(d.src) +
          '" data-caption="' +
          escapeHtml(d.caption || '') +
          '" data-poster="' +
          escapeHtml(d.poster || '') +
          '" data-demo-part>' +
          escapeHtml(d.tab) +
          '</button>',
      )
      .join('') +
    '</div>' +
    renderDemoInline(parts[0]) +
    '</div>' +
    demos
      .filter((d) => !parts.includes(d))
      .map(renderDemoInline)
      .join('')
  );
}
function switchDemoPart(btn) {
  const box = btn.closest('.demo-tabbed'),
    fig = box?.querySelector('.demo-inline'),
    video = fig?.querySelector('video');
  if (!video || btn.getAttribute('aria-selected') === 'true') return;
  box.querySelectorAll('.demo-tab').forEach((b) => {
    b.setAttribute('aria-selected', String(b === btn));
    b.tabIndex = b === btn ? 0 : -1;
  });
  const caption = btn.dataset.caption || '',
    poster = btn.dataset.poster || '',
    opener = fig.querySelector('[data-video]');
  video.dataset.demoSrc = btn.dataset.src;
  video.setAttribute('aria-label', caption);
  if (poster) video.setAttribute('poster', mediaHref(poster));
  else video.removeAttribute('poster');
  if (opener) {
    opener.dataset.video = btn.dataset.src;
    opener.dataset.caption = caption;
  }
  let badge = fig.querySelector('.demo-badge-top');
  if (caption) {
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'demo-badge demo-badge-top';
      fig.insertBefore(badge, video);
    }
    badge.textContent = caption;
  } else badge?.remove();
  video.src = mediaHref(btn.dataset.src) + '#t=0.001';
  fig.dataset.started = '1';
  delete fig.dataset.scrollPaused;
  video.play()?.catch(() => {});
}
function playInlineDemo(fig) {
  const img = fig.querySelector('img[data-demo-src]');
  if (!img) return;
  const src = mediaHref(img.dataset.demoSrc),
    poster = mediaHref(img.dataset.demoPoster);
  img.src = poster || '';
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (img.isConnected) img.src = src;
    }),
  );
  img.dataset.demoPlaying = '1';
  setDemoToggle(fig.querySelector('.demo-toggle'), 'replay');
}
let inlineDemoObserver = null;
function onInlineDemoVisible(fig, visible) {
  const video = fig.querySelector('video[data-demo-src]');
  if (!video) {
    if (visible) {
      inlineDemoObserver?.unobserve(fig);
      playInlineDemo(fig);
    }
    return;
  }
  if (!visible) {
    if (!video.paused && !video.ended) {
      fig.dataset.scrollPaused = '1';
      video.pause();
    }
    return;
  }
  if (fig.dataset.scrollPaused || !fig.dataset.started) {
    delete fig.dataset.scrollPaused;
    fig.dataset.started = '1';
    video.play()?.catch(() => {});
  }
}
function armInlineDemos(container) {
  inlineDemoObserver?.disconnect();
  const figs = container.querySelectorAll('.demo-inline');
  for (const fig of figs) {
    const video = fig.querySelector('video[data-demo-src]');
    if (!video) {
      fig.querySelector('.demo-toggle').onclick = () => playInlineDemo(fig);
      continue;
    }
    if (inlineDemoBindings.some((x) => x.video === video)) continue;
    const abort = new AbortController();
    bindDemoControls(video, fig, {
      signal: abort.signal,
      keys: true,
      onUser: () => {
        fig.dataset.started = '1';
        delete fig.dataset.scrollPaused;
      },
    });
    video.addEventListener('click', () => onDemoVideoClick(video), { signal: abort.signal });
    video.addEventListener('dblclick', () => onDemoVideoDblClick(video), { signal: abort.signal });
    inlineDemoBindings.push({ video, abort });
  }
  if ('IntersectionObserver' in window) {
    inlineDemoObserver = new IntersectionObserver(
      (entries) => entries.forEach((e) => onInlineDemoVisible(e.target, e.intersectionRatio >= 0.35)),
      { threshold: [0, 0.35] },
    );
    figs.forEach((fig) => inlineDemoObserver.observe(fig));
  } else
    figs.forEach((fig) => {
      if (!fig.querySelector('video')) onInlineDemoVisible(fig, true);
    });
}
function openVideo(src, caption, fig) {
  fig ||= Array.from(document.querySelectorAll('.demo-inline')).find(
    (n) => n.querySelector('video')?.dataset.demoSrc === src,
  );
  if (fig) openDemoPlayer(fig);
}
byId('img-modal').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeImageModal();
});
byId('img-modal').addEventListener('cancel', (e) => {
  e.preventDefault();
  closeImageModal();
});
byId('img-nav-prev').onclick = (e) => {
  e.stopPropagation();
  navigateImage(-1);
};
byId('img-nav-next').onclick = (e) => {
  e.stopPropagation();
  navigateImage(1);
};
byId('img-modal').querySelector('.img-zoom-controls').onclick = (e) => e.stopPropagation();
const zoomButtons = byId('img-modal').querySelectorAll('.img-zoom-btn');
zoomButtons[0].onclick = () => zoomBy(-0.5);
zoomButtons[1].onclick = () => zoomBy(0.5);
zoomButtons[2].onclick = resetImageZoom;
byId('demo-player').querySelector('.demo-player-head .demo-icon-btn').onclick = closeDemoPlayer;
byId('demo-player').addEventListener('cancel', (e) => {
  e.preventDefault();
  if (!closeDemoRateMenu()) closeDemoPlayer();
});
byId('demo-rate-btn').onclick = toggleDemoRateMenu;
byId('demo-rate')
  .querySelectorAll('[data-rate]')
  .forEach((b) => (b.onclick = () => setDemoRate(Number(b.dataset.rate))));
byId('demo-player-fs').onclick = toggleDemoFullscreen;

let pdfExportInProgress = false;
function exportCheckboxes() {
  return Array.from(byId('pdf-export-list').querySelectorAll('.pdf-export-cb'));
}
function exportGroupHtml(section) {
  if (section.sections)
    return '<div class="pdf-export-role-title">' + escapeHtml(section.title) + '</div>' +
      section.sections.map(exportGroupHtml).join('');
  const contents = section.articles.map((a) =>
    '<label class="pdf-export-item"><input type="checkbox" class="pdf-export-cb" value="' +
    a.id + '" data-summary="' + escapeHtml(section.title + ' → ' + a.title) + '"><span>' +
    escapeHtml(a.title) + '</span></label>',
  ).join('');
  return (
    '<details class="pdf-export-group" data-section="' + section.id +
    '"><summary class="pdf-export-item">' +
    '<input type="checkbox" class="pdf-export-group-cb" aria-label="Выбрать всё: ' +
    escapeHtml(section.title) + '"><span>' + escapeHtml(section.title) + '</span>' +
    '<span class="pdf-export-count"></span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg></summary>' +
    contents + '</details>'
  );
}
function openPdfExportModal() {
  if (!appData || offline || pdfExportInProgress) return;
  const modal = byId('pdf-export-modal');
  byId('pdf-export-list').innerHTML = navigationSections().map(exportGroupHtml).join('');
  byId('pdf-export-list').scrollTop = 0;
  updatePdfExportState();
  modal.classList.add('active');
  if (!modal.open) modal.showModal();
  ensurePdfPageCounts().catch(() => {});
}
let pdfPageCounts = null,
  pdfPageCountsRun = null;
async function ensurePdfPageCounts() {
  const fingerprint = JSON.stringify(appData);
  if (pdfPageCounts?.fingerprint !== fingerprint) {
    if (pdfPageCountsRun?.fingerprint !== fingerprint) {
      const pending = { fingerprint };
      pending.promise = (async () => {
        try {
          const counts = await (await api('api/export/pages')).json();
          if (JSON.stringify(appData) === fingerprint && counts?.sections && counts?.articles)
            pdfPageCounts = { fingerprint, counts };
        } finally {
          if (pdfPageCountsRun === pending) pdfPageCountsRun = null;
        }
      })();
      pdfPageCountsRun = pending;
    }
    await pdfPageCountsRun.promise;
  }
  if (JSON.stringify(appData) !== fingerprint || pdfPageCounts?.fingerprint !== fingerprint) return;
  const counts = pdfPageCounts.counts;
  byId('pdf-export-list')
    .querySelectorAll('.pdf-export-group')
    .forEach((group) => {
      const n = counts.sections[group.dataset.section];
      if (n > 0) group.querySelector('summary .pdf-export-count').textContent = n + ' стр.';
    });
}
function closePdfExportModal() {
  if (pdfExportInProgress) return;
  byId('pdf-export-modal').classList.remove('active');
  byId('pdf-export-modal').close();
}
function updatePdfExportState() {
  const items = exportCheckboxes(),
    selected = items.filter((x) => x.checked),
    all = byId('pdf-export-selectall');
  all.checked = items.length > 0 && selected.length === items.length;
  all.indeterminate = selected.length > 0 && !all.checked;
  for (const group of byId('pdf-export-list').querySelectorAll('.pdf-export-group')) {
    const boxes = Array.from(group.querySelectorAll('.pdf-export-cb')),
      checked = boxes.filter((x) => x.checked),
      cb = group.querySelector('.pdf-export-group-cb');
    cb.checked = boxes.length > 0 && checked.length === boxes.length;
    cb.indeterminate = checked.length > 0 && !cb.checked;
    cb.disabled = !boxes.length || pdfExportInProgress;
  }
  for (const id of ['pdf-export-download-btn', 'pdf-export-word-btn', 'pdf-export-html-btn'])
    byId(id).disabled = !selected.length || pdfExportInProgress;
  const selectedIds = new Set(selected.map((cb) => cb.value));
  const selectedSection = [...sectionGroups(), ...appData.sections].find(
    (section) => section.articles.length === selected.length &&
      section.articles.every((article) => selectedIds.has(article.id)),
  );
  const hint = byId('pdf-export-hint');
  hint.textContent = pdfExportInProgress
    ? 'Идёт подготовка документа…'
    : !selected.length
      ? 'Выберите хотя бы один раздел'
      : all.checked
        ? 'Выбрано всё'
        : selectedSection
          ? selectedSection.title
          : selected.length === 1
            ? selected[0].dataset.summary
            : 'Выбрано статей: ' + selected.length;
  hint.title = hint.textContent;
}
function togglePdfExportSelectAll(cb) {
  for (const item of exportCheckboxes()) item.checked = cb.checked;
  updatePdfExportState();
}
function exportQuery() {
  const items = exportCheckboxes(),
    selected = items.filter((x) => x.checked).map((x) => x.value),
    params = new URLSearchParams();
  if (!selected.length) return null;
  if (selected.length === items.length) return params;
  const section = [...sectionGroups(), ...appData.sections].find(
    (s) => s.articles.length === selected.length && s.articles.every((a) => selected.includes(a.id)),
  );
  if (section) params.set('section', section.id);
  else params.set('articles', selected.join(','));
  return params;
}
async function downloadSelected(format, buttonId) {
  const params = exportQuery();
  if (!params || pdfExportInProgress) return;
  const modal = byId('pdf-export-modal'),
    button = byId(buttonId),
    original = button.innerHTML;
  pdfExportInProgress = true;
  updatePdfExportState();
  modal.querySelectorAll('input,button').forEach((el) => (el.disabled = true));
  button.innerHTML =
    '<span class="pdf-spinner" aria-hidden="true"></span>' +
    (format === 'word' ? 'Word' : format.toUpperCase()) +
    '…';
  let success = false;
  try {
    const response = await api('api/export/' + format + (params.size ? '?' + params : ''));
    const blob = await response.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'НИРВентГраф.' + (format === 'word' ? 'docx' : format);
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 30000);
    success = true;
  } catch (error) {
    byId('pdf-export-hint').textContent = error.message;
    byId('pdf-export-hint').title = error.message;
  } finally {
    const message = byId('pdf-export-hint').textContent;
    pdfExportInProgress = false;
    button.innerHTML = original;
    modal.querySelectorAll('input,button').forEach((el) => (el.disabled = false));
    updatePdfExportState();
    if (success) closePdfExportModal();
    else byId('pdf-export-hint').textContent = message;
  }
}
function downloadSelectedPdf() {
  return downloadSelected('pdf', 'pdf-export-download-btn');
}
function downloadSelectedDocx() {
  return downloadSelected('word', 'pdf-export-word-btn');
}
function downloadStandaloneHtml() {
  return downloadSelected('html', 'pdf-export-html-btn');
}
function exportDialog() {
  openPdfExportModal();
}
byId('pdf-export-modal').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closePdfExportModal();
});
byId('pdf-export-modal').addEventListener('cancel', (e) => {
  e.preventDefault();
  closePdfExportModal();
});
byId('pdf-export-modal').querySelector('.pdf-modal-close').onclick = closePdfExportModal;
byId('pdf-export-modal').querySelector('.pdf-modal-foot .pdf-btn-ghost').onclick = closePdfExportModal;
byId('pdf-export-selectall').onchange = (e) => togglePdfExportSelectAll(e.target);
byId('pdf-export-list').addEventListener('click', (e) => {
  if (e.target.matches('input')) e.stopPropagation();
});
byId('pdf-export-list').addEventListener('change', (e) => {
  if (e.target.matches('.pdf-export-group-cb'))
    e.target
      .closest('.pdf-export-group')
      .querySelectorAll('.pdf-export-cb')
      .forEach((cb) => (cb.checked = e.target.checked));
  updatePdfExportState();
});
byId('pdf-export-download-btn').onclick = downloadSelectedPdf;
byId('pdf-export-word-btn').onclick = downloadSelectedDocx;
byId('pdf-export-html-btn').onclick = downloadStandaloneHtml;

const DOC_CLOSE_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';

const officeViewer = (() => {
  const view = byId('pdocs-view'),
    sheets = byId('pdocs-sheets'),
    MAX_ROWS = 3000,
    NUM_COL = 46,
    COL_FLOOR = 120;
  let sheetFit = null,
    openSeq = 0;
  const message = (text) => {
    const el = document.createElement('div');
    el.className = 'pdocs-msg';
    el.textContent = text;
    return el;
  };
  async function prepareDocx(blob) {
    const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
    const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    const PAGE_FIELD = /^\s*(PAGE|NUMPAGES|SECTIONPAGES)\b/i;
    const parse = (text) => {
      const xml = new DOMParser().parseFromString(text, 'application/xml');
      if (xml.getElementsByTagName('parsererror').length) throw new Error('xml');
      return xml;
    };
    const on = (el) => !!el && !/^(0|false|off)$/.test(el.getAttributeNS(W, 'val') || '');
    const zip = await window.JSZip.loadAsync(blob);
    const doc = parse(await zip.file('word/document.xml').async('string'));
    const settings = zip.file('word/settings.xml');
    const evenOdd =
      settings && on(parse(await settings.async('string')).getElementsByTagNameNS(W, 'evenAndOddHeaders')[0]);
    const inherited = { headerReference: {}, footerReference: {} };
    for (const sect of [...doc.getElementsByTagNameNS(W, 'sectPr')]) {
      if (sect.parentNode.localName === 'sectPrChange') continue;
      const titlePg = on(sect.getElementsByTagNameNS(W, 'titlePg')[0]);
      for (const tag of ['headerReference', 'footerReference']) {
        const refs = { ...inherited[tag] };
        for (const ref of [...sect.getElementsByTagNameNS(W, tag)]) {
          refs[ref.getAttributeNS(W, 'type') || 'default'] = ref.getAttributeNS(R, 'id');
          ref.remove();
        }
        inherited[tag] = refs;
        // Ссылка без части даёт пустой колонтитул: так Word показывает титул без своего колонтитула
        const use = {
          default: refs.default,
          first: titlePg && (refs.first || 'pdocs-none'),
          even: evenOdd && refs.even,
        };
        for (const [type, id] of Object.entries(use)) {
          if (!id) continue;
          const el = doc.createElementNS(W, 'w:' + tag);
          el.setAttributeNS(W, 'w:type', type);
          el.setAttributeNS(R, 'r:id', id);
          sect.prepend(el);
        }
      }
    }
    zip.file('word/document.xml', new XMLSerializer().serializeToString(doc));
    for (const file of zip.file(/^word\/(header|footer)[^/]*\.xml$/)) {
      const part = parse(await file.async('string'));
      for (const field of part.getElementsByTagNameNS(W, 'fldSimple')) {
        if (PAGE_FIELD.test(field.getAttributeNS(W, 'instr') || '')) {
          for (const t of field.getElementsByTagNameNS(W, 't')) t.textContent = '';
        }
      }
      // Сложное поле: begin, instrText, separate, сохранённый результат, end
      let instr = null,
        blank = false;
      for (const el of part.getElementsByTagNameNS(W, '*')) {
        if (el.localName === 'fldChar') {
          const type = el.getAttributeNS(W, 'fldCharType');
          if (type === 'begin') {
            instr = '';
            blank = false;
          } else if (type === 'separate') blank = PAGE_FIELD.test(instr || '');
          else if (type === 'end') {
            instr = null;
            blank = false;
          }
        } else if (el.localName === 'instrText' && instr !== null) {
          instr += el.textContent;
        } else if (el.localName === 't' && blank) {
          el.textContent = '';
        }
      }
      zip.file(file.name, new XMLSerializer().serializeToString(part));
    }
    return zip.generateAsync({ type: 'blob' });
  }

  function loadXlsx() {
    return Promise.resolve(window.XLSX);
  }

  // Ширина в файле задана в символах; Excel считает символ в 7px, SheetJS в wpx — в 6, и даты в узких столбцах рвутся
  function colWidth(info) {
    if (info && info.width) return Math.round(info.width * 7 + 5);
    if (info && info.wpx) return info.wpx;
    return 64;
  }

  // Ширины столбцов берутся из файла. Если лист шире окна, ужимаются только столбцы шире COL_FLOOR,
  // и не уже него; не хватило и этого — таблица прокручивается вбок
  function sheetTable(XLSX, ws) {
    if (!ws || !ws['!ref']) return [message('Лист пуст.')];
    const range = XLSX.utils.decode_range(ws['!ref']);
    const colInfo = ws['!cols'] || [],
      rowInfo = ws['!rows'] || [];
    const lastRow = Math.min(range.e.r, range.s.r + MAX_ROWS - 1);
    const rowShown = (r) => !(rowInfo[r] && rowInfo[r].hidden);
    const cols = [];
    for (let c = range.s.c; c <= range.e.c; c++) if (!(colInfo[c] && colInfo[c].hidden)) cols.push(c);

    const spans = new Map(),
      covered = new Set();
    for (const m of ws['!merges'] || []) {
      let rs = 0,
        cs = 0;
      for (let r = m.s.r; r <= Math.min(m.e.r, lastRow); r++) if (rowShown(r)) rs++;
      for (const c of cols) if (c >= m.s.c && c <= m.e.c) cs++;
      spans.set(m.s.r + ':' + m.s.c, [rs, cs]);
      for (let r = m.s.r; r <= m.e.r; r++) {
        for (let c = m.s.c; c <= m.e.c; c++) if (r !== m.s.r || c !== m.s.c) covered.add(r + ':' + c);
      }
    }

    const table = document.createElement('table');
    table.className = 'pdocs-table';
    const colgroup = document.createElement('colgroup');
    const numCol = document.createElement('col');
    numCol.style.width = NUM_COL + 'px';
    const colEls = cols.map(() => document.createElement('col'));
    colgroup.append(numCol, ...colEls);
    table.append(colgroup);

    const head = table.createTHead().insertRow();
    head.append(document.createElement('th'));
    for (const c of cols) {
      const th = document.createElement('th');
      th.textContent = XLSX.utils.encode_col(c);
      head.append(th);
    }

    const tbody = table.createTBody();
    for (let r = range.s.r; r <= lastRow; r++) {
      if (!rowShown(r)) continue;
      const tr = tbody.insertRow();
      const num = document.createElement('th');
      num.textContent = r + 1;
      tr.append(num);
      for (const c of cols) {
        if (covered.has(r + ':' + c)) continue;
        const td = tr.insertCell();
        const span = spans.get(r + ':' + c);
        if (span) {
          td.rowSpan = Math.max(1, span[0]);
          td.colSpan = Math.max(1, span[1]);
        }
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        if (!cell) continue;
        const text = cell.w != null ? cell.w : cell.v != null ? String(cell.v) : '';
        const target = cell.l && cell.l.Target;
        let content = td;
        if (td.rowSpan > 1) {
          content = document.createElement('div');
          content.className = 'pdocs-stick';
          td.append(content);
        }
        if (target && /^https?:\/\//i.test(target)) {
          const a = document.createElement('a');
          a.href = target;
          a.target = '_blank';
          a.rel = 'noopener';
          a.textContent = text || target;
          content.append(a);
        } else {
          content.append(text);
        }
        if (cell.t === 'n') td.className = 'is-num';
        if (cell.s && cell.s.patternType === 'solid' && cell.s.fgColor && cell.s.fgColor.rgb)
          td.style.background = '#' + cell.s.fgColor.rgb.slice(-6);
      }
    }

    const widths = cols.map((c) => colWidth(colInfo[c]));
    const floors = widths.map((w) => Math.min(w, COL_FLOOR));
    const fit = () => {
      const room = view.clientWidth - NUM_COL - 4;
      let k = 1;
      for (let pass = 0; pass < 4; pass++) {
        let fixed = 0,
          flex = 0;
        widths.forEach((w, j) => {
          if (w * k <= floors[j]) fixed += floors[j];
          else flex += w;
        });
        if (!flex) break;
        k = Math.max(0, Math.min(1, (room - fixed) / flex));
      }
      let total = NUM_COL;
      colEls.forEach((col, j) => {
        const w = Math.max(floors[j], Math.floor(widths[j] * k));
        col.style.width = w + 'px';
        total += w;
      });
      table.style.width = total + 'px';
    };
    fit();
    if (sheetFit) sheetFit.disconnect();
    sheetFit = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
    sheetFit?.observe(view);

    const nodes = [table];
    if (range.e.r > lastRow)
      nodes.push(message('Показаны первые ' + MAX_ROWS + ' строк листа, весь лист есть в скачанном файле.'));
    return nodes;
  }

  async function renderWorkbook(blob, seq) {
    const XLSX = await loadXlsx();
    // cellStyles нужен ради ширин столбцов и скрытых строк
    const wb = XLSX.read(await blob.arrayBuffer(), { type: 'array', cellStyles: true });
    if (seq !== openSeq) return;
    const meta = (wb.Workbook && wb.Workbook.Sheets) || [];
    const visible = wb.SheetNames.filter((name, i) => !(meta[i] && meta[i].Hidden));
    const names = visible.length ? visible : wb.SheetNames;
    const tabs = names.map((name) => {
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'pdocs-sheet';
      tab.setAttribute('role', 'tab');
      tab.textContent = name;
      tab.addEventListener('click', () => show(name));
      return tab;
    });
    const show = (name) => {
      tabs.forEach((tab) => tab.setAttribute('aria-selected', String(tab.textContent === name)));
      view.replaceChildren(...sheetTable(XLSX, wb.Sheets[name]));
      view.scrollTo(0, 0);
    };
    sheets.replaceChildren(...tabs);
    sheets.hidden = names.length < 2;
    show(names[0]);
  }

  return {
    clear() {
      openSeq++;
      sheetFit?.disconnect();
      sheetFit = null;
      sheets.replaceChildren();
      sheets.hidden = true;
    },
    async show(blob, suffix) {
      const seq = ++openSeq;
      if (suffix === 'xlsx') {
        await renderWorkbook(blob, seq);
        return;
      }
      const box = document.createElement('div');
      let data = blob;
      try {
        data = await prepareDocx(blob);
      } catch {}
      if (seq !== openSeq) return;
      await window.docx.renderAsync(data, box, null, {
        ignoreLastRenderedPageBreak: true,
        renderAltChunks: false,
        useBase64URL: true,
      });
      box.querySelectorAll('section.docx').forEach((page) => {
        if (!page.querySelector('article')?.childElementCount) page.remove();
      });
      for (const link of box.querySelectorAll('a[href]')) {
        if (!/^(https?:|mailto:|#)/i.test(link.getAttribute('href'))) link.removeAttribute('href');
        else {
          link.target = '_blank';
          link.rel = 'noopener';
        }
      }
      if (seq === openSeq) view.replaceChildren(box);
    },
  };
})();
let libraryData = null,
  libraryLastFocus = null;
let libraryReturnHash = '#home',
  libraryCurrent = '',
  librarySelected = new Set(),
  libraryAnchor = -1,
  libraryBusy = false;
const LIBRARY_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M6 2.75h8l4.25 4.25v14.25H6z"/><path d="M14 2.75V7h4.25"/></svg>';
function libraryRows() {
  return Array.from(byId('pdocs-list').querySelectorAll('[data-library-id]'));
}
function librarySelection() {
  const rows = libraryRows(),
    n = librarySelected.size,
    all = byId('pdocs-all'),
    get = byId('pdocs-get');
  for (const row of rows) {
    row.querySelector('input').checked = librarySelected.has(row.dataset.libraryId);
    row.classList.toggle('is-current', row.dataset.libraryId === libraryCurrent);
    if (row.dataset.libraryId === libraryCurrent) row.setAttribute('aria-current', 'true');
    else row.removeAttribute('aria-current');
  }
  all.checked = !!n && n === rows.length;
  all.indeterminate = !!n && n < rows.length;
  all.disabled = !rows.length;
  const shown = libraryCurrent && (innerWidth > 900 || byId('pdocs-window').classList.contains('is-viewing'));
  get.hidden = !n && !shown;
  get.classList.toggle('pdocs-accent', n > 0);
  get.disabled = libraryBusy;
  get.title = n > 1 ? 'Отмеченные документы скачаются одним архивом' : '';
  if (!libraryBusy) get.textContent = n ? 'Скачать (' + n + ')' : 'Скачать';
}
function toggleLibraryRow(row, range) {
  const rows = libraryRows(),
    at = rows.indexOf(row),
    on = !librarySelected.has(row.dataset.libraryId);
  const from = range && libraryAnchor >= 0 ? Math.min(libraryAnchor, at) : at,
    to = range && libraryAnchor >= 0 ? Math.max(libraryAnchor, at) : at;
  for (let i = from; i <= to; i++)
    on ? librarySelected.add(rows[i].dataset.libraryId) : librarySelected.delete(rows[i].dataset.libraryId);
  libraryAnchor = at;
  librarySelection();
}
function renderLibraryList() {
  const docs = array((libraryData || appData).documents),
    view = byId('pdocs-views'),
    names = [...new Set(docs.flatMap((d) => Object.keys(d.groups || {})))];
  let selected = libraryGrouping;
  if (!names.includes(selected)) selected = '';
  libraryGrouping = selected;
  view.hidden = !names.length;
  view.innerHTML = ['', ...names]
    .map(
      (name) =>
        '<button type="button" data-library-group="' +
        escapeHtml(name) +
        '" aria-pressed="' +
        (name === selected) +
        '">' +
        escapeHtml(name || 'Категории') +
        '</button>',
    )
    .join('');
  const categoryOf = (d) => (selected ? d.groups?.[selected] || d.category : d.category),
    categories = [...new Set(docs.map(categoryOf))];
  byId('pdocs-list').innerHTML = categories
    .map(
      (category) =>
        '<div class="pdocs-group"><span>' +
        escapeHtml(category) +
        '</span></div>' +
        docs
          .filter((d) => categoryOf(d) === category)
          .map(
            (d) =>
              '<div class="pdocs-row' +
              (d.archived ? ' is-old' : '') +
              '" data-library-id="' +
              d.id +
              '" tabindex="0" title="' +
              escapeHtml(d.title) +
              '"><span class="pdocs-check"><input type="checkbox" tabindex="-1" aria-label="Выбрать: ' +
              escapeHtml(d.title) +
              '"></span>' +
              LIBRARY_ICON +
              '<span><span class="pdocs-name">' +
              escapeHtml(d.title) +
              '</span><span class="pdocs-meta"><b>' +
              escapeHtml(d.src.split('.').pop().toUpperCase()) +
              '</b></span></span></div>',
          )
          .join(''),
    )
    .join('');
  librarySelection();
}
let libraryGrouping = '';
try {
  libraryGrouping = localStorage.getItem('ventgr-library-group') || '';
} catch {}
byId('pdocs-views').addEventListener('click', (e) => {
  const button = e.target.closest('[data-library-group]');
  if (!button) return;
  libraryGrouping = button.dataset.libraryGroup;
  try {
    localStorage.setItem('ventgr-library-group', libraryGrouping);
  } catch {}
  renderLibraryList();
});
function closeLibrary(restore = true, clear = false) {
  byId('pdocs').hidden = true;
  byId('pdocs').close();
  if (clear) {
    officeViewer.clear();
    byId('pdocs-view').replaceChildren();
    libraryCurrent = '';
    librarySelected.clear();
    byId('pdocs-list').replaceChildren();
    byId('pdocs-doc').textContent = '';
    byId('pdocs-bar').hidden = true;
    libraryData = null;
  }
  libraryLastFocus?.focus?.();
  if (restore && location.hash.startsWith('#@library')) location.hash = libraryReturnHash;
}
function openLibrary(id, data = appData) {
  if (!data) return;
  const d = byId('pdocs');
  if (!d.open) {
    libraryLastFocus = document.activeElement;
    if (libraryData !== data) {
      officeViewer.clear();
      libraryCurrent = '';
      librarySelected.clear();
      libraryAnchor = -1;
      byId('pdocs-window').classList.remove('is-viewing');
      byId('pdocs-view').replaceChildren();
      byId('pdocs-doc').textContent = '';
      byId('pdocs-bar').hidden = true;
      libraryData = data;
      renderLibraryList();
    }
    d.hidden = false;
    d.showModal();
  }
  if (id) previewDocument(id);
}
async function previewDocument(id) {
  const data = libraryData || appData,
    item = data?.documents.find((d) => d.id === id);
  if (!item) return;
  if (!byId('pdocs').open) openLibrary(null, data);
  if (libraryCurrent === id && innerWidth > 900) {
    officeViewer.clear();
    libraryCurrent = '';
    byId('pdocs-view').replaceChildren();
    byId('pdocs-bar').hidden = true;
    librarySelection();
    return;
  }
  officeViewer.clear();
  libraryCurrent = id;
  byId('pdocs-doc').textContent = item.title;
  byId('pdocs-bar').hidden = false;
  byId('pdocs-window').classList.add('is-viewing');
  const suffix = item.src.split('.').pop();
  if (['docx', 'xlsx'].includes(suffix)) {
    const view = byId('pdocs-view');
    view.replaceChildren();
    const message = document.createElement('div');
    message.className = 'pdocs-msg';
    message.textContent = 'Загрузка…';
    view.append(message);
    librarySelection();
    try {
      const response = offline
        ? {
            blob: async () => {
              const uri = mediaHref(item.src),
                raw = atob(uri.split(',')[1]);
              return new Blob([Uint8Array.from(raw, (ch) => ch.charCodeAt(0))]);
            },
          }
        : await api(
            data !== appData && sessionContext.editor
              ? 'api/editor/file?src=' + encodeURIComponent(item.src)
              : 'api/documents/' + id + '/download',
          );
      const blob = await response.blob();
      if (libraryCurrent !== id || libraryData !== data) return;
      await officeViewer.show(blob, suffix);
    } catch (error) {
      if (libraryCurrent === id) {
        message.textContent = 'Не удалось показать документ, его можно скачать.';
        view.replaceChildren(message);
      }
    }
    return;
  }
  const frame = document.createElement('iframe');
  frame.title = item.title;
  frame.id = 'document-frame';
  frame.setAttribute('sandbox', 'allow-same-origin allow-downloads');
  if (suffix === 'pdf') frame.removeAttribute('sandbox');
  if (offline) {
    if (offline.previews[id]) frame.srcdoc = offline.previews[id];
    else frame.src = mediaHref(item.src);
  } else
    frame.src =
      data !== appData && sessionContext.editor
        ? 'api/editor/file?preview=true&src=' + encodeURIComponent(item.src)
        : 'api/documents/' + id + '/preview';
  byId('pdocs-view').replaceChildren(frame);
  librarySelection();
  byId('pdocs-view').focus();
}
byId('pdocs-close').onclick = () => closeLibrary();
byId('pdocs').addEventListener('cancel', (e) => {
  e.preventDefault();
  if (innerWidth <= 900 && byId('pdocs-window').classList.contains('is-viewing')) {
    byId('pdocs-window').classList.remove('is-viewing');
    librarySelection();
  } else closeLibrary();
});
byId('pdocs').addEventListener('click', (e) => {
  if (e.target === e.currentTarget) closeLibrary();
});
byId('pdocs-back').onclick = () => {
  byId('pdocs-window').classList.remove('is-viewing');
  librarySelection();
};
byId('pdocs-all').onchange = (e) => {
  for (const d of array((libraryData || appData)?.documents))
    e.target.checked ? librarySelected.add(d.id) : librarySelected.delete(d.id);
  librarySelection();
};
byId('pdocs-list').addEventListener('click', (e) => {
  const row = e.target.closest('[data-library-id]');
  if (!row) return;
  row.focus();
  if (e.target.closest('.pdocs-check') || e.ctrlKey || e.metaKey || e.shiftKey)
    toggleLibraryRow(row, e.shiftKey);
  else previewDocument(row.dataset.libraryId);
});
byId('pdocs-list').addEventListener('keydown', (e) => {
  const row = e.target.closest('[data-library-id]');
  if (!row) return;
  const rows = libraryRows(),
    at = rows.indexOf(row);
  let next;
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyA') {
    e.preventDefault();
    for (const d of array((libraryData || appData)?.documents)) librarySelected.add(d.id);
    librarySelection();
    return;
  }
  if (e.key === 'ArrowDown') next = Math.min(rows.length - 1, at + 1);
  else if (e.key === 'ArrowUp') next = Math.max(0, at - 1);
  else if (e.key === 'Home') next = 0;
  else if (e.key === 'End') next = rows.length - 1;
  else if (e.key === ' ') {
    e.preventDefault();
    toggleLibraryRow(row, e.shiftKey);
    return;
  } else if (e.key === 'Enter') {
    e.preventDefault();
    previewDocument(row.dataset.libraryId);
    return;
  } else return;
  e.preventDefault();
  rows[next]?.focus();
});
byId('pdocs-get').onclick = async () => {
  const ids = librarySelected.size ? Array.from(librarySelected) : libraryCurrent ? [libraryCurrent] : [];
  if (!ids.length || libraryBusy) return;
  libraryBusy = true;
  byId('pdocs-get').disabled = true;
  byId('pdocs-get').textContent = ids.length > 1 ? 'Упаковка…' : 'Загрузка…';
  try {
    if (ids.length === 1) {
      const item = (libraryData || appData).documents.find((x) => x.id === ids[0]);
      if (offline) {
        const a = document.createElement('a');
        a.href = mediaHref(item.src);
        a.download = item.title + '.' + item.src.split('.').pop();
        a.click();
      } else
        await downloadFile(
          libraryData !== appData && sessionContext.editor
            ? 'api/editor/file?src=' + encodeURIComponent(item.src)
            : 'api/documents/' + item.id + '/download',
          item.title + '.' + item.src.split('.').pop(),
        );
    } else if (offline) {
      for (const id of ids) {
        const item = (libraryData || appData).documents.find((x) => x.id === id),
          a = document.createElement('a');
        a.href = mediaHref(item.src);
        a.download = item.title + '.' + item.src.split('.').pop();
        a.click();
      }
    } else if (libraryData !== appData && sessionContext.editor) {
      const sources = ids.map((id) => libraryData.documents.find((d) => d.id === id).src);
      await downloadFile(
        'api/editor/documents.zip?files=' + encodeURIComponent(sources.join(',')),
        'Документы.zip',
      );
    } else await downloadFile('api/documents.zip?ids=' + encodeURIComponent(ids.join(',')), 'Документы.zip');
  } finally {
    libraryBusy = false;
    librarySelection();
  }
};
window.addEventListener('resize', librarySelection);
window.addEventListener(
  'keydown',
  (e) => {
    if (e.ctrlKey && e.shiftKey && !e.altKey && !e.metaKey && e.code === 'KeyO') {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) {
        if (byId('pdocs').open) closeLibrary();
        else openLibrary();
      }
    }
  },
  true,
);
function openReferences(ids = null, title = '', data = appData, previewHost = null) {
  if (!location.hash.startsWith('#@references'))
    readingReturn = { hash: location.hash || '#home', scroll: byId('content-view').scrollTop, title };
  const first = array(data.references).find((r) => !ids || ids.includes(r.id)),
    directory = first?.directory ? referenceDirectories(data).find((d) => d.id === first.directory) : null,
    panelIds = directory ? directory.records.map((r) => r.id) : ids,
    panelTitle = directory?.title || title || 'Справочники',
    total = array(data.references).filter((r) => !panelIds || panelIds.includes(r.id)).length;
  const render = (query) => {
    const previous = appData;
    appData = data;
    try {
      return referencesHtml(query, panelIds);
    } finally {
      appData = previous;
    }
  };
  let d = byId('references-dialog');
  if (d) d.remove();
  d = document.createElement('dialog');
  d.id = 'references-dialog';
  d.className = 'dir-panel';
  d.innerHTML =
    '<div class="dir-panel-window" tabindex="-1"><div class="dir-panel-head"><div class="dir-panel-title">' +
    escapeHtml(panelTitle) +
    '</div><a class="pdocs-link" href="#@references' +
    (directory ? '/' + directory.id : ids?.length ? '/' + ids[0] : '') +
    '">Открыть</a><button type="button" class="demo-icon-btn" data-close title="Закрыть (Esc)" aria-label="Закрыть">' +
    DOC_CLOSE_SVG +
    '</button></div><div class="dir-panel-body">' +
    referenceSummary(panelTitle, total, true) +
    referenceSearchInput('panel-reference-search') +
    '<div id="panel-reference-results">' +
    render('') +
    '</div></div></div>';
  document.body.append(d);
  d.querySelector('[data-close]').onclick = () => d.close();
  d.addEventListener('click', (e) => {
    if (e.target === d) d.close();
    if (e.target.closest('a.doc-link') && !previewHost) d.close();
  });
  d.showModal();
  byId('panel-reference-search').oninput = (e) =>
    (byId('panel-reference-results').innerHTML = render(e.target.value));
  d.querySelector('a').onclick = (e) => {
    d.close();
    if (previewHost) {
      e.preventDefault();
      const target = ids?.[0] && previewHost.querySelector('[id="' + ids[0] + '"]');
      target?.scrollIntoView({ block: 'start' });
    }
  };
}

function renderRoute() {
  const next = location.hash.startsWith('#@library'),
    previous = activeRoute;
  if (next && !byId('pdocs').open && !previous.startsWith('@library'))
    libraryReturnHash = previous ? '#' + previous : '#home';
  if (!next && byId('pdocs').open) closeLibrary(false);
  closeDemoPlayer();
  releaseInlineDemos();
  renderContentRoute();
  armInlineDemos(byId('dynamic-content'));
  if (next) openLibrary(location.hash.split('/')[1]);
}

function tocDownloadHtml(key, section = false) {
  if (offline) return '';
  return (
    '<button type="button" class="toc-item-download" data-toc-pdf="' +
    key +
    '" data-toc-section="' +
    section +
    '" title="Скачать PDF"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></button><span class="toc-item-menu" role="button" tabindex="0" data-toc-menu title="Экспорт в PDF">⋮</span>'
  );
}
function showDownloadButton(menu) {
  document
    .querySelectorAll('.toc-item-download:not(.busy)')
    .forEach((btn) => btn.classList.remove('visible'));
  const btn = menu.parentElement.querySelector('.toc-item-download');
  if (btn && !btn.classList.contains('busy')) btn.classList.add('visible');
}
async function downloadTocPdf(button) {
  if (button.classList.contains('busy')) return;
  const original = button.innerHTML;
  button.classList.add('busy');
  button.innerHTML =
    '<span class="pdf-spinner" style="width:12px;height:12px;border-color:rgb(var(--doc-accent-rgb) / 0.4);border-top-color:var(--doc-accent)"></span>';
  try {
    const key = button.dataset.tocPdf,
      q = new URLSearchParams({ [button.dataset.tocSection === 'true' ? 'section' : 'articles']: key });
    await downloadFile('api/export/pdf?' + q, key + '.pdf');
  } finally {
    button.classList.remove('busy', 'visible');
    button.innerHTML = original;
  }
}
byId('sidebar-nav').addEventListener('click', (e) => {
  const menu = e.target.closest('[data-toc-menu]'),
    button = e.target.closest('[data-toc-pdf]');
  if (menu || button) {
    e.preventDefault();
    e.stopPropagation();
    if (menu) showDownloadButton(menu);
    else downloadTocPdf(button);
  }
});
byId('sidebar-nav').addEventListener('keydown', (e) => {
  const menu = e.target.closest('[data-toc-menu]');
  if (menu && ['Enter', ' '].includes(e.key)) {
    e.preventDefault();
    showDownloadButton(menu);
  }
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('[data-toc-menu], [data-toc-pdf]'))
    document
      .querySelectorAll('.toc-item-download:not(.busy)')
      .forEach((btn) => btn.classList.remove('visible'));
});

document.addEventListener('click', (e) => {
  const more = e.target.closest('[data-shot-more]'),
    part = e.target.closest('[data-demo-part]');
  if (more) toggleShotGrid(more);
  if (part) switchDemoPart(part);
});
document.addEventListener('keydown', (e) => {
  const tab = e.target instanceof Element ? e.target.closest('[data-demo-part]') : null;
  if (!tab || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  const tabs = Array.from(tab.closest('[role="tablist"]').querySelectorAll('[data-demo-part]'));
  let index = tabs.indexOf(tab);
  if (e.key === 'Home') index = 0;
  else if (e.key === 'End') index = tabs.length - 1;
  else index = (index + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
  e.preventDefault();
  tabs[index].focus();
  switchDemoPart(tabs[index]);
});
