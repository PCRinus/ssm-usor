import {
  type PortalStatementListItemsItem,
  useGetPortalTests,
  useListPortalStatements,
} from '@/api/generated/api';
import type { Participation } from '@/features/participation/participation-context';
import { type SigningItem, useSigningItems } from '@/features/signing/signing-items';
import { type AwaitingTest, awaitingTestsOf } from '@/features/tests/awaiting-tests';
import { useApiRequest } from '@/lib/request';

export type Todo =
  | { kind: 'sign'; items: SigningItem[] }
  | ({ kind: 'test' } & AwaitingTest)
  | { kind: 'statement'; statement: PortalStatementListItemsItem };

export const todoKeyOf = (todo: Todo) => {
  if (todo.kind === 'sign') return 'sign';
  return todo.kind === 'test' ? `${todo.domain}-${todo.test}` : todo.statement.id;
};

export function useTodos(participation: Participation) {
  const apiRequest = useApiRequest();
  const { participantId } = participation;
  const employee = participation.employeeId !== null;
  const signing = useSigningItems(participation);
  const tests = useGetPortalTests(participantId, {
    request: apiRequest,
    query: { enabled: employee },
  });
  const statements = useListPortalStatements(participantId, {
    request: apiRequest,
    query: { enabled: employee },
  });

  const todos: Todo[] = [];
  if (signing.items.length > 0) todos.push({ kind: 'sign', items: signing.items });
  for (const test of tests.data ? awaitingTestsOf(tests.data) : []) {
    todos.push({ kind: 'test', ...test });
  }
  for (const statement of statements.data?.items ?? []) {
    if (statement.state === 'requested') todos.push({ kind: 'statement', statement });
  }

  return {
    todos,
    isPending: signing.isPending || (employee && (tests.isPending || statements.isPending)),
    isError: signing.isError || tests.isError || statements.isError,
    refetch: () => {
      signing.refetch();
      if (!employee) return;
      void tests.refetch();
      void statements.refetch();
    },
  };
}
