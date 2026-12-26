'use strict';
const $ = id => document.getElementById(id);
const canvas = $('view'), stage = $('stage');
const KEY = 'halation';

let saved = null;
try { saved = JSON.parse(localStorage.getItem(KEY)); } catch {}
let state = restore(saved); // the look being edited
player.cut(state);
let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
let time = 0, last = 0, dirty = true, thumbsDirty = true, width = 1, height = 1, ratio = 1;
let renderer = createRenderer(canvas);
if (!renderer) { $('error').hidden = false; canvas.hidden = true; }

/* ---------- Drawing ---------- */
const uniforms = (look, level) => ({ ...look, time, level, px: ratio,
  frame: look.liveGrain ? Math.floor(time0 / 70) % 4096 : 1,
  focus: [look.focusX, 1 - look.focusY] });
let time0 = 0; // real clock, for grain

const cueThumbs = new Map(); // canvas to look, waiting to be drawn
function drawThumb(c, look, extra) {
  const w = c.width, h = c.height;
  renderer.draw({ ...uniforms(look, 1), px: 1, grain: 0, grit: 0, halftone: 0, ...extra }, w, h, { thumb: true });
  c.getContext('2d').drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h);
}
function drawThumbs() {
  if (canvas.width < 132 || canvas.height < 88) return;
  if (thumbsDirty) document.querySelectorAll('#styles canvas').forEach((c, i) =>
    drawThumb(c, resolve(state), { style: i, ribs: 0, blur: 0, glow: 0, fringe: 0, vignette: 0, bands: 1 }));
  for (const [c, look] of cueThumbs) drawThumb(c, resolve(look));
  cueThumbs.clear();
  thumbsDirty = false;
}
function draw(level = player.level()) {
  if ((thumbsDirty || cueThumbs.size) && !full) drawThumbs();
  for (const { look, alpha } of player.layers()) renderer.draw(uniforms(look, level), canvas.width, canvas.height, { alpha });
  dirty = false;
}
function resize() {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  // Cap the pixel count so large screens stay smooth.
  ratio = Math.min(devicePixelRatio || 1, 2, Math.sqrt(5e6 / (w * h)));
  width = Math.max(1, Math.round(w * ratio)); height = Math.max(1, Math.round(h * ratio));
  dirty = true;
}
function loop(now) {
  requestAnimationFrame(loop);
  const passed = (now - last) / 1000, dt = Math.min(passed, .1);
  last = now;
  const speed = player.layers().at(-1).look.speed;
  if (playing) { time += dt * speed; time0 = now; }
  tickShow(passed);
  if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; dirty = true; }
  const moving = player.busy() || cueThumbs.size || (playing && (speed > 0 || (state.liveGrain && state.grain > 0)));
  if (renderer && (dirty || moving)) draw();
}

/* ---------- Panel ---------- */
const el = (tag, props = {}, ...kids) => {
  const n = Object.assign(document.createElement(tag), props);
  n.append(...kids);
  return n;
};
const inputs = {};
let saveTimer;
function changed(thumbs) {
  dirty = true;
  lookEdited();
  if (thumbs) thumbsDirty = true;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch {} }, 300);
}
const SHAPES_THUMB = new Set(['scale', 'warp', 'angle', 'soft', 'seed', 'hue', 'saturation', 'contrast', 'light']);

function build() {
  const root = $('controls');
  const group = (name, open, ...kids) => root.append(el('details', { open }, el('summary', { textContent: name }), ...kids));

  const styles = el('div', { id: 'styles' });
  STYLES.forEach((name, i) => styles.append(el('button', {
    type: 'button', onclick() { state.style = i; sync(); changed(); },
  }, el('canvas', { width: 132, height: 88 }), name)));
  group('Style', true, styles);

  const palettes = el('div', { id: 'palettes' });
  for (const [name, colors] of Object.entries(PALETTES)) {
    const chip = el('i');
    chip.style.background = `linear-gradient(90deg in oklab, ${colors})`;
    palettes.append(el('button', { type: 'button', onclick() { state.colors = [...colors]; sync(); changed(true); } }, chip, name));
  }
  group('Colour', true, el('div', { id: 'swatches' }), el('div', { id: 'count' },
    el('button', { type: 'button', id: 'add', textContent: 'Add colour', onclick() { state.colors.push(state.colors[0]); sync(); changed(true); } }),
    el('button', { type: 'button', id: 'remove', textContent: 'Remove last', onclick() { state.colors.pop(); sync(); changed(true); } }),
  ), palettes);

  for (const g of GROUPS) {
    const kids = g.note ? [el('p', { className: 'note', textContent: g.note })] : [];
    for (const [key, label, min, max, step, initial] of g.rows) {
      const out = el('output');
      const input = el('input', { type: 'range', min, max, step, oninput() { state[key] = +input.value; show(); changed(SHAPES_THUMB.has(key)); } });
      const show = () => {
        input.style.setProperty('--fill', `${(state[key] - min) / (max - min) * 100}%`);
        out.textContent = +state[key].toFixed(2);
        if (key === 'blur') canvas.classList.toggle('focusable', state.blur > 0);
      };
      inputs[key] = () => { input.value = state[key]; show(); };
      // Double-click anywhere on the row puts the default back.
      const reset = () => { state[key] = initial; inputs[key](); changed(SHAPES_THUMB.has(key)); };
      kids.push(el('label', { className: 'row', title: 'Double-click to reset', ondblclick: reset }, label, input, out));
    }
    if (g.check) {
      const [key, label] = g.check;
      const box = el('input', { type: 'checkbox', onchange() { state[key] = box.checked; changed(); } });
      inputs[key] = () => { box.checked = state[key]; };
      kids.push(el('label', { className: 'check' }, box, label));
    }
    group(g.name, !!g.open, ...kids);
  }
}
function sync() {
  for (const k in inputs) inputs[k]();
  [...$('styles').children].forEach((b, i) => b.setAttribute('aria-pressed', i === state.style));
  $('swatches').replaceChildren(...state.colors.map((c, i) => {
    const input = el('input', { type: 'color', value: c, title: 'Change colour', oninput() { state.colors[i] = input.value; changed(true); } });
    input.setAttribute('aria-label', `Colour ${i + 1}`);
    return input;
  }));
  $('add').disabled = state.colors.length >= 6;
  $('remove').disabled = state.colors.length <= 2;
}

/* ---------- Actions ---------- */
function setPlaying(on) { playing = on; $('play').textContent = on ? 'Pause' : 'Play'; }
function shuffle() { state = shuffled(state); player.cut(state); sync(); changed(true); }
function savePng() {
  if (!renderer) return;
  draw(1); // same task as toBlob, so the buffer is still filled
  dirty = true;
  canvas.toBlob(blob => {
    const a = el('a', { href: URL.createObjectURL(blob), download: 'halation.png' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
}
$('play').onclick = () => setPlaying(!playing);
$('shuffle').onclick = shuffle;
$('save').onclick = savePng;

/* ---------- Full view ----------
   Entering adds a history entry, so the browser Back button leaves full view.
   Esc and the on-screen button go back through that same entry. */
let full = false, leaving = false, ownExit = false, idleTimer;
function setFull(on) {
  if (full === on) return;
  full = on; leaving = false;
  document.body.classList.toggle('full', on);
  resize();
  if (on) wake();
  else {
    clearTimeout(idleTimer);
    document.body.classList.remove('idle');
    if (document.fullscreenElement) { ownExit = true; document.exitFullscreen().catch(() => { ownExit = false; }); }
    $('full').focus({ preventScroll: true });
  }
}
function enterFull() {
  if (full) return;
  try { history.pushState({ full: true }, ''); } catch {}
  setFull(true);
  // Not available on iPhone or in some embeds; the page-filling view still works.
  document.documentElement.requestFullscreen?.().catch(() => {});
}
function leaveFull() {
  if (!full || leaving) return;
  if (!history.state?.full) return setFull(false);
  leaving = true;
  history.back();
  setTimeout(() => { if (leaving) setFull(false); }, 500); // embeds may block history
}
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  if (full) idleTimer = setTimeout(() => document.body.classList.add('idle'), 2200);
}
$('full').onclick = enterFull;
$('back').onclick = leaveFull;
addEventListener('popstate', e => setFull(!!e.state?.full));
document.addEventListener('fullscreenchange', () => {
  if (document.fullscreenElement) return;
  if (ownExit) ownExit = false; else leaveFull(); // Esc or a system gesture
});
addEventListener('pointermove', wake);
addEventListener('pointerdown', wake);
addEventListener('keydown', e => {
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === 'Escape') return leaveFull();
  const key = e.key.toLowerCase(), field = e.target.closest?.('input, select');
  if (e.repeat || (field && !['range', 'checkbox', 'color'].includes(field.type))) return;
  if (['arrowright', 'pagedown', 'arrowleft', 'pageup'].includes(key)) { // also what slide clickers send
    if (field || e.target.closest?.('[role=tab]')) return;
    e.preventDefault();
    return key === 'arrowright' || key === 'pagedown' ? go(1) : go(-1);
  }
  if (key === 'f') full ? leaveFull() : enterFull();
  else if (key === 'r') shuffle();
  else if (key === 's') savePng();
  else if (key === 'b' || key === '.') toggleBlackout();
  else if (key === ' ' && !e.target.closest?.('button, summary, input')) { e.preventDefault(); setPlaying(!playing); }
});

/* ---------- Drag to focus ---------- */
function moveFocus(e) {
  const r = canvas.getBoundingClientRect(), clamp = v => Math.min(1, Math.max(0, v));
  state.focusX = clamp((e.clientX - r.left) / r.width);
  state.focusY = clamp((e.clientY - r.top) / r.height);
  inputs.focusX(); inputs.focusY();
  const ring = $('ring'), size = Math.max(24, state.sharp * 1.6 * r.height);
  ring.style.cssText = `width:${size}px;height:${size}px;left:${canvas.offsetLeft + state.focusX * r.width}px;top:${canvas.offsetTop + state.focusY * r.height}px`;
  changed();
}
canvas.addEventListener('pointerdown', e => {
  if (!state.blur || e.button) return;
  canvas.setPointerCapture(e.pointerId);
  $('ring').hidden = full;
  moveFocus(e);
});
canvas.addEventListener('pointermove', e => { if (canvas.hasPointerCapture(e.pointerId)) moveFocus(e); });
canvas.addEventListener('dblclick', () => {
  if (!state.blur) return;
  ({ focusX: state.focusX, focusY: state.focusY } = defaults());
  inputs.focusX(); inputs.focusY(); changed();
});
canvas.addEventListener('lostpointercapture', () => { $('ring').hidden = true; });

canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); renderer = null; });
canvas.addEventListener('webglcontextrestored', () => { renderer = createRenderer(canvas); dirty = thumbsDirty = true; });

function start() {
  build();
  sync();
  setPlaying(playing);
  new ResizeObserver(resize).observe(canvas);
  resize();
  if (history.state?.full) setFull(true); // page was reloaded in full view
  requestAnimationFrame(loop);
}
