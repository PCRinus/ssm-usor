import type { AdminNumbers } from '@ssm-usor/contracts';

export const noNumbers: AdminNumbers = {
  tests: 0,
  organizations: {
    trial: 0,
    planChosen: 0,
    paying: 0,
    pastDue: 0,
    trialOver: 0,
    canceled: 0,
    noSubscription: 0,
  },
  payingByPlan: { start: 0, profesional: 0, enterprise: 0 },
  newByWeek: [
    { week: '2026-12-14', created: 0, observed: 0, started: 0 },
    { week: '2026-12-21', created: 0, observed: 0, started: 0 },
  ],
  trials: { ended: 0, converted: 0, paidLater: 0 },
  repeatUse: [{ feature: 'any', usedBefore: 0, usedAgain: 0, usedRecently: 0 }],
  signing: { signed: 0, partlySigned: 0, nothingSigned: 0, wrongCode: 0, notEntered: 0 },
};
