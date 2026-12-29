import PizZip from 'pizzip';
import { describe, expect, it } from 'vitest';

import { projectReadData } from './projection';
import { renderTemplate } from './render';
import { documentText } from './text';

function docx(body: string) {
  const zip = new PizZip();
  zip.file(
    '[Content_Types].xml',
    '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'
  );
  zip.file(
    '_rels/.rels',
    '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
  );
  zip.file(
    'word/document.xml',
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`
  );
  return zip.generate({ type: 'uint8array' });
}

const paragraph = (text: string) => `<w:p><w:r><w:t xml:space="preserve">${text}</w:t></w:r></w:p>`;

describe('renderTemplate reads and projectReadData', () => {
  it('keeps only the dotted fields a template reads, dropping unread siblings', () => {
    const template = docx(paragraph('{{client.legalName}} – {{fire.smoking.place}}'));
    const data = {
      client: { legalName: 'S.C. CLIENT S.R.L.', representativeName: 'Ion POP', role: 'Admin' },
      fire: {
        smoking: { place: 'Curte', allowed: true },
        waste: { kinds: ['Hârtie'] },
      },
      unused: 'ignored',
    };

    const { reads } = renderTemplate(template, data);

    expect(projectReadData(data, reads)).toEqual({
      client: { legalName: 'S.C. CLIENT S.R.L.' },
      fire: { smoking: { place: 'Curte' } },
    });
  });

  it('does not nest boolean or inverted section tags into inner paths', () => {
    const template = docx(
      paragraph(
        '{{#training.administrative}}{{training.administrativeFrequency}}{{/training.administrative}}' +
          '{{^training.worker}}none{{/training.worker}}'
      )
    );
    const data = {
      training: {
        administrative: true,
        administrativeFrequency: 'SEMESTRIAL',
        administrativeMonths: 'februarie',
        worker: false,
        workerFrequency: 'ANUAL',
      },
    };

    const { reads, document } = renderTemplate(template, data);

    expect(documentText(document)).toBe('SEMESTRIALnone');
    expect(projectReadData(data, reads)).toEqual({
      training: {
        administrative: true,
        administrativeFrequency: 'SEMESTRIAL',
        worker: false,
      },
    });
  });

  it('records each array row independently, including mixed conditional branches and nulls', () => {
    const template = docx(
      paragraph(
        '{{#fire.workplaces}}{{name}}:{{#manager}}{{name}}{{/manager}}{{^manager}}—{{/manager}}; {{/fire.workplaces}}'
      )
    );
    const data = {
      fire: {
        workplaces: [
          {
            name: 'Atelier',
            combustibleMaterials: 'Lemn',
            manager: { name: 'Ion Pop', jobTitle: 'Șef atelier' },
          },
          {
            name: 'Depozit',
            combustibleMaterials: 'Carton',
            manager: null,
          },
        ],
        waste: { kinds: ['Hârtie'] },
      },
    };

    const { reads, document } = renderTemplate(template, data);

    expect(documentText(document)).toBe('Atelier:Ion Pop; Depozit:—; ');
    expect(projectReadData(data, reads)).toEqual({
      fire: {
        workplaces: [
          { name: 'Atelier', manager: { name: 'Ion Pop' } },
          { name: 'Depozit', manager: null },
        ],
      },
    });
  });

  it('attributes outer-scope fallbacks and outer object sections inside loops to their real scope', () => {
    const template = docx(
      paragraph(
        '{{#fireThemes.categories}}{{label}} ({{fire.waste.contractor}})' +
          '{{#client}} {{legalName}}{{/client}}; {{/fireThemes.categories}}'
      )
    );
    const data = {
      client: { legalName: 'S.C. CLIENT S.R.L.', representativeName: 'Ana' },
      fire: {
        waste: { kinds: ['Hârtie'], contractor: 'S.C. SALUBRITATE S.R.L.' },
      },
      fireThemes: {
        categories: [
          { label: 'TESA', staffCategory: 'technical_administrative' },
          { label: 'Execuție', staffCategory: 'execution' },
        ],
      },
    };

    const { reads, document } = renderTemplate(template, data);

    expect(documentText(document)).toBe(
      'TESA (S.C. SALUBRITATE S.R.L.) S.C. CLIENT S.R.L.; Execuție (S.C. SALUBRITATE S.R.L.) S.C. CLIENT S.R.L.; '
    );
    expect(projectReadData(data, reads)).toEqual({
      client: { legalName: 'S.C. CLIENT S.R.L.' },
      fire: { waste: { contractor: 'S.C. SALUBRITATE S.R.L.' } },
      fireThemes: { categories: [{ label: 'TESA' }, { label: 'Execuție' }] },
    });
  });

  it('records both an inner null and the outer value it falls through to', () => {
    const template = docx(paragraph('{{#items}}{{#lead}}{{title}}{{/lead}}{{/items}}'));
    const data = {
      lead: { title: 'Outer', unused: 'x' },
      items: [
        { lead: null, extra: 1 },
        { lead: { title: 'Inner', unused: 'y' }, extra: 2 },
      ],
    };

    const { reads, document } = renderTemplate(template, data);

    expect(documentText(document)).toBe('OuterInner');
    expect(projectReadData(data, reads)).toEqual({
      lead: { title: 'Outer' },
      items: [{ lead: null }, { lead: { title: 'Inner' } }],
    });
  });

  it('tracks nested loops, primitive arrays with {{.}}, $index, $last, empty arrays and blank rows', () => {
    const template = docx(
      paragraph(
        '{{#groups}}{{$index}}:{{#tags}}{{.}}{{^$last}},{{/$last}}{{/tags}};{{/groups}}' +
          '{{#empty}}{{x}}{{/empty}}' +
          '{{#blanks}}*{{/blanks}}'
      )
    );
    const data = {
      groups: [
        { tags: ['a', 'b'], secret: 1 },
        { tags: ['c'], secret: 2 },
      ],
      empty: [],
      blanks: [{}, {}, {}],
    };

    const { reads, document } = renderTemplate(template, data);

    expect(documentText(document)).toBe('1:a,b;2:c;***');
    expect(projectReadData(data, reads)).toEqual({
      groups: [{ tags: ['a', 'b'] }, { tags: ['c'] }],
      empty: [],
      blanks: [{}, {}, {}],
    });
  });

  it('projects against the original unformatted data when rendering formatted names', () => {
    const template = docx(paragraph('{{client.legalName}}'));
    const original = {
      client: { legalName: 'S.C. PIPETECH S.R.L.', representativeName: 'Florin' },
    };
    const formatted = {
      client: { legalName: 'S.C.\u00a0PIPETECH\u00a0S.R.L.', representativeName: 'Florin' },
    };

    const { reads, document } = renderTemplate(template, formatted);

    expect(documentText(document)).toBe('S.C.\u00a0PIPETECH\u00a0S.R.L.');
    expect(projectReadData(original, reads)).toEqual({
      client: { legalName: 'S.C. PIPETECH S.R.L.' },
    });
  });

  it('retains declared unprinted paths, handles optional keys and empty arrays, and never mutates data', () => {
    const data = {
      annexes: [{ number: 1, title: 'T1', versionId: 'v1', versionDate: '01.01.2026' }],
      emptyList: [] as { id: string }[],
      eventRegisters: {
        annex15: [{ caseId: 'c1', cells: ['row1'] }, { cells: [''] }],
      },
      themes: {
        ownInstructionsRevision: { id: 'r1', number: 1, versionIds: ['v1'] },
      },
      dutyAnnexes: [
        { positionId: 'p1', workplaceManagerDuties: { people: 'Ion', employeeIds: ['e1'] } },
        { positionId: 'p2', workplaceManagerDuties: null },
      ],
    };
    const snapshot = projectReadData(
      data,
      [{ path: ['annexes', 0, 'title'], kind: 'value' }],
      [
        'annexes[].versionId',
        'emptyList[].id',
        'eventRegisters.annex15[].caseId',
        'eventRegisters.annex15[].cells',
        'themes.ownInstructionsRevision',
        'dutyAnnexes[].positionId',
        'dutyAnnexes[].workplaceManagerDuties',
        'missing.path',
      ]
    );

    expect(snapshot).toEqual({
      annexes: [{ title: 'T1', versionId: 'v1' }],
      emptyList: [],
      eventRegisters: {
        annex15: [{ caseId: 'c1', cells: ['row1'] }, { cells: [''] }],
      },
      themes: {
        ownInstructionsRevision: { id: 'r1', number: 1, versionIds: ['v1'] },
      },
      dutyAnnexes: [
        { positionId: 'p1', workplaceManagerDuties: { people: 'Ion', employeeIds: ['e1'] } },
        { positionId: 'p2', workplaceManagerDuties: null },
      ],
    });
    expect(
      'caseId' in (snapshot.eventRegisters as { annex15: Record<string, unknown>[] }).annex15[1]!
    ).toBe(false);

    (
      snapshot.themes as { ownInstructionsRevision: { versionIds: string[] } }
    ).ownInstructionsRevision.versionIds.push('v2');
    expect(data.themes.ownInstructionsRevision.versionIds).toEqual(['v1']);
  });

  it('tracks dotted array indexes and array length reads without needing retention', () => {
    const template = docx(
      paragraph('{{rows.0.name}} ({{rows.length}}): {{#rows}}{{cells.0}}|{{/rows}}')
    );
    const data = {
      rows: [
        { name: 'First', extra: 'unused', cells: ['a0', 'a1'] },
        { name: 'Second', extra: 'unused', cells: ['b0', 'b1'] },
      ],
    };

    const { reads, document } = renderTemplate(template, data);

    expect(documentText(document)).toBe('First (2): a0|b0|');
    expect(projectReadData(data, reads)).toEqual({
      rows: [{ name: 'First', cells: ['a0', 'a1'] }, { cells: ['b0', 'b1'] }],
    });
  });

  it('records blocking intermediate nulls and empty arrays when dotted lookups fall back to outer scopes', () => {
    const template = docx(paragraph('{{#items}}{{lead.name}}/{{cells.0}};{{/items}}'));
    const data = {
      lead: { name: 'Outer', extra: 1 },
      cells: ['Fallback'],
      items: [{ lead: null, cells: [], extra: 2 }],
    };

    const { reads, document } = renderTemplate(template, data);

    expect(documentText(document)).toBe('Outer/Fallback;');
    expect(projectReadData(data, reads)).toEqual({
      lead: { name: 'Outer' },
      cells: ['Fallback'],
      items: [{ lead: null, cells: [] }],
    });
  });

  it('throws when a recorded read path cannot be applied to the source data', () => {
    expect(() =>
      projectReadData({ rows: ['a'] }, [{ path: ['rows', '0'], kind: 'value' }])
    ).toThrow(/Cannot project read path/);
    expect(() => projectReadData({ rows: null }, [{ path: ['rows'], kind: 'array' }])).toThrow(
      /not an array/
    );
    expect(() => projectReadData({ item: 'text' }, [{ path: ['item'], kind: 'object' }])).toThrow(
      /not a plain object/
    );
  });
});
