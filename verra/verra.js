'use strict';

const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const keyBytes = 'BMNpNjFTBQtBupD88sRV6RhE62N+QN+tms39f8anZM70et67+AS2/yY4YErEUMujN5qqBElO8EgMpb/O/QNMtxw=';
const decode = value => Uint8Array.from(atob(value), c => c.charCodeAt(0));
let current = $('[data-version]').textContent;
let lastCheck = 0;
let pending = false;

function checkRelease(release, floor) {
  const validVersion = /^(?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){2}$/;
  if (!release || release.app !== 'verra' || release.channel !== 'stable' ||
      release.target !== 'windows-x64' || release.partBytes !== 0 ||
      typeof release.version !== 'string' || !validVersion.test(release.version) ||
      !Number.isSafeInteger(release.bytes) || release.bytes < 4096 || release.bytes > 67108864 ||
      typeof release.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(release.sha256) ||
      typeof release.notes !== 'string' || release.notes.length > 1400) {
    throw Error('Unsupported release');
  }
  const a = release.version.split('.').map(Number);
  const b = floor.split('.').map(Number);
  const i = a.findIndex((v, index) => v !== b[index]);
  if (i !== -1 && a[i] < b[i]) throw Error('Older release');
  return release;
}

async function verify(envelope, floor) {
  if (typeof envelope?.payload !== 'string' || envelope.payload.length > 16384 ||
      typeof envelope.signature !== 'string' || envelope.signature.length !== 88) {
    throw Error('Invalid envelope');
  }
  const key = await crypto.subtle.importKey('raw', decode(keyBytes),
    { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key,
    decode(envelope.signature), new TextEncoder().encode(envelope.payload));
  if (!ok) throw Error('Invalid signature');
  return checkRelease(JSON.parse(envelope.payload), floor);
}

function showRelease(release) {
  const path = './releases/' + release.version + '/Verra.exe';
  const size = (release.bytes / 1048576).toLocaleString('ru-RU', {
    minimumFractionDigits: 1, maximumFractionDigits: 1
  });
  all('[data-version]').forEach(node => { node.textContent = release.version; });
  all('[data-exe]').forEach(node => { node.href = path; });
  $('#size').textContent = size + ' МБ';
  $('#digest').textContent = release.sha256;
  $('#notes').textContent = release.notes;
  current = release.version;
}

async function refresh() {
  if (pending) return;
  pending = true;
  $('#retry').disabled = true;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch('./stable.json', {
      cache: 'no-store', credentials: 'omit', redirect: 'error', signal: controller.signal
    });
    if (!response.ok) throw Error('Feed unavailable');
    const release = await verify(await response.json(), current);
    showRelease(release);
    $('#fallback').hidden = true;
    document.documentElement.dataset.verified = current;
    lastCheck = Date.now();
  } catch {
    $('#fallback').hidden = false;
    delete document.documentElement.dataset.verified;
  } finally {
    clearTimeout(timer);
    pending = false;
    $('#retry').disabled = false;
  }
}

function initReleases() {
  $('#retry').addEventListener('click', refresh);
  if (location.protocol === 'file:') return;
  refresh();
  const checkVisible = () => {
    if (!document.hidden && Date.now() - lastCheck >= 5 * 60 * 1000) refresh();
  };
  document.addEventListener('visibilitychange', checkVisible);
  window.addEventListener('pageshow', event => { if (event.persisted) checkVisible(); });
  setInterval(checkVisible, 5 * 60 * 1000);
}

function initGallery() {
  const screen = $('.screen');
  const preview = $('#preview');
  const buttons = all('[data-photo]');
  const dialog = $('dialog');
  const large = $('#large');
  const status = $('#photo-status');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let sequence = 0;
  let active = 0;
  buttons[0].dataset.alt = preview.alt;

  async function select(index) {
    const ticket = ++sequence;
    const asset = buttons[index].dataset;
    const next = new Image();
    next.src = asset.photo;
    try {
      await next.decode();
    } catch {
      if (ticket === sequence) status.textContent = 'Не удалось загрузить снимок.';
      return;
    }
    if (ticket !== sequence) return;
    buttons[active].setAttribute('aria-pressed', 'false');
    active = index;
    buttons[active].setAttribute('aria-pressed', 'true');
    screen.href = asset.photo;
    preview.src = asset.photo;
    preview.alt = asset.alt;
    status.textContent = asset.alt;
    if (dialog.open) fillDialog();
    if (!reduced.matches && preview.animate) {
      preview.animate([{ opacity: .5, transform: 'scale(.993)' }, { opacity: 1, transform: 'none' }],
        { duration: 280, easing: 'ease-out' });
    }
  }

  buttons.forEach((button, index) => {
    button.addEventListener('click', () => select(index));
    button.addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      event.preventDefault();
      const direction = event.key === 'ArrowRight' ? 1 : -1;
      const next = (index + direction + buttons.length) % buttons.length;
      buttons[next].focus();
      select(next);
    });
  });
  $('figcaption').hidden = false;

  function fillDialog() {
    large.src = preview.src;
    large.alt = preview.alt;
    $('#caption').textContent = buttons[active].textContent;
  }
  if (!dialog.showModal) return;
  screen.addEventListener('click', event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    fillDialog();
    dialog.showModal();
  });
  $('#close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog || event.target === large) dialog.close();
  });
  dialog.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') select((active + buttons.length - 1) % buttons.length);
    if (event.key === 'ArrowRight') select((active + 1) % buttons.length);
  });
}

initReleases();
initGallery();
