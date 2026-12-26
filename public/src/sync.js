'use strict';
// Copies projects to the signed-in account. The browser copy always comes first,
// so everything keeps working offline and when signed out.
const account = { state: 'local', email: '' }; // local, out, saving, saved, offline
let pushTimer, pushing = false;

// What gets compared and uploaded. Which sequence is open stays in this browser.
const content = (projects = show.projects) => projects.map(({ current, ...p }) => p);
const same = (a, b) => JSON.stringify(content(a)) === JSON.stringify(content(b));

function setAccount(state) { account.state = state; renderSaving(); }

async function api(options) {
  const r = await fetch('/api/show', { redirect: 'manual', cache: 'no-store', ...options });
  if (r.type === 'opaqueredirect' || r.status === 401 || r.status === 403) return { out: true };
  if (!r.ok && r.status !== 409) throw Error(r.status);
  return { conflict: r.status === 409, ...await r.json() };
}

// Takes the account's copy. Anything here that it does not have is kept beside it.
function reconcile(remote) {
  const mine = link.owner === remote.email;
  if (remote.projects && !(mine && link.rev === remote.rev)) {
    const local = show.projects, keep = link.dirty || !link.owner ? local : [];
    const next = list(remote.projects).map(p => readProject(p, true));
    const known = next.length;
    for (const p of keep) {
      const twin = next.find(n => n.id === p.id);
      if (!twin) { if (p.sequences.some(s => s.cues.length)) next.push(p); }
      else if (!same([twin], [p])) next.push({ ...readProject(p), name: `${p.name} (this browser)`.slice(0, 80) });
    }
    link.dirty = next.length > known;
    for (const p of next) {
      const open = local.find(l => l.id === p.id)?.current;
      if (p.sequences.some(s => s.id === open)) p.current = open;
    }
    if (!next.length) next.push(newProject('Project 1'));
    show.projects = next;
    if (!project()) show.current = next[0].id;
    if (cueIndex() < 0) resetRun();
    renderShow();
  } else if (!remote.projects) link.dirty = true;
  link.owner = account.email = remote.email;
  link.rev = remote.rev;
  storeLocal();
}
async function pull() {
  if (pushing) return;
  try {
    const remote = await api();
    if (remote.out) return setAccount('out');
    reconcile(remote);
    setAccount('saved');
    if (link.dirty) push();
  } catch { setAccount(account.email ? 'offline' : 'local'); }
}
function push() {
  if (!account.email || account.state === 'out') return;
  setAccount('saving');
  clearTimeout(pushTimer);
  pushTimer = setTimeout(async () => {
    if (pushing) return push();
    pushing = true;
    const sent = content(), before = JSON.stringify(sent);
    try {
      const r = await api({ method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ rev: link.rev, projects: sent }) });
      pushing = false;
      if (r.out) return setAccount('out');
      if (r.conflict) reconcile(r);
      else { link.rev = r.rev; link.dirty = JSON.stringify(content()) !== before; storeLocal(); }
      if (link.dirty) push(); else setAccount('saved');
    } catch {
      pushing = false;
      setAccount('offline');
      pushTimer = setTimeout(push, 15000);
    }
  }, 800);
}
function renderSaving() {
  const box = $('saving');
  if (!box) return;
  const link = (label, href) => el('a', { href, textContent: label });
  const { state, email } = account;
  box.replaceChildren(...{
    local: ['Saved in this browser only.'],
    out: ['Saved in this browser only. ', link('Sign in to save online', '/api/login')],
    saving: ['Saving…'],
    saved: [`Saved online for ${email}. `, link('Sign out', '/cdn-cgi/access/logout')],
    offline: ['Saved in this browser. Online saving will retry.'],
  }[state]);
}

renderShow();
start();
if (location.protocol.startsWith('http')) {
  pull();
  // Pick up changes from other devices, but never in the middle of a show.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !full && wait === null && account.state === 'saved') pull();
  });
  addEventListener('online', () => link.dirty ? push() : pull());
}
