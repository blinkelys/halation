'use strict';
// Projects hold sequences, sequences hold cues. A cue is a saved look or a black.
const SHOW_KEY = 'halation.show';
const uid = () => Math.random().toString(36).slice(2, 10);

/* ---------- Data ---------- */
const newSequence = name => ({ id: uid(), name, loop: false, cues: [] });
const newProject = name => {
  const s = newSequence('Sequence 1');
  return { id: uid(), name, blackFade: 1, current: s.id, sequences: [s] };
};
const text = (v, fallback) => typeof v === 'string' && v.trim() ? v.trim().slice(0, 80) : fallback;
const seconds = (v, fallback) => typeof v === 'number' && v >= 0 ? Math.min(v, 86400) : fallback;
const list = v => Array.isArray(v) ? v.filter(x => x && typeof x === 'object') : [];

// Rebuilds a project from saved or imported data. Copies and imports get new ids, so they never clash.
function readProject(raw, keepIds = false) {
  const id = v => keepIds && typeof v === 'string' && /^[a-z0-9]{1,16}$/.test(v) ? v : uid();
  const p = { id: id(raw.id), name: text(raw.name, 'Project'), blackFade: seconds(raw.blackFade, 1), sequences: [] };
  for (const s of list(raw.sequences)) {
    const q = { id: id(s.id), name: text(s.name, 'Sequence'), loop: s.loop === true, cues: list(s.cues).map(c => ({
      id: id(c.id), name: text(c.name, c.black ? 'Black' : 'Cue'), black: c.black === true,
      fade: seconds(c.fade, 2), hold: seconds(c.hold, null), look: c.black ? null : restore(c.look),
    })) };
    if (s.id && s.id === raw.current) p.current = q.id;
    p.sequences.push(q);
  }
  if (!p.sequences.length) p.sequences.push(newSequence('Sequence 1'));
  p.current ??= p.sequences[0].id;
  return p;
}
// What the online copy looked like when this browser last saw it.
const link = { owner: null, rev: 0, dirty: false };
function load() {
  let raw = null;
  try { raw = JSON.parse(localStorage.getItem(SHOW_KEY)); } catch {}
  const projects = list(raw?.projects).map(p => readProject(p, true));
  if (raw?.link) Object.assign(link, raw.link);
  if (!projects.length) projects.push(newProject('Project 1'));
  return { projects, current: (projects[raw?.index] ?? projects[0]).id };
}
const show = load();
let notice = '';
let known = JSON.stringify(show.projects.map(({ current, ...p }) => p));
function store() {
  const now = JSON.stringify(content());
  if (now !== known) { known = now; link.dirty = true; }
  storeLocal();
  if (link.dirty) push();
}
function storeLocal() {
  known = JSON.stringify(content());
  try {
    localStorage.setItem(SHOW_KEY, JSON.stringify({ index: show.projects.indexOf(project()), projects: show.projects, link }));
    notice = '';
  } catch { notice = 'Not saved: browser storage is full or blocked. Export the project.'; }
}
const project = () => show.projects.find(p => p.id === show.current);
const sequence = () => project().sequences.find(s => s.id === project().current);

/* ---------- Running cues ---------- */
let currentCue = null; // id
let wait = null;       // seconds until the next cue, or null when waiting for Go
let blackedOut = false;
const cueIndex = () => sequence().cues.findIndex(c => c.id === currentCue);

function runCue(cue, fade, auto) {
  currentCue = cue.id;
  if (cue.black) player.black(fade);
  else {
    state = restore(cue.look);
    player.fade(state, fade);
    sync();
    thumbsDirty = true;
  }
  wait = auto && cue.hold !== null ? fade + cue.hold : null;
  dirty = true;
  markCurrent();
}
function go(step) {
  const { cues, loop } = sequence();
  if (!cues.length) return;
  let i = cueIndex() + step;
  if (cueIndex() < 0) i = 0;
  if (loop) i = (i + cues.length) % cues.length;
  if (cues[i]) runCue(cues[i], cues[i].fade, true);
}
function toggleBlackout() {
  blackedOut = !blackedOut;
  player.blackout(blackedOut, project().blackFade);
  $('blackout').setAttribute('aria-pressed', blackedOut);
}
// Called when a control changes the look: stop following, and leave a black cue.
function lookEdited() {
  wait = null;
  player.lift();
  markChanged();
}
function resetRun() { currentCue = null; wait = null; player.lift(); dirty = true; }

function tickShow(passed) {
  if (wait !== null && playing && (wait -= passed) <= 0) { wait = null; go(1); }
  const { cues } = sequence(), i = cueIndex();
  let line = !cues.length ? 'No cues yet' : i < 0 ? 'Go starts cue 1' : `Cue ${i + 1} of ${cues.length}`;
  if (wait !== null) line += playing ? `, next in ${Math.ceil(wait)} s` : ', paused';
  if (blackedOut) line += ', blackout is on';
  line = notice || line;
  if ($('status').textContent !== line) $('status').textContent = line;
}

/* ---------- Panel ---------- */
const button = (label, onclick, props) => el('button', { type: 'button', className: 'plain', textContent: label, onclick, ...props });
const field = (label, input) => el('label', { className: 'field' }, label, input);
const nameField = (item, after) => field('Name', el('input', {
  type: 'text', value: item.name, maxLength: 80,
  onchange() { item.name = text(this.value, item.name); store(); after(); },
}));
function deleteButton(label, action) { // asks once by changing its own label
  let timer;
  return button(label, function () {
    if (timer) { clearTimeout(timer); return action(); }
    this.textContent = 'Confirm delete';
    timer = setTimeout(() => { timer = null; this.textContent = label; }, 3000);
  });
}
const picker = (label, items, current, onpick) => {
  const s = el('select', { onchange() { onpick(s.value); } }, ...items.map(i => new Option(i.name, i.id, false, i.id === current)));
  s.setAttribute('aria-label', label);
  return s;
};
const freeName = (base, items) => {
  let n = items.length + 1;
  while (items.some(i => i.name === `${base} ${n}`)) n++;
  return `${base} ${n}`;
};
const open = { project: false, sequence: false };
const options = (key, label, ...kids) => el('details', { open: open[key], ontoggle() { open[key] = this.open; } }, el('summary', { textContent: label }), ...kids);

function pickProject(id) { show.current = id; resetRun(); store(); renderShow(); }
function pickSequence(id) { project().current = id; resetRun(); store(); renderShow(); }

function exportProject() {
  const p = project();
  const file = new Blob([JSON.stringify({ halation: 1, project: p }, null, 1)], { type: 'application/json' });
  const a = el('a', { href: URL.createObjectURL(file), download: `${p.name.replace(/[^\p{L}\p{N} _-]/gu, '') || 'project'}.json` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const importer = el('input', { type: 'file', accept: '.json,application/json', async onchange() {
  const file = importer.files[0];
  importer.value = '';
  if (!file) return;
  let raw = null;
  try { raw = JSON.parse(await file.text()); } catch {}
  if (!raw?.halation || !raw.project || typeof raw.project !== 'object') { notice = 'That file is not a Halation project.'; return; }
  const p = readProject(raw.project);
  show.projects.push(p);
  pickProject(p.id);
} });

function renderShow() {
  const p = project(), s = sequence();
  $('show').replaceChildren(
    el('section', {}, el('h2', { textContent: 'Project' }),
      el('div', { className: 'pick' }, picker('Project', show.projects, p.id, pickProject),
        button('New', () => { const n = newProject(freeName('Project', show.projects)); show.projects.push(n); pickProject(n.id); })),
      options('project', 'Project options',
        nameField(p, renderShow),
        field('Blackout fade', numberInput(p.blackFade, 'Blackout fade in seconds', v => { p.blackFade = v ?? 1; store(); })),
        el('div', { className: 'buttons' },
          button('Duplicate', () => { const n = readProject(p); n.name = `${p.name} copy`.slice(0, 80); show.projects.push(n); pickProject(n.id); }),
          deleteButton('Delete', () => {
            show.projects = show.projects.filter(x => x !== p);
            if (!show.projects.length) show.projects.push(newProject('Project 1'));
            pickProject(show.projects[0].id);
          }),
          button('Export', exportProject), button('Import', () => importer.click()))),
      el('p', { className: 'note', id: 'saving' })),
    el('section', {}, el('h2', { textContent: 'Sequence' }),
      el('div', { className: 'pick' }, picker('Sequence', p.sequences, s.id, pickSequence),
        button('New', () => { const n = newSequence(freeName('Sequence', p.sequences)); p.sequences.push(n); pickSequence(n.id); })),
      options('sequence', 'Sequence options',
        nameField(s, renderShow),
        el('label', { className: 'check' }, el('input', { type: 'checkbox', checked: s.loop, onchange() { s.loop = this.checked; store(); } }), 'Loop back to cue 1'),
        el('div', { className: 'buttons' },
          button('Duplicate', () => {
            const n = readProject({ sequences: [s] }).sequences[0];
            n.name = `${s.name} copy`.slice(0, 80);
            p.sequences.push(n); pickSequence(n.id);
          }),
          deleteButton('Delete', () => {
            p.sequences = p.sequences.filter(x => x !== s);
            if (!p.sequences.length) p.sequences.push(newSequence('Sequence 1'));
            pickSequence(p.sequences[0].id);
          })))),
    el('section', {}, el('h2', { textContent: 'Cues' }),
      el('ol', { id: 'cues' }),
      ...(s.cues.length ? [] : [el('p', { className: 'note', textContent: 'Set up a look, then add it here. Go fades from one cue to the next.' })]),
      el('div', { className: 'buttons' }, button('Add look', () => addCue(false)), button('Add black', () => addCue(true)))),
  );
  renderCues();
  renderSaving();
}
const numberInput = (value, label, set, placeholder = '') => {
  const i = el('input', { type: 'number', min: 0, max: 86400, step: .5, value: value ?? '', placeholder, onchange() {
    const v = i.value === '' ? null : seconds(+i.value, null);
    set(v);
  } });
  i.setAttribute('aria-label', label);
  return i;
};
function addCue(black) {
  const cue = { id: uid(), name: black ? 'Black' : STYLES[state.style], black, fade: 2, hold: null, look: black ? null : restore(state) };
  sequence().cues.push(cue);
  if (!black) { currentCue = cue.id; wait = null; player.lift(); }
  store(); renderShow();
  $('cues').lastElementChild.scrollIntoView({ block: 'nearest' });
}
const times = c => `${c.fade} s${c.hold === null ? '' : `, hold ${c.hold} s`}`;

function renderCues() {
  const { cues } = sequence();
  $('cues').replaceChildren(...cues.map((cue, i) => {
    const thumb = el('canvas', { width: 108, height: 72 });
    if (!cue.black) cueThumbs.set(thumb, cue.look);
    const li = el('li', {}, el('button', { type: 'button', className: 'cue', onclick: () => runCue(cue, 0, false) },
      el('span', { textContent: i + 1 }), thumb,
      el('span', { className: 'name', textContent: cue.name }), el('span', { className: 'times', textContent: times(cue) })));
    li.dataset.id = cue.id;
    return li;
  }));
  markCurrent();
}
// Highlights the running cue and puts its settings under it.
function markCurrent() {
  const { cues } = sequence();
  [...$('cues').children].forEach((li, i) => {
    const cue = cues[i], on = cue.id === currentCue;
    li.classList.toggle('current', on);
    if (on) li.firstChild.setAttribute('aria-current', 'step'); else li.firstChild.removeAttribute('aria-current');
    const editor = li.querySelector('.edit');
    if (on && !editor) li.append(cueEditor(cue, i, cues));
    if (!on) editor?.remove();
  });
  markChanged();
}
function cueEditor(cue, i, cues) {
  const saveTimes = () => { store(); $('cues').children[i].querySelector('.times').textContent = times(cue); };
  const move = d => { cues.splice(i, 1); cues.splice(i + d, 0, cue); store(); renderCues(); };
  return el('div', { className: 'edit' },
    nameField(cue, renderCues),
    field('Fade in', numberInput(cue.fade, 'Fade in, seconds', v => { cue.fade = v ?? 0; saveTimes(); })),
    field('Then hold', numberInput(cue.hold, 'Hold in seconds before the next cue, empty waits for Go', v => { cue.hold = v; saveTimes(); }, 'Wait for Go')),
    el('div', { className: 'buttons' },
      ...(cue.black ? [] : [button('Update look', () => { cue.look = restore(state); store(); renderCues(); }, { id: 'update' })]),
      deleteButton('Delete', () => { cues.splice(i, 1); currentCue = cues[Math.max(0, i - 1)]?.id ?? null; wait = null; store(); renderShow(); }),
      button('Move up', () => move(-1), { disabled: i === 0 }),
      button('Move down', () => move(1), { disabled: i === cues.length - 1 })));
}
function markChanged() { // "Update look" is only useful once something differs
  const update = $('update'), cue = sequence().cues[cueIndex()];
  if (update && cue?.look) update.disabled = JSON.stringify(restore(state)) === JSON.stringify(cue.look);
}

/* ---------- Tabs ---------- */
function setTab(name) {
  for (const t of ['look', 'show']) {
    const on = t === name;
    $(`tab-${t}`).setAttribute('aria-selected', on);
    $(`tab-${t}`).tabIndex = on ? 0 : -1;
    $(t === 'look' ? 'controls' : 'show').hidden = !on;
    $(`${t}-actions`).hidden = !on;
  }
}
for (const [t, other] of [['look', 'show'], ['show', 'look']]) {
  $(`tab-${t}`).onclick = () => setTab(t);
  $(`tab-${t}`).onkeydown = e => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { setTab(other); $(`tab-${other}`).focus(); }
  };
}
$('prev').onclick = () => go(-1);
$('go').onclick = () => go(1);
$('blackout').onclick = toggleBlackout;

setTab('look');
