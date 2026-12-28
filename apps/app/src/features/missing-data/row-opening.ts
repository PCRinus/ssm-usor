import { keepOpener, openedHere } from '@/app/opener';

import type { MissingTarget } from './missing-rows';
// The rows mostly lead to another place of the same record, which keeps where the record was
// opened from; a position and its sheets are records of their own, opened from the row. A list
// shown on another record says how its rows open.
export const rowOpening = (target: MissingTarget) =>
  target.to.startsWith('/clienti/$clientId/posturi/') ? openedHere : keepOpener;
