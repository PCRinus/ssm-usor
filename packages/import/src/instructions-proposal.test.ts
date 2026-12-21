import { describe, expect, it } from 'vitest';

import type { DocxParagraph } from './instructions-docx';
import type { LibraryModule } from './instructions-library';
import {
  libraryTitle,
  pairsToJudge,
  prepareInstructionsComparison,
  proposeInstructions,
  readInstructionsAnswer,
} from './instructions-proposal';
import type { InstructionsAnswer } from './instructions-request';
import {
  article,
  bakerHeading,
  grinderHeading,
  ipssm,
  line,
  numberedLine,
  packFile,
  sharedEnding,
  tillHeading,
} from './test/instructions-pack';

describe('libraryTitle', () => {
  it('drops the lead every own instruction shares', () => {
    expect(
      libraryTitle(
        'Instructiuni proprii in domeniul securitatii si sanatatii in munca privind utilizarea autoturismelor in interes de serviciu'
      )
    ).toBe('Utilizarea autoturismelor in interes de serviciu');
    expect(
      libraryTitle(
        'Instrucţiuni proprii pentru securitatea si sanatatea in munca pentru activitati desfasurate in birouri'
      )
    ).toBe('Activitati desfasurate in birouri');
    expect(
      libraryTitle(
        'INSTRUCTIUNI DE APĂRARE ÎMPOTRIVA INCENDIILOR SPECIFICE ACTIVITATILOR DESFASURATE IN SPATII PENTRU COMERT'
      )
    ).toBe('Spatii pentru comert');
  });

  it('writes a title in capitals in sentence case, keeping its diacritics and acronyms', () => {
    expect(libraryTitle('MĂSURI DE PREVENIRE A ÎMBOLNĂVIRII CU SARS-CoV-2 ÎN SPĂLĂTORIE')).toBe(
      'Măsuri de prevenire a îmbolnăvirii cu SARS-CoV-2 în spălătorie'
    );
    expect(
      libraryTitle('INSTRUCȚIUNI PROPRII DE SSM PRIVIND UTILIZAREA STIVUITORULUI ISCIR ȘI A EIP')
    ).toBe('Utilizarea stivuitorului ISCIR și a EIP');
    expect(libraryTitle('Lucrul cu PSI și EIP')).toBe('Lucrul cu PSI și EIP');
  });

  it('keeps a title without that lead as written', () => {
    expect(libraryTitle('Utilizarea feliatorului')).toBe('Utilizarea feliatorului');
    expect(libraryTitle('Instrucțiuni proprii în domeniul securității în muncă')).toBe(
      'Instrucțiuni proprii în domeniul securității în muncă'
    );
  });

  it('keeps a title within the database’s 200 characters', () => {
    const long =
      'Utilizarea mașinii de tocat carne și a feliatorului din laboratorul de cofetărie '.repeat(4);

    const title = libraryTitle(long);

    expect(title.length).toBeLessThanOrEqual(200);
    expect(title.length).toBeGreaterThan(180);
    expect(long.startsWith(title)).toBe(true);
    expect(long.charAt(title.length)).toBe(' ');
  });

  it('cuts a title at 200 when a word boundary would leave much less', () => {
    const unbroken = `Feliator${'x'.repeat(250)}`;
    const oneLongWord = `Utilizarea ${'x'.repeat(250)}`;

    expect(libraryTitle(unbroken)).toBe(unbroken.slice(0, 200));
    expect(libraryTitle(oneLongWord)).toBe(oneLongWord.slice(0, 200));
  });
});

const named = packFile('SSM/Client.docx', [
  line(
    'Subcapitolul XIII.I. Instrucțiuni proprii privind folosirea frigiderului din laboratorul de cofetărie'
  ),
  article(1, 'Frigiderul S.C. BRUTĂRIA FICTIVĂ S.R.L. se curăță săptămânal, după ce a fost oprit.'),
]);

const answer: InstructionsAnswer = {
  instructions: [
    {
      file: ipssm.path,
      number: 'XIII.I',
      title: 'Instrucțiuni proprii privind utilizarea mașinii de tocat carne la brutăria din curte',
      category: 'work_equipment',
      startWords: grinderHeading,
      endWords: sharedEnding,
    },
    {
      file: ipssm.path,
      number: 'XIII.II',
      title: 'Instrucțiuni proprii privind lucrul la casa de marcat',
      category: 'work_equipment',
      startWords: `${tillHeading} Art. 7. Casa de marcat`,
      endWords: sharedEnding,
    },
    {
      file: ipssm.path,
      number: '1',
      title:
        'Instrucțiuni proprii privind activitățile desfășurate de brutarii din schimbul de noapte',
      category: 'work_activity',
      startWords: bakerHeading,
      endWords: 'brutarul predă locul de muncă curat schimbului de zi.',
    },
    {
      file: named.path,
      number: 'XIII.I',
      title: 'Instrucțiuni proprii privind folosirea frigiderului',
      category: 'work_equipment',
      startWords:
        'Subcapitolul XIII.I. Instrucțiuni proprii privind folosirea frigiderului din laboratorul de cofetărie',
      endWords:
        'Frigiderul S.C. BRUTĂRIA FICTIVĂ S.R.L. se curăță săptămânal, după ce a fost oprit.',
    },
  ],
  positions: [
    {
      post: 'BRUTAR',
      variant: '',
      clientPost: 'Brutar',
      section: 'workplace',
      citation: 'IPSSM Art. 1 – 6 ; IPSSM 1. Art. 1 – 3',
      file: 'SSM/Tematica.doc',
      quote: 'FUNCTIA : BRUTAR … IPSSM Art. 1 – 6 ; IPSSM 1. Art. 1 – 3',
    },
    {
      post: 'VANZATOR',
      variant: '',
      clientPost: 'Vânzător',
      section: 'workplace',
      citation: 'IPSSM Art. 1 – 3 ; 7 – 8',
      file: 'SSM/Tematica.doc',
      quote: 'FUNCTIA : VANZATOR … IPSSM Art. 1 – 3 ; 7 – 8',
    },
  ],
};

const client = { name: 'Brutăria Fictivă', legalName: 'BRUTĂRIA FICTIVĂ S.R.L.' };

describe('a contents list without page numbers', () => {
  const titles = [
    'Capitolul I. Dispoziții generale',
    'Capitolul II. Instrucțiuni proprii SSM pentru recepția coletelor',
    'Capitolul III. Instrucțiuni proprii SSM pentru expedierea coletelor',
  ];
  const rules = [
    'Documentele se păstrează la sediu.',
    'Se verifică ambalajul.',
    'Se verifică adresa destinatarului.',
  ];
  const entries = titles.map((title, i) => ({
    ...answer.instructions[0]!,
    number: ['I', 'II', 'III'][i]!,
    title,
    startWords: title,
    endWords: rules[i]!,
  }));
  const withContents = (front: DocxParagraph[]) =>
    packFile(ipssm.path, [
      ...front,
      ...titles.flatMap((title, i) => [line(title), article(i + 1, rules[i]!)]),
    ]);
  const selectedEntries = (complete: boolean) =>
    complete ? entries : entries.map((e) => ({ ...e, endWords: '' }));
  const positions = [{ ...answer.positions[0]!, citation: 'IPSSM Art. 1–2' }];

  it.each([true, false])(
    'keeps the common article out of recovered activities and job assignments (contents label %s)',
    (label) => {
      const file = withContents([
        ...(label ? [line('CUPRINS')] : []),
        ...titles.map((title) => line(title.toUpperCase())),
      ]);
      const result = readInstructionsAnswer('ssm', [file], {
        instructions: entries.slice(1),
        positions,
      });
      expect(result.positions[0]?.resolution).toEqual({
        kind: 'resolved',
        instructions: ['ssm-1'],
      });
      expect(result.instructions.map((m) => [m.number, m.articles[0]?.sourceNumber])).toEqual([
        ['II', 2],
        ['III', 3],
      ]);
      expect(result.unread).toEqual([]);
    }
  );

  it.each([
    ['Dosarul atelierului', ...titles],
    ['TABLA DE MATERII', ...titles],
    ['CUPRINS – INSTRUCȚIUNI', ...titles],
    ['CUPRINS', 'Capitolul I. Reguli generale', ...titles.slice(1)],
    ['CUPRINS', ...titles.slice(0, 2), 'Capitolul III. Instrucțiuni proprii SSM pentru livrare'],
    ['CUPRINS', titles[0]!, titles[1]!, 'Anexa 1. Fișa de lucru', titles[2]!],
  ])('does not assign a contents entry under %s to a job', (...front) => {
    const file = withContents(front.map(line));
    for (const complete of [true, false]) {
      const instructions = selectedEntries(complete).slice(1);
      const result = readInstructionsAnswer('ssm', [file], { instructions, positions });
      expect(result.positions[0]?.resolution).toEqual({
        kind: 'resolved',
        instructions: ['ssm-1'],
      });
      expect(result.instructions.map((m) => m.location.firstParagraph)).toEqual([
        front.length + 2,
        front.length + 4,
      ]);
      expect(result.unread).toEqual([]);
    }
  });

  it.each([true, false])(
    'keeps the first heading before introductory text when it repeats later (contents entries %s)',
    (listed) => {
      const front = listed ? titles.slice(1) : [];
      const file = packFile(ipssm.path, [
        line('Cuprins'),
        ...front.map(line),
        line(titles[0]!),
        line('Se aplică întregii unități.'),
        article(1, rules[0]!),
        ...titles.slice(1).flatMap((title, i) => [line(title), article(i + 2, rules[i + 1]!)]),
        line(titles[0]!),
        article(4, 'Se predau documentele la final de an.'),
      ]);
      for (const complete of [true, false]) {
        const instructions = selectedEntries(complete);
        const result = readInstructionsAnswer('ssm', [file], {
          instructions,
          positions: [{ ...positions[0]!, citation: 'IPSSM Art. 1' }],
        });
        expect(result.unread).toEqual([]);
        expect(result.instructions[0]?.location).toMatchObject({
          firstParagraph: front.length + 1,
          lastParagraph: front.length + 3,
        });
        expect(result.positions[0]?.resolution).toEqual({
          kind: 'resolved',
          instructions: ['ssm-1'],
        });
      }
    }
  );

  describe.each(['typed', 'word'] as const)('bare %s rules', (numbering) => {
    const bare = numberedLine(numbering);

    it('keeps the first real chapter before a repeated inner heading', () => {
      const delivery = 'Capitolul IV. Instrucțiuni proprii SSM pentru livrare';
      const file = packFile(ipssm.path, [
        line('Cuprins'),
        line('Capitolul I'),
        line('Capitolul IV'),
        line(titles[0]!),
        line('Se aplică tuturor lucrătorilor.'),
        bare(1, rules[0]!),
        bare(2, rules[1]!),
        line(delivery),
        line('Capitolul I. Reguli la pornire'),
        article(3, 'Se verifică vehiculul.'),
        line('Capitolul II. Reguli la oprire'),
        article(4, rules[2]!),
      ]);
      const result = readInstructionsAnswer('ssm', [file], {
        instructions: [
          { ...entries[0]!, endWords: rules[1]! },
          { ...entries[2]!, number: 'IV', title: delivery, startWords: delivery },
        ],
        positions: [{ ...positions[0]!, citation: 'IPSSM Art. 1–4' }],
      });
      expect(result.unread).toEqual([]);
      expect(result.instructions.map((m) => m.location.firstParagraph)).toEqual([3, 7]);
      expect(result.positions[0]?.resolution).toEqual({
        kind: 'resolved',
        instructions: ['ssm-1', 'ssm-2'],
      });
    });

    it('never treats chapters with rules as a contents list just because numbering restarts', () => {
      const file = packFile(ipssm.path, [
        line(titles[0]!),
        bare(1, rules[0]!),
        line(titles[1]!),
        bare(2, rules[1]!),
        line(titles[2]!),
        article(3, rules[2]!),
        line('Capitolul I. Primul ajutor'),
        article(4, 'Se verifică trusa.'),
        line('Capitolul II. Evacuare'),
        article(5, 'Se verifică ieșirile.'),
      ]);
      const result = readInstructionsAnswer('ssm', [file], {
        instructions: entries,
        positions: [{ ...positions[0]!, citation: 'IPSSM Art. 1–3' }],
      });
      expect(result.unread).toEqual([]);
      expect(result.instructions.map((m) => m.location.firstParagraph)).toEqual([0, 2, 4]);
      expect(result.positions[0]?.resolution).toEqual({
        kind: 'resolved',
        instructions: ['ssm-1', 'ssm-2', 'ssm-3'],
      });
    });
  });

  it.each([
    ['Art. 20 din Legea nr. 319/2006', 'CUPRINS', ...titles],
    [titles[2]!],
    [titles[2]!, '1. Dispoziții generale'],
    [
      'Cuprins',
      ...titles.map((title, i) => title.replace(/^Capitolul [IV]+/, 'Capitolul ' + (i + 1))),
    ],
  ])('does not recover a listed activity above the common chapter under %s', (...front) => {
    const file = withContents(front.map(line));
    const result = readInstructionsAnswer('ssm', [file], {
      instructions: entries.slice(1),
      positions,
    });
    expect(result.instructions.map((m) => m.articles.map((a) => a.sourceNumber))).toEqual([
      [2],
      [3],
    ]);
    expect(result.positions[0]?.resolution).toEqual({ kind: 'resolved', instructions: ['ssm-1'] });
  });

  const firstActivity = 'Capitolul I. Instrucțiuni proprii SSM pentru recepția coletelor';
  const secondActivity = 'Capitolul II. Instrucțiuni proprii SSM pentru expedierea coletelor';
  const paged = [firstActivity + ' .... 1', secondActivity + ' .... 2'];
  it.each([
    ['Cuprins', firstActivity, secondActivity],
    ['Cuprins'],
    ['Cuprins', ...paged],
    paged,
    [],
  ])('retains the actual first activity above restarted inner chapters (%#)', (...front) => {
    const file = packFile(ipssm.path, [
      ...front.map(line),
      line(firstActivity),
      line('Capitolul I. Reguli la pornire'),
      article(1, rules[0]!),
      line('Capitolul II. Reguli la oprire'),
      article(2, rules[1]!),
      line(secondActivity),
      article(3, rules[2]!),
    ]);
    const selected = [
      { ...entries[0]!, title: firstActivity, startWords: firstActivity, endWords: rules[1]! },
      { ...entries[1]!, title: secondActivity, startWords: secondActivity, endWords: rules[2]! },
    ];
    for (const instructions of [selected, [], selected.map((e) => ({ ...e, endWords: '' }))]) {
      const result = readInstructionsAnswer('ssm', [file], { instructions, positions });
      expect(result.unread).toEqual([]);
      expect(result.instructions.map((m) => m.articles.map((a) => a.sourceNumber))).toEqual([
        [1, 2],
        [3],
      ]);
      expect(result.instructions[0]?.location.firstParagraph).toBe(front.length);
      expect(result.positions[0]?.resolution).toEqual({
        kind: 'resolved',
        instructions: ['ssm-1'],
      });
    }
  });

  it('does not confuse outer and inner chapter numbers when a file has no contents', () => {
    const file = packFile(ipssm.path, [
      line('Capitolul I. Activitățile unității'),
      line(titles[1]!),
      line('Capitolul I. Reguli la pornire'),
      article(1, rules[0]!),
      line('Capitolul II. Reguli la oprire'),
      article(2, rules[1]!),
    ]);
    const result = readInstructionsAnswer('ssm', [file], { instructions: [], positions });
    expect(result.instructions.map((m) => m.articles.map((a) => a.sourceNumber))).toEqual([[1, 2]]);
    expect(result.positions[0]?.resolution).toEqual({ kind: 'resolved', instructions: ['ssm-1'] });
  });

  it.each([
    'Secțiunea 1. Scop',
    '1. Scop',
    '1.1 Scop',
    'Obligațiile lucrătorilor',
    'Anexe',
    'Partea a II-a. Reguli specifice',
    'Bibliografie',
    'Art. 20 din Legea 319/2006',
  ])('keeps %s in the contents list', (other) => {
    for (const at of [1, 3]) {
      const front = ['Cuprins', ...titles.slice(0, at), other, ...titles.slice(at)];
      const file = withContents(front.map(line));
      for (const complete of [true, false]) {
        const instructions = selectedEntries(complete);
        for (const start of [0, 1]) {
          const result = readInstructionsAnswer('ssm', [file], {
            instructions: instructions.slice(start),
            positions,
          });
          expect(result.unread).toEqual([]);
          expect(result.instructions.map((m) => m.location.firstParagraph)).toEqual(
            [5, 7, 9].slice(start)
          );
          expect(result.positions[0]?.resolution).toEqual({
            kind: 'resolved',
            instructions: start === 0 ? ['ssm-1', 'ssm-2'] : ['ssm-1'],
          });
        }
      }
    }
  });

  it.each(['typed', 'word'] as const)(
    'keeps %s numbered contents topics out of the selected job',
    (numbering) => {
      const topic = numberedLine(numbering);
      for (const at of [1, 2, 3]) {
        const front = [
          line('CUPRINS'),
          ...titles.slice(0, at).map(line),
          topic(1, 'Dispoziții generale'),
          topic(2, 'Domeniu de aplicare'),
          ...titles.slice(at).map(line),
        ];
        const file = withContents(front);
        for (const instructions of [entries.slice(1), selectedEntries(false).slice(1), []]) {
          const result = readInstructionsAnswer('ssm', [file], { instructions, positions });
          expect(result.unread).toEqual([]);
          expect(result.instructions.map((m) => m.articles.map((a) => a.sourceNumber))).toEqual([
            [2],
            [3],
          ]);
          expect(result.positions[0]?.resolution).toEqual({
            kind: 'resolved',
            instructions: ['ssm-1'],
          });
        }
      }
    }
  );

  const inner = ['Capitolul I. Reguli la pornire', 'Capitolul II. Reguli la oprire'];
  it.each([
    ['Cuprins', titles[0]!, titles[1]!, ...inner, titles[2]!],
    ['Cuprins', titles[0]!, 'Capitolul II. Recepția coletelor', ...inner, titles[2]!],
    [titles[0]!, 'Capitolul II. Recepția coletelor', ...inner, titles[2]!],
    ['Cuprins', titles[0]!, titles[1]!, titles[0]!, titles[1]!, titles[2]!],
  ])(
    'does not assign a common article to an activity from a list with inner chapters (%#)',
    (...front) => {
      const stop = 'Se oprește banda.';
      const file = packFile(ipssm.path, [
        ...front.map(line),
        line(titles[0]!),
        article(1, rules[0]!),
        line(titles[1]!),
        line(inner[0]!),
        article(2, rules[1]!),
        line(inner[1]!),
        article(3, stop),
        line(titles[2]!),
        article(4, rules[2]!),
      ]);
      const selected = [{ ...entries[1]!, endWords: stop }, entries[2]!];
      for (const instructions of [selected, selected.map((e) => ({ ...e, endWords: '' })), []]) {
        const result = readInstructionsAnswer('ssm', [file], {
          instructions,
          positions: [{ ...positions[0]!, citation: 'IPSSM Art. 1–3' }],
        });
        expect(result.unread).toEqual([]);
        expect(result.instructions.map((m) => m.articles.map((a) => a.sourceNumber))).toEqual([
          [2, 3],
          [4],
        ]);
        expect(result.positions[0]?.resolution).toEqual({
          kind: 'resolved',
          instructions: ['ssm-1'],
        });
      }
    }
  );

  it.each(['typed', 'word'] as const)(
    'keeps an unpunctuated %s rule when a later inner chapter reuses the number',
    (numbering) => {
      const text = 'Documentele se păstrează la sediu';
      const first = numberedLine(numbering)(1, text);
      for (const front of [
        [],
        ['Cuprins'],
        ['Cuprins', titles[0]! + ' .... 1', titles[1]! + ' .... 2'],
      ]) {
        for (const heading of [inner[0]!, titles[0]!]) {
          const file = packFile(ipssm.path, [
            ...front.map(line),
            line(titles[0]!),
            first,
            line(titles[1]!),
            line(heading),
            article(2, rules[1]!),
            line(inner[1]!),
            article(3, rules[2]!),
          ]);
          const result = readInstructionsAnswer('ssm', [file], {
            instructions: [
              { ...entries[0]!, endWords: text },
              { ...entries[1]!, endWords: rules[2]! },
            ],
            positions: [{ ...positions[0]!, citation: 'IPSSM Art. 1–3' }],
          });
          expect(result.unread).toEqual([]);
          expect(result.instructions.map((m) => m.location.firstParagraph)).toEqual([
            front.length,
            front.length + 2,
          ]);
          expect(result.positions[0]?.resolution).toEqual({
            kind: 'resolved',
            instructions: ['ssm-1', 'ssm-2'],
          });
        }
      }
    }
  );

  it.each([true, false])('starts the first selected chapter in the body (quoted end %s)', (end) => {
    const file = packFile(ipssm.path, [
      line('Cuprins'),
      ...titles.map(line),
      ...titles.flatMap((title, i) => [line(title), line('Art. ' + (i + 1) + '. ' + rules[i]!)]),
    ]);
    const first = entries[0]!;
    const instructions = [{ ...first, endWords: end ? first.endWords : '' }, ...entries.slice(1)];
    const result = readInstructionsAnswer('ssm', [file], { instructions, positions });
    expect(result.unread).toEqual([]);
    expect(
      result.instructions.map((m) => [m.location.firstParagraph, m.location.lastParagraph])
    ).toEqual([
      [4, 5],
      [6, 7],
      [8, 9],
    ]);
    expect(result.positions[0]?.resolution).toEqual({
      kind: 'resolved',
      instructions: ['ssm-1', 'ssm-2'],
    });
  });
});

describe('proposeInstructions', () => {
  it('cuts the pack, resolves the posts and compares each instruction with the library', async () => {
    const read = readInstructionsAnswer('ssm', [ipssm, named], answer);
    const library: LibraryModule[] = [
      {
        id: 'm-1',
        title: 'Utilizarea mașinii de tocat carne la brutăria din curte',
        category: 'work_equipment',
        domain: 'ssm',
        body: read.instructions[0]!.body,
      },
    ];

    const proposal = await proposeInstructions({ read, library, client });

    expect(proposal.positions.map((position) => position.resolution)).toEqual([
      { kind: 'resolved', instructions: ['ssm-1', 'ssm-3'] },
      { kind: 'undecided', reasons: [{ kind: 'cuts_instruction', instruction: 'ssm-2' }] },
    ]);
    expect(
      proposal.instructions.map((item) => [item.key, item.status, item.title, item.posts])
    ).toEqual([
      [
        'ssm-1',
        'identical',
        'Utilizarea mașinii de tocat carne la brutăria din curte (Brutăria Fictivă)',
        ['ssm-post-1'],
      ],
      ['ssm-2', 'new', 'Lucrul la casa de marcat', []],
      [
        'ssm-3',
        'new',
        'Activitățile desfășurate de brutarii din schimbul de noapte',
        ['ssm-post-1'],
      ],
      ['ssm-4', 'new', 'Folosirea frigiderului', []],
    ]);
    expect(proposal.instructions[3]!.flags).toEqual([
      { kind: 'client_name', name: 'BRUTĂRIA FICTIVĂ S.R.L.' },
    ]);
    expect(proposal.instructions[1]!.sourceNumbers).toEqual([7, 8, 9]);
    expect(await pairsToJudge(read, library)).toEqual([]);
  });

  it('keeps only the warning if including a final chapter would exceed the body limit', async () => {
    const title = 'Instrucțiuni de apărare împotriva incendiilor în depozit';
    const endWords = 'Se verifică iluminatul de siguranță.';
    const file = packFile('IPSU.docx', [
      line(title),
      article(80, endWords),
      line('Capitolul VI. Dispoziții finale'),
      article(81, 'x'.repeat(20_001)),
    ]);
    const read = readInstructionsAnswer('su', [file], {
      instructions: [
        {
          file: file.path,
          number: '2',
          title,
          category: 'premises_activity',
          startWords: title,
          endWords,
        },
      ],
      positions: [],
    });
    const result = await proposeInstructions({ read, library: [], client });
    expect(result.instructions[0]?.continuation).toBeUndefined();
    expect(result.instructions[0]?.flags).toContainEqual({ kind: 'possible_continuation' });
  });

  it('applies an instruction the pack holds twice to the posts that cite either copy', async () => {
    const twice = packFile('SSM/3.2._IPSSM.docx', [
      line(
        'Subcapitolul XIII.I. Instrucțiuni proprii privind lucrul cu cuptorul electric al laboratorului'
      ),
      article(
        4,
        'Cuptorul se pornește numai după ce s-a verificat ștecherul și cablul de alimentare.'
      ),
      line(
        'Subcapitolul XIII.II. Instrucțiuni proprii privind lucrul cu cuptorul electric al magazinului'
      ),
      article(
        5,
        'Cuptorul se pornește numai după ce s-a verificat ștecherul și cablul de alimentare.'
      ),
    ]);
    const entry = (number: string, place: string) => ({
      file: twice.path,
      number,
      title: `Lucrul cu cuptorul electric al ${place}`,
      category: 'work_equipment' as const,
      startWords: `Subcapitolul ${number}. Instrucțiuni proprii privind lucrul cu cuptorul electric al ${place}`,
      endWords:
        'Cuptorul se pornește numai după ce s-a verificat ștecherul și cablul de alimentare.',
    });
    const read = readInstructionsAnswer('ssm', [twice], {
      instructions: [entry('XIII.I', 'laboratorului'), entry('XIII.II', 'magazinului')],
      positions: [
        { ...answer.positions[0]!, citation: 'IPSSM Art. 5' },
        { ...answer.positions[1]!, citation: 'IPSSM Art. 4' },
      ],
    });

    read.instructions[1]!.flags.push(
      { kind: 'possible_continuation' },
      { kind: 'excluded_passage' }
    );
    const proposal = await proposeInstructions({ read, library: [], client });

    expect(proposal.instructions[0]?.flags).toContainEqual({ kind: 'possible_continuation' });
    expect(proposal.instructions[0]?.flags).toContainEqual({ kind: 'excluded_passage' });
    expect(proposal.instructions[0]?.otherLocations).toEqual([read.instructions[1]?.location]);
    expect(proposal.instructions.map((item) => [item.key, item.sameAs, item.posts])).toEqual([
      ['ssm-1', ['ssm-2'], ['ssm-post-1', 'ssm-post-2']],
    ]);
    expect(proposal.positions.map((position) => position.resolution)).toEqual([
      { kind: 'resolved', instructions: ['ssm-1'] },
      { kind: 'resolved', instructions: ['ssm-1'] },
    ]);
  });

  it('produces identical proposals when reusing a prepared comparison', async () => {
    const read = readInstructionsAnswer('ssm', [ipssm, named], answer);
    const library: LibraryModule[] = [
      {
        id: 'm-1',
        title: 'Utilizarea mașinii de tocat carne la brutăria din curte',
        category: 'work_equipment',
        domain: 'ssm',
        body: read.instructions[0]!.body,
      },
    ];
    const prepared = await prepareInstructionsComparison(read, library);
    const direct = await proposeInstructions({ read, library, client });
    const reused = await proposeInstructions({ read, library, client, prepared });

    expect(prepared.pairs).toEqual(await pairsToJudge(read, library));
    expect(reused).toEqual(direct);
  });
});
