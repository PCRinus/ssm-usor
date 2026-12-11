import { describe, expect, it } from 'vitest';

import {
  buildClipboardTableHtml,
  buildClipboardTableTsv,
  escapeHtml,
  slugifyFilenamePart,
} from './export';
import type { CalculatorFactor } from './model';

const sampleFactors: CalculatorFactor[] = [
  {
    id: '1',
    component: 'means_of_production',
    description: 'Contact cu piese <sub tensiune> & „arc electric”',
    gravityClass: 7,
    probabilityClass: 2,
  },
  {
    id: '2',
    component: 'work_environment',
    description: '',
    gravityClass: 2,
    probabilityClass: 3,
  },
];

describe('escapeHtml', () => {
  it('escapes HTML meta-characters', () => {
    expect(escapeHtml('<script>alert("x" & \'y\')</script>')).toBe(
      '&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;'
    );
  });
});

describe('buildClipboardTableHtml', () => {
  it('renders an escaped HTML table with Romanian decimals and global risk footer', () => {
    const html = buildClipboardTableHtml({
      jobPosition: 'Electrician <hală> & întreținere',
      factors: sampleFactors,
    });

    expect(html).toContain('<table ');
    expect(html).toContain('Electrician &lt;hală&gt; &amp; întreținere');
    expect(html).toContain('Contact cu piese &lt;sub tensiune&gt; &amp; „arc electric”');
    expect(html).toContain('Mijloace de producție');
    expect(html).toContain('Mediul de muncă');
    expect(html).toContain('7 (Deces)');
    expect(html).toContain('2 (Foarte rare)');
    expect(html).toContain('>—<');
    expect(html).toContain('>3,33<');
    expect(html).toContain('Nivel de risc global (N<sub>r</sub>)');
    expect(html).toContain('Acceptabil (≤ 3,50)');
    expect(html).toContain('background:#fdecea;color:#8c1c13;');
  });

  it('handles empty factor lists cleanly', () => {
    const html = buildClipboardTableHtml({ jobPosition: '', factors: [] });

    expect(html).toContain('Calcul nivel de risc global (Metoda I.N.C.D.P.M.)');
    expect(html).toContain('Fără factori');
  });
});

describe('buildClipboardTableTsv', () => {
  it('sanitizes embedded tabs and newlines and uses Romanian decimal commas', () => {
    const tsv = buildClipboardTableTsv({
      jobPosition: 'Sudor\tatelier',
      factors: [
        {
          id: '1',
          component: 'work_task',
          description: 'Poziție\nforțată\tprelungită',
          gravityClass: 6,
          probabilityClass: 3,
        },
      ],
    });

    const lines = tsv.split('\n');
    expect(lines[0]).toBe('Post de lucru:\tSudor atelier');
    expect(lines[1]).toBe(
      'Cod\tComponenta sistemului de muncă\tFactor de risc\tGravitate\tProbabilitate\tNivel parțial'
    );
    expect(lines[2]).toBe(
      'F1\tSarcina de muncă\tPoziție forțată prelungită\t6 (Invaliditate gradul I)\t3 (Rare)\t5'
    );
    expect(lines[3]).toBe('Nivel de risc global (Nr)\t\t\t\tPeste pragul de 3,50\t5,00');
  });

  it('neutralizes leading spreadsheet formula characters in TSV cells', () => {
    const tsv = buildClipboardTableTsv({
      jobPosition: '=CMD()',
      factors: [
        {
          id: '1',
          component: 'executant',
          description: '+1+1',
          gravityClass: 2,
          probabilityClass: 2,
        },
      ],
    });

    expect(tsv).toContain("Post de lucru:\t'=CMD()");
    expect(tsv).toContain("\t'+1+1\t");
  });
});

describe('slugifyFilenamePart', () => {
  it('strips Romanian diacritics and punctuation for clean export filenames', () => {
    expect(slugifyFilenamePart('Electrician întreținere — Șantier #2')).toBe(
      'electrician-intretinere-santier-2'
    );
    expect(slugifyFilenamePart('   ')).toBe('');
  });
});
