import type { MessageDescriptor } from '@lingui/core';
import { msg } from '@lingui/core/macro';
import { GraduationCap, House, type LucideIcon, UsersRound } from 'lucide-react';

import {
  isAdministrator,
  type Participation,
} from '@/features/participation/participation-context';

export type Place = {
  to: '/' | '/instruiri' | '/angajati';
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
const employees: Place = {
  to: '/angajati',
  testId: 'angajati',
  label: msg`Lucrători`,
  icon: UsersRound,
};

export function placesOf(participation: Participation): Place[] {
  if (!isAdministrator(participation)) return [home, trainings];
  if (participation.employeeId === null) return [home, employees];
  return [home, employees, trainings];
}
