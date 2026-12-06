import { readFileSync } from 'node:fs';

import { templatesUrl } from '@ssm-usor/document-engine/template-store';
import PizZip from 'pizzip';
import { describe, expect, it } from 'vitest';

import { hiringMinutes, hiringPlans } from '../../src/modules/trainings/proposal';

function paragraphs(file: string) {
  const xml = new PizZip(readFileSync(new URL(file, templatesUrl)))
    .file('word/document.xml')!
    .asText();
  return (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? []).map((paragraph) => {
    let text = '';
    paragraph.replace(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g, (_, run: string) => {
      text += run;
      return '';
    });
    return text.replace(/\u00a0/g, ' ').trim();
  });
}

const totals = (lines: string[]) =>
  lines.flatMap((line, index) => (line === 'TIMP TOTAL DE INSTRUIRE' ? [lines[index + 1]] : []));

describe('the hiring plans a training held is proposed from', () => {
  it('are the content lines and durations of the training themes 4.1', () => {
    const text = paragraphs('4.1_training_themes.docx');
    expect(text.join('\n')).toContain(
      `Conținutul instruirii\n${hiringPlans.ssm.introductoryGeneral}`
    );
    expect(text.join('\n')).toContain(
      `Conținutul instruirii\n${hiringPlans.ssm.workplaceOpening}{{#modules}}{{citation}}; {{/modules}}${hiringPlans.ssm.workplaceClosing}`
    );
    expect(totals(text)).toEqual([`${hiringMinutes.ssm} min`, `${hiringMinutes.ssm} min`]);
  });

  it('are the content lines and durations of the fire-safety training themes 3.1', () => {
    const text = paragraphs('fire/3.1_fire_training_themes.docx');
    expect(text).toContain(
      `CONȚINUTUL MATERIALULUI DE INSTRUIRE: ${hiringPlans.su.introductoryGeneral}`
    );
    expect(text).toContain(
      `CONȚINUTUL MATERIALULUI DE INSTRUIRE: ${hiringPlans.su.workplaceOpening}{{#modules}}{{citation}}; {{/modules}}${hiringPlans.su.workplaceInstructions} (Decizia nr. {{fire.decisionNumbers.instructions}})${hiringPlans.su.workplaceClosing}`
    );
    expect(totals(text)).toEqual([`${hiringMinutes.su} min`, `${hiringMinutes.su} min`]);
  });
});
