import { describe, expect, it } from 'vitest';

import { cutInstructions } from './instructions-cut';
import type { InstructionsAnswer } from './instructions-request';
import {
  article,
  bakerHeading,
  grinderHeading,
  ipssm,
  line,
  numberedLine,
  packFile,
  point,
  sharedEnding,
  tillHeading,
} from './test/instructions-pack';

type Entry = InstructionsAnswer['instructions'][number];

const entry = (number: string, startWords: string, endWords: string): Entry => ({
  file: ipssm.path,
  number,
  title: `Instrucțiunea ${number}`,
  category: 'work_activity',
  startWords,
  endWords,
});

const grinder = entry('XIII.I', grinderHeading, `Art. 6. ${sharedEnding}`);
const till = entry('XIII.II', tillHeading, sharedEnding);
const baker = entry(
  '1',
  bakerHeading,
  'La sfârșitul schimbului brutarul predă locul de muncă curat schimbului de zi.'
);

const firstLine = (text: string) => text.split('\n')[0];
const cutText = (location: { start: number; end: number }) =>
  ipssm.text.slice(location.start, location.end);

describe('passage exclusions', () => {
  const file = {
    ...packFile(ipssm.path, [
      line(grinderHeading),
      article(4, 'Se verifică alimentarea.'),
      line('Se notează ora.'),
      line('Se consemnează rezultatul.'),
      article(6, 'Regulă din altă secțiune.'),
      line(tillHeading),
      article(7, sharedEnding),
    ]),
    gaps: new Set([3]),
  };
  it.each([
    'Se notează ora.',
    '',
    'Regulă din altă secțiune.',
    'Se notează ora. Se consemnează rezultatul.',
  ])('stops at a gap even for an end quote of "%s"', (endWords) => {
    const cuts = cutInstructions('ssm', [file], [{ ...grinder, endWords }, till]);
    expect(cuts.instructions.map((cut) => cut.articles.map((a) => a.sourceNumber))).toEqual([
      [4],
      [7],
    ]);
    expect(cuts.instructions[0]?.body.blocks).toEqual([
      { kind: 'article', paragraphs: ['Se verifică alimentarea.', 'Se notează ora.'] },
    ]);
    expect(cuts.instructions[0]?.flags).toContainEqual({ kind: 'excluded_passage' });
    expect(cuts.instructions[1]?.flags).toEqual([]);
  });

  it('warns without appending unquoted paragraphs of the interrupted article', () => {
    const [cut] = cutInstructions(
      'ssm',
      [file],
      [{ ...grinder, endWords: 'Se verifică alimentarea.' }]
    ).instructions;
    expect(cut?.location.lastParagraph).toBe(1);
    expect(cut?.flags).toEqual([{ kind: 'excluded_passage' }]);
  });

  it('does not find the start of an instruction across a gap', () => {
    const result = cutInstructions(
      'ssm',
      [file],
      [entry('', 'Se notează ora. Se consemnează rezultatul.', '')]
    );
    expect(result.unread[0]?.reason).toBe('start_not_found');
  });

  it.each([sharedEnding, ''])(
    'warns when only a chapter heading precedes a gap (end %s)',
    (endWords) => {
      const partial = {
        ...packFile(ipssm.path, [
          line('Reguli la recepție'),
          article(1, 'Se verifică ambalajul.'),
          article(2, sharedEnding),
          line('Capitolul II. Reguli finale'),
        ]),
        gaps: new Set([4]),
      };
      const [cut] = cutInstructions(
        'ssm',
        [partial],
        [entry('', 'Reguli la recepție', endWords)]
      ).instructions;
      expect(cut?.flags).toContainEqual({ kind: 'excluded_passage' });
      expect(cut?.location.lastParagraph).toBe(2);
      expect(cut?.continuation).toBeUndefined();
    }
  );

  it('finds the body after a gap following an unpaged contents list', () => {
    const first = 'Subcapitolul XIII.I. Recepția mărfurilor la magazin';
    const second = 'Subcapitolul XIII.II. Ambalarea produselor la magazin';
    const partial = {
      ...packFile(ipssm.path, [
        line('Cuprins'),
        line(first),
        line(second),
        line(first),
        article(1, 'Se verifică ambalajul.'),
        article(2, 'Se notează ora.'),
        line(second),
        article(3, 'Se controlează banda.'),
      ]),
      gaps: new Set([3]),
    };
    const cuts = cutInstructions(
      'ssm',
      [partial],
      [entry('XIII.I', first, ''), entry('XIII.II', second, 'Se controlează banda.')]
    );
    expect(cuts.unread).toEqual([]);
    expect(cuts.instructions.map((cut) => cut.articles.map((a) => a.sourceNumber))).toEqual([
      [1, 2],
      [3],
    ]);
  });

  it('does not offer a final chapter that ends at a gap', () => {
    const partial = {
      ...packFile(ipssm.path, [
        line(grinderHeading),
        article(4, sharedEnding),
        line('Capitolul VI. Dispoziții finale'),
        article(5, 'Se închide registrul.'),
      ]),
      gaps: new Set([4]),
    };
    const [cut] = cutInstructions('ssm', [partial], [grinder]).instructions;
    expect(cut?.continuation).toBeUndefined();
    expect(cut?.flags).toContainEqual({ kind: 'possible_continuation' });
  });
});

describe('cutInstructions', () => {
  it('cuts each instruction from its heading, past the table of contents, to its last paragraph', () => {
    const { instructions, unread } = cutInstructions('ssm', [ipssm], [grinder, till, baker]);

    expect(unread).toEqual([]);
    expect(instructions.map((cut) => cut.key)).toEqual(['ssm-1', 'ssm-2', 'ssm-3']);
    expect(firstLine(cutText(instructions[0]!.location))).toBe(grinderHeading);
    expect(cutText(instructions[0]!.location).endsWith(sharedEnding)).toBe(true);
    expect(firstLine(cutText(instructions[2]!.location))).toBe(bakerHeading);
    expect(instructions[2]!.location.lastParagraph).toBe(ipssm.paragraphs.length - 1);
  });

  it('keeps the pack’s article numbers and turns the cut into a body without its heading', () => {
    const [cut] = cutInstructions('ssm', [ipssm], [grinder]).instructions;

    expect(cut!.articles.map((item) => item.sourceNumber)).toEqual([4, 5, 6]);
    expect(cut!.body.blocks[0]).toEqual({
      kind: 'article',
      paragraphs: [
        'Mașina de tocat se pornește numai cu capacul de protecție montat și închis.',
        'a) carnea se împinge numai cu împingătorul din lemn livrat cu mașina;',
        'b) mâinile nu se introduc niciodată în gura de alimentare a mașinii.',
      ],
    });
    expect(cut!.flags).toEqual([]);
  });

  it('keeps two instructions with the same last sentence apart, in document order', () => {
    const { instructions } = cutInstructions('ssm', [ipssm], [grinder, till]);

    expect(instructions.map((cut) => cut.articles.map((item) => item.sourceNumber))).toEqual([
      [4, 5, 6],
      [7, 8, 9],
    ]);
  });

  it('finds quotes written without the printed numbers, without diacritics or in other case', () => {
    const plain = entry(
      'XIII.I',
      'SUBCAPITOLUL XIII.I. Instructiuni proprii privind utilizarea masinii de tocat carne',
      'carnea se impinge numai cu impingatorul din lemn livrat cu masina; mainile nu se introduc niciodata in gura de alimentare a masinii.'
    );

    const [cut] = cutInstructions('ssm', [ipssm], [plain]).instructions;

    expect(cut!.articles.map((item) => item.sourceNumber)).toEqual([4]);
  });

  it('finds an end quote with a wrong word by its last words', () => {
    const misquoted = entry(
      'XIII.II',
      tillHeading,
      'Cântarul electric se verifică metrologic la termenele prevăzute de lege. Ambalajele goale se strâng la sfârșitul fiecărei zile și se duc la containerul pentru hârtie și carton din spatele clădirii.'
    );

    const [cut] = cutInstructions('ssm', [ipssm], [grinder, misquoted]).instructions.slice(1);

    expect(cut!.articles.map((item) => item.sourceNumber)).toEqual([7, 8, 9]);
  });

  it('ends an instruction whose end is not found where the next one starts, and flags it', () => {
    const lost = {
      ...grinder,
      endWords: 'cuvinte care nu se află nicăieri în fișierul acesta de instrucțiuni',
    };

    const tillWithText = {
      ...till,
      startWords: `${tillHeading} Art. 7. Casa de marcat se folosește`,
    };

    const { instructions } = cutInstructions('ssm', [ipssm], [lost, tillWithText]);

    expect(instructions[0]!.articles.map((item) => item.sourceNumber)).toEqual([4, 5, 6]);
    expect(instructions[0]!.flags).toContainEqual({ kind: 'end_not_found' });
    expect(instructions[1]!.flags).toEqual([]);
  });

  it('runs on an instruction whose end quote stands inside it, up to the next one', () => {
    const early = {
      ...grinder,
      endWords: 'Înainte de curățare mașina se oprește și se scoate ștecherul din priză.',
    };

    const [cut] = cutInstructions('ssm', [ipssm], [early, till]).instructions;

    expect(cut!.articles.map((item) => item.sourceNumber)).toEqual([4, 5, 6]);
    expect(cut!.flags).toEqual([{ kind: 'end_extended' }]);
  });

  it('warns about the next article without running over an omitted instruction heading', () => {
    const early = {
      ...grinder,
      endWords: 'Înainte de curățare mașina se oprește și se scoate ștecherul din priză.',
    };

    const [cut] = cutInstructions('ssm', [ipssm], [early, baker]).instructions;

    expect(cut!.articles.map((item) => item.sourceNumber)).toEqual([4, 5]);
    expect(cut!.flags).toEqual([{ kind: 'possible_continuation' }]);
  });

  it('runs an unfound end of the last instruction to the end of its file', () => {
    const lost = {
      ...baker,
      endWords: 'cuvinte care nu se află nicăieri în fișierul acesta de instrucțiuni',
    };

    const [cut] = cutInstructions('ssm', [ipssm], [lost]).instructions;

    expect(cut!.location.lastParagraph).toBe(ipssm.paragraphs.length - 1);
    expect(cut!.flags).toContainEqual({ kind: 'end_not_found' });
  });

  it.each([
    [
      'after an instruction whose end is not found',
      [
        { ...grinder, endWords: 'cuvinte care nu se află nicăieri în fișierul acesta' },
        till,
        baker,
      ],
    ],
    ['alone', [till]],
    ['before the instruction that comes first in the file', [till, grinder, baker]],
  ])(
    'does not cut over another instruction’s heading for an end the pack repeats, %s',
    (_, answer) => {
      const cut = cutInstructions('ssm', [ipssm], answer).instructions.find(
        (instruction) => instruction.number === 'XIII.II'
      );

      expect(firstLine(cutText(cut!.location))).toBe(tillHeading);
      expect(cut!.articles.map((item) => item.sourceNumber)).toEqual([7, 8, 9]);
      expect(cut!.flags).toEqual([]);
    }
  );

  it('does not start an instruction at its line in the table of contents', () => {
    const file = packFile('SSM/Cuprins.docx', [
      line('Lucrul cu scara de lemn din depozitul de făină ........ 3'),
      article(1, 'Sacii se ridică de doi lucrători.'),
      article(2, sharedEnding),
      line('Lucrul cu scara de lemn din depozitul de făină'),
      article(3, 'Scara se sprijină numai pe pardoseala uscată.'),
      article(4, sharedEnding),
    ]);
    const ladder = {
      ...till,
      file: file.path,
      startWords: 'Lucrul cu scara de lemn din depozitul de făină',
    };

    const [cut] = cutInstructions('ssm', [file], [ladder]).instructions;

    expect(cut!.articles.map((item) => item.sourceNumber)).toEqual([3, 4]);
  });

  it('lists an instruction whose start is not found as unread', () => {
    const lost = {
      ...till,
      startWords:
        'Subcapitolul XIII.IX. Instrucțiuni proprii privind lucrul cu stivuitorul electric',
    };

    const { instructions, unread } = cutInstructions('ssm', [ipssm], [grinder, lost]);

    expect(instructions.map((cut) => cut.key)).toEqual(['ssm-1']);
    expect(unread).toEqual([
      {
        key: 'ssm-2',
        file: ipssm.path,
        number: 'XIII.II',
        title: 'Instrucțiunea XIII.II',
        category: 'work_activity',
        reason: 'start_not_found',
      },
    ]);
  });

  it('lists an instruction of a file the import does not hold as unread', () => {
    const { unread } = cutInstructions('ssm', [ipssm], [{ ...grinder, file: 'SSM/Altul.docx' }]);

    expect(unread.map((item) => item.reason)).toEqual(['file_not_found']);
  });

  it('lists a cut without any article as unread', () => {
    const file = packFile('SSM/Gol.docx', [
      line('Subcapitolul XIII.I. Instrucțiuni proprii privind ceva fără niciun articol scris încă'),
      article(1, ''),
    ]);
    const empty = {
      ...grinder,
      file: file.path,
      startWords:
        'Subcapitolul XIII.I. Instrucțiuni proprii privind ceva fără niciun articol scris încă',
      endWords:
        'Subcapitolul XIII.I. Instrucțiuni proprii privind ceva fără niciun articol scris încă',
    };

    expect(cutInstructions('ssm', [file], [empty]).unread.map((item) => item.reason)).toEqual([
      'no_articles',
    ]);
  });

  it('cuts instructions from several files', () => {
    const single = packFile('SSM/Covid.docx', [
      line(
        'I.P.S.S.M. 6. Instrucțiuni proprii suplimentare privind igiena mâinilor în timpul programului'
      ),
      article(1, 'Mâinile se spală cu apă și săpun la intrarea în tură și după fiecare pauză.'),
    ]);

    const { instructions } = cutInstructions(
      'ssm',
      [ipssm, single],
      [
        grinder,
        {
          ...grinder,
          file: single.path,
          number: '6',
          startWords:
            'I.P.S.S.M. 6. Instrucțiuni proprii suplimentare privind igiena mâinilor în timpul programului',
          endWords: 'Mâinile se spală cu apă și săpun la intrarea în tură și după fiecare pauză.',
        },
      ]
    );

    expect(instructions.map((cut) => [cut.key, cut.file])).toEqual([
      ['ssm-1', ipssm.path],
      ['ssm-2', single.path],
    ]);
  });
});

it.each(['II', 'XIII.I'])(
  'ends the instruction in chapter %s before unrelated client fields even with an overlong quote',
  (number) => {
    const heading = 'Capitolul ' + number + '. Instrucțiuni proprii privind sortarea coletelor';
    const file = packFile('mixt.docx', [
      line(heading),
      article(1, 'Se separă coletele deteriorate.'),
      line('Folosirea cântarului'),
      article(2, 'Operatorul verifică afișajul.'),
      line('Punct de lucru · Atelier'),
      line('Strada Teiului 12'),
      line('Instruirea periodică are loc la șase luni.'),
    ]);
    const [cut] = cutInstructions(
      'ssm',
      [file],
      [{ ...entry(number, heading, 'Instruirea periodică are loc la șase luni.'), file: file.path }]
    ).instructions;
    expect(cut?.location.lastParagraph).toBe(3);
    expect(cut?.articles).toHaveLength(2);
    expect(cut?.flags).toContainEqual({ kind: 'end_not_found' });
  }
);

it('retains a clearly titled activity with contiguous articles when the specialist reader omits it', () => {
  const file = packFile('mixt.docx', [
    line('Capitolul IV. Instrucțiuni proprii SSM pentru ambalare'),
    article(1, 'Se verifică foliile.'),
    article(2, 'Se izolează ambalajele deteriorate.'),
    line('Program de instruire: trimestrial'),
  ]);
  const [cut] = cutInstructions('ssm', [file], []).instructions;
  expect(cut?.location.lastParagraph).toBe(2);
  expect(cut?.flags).toContainEqual({ kind: 'end_not_found' });
  expect(cutInstructions('su', [file], []).instructions).toEqual([]);
});

it('retains the last article’s lettered points and continuation when its end is uncertain', () => {
  const heading = 'Instrucțiuni proprii SSM pentru ambalare';
  const file = packFile('mixt.docx', [
    line(heading),
    article(1, 'Lucrătorul verifică următoarele elemente:'),
    point('a)', 'eticheta.'),
    point('b)', 'ambalajul.'),
    line('Controlul se repetă la predare.'),
    line('Punct de lucru: Centru'),
  ]);
  const [cut] = cutInstructions(
    'ssm',
    [file],
    [{ ...entry('1', heading, ''), file: file.path }]
  ).instructions;
  expect(cut?.location.lastParagraph).toBe(4);
  expect(cut?.body.blocks.at(-1)).toMatchObject({
    paragraphs: [
      'Lucrătorul verifică următoarele elemente:',
      'a) eticheta.',
      'b) ambalajul.',
      'Controlul se repetă la predare.',
    ],
  });
});

it.each([
  'Locul de adunare după evacuare este parcarea din curte.',
  'Instruirea periodică SSM are loc la fiecare 6 luni.',
])('keeps continuation text but stops before a standalone site fact: %s', (fact) => {
  const heading = 'Instrucțiuni proprii SSM pentru ambalare';
  const file = packFile('mixt.docx', [
    line(heading),
    article(1, 'Se verifică foliile.'),
    line('Controlul se repetă la predare.'),
    line(fact),
  ]);
  const [cut] = cutInstructions('ssm', [file], []).instructions;
  expect(cut?.location.lastParagraph).toBe(2);
});

it.each([
  'Întocmit, Responsabil SSM',
  'TEMATICA INSTRUIRII PERIODICE',
  'DECIZIE nr. 12 privind numirea lucrătorului desemnat',
  'Plan de prevenire și protecție:',
  'Registrul de evidență',
])('stops an uncertain final article before the next subject: %s', (boundary) => {
  const heading = 'Instrucțiuni proprii SSM pentru ambalare';
  const file = packFile('mixt.docx', [
    line(heading),
    article(1, 'Se verifică foliile.'),
    line('Controlul se repetă la predare.'),
    line(boundary),
    line('Se numește domnul Ion Pop.'),
  ]);
  const [cut] = cutInstructions('ssm', [file], []).instructions;
  expect(cut?.location.lastParagraph).toBe(2);
  expect(cut?.body.blocks.at(-1)).toMatchObject({
    paragraphs: ['Se verifică foliile.', 'Controlul se repetă la predare.'],
  });
  expect(cut?.flags).toContainEqual({ kind: 'end_not_found' });
});

it('keeps internal headings and list items before a signed decision with articles', () => {
  const heading = 'Instrucțiuni proprii SSM pentru ambalare';
  const file = packFile('mixt.docx', [
    line(heading),
    article(1, 'Se verifică foliile.'),
    line('Folosirea cântarului'),
    article(2, 'Operatorul verifică:'),
    point('a)', 'afișajul'),
    line('b) cablul'),
    line('Controlul se repetă la predare.'),
    line('Întocmit: Responsabil SSM'),
    line('DECIZIE nr. 12'),
    article(1, 'Se numește domnul Ion Pop.'),
    line('Instrucțiuni proprii SSM pentru depozitare'),
    article(1, 'Se verifică paleții.'),
  ]);
  const cuts = cutInstructions('ssm', [file], []).instructions;
  expect(cuts.map((cut) => cut.location.lastParagraph)).toEqual([6, 11]);
  expect(cuts[0]?.body.blocks.at(-1)).toMatchObject({
    paragraphs: [
      'Operatorul verifică:',
      'a) afișajul',
      'b) cablul',
      'Controlul se repetă la predare.',
    ],
  });
});

describe('chapters and subject changes in mixed documents', () => {
  const title = 'Instrucțiuni proprii SSM pentru lucrul în depozit';
  const first = 'Se verifică foliile înainte de fiecare utilizare la masa de ambalare.';
  const last = 'Se izolează ambalajele deteriorate și se anunță șeful de tură imediat.';
  const start = (endWords: string) => ({ ...entry('1', title, endWords), title });

  it.each(['missing end', 'omitted instruction'])(
    'keeps introductory and internal chapters (%s)',
    (reason) => {
      const file = packFile(ipssm.path, [
        line(title),
        line('Capitolul I. Dispoziții generale'),
        article(1, first),
        line('Capitolul II. Reguli la stivuire'),
        article(2, 'Se verifică paleții.'),
        article(3, last),
        line('Întocmit: Ion Pop'),
      ]);
      const result = cutInstructions(
        'ssm',
        [file],
        reason === 'missing end' ? [start('fragment care nu apare în acest document')] : []
      );
      expect(result.unread).toEqual([]);
      expect(result.instructions[0]?.articles.map((a) => a.sourceNumber)).toEqual([1, 2, 3]);
      expect(result.instructions[0]?.location.lastParagraph).toBe(5);
    }
  );

  it.each([
    'Periodicitate: verificarea stingătoarelor se face la 12 luni.',
    'Strada interioară de acces se menține liberă pe o lățime de 4 metri.',
  ])('keeps a rule between articles even when it resembles a site field: %s', (rule) => {
    const file = packFile(ipssm.path, [
      line(title),
      article(1, first),
      line(rule),
      article(2, 'Se verifică paleții.'),
      article(3, last),
    ]);
    const [cut] = cutInstructions(
      'su',
      [file],
      [{ ...start(last), category: 'premises_activity' }]
    ).instructions;
    expect(cut?.articles.map((a) => a.sourceNumber)).toEqual([1, 2, 3]);
    expect(cut?.body.blocks[0]).toMatchObject({ paragraphs: [first, rule] });
    expect(cut?.flags).toEqual([]);
  });

  it('distinguishes an internal chapter from a chapter opening a separate instruction', () => {
    const file = packFile(ipssm.path, [
      line(title),
      article(1, first),
      line('Capitolul II. Verificarea ambalajelor'),
      article(2, last),
      line('Capitolul III. Instrucțiuni proprii SSM pentru recepția coletelor'),
      article(1, 'Se verifică paleții.'),
    ]);
    const [cut] = cutInstructions('ssm', [file], [start('')]).instructions;
    expect(cut?.location.lastParagraph).toBe(3);
  });

  it.each(['Întocmit: Ion Pop', 'DECIZIE nr. 12'])(
    'ends an extension at %s even if the following decision has numbered articles',
    (boundary) => {
      const next = 'Instrucțiuni proprii SSM pentru recepția coletelor';
      const file = packFile(ipssm.path, [
        line(title),
        article(1, first),
        article(2, last),
        line(boundary),
        article(1, 'Se numește domnul Ion Pop lucrător desemnat.'),
        line(next),
        article(1, 'Se verifică paleții.'),
      ]);
      const cuts = cutInstructions(
        'ssm',
        [file],
        [start(first), entry('2', next, 'Se verifică paleții.')]
      ).instructions;
      expect(cuts.map((cut) => cut.location.lastParagraph)).toEqual([2, 6]);
      expect(cuts[0]?.flags).toEqual([{ kind: 'end_not_found' }]);
      expect(file.text.slice(0, cuts[0]!.location.end)).not.toContain('Ion Pop');
    }
  );
});

it.each(['typed', 'word'] as const)(
  'stops an uncertain %s numbered instruction before an unrelated heading',
  (numbering) => {
    const title = 'Instrucțiuni proprii SSM pentru ambalare';
    const numbered = numberedLine(numbering);
    const file = packFile(ipssm.path, [
      line(title),
      numbered(1, 'Se verifică foliile.'),
      line('Pregătirea coletelor'),
      numbered(2, 'Se poartă mănuși.'),
      line('Registrul de evidență'),
      line('Se numește domnul Ion Pop.'),
    ]);
    const [cut] = cutInstructions(
      'ssm',
      [file],
      [{ ...entry('1', title, ''), title }]
    ).instructions;
    expect(cut?.location.lastParagraph).toBe(3);
    expect(cut?.articles.map((article) => article.sourceNumber)).toEqual([1, 2]);
    expect(cut?.body.blocks.at(-1)).toEqual({ kind: 'article', paragraphs: ['Se poartă mănuși.'] });
    expect(cut?.flags).toContainEqual({ kind: 'end_not_found' });
  }
);

describe('a sibling omitted from the reading', () => {
  const title = 'Subcapitolul XIII.I. Instrucțiuni specifice SSM pentru ambalare';
  it.each([
    'Subcapitolul XIII.II. Instrucțiuni specifice SSM pentru stivuire',
    'Capitolul XIV. Instrucțiuni de apărare împotriva incendiilor în depozit',
    'Subcapitolul XIII.II. Utilizarea cântarului',
  ])('stops before %s without dropping an internal section', (next) => {
    const file = packFile(ipssm.path, [
      line(title),
      article(1, 'Se verifică foliile.'),
      line('Subcapitolul XIII.I.1. Pregătirea coletelor'),
      article(2, 'Se verifică etichetele.'),
      line(next),
      article(3, 'Se verifică paleții.'),
      article(4, 'Se separă coletele.'),
    ]);
    const [cut] = cutInstructions('ssm', [file], [entry('XIII.I', title, '')]).instructions;
    expect(cut?.location.lastParagraph).toBe(3);
    expect(cut?.articles.map((a) => a.sourceNumber)).toEqual([1, 2]);
    expect(cut?.flags).toContainEqual({ kind: 'end_not_found' });
  });

  it.each([
    'Subcapitolul XIII.I.1. Instrucțiuni specifice pentru pregătirea coletelor',
    'Subcapitolul XIII.I.1. Instrucțiuni de apărare împotriva incendiilor',
  ])('keeps the nested instruction heading %s but stops before its parent’s sibling', (child) => {
    const file = packFile(ipssm.path, [
      line(title),
      article(1, 'Se verifică foliile.'),
      line(child),
      article(2, 'Se verifică etichetele.'),
      line('Subcapitolul XIII.II. Instrucțiuni specifice pentru stivuire'),
      article(3, 'Se verifică paleții.'),
    ]);
    const [cut] = cutInstructions('ssm', [file], [entry('XIII.I', title, '')]).instructions;
    expect(cut?.articles.map((a) => a.sourceNumber)).toEqual([1, 2]);
    expect(cut?.location.lastParagraph).toBe(3);
  });

  it.each(['matched', 'early'])('keeps a nested activity when the end quote is %s', (end) => {
    const next = 'Subcapitolul XIII.II. Instrucțiuni specifice pentru stivuire';
    const first = 'Se verifică foliile.';
    const last = 'Se verifică etichetele.';
    const file = packFile(ipssm.path, [
      line(title),
      article(1, first),
      line('Subcapitolul XIII.I.1. Instrucțiuni specifice pentru pregătirea coletelor'),
      article(2, last),
      line(next),
      article(3, 'Se verifică paleții.'),
    ]);
    const [cut] = cutInstructions(
      'ssm',
      [file],
      [
        entry('XIII.I', title, end === 'matched' ? last : first),
        entry('XIII.II', next, 'Se verifică paleții.'),
      ]
    ).instructions;
    expect(cut?.articles.map((a) => a.sourceNumber)).toEqual([1, 2]);
    expect(cut?.flags).toEqual(end === 'matched' ? [] : [{ kind: 'end_extended' }]);
  });

  it('stops before a separate decision even if numbered under the same parent', () => {
    const file = packFile(ipssm.path, [
      line(title),
      article(1, 'Se verifică foliile.'),
      line('Subcapitolul XIII.I.1. DECIZIE nr. 5'),
      article(1, 'Se numește Ion Pop.'),
    ]);
    const [cut] = cutInstructions(
      'ssm',
      [file],
      [entry('XIII.I', title, 'Se numește Ion Pop.')]
    ).instructions;
    expect(cut?.location.lastParagraph).toBe(1);
  });

  it('recovers the parent once when the first article is under a nested activity heading', () => {
    const file = packFile(ipssm.path, [
      line(title),
      line('Subcapitolul XIII.I.1. Instrucțiuni specifice SSM pentru pregătirea coletelor'),
      article(1, 'Se verifică etichetele.'),
      line('Subcapitolul XIII.I.2. Instrucțiuni specifice SSM pentru închiderea coletelor'),
      article(2, 'Se închid coletele.'),
      line('Subcapitolul XIII.II. Instrucțiuni specifice SSM pentru stivuire'),
      article(3, 'Se verifică paleții.'),
    ]);
    const result = cutInstructions('ssm', [file], []);
    expect(result.instructions.map((cut) => [cut.number, cut.articles.length])).toEqual([
      ['XIII.I', 2],
      ['XIII.II', 1],
    ]);
    expect(result.unread).toEqual([]);
  });

  it('keeps internal subchapters in a fire-safety annex', () => {
    const heading = 'Anexa 1. Instrucțiuni de apărare împotriva incendiilor în depozit';
    const file = packFile(ipssm.path, [
      line(heading),
      line('Subcapitolul II.I. Dispoziții generale'),
      article(1, 'Se verifică ușile.'),
      line('Subcapitolul II.II. Căi de acces'),
      article(2, 'Căile de acces rămân libere.'),
    ]);
    const [cut] = cutInstructions(
      'su',
      [file],
      [{ ...entry('1', heading, ''), category: 'premises_activity' }]
    ).instructions;
    expect(cut?.articles).toHaveLength(2);
  });
});

describe('registers and signed documents beside an instruction', () => {
  const title = 'Instrucțiuni proprii SSM pentru ambalare';
  const first = 'Se verifică foliile.';
  const last = 'Se semnalează ambalajele deteriorate.';
  const next = 'Instrucțiuni proprii SSM pentru depozitare';
  const word = (n: number, text: string, list: string) => ({
    text,
    numbered: { label: n + '.', level: 0, list },
  });
  it.each([
    ['Tabel nominal cu lucrătorii instruiți', 'typed', 3],
    ['Registrul de evidență', 'Word', 1],
    ['TABEL NOMINAL', 'Word', 3],
    ['Listă nominală a personalului', 'typed', 1],
    ['Am luat la cunoștință:', 'Word', 1],
  ] as const)('excludes the names under %s (%s starting at %i)', (heading, format, start) => {
    const numbered = (n: number, text: string, list: string) =>
      format === 'typed' ? line(n + '. ' + text) : word(n, text, list);
    const file = packFile(ipssm.path, [
      line(title),
      numbered(1, first, 'rules'),
      numbered(2, last, 'rules'),
      line(heading),
      ...['Ion Pop', 'Ana Ionescu', 'Ioana Dinu', 'David Pop'].map((name, i) =>
        numbered(start + i, name, 'register')
      ),
    ]);
    const [cut] = cutInstructions(
      'ssm',
      [file],
      [{ ...entry('1', title, ''), title }]
    ).instructions;
    expect(cut?.location.lastParagraph).toBe(2);
    expect(cut?.articles).toHaveLength(2);
    expect(JSON.stringify(cut?.body)).not.toContain('Ion Pop');
  });
  it.each([
    { text: 'DECIZIE nr. 12', numbered: { label: 'IV.', level: 0 } },
    { text: 'TEMATICA DE INSTRUIRE', numbered: { label: '3.', level: 0 } },
    line('PROCES-VERBAL de instruire nr. 4'),
    line('REGULAMENT INTERN'),
  ])('cuts off a following document at $text, including during an extension', (boundary) => {
    const file = packFile(ipssm.path, [
      line(title),
      article(1, first),
      article(2, last),
      boundary,
      article(1, 'Se numește Ion Pop.'),
      line(next),
      article(1, 'Se verifică paleții.'),
    ]);
    const [cut] = cutInstructions(
      'ssm',
      [file],
      [entry('1', title, first), entry('2', next, 'Se verifică paleții.')]
    ).instructions;
    expect(cut?.location.lastParagraph).toBe(2);
    expect(JSON.stringify(cut?.body)).not.toContain('Ion Pop');
  });
  it('keeps an article continuation that describes a register', () => {
    const file = packFile(ipssm.path, [
      line(title),
      article(1, first),
      line('Registrul de evidență a verificărilor se păstrează la recepție.'),
      article(2, last),
    ]);
    const [cut] = cutInstructions('ssm', [file], [entry('1', title, last)]).instructions;
    expect(cut?.location.lastParagraph).toBe(3);
    expect(cut?.flags).toEqual([]);
  });

  it.each([
    'Registrul de evidență al verificărilor cuprinde:',
    'Lista nominală a lucrătorilor autorizați, afișată la intrare',
  ])('keeps a rule introducing sub-items inside the quoted text (%s)', (intro) => {
    const file = packFile(ipssm.path, [
      line(title),
      article(1, first),
      line(intro),
      point('a)', 'data verificării'),
      point('b)', 'ora verificării'),
      article(2, last),
    ]);
    const [cut] = cutInstructions('ssm', [file], [entry('1', title, last)]).instructions;
    expect(cut?.articles.map((a) => a.sourceNumber)).toEqual([1, 2]);
    expect(cut?.flags).toEqual([]);
  });

  it('keeps a quoted rule that introduces the columns of a checks table', () => {
    const file = packFile(ipssm.path, [
      line(title),
      article(1, first),
      line('Registrul de evidență al verificărilor cuprinde:'),
      { text: 'Data – Echipamentul – Rezultatul verificării', table: true },
      article(2, last),
    ]);
    const [cut] = cutInstructions('ssm', [file], [entry('1', title, last)]).instructions;
    expect(cut?.location.lastParagraph).toBe(4);
    expect(cut?.body.blocks[0]).toMatchObject({
      paragraphs: [
        first,
        'Registrul de evidență al verificărilor cuprinde:',
        'Data – Echipamentul – Rezultatul verificării',
      ],
    });
  });

  it('keeps a Word-numbered rule about a register in the quoted list', () => {
    const file = packFile(ipssm.path, [
      line(title),
      word(1, first, 'rules'),
      word(2, 'Registrul de evidență al verificărilor cuprinde:', 'rules'),
      word(3, last, 'rules'),
    ]);
    const [cut] = cutInstructions('ssm', [file], [entry('1', title, last)]).instructions;
    expect(cut?.articles.map((a) => a.sourceNumber)).toEqual([1, 2, 3]);
    expect(cut?.flags).toEqual([]);
  });

  it('keeps a register rule and its lettered points when the quote is missing', () => {
    const file = packFile(ipssm.path, [
      line(title),
      article(1, first),
      line('Registrul de evidență al verificărilor cuprinde:'),
      point('a)', 'data verificării'),
      point('b)', 'ora verificării'),
      article(2, last),
    ]);
    const [cut] = cutInstructions('ssm', [file], [entry('1', title, '')]).instructions;
    expect(cut?.articles.map((a) => a.sourceNumber)).toEqual([1, 2]);
  });

  it.each([
    [word(1, 'Ion Pop', 'names'), word(2, 'Ana Ionescu', 'names')],
    [line('Numele și prenumele'), line('Ana Ionescu')],
    [
      { text: 'Nr. crt. – Numele și prenumele – Semnătura', table: true },
      { text: '1 – Ana Ionescu', table: true },
    ],
  ])('stops at a register even if the answer includes its rows', (header, row) => {
    const file = packFile(ipssm.path, [
      line(title),
      article(1, first),
      line('Lista nominală a personalului:'),
      header,
      row,
    ]);
    const [cut] = cutInstructions('ssm', [file], [entry('1', title, 'Ana Ionescu')]).instructions;
    expect(cut?.location.lastParagraph).toBe(1);
    expect(cut?.flags).toContainEqual({ kind: 'end_not_found' });
  });

  it('keeps numbered rules that refer to decisions and registers', () => {
    const file = packFile(ipssm.path, [
      line(title),
      article(1, first),
      article(2, 'Decizia se comunică la fiecare schimb.'),
      article(3, 'Registrul de evidență se păstrează la recepție.'),
      point('a)', 'Tabelul nominal se actualizează lunar.'),
    ]);
    const [cut] = cutInstructions('ssm', [file], [entry('1', title, '')]).instructions;
    expect(cut?.location.lastParagraph).toBe(4);
  });
});

it('keeps a labelled register out even if the quoted end includes its last name', () => {
  const title = 'Instrucțiuni proprii SSM pentru ambalare';
  const file = packFile(ipssm.path, [
    line(title),
    article(1, 'Se verifică foliile.'),
    line('Tabel nominal cu lucrătorii instruiți'),
    line('1. Ion Pop'),
    line('2. Ana Ionescu'),
  ]);
  const [cut] = cutInstructions(
    'ssm',
    [file],
    [{ ...entry('1', title, 'Ana Ionescu'), title }]
  ).instructions;
  expect(cut?.location.lastParagraph).toBe(1);
  expect(cut?.flags).toContainEqual({ kind: 'end_not_found' });
});

describe('possible continuation after the quoted end', () => {
  const title = 'Instrucțiuni proprii SSM pentru ambalare';
  const next = 'Instrucțiuni proprii SSM pentru depozitare';
  const first = 'Se verifică foliile.';
  const nextRule = 'Se verifică paleții.';
  const answers = [
    { ...entry('1', title, first), title },
    { ...entry('2', next, nextRule), title: next },
  ];
  it.each(['typed', 'word'] as const)(
    'warns without including unquoted %s numbered paragraphs',
    (numbering) => {
      const numbered = numberedLine(numbering);
      const file = packFile(ipssm.path, [
        line(title),
        numbered(1, first),
        numbered(2, 'Se verifică etichetele.'),
        numbered(3, 'Se închide coletul.'),
        line(next),
        numbered(1, nextRule),
      ]);
      const [cut, following] = cutInstructions('ssm', [file], answers).instructions;
      expect(cut?.flags).toContainEqual({ kind: 'possible_continuation' });
      expect(cut?.location.lastParagraph).toBe(1);
      expect(cut?.articles).toHaveLength(1);
      expect(following?.flags).toEqual([]);
    }
  );
  it('warns when the final chapter continues the printed sequence after a quoted end', () => {
    const file = packFile(ipssm.path, [
      line(title),
      article(80, first),
      line('Capitolul VI. Dispoziții finale'),
      article(81, 'Se verifică etichetele.'),
      article(82, 'Se închide coletul.'),
    ]);
    const [cut] = cutInstructions('ssm', [file], answers.slice(0, 1)).instructions;
    expect(cut?.location.lastParagraph).toBe(1);
    expect(cut?.flags).toContainEqual({ kind: 'possible_continuation' });
  });
  it.each(['Punct de lucru: Depozit Est', 'Locul de adunare este parcarea din curte.'])(
    'ignores a list after a separate site field (%s)',
    (boundary) => {
      const file = packFile(ipssm.path, [
        line(title),
        line('1. ' + first),
        line(boundary),
        line('2. Ana Pop'),
      ]);
      const [cut] = cutInstructions('ssm', [file], answers.slice(0, 1)).instructions;
      expect(cut?.flags).toEqual([]);
    }
  );
  it('warns at the end of a file without a second instruction', () => {
    const file = packFile(ipssm.path, [
      line(title),
      line('1. ' + first),
      line('2. Se închide coletul.'),
    ]);
    const [cut] = cutInstructions('ssm', [file], answers.slice(0, 1)).instructions;
    expect(cut?.flags).toContainEqual({ kind: 'possible_continuation' });
  });
  it.each([
    'Tabel nominal cu lucrătorii instruiți',
    'DECIZIE nr. 3',
    'Capitolul II. Instrucțiuni specifice pentru expediere',
  ])('does not warn on the numbering of a different document (%s)', (boundary) => {
    const file = packFile(ipssm.path, [
      line(title),
      line('1. ' + first),
      line(boundary),
      line('2. Ion Pop'),
      line(next),
      line('1. ' + nextRule),
    ]);
    const [cut] = cutInstructions('ssm', [file], answers).instructions;
    expect(cut?.flags).toEqual([]);
  });
  it('does not mistake lettered sub-items or nested Word numbering for more articles', () => {
    const file = packFile(ipssm.path, [
      line(title),
      article(1, first),
      point('a)', 'Eticheta.'),
      point('2.', 'Culoarea.'),
      line(next),
      article(1, nextRule),
    ]);
    const [cut] = cutInstructions('ssm', [file], answers).instructions;
    expect(cut?.flags).toEqual([]);
  });
});

describe('numbered instructions omitted inside a mixed file', () => {
  const opening = 'Capitolul VI. Instrucțiuni proprii SSM pentru pregătirea atelierului';
  const fire =
    'Capitolul VII. Instrucțiuni proprii în domeniul securității și sănătății în muncă privind prevenirea incendiilor, utilizarea mijloacelor de primă intervenție și evacuarea lucrătorilor din încăperile în care se depozitează materialele, se pregătesc coletele și se verifică etichetele înainte de expedierea mărfurilor către clienți';
  const closing = 'Capitolul IX. Instrucțiuni specifice SU pentru depozitarea ambalajelor';
  const first = 'Se controlează masa de ambalare.';
  const last = 'Căile de evacuare se mențin libere.';
  const omitted =
    'Capitolul VIII. Instrucțiuni proprii de securitate și sănătate în muncă pentru pregătirea coletelor';
  const file = packFile(ipssm.path, [
    line(fire + ' .... 32'),
    line(opening),
    article(166, first),
    line(fire),
    line('Subcapitolul VII.I. Prevenirea incendiilor'),
    article(167, 'Se verifică accesul la stingătoare.'),
    line('Subcapitolul VII.II. Evacuarea lucrătorilor'),
    article(168, last),
    point('a)', 'Se indică traseul.'),
    line(omitted),
    article(169, 'Se verifică ambalajele.'),
    article(170, 'Se închid coletele.'),
    line(closing),
    article(1, 'Se separă ambalajele combustibile.'),
    line('Anexa nr. 1. Instrucțiuni proprii SSM pentru completarea formularului'),
    article(1, 'Se înscrie data.'),
    line('Capitolul X. Decizie privind instrucțiuni proprii SSM pentru atelier'),
    article(1, 'Se numește responsabilul.'),
  ]);

  it.each([[], [entry('VI', opening, '')], [entry('VI', opening, first), entry('VII', fire, '')]])(
    'recovers each uncovered activity once with its source and review warning (%#)',
    (...answer) => {
      const result = cutInstructions('ssm', [file], answer);
      expect(result.unread).toEqual([]);
      expect(
        result.instructions.map((cut) => [
          cut.number,
          cut.location.firstParagraph,
          cut.location.lastParagraph,
        ])
      ).toEqual([
        ['VI', 1, 2],
        ['VII', 3, 8],
        ['VIII', 9, 11],
      ]);
      const recovered = result.instructions[1]!;
      expect(recovered.articles.map((a) => a.sourceNumber)).toEqual([167, 168]);
      expect(
        recovered.body.blocks
          .slice(0, 2)
          .map((b) => b.kind === 'heading' && b.text)
          .join(' ')
      ).toBe(fire);
      expect(recovered.body.blocks.at(-1)).toMatchObject({
        paragraphs: [last, 'a) Se indică traseul.'],
      });
      expect(file.text.slice(recovered.location.start, recovered.location.end)).toBe(
        file.text.split('\n').slice(3, 9).join('\n')
      );
      expect(result.instructions[2]?.flags).toContainEqual({ kind: 'end_not_found' });
    }
  );

  it('does not extend an accurate quote over ordinary chapters before a recovered activity', () => {
    const mixed = packFile(ipssm.path, [
      line(opening),
      article(10, first),
      line('Capitolul VII. Obligațiile angajatorului'),
      article(11, 'Angajatorul organizează instruirea.'),
      line(omitted),
      article(12, last),
    ]);
    const result = cutInstructions('ssm', [mixed], [entry('VI', opening, first)]);
    expect(result.instructions.map((m) => m.articles.map((a) => a.sourceNumber))).toEqual([
      [10],
      [12],
    ]);
    expect(result.instructions[0]?.flags).toContainEqual({ kind: 'possible_continuation' });
  });

  it.each([true, false])(
    'keeps internal chapters restarting below a numbered activity (first heading %s)',
    (withFirst) => {
      const title = 'Capitolul XIII. Instrucțiuni proprii SSM pentru spălătorie';
      const mixed = packFile(ipssm.path, [
        line(title),
        ...(withFirst ? [line('Capitolul I. Dispoziții generale')] : []),
        article(1, first),
        line('Capitolul II. Reguli la oprire'),
        article(2, last),
        line('Capitolul XIV. Obligațiile angajatorului'),
        article(3, 'Angajatorul organizează instruirea.'),
      ]);
      for (const answer of [[], [entry('XIII', title, '')]]) {
        const result = cutInstructions('ssm', [mixed], answer);
        expect(result.instructions.map((m) => m.articles.map((a) => a.sourceNumber))).toEqual([
          [1, 2],
        ]);
      }
    }
  );

  it('stops a recovered subchapter before the next top-level subject', () => {
    const mixed = packFile(ipssm.path, [
      line(opening),
      article(1, first),
      line('Subcapitolul XIII.II. Instrucțiuni proprii SSM pentru pregătirea coletelor'),
      article(2, last),
      line('Capitolul XIV. Obligațiile angajatorului'),
      article(3, 'Se ține evidența instruirii.'),
      line('Capitolul XV. Dispoziții finale'),
      article(4, 'Se păstrează originalul.'),
    ]);
    const result = cutInstructions('ssm', [mixed], [entry('VI', opening, first)]);
    expect(result.instructions.map((m) => m.articles.map((a) => a.sourceNumber))).toEqual([
      [1],
      [2],
    ]);
  });

  it.each([
    'Instrucțiuni PSI pentru depozitul de ambalaje',
    'Măsuri de apărare împotriva incendiilor în depozit',
    'Reguli SU pentru personalul din depozit',
  ])('keeps a reader-selected subject with its own domain after an SSM chapter (%s)', (title) => {
    const mixed = packFile(ipssm.path, [
      line(opening),
      article(1, first),
      line(title),
      article(1, last),
    ]);
    const su = cutInstructions(
      'su',
      [mixed],
      [{ ...entry('', title, last), title, category: 'premises_activity' }]
    );
    expect(su.instructions.map((cut) => cut.location.firstParagraph)).toEqual([2]);
    expect(su.unread).toEqual([]);
    const ssm = cutInstructions('ssm', [mixed], []);
    expect(ssm.instructions.map((cut) => cut.location.lastParagraph)).toEqual([1]);
  });

  it.each([
    'Instrucțiuni PSI pentru depozit.',
    'Măsuri de apărare împotriva incendiilor în depozit',
  ])(
    'preserves a separately titled domain when its first rule follows an introduction (%s)',
    (title) => {
      const mixed = packFile(ipssm.path, [
        line(opening),
        article(1, first),
        line(title),
        line('Regulile se aplică tuturor lucrătorilor.'),
        article(1, last),
      ]);
      const su = cutInstructions(
        'su',
        [mixed],
        [{ ...entry('', title, last), title, category: 'premises_activity' }]
      );
      expect(su.instructions.map((cut) => cut.location.firstParagraph)).toEqual([2]);
      expect(
        cutInstructions('ssm', [mixed], []).instructions.map((cut) => cut.location.lastParagraph)
      ).toEqual([1]);
    }
  );

  it.each([true, false])(
    'keeps subchapters numbered independently inside a chapter (leading subchapter %s)',
    (leading) => {
      const mixed = packFile(ipssm.path, [
        line(opening),
        ...(leading ? [line('Subcapitolul I. Reguli generale')] : []),
        article(1, first),
        line('Subcapitolul II. Verificarea echipamentului'),
        article(2, 'Se verifică foliile.'),
        line('Subcapitolul III. Oprirea lucrului'),
        article(3, last),
      ]);
      for (const answer of [[], [entry('VI', opening, '')], [entry('VI', opening, last)]]) {
        const cuts = cutInstructions('ssm', [mixed], answer);
        expect(cuts.instructions.map((cut) => cut.articles.map((a) => a.sourceNumber))).toEqual([
          [1, 2, 3],
        ]);
        if (answer[0]?.endWords)
          expect(cuts.instructions[0]?.flags).not.toContainEqual({ kind: 'end_not_found' });
      }
      const su = cutInstructions(
        'su',
        [mixed],
        [
          {
            ...entry('II', 'Subcapitolul II. Verificarea echipamentului', last),
            category: 'premises_activity',
          },
        ]
      );
      expect(su.instructions).toEqual([]);
    }
  );

  it.each(['I', 'II', 'III', '3'])(
    'keeps a restarted internal chapter sequence beyond the parent number %s',
    (number) => {
      const title = 'Capitolul ' + number + '. Instrucțiuni proprii SSM pentru spălătorie';
      const mixed = packFile(ipssm.path, [
        line(title),
        ...['I', 'II', 'III', 'IV'].flatMap((n, i) => [
          line('Capitolul ' + n + '. Reguli pentru etapa de lucru'),
          article(i + 1, first),
        ]),
      ]);
      for (const answer of [[], [entry(number, title, '')]]) {
        const cuts = cutInstructions('ssm', [mixed], answer);
        expect(cuts.instructions.map((cut) => cut.articles.map((a) => a.sourceNumber))).toEqual([
          [1, 2, 3, 4],
        ]);
      }
    }
  );

  it('ends a recovered nested activity at a higher level subchapter', () => {
    const title = 'Subcapitolul V.II.1. Instrucțiuni proprii SSM pentru spălătorie';
    const mixed = packFile(ipssm.path, [
      line(title),
      article(1, first),
      line('Subcapitolul V.III. Obligațiile angajatorului'),
      article(2, last),
    ]);
    expect(
      cutInstructions('ssm', [mixed], []).instructions.map((cut) => cut.location.lastParagraph)
    ).toEqual([1]);
  });

  it.each([
    'I.P.S.S.M. 1. Instrucțiuni proprii pentru depozit',
    'Instrucțiuni proprii pentru depozit',
  ])('does not extend a quoted end into an ordinary chapter after %s', (title) => {
    const mixed = packFile(ipssm.path, [
      line(title),
      article(10, first),
      line('Capitolul VII. Obligațiile angajatorului'),
      article(11, 'Angajatorul organizează instruirea.'),
      line(omitted),
      article(12, last),
    ]);
    const cuts = cutInstructions('ssm', [mixed], [entry('1', title, first)]);
    expect(cuts.instructions.map((cut) => cut.articles.map((a) => a.sourceNumber))).toEqual([
      [10],
      [12],
    ]);
    expect(cuts.instructions[0]?.flags).toContainEqual({ kind: 'possible_continuation' });
  });

  it.each([
    'Instrucțiuni P.S.I. pentru depozit',
    'Instrucțiuni S.U. pentru depozit',
    'Măsuri de prevenire și stingere a incendiilor în depozit',
    'Apărarea împotriva incendiilor în depozit',
    'Prevenirea și stingerea incendiilor în depozit',
    'Măsuri pentru situații de urgență',
    'Norme PSI pentru atelier',
    'II. Instrucțiuni PSI pentru atelier',
    'Capitolul I. Instrucțiuni PSI pentru depozit',
    'Subcapitolul II. Instrucțiuni proprii SU pentru depozit',
    'Subcapitolul II. Instrucțiuni PSI pentru depozit',
    'Regulile personalului din depozit',
  ])(
    'does not silently discard a selected standalone heading after a foreign activity (%s)',
    (title) => {
      const mixed = packFile(ipssm.path, [
        line(opening),
        article(1, first),
        line(title),
        line('Regulile se aplică întregului personal.'),
        article(1, last),
      ]);
      const result = cutInstructions(
        'su',
        [mixed],
        [{ ...entry('', title, last), title, category: 'premises_activity' }]
      );
      expect(
        result.instructions.map((m) => [m.location.firstParagraph, m.location.lastParagraph])
      ).toEqual([[2, 4]]);
    }
  );

  it.each([
    'Reguli pentru operatorul de stivuitor',
    'Instrucțiuni S.S.M. pentru atelier',
    'Reguli de protecția muncii în atelier',
  ])('keeps a reader selected SSM subject after an SU activity (%s)', (title) => {
    const mixed = packFile(ipssm.path, [
      line(closing),
      article(1, first),
      line(title),
      article(1, last),
    ]);
    expect(
      cutInstructions('ssm', [mixed], [entry('', title, last)]).instructions.map(
        (m) => m.location.firstParagraph
      )
    ).toEqual([2]);
  });

  it('keeps a selected heading with generated Word numbering and its own domain', () => {
    const title = 'Instrucțiuni PSI pentru depozit';
    const mixed = packFile(ipssm.path, [
      line(opening),
      article(1, first),
      { text: title, numbered: { label: 'II.', level: 0 } },
      article(1, last),
    ]);
    const result = cutInstructions(
      'su',
      [mixed],
      [{ ...entry('II', title, last), category: 'premises_activity' }]
    );
    expect(result.instructions.map((m) => m.location.firstParagraph)).toEqual([2]);
  });

  it('keeps a selection inside a new domain after its chapters restart', () => {
    const title = 'Capitolul II. Organizarea intervenției';
    const mixed = packFile(ipssm.path, [
      line(opening),
      article(1, first),
      line('SITUAȚII DE URGENȚĂ'),
      line('Capitolul I. Reguli generale'),
      article(1, first),
      line(title),
      article(2, last),
    ]);
    const result = cutInstructions(
      'su',
      [mixed],
      [{ ...entry('II', title, last), category: 'premises_activity' }]
    );
    expect(result.instructions.map((m) => m.location.firstParagraph)).toEqual([5]);
  });

  it('continues a short quote through an internal chapter whose articles restart at one', () => {
    const mixed = packFile(ipssm.path, [
      line(opening),
      line('Capitolul I. Reguli generale'),
      article(1, first),
      line('Capitolul II. Verificarea coletelor'),
      article(1, last),
      point('a)', 'Se anunță personalul.'),
      line(omitted),
      article(2, 'Se verifică foliile.'),
    ]);
    const [cut] = cutInstructions(
      'ssm',
      [mixed],
      [entry('VI', opening, first), entry('VIII', omitted, 'Se verifică foliile.')]
    ).instructions;
    expect(cut?.location.lastParagraph).toBe(5);
    expect(cut?.flags).toContainEqual({ kind: 'end_extended' });
    const alone = packFile(ipssm.path, mixed.paragraphs.slice(0, 6));
    expect(
      cutInstructions('ssm', [alone], [entry('VI', opening, first)]).instructions[0]?.flags
    ).toContainEqual({ kind: 'possible_continuation' });
  });

  it.each(['Măsuri PSI', 'Instrucțiuni PSI se afișează la intrare.'])(
    'keeps a fire-safety line inside an activity when the articles continue (%s)',
    (text) => {
      const mixed = packFile(ipssm.path, [
        line(opening),
        article(1, first),
        line(text),
        article(2, last),
      ]);
      expect(cutInstructions('ssm', [mixed], []).instructions[0]?.location.lastParagraph).toBe(3);
    }
  );

  it('retains the parent across a restart before a nested activity', () => {
    const mixed = packFile(ipssm.path, [
      line(opening),
      line('Capitolul I. Dispoziții generale'),
      article(1, first),
      line('Subcapitolul VI.I. Instrucțiuni specifice SSM pentru cântărire'),
      article(2, last),
    ]);
    expect(cutInstructions('ssm', [mixed], []).instructions.map((m) => m.articles.length)).toEqual([
      2,
    ]);
  });

  it('stops a recovered subchapter at any new top-level chapter', () => {
    const title = 'Subcapitolul III. Instrucțiuni proprii SSM pentru atelier';
    const mixed = packFile(ipssm.path, [
      line(title),
      article(1, first),
      line('Capitolul II. Obligațiile angajatorului'),
      article(2, last),
    ]);
    expect(cutInstructions('ssm', [mixed], []).instructions[0]?.location.lastParagraph).toBe(1);
  });

  it('does not recover a repeated contents title without a page number above general articles', () => {
    const mixed = packFile(ipssm.path, [
      line('CUPRINS'),
      line(opening),
      line('Capitolul I. Reguli generale'),
      article(1, first),
      line(opening),
      article(2, last),
    ]);
    expect(
      cutInstructions('ssm', [mixed], []).instructions.map((m) => m.location.firstParagraph)
    ).toEqual([4]);
  });

  it('recovers the enclosing activity when the reader selected only its middle subchapter', () => {
    const middle = 'Subcapitolul II. Verificarea coletelor';
    const mixed = packFile(ipssm.path, [
      line(opening),
      line('Subcapitolul I. Reguli generale'),
      article(1, first),
      line(middle),
      article(1, last),
      line('Subcapitolul III. Reguli la oprire'),
      article(1, 'Se oprește echipamentul.'),
    ]);
    const cuts = cutInstructions('ssm', [mixed], [entry('II', middle, last)]);
    expect(
      cuts.instructions.map((m) => [m.location.firstParagraph, m.location.lastParagraph])
    ).toEqual([[0, 6]]);
    expect(cuts.instructions[0]?.flags).toContainEqual({ kind: 'end_not_found' });
  });

  it.each(['XIII.', ''])(
    'keeps all selected sibling sections under one parent (prefix %s)',
    (prefix) => {
      const title = 'Capitolul XIII. Instrucțiuni specifice SSM privind activitățile din depozit';
      const one = 'Subcapitolul ' + prefix + 'I. Instrucțiuni proprii privind recepția';
      const two = 'Subcapitolul ' + prefix + 'II. Instrucțiuni proprii privind expedierea';
      const end = 'Se verifică avizul de însoțire.';
      const siblings = [entry(prefix + 'I', one, end), entry(prefix + 'II', two, last)];
      for (const tail of [
        [],
        [line('Exemplar păstrat la secretariat.')],
        [line(closing), article(1, 'Se izolează ambalajele.')],
        [line('Capitolul XIV. Obligațiile angajatorului'), article(8, 'Se păstrează registrul.')],
      ]) {
        const mixed = packFile(ipssm.path, [
          line(title),
          line(one),
          article(1, first),
          article(2, end),
          line(two),
          article(6, 'Se verifică ambalajele.'),
          article(7, last),
          ...tail,
        ]);
        for (const answer of [siblings, [entry('XIII', title, end), siblings[1]!]]) {
          const result = cutInstructions('ssm', [mixed], answer);
          expect(result.unread).toEqual([]);
          expect(result.instructions.map((m) => m.articles.map((a) => a.sourceNumber))).toEqual([
            [1, 2, 6, 7],
          ]);
          expect(result.instructions[0]?.location).toMatchObject({
            firstParagraph: 0,
            lastParagraph: 6,
          });
        }
      }
    }
  );

  it.each([
    point('b)', 'măsuri PSI la locul de muncă'),
    { text: 'măsuri PSI la locul de muncă', numbered: { level: 0, label: '•' } },
    line('c) măsuri PSI la locul de muncă'),
    line('2. măsuri PSI la locul de muncă'),
    line('ii) măsuri PSI la locul de muncă'),
    point('b)', 'măsuri PSI la locul de muncă;'),
    point('•', 'măsuri PSI la locul de muncă;'),
    { text: 'măsuri PSI la locul de muncă;', numbered: { level: 0, label: '•' } },
    line('c) măsuri PSI la locul de muncă;'),
    line('d) măsuri PSI la locul de muncă;'),
    line('2. măsuri PSI la locul de muncă;'),
    line('ii) măsuri PSI la locul de muncă;'),
    line('măsuri PSI la locul de muncă;'),
    line('măsuri PSI la locul de muncă.'),
    { text: 'măsuri PSI la locul de muncă;', numbered: { level: 0, label: 'I.' } },
  ])('does not end an activity at a list item about the other domain (%#)', (row) => {
    const mixed = packFile(ipssm.path, [
      line(opening),
      article(1, first),
      article(2, 'Instruirea cuprinde:'),
      point('a)', 'scopul instruirii;'),
      row,
      point('e)', 'primul ajutor.'),
      article(3, 'Se consemnează prezența.'),
      article(4, last),
    ]);
    for (const answer of [[], [entry('VI', opening, '')]]) {
      const result = cutInstructions('ssm', [mixed], answer);
      expect(result.instructions[0]?.location.lastParagraph).toBe(7);
      expect(JSON.stringify(result.instructions[0]?.body)).toContain(
        'măsuri PSI la locul de muncă'
      );
    }
  });

  it('keeps SSM list points in an SU activity', () => {
    const mixed = packFile(ipssm.path, [
      line(closing),
      article(1, 'Pregătirea cuprinde:'),
      point('c)', 'măsuri SSM la locul de muncă;'),
      article(2, last),
    ]);
    expect(cutInstructions('su', [mixed], []).instructions[0]?.location.lastParagraph).toBe(3);
  });

  it.each([true, false])(
    'keeps the first real heading after contents when it repeats later (pages %s)',
    (pages) => {
      const general = 'Capitolul I. Dispoziții generale';
      const mixed = packFile(ipssm.path, [
        line('CUPRINS'),
        line(
          pages ? 'Capitolul I. Dispoziții generale .... 1' : 'Capitolul I. Dispoziții generale'
        ),
        line(general),
        article(1, first),
        line(opening),
        line(general),
        article(2, last),
      ]);
      for (const end of [first, '']) {
        const result = cutInstructions('ssm', [mixed], [entry('I', general, end)]);
        expect(result.unread).toEqual([]);
        expect(result.instructions[0]?.location).toMatchObject({
          firstParagraph: 2,
          lastParagraph: 3,
        });
      }
    }
  );

  it('keeps the first real activity with its subchapter even when both titles recur', () => {
    const inner = 'Subcapitolul VI.I. Pregătirea mesei';
    const mixed = packFile(ipssm.path, [
      line('Cuprins'),
      line(opening),
      line(inner),
      article(1, first),
      line(opening),
      line(inner),
      article(2, last),
    ]);
    const result = cutInstructions('ssm', [mixed], []);
    expect(result.instructions.map((m) => m.articles.map((a) => a.sourceNumber))).toEqual([
      [1],
      [2],
    ]);
  });

  it('keeps the explicit domain through the last internal subchapter', () => {
    const result = cutInstructions(
      'su',
      [file],
      [
        {
          ...entry('VII.II', 'Subcapitolul VII.II. Evacuarea lucrătorilor', last),
          category: 'premises_activity',
        },
      ]
    );
    expect(result.instructions.map((m) => m.number)).toEqual(['IX']);
  });

  it('keeps a selected first rule with the parent of a nested activity', () => {
    const mixed = packFile(ipssm.path, [
      line(opening),
      article(1, first),
      line('Subcapitolul VI.I. Instrucțiuni specifice SSM pentru utilizarea cântarului'),
      article(2, last),
    ]);
    const result = cutInstructions('ssm', [mixed], [entry('VI', first, '')]);
    expect(result.instructions.map((m) => m.articles.map((a) => a.sourceNumber))).toEqual([[1, 2]]);
  });

  it.each([true, false])(
    'keeps the table introduced by a quoted rule without a subsequent activity (next chapter %s)',
    (next) => {
      const end = 'Se verifică următoarele elemente:';
      const mixed = packFile(ipssm.path, [
        line(opening),
        article(1, end),
        { text: 'Cutie – Integritate', table: true },
        { text: 'Etichetă – Lizibilitate', table: true },
        ...(next ? [line('Capitolul VII. Dispoziții finale'), article(1, last)] : []),
      ]);
      const [cut] = cutInstructions('ssm', [mixed], [entry('VI', opening, end)]).instructions;
      expect(cut?.location.lastParagraph).toBe(3);
      expect(cut?.flags).toContainEqual({ kind: 'end_extended' });
    }
  );

  it('splits a long heading with punctuation after the chapter label', () => {
    const dotted = fire.replace('Capitolul VII', 'Capitolul. VII');
    const mixed = packFile(ipssm.path, [line(dotted), article(1, first)]);
    const [cut] = cutInstructions('ssm', [mixed], []).instructions;
    expect(
      cut?.body.blocks
        .filter((b) => b.kind === 'heading')
        .map((b) => b.text)
        .join(' ')
    ).toBe(dotted);
  });

  it('keeps final table rows and stops before a separate numbered subject', () => {
    const mixed = packFile(ipssm.path, [
      line(opening),
      article(1, first),
      line(
        'Capitolul. VII. Instrucțiuni proprii în domeniul securității și sănătății în muncă privind verificarea coletelor'
      ),
      article(2, 'Se verifică următoarele elemente:'),
      { text: 'Element – Control', table: true },
      { text: 'Cutie – Integritate', table: true },
      line('Capitolul VIII. Obligațiile angajatorului'),
      article(3, 'Angajatorul organizează instruirea.'),
      line(
        'Capitolul IX. Instrucțiuni proprii privind instruirea lucrătorilor în domeniul securității și sănătății în muncă'
      ),
      article(4, 'Instruirea se consemnează în fișă.'),
    ]);
    const result = cutInstructions('ssm', [mixed], [entry('VI', opening, first)]);
    expect(result.instructions.map((cut) => cut.number)).toEqual(['VI', 'VII']);
    expect(result.instructions[1]?.location.lastParagraph).toBe(5);
    expect(result.instructions[1]?.body.blocks.at(-1)).toMatchObject({
      paragraphs: ['Se verifică următoarele elemente:', 'Element – Control', 'Cutie – Integritate'],
    });
  });

  it('keeps the table introduced by the quoted end before an omitted chapter', () => {
    const end = 'Se verifică următoarele elemente:';
    const mixed = packFile(ipssm.path, [
      line(opening),
      article(1, end),
      { text: 'Cutie – Integritate', table: true },
      { text: 'Etichetă – Lizibilitate', table: true },
      line(omitted),
      article(2, 'Se închid coletele.'),
    ]);
    const result = cutInstructions('ssm', [mixed], [entry('VI', opening, end)]);
    expect(result.instructions[0]?.location.lastParagraph).toBe(3);
    expect(result.instructions[0]?.flags).toContainEqual({ kind: 'end_extended' });
  });

  it('keeps a marked equipment section with its selected parent even without an end quote', () => {
    const parent = 'Subcapitolul V.II. Instrucțiuni proprii privind pregătirea coletelor';
    const mixed = packFile(ipssm.path, [
      line(parent),
      article(21, first),
      line('Subcapitolul V.II.1. Instrucțiuni specifice SSM pentru utilizarea cântarului'),
      article(22, 'Se verifică afișajul.'),
    ]);
    const result = cutInstructions('ssm', [mixed], [entry('V.II', parent, '')]);
    expect(result.instructions.map((cut) => cut.articles.length)).toEqual([2]);
  });

  it('does not also report a recovered title as unread when the start quote is wrong', () => {
    const result = cutInstructions(
      'ssm',
      [file],
      [
        {
          ...entry('VII.', 'Acest fragment nu apare în document.', ''),
          title: fire.replace('Capitolul VII. ', ''),
        },
      ]
    );
    expect(result.unread).toEqual([]);
    expect(result.instructions.map((cut) => cut.number)).toEqual(['VI', 'VII', 'VIII']);
  });

  it('does not borrow the first article from an unrelated chapter', () => {
    const mixed = packFile(ipssm.path, [
      line(opening),
      line('Capitolul VII. Obligațiile angajatorului'),
      article(1, 'Angajatorul organizează instruirea.'),
    ]);
    expect(cutInstructions('ssm', [mixed], []).instructions).toEqual([]);
  });

  it('leaves mixed-domain chapters to the reader', () => {
    const mixed = packFile(ipssm.path, [
      line('Capitolul II. Instrucțiuni proprii SSM și SU pentru personalul din depozit'),
      article(1, first),
    ]);
    for (const domain of ['ssm', 'su'] as const) {
      expect(cutInstructions(domain, [mixed], []).instructions).toEqual([]);
    }
  });

  it('uses the printed domain even when the reader selects a fire chapter in both readings', () => {
    const result = cutInstructions(
      'su',
      [file],
      [{ ...entry('VII', fire, ''), category: 'premises_activity' }]
    );
    expect(result.unread).toEqual([]);
    expect(result.instructions.map((cut) => [cut.number, cut.articles.length])).toEqual([
      ['IX', 1],
    ]);
  });

  it('keeps a reader selection starting at the first rule without duplicating its chapter', () => {
    const result = cutInstructions(
      'ssm',
      [file],
      [entry('VI', first, first), entry('VIII', omitted, '')]
    );
    expect(result.instructions.map((cut) => cut.number)).toEqual(['VI', 'VII', 'VIII']);
    expect(result.instructions.flatMap((cut) => cut.articles.map((a) => a.sourceNumber))).toEqual([
      166, 167, 168, 169, 170,
    ]);
  });
});

describe('instruction body validation', () => {
  function cut(texts: readonly string[]) {
    const file = packFile(ipssm.path, [
      line(grinderHeading),
      ...texts.map(line),
      line('Art. 999. Final.'),
    ]);
    return cutInstructions('ssm', [file], [entry('1', grinderHeading, 'Art. 999. Final.')]);
  }

  const articles = (count: number) =>
    Array.from({ length: count - 1 }, (_, index) => `Art. ${index + 1}. Text.`);
  const body = (extra: string) => [
    ...Array.from({ length: 9 }, () => 'x'.repeat(20_000)),
    'x'.repeat(20_000 - 'Final.'.length) + extra,
  ];

  it('preserves long internal headings across as many lines as needed', () => {
    const heading = 'Capitolul IV. ' + 'Verificarea echipamentului de lucru '.repeat(22).trim();
    const result = cut(['Art. 1. Pregătirea mesei.', heading]);
    const blocks = result.instructions[0]?.body.blocks.slice(1, -1);
    expect(blocks).toHaveLength(3);
    expect(blocks?.map((block) => block.kind === 'heading' && block.text).join(' ')).toBe(heading);
  });

  it('collapses line breaks and drops blank paragraphs before validation', () => {
    const { instructions, unread } = cut(['Art. 1. Text\r\ncontinuat.', '  ']);
    expect(unread).toEqual([]);
    expect(instructions[0]?.body.blocks[0]).toEqual({
      kind: 'article',
      paragraphs: ['Text continuat.'],
    });
  });

  it.each([
    ['too_many_articles', articles(400), articles(401)],
    ['body_too_long', body(''), body('x')],
    ['heading_too_long', ['Capitolul I '.padEnd(300, 'X')], ['Capitolul I ' + 'X'.repeat(301)]],
    ['paragraph_too_long', ['x'.repeat(20_000)], ['x'.repeat(20_001)]],
    ['invalid_text', ['text'], ['te\u0000xt']],
    ['invalid_text', ['text'], ['te\ud800xt']],
  ] as const)('reports %s only beyond the accepted boundary', (reason, valid, invalid) => {
    expect(cut(valid).instructions).toHaveLength(1);
    expect(cut(invalid).unread.map((item) => item.reason)).toEqual([reason]);
  });
});

describe('fire-safety annex ending', () => {
  const opening = 'Anexa nr. 2';
  const title = 'Instrucțiuni de apărare împotriva incendiilor în depozit';
  const first = 'Se verifică iluminatul de siguranță.';
  const chapter = 'Capitolul VI. Dispoziții finale';
  const file = packFile('IPSU.docx', [
    line(opening),
    line(title),
    article(80, first),
    line(chapter),
    article(81, 'Se consemnează verificările.'),
  ]);
  const read = (endWords: string, source = file) =>
    cutInstructions(
      'su',
      [source],
      [{ ...entry('2', opening, endWords), file: file.path, category: 'premises_activity' }]
    );
  it.each(['', 'Citat absent'])(
    'reads articles past the annex label and title with an uncertain end (%s)',
    (end) => {
      const result = read(end);
      expect(result.unread).toEqual([]);
      expect(result.instructions[0]?.articles.map((a) => a.sourceNumber)).toEqual([80, 81]);
      expect(result.instructions[0]?.flags).toEqual([{ kind: 'end_not_found' }]);
      expect(result.instructions[0]?.location.firstParagraph).toBe(0);
    }
  );
  it('offers the final printed articles separately from the quoted body', () => {
    const [cut] = read(first).instructions;
    expect(cut?.location.lastParagraph).toBe(2);
    expect(cut?.continuation).toMatchObject({
      heading: chapter,
      articles: [{ number: 81, text: 'Se consemnează verificările.' }],
    });
  });
  it('compares the printed levels even when the quote ends on a point under the last article', () => {
    const quote = 'Seara se verifică ieșirile.';
    const source = packFile(file.path, [
      ...file.paragraphs.slice(0, 3),
      point('a)', quote),
      ...file.paragraphs.slice(3),
    ]);
    expect(read(quote, source).instructions[0]?.continuation?.articles[0]?.number).toBe(81);
  });
  it('still stops at the next title when the end is missing', () => {
    const source = packFile(file.path, [
      ...file.paragraphs,
      line('Instrucțiuni de apărare împotriva incendiilor în birouri'),
      article(1, 'Se predau cheile.'),
    ]);
    expect(read('', source).instructions[0]?.location.lastParagraph).toBe(4);
  });
  it.each([
    [line(chapter), article(1, 'Numerotare nouă.')],
    [line(chapter), article(81, 'Se verifică ușile.'), article(83, 'Lipsește un articol.')],
    [line(chapter), article(81, 'Se verifică ușile.'), line('Anexa nr. 3')],
    [
      line(chapter),
      article(81, 'Se verifică ușile.'),
      line('Capitolul VII. Alte reguli'),
      article(82, 'Se predau cheile.'),
    ],
    [line(chapter), line('Art. 81 din Legea nr. 1 se aplică.')],
    [line('Capitolul VI. Norme SSM pentru birouri'), article(81, 'Se verifică ușile.')],
    [line('Capitolul VI. Instrucțiuni specifice pentru birouri'), article(81, 'Se predau cheile.')],
  ])('does not offer an ambiguous or unrelated ending (%#)', (...tail) => {
    const source = packFile(file.path, [...file.paragraphs.slice(0, 3), ...tail]);
    const [cut] = read(first, source).instructions;
    expect(cut?.location.lastParagraph).toBe(2);
    expect(cut?.continuation).toBeUndefined();
  });
});
