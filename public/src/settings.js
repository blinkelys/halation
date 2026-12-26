'use strict';
const STYLES = ['Folds', 'Mesh', 'Silk', 'Linear', 'Orb', 'Sweep'];

const PALETTES = {
  Ember: ['#0b1c3f', '#1f55b5', '#ee6a50', '#ffb98a', '#f6ead9'],
  Fjord: ['#06262e', '#0f6d78', '#7fc4b8', '#e9efe0', '#e8a33d'],
  Plum: ['#2a0a2e', '#8a1c5b', '#f0567a', '#ffc2b0'],
  Moss: ['#14210f', '#4d6b1e', '#b9c44a', '#f3efc0', '#e58fb0'],
  Citrus: ['#f7f3da', '#ffd23f', '#ff8a1f', '#e0301e', '#5b0f2e'],
  Glacier: ['#eaf3f7', '#9cc9ee', '#3f6fe0', '#1b1f6b'],
  Neon: ['#12052e', '#4b1cff', '#ff2fa0', '#ffe14a'],
  Silver: ['#0d0d0d', '#5a5a5a', '#c9c9c9', '#f7f7f7'],
};

// [key, label, min, max, step, default, optional shuffle range]
const GROUPS = [
  { name: 'Shape', open: true, rows: [
    ['scale', 'Scale', .3, 4, .01, 1.15, [.7, 2]],
    ['warp', 'Warp', 0, 2, .01, .55, [.1, 1.3]],
    ['angle', 'Angle', 0, 360, 1, 28, [0, 360]],
    ['soft', 'Softness', 0, 1, .01, 1, [.6, 1]],
    ['seed', 'Variation', 0, 20, .1, 4, [0, 20]],
  ] },
  { name: 'Motion', open: true, rows: [['speed', 'Speed', 0, 3, .01, .5]] },
  { name: 'Focus', open: true, note: 'Raise blur, then drag on the image to place the sharp area.', rows: [
    ['blur', 'Blur', 0, 1, .01, .55, [0, .9]],
    ['sharp', 'Sharp area', 0, 1, .01, .2, [.05, .5]],
    ['focusX', 'Across', 0, 1, .01, .4, [.2, .8]],
    ['focusY', 'Down', 0, 1, .01, .5, [.2, .8]],
  ] },
  { name: 'Grain and grit', open: true, rows: [
    ['grain', 'Grain', 0, 1, .01, .32, [.1, .6]],
    ['grainSize', 'Grain size', 1, 6, .1, 1, [1, 2]],
    ['grit', 'Grit', 0, 1, .01, 0],
  ], check: ['liveGrain', 'Moving grain', true] },
  { name: 'Effects', rows: [
    ['glow', 'Glow', 0, 1, .01, .15, [0, .4]],
    ['fringe', 'Colour fringe', 0, 1, .01, 0],
    ['ribs', 'Ribbed glass', 0, 1, .01, 0],
    ['ribCount', 'Rib count', 3, 60, 1, 16, [8, 30]],
    ['halftone', 'Halftone', 0, 1, .01, 0],
    ['dotSize', 'Dot size', 3, 24, .5, 7],
    ['bands', 'Colour steps', 1, 12, 1, 1],
    ['vignette', 'Vignette', 0, 1, .01, 0],
  ] },
  { name: 'Colour adjustments', rows: [
    ['hue', 'Hue', -180, 180, 1, 0],
    ['saturation', 'Saturation', 0, 2, .01, 1],
    ['contrast', 'Contrast', .5, 2, .01, 1.05],
    ['light', 'Brightness', -.4, .4, .01, 0],
  ] },
];

function defaults() {
  const s = { style: 0, colors: [...PALETTES.Ember] };
  for (const g of GROUPS) {
    for (const r of g.rows) s[r[0]] = r[5];
    if (g.check) s[g.check[0]] = g.check[2];
  }
  return s;
}

// Accepts saved data only where it is still valid.
function restore(saved) {
  const s = defaults();
  if (!saved || typeof saved !== 'object') return s;
  if (STYLES[saved.style]) s.style = saved.style;
  const ok = c => /^#[0-9a-f]{6}$/i.test(c);
  if (Array.isArray(saved.colors) && saved.colors.length > 1 && saved.colors.length < 7 && saved.colors.every(ok)) s.colors = [...saved.colors];
  for (const g of GROUPS) {
    for (const [k, , min, max] of g.rows) if (saved[k] >= min && saved[k] <= max) s[k] = +saved[k];
    if (g.check && typeof saved[g.check[0]] === 'boolean') s[g.check[0]] = saved[g.check[0]];
  }
  return s;
}

function shuffled(s) {
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const n = { ...defaults(), speed: s.speed, liveGrain: s.liveGrain };
  n.style = Math.floor(Math.random() * STYLES.length);
  n.colors = [...pick(Object.values(PALETTES))];
  if (Math.random() < .5) n.colors.reverse();
  n.hue = Math.random() < .5 ? 0 : Math.round(Math.random() * 360 - 180);
  for (const g of GROUPS) for (const [k, , , , step, , range] of g.rows)
    if (range) n[k] = +(Math.round((range[0] + Math.random() * (range[1] - range[0])) / step) * step).toFixed(2);
  // At most one strong effect, so results stay clean.
  const extra = pick(['ribs', 'grit', 'halftone', 'fringe', null, null]);
  if (extra) n[extra] = +(.3 + Math.random() * .5).toFixed(2);
  return n;
}

// Hex to OKLab, with a hue rotation in degrees.
function toLab(hex, hue) {
  const [r, g, b] = [1, 3, 5].map(i => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  const A = 1.9779984951 * l - 2.4285922050 * m + .4505937099 * s;
  const B = .0259040371 * l + .7827717662 * m - .8086757660 * s;
  const h = hue * Math.PI / 180;
  return [.2104542553 * l + .7936177850 * m - .0040720468 * s,
    A * Math.cos(h) - B * Math.sin(h), A * Math.sin(h) + B * Math.cos(h)];
}
