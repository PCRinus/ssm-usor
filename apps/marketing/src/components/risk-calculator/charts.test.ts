import { describe, expect, it } from 'vitest';

import { escapeXml, renderComponentSharesChartSvg, renderFactorLevelsChartSvg } from './charts';
import { type CalculatorFactor, orderedComponents } from './model';

function makeFactors(count: number): CalculatorFactor[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `f-${index + 1}`,
    component: orderedComponents[index % orderedComponents.length]!,
    description: `Factor ${index + 1}`,
    gravityClass: ((index % 7) + 1) as CalculatorFactor['gravityClass'],
    probabilityClass: ((index % 6) + 1) as CalculatorFactor['probabilityClass'],
  }));
}

describe('escapeXml', () => {
  it('escapes XML special characters and strips control chars while preserving Romanian diacritics', () => {
    expect(escapeXml('Șantier\u0007 <A & B> "întreținere" \'țăruș\'')).toBe(
      'Șantier &lt;A &amp; B&gt; &quot;întreținere&quot; &#39;țăruș&#39;'
    );
  });
});

describe('renderFactorLevelsChartSvg', () => {
  it('renders a calm empty state with the 3,50 threshold when there are 0 factors', () => {
    const svg = renderFactorLevelsChartSvg({ jobPosition: '', factors: [] });

    expect(svg).toMatch(/^<svg /);
    expect(svg).toContain('Adaugă cel puțin un factor de risc');
    expect(svg).toContain('Prag 3,50');
    expect(svg).toContain('stroke-dasharray="6 4"');
    expect(svg).not.toContain('Nivel global');
  });

  it('renders a single factor with Romanian job position and diacritics intact', () => {
    const svg = renderFactorLevelsChartSvg({
      jobPosition: 'Lăcătuș mecanic & sudură <hală>',
      factors: [
        {
          id: '1',
          component: 'means_of_production',
          description: 'Arsuri termice',
          gravityClass: 5,
          probabilityClass: 3,
        },
      ],
    });

    expect(svg).toContain('Post de lucru: Lăcătuș mecanic &amp; sudură &lt;hală&gt;');
    expect(svg).toContain('>F1<');
    expect(svg).toContain(
      'Nivel global N<tspan dy="3" font-size="9.5">r</tspan><tspan dy="-3"> = 4,00</tspan>'
    );
    expect(svg).toContain('fill="#c84b31"');
    expect(svg).toContain('fill="#fdecea"');
  });

  it('renders 10 factors with horizontal F1..F10 labels and both acceptable and unacceptable bars', () => {
    const svg = renderFactorLevelsChartSvg({
      jobPosition: 'Electrician întreținere',
      factors: makeFactors(10),
    });

    expect(svg).toContain('viewBox="0 0 880 ');
    expect(svg).toContain('>F1<');
    expect(svg).toContain('>F10<');
    expect(svg).toContain('fill="#2a6f5c"');
    expect(svg).toContain('fill="#c84b31"');
    expect(svg).not.toContain('rotate(-45');
    expect(svg).not.toMatch(/[—–]/);
  });

  it('expands width and rotates code labels cleanly for 40 factors', () => {
    const svg = renderFactorLevelsChartSvg({
      jobPosition: 'Operator linie producție',
      factors: makeFactors(40),
    });

    const match = /viewBox="0 0 (\d+) (\d+)"/.exec(svg);
    expect(match).not.toBeNull();
    expect(Number(match![1])).toBeGreaterThan(880);
    expect(svg).toContain('rotate(-45');
    expect(svg).toContain('>F1<');
    expect(svg).toContain('>F40<');
  });
});

describe('renderComponentSharesChartSvg', () => {
  it('renders all four work-system components at 0,00% when empty', () => {
    const svg = renderComponentSharesChartSvg({ jobPosition: '', factors: [] });

    expect(svg).toContain('Mijloace de producție');
    expect(svg).toContain('Mediul de muncă');
    expect(svg).toContain('Sarcina de muncă');
    expect(svg).toContain('Executant');
    expect(svg).toContain('0,00% (0 factori)');
  });

  it('renders exact Romanian percentages and singular/plural factor counts', () => {
    const factors: CalculatorFactor[] = [
      {
        id: '1',
        component: 'means_of_production',
        description: 'A',
        gravityClass: 3,
        probabilityClass: 3,
      },
      {
        id: '2',
        component: 'means_of_production',
        description: 'B',
        gravityClass: 2,
        probabilityClass: 3,
      },
      {
        id: '3',
        component: 'work_environment',
        description: 'C',
        gravityClass: 2,
        probabilityClass: 2,
      },
      {
        id: '4',
        component: 'executant',
        description: 'D',
        gravityClass: 4,
        probabilityClass: 2,
      },
    ];

    const svg = renderComponentSharesChartSvg({
      jobPosition: 'Șofer distribuție',
      factors,
    });

    expect(svg).toContain('Post de lucru: Șofer distribuție · Total: 4 factori');
    expect(svg).toContain('50,00% (2 factori)');
    expect(svg).toContain('25,00% (1 factor)');
    expect(svg).toContain('0,00% (0 factori)');
  });
});
