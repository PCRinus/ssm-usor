import { plural } from '@lingui/core/macro';
import { useLingui } from '@lingui/react/macro';
import { type CommuteMean, orderedCommuteMeans } from '@ssm-usor/contracts';

import type { PortalEmployeeDataResponse } from '@/api/generated/api';
import { useFormatDate, useFormatNames } from '@/lib/format';

type Employee = PortalEmployeeDataResponse['employee'];

export type EmployeeFact = {
  label: string;
  value: string | null;
  // How a sentence names the field when it is empty, and whether that name takes a plural verb.
  missing?: { name: string; many?: boolean };
};

export function useEmployeeFacts() {
  const { t } = useLingui();
  const formatDate = useFormatDate();

  const work = (employee: Employee): EmployeeFact[] => [
    { label: t`Nume și prenume`, value: `${employee.lastName} ${employee.firstName}` },
    { label: t`Marca`, value: employee.employeeNumber, missing: { name: t`marca` } },
    { label: t`Post de lucru`, value: employee.position },
    { label: t`Funcția din contract`, value: employee.contractTitle },
    { label: t`Punct de lucru`, value: employee.workplace, missing: { name: t`punctul de lucru` } },
    { label: t`Angajat din`, value: formatDate(employee.hiredAt) },
  ];

  const personal = (employee: Employee): EmployeeFact[] => {
    const birth = [employee.birthDate && formatDate(employee.birthDate), employee.birthPlace];
    const rh = employee.rhFactor && (employee.rhFactor === '+' ? t`Rh pozitiv` : t`Rh negativ`);
    const blood = [employee.bloodGroup, rh];
    return [
      {
        label: t`Data și locul nașterii`,
        value: birth.filter(Boolean).join(', ') || null,
        missing: { name: t`data și locul nașterii`, many: true },
      },
      { label: t`Domiciliu`, value: employee.homeAddress, missing: { name: t`domiciliul` } },
      ...(employee.residenceAddress
        ? [{ label: t`Adresa unde locuiești`, value: employee.residenceAddress }]
        : []),
      {
        label: t`Grupa sanguină`,
        value: blood.filter(Boolean).join(', ') || null,
        missing: { name: t`grupa sanguină` },
      },
      { label: t`Studii`, value: employee.education, missing: { name: t`studiile`, many: true } },
      { label: t`Calificare`, value: employee.qualification, missing: { name: t`calificarea` } },
      {
        label: t`Autorizații`,
        value: employee.authorizations,
        missing: { name: t`autorizațiile`, many: true },
      },
    ];
  };

  const meansOf = (employee: Employee) => {
    const labels: Record<CommuteMean, string> = {
      on_foot: t`Pe jos`,
      bicycle: t`Bicicletă sau trotinetă`,
      personal_car: t`Mașina personală`,
      employer_transport: t`Transport asigurat de angajator`,
      public_transport: t`Transport public`,
    };
    return orderedCommuteMeans(employee.commuteMeans).map((mean) => labels[mean]);
  };

  const durationOf = ({ commuteMinutes: minutes }: Employee) => {
    if (minutes === null) return null;
    if (minutes === 0) return t`Nu faci navetă`;
    return t({
      message: plural(minutes, { one: '# minut', few: '# minute', other: '# de minute' }),
    });
  };

  const commute = (employee: Employee): EmployeeFact[] => {
    const means = [...meansOf(employee), employee.commuteMeansOther].filter(Boolean).join(', ');
    return [
      { label: t`Ruta`, value: employee.commuteRoute, missing: { name: t`ruta` } },
      ...(means ? [{ label: t`Mijloace de transport`, value: means }] : []),
      { label: t`Durata`, value: durationOf(employee), missing: { name: t`durata` } },
    ];
  };

  const commuteSummary = (employee: Employee) =>
    [
      durationOf(employee),
      ...meansOf(employee).map((mean) => mean.charAt(0).toLocaleLowerCase() + mean.slice(1)),
      employee.commuteMeansOther,
    ]
      .filter(Boolean)
      .join(', ');

  return { work, personal, commute, commuteSummary };
}

export function useMissingFacts() {
  const { t } = useLingui();
  const formatNames = useFormatNames();
  return (facts: EmployeeFact[]) => {
    const missing = facts.flatMap((fact) =>
      fact.value === null && fact.missing ? [fact.missing] : []
    );
    if (missing.length === 0) return null;
    const names = formatNames(missing.map(({ name }) => name));
    return missing.length > 1 || missing[0]!.many ? t`Lipsesc ${names}` : t`Lipsește ${names}`;
  };
}
