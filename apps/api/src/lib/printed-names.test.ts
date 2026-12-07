import { describe, expect, it } from 'vitest';

import { printedNames } from './printed-names';

const data = {
  client: { legalName: 'S.C. PIPETECH S.R.L.', representativeName: 'Ion POP' },
  provider: { legalName: 'SERVICIU EXTERN SRL' },
  themes: { positions: [{ name: 'Sudor', trainer: 'SERVICIU EXTERN SRL – Ana IONESCU' }] },
  issueDate: '19.01.2026',
};

describe('printedNames', () => {
  it('keeps the legal form with the name wherever the data prints it', () => {
    expect(printedNames(data)).toEqual({
      client: { legalName: 'S.C. PIPETECH S.R.L.', representativeName: 'Ion POP' },
      provider: { legalName: 'SERVICIU EXTERN SRL' },
      themes: {
        positions: [{ name: 'Sudor', trainer: 'SERVICIU EXTERN SRL – Ana IONESCU' }],
      },
      issueDate: '19.01.2026',
    });
  });

  it('leaves data without the parties as it is', () => {
    const alone = { issueDate: '19.01.2026' };
    expect(printedNames(alone)).toBe(alone);
  });
});
