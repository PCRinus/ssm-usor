import { QueryClient } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { getGetTrainingSheetsQueryKey, getListJobPositionsQueryKey } from '@/api/generated/api';

import { invalidateTrainings, refreshSheetsAfterSave } from './training-queries';

const clientId = 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d';
const otherClientId = '7c9e6679-7425-40de-944b-e07fc1f90ae7';

describe('invalidateTrainings', () => {
  it("refreshes the client's positions, whose workers to train a training changes", async () => {
    const queryClient = new QueryClient();
    const positions = [...getListJobPositionsQueryKey(clientId), 'user-one'];
    const otherPositions = [...getListJobPositionsQueryKey(otherClientId), 'user-one'];
    queryClient.setQueryData(positions, { items: [] });
    queryClient.setQueryData(otherPositions, { items: [] });

    await invalidateTrainings(queryClient, clientId);

    expect(queryClient.getQueryState(positions)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(otherPositions)?.isInvalidated).toBe(false);
  });
});

describe('refreshSheetsAfterSave', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("looks again at the attendees' stored sheets, which the API fills after it answers", () => {
    vi.useFakeTimers();
    const queryClient = new QueryClient();
    const attendee = [...getGetTrainingSheetsQueryKey(clientId, 'attendee'), 'user-one'];
    const other = [...getGetTrainingSheetsQueryKey(clientId, 'other'), 'user-one'];
    queryClient.setQueryData(attendee, {});
    queryClient.setQueryData(other, {});

    refreshSheetsAfterSave(queryClient, clientId, ['attendee']);
    expect(queryClient.getQueryState(attendee)?.isInvalidated).toBe(false);
    vi.advanceTimersByTime(5_000);

    expect(queryClient.getQueryState(attendee)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(other)?.isInvalidated).toBe(false);
  });
});
