import { readdirSync, readFileSync } from 'node:fs';

import {
  type DocumentSet,
  documentSetTypeKeys,
  fireInstallationKinds,
  fireInstallationKindsWithRegister,
} from '@ssm-usor/contracts';
import { describe, expect, it } from 'vitest';

import { documentApplies } from '../documents/context';

const migrations = new URL('../../../../../supabase/migrations/', import.meta.url);

const latestSql = (pattern: RegExp, end: string) => {
  const file = readdirSync(migrations)
    .filter((entry) => entry.endsWith('.sql'))
    .sort()
    .reverse()
    .find((entry) => pattern.test(readFileSync(new URL(entry, migrations), 'utf8')));
  if (!file) throw new Error(`No migration defines ${pattern.source}`);
  const sql = readFileSync(new URL(file, migrations), 'utf8');
  const start = sql.search(pattern);
  return sql.slice(start, sql.indexOf(end, start));
};

const latestDefinition = (name: string) =>
  latestSql(new RegExp(`create (or replace )?function public\\.${name}\\(`), '$$;');

const clientList = latestSql(/create (or replace )?view public\.client_list\b/, ';\n');

const groups: Record<string, DocumentSet> = {
  documentation_set: 'occupational_safety',
  fire_safety_set: 'fire_safety',
};

const rows = [
  ...latestDefinition('built_in_document_types').matchAll(
    /\('(\w+)'(?:::public\.document_group)?, '(\w+)', '(\w+)'\)/g
  ),
].map(([, group, typeKey, appliesWhen]) => ({
  set: groups[group!]!,
  typeKey: typeKey!,
  appliesWhen: appliesWhen!,
}));

type Facts = { currentEmployeeCount: number; hasParticipants: boolean; hasInstallation: boolean };

const sqlApplies = (appliesWhen: string, facts: Facts) =>
  appliesWhen === 'from_ten_employees'
    ? facts.currentEmployeeCount >= 10
    : appliesWhen === 'from_ten_employees_or_installations'
      ? facts.currentEmployeeCount >= 10 || facts.hasInstallation
      : appliesWhen === 'with_participants'
        ? facts.hasParticipants
        : appliesWhen === 'always';

const asApplicability = ({ currentEmployeeCount, hasParticipants, hasInstallation }: Facts) => ({
  currentEmployeeCount,
  hasParticipants,
  workplaces: [{ id: 'shop', officeHasActivity: true }],
  fireSafety: {
    installations: hasInstallation
      ? [
          {
            workplaceId: 'shop',
            kind: 'sprinklers' as const,
            description: null,
            maintainer: null,
            lastCheckOn: null,
            nextCheckOn: null,
          },
        ]
      : [],
  },
});

describe('the built-in documents the clients list counts', () => {
  it.each(Object.entries(documentSetTypeKeys))(
    'are those of the %s set, in its order',
    (set, typeKeys) => {
      expect(rows.filter((row) => row.set === set).map((row) => row.typeKey)).toEqual(typeKeys);
    }
  );

  it('apply when the documents tab says they do', () => {
    for (const currentEmployeeCount of [0, 1, 9, 10, 49, 50, 200]) {
      for (const hasParticipants of [false, true]) {
        for (const hasInstallation of [false, true]) {
          const facts = { currentEmployeeCount, hasParticipants, hasInstallation };
          for (const row of rows) {
            expect({ ...row, ...facts, applies: sqlApplies(row.appliesWhen, facts) }).toEqual({
              ...row,
              ...facts,
              applies: documentApplies(asApplicability(facts), row.typeKey),
            });
          }
        }
      }
    }
  });

  it('count the installation register below ten for the installations the documents tab does', () => {
    const counted = fireInstallationKinds.filter((kind) => clientList.includes(`'${kind}'`));
    expect(counted).toEqual([...fireInstallationKindsWithRegister]);
  });
});
