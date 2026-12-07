import { readFileSync } from 'node:fs';

import PizZip from 'pizzip';
import { describe, expect, it } from 'vitest';

import { ssmAnnexData, ssmAnnexSample, suAnnexData, suAnnexSample } from '../tools/annex-samples';
import { annexParagraphs, appendAnnexes, renderAnnex } from './annex';
import { annexTemplate } from './annex-template';
import { TemplateError, templatePlaceholders } from './render';
import { convert, converter } from './test/converter';

const templatesUrl = new URL('../templates/', import.meta.url);
const read = (name: string) => new Uint8Array(readFileSync(new URL(name, templatesUrl)));

const decode = (text: string) =>
  text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
const paragraphTexts = (xml: string) =>
  (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? []).map((paragraph) =>
    decode(
      [...paragraph.matchAll(/<w:t[^>]*>([^<]*)<\/w:t>|<w:tab\/>/g)]
        .map((match) => match[1] ?? '\t')
        .join('')
    )
  );
const part = (file: Uint8Array, name: string) => new PizZip(file).file(name)!.asText();
const headerParts = (file: Uint8Array) =>
  Object.keys(new PizZip(file).files).filter((name) => /^word\/[\w-]*header\d*\.xml$/.test(name));

describe('annexParagraphs', () => {
  it('numbers the articles by their place and never the headings', () => {
    const paragraphs = annexParagraphs({
      blocks: [
        { kind: 'heading', text: 'Domeniul de aplicare' },
        { kind: 'article', paragraphs: ['Prima regulă.'] },
        { kind: 'heading', text: 'Acțiuni interzise' },
        { kind: 'article', paragraphs: ['A doua regulă.', 'Explicația ei.'] },
      ],
    });
    expect(
      paragraphs.map((paragraph) => paragraph.heading || paragraph.article || paragraph.paragraph)
    ).toEqual([
      'Domeniul de aplicare',
      { number: 1, text: 'Prima regulă.' },
      'Acțiuni interzise',
      { number: 2, text: 'A doua regulă.' },
      'Explicația ei.',
    ]);
  });

  it('hangs a paragraph from its marker, letters under numbers one tier deeper', () => {
    const [, ...items] = annexParagraphs({
      blocks: [
        {
          kind: 'article',
          paragraphs: [
            'Se verifică:',
            '1. cablul;',
            'a) izolația;',
            'b)   ștecherul;',
            '2. apărătoarea;',
            '– fixarea ei.',
            'Fără marcaj.',
          ],
        },
        { kind: 'article', paragraphs: ['Se interzice:', 'a) fumatul;', '• focul deschis.'] },
      ],
    });
    const tiers = items.map((item) =>
      item.item1
        ? [1, item.item1]
        : item.item2
          ? [2, item.item2]
          : item.item3
            ? [3, item.item3]
            : item.article
              ? ['article', item.article.text]
              : ['paragraph', item.paragraph]
    );
    expect(tiers).toEqual([
      [1, { marker: '1.', text: 'cablul;' }],
      [2, { marker: 'a)', text: 'izolația;' }],
      [2, { marker: 'b)', text: 'ștecherul;' }],
      [1, { marker: '2.', text: 'apărătoarea;' }],
      [3, { marker: '–', text: 'fixarea ei.' }],
      ['paragraph', 'Fără marcaj.'],
      ['article', 'Se interzice:'],
      [1, { marker: 'a)', text: 'fumatul;' }],
      [2, { marker: '•', text: 'focul deschis.' }],
    ]);
  });

  it('keeps an alineat at the article’s first tier, never under the letters before it', () => {
    const tiersOf = (paragraphs: string[]) =>
      annexParagraphs({ blocks: [{ kind: 'article', paragraphs }] })
        .slice(1)
        .map((item) => (item.item1 ? 1 : item.item2 ? 2 : item.item3 ? 3 : 0));

    expect(
      tiersOf([
        'Personalul are atribuțiile:',
        'a) verifică stingătoarele;',
        'b) ține căile de evacuare libere;',
        '(2) Atribuțiile de la alin. (1) lit. a) se trec în fișa postului.',
        'a) la angajare;',
        'b) la schimbarea postului.',
      ])
    ).toEqual([1, 1, 1, 2, 2]);
    expect(
      tiersOf([
        '(1) Spălătoria are un responsabil care:',
        'a) verifică uscătoarele;',
        '(2) Responsabilul este numit prin decizie.',
      ])
    ).toEqual([2, 1]);
  });
});

describe.each([
  {
    domain: 'ssm' as const,
    code: 'IPSSM',
    prefix: 'I.P.S.S.M.',
    of: 'securității și sănătății în muncă',
  },
  { domain: 'su' as const, code: 'IPSU', prefix: 'I.P.S.U.', of: 'situațiilor de urgență' },
])('the $domain annex template', ({ domain, code, prefix, of }) => {
  const template = annexTemplate(domain);
  const sample = domain === 'ssm' ? ssmAnnexSample : suAnnexSample;
  const data = domain === 'ssm' ? ssmAnnexData : suAnnexData;
  const rendered = renderAnnex(domain, sample, data);

  it('asks for the header of the own instructions, the annex and its paragraphs', () => {
    expect(templatePlaceholders(template)).toEqual(
      [
        '.',
        'branding',
        'client.legalName',
        'client.representativeName',
        'client.representativeRole',
        ...(domain === 'su' ? ['fireSafetyTechnician.name'] : []),
        'issueDate',
        'marker',
        'number',
        'paragraphs',
        'provider.legalName',
        ...(domain === 'ssm' ? ['provider.representativeName', 'provider.representativeRole'] : []),
        ...(domain === 'ssm' ? ['dash1', 'dash2', 'dash3'] : []),
        'text',
        'title',
        'versionDate',
        'article',
        'heading',
        'item1',
        'item2',
        'item3',
        'paragraph',
      ]
        .filter((name) => name !== '.')
        .sort()
    );
  });

  it('prints the title page, then the text, then the acts it rests on', () => {
    const texts = paragraphTexts(part(rendered, 'word/document.xml')).filter(Boolean);
    expect(texts.slice(0, 4)).toEqual([
      `ANEXA ${data.number}`,
      `la Instrucțiunile proprii în domeniul ${of}`,
      `${prefix} ${data.title}`,
      `versiunea din ${data.versionDate}`,
    ]);
    expect(texts[4]).toBe('Domeniul de aplicare');
    expect(texts[5]).toMatch(/^Art\. 1\.\s+Prezenta instrucțiune se aplică /);
    expect(texts.at(-1)).toMatch(
      domain === 'ssm'
        ? /^Acte normative avute în vedere: Legea nr\. 319\/2006 .* H\.G\. nr\. 1425\/2006\.$/
        : /^Acte normative avute în vedere: Legea nr\. 307\/2006 .* O\.M\.A\.I\. nr\. 163\/2007\.$/
    );
    const articles = texts.filter((text) => /^Art\. \d+\./.test(text));
    expect(articles).toHaveLength(sample.blocks.filter((block) => block.kind === 'article').length);
    expect(articles.at(-1)).toMatch(new RegExp(`^Art\\. ${articles.length}\\.\\s`));
  });

  it('starts the text on a page of its own', () => {
    const xml = part(rendered, 'word/document.xml');
    const breakAt = xml.indexOf('<w:br w:type="page"/>');
    expect(breakAt).toBeGreaterThan(xml.indexOf('versiunea din'));
    expect(breakAt).toBeLessThan(xml.indexOf('Domeniul de aplicare'));
  });

  it('sets "Art. N." in bold and hangs a marked paragraph from its marker', () => {
    const xml = part(rendered, 'word/document.xml');
    expect(xml).toMatch(/<w:b\/><\/w:rPr><w:t[^>]*>Art\. 1\.<\/w:t>/);
    expect(xml).toMatch(
      /<w:pStyle w:val="AnnexItem1"\/>[\s\S]*?<w:t[^>]*>a\)<\/w:t>(?:(?!<w:t[ >])[\s\S])*(?:<w:t\/>)?<w:tab\/>/
    );
    const styles = part(rendered, 'word/styles.xml');
    const style = (id: string) =>
      new RegExp(`w:styleId="${id}">[\\s\\S]*?</w:style>`).exec(styles)![0];
    if (domain === 'su') {
      expect(style('AnnexItem1')).toMatch(
        /<w:ind w:hanging="360" w:left="360"\/><w:jc w:val="both"\/>/
      );
      expect(style('AnnexArticle')).toContain('<w:jc w:val="both"/>');
      return;
    }
    for (const id of ['AnnexArticle', 'AnnexParagraph', 'AnnexItem1', 'AnnexItem2', 'AnnexItem3'])
      expect(style(id)).toContain('<w:jc w:val="left"/>');
    expect(style('AnnexItem1')).toContain('<w:ind w:hanging="454" w:left="814"/>');
    expect(style('AnnexItem2')).toContain('<w:ind w:hanging="454" w:left="1174"/>');
    expect(style('AnnexArticle')).toMatch(/<w:tab w:val="left" w:pos="1080"[^>]*\/>/);
    expect(xml).toMatch(/<w:b\/>(?:(?!<\/w:r>)[\s\S])*<w:t[^>]*>a\)<\/w:t>/);
  });

  it('prints every bullet as the en dash of the common part, whatever glyph was typed', () => {
    const typed = {
      blocks: [
        {
          kind: 'article' as const,
          paragraphs: [
            'Se interzice:',
            '• fumatul;',
            '– focul deschis;',
            'a) în depozit:',
            '▪ cutiile de carton;',
            '» buteliile;',
            '- recipientele.',
          ],
        },
      ],
    };
    const xml = part(renderAnnex(domain, typed, data), 'word/document.xml');
    const items = (xml.match(/<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*<\/w:p>/g) ?? []).filter(
      (paragraph) => /AnnexItem|AnnexDash/.test(paragraph)
    );
    const labels = items.map((paragraph) => paragraphTexts(paragraph)[0]!.split('\t')[0]);
    if (domain === 'su') {
      expect(labels).toEqual(['•', '–', 'a)', '▪', '-']);
      return;
    }
    expect(labels).toEqual(['–', '–', 'a)', '–', '–', '–']);
    expect(items.map((paragraph) => /w:val="(Annex\w+)"/.exec(paragraph)![1])).toEqual([
      'AnnexDash1',
      'AnnexDash1',
      'AnnexItem2',
      'AnnexDash1',
      'AnnexDash1',
      'AnnexDash1',
    ]);
    // The common part's tiers: the dash at 6.35 mm, 12.7 mm, 19.05 mm, its text 6.35 mm further.
    const styles = part(renderAnnex(domain, typed, data), 'word/styles.xml');
    const indent = (id: string) =>
      new RegExp(`w:styleId="${id}">[\\s\\S]*?<w:ind ([^>]*)/>`).exec(styles)![1];
    expect(indent('AnnexDash1')).toBe('w:hanging="360" w:left="720"');
    expect(indent('AnnexDash2')).toBe('w:hanging="360" w:left="1080"');
    expect(indent('AnnexDash3')).toBe('w:hanging="360" w:left="1440"');
    const item = (id: string) => /w:hanging="(\d+)" w:left="(\d+)"/.exec(indent(id)!)!;
    expect(
      ['AnnexItem1', 'AnnexItem2', 'AnnexItem3'].map(
        (id) => Number(item(id)[2]) - Number(item(id)[1])
      )
    ).toEqual([360, 720, 1080]);
  });

  it('sets "Art. N." on a line of its own over an article\'s alineats or its list, in the occupational safety annex', () => {
    const body = {
      blocks: [
        { kind: 'article' as const, paragraphs: ['Riscuri potențiale:', '– cădere;', '– lovire.'] },
        {
          kind: 'article' as const,
          paragraphs: ['(1) Lucrătorii poartă casca.', '(2) Casca se verifică:', 'a) zilnic.'],
        },
        { kind: 'article' as const, paragraphs: ['Se interzice fumatul.'] },
        { kind: 'article' as const, paragraphs: ['Acțiuni: (1) Se anunță.', '(2) Se stinge.'] },
        { kind: 'article' as const, paragraphs: ['Echipamentul de protecție', '(1) Casca.'] },
        {
          kind: 'article' as const,
          paragraphs: ['Instruirea are trei faze.', 'Fișa se semnează.'],
        },
        { kind: 'article' as const, paragraphs: ['Se interzice accesul.', '– în birouri.'] },
      ],
    };
    const xml = part(renderAnnex(domain, body, data), 'word/document.xml');
    const lines = (xml.match(/<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*<\/w:p>/g) ?? [])
      .filter((paragraph) => /AnnexArticle|AnnexParagraph|AnnexItem|AnnexDash/.test(paragraph))
      .map(
        (paragraph) =>
          `${/w:val="Annex(\w+)"/.exec(paragraph)![1]}: ${paragraphTexts(paragraph).join('').trim()}`
      );
    if (domain === 'su') {
      expect(lines).toEqual([
        'Article: Art. 1. Riscuri potențiale:',
        'Item1: –\tcădere;',
        'Item1: –\tlovire.',
        'Article: Art. 2. (1) Lucrătorii poartă casca.',
        'Item1: (2)\tCasca se verifică:',
        'Item2: a)\tzilnic.',
        'Article: Art. 3. Se interzice fumatul.',
        'Article: Art. 4. Acțiuni: (1) Se anunță.',
        'Item1: (2)\tSe stinge.',
        'Article: Art. 5. Echipamentul de protecție',
        'Item1: (1)\tCasca.',
        'Article: Art. 6. Instruirea are trei faze.',
        'Paragraph: Fișa se semnează.',
        'Article: Art. 7. Se interzice accesul.',
        'Item1: –\tîn birouri.',
      ]);
      return;
    }
    expect(lines).toEqual([
      'Article: Art. 1.',
      'Paragraph: Riscuri potențiale:',
      'Dash1: –\tcădere;',
      'Dash1: –\tlovire.',
      'Article: Art. 2.',
      'Paragraph: (1) Lucrătorii poartă casca.',
      'Paragraph: (2) Casca se verifică:',
      'Item1: a)\tzilnic.',
      'Article: Art. 3.\tSe interzice fumatul.',
      'Article: Art. 4.',
      'Paragraph: Acțiuni:',
      'Paragraph: (1) Se anunță.',
      'Paragraph: (2) Se stinge.',
      'Article: Art. 5.',
      'Paragraph: Echipamentul de protecție',
      'Paragraph: (1) Casca.',
      'Article: Art. 6.',
      'Paragraph: Instruirea are trei faze.',
      'Paragraph: Fișa se semnează.',
      'Article: Art. 7.\tSe interzice accesul.',
      'Dash1: –\tîn birouri.',
    ]);
    expect(xml).toMatch(/<w:keepNext\/>(?:(?!<\/w:p>)[\s\S])*Art\. 1\./);
    expect(xml).toMatch(/<w:b\/><\/w:rPr><w:t>\(2\)<\/w:t>/);
  });

  it('keeps a line that ends with ":" and the last article with what follows them', () => {
    if (domain === 'su') return;
    const xml = part(rendered, 'word/document.xml');
    const paragraphs = xml.match(/<w:p\b[^>]*>(?:(?!<\/w:p>)[\s\S])*<\/w:p>/g)!;
    const leadIns = paragraphs.filter(
      (paragraph) =>
        /:<\/w:t><\/w:r><\/w:p>$/.test(paragraph) && /Annex(Article|Paragraph|Item)/.test(paragraph)
    );
    expect(leadIns.length).toBeGreaterThan(0);
    for (const paragraph of leadIns) expect(paragraph).toContain('<w:keepNext/>');
    const acts = paragraphs.findIndex((paragraph) => paragraph.includes('AnnexActs'));
    expect(paragraphs[acts - 1]).toContain('<w:keepNext/>');
  });

  it('names the annex in its header and counts its pages within it', () => {
    for (const name of headerParts(rendered)) {
      const text = paragraphTexts(part(rendered, name)).join('|');
      expect(text).toContain(`Cod document:|${code}`);
      expect(text).toContain(
        `Anexa ${data.number} la Instrucțiunile proprii în domeniul ${of}:|${prefix} ${data.title} · versiunea din ${data.versionDate}`
      );
      expect(text).toMatch(new RegExp(`Anexa ${data.number}\\|Pag\\. \\d+ din \\d+`));
      expect(part(rendered, name)).toMatch(/<w:instrText[^>]*> PAGE <[\s\S]*> NUMPAGES </);
      if (domain === 'su') expect(text).toContain('Cadru tehnic PSI|Mihai STANCU');
    }
  });

  it('carries the same box of document details as the common part', () => {
    const firstRow = (file: Uint8Array) =>
      paragraphTexts(part(file, 'word/header1.xml').split('</w:tr>')[0]!).join('|');
    const common = read(
      domain === 'ssm' ? '3.1_own_instructions.docx' : 'fire/2.1_fire_own_instructions.docx'
    );
    expect(firstRow(template)).toBe(firstRow(common));
  });

  it('closes every page with the branding line, as the flag says', () => {
    const footer = (file: Uint8Array) => paragraphTexts(part(file, 'word/footer1.xml')).join('');
    expect(footer(rendered)).toBe('Document generat cu SSM Ușor · ssmusor.ro');
    expect(footer(renderAnnex(domain, sample, { ...data, branding: false }))).toBe('');
  });

  it('keeps what a member typed as text, never as markup', () => {
    const typed = renderAnnex(
      domain,
      { blocks: [{ kind: 'article', paragraphs: ['Tensiune < 50 V & curent {{mic}}.'] }] },
      data
    );
    expect(paragraphTexts(part(typed, 'word/document.xml'))).toContain(
      `Art. 1.${domain === 'ssm' ? '\t' : ' '}Tensiune < 50 V & curent {{mic}}.`
    );
  });

  it('refuses to render without the annex it prints', () => {
    expect(() => renderAnnex(domain, sample, { ...data, versionDate: undefined })).toThrow(
      TemplateError
    );
  });
});

describe('appendAnnexes', () => {
  const common = read('3.1_own_instructions.docx');
  const annexes = [
    renderAnnex('ssm', ssmAnnexSample, ssmAnnexData),
    renderAnnex('ssm', ssmAnnexSample, { ...ssmAnnexData, number: 3, title: 'Ajutor de bucătar' }),
  ];
  const merged = appendAnnexes(common, annexes);
  const documentXml = part(merged, 'word/document.xml');
  const sections = documentXml.match(/<w:sectPr\b[\s\S]*?<\/w:sectPr>/g) ?? [];

  it('returns the common part alone when no module is annexed', () => {
    expect(appendAnnexes(common, [])).toBe(common);
  });

  it('keeps the common part, then each annex as a section of its own', () => {
    expect(sections).toHaveLength(3);
    const texts = paragraphTexts(documentXml);
    const commonTexts = paragraphTexts(part(common, 'word/document.xml'));
    expect(texts.slice(0, commonTexts.length)).toEqual(commonTexts);
    expect(texts.filter((text) => /^ANEXA \d$/.test(text))).toEqual(['ANEXA 2', 'ANEXA 3']);
    expect(documentXml.match(/<w:body>/g)).toHaveLength(1);
    expect(documentXml.trimEnd()).toMatch(/<\/w:sectPr><\/w:body><\/w:document>$/);
  });

  it('numbers the pages of each annex from 1 under its own header and footer', () => {
    const rels = part(merged, 'word/_rels/document.xml.rels');
    const types = part(merged, '[Content_Types].xml');
    const commonHeaders = new Set(
      [...sections[0]!.matchAll(/<w:headerReference\b[^>]*r:id="([^"]+)"/g)].map(
        (match) => match[1]
      )
    );
    for (const [index, section] of sections.slice(1).entries()) {
      expect(section).toMatch(/<w:pgNumType\b[^>]*w:start="1"/);
      expect(section).toMatch(/<w:type w:val="nextPage"\/>/);
      for (const type of ['default', 'even', 'first']) {
        for (const kind of ['header', 'footer']) {
          const id = new RegExp(`<w:${kind}Reference w:type="${type}" r:id="([^"]+)"`).exec(
            section
          )?.[1];
          expect(id).toBeDefined();
          expect(commonHeaders.has(id)).toBe(false);
          const target = new RegExp(`Id="${id}"[^>]*Target="([^"]+)"`).exec(rels)?.[1];
          expect(target).toMatch(new RegExp(`^annex${index + 1}-${kind}\\d\\.xml$`));
          expect(types).toContain(`PartName="/word/${target}"`);
          const xml = part(merged, `word/${target}`);
          if (kind === 'header') {
            expect(paragraphTexts(xml).join('|')).toContain(`Anexa ${index + 2}|Pag. `);
          }
        }
      }
    }
    expect(sections[0]).not.toMatch(/w:start=/);
  });

  it('prints "Pag. X" alone, since the converter cannot count a section\'s pages', () => {
    for (const name of headerParts(merged)) {
      const xml = part(merged, name);
      expect(xml).not.toMatch(/NUMPAGES|SECTIONPAGES/);
      expect(xml).toMatch(/> PAGE </);
      expect(paragraphTexts(xml).join('|')).toMatch(/\|Pag\. \d+\|?$/);
    }
  });

  it("counts each section's pages with SECTIONPAGES when asked to", () => {
    const counted = appendAnnexes(common, annexes, { pageCount: 'section' });
    for (const name of headerParts(counted)) {
      const xml = part(counted, name);
      expect(xml).not.toMatch(/NUMPAGES/);
      expect(xml).toMatch(/> SECTIONPAGES </);
    }
  });

  const indents = (file: Uint8Array, prefix: string) =>
    headerParts(file)
      .filter((name) => name.startsWith(`word/${prefix}`))
      .flatMap((name) => part(file, name).match(/<w:tblInd\b[^>]*\/>/g) ?? []);

  it('sets the annex boxes on the margins of a common part in Word 2013 layout', () => {
    expect(part(common, 'word/settings.xml')).toContain('w:val="15"');
    expect(new Set(indents(merged, 'annex'))).toEqual(
      new Set(['<w:tblInd w:w="0" w:type="dxa"/>'])
    );
  });

  // A revision generated before its set moved to Word 2013 layout keeps the mode it was saved in.
  it.each([
    ['SSM', common, annexes],
    [
      'SU',
      read('fire/2.1_fire_own_instructions.docx'),
      [renderAnnex('su', suAnnexSample, suAnnexData)],
    ],
  ] as const)(
    'indents %s annex boxes in a common part saved in an older mode',
    (_, original, additions) => {
      const zip = new PizZip(original);
      zip.file(
        'word/settings.xml',
        part(original, 'word/settings.xml').replace(
          /(w:name="compatibilityMode"[^>]*w:val=")15"/,
          '$112"'
        )
      );
      for (const name of headerParts(original)) {
        zip.file(name, part(original, name).replace(/<w:tblInd w:w="0"/g, '<w:tblInd w:w="55"'));
      }
      const older = zip.generate({ type: 'uint8array' });
      const appended = appendAnnexes(older, additions);
      expect(part(older, 'word/settings.xml')).toMatch(/w:name="compatibilityMode"[^>]*w:val="12"/);
      expect(part(appended, 'word/settings.xml')).toBe(part(older, 'word/settings.xml'));
      expect(indents(appended, 'header')).toEqual(indents(older, 'header'));
      expect(new Set(indents(appended, 'annex'))).toEqual(
        new Set(['<w:tblInd w:w="55" w:type="dxa"/>'])
      );
    }
  );

  it('leaves the annex boxes as they are when both parts share a mode', () => {
    const fire = read('fire/2.1_fire_own_instructions.docx');
    const annex = renderAnnex('su', suAnnexSample, suAnnexData);
    expect(new Set(indents(appendAnnexes(fire, [annex]), 'annex'))).toEqual(
      new Set(indents(annex, 'header'))
    );
  });

  it('brings the annex styles the common part lacks, once', () => {
    const styles = part(merged, 'word/styles.xml');
    for (const id of ['AnnexHeading', 'AnnexArticle', 'AnnexItem1', 'AnnexActs']) {
      expect(styles.match(new RegExp(`w:styleId="${id}"`, 'g'))).toHaveLength(1);
    }
  });
});

const pageCount = (pdf: Uint8Array) =>
  new TextDecoder('latin1').decode(pdf).match(/\/Type\s*\/Page\b/g)?.length ?? 0;

describe.skipIf(!converter)('the converter', () => {
  it('prints the sample annexes on their pages: a title page, then the text', async () => {
    expect(pageCount(await convert(renderAnnex('ssm', ssmAnnexSample, ssmAnnexData)))).toBe(3);
    expect(pageCount(await convert(renderAnnex('su', suAnnexSample, suAnnexData)))).toBe(2);
  }, 60_000);

  it('opens a common part with annexes appended, each on pages of its own', async () => {
    const common = read('3.1_own_instructions.docx');
    const annex = renderAnnex('ssm', ssmAnnexSample, ssmAnnexData);
    const pages = pageCount(await convert(common));
    expect(pageCount(await convert(appendAnnexes(common, [annex, annex])))).toBe(pages + 6);
  }, 120_000);
});
