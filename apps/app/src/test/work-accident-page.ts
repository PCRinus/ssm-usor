import type { WorkAccidentCase } from '@ssm-usor/contracts';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { MeResponse } from '@/api/generated/api';

import { mockApi } from './api';
import { authFixture, makeSession } from './auth-fixture';
import { mountApp } from './mount';
import { clientId, clientRecord, employeeRecord, pageOf, workplaceListItem } from './records';
import {
  type CaseDocumentsRecord,
  caseSideRequest,
  noCaseDocuments,
  workAccidentId,
} from './work-accident-fixture';

export const workAccidentCasePath = `/clients/${clientId}/work-accidents/${workAccidentId}`;
export const workAccidentCasePage = `/clienti/${clientId}/accidente-de-munca/${workAccidentId}`;

export type CaseAnswer = (body: unknown) => Response | undefined;

export function mockWorkAccidentCase(
  accident: WorkAccidentCase | (() => WorkAccidentCase),
  {
    answers = {},
    route,
    documents = noCaseDocuments(),
    me,
  }: {
    answers?: Record<string, CaseAnswer>;
    route?: (method: string, url: URL, body: unknown) => Response | undefined;
    documents?: CaseDocumentsRecord;
    me?: MeResponse;
  } = {}
) {
  const current = typeof accident === 'function' ? accident : () => accident;
  mockApi(
    (init, url) => {
      const method = init?.method ?? 'GET';
      const body = init?.body ? (JSON.parse(String(init.body)) as unknown) : null;
      const answer = answers[`${method} ${url.pathname}`];
      if (answer) return answer(body);
      const routed = route?.(method, url, body);
      if (routed) return routed;
      const side = caseSideRequest(url, method, documents);
      if (side) return side;
      if (url.pathname === `/clients/${clientId}`) return Response.json({ client: clientRecord() });
      if (url.pathname === `/clients/${clientId}/workplaces`) {
        return Response.json({ items: [workplaceListItem()] });
      }
      if (url.pathname === `/clients/${clientId}/employees`) {
        return Response.json(pageOf([employeeRecord()]));
      }
      if (url.pathname === workAccidentCasePath && method === 'GET') {
        return Response.json({ case: current() });
      }
      if (
        url.pathname.startsWith(`${workAccidentCasePath}/evidence/`) &&
        url.pathname.endsWith('/download')
      ) {
        return Response.json({ url: 'https://files.example.test/rampa.jpg', expiresInSeconds: 60 });
      }
    },
    me ? { me } : undefined
  );
}

export async function openWorkAccidentPage(path = workAccidentCasePage) {
  const user = userEvent.setup();
  mountApp(authFixture(makeSession()).client, path);
  await screen.findByTestId('work-accident-page');
  return user;
}

export const workAccidentStep = (key: string) =>
  screen.getAllByTestId('work-accident-step').find((item) => item.dataset.step === key)!;
