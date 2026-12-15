import { ISO_COLORS, type VectorPrimitive } from './symbols';

const { ink, red, green, white } = ISO_COLORS;
const earthquake = '#21334a';

function shape(d: string, fill: string = ink): VectorPrimitive {
  return { type: 'path', d, fill };
}

function circle(cx: number, cy: number, r: number, fill: string = ink): VectorPrimitive {
  return { type: 'circle', cx, cy, r, fill };
}

function tile(color: string, ...art: VectorPrimitive[]): VectorPrimitive[] {
  return [
    {
      type: 'rect',
      x: 3,
      y: 3,
      width: 94,
      height: 94,
      rx: 14,
      fill: white,
      stroke: color,
      strokeWidth: 5,
    },
    ...art,
  ];
}

function barred(color: string, ...art: VectorPrimitive[]) {
  return tile(
    color,
    ...art,
    shape('M9 19L19 9L91 81L81 91Z', white),
    shape('M11 18L18 11L89 82L82 89Z', red)
  );
}

function alertOthers(color: string) {
  return tile(
    color,
    shape('M16 36H39L68 16V72L39 54H37L45 80L30 84L22 54H16C9 54 9 36 16 36Z', color),
    shape('M74 36L83 25L89 31L78 40Z M75 43H91V50H75Z M74 56L78 52L89 61L83 67Z', color)
  );
}

export const INSTRUCTION_ICONS = {
  noFire: barred(
    red,
    shape(
      'M48 13C47 31 28 40 28 56C28 71 38 81 50 83C43 73 42 65 54 52C55 64 66 66 59 81C76 74 82 56 70 35L65 46C65 32 58 21 48 13Z'
    )
  ),
  noFaultElec: barred(
    red,
    shape(
      'M33 15H42V35H57V15H66V35H74V44H69V50C69 60 63 67 55 69V85H44V69C35 67 30 60 30 50V44H25V35H33Z'
    ),
    shape('M55 32L43 49H52L46 65L62 44H53Z', white)
  ),
  alertRed: alertOthers(red),
  alertGreen: alertOthers(green),
  crawlSmoke: tile(
    red,
    shape(
      'M12 34V27C12 19 20 16 26 19C31 10 43 10 48 17C56 10 69 12 72 21C81 17 89 23 89 30V34Z',
      '#556477'
    ),
    circle(77, 50, 9),
    shape(
      'M33 44L59 48C65 49 67 53 68 59L72 74H83C90 74 90 83 83 83H67C64 83 62 81 61 78L57 65L36 61L43 75C45 80 42 84 37 84H16C9 84 9 74 16 74H28L20 59C16 50 23 42 33 44Z'
    )
  ),
  shutOff: tile(
    red,
    shape(
      'M12 54H18V46L30 54L42 46V54H49V63H42V71L30 63L18 71V63H12Z M26 34H34V54H26Z M21 25H47V36H21Z'
    ),
    shape(
      'M66 19H75V46H66Z M62 32V42C46 53 58 80 77 69C88 63 86 48 79 42V32C98 41 96 75 76 80C47 87 36 45 62 32Z',
      red
    )
  ),
  followGreen: tile(
    green,
    circle(36, 24, 10, green),
    shape('M25 38H46L54 56L48 60L44 51V85H33V62H29V85H19V47L11 37V14H19V32Z', green),
    shape('M21 40H27L35 51L42 40H48L37 57H32Z', white),
    circle(73, 40, 8),
    shape('M66 51H79L90 67L84 71L79 63V85H71V70H68V85H60V63L56 68L51 64Z')
  ),
  exitGreen: tile(
    green,
    shape('M15 84V14H85V84H76V23H24V84Z', green),
    circle(50, 36, 9, green),
    shape('M40 48H60L74 65L68 71L59 60V66L66 84H55L50 71L45 84H34L41 66V60L32 71L26 65Z', green)
  ),
  exitAfterEq: tile(
    earthquake,
    circle(50, 39, 27, earthquake),
    circle(50, 39, 19, white),
    shape(
      'M46 24H53V37L64 45L60 51L46 41Z M12 74H26L33 63L42 78L49 69L56 75H88V82H53L50 79L41 89L33 76L30 81H12Z',
      earthquake
    )
  ),
  noStairsEq: barred(earthquake, shape('M14 80V65H29V50H44V35H59V20H82V80Z')),
  protectHead: tile(
    earthquake,
    circle(50, 46, 13),
    shape(
      'M24 86V74L12 46C10 41 12 37 15 34L40 15C46 11 52 19 46 24L24 44L34 63C44 57 56 57 66 63L76 44L54 24C48 19 54 11 60 15L85 34C88 37 90 41 88 46L76 74V86Z'
    )
  ),
  shelter: tile(
    earthquake,
    shape('M10 19H90V29H85V84H77V29H23V84H15V29H10Z', earthquake),
    circle(60, 47, 8),
    shape(
      'M30 56C32 45 40 38 49 38L47 50L41 59L52 69H64L62 61L54 59V57L68 55L74 77H49L39 70L45 78H28L26 73L32 67C29 64 28 60 30 56Z'
    )
  ),
  noNearBldg: barred(
    earthquake,
    shape(
      'M16 81V25L45 15L38 35L48 45L35 62L41 81Z M51 18L70 27L66 47L77 74L51 81L45 64L58 44L48 34Z M76 36L87 41L82 52L73 46Z'
    ),
    shape('M23 33H32V42H23Z M23 50H32V59H23Z M56 28H63V37H56Z M57 58H65V67H57Z', white)
  ),
};
