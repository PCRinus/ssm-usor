// The portal's signed-out illustration: one ground plan per place, drawn isometrically. x runs right-down, y left-down.
const U = 28;
let n = 0;
const base = { orange: '#e59f3f', skin: ['#e6b98f', '#c98d63', '#8a5a3c', '#d9a67e'] };
export const day = {
  ...base,
  sky: ['#edf2e8', '#dfe8d8'],
  ground: ['#d9e2cd', '#cfdbc3'],
  hill: ['#dbe5d4', '#d0dcc8'],
  ink: '#18342e',
  shade: 0.13,
  dirt: '#d8d0b1',
  track: '#c3ba97',
  tuft: '#a9bd96',
  road: '#b9c3b8',
  walk: '#dfe4da',
  curb: '#c9d1c6',
  dash: '#f3f4ec',
  yard: '#ccd4c8',
  forest: ['#35604f', '#18342e', '#264a40'],
  white: ['#fbfbf6', '#dde4da', '#eef1ea'],
  sage: ['#ccd7c8', '#96ab92', '#b0c1ab'],
  lime: ['#cde791', '#93b84a', '#b6d86f'],
  conc: ['#eef0e9', '#b9c4b8', '#d3dbd0'],
  wood: ['#ecd6a4', '#c39e5c', '#d9b877'],
  brick: ['#dbb096', '#b98468', '#cb9a7d'],
  sand: ['#ecdfb9', '#cdb886', '#deca9c'],
  steel: '#74847b',
  leaf: ['#a9c08f', '#86a274', '#c2d3a5'],
  trunk: '#6d6650',
  glass: '#8fa9a0',
  dark: '#3a544b',
  open: '#5d766c',
  cloth: ['#f3f4ec', '#e0a35a', '#8fb0b8', '#c97f68'],
  cloud: '#ffffff',
  cloudO: 0.8,
};
export const night = {
  ...base,
  night: true,
  sky: ['#0d0d0d', '#262626'],
  ground: ['#1f1f1f', '#1a1a1a'],
  hill: ['#232323', '#1e1e1e'],
  ink: '#000000',
  shade: 0.35,
  dirt: '#2b2824',
  track: '#211f1c',
  tuft: '#343831',
  road: '#121212',
  walk: '#2e2e2e',
  curb: '#3a3a3a',
  dash: '#6a6a6a',
  yard: '#292929',
  forest: ['#4a4a4a', '#141414', '#2f2f2f'],
  white: ['#7d7d7a', '#3e3e3c', '#595956'],
  sage: ['#5c5c5a', '#2d2d2c', '#434341'],
  lime: ['#b6d86f', '#7b9a44', '#98ba58'],
  conc: ['#6f6f6c', '#353533', '#4e4e4b'],
  wood: ['#957a4c', '#503f27', '#70592f'],
  brick: ['#8a6552', '#46332a', '#644a3d'],
  sand: ['#7a7059', '#463f30', '#5f5642'],
  steel: '#8d8d8d',
  leaf: ['#3d4436', '#2c3227', '#4d5644'],
  trunk: '#4a453a',
  glass: '#1b1b1b',
  dark: '#0f0f0f',
  open: '#191919',
  lit: '#ffd483',
  cloth: ['#8f8f89', '#8a6438', '#566a6f', '#7a4e41'],
  cloud: '#4c4c4c',
  cloudO: 0.35,
};

const P = (x, y, z = 0) => [(x - y) * U, ((x + y) * U) / 2 - z * U];
const f1 = (v) => +v.toFixed(1);
const pts = (a) => a.map((p) => p.map(f1).join(',')).join(' ');
const poly = (a, fill, e = '') => `<polygon points="${pts(a)}" fill="${fill}" ${e}/>`;
const seg = (a, b, s, w = 1.5, e = '') =>
  `<path d="M${f1(a[0])} ${f1(a[1])}L${f1(b[0])} ${f1(b[1])}" stroke="${s}" stroke-width="${w}" stroke-linecap="round" fill="none" ${e}/>`;
const lineW = (a, b, s, w, e) => seg(P(...a), P(...b), s, w, e);
const L = (y, x0, x1, z0, z1, f, e) =>
  poly([P(x0, y, z0), P(x1, y, z0), P(x1, y, z1), P(x0, y, z1)], f, e);
const R = (x, y0, y1, z0, z1, f, e) =>
  poly([P(x, y1, z0), P(x, y0, z0), P(x, y0, z1), P(x, y1, z1)], f, e);
const T = (x0, y0, x1, y1, z, f, e) =>
  poly([P(x0, y0, z), P(x1, y0, z), P(x1, y1, z), P(x0, y1, z)], f, e);
const box = (x, y, z, w, d, h, m) =>
  L(y + d, x, x + w, z, z + h, m[1]) +
  R(x + w, y, y + d, z, z + h, m[2]) +
  T(x, y, x + w, y + d, z + h, m[0]);
const rng = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const at = (x, y, z, body) => {
  const [a, b] = P(x, y, z);
  return `<g transform="translate(${f1(a)} ${f1(b)})">${body}</g>`;
};
const shadow = (c, x0, y0, x1, y1, k = 1) =>
  T(x0, y0, x1, y1, 0, c.ink, `opacity="${c.shade * k}"`);
const smooth = (p) => {
  let d = `M${f1((p[0][0] + p.at(-1)[0]) / 2)} ${f1((p[0][1] + p.at(-1)[1]) / 2)}`;
  p.forEach((q, i) => {
    const r = p[(i + 1) % p.length];
    d += `Q${f1(q[0])} ${f1(q[1])} ${f1((q[0] + r[0]) / 2)} ${f1((q[1] + r[1]) / 2)}`;
  });
  return d + 'Z';
};
const blob = (cx, cy, rx, ry, seed, wob = 0.18, k = 9) => {
  const r = rng(seed);
  return smooth(
    Array.from({ length: k }, (_, i) => {
      const a = (i / k) * 6.283 + r() * 0.3,
        q = 1 - wob / 2 + r() * wob;
      return [cx + Math.cos(a) * rx * q * 1.12, cy + Math.sin(a) * ry * q * 1.12];
    })
  );
};
const wheel = (c, x, y, r, side = 'x') => {
  const ring = (k, off) =>
    Array.from({ length: 20 }, (_, i) => {
      const a = (i / 20) * 6.283,
        u = Math.cos(a) * r * k,
        z = r + Math.sin(a) * r * k;
      return side === 'x' ? P(x + off, y + u, z) : P(x + u, y + off, z);
    });
  return (
    poly(ring(1, 0), c.night ? '#0a0a0a' : '#1d2b27') +
    poly(ring(0.52, 0.02), c.night ? '#6b6b6b' : '#c9d1c6') +
    poly(ring(0.2, 0.03), c.ink)
  );
};
const glow = (x, y, rx, ry, col, o, cls = '') => {
  const i = 'g' + ++n;
  return `<radialGradient id="${i}"><stop stop-color="${col}" stop-opacity="${o}"/><stop offset=".45" stop-color="${col}" stop-opacity="${o * 0.32}"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></radialGradient><ellipse ${cls ? `class="${cls}"` : ''} cx="${f1(x)}" cy="${f1(y)}" rx="${rx}" ry="${ry}" fill="url(#${i})"/>`;
};

// ——— people: joints instead of pills; every one is doing something
const POSE = {
  stand: {
    legs: [
      [-2.4, -7, -3, 0],
      [2, -7, 2.8, 0],
    ],
    arms: [
      [-7, -18.5, -5.6, -13.5],
      [6.6, -18.5, 6, -13],
    ],
  },
  hips: {
    legs: [
      [-2.8, -7, -4, 0],
      [2.4, -7, 3.6, 0],
    ],
    arms: [
      [-9.4, -18.8, -4.6, -14.6],
      [9.2, -18.8, 4.8, -14.6],
    ],
  },
  walk: {
    legs: [
      [-1.6, -7.4, -6, -1.4],
      [3.8, -7.6, 5, 0],
    ],
    arms: [
      [-7, -19, -8, -14],
      [5.4, -18.4, 9, -15],
    ],
  },
  carry: {
    legs: [
      [-1.8, -7.4, -5.6, -1],
      [3.4, -7.4, 4.6, 0],
    ],
    arms: [
      [-7, -21, -4, -26.5],
      [8, -21.5, 6.6, -26.8],
    ],
  },
  push: {
    lean: 9,
    legs: [
      [-3.4, -7, -8, -1.2],
      [3.2, -7.8, 2.6, 0],
    ],
    arms: [
      [3, -18, 9.6, -14.4],
      [7, -18.6, 11, -14],
    ],
  },
  crouch: {
    drop: 7,
    lean: 12,
    legs: [
      [-6, -3.6, -3.6, 0],
      [5.6, -5.2, 4, 0],
    ],
    arms: [
      [3, -17, 9, -13.4],
      [7.6, -18, 12.4, -15],
    ],
  },
  read: {
    legs: [
      [-2.2, -7, -2.6, 0],
      [2.4, -7, 3.6, 0],
    ],
    arms: [
      [-5.6, -18, 2.6, -17.6],
      [7, -18, 8.8, -18.4],
    ],
  },
  point: {
    legs: [
      [-2.4, -7, -3.6, 0],
      [2, -7, 2.4, 0],
    ],
    arms: [
      [-7, -18.6, -5.2, -13.4],
      [9, -24, 15, -26.6],
    ],
  },
  sit: {
    drop: 5.5,
    legs: [
      [5, -6.8, 5.4, 0],
      [7.2, -7.4, 8, -0.4],
    ],
    arms: [
      [-5.4, -18.4, -1, -15.4],
      [5.8, -19.6, 5.6, -24.4],
    ],
  },
  lean: {
    lean: -6,
    legs: [
      [-1.4, -7, 0.6, 0],
      [3.2, -7, 5.4, 0],
    ],
    arms: [
      [-6, -18.4, -1, -17],
      [6, -18.4, 1, -16.4],
    ],
  },
};
function person(
  x,
  y,
  z,
  c,
  {
    pose = 'stand',
    vest = c.lime[2],
    shirt = '#5f7d84',
    legs = '#33504a',
    hat = '#ffffff',
    skin = 0,
    flip = 1,
    s = 1,
    front = '',
    back = '',
    bare = false,
    noShadow,
  } = {}
) {
  const p = POSE[pose],
    sk = c.skin[skin],
    d = p.drop || 0;
  const dk = (h) => (c.night ? h : h);
  const limb = (a, b, q, r, col, w) =>
    `<path d="M${a} ${b}L${q[0]} ${q[1]}L${q[2]} ${q[3]}" stroke="${col}" stroke-width="${w}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
  const leg = (q, i) =>
    limb(i ? 1.7 : -1.7, -13.4 + d, q, 0, i ? dk(legs) : c.forest[1], 4) +
    `<path d="M${q[2] - 0.8} ${q[3] - 0.4}h${3.4}" stroke="${c.night ? '#0a0a0a' : '#2a2a24'}" stroke-width="3.2" stroke-linecap="round"/>`;
  const arm = (q, i) =>
    limb(i ? 4.1 : -4.1, -23.6, q, 0, shirt, 3) +
    `<circle cx="${q[2]}" cy="${q[3]}" r="1.7" fill="${sk}"/>`;
  const head =
    `<path d="M-1.2 -25h3v-3h-3z" fill="${sk}"/><ellipse cx=".8" cy="-30.4" rx="3.3" ry="3.9" fill="${sk}"/>` +
    (bare
      ? `<path d="M-3 -30.2C-3.4 -35.6 4.4 -36 4.2 -31.8C2 -33 0 -33 -1.2 -31.6L-1.6 -28.4Z" fill="${c.night ? '#2a211b' : '#4a372b'}"/>`
      : `<path d="M-2.4 -30.6L-2.2 -28.4L-.8 -28.6V-31Z" fill="#4a372b"/><path d="M-4.2 -31.2C-4.6 -37 5 -37.6 5.4 -32L7.6 -31.2C4 -30.4 -1 -30.4 -4.2 -31.2Z" fill="${hat}"/><path d="M-.6 -35.8C.6 -36.4 2 -36.2 2.4 -35.6" stroke="${c.ink}" stroke-opacity=".28" stroke-width="1" fill="none"/>`);
  const torso = `<path d="M-4.8 -25.2C-2 -26.6 2.4 -26.6 4.9 -25L4.5 -13C2 -12.2 -2.4 -12.2 -4.4 -13Z" fill="${vest}"/><path d="M1.6 -26C3 -25.8 4.2 -25.5 4.9 -25L4.5 -13C3.6 -12.7 2.8 -12.6 2 -12.5Z" fill="${c.ink}" opacity=".13"/><path d="M-4.6 -17.6C-2 -16.8 2 -16.8 4.6 -17.6M-2.6 -25.8L-2.2 -17.2M2.6 -25.8L2.4 -17.2" stroke="#fffdf2" stroke-width="1.3" fill="none"/>`;
  return at(
    x,
    y,
    z,
    `<g transform="scale(${flip * s} ${s})">${noShadow ? '' : `<ellipse cx="1" cy=".6" rx="8.4" ry="3" fill="${c.ink}" opacity="${c.shade * 1.5}"/>`}${back}${leg(p.legs[0], 0)}${leg(p.legs[1], 1)}<g transform="translate(0 ${d}) rotate(${p.lean || 0} 0 -13)">${arm(p.arms[0], 0)}${torso}${head}</g><g transform="translate(0 ${d}) rotate(${p.lean || 0} 0 -13)">${arm(p.arms[1], 1)}</g>${front}</g>`
  );
}
const plank = (c) =>
  `<path d="M-22 -28.6L22 -25.8" stroke="${c.wood[2]}" stroke-width="3.4"/><path d="M-22 -27L22 -24.2" stroke="${c.wood[1]}" stroke-width="1"/>`;
const barrow = (c) =>
  `<path d="M9 -15L27 -8.4M10 -14L20 -1" stroke="${c.steel}" stroke-width="1.6"/><path d="M15 -14.6L33 -13L29 -5.6H20Z" fill="${c.forest[0]}"/><path d="M17 -14.6C20 -19.4 28 -18.6 31 -13.2Z" fill="${c.sand[2]}"/><circle cx="30" cy="-2.8" r="3.4" fill="${c.ink}"/><circle cx="30" cy="-2.8" r="1.2" fill="${c.conc[0]}"/>`;
const plans = `<path d="M1 -21.6L13 -23.8L15.4 -15.4L3.2 -13.6Z" fill="#fdfdf6"/><path d="M4 -19.4L11 -20.6M4.8 -17L9 -17.7M10.6 -18.4L12.6 -16.8" stroke="#8fb0b8" stroke-width=".9"/>`;
const clip = `<path d="M3.4 -21.4L10.2 -22L10.8 -14.6L4.2 -14Z" fill="#fdfdf6" stroke="#6d6650" stroke-width=".9"/>`;
const dog = (c) =>
  `<ellipse cx="1" cy="1" rx="12" ry="3.4" fill="${c.ink}" opacity="${c.shade}"/><path d="M-9 0C-11 -6 -4 -8.4 2 -7.4C6 -7 9 -4 8.4 0Z" fill="${c.wood[1]}"/><path d="M5 -5C4.4 -10 10 -11.4 12.4 -8L16 -6.4C15.6 -4 12 -3.4 9.6 -3.6Z" fill="${c.wood[2]}"/><path d="M7 -10L6.6 -5.6L9 -7Z" fill="${c.ink}" opacity=".55"/><circle cx="15.6" cy="-6.2" r=".9" fill="${c.ink}"/><path d="M-9 -1C-14 -1.6 -15 -4.4 -13.6 -5.6" stroke="${c.wood[1]}" stroke-width="2.2" fill="none" stroke-linecap="round"/>`;

// ——— nature and street
function tree(x, y, c, s = 1, seed = 5) {
  const r = rng(seed * 7919),
    k = [0, 1, 2, 3, 4].map((i) =>
      [
        [-13, -33],
        [12, -36],
        [-6, -47],
        [8, -51],
        [1, -39],
      ][i]
        .map((v) => v + (r() - 0.5) * 7)
        .concat(9.5 + r() * 4.5)
    );
  let o = `<ellipse cx="5" cy="1" rx="19" ry="6" fill="${c.ink}" opacity="${c.shade}"/><path d="M-3 .6C-1.4 -8 -2.6 -16 -7 -29L-4.6 -30C-2 -24 -.4 -21 .4 -19C2 -23 4.6 -27 8 -31L10 -29.6C5 -23 3 -16 3 -9C3 -5 3.2 -2 4 .6Z" fill="${c.trunk}"/>`;
  o +=
    k
      .map(
        ([a, b, q], i) =>
          `<path d="${blob(a, b, q * 1.16, q, seed * 31 + i * 7, 0.34, 9)}" fill="${c.leaf[1]}"/>`
      )
      .join('') +
    k
      .map(
        ([a, b, q], i) =>
          `<path d="${blob(a - 2.4, b - 2.6, q * 0.92, q * 0.74, seed * 17 + i * 5, 0.42, 8)}" fill="${c.leaf[0]}"/>`
      )
      .join('');
  for (let i = 0; i < 13; i++) {
    const [a, b, q] = k[i % 5],
      u = a + (r() - 0.62) * q * 1.3,
      v = b + (r() - 0.6) * q * 1.2,
      w = 1.6 + r() * 1.8;
    o += `<path d="M${f1(u)} ${f1(v)}q${f1(w)} ${f1(-w)} ${f1(w * 2)} ${f1(-w * 0.2)}" stroke="${i % 3 ? c.leaf[1] : c.leaf[2]}" stroke-width="1.5" fill="none" stroke-linecap="round"/>`;
  }
  return at(x, y, 0, `<g transform="scale(${r() > 0.5 ? s : -s} ${s})">${o}</g>`);
}
const bush = (x, y, c, s, seed) =>
  at(
    x,
    y,
    0,
    `<g transform="scale(${s})"><ellipse cx="2" cy="1" rx="15" ry="5" fill="${c.ink}" opacity="${c.shade}"/><path d="${blob(0, -7, 14, 9, seed * 41, 0.34, 9)}" fill="${c.leaf[1]}"/><path d="${blob(-3, -9, 9, 6, seed * 23, 0.34, 8)}" fill="${c.leaf[0]}"/></g>`
  );
const tufts = (c, list) =>
  list
    .map(([x, y, k = 5], j) => {
      const r = rng(j * 97 + 11);
      let o = '';
      for (let i = 0; i < k; i++) {
        const u = x + (r() - 0.5) * 46,
          v = y + (r() - 0.5) * 15,
          h = 3 + r() * 4;
        o += `<path d="M${f1(u)} ${f1(v)}l${f1(-1 - r() * 2)} ${f1(-h)}M${f1(u + 2)} ${f1(v)}l${f1(r() * 2)} ${f1(-h * 1.2)}" stroke="${c.tuft}" stroke-width="1.2" fill="none" stroke-linecap="round"/>`;
      }
      return o;
    })
    .join('');
const cone = (x, y, c, tip) =>
  at(
    x,
    y,
    0,
    `<g transform="rotate(${tip || 0})"><path d="M-7 0L0 -3.4L7 0L0 3.4Z" fill="${c.ink}" opacity=".85"/><path d="M-4.4 -.6L-1.2 -15.4H1.3L4.4 -.6C2 .8 -2 .8 -4.4 -.6Z" fill="${c.orange}"/><path d="M-3.3 -6L-2.3 -10.4H2.3L3.3 -6C1.6 -5.2 -1.6 -5.2 -3.3 -6Z" fill="#fffdf2"/></g>`
  );
function lamp(x, y, c) {
  const [d, dy] = P(x + 1, y, 3.3);
  return (
    lineW([x, y, 0], [x, y, 3.2], c.steel, 2.4) +
    seg(P(x, y, 3.2), [d, dy], c.steel, 2) +
    (c.night
      ? glow(d, dy + 8, 60, 60, '#ffe3a6', 0.75) +
        glow(...P(x + 1.4, y, 0), 90, 40, '#ffe3a6', 0.28)
      : '') +
    `<path d="M${f1(d - 5)} ${f1(dy - 2.4)}l10 5l-1.6 2.6l-10 -5Z" fill="${c.night ? '#fff3cf' : c.white[0]}"/>`
  );
}

// ——— the building site
const rows = (face, fix, a0, a1, z0, z1, c, seed, k) => {
  const r = rng(seed);
  let o = '';
  for (let i = 0; i < k; i++) {
    const a = a0 + r() * (a1 - a0 - 0.32),
      z = z0 + 0.1 + Math.floor((r() * (z1 - z0 - 0.15)) / 0.17) * 0.17;
    o +=
      face === 'L'
        ? lineW(
            [a, fix, z],
            [a + 0.26, fix, z],
            r() > 0.5 ? c.brick[0] : c.brick[1],
            1.5,
            'opacity=".75"'
          )
        : lineW(
            [fix, a, z],
            [fix, a + 0.26, z],
            r() > 0.45 ? c.brick[0] : c.brick[1],
            1.5,
            'opacity=".75"'
          );
  }
  return o;
};
const hole = (face, fix, a0, a1, z0, z1, c, lit) => {
  const d = 0.16,
    F = face === 'L' ? L : R;
  return (
    F(fix, a0, a1, z0, z1, lit && c.night ? c.lit : c.open) +
    (face === 'L'
      ? poly(
          [P(a0, fix, z0), P(a1, fix, z0), P(a1, fix - d, z0), P(a0 + d, fix - d, z0)],
          c.conc[0]
        ) +
        poly(
          [P(a0, fix, z0), P(a0, fix, z1), P(a0 + d, fix - d, z1 - d), P(a0 + d, fix - d, z0)],
          c.brick[2]
        )
      : poly(
          [P(fix, a0, z0), P(fix, a1, z0), P(fix - d, a1 - d, z0), P(fix - d, a0, z0)],
          c.conc[0]
        ) +
        poly(
          [P(fix, a1, z0), P(fix, a1, z1), P(fix - d, a1 - d, z1 - d), P(fix - d, a1 - d, z0)],
          c.brick[1]
        ))
  );
};
export function building(c) {
  const W = 6,
    D = 5,
    H = 1.75;
  let s = poly(
    [P(0, D), P(W, D), P(W, 0), P(W + 1.7, 0.7), P(W + 1.7, D + 0.7), P(1.6, D + 0.9)],
    c.ink,
    `opacity="${c.shade}"`
  );
  const slab = (z, x1 = W) => box(-0.08, -0.08, z, x1 + 0.16, D + 0.16, 0.2, c.conc);
  const col = (x, y, z, h) => box(x, y, z, 0.3, 0.3, h, c.conc);
  // two closed floors, bricks laid, windows still missing
  for (const f of [0, 1]) {
    const z = f * H;
    s +=
      slab(z) +
      L(D, 0, W, z + 0.2, z + H, c.brick[2]) +
      R(W, 0, D, z + 0.2, z + H, c.brick[1]) +
      rows('L', D, 0.1, W, z + 0.2, z + H, c, 11 + f, 34) +
      rows('R', W, 0.1, D, z + 0.2, z + H, c, 31 + f, 30);
    for (const x of [0, 2.95, W - 0.3]) s += L(D + 0.01, x, x + 0.3, z + 0.2, z + H, c.conc[1]);
    for (const y of [0, 2.4, D - 0.3]) s += R(W + 0.01, y, y + 0.3, z + 0.2, z + H, c.conc[2]);
    s +=
      hole('L', D, 0.8, 2.2, z + (f ? 0.7 : 0.2), z + 1.5, c, f) +
      hole('R', W, 0.7, 1.9, z + 0.7, z + 1.5, c, !f) +
      hole('R', W, 3.1, f ? 4.2 : 4.4, z + (f ? 0.7 : 0.2), z + 1.5, c, f);
    if (f) s += hole('L', D, 3.7, 5, z + 0.7, z + 1.5, c, 1);
  }
  // third floor: columns, props and a wall half built
  let z = 2 * H;
  s += slab(z) + T(0.1, 0.1, W - 0.1, D - 0.1, z + 0.2, c.conc[2]);
  s +=
    col(0, 0, z + 0.2, H - 0.2) +
    col(2.9, 0, z + 0.2, H - 0.2) +
    col(W - 0.3, 0, z + 0.2, H - 0.2) +
    col(0, 2.4, z + 0.2, H - 0.2) +
    col(0, D - 0.3, z + 0.2, H - 0.2);
  for (const [x, y] of [
    [1.4, 1.5],
    [2.5, 2.6],
    [3.8, 1.3],
    [4.7, 2.3],
  ])
    s += lineW([x, y, z + 0.2], [x, y, z + H], c.steel, 1.6);
  s +=
    box(3.5, 0.9, z + 0.2, 0.9, 0.6, 0.42, c.brick) +
    person(2.2, 3.4, z + 0.2, c, { pose: 'hips', skin: 2, vest: c.orange, hat: '#fffdf2' });
  s +=
    box(W - 0.28, 2.6, z + 0.2, 0.26, 2.2, 0.62, [c.brick[0], c.brick[2], c.brick[1]]) +
    box(W - 0.28, 3.7, z + 0.82, 0.26, 1.1, 0.34, [c.brick[0], c.brick[2], c.brick[1]]) +
    rows('R', W - 0.02, 2.7, 4.8, z + 0.2, z + 0.82, c, 77, 9);
  s +=
    person(5.1, 2.9, z + 0.2, c, {
      pose: 'crouch',
      skin: 0,
      hat: c.lime[2],
      shirt: '#a9603f',
      noShadow: true,
    }) +
    col(W - 0.3, 2.3, z + 0.2, H - 0.2) +
    col(2.9, D - 0.3, z + 0.2, H - 0.2) +
    col(W - 0.3, D - 0.3, z + 0.2, H - 0.2);
  // roof slab poured on two thirds; rebar waits on the rest
  z = 3 * H;
  const X = 4.2;
  s +=
    box(-0.12, -0.12, z, X + 0.24, D + 0.24, 0.24, c.conc) +
    L(D + 0.13, -0.12, X + 0.12, z - 0.04, z + 0.28, c.wood[2]) +
    R(X + 0.13, -0.12, D + 0.12, z - 0.04, z + 0.28, c.wood[1]);
  for (const y of [0.4, 1.4, 2.4, 3.4, 4.4])
    s += lineW([X + 0.1, y, z + 0.12], [X + 0.42 + (y % 0.3), y, z + 0.1], c.brick[1], 1.3);
  z += 0.24;
  const rebar = (x, y) =>
    [0, 0.16]
      .map((a) =>
        [0, 0.16]
          .map((b) =>
            lineW(
              [x + a, y + b, z],
              [x + a + (a - 0.08) * 0.3, y + b, z + 0.72 - a - b * 0.7],
              c.brick[1],
              1.2
            )
          )
          .join('')
      )
      .join('');
  const rail = (a, b, k) => {
    let o = '';
    for (let i = 0; i <= k; i++) {
      const q = [0, 1].map((j) => a[j] + ((b[j] - a[j]) * i) / k);
      o += lineW([...q, z], [...q, z + 0.85], c.lime[1], 1.8);
    }
    return (
      o + [0.42, 0.82].map((h) => lineW([...a, z + h], [...b, z + h], c.lime[1], 1.8)).join('')
    );
  };
  s += rail([0, 0], [X, 0], 3) + rail([0, 0], [0, D], 4) + rebar(0.3, 0.3) + rebar(2.9, 0.2);
  for (let i = 0; i < 3; i++) s += box(0.7, 1 + i * 0.03, z + i * 0.14, 1.9, 0.8, 0.12, c.wood);
  s +=
    person(2.9, 1.7, z, c, {
      pose: 'carry',
      skin: 3,
      vest: c.orange,
      hat: c.lime[2],
      front: plank(c),
    }) +
    person(1.3, 3.6, z, c, { pose: 'point', skin: 1, hat: '#fffdf2', flip: 1, shirt: '#8a9a5b' }) +
    rebar(0.3, D - 0.5) +
    rebar(2.9, D - 0.5) +
    rail([0, D], [X, D], 3);
  if (c.night) s += flood(0.2, D - 0.3, z + 2.2, c) + flood(X, 0.2, z + 2.2, c);
  return s + scaffold(c, D, H);
}
const flood = (x, y, z, c) => {
  const [a, b] = P(x, y, z);
  return (
    lineW([x, y, z - 1.5], [x, y, z], c.steel, 2.2) +
    glow(a, b, 62, 62, '#ffe3a6', 0.85) +
    `<path d="M${f1(a - 7)} ${f1(b - 3)}l12 -3l2 6l-12 3Z" fill="#fff3cf"/>`
  );
};
function scaffold(c, D, H) {
  const y0 = D + 0.12,
    y1 = D + 0.95,
    X = [2.45, 4.25, 6.1];
  let s = '';
  for (let f = 1; f <= 3; f++) {
    const z = f * H - 0.12;
    s += box(X[0] - 0.05, y0, z, X[2] - X[0] + 0.1 - (f === 3 ? 1.8 : 0), y1 - y0, 0.09, c.wood);
    s += lineW(
      [X[0], y0 + 0.4, z + 0.1],
      [X[2] - (f === 3 ? 1.8 : 0), y0 + 0.4, z + 0.1],
      c.wood[1],
      1,
      'opacity=".6"'
    );
    if (f === 1)
      s +=
        person(5.2, D + 0.5, z + 0.1, c, {
          pose: 'point',
          skin: 1,
          hat: '#fffdf2',
          flip: -1,
          noShadow: true,
        }) + box(3, y0 + 0.15, z + 0.09, 0.5, 0.4, 0.3, c.brick);
    if (f === 2)
      s += person(3.3, D + 0.55, z + 0.1, c, {
        pose: 'walk',
        skin: 0,
        vest: c.orange,
        hat: c.lime[2],
        noShadow: true,
      });
  }
  // ladder between the first two lifts
  for (const d of [0, 0.3])
    s += lineW([4.45 + d, y1 - 0.1, H - 0.05], [4.95 + d, y1 - 0.1, 2 * H + 0.35], c.orange, 1.7);
  for (let i = 1; i < 7; i++) {
    const k = i / 7;
    s += lineW(
      [4.45 + k * 0.5, y1 - 0.1, H + k * H],
      [4.75 + k * 0.5, y1 - 0.1, H + k * H],
      c.orange,
      1.3
    );
  }
  X.forEach((x, i) => {
    const top = i === 2 ? 2 * H + 1 : 3 * H + 0.95;
    s +=
      lineW([x, y1, 0], [x, y1, top], c.steel, 2.2) +
      T(x - 0.14, y1 - 0.12, x + 0.14, y1 + 0.12, 0.02, c.wood[1]);
  });
  for (let f = 1; f <= 3; f++) {
    const x1 = f === 3 ? X[1] : X[2];
    for (const h of [0.42, 0.84])
      s += lineW([X[0], y1, f * H + h], [x1, y1, f * H + h], c.steel, 1.5);
  }
  s +=
    lineW([X[0], y1, 0.1], [X[1], y1, H - 0.1], c.steel, 1.4) +
    lineW([X[1], y1, H], [X[2], y1, 2 * H - 0.1], c.steel, 1.4);
  // debris net, tied at the top, sagging at the bottom
  const a = P(X[0], y1, 3 * H + 0.86),
    b = P(X[1], y1, 3 * H + 0.86),
    d = P(X[1], y1, 2 * H + 0.2),
    e = P(X[0], y1, 2 * H + 0.05);
  s += `<path d="M${a.map(f1)}L${b.map(f1)}L${d.map(f1)}q-9 7 -17 -5q-8 5 -17 -8q-6 3 ${f1(e[0] - d[0] + 34)} ${f1(e[1] - d[1] + 13)}Z" fill="${c.lime[2]}" opacity=".5"/>`;
  for (let i = 1; i < 4; i++)
    s += seg(
      [a[0] + ((b[0] - a[0]) * i) / 4, a[1] + ((b[1] - a[1]) * i) / 4],
      [e[0] + ((d[0] - e[0]) * i) / 4, e[1] + ((d[1] - e[1]) * i) / 4 - 2],
      c.lime[1],
      0.9,
      'opacity=".6"'
    );
  return s;
}
export function crane(c, h = 11.4, reach = 8.2, drop = 3.2) {
  const w = 0.6,
    y = w / 2,
    g = c.lime[1],
    g2 = c.lime[2],
    cab = c.steel;
  let s = '';
  for (const [x, q] of [
    [0, w],
    [w, 0],
    [w, w],
  ])
    s += lineW([x, q, 0], [x, q, h], x && q ? g : g2, 2.8);
  for (let z = 0.2, i = 0; z < h - 0.4; z += 0.72, i++) {
    const a = i % 2;
    s +=
      lineW([a ? w : 0, w, z], [a ? 0 : w, w, z + 0.72], g, 1.3) +
      lineW([w, a ? 0 : w, z], [w, a ? w : 0, z + 0.72], g2, 1.3);
    if (i % 4 === 3)
      s += lineW([0, w, z], [w, w, z], g, 2.4) + lineW([w, w, z], [w, 0, z], g2, 2.4);
  }
  s +=
    lineW([y, y, h + 2], [reach * 0.72, y, h + 0.45], cab, 1.2) +
    lineW([y, y, h + 2], [reach * 0.36, y, h + 0.45], cab, 1.2) +
    lineW([y, y, h + 2], [-2.9, y, h + 0.3], cab, 1.2);
  s +=
    lineW([0, y, h], [y, y, h + 2], g, 2.4) +
    lineW([w, y, h], [y, y, h + 2], g, 2.4) +
    lineW([0.12, y, h + 0.8], [w - 0.12, y, h + 0.8], g, 1.4);
  for (let i = 0; i < 3; i++)
    s += box(-3.3 + i * 0.34, -0.02, h - 0.85, 0.3, w + 0.04, 0.8, c.conc);
  s +=
    lineW([-3.3, w, h], [reach, w, h], g, 2.4) +
    lineW([-3.3, 0, h], [reach, 0, h], g2, 1.8) +
    lineW([w, y, h + 0.42], [reach - 0.3, y, h + 0.42], g2, 1.8) +
    lineW([reach - 0.3, y, h + 0.42], [reach, w, h], g, 1.6);
  for (let x = 0.7, i = 0; x < reach - 0.3; x += 0.42, i++)
    s += lineW(
      [x, i % 2 ? w : y, i % 2 ? h : h + 0.42],
      [Math.min(reach, x + 0.42), i % 2 ? y : w, i % 2 ? h + 0.42 : h],
      g,
      1.1
    );
  for (let x = -2.8; x < 0; x += 0.55) s += lineW([x, 0, h], [x + 0.3, w, h], g2, 1);
  s +=
    box(w, 0.1, h - 1.25, 0.72, 0.62, 1, c.white) +
    R(w + 0.72, 0.18, 0.62, h - 0.95, h - 0.4, c.night ? c.lit : c.glass) +
    L(0.72, w + 0.12, w + 0.6, h - 0.95, h - 0.4, c.night ? c.lit : c.glass) +
    lineW([w, 0.72, h - 1.25], [w + 0.72, 0.72, h - 1.25], c.forest[2], 2);
  if (c.night) s += beacon(y, y, h + 2.05) + beacon(reach, y, h + 0.45);
  const lx = reach - 1.7,
    [ax, ay] = P(lx, y, h),
    dy = drop * U,
    id = 'h' + ++n;
  s += box(lx - 0.25, 0.02, h - 0.14, 0.5, w, 0.12, c.forest);
  const sling = `<g transform="translate(${f1(ax)} ${f1(ay + dy)})"><path d="M-4 -3h8l-2 7h-4z" fill="${c.orange}"/><path d="M0 4v3q4 0 3.4 3.4" stroke="${c.ink}" stroke-width="1.6" fill="none"/><path d="M1 9L-23 23.6M1 9L25 21.6M1 9L-3 32" stroke="${cab}" stroke-width="1.1"/><g transform="translate(1 34)">${box(-0.75, -0.5, 0, 1.5, 1, 0.12, c.wood)}${box(-0.7, -0.45, 0.12, 1.4, 0.9, 0.36, c.brick)}${box(-0.62, -0.38, 0.48, 1.05, 0.8, 0.18, c.brick)}${lineW([-0.2, 0.45, 0.14], [-0.2, 0.45, 0.62], c.ink, 1)}${lineW([0.35, 0.45, 0.14], [0.35, 0.45, 0.5], c.ink, 1)}</g></g>`;
  return (
    s +
    `<clipPath id="${id}"><rect x="${f1(ax - 70)}" y="${f1(ay)}" width="140" height="420"/></clipPath><g clip-path="url(#${id})"><g class="hoist"><path d="M${f1(ax - 1.4)} ${f1(ay - 90)}V${f1(ay + dy)}M${f1(ax + 1.8)} ${f1(ay - 90)}V${f1(ay + dy)}" stroke="${cab}" stroke-width=".9"/>${sling}</g></g>`
  );
}
const beacon = (x, y, z) => {
  const [a, b] = P(x, y, z);
  return (
    glow(a, b, 17, 17, '#ff6a4d', 0.9, 'beacon') +
    `<circle cx="${f1(a)}" cy="${f1(b)}" r="2.6" fill="#ff8d70"/>`
  );
};
function cabin(c) {
  let s = shadow(c, 6.95, 0.2, 9, 3.4) + box(7, 0.1, 0.16, 1.5, 3, 1.35, c.white);
  s +=
    [0.5, 1, 2.6, 2.9].map((y) => lineW([8.5, y, 0.2], [8.5, y, 1.45], c.sage[2], 1)).join('') +
    R(8.51, 1.9, 2.5, 0.16, 1.28, c.forest[2]) +
    R(8.51, 0.45, 1.4, 0.62, 1.2, c.night ? c.lit : c.glass) +
    lineW([8.52, 0.92, 0.62], [8.52, 0.92, 1.2], c.white[0], 1.2) +
    R(8.51, 0, 3.1, 1.36, 1.5, c.lime[2]) +
    L(3.11, 7.3, 8.1, 0.7, 1.15, '#fdfdf6') +
    L(3.12, 7.36, 7.62, 0.8, 1.05, c.orange) +
    [0.95, 0.84].map((z) => lineW([7.7, 3.12, z], [8.02, 3.12, z], c.sage[1], 1)).join('');
  return s + box(8.5, 1.9, 0, 0.35, 0.6, 0.12, c.steel ? c.conc : c.conc);
}
const toilet = (c) =>
  shadow(c, 7.25, 3.85, 8.3, 4.8) +
  box(7.2, 3.8, 0.05, 0.75, 0.8, 1.35, c.forest) +
  R(7.96, 3.9, 4.5, 0.1, 1.2, c.lime[2]) +
  R(7.97, 4.05, 4.35, 1.02, 1.12, c.white[0]) +
  T(7.24, 3.84, 7.92, 4.56, 1.42, c.white[0]);
function heap(x, y, c, m, s = 1) {
  return at(
    x,
    y,
    0,
    `<g transform="scale(${s})"><ellipse cx="4" cy="1" rx="36" ry="11" fill="${c.ink}" opacity="${c.shade}"/><path d="M-34 0C-26 -9 -17 -21 -6 -25C1 -27 6 -22 13 -15C20 -9 29 -4 33 1C20 9 -20 9 -34 0Z" fill="${m[2]}"/><path d="M-6 -25C1 -27 6 -22 13 -15C20 -9 29 -4 33 1C24 6 12 7 2 7C8 -4 1 -14 -6 -25Z" fill="${m[1]}"/><path d="M-22 -4q3 -3 5 -3M-13 -11q2 -3 5 -3M-16 2q4 -1 7 0" stroke="${m[1]}" stroke-width="1.4" fill="none" stroke-linecap="round"/><path d="M-11 -20L-25 -41" stroke="${c.wood[1]}" stroke-width="2.2" stroke-linecap="round"/><path d="M-9 -23l-6 1l1 8l7 3l2 -9z" fill="${c.steel}"/></g>`
  );
}
const mixer = (x, y, c) =>
  at(
    x,
    y,
    0,
    `<ellipse cx="2" cy="1" rx="17" ry="5" fill="${c.ink}" opacity="${c.shade}"/><path d="M-9 0L-3 -16L9 0M-3 -16L11 -13" stroke="${c.steel}" stroke-width="2.2" fill="none"/><g transform="rotate(-24 0 -20)"><path d="M-12 -14C-14 -20 -11 -28 -6 -30H8C13 -28 14 -20 12 -14L6 -6H-6Z" fill="${c.orange}" transform="translate(0 -2)"/><path d="M2 -32H8C13 -30 14 -22 12 -16L6 -8H2Z" fill="${c.ink}" opacity=".14"/><ellipse cx="1" cy="-32" rx="7.4" ry="2.6" fill="${c.dark}"/></g><circle cx="9" cy="-2.6" r="3.6" fill="${c.ink}"/><circle cx="9" cy="-2.6" r="1.2" fill="${c.conc[0]}"/>`
  );
function fence(c, pts2, { banner } = {}) {
  let s = '';
  pts2.forEach(([a, b], i) => {
    const w = 0.98;
    s += poly(
      [P(...a, 0.1), P(...b, 0.1), P(...b, 1.12), P(...a, 1.12)],
      banner === i ? c.lime[2] : c.steel,
      banner === i ? 'opacity=".94"' : 'opacity=".16"'
    );
    const m = (t, z) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z];
    if (banner !== i)
      for (let k = 1; k < 8; k++)
        s += lineW(m(k / 8, 0.12), m(k / 8, 1.1), c.steel, 0.7, 'opacity=".55"');
    s +=
      lineW(m(0, 1.12), m(1, 1.12), c.steel, 1.6) +
      lineW(m(0, 0.1), m(1, 0.1), c.steel, 1.3) +
      lineW(m(0, 0), m(0, w + 0.18), c.steel, 2) +
      lineW(m(1, 0), m(1, w + 0.18), c.steel, 2) +
      box(a[0] - 0.12, a[1] - 0.12, 0, 0.26, 0.26, 0.12, c.conc);
  });
  return s;
}
export const siteGround = (c) =>
  `<path d="${smooth([P(-3, -1), P(3, -1.8), P(9, -1.6), P(10.6, 0.6), P(10.8, 3), P(10.9, 6), P(10.6, 8.6), P(9, 9.7), P(3, 9.3), P(-3.4, 9.2), P(-4.4, 4)])}" fill="${c.dirt}"/>`;
export const access = (c, body, tyres) =>
  `<path d="${body}" fill="${c.dirt}"/>${tyres.map((d) => `<path d="${d}" stroke="${c.track}" stroke-width="4.4" fill="none" stroke-dasharray="6 2.4" opacity=".7"/>`).join('')}`;
export function site(c) {
  const g = (i) => [
    [-2.6 + i * 1.95, 8.7],
    [-0.75 + i * 1.95, 8.7],
  ];
  let s = '';
  s += `<g transform="translate(-14 -112)">${crane(c)}</g>` + building(c);
  s +=
    cabin(c) +
    toilet(c) +
    person(9.1, 1.5, 0, c, {
      pose: 'lean',
      skin: 3,
      vest: c.orange,
      hat: c.lime[2],
      shirt: '#8f5b45',
    }) +
    `<g>${person(9.25, 2.9, 0, c, { pose: 'hips', skin: 0, bare: true, vest: '#50727a', shirt: '#e8ebe0', legs: '#4b5a68', flip: -1 })}</g>`;
  s +=
    box(6.8, 5.7, 0, 1.1, 0.9, 0.12, c.wood) +
    box(6.85, 5.75, 0.12, 1, 0.8, 0.5, c.brick) +
    box(6.85, 5.75, 0.62, 0.55, 0.8, 0.18, c.brick) +
    rows('R', 7.86, 5.8, 6.5, 0.12, 0.6, c, 5, 6);
  s +=
    heap(0.6, 7.3, c, c.sand) +
    mixer(2.6, 7.2, c) +
    person(3.7, 7.5, 0, c, {
      pose: 'crouch',
      skin: 2,
      hat: '#fffdf2',
      vest: c.lime[2],
      flip: -1,
      shirt: '#6d7f8c',
    });
  for (let i = 0; i < 6; i++)
    s += lineW(
      [4.9, 7.1 + i * 0.09, 0.08 + (i % 2) * 0.07],
      [6.9 + (i % 3) * 0.14, 7.1 + i * 0.09, 0.08 + (i % 2) * 0.07],
      i % 2 ? c.brick[1] : c.steel,
      1.5
    );
  s +=
    person(8.7, 5.9, 0, c, {
      pose: 'push',
      skin: 1,
      vest: c.orange,
      hat: '#fffdf2',
      front: barrow(c),
      flip: -1,
    }) + at(10.1, 3.9, 0, dog(c));
  s +=
    fence(c, [0, 1, 2, 3, 4].map(g), { banner: 2 }) +
    fence(
      c,
      [
        [
          [9.5, -0.6],
          [9.5, 1.1],
        ],
        [
          [9.5, 7.2],
          [9.5, 8.7],
        ],
        [
          [7.35, 8.75],
          [9.4, 8.7],
        ],
      ].slice(1)
    );
  return s + cone(9.9, 4.9, c) + cone(9.9, 7.3, c) + cone(10.4, 8, c, 78);
}

// ——— the block of flats, the depot and the street
export function flats(c) {
  const W = 3.8,
    D = 3.8,
    F = 1.28,
    N = 5,
    wall = [c.sage[0], c.sage[1], c.sage[2]];
  let s = shadow(c, 0.4, 0.4, W + 1.5, D + 0.5) + box(0, 0, 0, W, D, N * F + 0.35, wall);
  // two flats insulated by their owners, each in another colour
  s +=
    L(D + 0.01, 0, 1.9, 2 * F + 0.12, 3 * F + 0.12, c.sand[2]) +
    R(W + 0.01, 1.9, D, F + 0.12, 2 * F + 0.12, c.brick[2], 'opacity=".55"');
  s +=
    T(0.2, 0.2, W - 0.2, D - 0.2, N * F + 0.35, c.sage[1]) +
    box(0.7, 0.8, N * F + 0.35, 1.2, 1, 0.62, c.white) +
    R(1.91, 1.1, 1.5, N * F + 0.36, N * F + 0.86, c.forest[2]) +
    box(2.7, 0.6, N * F + 0.35, 0.3, 0.3, 0.6, c.brick) +
    lineW([2.5, 2.7, N * F + 0.35], [2.5, 2.7, N * F + 1.7], c.steel, 1.5) +
    [1.6, 1.4, 1.2]
      .map((z, i) =>
        lineW([2.2 - i * 0.08, 2.7, N * F + z], [2.8 + i * 0.08, 2.7, N * F + z], c.steel, 1.2)
      )
      .join('');
  const lit = (k) => c.night && 'a cd g  jk m  pq s'.includes(k);
  const pane = (F3, fix, a, w, z, k, cur) => {
    const on = lit(k);
    let o =
      F3 === 'L'
        ? L(fix, a, a + w, z, z + 0.72, c.white[0]) +
          L(fix + 0.01, a + 0.06, a + w - 0.06, z + 0.06, z + 0.66, on ? c.lit : c.glass)
        : R(fix, a, a + w, z, z + 0.72, c.white[0]) +
          R(fix + 0.01, a + 0.06, a + w - 0.06, z + 0.06, z + 0.66, on ? c.lit : c.glass);
    if (cur)
      o +=
        F3 === 'L'
          ? L(
              fix + 0.02,
              a + 0.06,
              a + 0.06 + w * cur,
              z + 0.06,
              z + 0.66,
              c.cloth[0],
              'opacity=".8"'
            )
          : R(
              fix + 0.02,
              a + 0.06,
              a + 0.06 + w * cur,
              z + 0.06,
              z + 0.66,
              c.cloth[0],
              'opacity=".8"'
            );
    return (
      o +
      (F3 === 'L'
        ? lineW(
            [a + w / 2, fix + 0.02, z + 0.06],
            [a + w / 2, fix + 0.02, z + 0.66],
            c.white[0],
            1.1
          )
        : lineW(
            [fix + 0.02, a + w / 2, z + 0.06],
            [fix + 0.02, a + w / 2, z + 0.66],
            c.white[0],
            1.1
          ))
    );
  };
  const keys = 'abcdefghijklmnopqrs';
  let k = 0;
  for (let f = N - 1; f >= 0; f--) {
    const z = f * F + 0.42;
    for (const [a, w] of [
      [0.35, 0.95],
      [1.65, 0.5],
      [2.5, 0.95],
    ]) {
      if (w === 0.5) s += L(D + 0.02, a, a + w, z + 0.22, z + 0.7, lit(keys[k]) ? c.lit : c.glass);
      else s += pane('L', D + 0.02, a, w, z, keys[k % 19], [0, 0.34, 0, 0.42][(k * 3) % 4]);
      k++;
    }
    s += pane('R', W + 0.02, 0.3, 0.75, z, keys[(k * 2) % 19], k % 3 ? 0.3 : 0);
  }
  s += lineW([1.5, D + 0.03, 0], [1.5, D + 0.03, N * F + 0.2], c.sage[2], 1.6);
  for (let f = N - 1; f >= 1; f--) {
    const z = f * F + 0.2,
      y0 = 1.55,
      y1 = 3.35,
      x = W,
      d = 0.62,
      closed = f === 3 || f === 1;
    s +=
      R(x + 0.02, y0 + 0.1, y1 - 0.1, z, z + 0.95, lit(keys[f * 3]) ? c.lit : c.open) +
      box(x, y0, z - 0.1, d, y1 - y0, 0.1, c.conc);
    if (closed) {
      s +=
        box(x, y0, z, d, y1 - y0, 0.42, f === 3 ? c.white : [c.wood[0], c.wood[1], c.wood[2]]) +
        poly(
          [
            P(x + d, y1, z + 0.42),
            P(x + d, y0, z + 0.42),
            P(x + d, y0, z + 1),
            P(x + d, y1, z + 1),
          ],
          lit(keys[f * 2]) ? c.lit : c.glass
        ) +
        poly(
          [P(x, y1, z + 0.42), P(x + d, y1, z + 0.42), P(x + d, y1, z + 1), P(x, y1, z + 1)],
          c.glass
        ) +
        [0, 0.33, 0.66, 1]
          .map((t) =>
            lineW(
              [x + d, y0 + (y1 - y0) * t, z + 0.42],
              [x + d, y0 + (y1 - y0) * t, z + 1],
              c.white[0],
              1.3
            )
          )
          .join('') +
        T(x, y0, x + d, y1, z + 1, c.conc[0]);
    } else {
      if (f === 2) {
        s += lineW(
          [x + d * 0.6, y0 + 0.05, z + 0.88],
          [x + d * 0.6, y1 - 0.05, z + 0.88],
          c.steel,
          1
        );
        [
          [0.15, 0.3, 0.42, 0],
          [0.55, 0.34, 0.5, 1],
          [0.98, 0.26, 0.36, 2],
          [1.32, 0.3, 0.46, 0],
        ].forEach(
          ([a, w, h, m]) =>
            (s += R(x + d * 0.6, y0 + a, y0 + a + w, z + 0.88 - h, z + 0.88, c.cloth[m]))
        );
      }
      s += [0.3, 0.55]
        .map(
          (h) =>
            lineW([x + d, y0, z + h], [x + d, y1, z + h], c.forest[2], 1.3) +
            lineW([x, y1, z + h], [x + d, y1, z + h], c.forest[2], 1.3)
        )
        .join('');
      for (let i = 0; i <= 6; i++)
        s += lineW(
          [x + d, y0 + ((y1 - y0) * i) / 6, z],
          [x + d, y0 + ((y1 - y0) * i) / 6, z + 0.55],
          c.forest[2],
          1
        );
      if (f === 4)
        for (const y of [1.8, 2.2, 2.9])
          s += at(
            x + d,
            y,
            z + 0.5,
            `<path d="${blob(0, -3, 6, 4, f * 7 + y * 100, 0.4, 7)}" fill="${c.leaf[1]}"/><circle cx="-2" cy="-5" r="1.4" fill="${c.cloth[3]}"/><circle cx="2.6" cy="-3.6" r="1.3" fill="${c.orange}"/>`
          );
    }
  }
  for (const [y, f] of [
    [0.95, 4.35],
    [3.55, 2.6],
  ])
    s += at(
      W + 0.05,
      y,
      f,
      `<path d="M0 0L5 1" stroke="${c.steel}" stroke-width="1.4"/><ellipse cx="7" cy="-1" rx="3.4" ry="5" fill="${c.white[0]}" transform="rotate(18 7 -1)"/>`
    );
  return s + R(W + 0.02, 2, 2.9, 0, 0.98, c.forest[2]) + box(W, 1.75, 1.05, 0.7, 1.4, 0.08, c.conc);
}
export function warehouse(c) {
  const W = 5,
    D = 7,
    H = 2.7;
  let s =
    shadow(c, 0.2, 0.2, W + 0.35, D + 0.35) +
    box(0, 0, 0, W, D, H, c.white) +
    T(0.18, 0.18, W - 0.18, D - 0.18, H, c.sage[0]);
  for (let y = 0.9; y < D - 0.3; y += 0.95)
    s += lineW([0.25, y, H], [W - 0.25, y, H], c.sage[2], 1);
  s +=
    box(1.1, 0.9, H, 2.2, 0.8, 0.2, [c.night ? c.lit : c.glass, c.sage[1], c.sage[2]]) +
    box(1.5, 3.1, H, 2.2, 0.8, 0.2, [c.glass, c.sage[1], c.sage[2]]) +
    box(0.9, 5.2, H, 1.1, 0.9, 0.5, c.conc) +
    T(1.05, 5.35, 1.85, 5.95, H + 0.51, c.sage[1]) +
    box(3.6, 5.4, H, 0.35, 0.35, 0.55, c.steel && c.conc);
  s += L(D, 0, W, H - 0.32, H, c.lime[1]) + R(W, 0, D, H - 0.32, H, c.lime[2]);
  for (let x = 0.7; x < W; x += 0.7) s += lineW([x, D, 0.1], [x, D, H - 0.35], c.white[2], 1);
  for (const [x, w, on] of [
    [0.55, 1.1, 1],
    [2.1, 1.1, 0],
    [3.65, 0.8, 1],
  ])
    s +=
      L(D + 0.01, x, x + w, 1.25, 1.95, c.forest[2]) +
      L(D + 0.02, x + 0.06, x + w - 0.06, 1.31, 1.89, on && c.night ? c.lit : c.glass) +
      lineW([x + w / 2, D + 0.03, 1.31], [x + w / 2, D + 0.03, 1.89], c.forest[2], 1.2);
  // closed shutter, open door with racks behind it, staff door
  s += R(W + 0.01, 0.5, 2, 0, 1.85, c.sage[2]);
  for (let z = 0.2; z < 1.8; z += 0.2)
    s += lineW([W + 0.02, 0.5, z], [W + 0.02, 2, z], c.sage[1], 1);
  s +=
    R(W + 0.01, 2.6, 4.4, 0, 1.95, c.night ? '#5a4a2c' : c.dark) +
    R(W + 0.02, 2.6, 4.4, 1.7, 1.95, c.sage[2]);
  for (const z of [0.55, 1.1]) s += lineW([W + 0.02, 2.7, z], [W + 0.02, 4.3, z], c.orange, 1.8);
  for (const [y, z, w, h, m] of [
    [2.8, 0, 0.5, 0.36, 'wood'],
    [3.5, 0, 0.6, 0.42, 'brick'],
    [2.75, 0.58, 0.6, 0.34, 'sand'],
    [3.6, 0.58, 0.4, 0.4, 'wood'],
    [3.1, 1.13, 0.7, 0.36, 'wood'],
  ])
    s += R(W + 0.02, y, y + w, z, z + h, c[m][2]);
  s +=
    R(W + 0.01, 5.1, 5.7, 0, 1.25, c.forest[2]) +
    R(W + 0.02, 5.2, 5.6, 0.72, 1.12, c.night ? c.lit : c.glass) +
    box(W, 5, 1.35, 0.4, 0.8, 0.06, c.forest) +
    R(W + 0.01, 6, 6.7, 0.75, 1.3, c.glass);
  const [a, b] = P(W + 0.02, 4.55, H - 0.64);
  return (
    s +
    `<g transform="matrix(.894 -.447 0 1 ${f1(a)} ${f1(b)})"><text x="0" y="8" font-family="Inter,system-ui,sans-serif" font-weight="700" font-size="12" letter-spacing="1.4" fill="${c.night ? '#e3e3e3' : c.forest[1]}">DEPOZIT</text></g>` +
    (c.night ? glow(...P(W + 1.1, 3.5), 100, 48, '#ffd483', 0.5) : '')
  );
}
export const LIFT = { x: 6.1, w: 0.86, y0: 1.1, y1: 4.1, len: 2.62 }; // stays inside the yard: x 6.1–6.96
export function forklift(c) {
  // drives along y, forks towards +y
  const w = LIFT.w,
    body = [c.orange, c.night ? '#7d5722' : '#b97a27', c.night ? '#9c6d2b' : '#cf8a2f'];
  let s = shadow(c, 0.05, 0.05, w + 0.35, 2.65);
  s +=
    lineW([0.06, 1.1, 0.6], [0.06, 1.0, 1.95], c.ink, 2) +
    lineW([w - 0.06, 0.12, 0.8], [w - 0.06, 0.2, 1.95], c.ink, 2) +
    box(0, 0, 0.16, w, 0.42, 0.72, body) +
    box(0, 0.42, 0.16, w, 0.86, 0.42, body) +
    box(0.1, 0.36, 0.7, w - 0.2, 0.12, 0.42, c.forest);
  s += at(
    w * 0.5,
    0.72,
    0.62,
    `<g transform="scale(-1 1)"><path d="M-3 2L6 3L7 8" stroke="#33504a" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M-4.6 -11.6C-2 -13 2.4 -13 4.8 -11.4L4.2 1C2 2 -2 2 -4 1Z" fill="${c.lime[2]}"/><path d="M-4.4 -4.4C-2 -3.6 2 -3.6 4.4 -4.4M-2.4 -12.2L-2 -4M2.6 -12.2L2.2 -4" stroke="#fffdf2" stroke-width="1.2" fill="none"/><path d="M3.8 -10L7 -5L12 -4" stroke="#5f7d84" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="-4" r="1.6" fill="${c.skin[2]}"/><path d="M-1 -11h3v-3h-3z" fill="${c.skin[2]}"/><ellipse cx=".9" cy="-16.6" rx="3.2" ry="3.7" fill="${c.skin[2]}"/><path d="M-4 -17.4C-4.4 -23 5 -23.6 5.4 -18L7.4 -17.4C4 -16.6 -1 -16.6 -4 -17.4Z" fill="#fffdf2"/></g>`
  );
  s +=
    lineW([w * 0.36, 1.12, 0.58], [w * 0.42, 0.98, 0.98], c.ink, 1.6) +
    lineW([w - 0.06, 1.24, 0.6], [w - 0.06, 1.02, 1.95], c.ink, 2) +
    lineW([0.06, 0.12, 0.8], [0.06, 0.2, 1.95], c.ink, 2, 'opacity="0"');
  s +=
    poly(
      [P(0, 0.16, 1.96), P(w, 0.16, 1.96), P(w, 1.06, 1.96), P(0, 1.06, 1.96)],
      'none',
      `stroke="${c.ink}" stroke-width="2.2" stroke-linejoin="round"`
    ) + [0.38, 0.61, 0.84].map((y) => lineW([0, y, 1.96], [w, y, 1.96], c.ink, 1.4)).join('');
  s += wheel(c, w + 0.01, 0.3, 0.2) + wheel(c, w + 0.01, 1.08, 0.25);
  for (const x of [0.16, w - 0.16]) s += lineW([x, 1.36, 0.08], [x, 1.36, 2.2], c.steel, 2.4);
  s +=
    lineW([0.16, 1.36, 2.18], [w - 0.16, 1.36, 2.18], c.steel, 2) +
    lineW([0.16, 1.36, 1.1], [w - 0.16, 1.36, 1.1], c.steel, 1.8);
  return (
    s +
    box(-0.04, 1.46, 0.2, w + 0.08, 1.1, 0.12, c.wood) +
    box(0.02, 1.52, 0.32, w - 0.06, 0.98, 0.42, c.sand) +
    box(0.02, 1.52, 0.74, w - 0.06, 0.55, 0.36, c.sand) +
    lineW([w - 0.03, 1.8, 0.33], [w - 0.03, 1.8, 1.1], c.ink, 1.1) +
    lineW([0.02, 1.8, 1.1], [w - 0.03, 1.8, 1.1], c.ink, 1.1)
  );
}
export const TRUCK = { x: 10.05, w: 1.36, len: 5.3, h: 1.75, from: -9, to: 24 }; // right-hand lane, x 10.05–11.41
export function truck(c) {
  // a flatbed with bricks for the site, drives along y towards the viewer's left
  const w = TRUCK.w,
    cab = c.forest;
  let s = shadow(c, 0.05, 0, w + 0.45, 5.35);
  if (c.night) {
    const i = 'b' + ++n,
      [a, b] = P(w / 2, 5.3),
      [d, e] = P(w / 2, 9.4);
    s +=
      `<linearGradient id="${i}" gradientUnits="userSpaceOnUse" x1="${a}" y1="${b}" x2="${d}" y2="${e}"><stop stop-color="#ffe3a6" stop-opacity=".42"/><stop offset="1" stop-color="#ffe3a6" stop-opacity="0"/></linearGradient>` +
      poly([P(0.05, 5.3), P(w - 0.05, 5.3), P(w + 0.25, 9.4), P(-0.15, 9.4)], `url(#${i})`);
  }
  s +=
    box(0.1, 0.1, 0.3, w - 0.2, 3.9, 0.14, [c.steel, c.ink, c.ink]) +
    box(0, 0, 0.46, w, 3.55, 0.1, c.wood) +
    R(w + 0.01, 0, 3.55, 0.4, 0.62, c.lime[2]) +
    L(3.56, 0, w, 0.4, 0.62, c.lime[1]);
  for (const [y, h, x1] of [
    [0.18, 0.62, 1],
    [1.34, 0.62, 1],
    [2.5, 0.4, 0.62],
  ])
    s +=
      box(0.12, y, 0.56, w - 0.24, 0.96, 0.08, c.wood) +
      box(0.16, y + 0.03, 0.64, w - 0.32, 0.9, h, c.brick) +
      (x1 < 1 ? box(0.16, y + 0.03, 1.04, (w - 0.32) * x1, 0.5, 0.2, c.brick) : '') +
      rows('R', w - 0.15, y + 0.05, y + 0.92, 0.64, 0.64 + h, c, 40 + y * 10, 5) +
      (x1 === 1
        ? lineW([w - 0.15, y + 0.48, 0.64], [w - 0.15, y + 0.48, 1.26], c.ink, 1.1) +
          lineW([0.16, y + 0.48, 1.26], [w - 0.15, y + 0.48, 1.26], c.ink, 1.1)
        : '');
  s += box(0.02, 3.6, 0.56, w - 0.04, 0.06, 0.8, [c.steel, c.steel, c.steel]);
  // cab: raked windscreen, door, mirror, bumper
  const y0 = 3.8,
    y1 = 5.2,
    hip = 1.02,
    top = TRUCK.h,
    rk = 0.24;
  const side = (pts3, f, e) =>
    poly(
      pts3.map(([y, z]) => P(w, y, z)),
      f,
      e
    );
  s +=
    L(y1, 0, w, 0.3, hip, cab[1]) +
    poly([P(0, y1, hip), P(w, y1, hip), P(w, y1 - rk, top), P(0, y1 - rk, top)], cab[1]) +
    poly(
      [
        P(0.1, y1 - 0.03, hip + 0.06),
        P(w - 0.1, y1 - 0.03, hip + 0.06),
        P(w - 0.13, y1 - rk + 0.04, top - 0.1),
        P(0.13, y1 - rk + 0.04, top - 0.1),
      ],
      c.night ? '#3a3a38' : '#b9ccc4'
    );
  s +=
    side(
      [
        [y0, 0.3],
        [y1, 0.3],
        [y1, hip],
        [y1 - rk, top],
        [y0, top],
      ],
      cab[2]
    ) +
    T(0, y0, w, y1 - rk, top, cab[0]) +
    side(
      [
        [y0 + 0.55, hip],
        [y1 - 0.12, hip],
        [y1 - rk - 0.06, top - 0.12],
        [y0 + 0.55, top - 0.12],
      ],
      c.night ? '#4a4a46' : '#a9bfb6'
    ) +
    side(
      [
        [y0 + 0.47, 0.42],
        [y0 + 0.47, top - 0.08],
      ],
      'none',
      `stroke="${cab[1]}" stroke-width="1.2"`
    ) +
    lineW([w + 0.01, y0 + 0.62, 0.9], [w + 0.01, y0 + 0.82, 0.9], c.conc[0], 1.6);
  s +=
    poly(
      [
        P(0.2, y1 - 0.02, hip + 0.1),
        P(0.55, y1 - 0.02, hip + 0.1),
        P(0.36, y1 - rk, top - 0.14),
        P(0.2, y1 - rk, top - 0.14),
      ],
      '#fff',
      'opacity=".22"'
    ) +
    L(y1 + 0.02, 0.32, w - 0.32, 0.56, 0.9, c.night ? '#262626' : '#2f564c') +
    [0.64, 0.73, 0.82]
      .map((z) => lineW([0.38, y1 + 0.03, z], [w - 0.38, y1 + 0.03, z], cab[0], 1))
      .join('') +
    box(-0.02, y1, 0.22, w + 0.04, 0.1, 0.2, c.conc);
  for (const x of [0.07, w - 0.29])
    s +=
      L(y1 + 0.03, x, x + 0.22, 0.6, 0.78, c.night ? '#fff3cf' : '#f8e9b8') +
      (c.night ? glow(...P(x + 0.11, y1 + 0.03, 0.68), 14, 14, '#ffe3a6', 0.9) : '');
  s +=
    lineW([w, y1 - 0.12, hip + 0.42], [w + 0.2, y1 + 0.02, hip + 0.42], c.ink, 1.4) +
    box(w + 0.14, y1 - 0.02, hip + 0.14, 0.05, 0.12, 0.34, [c.ink, c.ink, c.ink]);
  for (const y of [0.75, 1.42, 4.42]) s += `<g>${wheel(c, w + 0.02, y, 0.32)}</g>`;
  return s;
}
const ROAD = [9.8, 13.1];
export function street(c) {
  // under everything in the depot's group
  let s =
    T(5, -14, 9, 8.4, 0, c.yard) +
    T(9, -40, 9.8, 40, 0, c.walk) +
    R(9.8, -40, 40, -0.12, 0, c.curb) +
    T(ROAD[0], -40, ROAD[1], 40, -0.1, c.road) +
    T(ROAD[1], -40, ROAD[1] + 0.9, 40, 0, c.walk) +
    L(8.4, 5, 9, -0.06, 0, c.curb);
  for (let y = -38; y < 40; y += 0.98) s += lineW([9, y, 0], [9.8, y, 0], c.curb, 1);
  s += T(9.02, 2.2, 9.8, 4.8, 0.005, c.yard);
  for (let y = -39; y < 40; y += 2.1) s += T(11.44, y, 11.54, y + 1.1, -0.1, c.dash);
  s +=
    `<path d="${blob(...P(12.2, 12.6), 26, 8, 71, 0.4)}" fill="${c.curb}" opacity=".5"/>` +
    lineW([5.75, 0.4, 0], [5.75, 6.6, 0], c.orange, 1.6, 'opacity=".55" stroke-dasharray="9 6"') +
    lineW([7.35, 0.4, 0], [7.35, 6.6, 0], c.orange, 1.6, 'opacity=".55" stroke-dasharray="9 6"');
  return s;
}
export function depot(c) {
  let s =
    `<g transform="translate(${P(-5.6, -3.2).map(f1).join(' ')})">${flats(c)}</g>` +
    tree(-3.7, 2.1, c, 0.95, 3) +
    tree(-2.6, 3.4, c, 0.75, 8) +
    bush(-1.4, 4.9, c, 0.8, 4) +
    warehouse(c);
  s += `<g class="lift">${at(LIFT.x, LIFT.y0, 0, forklift(c))}</g>`;
  for (const [x, y, k] of [
    [5.7, 7.1, 5],
    [6.9, 7.2, 2],
  ]) {
    s += shadow(c, x, y, x + 1.2, y + 1);
    for (let i = 0; i < k; i++) s += box(x + (i % 2) * 0.04, y, i * 0.17, 1, 0.8, 0.11, c.wood);
  }
  return (
    s +
    person(8.35, 4.7, 0, c, {
      pose: 'read',
      skin: 0,
      bare: true,
      vest: c.lime[2],
      legs: '#4b5a68',
      front: clip,
      flip: -1,
    }) +
    tree(9.35, -2.4, c, 0.72, 6) +
    lamp(9.45, 1.3, c) +
    tree(9.35, 6.6, c, 0.66, 12) +
    lamp(9.45, 11.8, c)
  );
}
export const truckLane = (c, y) => `<g class="truck">${at(TRUCK.x, y, -0.1, truck(c))}</g>`;
export const pickup = (c) => {
  const m = [c.white[0], c.white[1], c.white[2]],
    w = 1.05;
  let s = shadow(c, 0.05, 0.05, w + 0.35, 3);
  s +=
    box(0, 0, 0.24, w, 1.35, 0.42, m) +
    T(0.1, 0.1, w - 0.1, 1.28, 0.67, c.dark) +
    box(0.2, 0.2, 0.5, 0.5, 0.8, 0.3, c.wood) +
    R(w, 0, 1.35, 0.24, 0.66, m[2]) +
    box(0, 1.35, 0.24, w, 1.55, 0.42, m) +
    poly([P(w, 1.35, 0.66), P(w, 2.35, 0.66), P(w, 2.1, 1.12), P(w, 1.42, 1.12)], c.glass) +
    poly(
      [P(0, 2.35, 0.66), P(w, 2.35, 0.66), P(w, 2.1, 1.12), P(0, 2.1, 1.12)],
      c.night ? '#3a3a38' : '#b9ccc4'
    ) +
    T(0, 1.42, w, 2.1, 1.12, m[0]) +
    lineW([w, 1.78, 0.3], [w, 1.78, 1.1], m[1], 1.6) +
    L(2.91, 0.08, 0.28, 0.44, 0.58, '#f8e9b8') +
    L(2.91, w - 0.28, w - 0.08, 0.44, 0.58, '#f8e9b8') +
    R(w + 0.01, 0, 2.9, 0.38, 0.44, c.lime[2]);
  return s + wheel(c, w + 0.01, 0.55, 0.23) + wheel(c, w + 0.01, 2.3, 0.23);
};
export function sky(c, w, horizon, moon) {
  let s = '';
  const r = rng(7);
  for (let i = 0; i < (w * horizon) / 5200; i++) {
    const x = r() * w,
      y = r() * horizon * 0.96,
      k = r();
    if (moon && Math.hypot(x - moon[0], y - moon[1]) < 46 * moon[2]) continue;
    s += `<circle class="star s${i % 4}" cx="${f1(x)}" cy="${f1(y)}" r="${(0.6 + k * 1.1).toFixed(2)}" fill="#f5f5f5" opacity="${(0.35 + k * 0.6).toFixed(2)}"/>`;
  }
  if (moon) {
    const [x, y, q] = moon,
      i = 'm' + ++n;
    s +=
      glow(x, y, 120 * q, 120 * q, '#f4efdc', 0.34) +
      `<mask id="${i}"><rect x="${x - 40 * q}" y="${y - 40 * q}" width="${80 * q}" height="${80 * q}" fill="#fff"/><circle cx="${x + 13 * q}" cy="${y - 9 * q}" r="${25 * q}" fill="#000"/></mask><circle cx="${x}" cy="${y}" r="${28 * q}" fill="#f6f2e0" mask="url(#${i})"/>`;
  }
  return s;
}
const CLOUDS = [
  'M4 34C-4 26 6 16 18 19C20 6 38 -2 50 8C58 -2 78 0 82 14C94 10 108 18 104 28C116 28 118 38 108 40C80 43 30 42 12 41C6 41 4 38 4 34Z',
  'M2 30C0 22 12 16 22 20C28 8 46 8 52 18C62 12 78 16 78 26C88 26 90 34 80 36C56 39 24 38 8 36C4 35 2 33 2 30Z',
];
const cloud = (x, y, s, c, i) =>
  `<g class="cloud c${i}"><g transform="translate(${x} ${y}) scale(${s})" opacity="${c.cloudO}"><path d="${CLOUDS[i % 2]}" fill="${c.cloud}"/></g></g>`;
const g = (x, y, s, body) => `<g transform="translate(${x} ${y}) scale(${s})">${body}</g>`;
export function scene({
  w,
  h,
  c = day,
  id = 'a',
  horizon,
  moon,
  clouds = [],
  left,
  right,
  truckAt = 9.2,
  track,
  extra,
  after,
}) {
  const H = horizon,
    k = w / 1440,
    hill = (a, f) =>
      `<path d="M0 ${f1(H + a[0])}${a
        .slice(1)
        .map(([x1, y1, x, y]) => `Q${f1(x1 * w)} ${f1(H + y1)} ${f1(x * w)} ${f1(H + y)}`)
        .join('')}V${h}H0Z" fill="${f}"/>`;
  void k;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="scene" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><defs><linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${c.sky[0]}"/><stop offset="1" stop-color="${c.sky[1]}"/></linearGradient><linearGradient id="${id}g" x1="0" y1="0" x2="0" y2="1"><stop stop-color="${c.ground[0]}"/><stop offset="1" stop-color="${c.ground[1]}"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#${id}s)"/>${c.night ? sky(c, w, H, moon) : ''}${clouds.map(([x, y, s], i) => cloud(x, y, s, c, i)).join('')}${hill([18, [0.16, -26, 0.34, 6], [0.5, 30, 0.66, -4], [0.84, -34, 1, 2]], c.hill[0])}${hill([44, [0.2, 22, 0.42, 36], [0.7, 58, 1, 26]], `url(#${id}g)`)}${g(...left, siteGround(c))}${track ? access(c, ...track) : ''}${g(...right, street(c))}${extra ? extra(c, KIT) : ''}${g(...right, depot(c) + truckLane(c, truckAt))}${g(...left, site(c))}${after ? after(c, KIT) : ''}</svg>`;
}
const KIT = { g, tree, bush, cone, person, tufts, pickup, plans, at };
