import { plural } from '@lingui/core/macro';
import { Trans, useLingui } from '@lingui/react/macro';
import { cn } from '@ssm-usor/ui/lib/utils';
import { ChevronDown } from 'lucide-react';

import {
  type PortalResponsiblePersonsResponseItemsItem,
  useListPortalResponsiblePersons,
} from '@/api/generated/api';
import { PageFailed, PageLoading } from '@/components/page';
import { rowClass, RowContent, Rows, Section } from '@/components/rows';
import { useFormatList } from '@/lib/format';
import { responsiblePersonRoleMessages } from '@/lib/labels';
import { useApiRequest } from '@/lib/request';

export function ResponsiblePersons({ participantId }: { participantId: string }) {
  const { t } = useLingui();
  const apiRequest = useApiRequest();
  const persons = useListPortalResponsiblePersons(participantId, { request: apiRequest });
  return (
    <Section title={t`Persoane responsabile`} testId="responsible-persons">
      {persons.isPending ? (
        <PageLoading />
      ) : persons.isError ? (
        <PageFailed onRetry={() => void persons.refetch()} />
      ) : persons.data.items.length === 0 ? (
        <p
          data-replay-copy
          data-testid="responsible-persons-empty"
          className="text-[0.9375rem] text-muted-foreground"
        >
          <Trans>Nicio persoană responsabilă desemnată încă.</Trans>
        </p>
      ) : (
        <Rows>
          {persons.data.items.map((person) => (
            <li key={person.id}>
              <Person person={person} />
            </li>
          ))}
        </Rows>
      )}
    </Section>
  );
}

function Person({ person }: { person: PortalResponsiblePersonsResponseItemsItem }) {
  const { t, i18n } = useLingui();
  const formatList = useFormatList();
  const roles = person.roles.map((role) => i18n._(responsiblePersonRoleMessages[role]));
  const first = roles[0]!;
  const others = roles.length - 1;
  const place = [person.jobTitle, person.workplace].filter((part) => part !== null);
  return (
    <details data-testid="responsible-person" className="group">
      <summary
        className={cn(
          rowClass,
          'cursor-pointer list-none [&::-webkit-details-marker]:hidden group-open:[&>svg]:rotate-180'
        )}
      >
        <RowContent
          title={person.fullName}
          description={
            others === 0
              ? first
              : t({
                  message: plural(others, {
                    one: `${first} și încă un rol`,
                    few: `${first} și încă # roluri`,
                    other: `${first} și încă # de roluri`,
                  }),
                })
          }
          trailing={ChevronDown}
        />
      </summary>
      <div className="grid gap-1 px-4 pb-3.5 text-[0.9375rem] wrap-anywhere">
        <p>{formatList(place)}</p>
        <p data-testid="responsible-person-roles" className="text-muted-foreground">
          {formatList(roles)}
        </p>
      </div>
    </details>
  );
}
