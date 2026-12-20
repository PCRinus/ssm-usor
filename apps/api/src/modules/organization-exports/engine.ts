import { type JoinEngineOptions, runOrganizationExportJoin } from './join';
import type { OrganizationExportDispatcher } from './queue';
import { runOrganizationExportSlice, type SliceEngineOptions } from './slice';
import type { ListSliceFiles } from './slice-source';

export type OrganizationExportEngineOptions = {
  listFiles?: ListSliceFiles;
  slice?: Omit<SliceEngineOptions, 'listFiles'>;
  join?: JoinEngineOptions;
};

export function createOrganizationExportDispatcher(
  options: OrganizationExportEngineOptions = {}
): OrganizationExportDispatcher {
  const sliceOptions: SliceEngineOptions = {
    ...options.slice,
    ...(options.listFiles ? { listFiles: options.listFiles } : {}),
  };
  const joinOptions: JoinEngineOptions = options.join ?? {};

  return async (deps, message) => {
    if (message.type === 'slice') {
      await runOrganizationExportSlice(deps, message, sliceOptions);
      return;
    }
    return runOrganizationExportJoin(deps, message, joinOptions);
  };
}
