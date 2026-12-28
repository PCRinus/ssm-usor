import { describe, expect, it } from 'vitest';

import { waitingDataRows } from './client-overview';

describe('waitingDataRows', () => {
  it('expands waiting documents 9.2 and 14 by place and per unanswered position', () => {
    const rows = waitingDataRows({
      missing: [],
      undecidedJobPositions: [],
      incompleteRiskEvaluations: [],
      unansweredRiskSheets: {
        positions: [{ id: 'p-1' }, { id: 'p-2' }],
      },
      waitingDocuments: [
        { typeKey: 'risk_zones_record', missing: ['risk_zones.decided'] },
        {
          typeKey: 'risk_factor_sheets',
          missing: [
            'client.address',
            'client.phone',
            'risk_factor_sheets.workplaces',
            'risk_factor_sheets.positions',
          ],
        },
      ],
    });
    expect(rows).toEqual([
      { key: 'risk_zones.decided', place: 'riskEvaluations' },
      { key: 'client.address', place: 'company' },
      { key: 'client.phone', place: 'company' },
      { key: 'risk_factor_sheets.workplaces', place: 'workplaces' },
      { key: 'p-1:risk_factor_sheet', place: 'jobPositions' },
      { key: 'p-2:risk_factor_sheet', place: 'jobPositions' },
    ]);
  });

  it('skips waiting documents that are already generated and rows already counted as blockers', () => {
    const rows = waitingDataRows(
      {
        missing: ['client.phone'],
        undecidedJobPositions: [],
        incompleteRiskEvaluations: [],
        waitingDocuments: [
          { typeKey: 'risk_zones_record', missing: ['risk_zones.decided'] },
          { typeKey: 'risk_factor_sheets', missing: ['client.address', 'client.phone'] },
        ],
      },
      new Set(['risk_zones_record'])
    );
    expect(rows).toEqual([{ key: 'client.address', place: 'company' }]);
  });
});
