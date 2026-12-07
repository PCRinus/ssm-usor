// Liberation Sans, which the converter draws Arial with and which has Arial's advances, in
// thousandths of the size, rounded up. A character missing here counts as the font's widest glyph.
const advances = (groups: [number, string][]) =>
  new Map(groups.flatMap(([width, characters]) => [...characters].map((each) => [each, width])));
const regular = advances([
  [0, '\u200b'],
  [191, "'"],
  [223, 'ijl‘’‚'],
  [260, '|¦'],
  [278, ' !,./:;I[\\]ft\u00a0ÌÍÎÏìíîïțţ'],
  [334, '()-`r{}¡¨\u00ad²³´·¸¹“”„'],
  [351, '•'],
  [355, '"'],
  [366, 'º'],
  [371, 'ª'],
  [389, '₂'],
  [390, '*'],
  [400, '°'],
  [470, '^'],
  [500, 'Jcksvxyzçýÿșş'],
  [538, '¶'],
  [549, '±÷'],
  [553, '¯'],
  [557, '#$0123456789?L_abdeghnopqu¢£¤¥§«»àáâãäåèéêëðñòóôõöùúûüþă–€'],
  [577, 'µ'],
  [584, '+<=>~¬×'],
  [611, 'FTZ¿ßøȚŢ'],
  [667, '&ABEKPSVXYÀÁÂÃÄÅÈÉÊËÝÞĂȘŞ'],
  [723, 'CDHNRUwÇÐÑÙÚÛÜ'],
  [737, '©®'],
  [778, 'GOQÒÓÔÕÖØ'],
  [834, 'Mm¼½¾'],
  [890, '%æ'],
  [944, 'W'],
  [1000, 'Æ—…‰™'],
  [1016, '@'],
]);
const bold = advances([
  [0, '\u200b'],
  [238, "'"],
  [278, ' ,./I\\ijl\u00a0ÌÍÎÏìíîï‘’‚'],
  [280, '|¦'],
  [334, '!()-:;[]`ft¡¨\u00ad²³´·¸¹țţ'],
  [351, '•'],
  [366, 'º'],
  [371, 'ª'],
  [390, '*r{}'],
  [400, '°'],
  [445, '₂'],
  [475, '"'],
  [500, 'z“”„'],
  [549, '±÷'],
  [553, '¯'],
  [557, '#$0123456789J_aceksvxy¢£¤¥§«¶»àáâãäåçèéêëýÿășş–€'],
  [577, 'µ'],
  [584, '+<=>^~¬×'],
  [611, '?FLTZbdghnopqu¿ßðñòóôõöøùúûüþȚŢ'],
  [667, 'EPSVXYÈÉÊËÝÞȘŞ'],
  [723, '&ABCDHKNRUÀÁÂÃÄÅÇÐÑÙÚÛÜĂ'],
  [737, '©®'],
  [778, 'GOQwÒÓÔÕÖØ'],
  [834, 'M¼½¾'],
  [890, '%mæ'],
  [944, 'W'],
  [976, '@'],
  [1000, 'Æ—…‰™'],
]);
const widest = 1338;

/** In twips, at `size` half-points. */
export function textWidth(text: string, size: number, isBold = false) {
  const table = isBold ? bold : regular;
  let units = 0;
  for (const character of text) units += table.get(character) ?? widest;
  return (units * size) / 100;
}
