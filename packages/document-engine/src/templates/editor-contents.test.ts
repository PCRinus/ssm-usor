import { openTreeSession } from '@docx-editor.dev/core/binding';
import { detectBodyTocs, planTocEntries } from '@docx-editor.dev/core/store';
import PizZip from 'pizzip';
import { describe, expect, it } from 'vitest';

import { setSamples } from '../../tools/set-samples';
import { renderDocument } from '../render';
import { read } from './read';

const files = [
  '2.1_general_training_material.docx',
  '3.1_own_instructions.docx',
  '9.1_risk_assessment.docx',
  '11.1_employer_briefing.docx',
  'fire/2.1_fire_own_instructions.docx',
];

function updatedByEditor(docx: Uint8Array) {
  const opened = openTreeSession(docx);
  if (!opened.ok) throw new Error(`The editor rejected the file: ${opened.reason}`);
  const { session } = opened;
  const toc = detectBodyTocs(session.part())[0]!;
  const { entries, bookmarksToCreate } = planTocEntries(
    session.part(),
    session.documentOutline().filter(({ level }) => level < toc.instruction.outlineEnd),
    toc.instruction,
    new Map(),
    new Set([toc.beginParagraphId, toc.endParagraphId, ...toc.resultParagraphIds])
  );
  const applied = session.applyTreeOps([
    { op: 'replaceTocResult', tocId: toc.id, entries, bookmarksToCreate },
  ]);
  if (!applied.committed) throw new Error(`The editor refused the update: ${applied.reason}`);
  return session.save();
}

const attribute = (xml: string, name: string) =>
  Number(new RegExp(`w:${name}="(\\d+)"`).exec(xml)?.[1] ?? 0);

function contentsRows(docx: Uint8Array) {
  const body = new PizZip(docx).file('word/document.xml')!.asText();
  const start = body.indexOf('Table of Contents');
  const control = body.slice(start, body.indexOf('</w:sdt>', start));
  return (control.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? [])
    .map((row) => {
      const indent = /<w:ind\b[^>]*\/>/.exec(row)?.[0] ?? '';
      const tabs = /<w:tabs>[\s\S]*?<\/w:tabs>/.exec(row)?.[0] ?? '';
      const text = (row.match(/<w:r[ >][\s\S]*?<\/w:r>/g) ?? [])
        .map((run) => {
          const words = [...run.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:tab\/>/g)]
            .map(([, value]) => value ?? '\t')
            .join('');
          return run.includes('<w:b/>') && words ? `**${words}**` : words;
        })
        .join('');
      return {
        text,
        left: attribute(indent, 'left'),
        hanging: attribute(indent, 'hanging'),
        right: attribute(indent, 'right'),
        tab: attribute(tabs, 'pos'),
      };
    })
    .filter(({ text }) => text);
}

function withStyle(docx: Uint8Array, id: string, change: (style: string) => string) {
  const zip = new PizZip(docx);
  const styles = zip.file('word/styles.xml')!.asText();
  const pattern = new RegExp(`<w:style\\b[^>]*w:styleId="${id}"[\\s\\S]*?</w:style>`);
  zip.file('word/styles.xml', styles.replace(pattern, change));
  return zip.generate({ type: 'uint8array' });
}

// The editor alone cuts a heading at 200 characters and writes a row as plain text; the patch of
// @docx-editor.dev/core (pnpm-workspace.yaml) keeps both.
describe('a contents updated in the in-app editor', () => {
  it.each(files.flatMap((name) => setSamples.map(({ label, data }) => ({ name, label, data }))))(
    '$name ($label) reads as it was merged',
    ({ name, data }) => {
      const docx = renderDocument(read(name), data);
      const merged = contentsRows(docx);
      expect(merged.length).toBeGreaterThan(5);
      expect(contentsRows(updatedByEditor(docx))).toEqual(merged);
    }
  );

  it('keeps a title over 200 characters whole', () => {
    const { data } = setSamples.find(({ label }) => label === 'long')!;
    const docx = renderDocument(read('9.1_risk_assessment.docx'), data);
    const longest = Math.max(...contentsRows(updatedByEditor(docx)).map(({ text }) => text.length));
    expect(longest).toBeGreaterThan(210);
  });

  it('moves and widens the label column with the settings of "Particularizează"', () => {
    const { data } = setSamples[0]!;
    const docx = withStyle(
      renderDocument(read('3.1_own_instructions.docx'), data),
      'TOC1',
      (style) =>
        style
          .replace(/<w:sz w:val="\d+"\/>/, '<w:sz w:val="24"/>')
          .replace(/w:left="1134"/, 'w:left="1600"')
    );
    const [first] = contentsRows(updatedByEditor(docx));
    expect(first).toMatchObject({ left: 466 + 1778, hanging: 1778, tab: 466 + 1778 });
  });

  it('keeps every title of the SU 2.1 on its column at a smaller size', () => {
    const { data } = setSamples[0]!;
    const docx = withStyle(
      renderDocument(read('fire/2.1_fire_own_instructions.docx'), data),
      'TOC1',
      (style) => style.replace(/<w:sz w:val="\d+"\/>/, '<w:sz w:val="16"/>')
    );
    const labelled = contentsRows(updatedByEditor(docx)).filter(({ text }) =>
      text.startsWith('**Capitolul')
    );
    expect(labelled.length).toBeGreaterThan(20);
    for (const { text } of labelled) expect(text).toContain('.**\t');
  });
});
