import { QueryClient } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';

import { getGetDutiesAcknowledgementQueryKey } from '@/api/generated/api';

import { refreshWorkforce } from './employee-cache';

const clientId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const otherClientId = 'b2c3d4e5-f6a7-4b8c-9d0e-1f2a3b4c5d6e';

describe('refreshing after a worker is saved', () => {
  it("marks the client's SSM duties sheets stale, a new post changing them", async () => {
    const queryClient = new QueryClient();
    const own = [...getGetDutiesAcknowledgementQueryKey(clientId, 'e1'), 'user'];
    const other = [...getGetDutiesAcknowledgementQueryKey(otherClientId, 'e2'), 'user'];
    queryClient.setQueryData(own, {});
    queryClient.setQueryData(other, {});

    await refreshWorkforce(queryClient, clientId, { employeeId: 'e1' });

    expect(queryClient.getQueryState(own)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(other)?.isInvalidated).toBe(false);
  });
});
