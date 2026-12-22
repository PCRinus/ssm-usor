import { useLingui } from '@lingui/react/macro';
import { useQueryClient } from '@tanstack/react-query';
import { Globe } from 'lucide-react';

import {
  getGetPortalMeQueryKey,
  type PortalMeResponse,
  type PortalMeResponseParticipationsItem,
  useSetPortalLanguage,
} from '@/api/generated/api';
import { type Locale, useRequestedLocale } from '@/app/i18n';
import { Picker, type PickerLook, type PickerOption } from '@/components/picker';
import { RowContent } from '@/components/rows';
import type { Participation } from '@/features/participation/participation-context';
import { useApiRequest } from '@/lib/request';

import { chooseDeviceLocale, deviceLocale, rememberDeviceLocale, switchLocale } from './locale';

// Each language is named in itself, so a reader finds theirs whichever one is showing.
const options: PickerOption<Locale>[] = [
  { value: 'ro', label: 'Română', lang: 'ro' },
  { value: 'en', label: 'English', lang: 'en' },
];

function LanguagePicker({
  look = 'pill',
  onChoose,
}: {
  look?: PickerLook;
  onChoose: (locale: Locale) => void;
}) {
  const { t, i18n } = useLingui();
  const requested = useRequestedLocale() ?? i18n.locale;
  const selected = options.find(({ value }) => value === requested) ?? options[0]!;
  const name = selected.label;
  return (
    <Picker
      look={look}
      testId="language"
      label={t`Limba: ${name}`}
      title={t`Alege limba`}
      subtitle={
        i18n.locale === 'en' ? (
          <span lang="ro">Alege limba</span>
        ) : (
          <span lang="en">Choose your language</span>
        )
      }
      options={options}
      value={selected.value}
      onChoose={onChoose}
    >
      {look === 'row' ? (
        <RowContent replayCopy title={t`Limba`} value={<span data-replay-copy>{name}</span>} />
      ) : (
        <>
          <Globe aria-hidden="true" className="size-4.5" />
          <span className="max-[22.5rem]:hidden">{name}</span>
        </>
      )}
    </Picker>
  );
}

export function DeviceLanguagePicker() {
  return <LanguagePicker onChoose={chooseDeviceLocale} />;
}

export function ParticipantLanguagePicker({
  participation,
  look = 'pill',
}: {
  participation: Participation;
  look?: PickerLook;
}) {
  const apiRequest = useApiRequest();
  const queryClient = useQueryClient();
  const save = useSetPortalLanguage({ request: apiRequest });

  function choose(language: Locale) {
    const key = getGetPortalMeQueryKey();
    const show = (shown: PortalMeResponseParticipationsItem['language']) => {
      switchLocale(shown ?? deviceLocale());
      // A write marks a failed read as successful, and capture would restart on choices that may
      // have been withdrawn since.
      if (queryClient.getQueryState(key)?.status === 'error') return;
      queryClient.setQueryData<PortalMeResponse>(
        key,
        (me) =>
          me && {
            ...me,
            participations: me.participations.map((item) =>
              item.participantId === participation.participantId
                ? { ...item, language: shown }
                : item
            ),
          }
      );
    };
    rememberDeviceLocale(language);
    show(language);
    save.mutate(
      { participantId: participation.participantId, data: { language } },
      { onError: () => show(participation.language) }
    );
  }

  return <LanguagePicker look={look} onChoose={choose} />;
}
