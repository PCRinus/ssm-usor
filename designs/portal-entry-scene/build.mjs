import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

import { optimize } from 'svgo';

import { day, night, scene } from './art.mjs';

const desktop = (c, id) =>
  scene({
    w: 1440,
    h: 900,
    c,
    id,
    horizon: 418,
    moon: [720, 118, 1.15],
    clouds: [
      [150, 104, 1.1],
      [1010, 60, 1.2],
      [560, 60, 0.75],
    ],
    left: [215, 566, 1],
    right: [1168, 500, 1],
    truckAt: 9.6,
    track: [
      'M262 706C330 700 392 716 452 742C560 790 700 800 834 822C930 838 990 856 1060 884L1000 930H905C850 896 770 876 690 866C560 850 440 836 356 806C290 782 250 752 262 706Z',
      [
        'M310 742C400 756 480 796 610 818C740 836 860 846 990 900',
        'M300 764C390 780 470 818 600 838C730 856 840 868 950 912',
      ],
    ],
    extra: (c, k) =>
      k.g(
        486,
        506,
        1,
        k.tree(0, 0, c, 0.66, 21) + k.tree(1.7, 0.2, c, 0.52, 9) + k.bush(0.9, 0.9, c, 0.6, 5)
      ) +
      k.tufts(c, [
        [520, 540, 4],
        [905, 690, 5],
      ]),
    after: (c, k) =>
      k.g(
        662,
        762,
        1,
        k.at(0, 0, 0, k.pickup(c)) +
          k.person(2.9, 1.5, 0, c, { pose: 'read', skin: 1, hat: '#fffdf2', front: k.plans }) +
          k.person(3.8, 0.9, 0, c, {
            pose: 'hips',
            skin: 3,
            vest: c.orange,
            hat: c.lime[2],
            flip: -1,
          })
      ) +
      k.g(812, 772, 1, k.tree(0, 0, c, 0.86, 14) + k.bush(1.2, -0.5, c, 0.8, 6)) +
      k.tufts(c, [
        [846, 786, 5],
        [330, 868, 5],
      ]),
  });
const phone = (c, id) =>
  scene({
    w: 390,
    h: 844,
    c,
    id,
    horizon: 488,
    moon: [222, 424, 0.62],
    clouds: [
      [-34, 440, 0.6],
      [262, 428, 0.62],
    ],
    left: [100, 640, 0.6],
    right: [322, 606, 0.52],
    truckAt: 10.4,
    track: [
      'M130 742C176 738 214 748 250 764L300 790L214 834C190 812 160 800 130 790Z',
      ['M150 752C190 756 224 772 270 796', 'M142 766C180 772 210 786 246 810'],
    ],
    after: (c, k) => k.tufts(c, [[40, 822, 4]]),
  });

// An SVG shown through <img> does not see the reader's reduced-motion setting, so the page asks
// for the same file at #still instead.
const lights = `@keyframes beacon{0%,100%{opacity:.25}50%{opacity:1}}
@keyframes twinkle{50%{opacity:.15}}
.beacon{animation:beacon 2.4s ease-in-out infinite}
.s1{animation:twinkle 5s ease-in-out infinite}
.s3{animation:twinkle 7s 2s ease-in-out infinite}
`;
const motion = (extra = '') => `<style>
@keyframes hoist{0%,12%,100%{transform:translateY(0)}50%,62%{transform:translateY(-52px)}}
@keyframes truck{0%{transform:translate(437px,-218.5px)}72%,100%{transform:translate(-459px,229.5px)}}
@keyframes lift{0%,12%,100%{transform:translate(0,0)}46%,62%{transform:translate(-84px,42px)}}
@keyframes drift{from{transform:translateX(-30px)}to{transform:translateX(70px)}}
.hoist{animation:hoist 12s ease-in-out infinite}
.truck{animation:truck 24s linear infinite}
.lift{animation:lift 15s ease-in-out infinite}
.cloud{animation:drift 46s ease-in-out infinite alternate}
${extra}.c1{animation-duration:60s;animation-direction:alternate-reverse}
#still:target~*,#still:target~* *{animation:none}
</style><g id="still"/>`;

// The styles and the groups they move stay as written, whatever svgo would merge. Above all, the
// scale around a moving group must not go down into its drawing, or the group moves too far.
const kept = [
  'cleanupIds',
  'collapseGroups',
  'inlineStyles',
  'minifyStyles',
  'moveGroupAttrsToElems',
  'removeEmptyContainers',
  'removeHiddenElems',
];
const compact = (svg) =>
  optimize(svg, {
    multipass: true,
    floatPrecision: 1,
    plugins: [
      {
        name: 'preset-default',
        params: { overrides: Object.fromEntries(kept.map((plugin) => [plugin, false])) },
      },
    ],
  }).data;

const target = fileURLToPath(new URL('../../apps/portal/src/assets/entry-scene/', import.meta.url));
mkdirSync(target, { recursive: true });
for (const [name, svg, extra] of [
  ['desktop-night', desktop(night, 'a'), lights],
  ['phone-night', phone(night, 'a'), lights],
  ['desktop-day', desktop(day, 'a')],
  ['phone-day', phone(day, 'a')],
]) {
  const moving = svg.replace(/<svg[^>]*>/, (tag) => tag + motion(extra));
  writeFileSync(`${target}${name}.svg`, `${compact(moving)}\n`);
}
