import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { Folder, GraduationCap, House, type LucideIcon, UsersRound } from 'lucide-react';

import {
  isAdministrator,
  type Participation,
} from '@/features/participation/participation-context';

export type Place = {
  to: '/' | '/instruiri' | '/documente' | '/angajati';
  testId: string;
  label: MessageDescriptor;
  icon: LucideIcon;
};

const home: Place = { to: '/', testId: 'home', label: msg`Acasă`, icon: House };
const trainings: Place = {
  to: '/instruiri',
  testId: 'instruiri',
  label: msg`Instruiri`,
  icon: GraduationCap,
};
const documents: Place = {
  to: '/documente',
  testId: 'documente',
  label: msg`Documente`,
  icon: Folder,
};
const employees: Place = {
  to: '/angajati',
  testId: 'angajati',
  label: msg`Lucrători`,
  icon: UsersRound,
};

export function placesOf(participation: Participation): Place[] {
  if (!isAdministrator(participation)) return [home, trainings, documents];
  if (participation.employeeId === null) return [home, employees];
  return [home, employees, trainings, documents];
}
