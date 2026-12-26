'use strict';
// Blends between looks. A look with the same style and colour count morphs.
// Any other change crossfades, as a new layer on top of the old one.
const ease = t => t * t * (3 - 2 * t);
const progress = (start, seconds) => seconds > 0 ? Math.min(1, (performance.now() - start) / (seconds * 1000)) : 1;

function resolve(look) {
  const pal = new Float32Array(18);
  look.colors.forEach((c, i) => pal.set(toLab(c, look.hue), i * 3));
  return { ...look, pal, count: look.colors.length };
}
function blend(a, b, t) {
  if (t >= 1) return b;
  const out = { ...b, pal: b.pal.map((v, i) => a.pal[i] + (v - a.pal[i]) * t) };
  for (const g of GROUPS) for (const [k] of g.rows) out[k] = a[k] + (b[k] - a[k]) * t;
  out.angle = a.angle + ((b.angle - a.angle + 540) % 360 - 180) * t; // shortest way round
  return out;
}
const canMorph = (a, b) => a.style === b.style && a.count === b.count && (a.bands > 1) === (b.bands > 1);

function fader(value) {
  let from = value, to = value, start = 0, seconds = 0;
  const now = () => from + (to - from) * ease(progress(start, seconds));
  return {
    now,
    target: () => to,
    busy: () => now() !== to,
    go(v, s) { from = now(); to = v; start = performance.now(); seconds = s; },
  };
}

const player = (() => {
  let stack = []; // { to, from, start, seconds, alpha }
  const cueLevel = fader(1), master = fader(1);
  const current = l => {
    const to = resolve(l.to);
    return l.from ? blend(l.from, to, ease(progress(l.start, l.seconds))) : to;
  };
  function cut(look) { stack = [{ to: look, alpha: fader(1) }]; }
  return {
    cut,
    // look stays linked, so edits to it show at once.
    fade(look, seconds) {
      if (seconds <= 0 || cueLevel.now() <= 0) cut(look);
      else {
        const top = stack.at(-1), from = current(top);
        if (canMorph(from, resolve(look))) Object.assign(top, { from, to: look, start: performance.now(), seconds });
        else {
          const alpha = fader(0);
          alpha.go(1, seconds);
          stack.push({ to: look, alpha });
          if (stack.length > 4) stack.shift();
        }
      }
      cueLevel.go(1, seconds);
    },
    black(seconds) { cueLevel.go(0, seconds); },
    lift() { if (cueLevel.target() === 0) cueLevel.go(1, .3); },
    blackout(on, seconds) { master.go(on ? 0 : 1, seconds); },
    level: () => cueLevel.now() * master.now(),
    layers() {
      const solid = stack.findLastIndex(l => l.alpha.now() >= 1);
      if (solid > 0) stack = stack.slice(solid);
      return stack.map((l, i) => ({ look: current(l), alpha: i ? l.alpha.now() : 1 }));
    },
    busy: () => cueLevel.busy() || master.busy() || stack.length > 1 || stack.some(l => l.from && progress(l.start, l.seconds) < 1),
  };
})();
