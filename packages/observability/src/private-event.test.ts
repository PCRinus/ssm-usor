import { describe, expect, it } from 'vitest';

import { addressTemplate, errorMessageTemplate, personEvent, privateEvent } from './private-event';

const id = 'cccccccc-0000-4000-8000-000000000003';
const origin = window.location.origin;

describe('the address an event carries', () => {
  it.each([
    ['/clienti', '/clienti'],
    [`/clienti/${id}/angajati?q=ion#pop`, '/clienti/:id/angajati'],
    [`${origin}/clienti/:id/documente`, '/clienti/:id/documente'],
    ['/legislatie/legea-319-2006-actualizata-2026', '/legislatie/legea-319-2006-actualizata-2026'],
    ['/fisiere/Fișa Ion Pop.pdf', '/fisiere/:value'],
    ['/confirma/q8Zk31mNpQ7sT2vXy9LbWc', '/confirma/:value'],
    ['/facturare?payment_intent_client_secret=pi_secret', '/facturare'],
    ['/assets/index-DMOD9hrb.js', '/assets/index-DMOD9hrb.js'],
  ])('turns %s into its route', (address, route) => {
    expect(addressTemplate(address)).toBe(origin + route);
  });

  it('keeps nothing of a stored file but that it is one', () => {
    expect(
      addressTemplate(
        `https://x.supabase.co/storage/v1/object/sign/files/${id}/ion-pop.pdf?token=a`
      )
    ).toBe('https://x.supabase.co/storage');
    expect(addressTemplate(`blob:${origin}/${id}`)).toBe('blob:');
    expect(addressTemplate('data:text/plain,Ion')).toBe('data:');
  });
});

describe('the message of an error', () => {
  it.each([
    [
      'TypeError',
      "Cannot read properties of undefined (reading 'fullName')",
      "Cannot read properties of undefined (reading 'fullName')",
    ],
    ['TypeError', 'no "Ion Pop" at ion@example.ro', 'no "***" at **************'],
    [
      'TypeError',
      `Failed to fetch dynamically imported module: ${origin}/assets/clienti-D9x.js?v=1`,
      `Failed to fetch dynamically imported module: ${origin}/assets/clienti-D9x.js`,
    ],
    [
      'Error',
      'Minified React error #418; visit https://react.dev/errors/418?args[]=Ion',
      'Minified React error #418',
    ],
    ['ApiHttpError', 'Angajatul Ion Pop există deja.', ''],
    ['SyntaxError', 'Unexpected token I, "Ion Pop" is not valid JSON', ''],
  ])('%s: %s', (type, message, kept) => {
    expect(errorMessageTemplate(type, message)).toBe(kept);
  });
});

it('keeps what PostHog needs and masks the rest', () => {
  const { properties, ...event } = privateEvent({
    event: '$exception',
    $set: { $current_url: '/clienti?q=ion' },
    properties: {
      token: 'phc_0722123456',
      distinct_id: id,
      $session_id: id,
      title: 'Ion Pop',
      $pathname: `/clienti/${id}`,
      note: `${id}, 0722 123 456`,
      nested: [{ href: `${origin}/clienti/${id}?q=ion` }],
      $exception_list: [
        {
          type: 'Error',
          value: 'Ion Pop',
          stacktrace: { frames: [{ filename: `${origin}/assets/a.js`, chunk_id: id, lineno: 1 }] },
        },
      ],
    },
  });
  expect(event).toEqual({ event: '$exception' });
  expect(properties).toEqual({
    token: 'phc_0722123456',
    distinct_id: id,
    $session_id: id,
    $pathname: '/clienti/:id',
    note: ':id, **** *** ***',
    nested: [{ href: `${origin}/clienti/:id` }],
    $exception_list: [
      {
        type: 'Error',
        value: '',
        stacktrace: { frames: [{ filename: `${origin}/assets/a.js`, chunk_id: id, lineno: 1 }] },
      },
    ],
  });
});

const organizationId = 'dddddddd-0000-4000-8000-000000000004';
const identity = { person: ['name', 'email', 'organization_id'], registered: ['participant_kind'] };
const personSet = { name: 'Ion Pop', email: 'ion@example.ro', organization_id: organizationId };

it('keeps what names the account as the session set it, and only that', () => {
  const event = privateEvent(
    {
      event: '$set',
      $set: { ...personSet, $current_url: `${origin}/clienti/${id}` },
      $set_once: { $initial_current_url: `${origin}/clienti/${id}?q=ion` },
      properties: {
        distinct_id: id,
        $user_id: id,
        $groups: { organization: organizationId },
        $group_key: organizationId,
        $group_set: { name: 'Mobilă Bună 0722123456' },
        participant_kind: 'employee',
        $set: { ...personSet, plan: 'ion@example.ro' },
        note: 'ion@example.ro',
      },
    },
    identity
  );
  expect(event).toEqual({
    event: '$set',
    $set: personSet,
    $set_once: { $initial_current_url: `${origin}/clienti/:id` },
    properties: {
      distinct_id: id,
      $user_id: id,
      $groups: { organization: organizationId },
      $group_key: organizationId,
      $group_set: { name: 'Mobilă Bună 0722123456' },
      participant_kind: 'employee',
      $set: personSet,
      note: '**************',
    },
  });
});

it('keeps nothing of a recording but its data, distinct id and session', () => {
  const snapshot = {
    event: '$snapshot',
    $set_once: { $current_url: `${origin}/clienti/${id}` },
    properties: { distinct_id: id, $snapshot_data: 'Ion Pop' },
  };
  expect(privateEvent(snapshot, identity)).toEqual({
    event: '$snapshot',
    properties: snapshot.properties,
  });
});

describe('with the recording alone', () => {
  it('lets out only the person the recording is listed under', () => {
    expect(
      personEvent(
        {
          event: '$set',
          $set_once: { $current_url: `${origin}/clienti/${id}` },
          properties: {
            token: 'phc_test',
            distinct_id: id,
            $process_person_profile: true,
            $current_url: `${origin}/clienti/${id}`,
            $groups: { organization: organizationId },
            participant_kind: 'employee',
            $set: { ...personSet, $browser: 'Firefox' },
          },
        },
        identity.person
      )
    ).toEqual({
      event: '$set',
      properties: {
        token: 'phc_test',
        distinct_id: id,
        $process_person_profile: true,
        $set: personSet,
      },
    });
  });

  it.each([
    '$identify',
    '$pageview',
    '$autocapture',
    '$exception',
    '$groupidentify',
    'search_opened',
  ])('lets no %s out', (name) => {
    expect(personEvent({ event: name, properties: { distinct_id: id } }, identity.person)).toBe(
      null
    );
  });
});
