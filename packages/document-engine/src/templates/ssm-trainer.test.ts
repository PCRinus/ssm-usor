import PizZip from 'pizzip';
import { describe, expect, it } from 'vitest';

import { templateCitations, type TemplateSource } from '../citations';
import { templateSources } from '../template-store';
import { paragraphsOf } from '../text';

// Who gives the SSM workplace and periodic training is decided in decision 1.1. A second document
// that says it for the client can contradict the decision, so it quotes the law or defers to it.

const decidingTypes = ['decision_training', 'ssm_duties', 'duties_acknowledgement'];

const head = String.raw`(?:conducător|șef)\p{L}*(?: direct\p{L}*)?(?: a[li])?(?: fiecărui)? loc\p{L}* de muncă`;
const giver = String.raw`(?:${head}|servici\p{L}* extern\p{L}*|specialist\p{L}*|prestator\p{L}*|lucrător\p{L}* desemna\p{L}*|\{\{provider\.)`;
const training = /instruir\p{L}* (?:la locul de muncă|periodic)/iu;
const givenBy = new RegExp(
  String.raw`(?<!\p{L})(?:(?:efectu|fac|făcu|asigur|realiz)\p{L}*,? (?:și )?(?:de către|de|prin)|prin) (?:personalul din cadrul )?${giver}`,
  'iu'
);
const gives = new RegExp(String.raw`${giver}[^.;]* (?<!care )efectu\p{L}* instruir`, 'iu');
// An item of a list of duties, whose title names who has them.
const listedDuty =
  /^\s*(?:–|\p{L}\)|\d+\.)?\s*(?:să )?efectu\p{L}* instruir\p{L}* (?:la locul de muncă|periodic)/iu;
const defers = /potrivit deciziei (?:de instruire|privind instruirea)/iu;
const namesParty = /\{\{(?:client|provider)\./u;

const saysWhoTrains = (text: string, quoted: boolean) => {
  const read = text.replaceAll('\u00a0', ' ');
  return (
    training.test(read) &&
    [givenBy, gives, listedDuty].some((pattern) => pattern.test(read)) &&
    !defers.test(read) &&
    (!quoted || namesParty.test(read))
  );
};

function statements(template: TemplateSource) {
  const quotes = templateCitations(template).filter(({ form }) => form === 'quote');
  return paragraphsOf(new PizZip(template.source).file('word/document.xml')!.asText())
    .filter(({ text }, index) =>
      saysWhoTrains(
        text,
        quotes.some(({ paragraph, lastParagraph }) => index >= paragraph && index <= lastParagraph)
      )
    )
    .map(({ text }) => `${template.file}: ${text.trim()}`);
}

// Kept: the employer briefing lists what the law asks of any head of a workplace, not who trains at
// this client.
const briefedDuty = (domain: string) =>
  `11.1_employer_briefing.docx: Obligațiile, atribuțiile și răspunderile în domeniul ${domain}, valabile pentru șefii locurilor de muncă, vor fi aceleași cu ale lucrătorilor doar că se vor suplimenta cu următoarea prevedere: să efectueze instruirea la locul de muncă, periodică și când este cazul, suplimentară la lucrătorii din subordine.`;

describe('who gives the SSM workplace and periodic training', () => {
  it('is said for the client only by decision 1.1 and the duties documents', () => {
    const templates = templateSources().filter(({ manifest }) => manifest !== 'fire');
    const deciding = templates.filter(({ typeKey }) => decidingTypes.includes(typeKey));
    expect(deciding).toHaveLength(decidingTypes.length);
    for (const template of deciding) expect(statements(template), template.file).not.toEqual([]);

    expect(
      templates.filter((template) => !deciding.includes(template)).flatMap(statements)
    ).toEqual([
      briefedDuty('securității și sănătății în muncă (conform Legii 319/2006 și H.G. 1425/2006)'),
      briefedDuty('situațiilor de urgență (conform Legii 307/2006)'),
    ]);
  });

  it.each([
    [
      'a contract that has the heads of the workplaces give it',
      'k) oferă sprijin de specialitate la instruirea periodică și la cea suplimentară, efectuate de conducătorii locurilor de muncă, și verifică anual, prin sondaj, cunoștințele lucrătorilor;',
      false,
    ],
    [
      'a contract that has the client give it through them',
      'e) asigură, prin conducătorii locurilor de muncă, instruirea la locul de muncă, instruirea periodică și cea suplimentară;',
      false,
    ],
    [
      'a quote turned into a statement about the client',
      '(1) În cadrul {{client.legalName}}, instruirea periodică se efectuează de către conducătorul locului de muncă.',
      true,
    ],
    [
      'an item of a list of duties',
      'l) efectuează instruirea periodică a personalului tehnico-administrativ;',
      false,
    ],
  ])('is found in %s', (_, text, quoted) => {
    expect(saysWhoTrains(text, quoted)).toBe(true);
  });

  it.each([
    [
      'the law',
      '(1) Instruirea periodică se efectuează de către conducătorul locului de muncă.',
      true,
    ],
    [
      'a sentence that defers to the decision',
      'În cadrul {{client.legalName}}, instruirea periodică poate fi efectuată și de către serviciul extern de prevenire și protecție, potrivit deciziei de instruire.',
      false,
    ],
    [
      'who writes the themes',
      'În cadrul {{client.legalName}}, instruirea periodică se va efectua pe baza tematicilor întocmite de către serviciul extern de prevenire și protecție – {{provider.legalName}} și aprobate de către angajatorul {{client.legalName}}, care vor fi păstrate la persoana care efectuează instruirea.',
      false,
    ],
    [
      'who verifies the training',
      'În cadrul {{client.legalName}}, verificarea efectuării instruirii periodice se face de către șeful ierarhic al celui care efectuează instruirea și prin sondaj de către angajator/ lucrătorul desemnat/ serviciul intern de prevenire și protecție/ serviciile externe de prevenire și protecție.',
      false,
    ],
  ])('is not mistaken for %s', (_, text, quoted) => {
    expect(saysWhoTrains(text, quoted)).toBe(false);
  });
});
