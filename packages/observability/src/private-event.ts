import { maskPersonalPatterns } from './replay';

const uuid = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

function segmentTemplate(segment: string) {
  // The recorder passes on addresses of events that went through here already.
  if (segment === ':id' || segment === ':value') return segment;
  if (segment.replace(uuid, ':id') !== segment || /^\d+$/.test(segment)) return ':id';
  // A long run of letters and digits is a token; anything that needs encoding is typed text or a
  // file's name.
  if (/^(?=.*\d)[\w~]{20,}$/.test(segment) || /[^\w.~@-]/.test(segment)) return ':value';
  return segment;
}

const pathTemplate = (path: string) => path.split('/').map(segmentTemplate).join('/');

// An address keeps its route and loses what tells one record or person from another (ADR 056). The
// same rule covers payment secrets, search terms and signed links, which travel in the query.
export function addressTemplate(address: string) {
  let url: URL;
  try {
    url = new URL(address, window.location.href);
  } catch {
    return ':value';
  }
  if (!/^https?:$/.test(url.protocol)) return url.protocol;
  // Stored files are named after what they hold.
  if (url.pathname.startsWith('/storage/')) return `${url.origin}/storage`;
  return url.origin + pathTemplate(url.pathname);
}

export function replayRequestTemplate<Request extends { name: string }>(request: Request) {
  return { ...request, name: addressTemplate(request.name) };
}

const pathProperties = new Set(['$pathname', '$prev_pageview_pathname', '$session_entry_pathname']);

// The SDK's own random ids, and the build ids PostHog finds a stack frame's source map by.
const isSdkId = (key: string) => /^(\$\w+_id|token|distinct_id|chunk_id)$/.test(key);

// Only the messages the browser writes itself follow a known form. The others can quote an answer
// from the server or a record on screen, so they travel as their type and stack alone.
const engineErrors = new Set(['TypeError', 'ReferenceError', 'RangeError']);

export function errorMessageTemplate(type: string, message: string) {
  const reactError = /Minified React error #\d+/.exec(message);
  if (reactError) return reactError[0];
  if (!engineErrors.has(type)) return '';
  return maskPersonalPatterns(
    message
      .replace(/https?:\/\/[^\s)'"]+/g, addressTemplate)
      .replace(/(["'`])(.*?)\1/g, (quoted, quote: string, text: string) =>
        /^[a-z_$][\w$.]*$/.test(text) ? quoted : `${quote}***${quote}`
      )
  );
}

interface ExceptionEntry {
  type?: string;
  value?: string;
}

function propertyTemplate(key: string, value: unknown): unknown {
  if (typeof value === 'string') {
    if (isSdkId(key)) return value;
    if (pathProperties.has(key)) return pathTemplate(value);
    if (/^(https?|blob|data|file):/.test(value)) return addressTemplate(value);
    return maskPersonalPatterns(value.replace(uuid, ':id'));
  }
  if (Array.isArray(value)) return value.map((item) => propertyTemplate('', item));
  if (value && typeof value === 'object' && !(value instanceof Date)) return propertiesOf(value);
  return value;
}

function propertiesOf(bag: object) {
  return Object.fromEntries(
    Object.entries(bag).map(([key, value]) => [key, propertyTemplate(key, value)])
  );
}

// What the session itself set to tie events to the account a person allowed capture under. It
// travels as set: the address rules would turn an organization's id into :id and mask the email.
export interface EventIdentity {
  person: readonly string[];
  registered: readonly string[];
}

const groupProperties = ['$groups', '$group_type', '$group_key', '$group_set'];

function personOf(bag: unknown, person: readonly string[]) {
  if (!bag || typeof bag !== 'object') return undefined;
  const kept = Object.entries(bag).filter(([key]) => person.includes(key));
  return kept.length > 0 ? Object.fromEntries(kept) : undefined;
}

interface PostHogEvent {
  event: string;
  properties: object;
  $set?: object;
  $set_once?: object;
}

export function privateEvent<Event extends PostHogEvent>(
  event: Event,
  identity: EventIdentity = { person: [], registered: [] }
): Event {
  // The recorder masked its own data, which is large and compressed by now. The SDK adds the
  // session's entry address to the first event of an identified person, a recording's included.
  if (event.event === '$snapshot') return { ...event, $set: undefined, $set_once: undefined };
  const {
    $exception_list: exceptions,
    $set: set,
    $set_once: setOnce,
    ...rest
  } = event.properties as Record<string, unknown>;
  const asSet = new Set([...identity.registered, ...groupProperties]);
  const properties = Object.fromEntries(
    Object.entries(rest).map(([key, value]) => [
      key,
      asSet.has(key) ? value : propertyTemplate(key, value),
    ])
  );
  // A page's title names the record on it.
  delete properties.title;
  const person = personOf(set, identity.person);
  if (person) properties.$set = person;
  if (setOnce && typeof setOnce === 'object') properties.$set_once = propertiesOf(setOnce);
  if (Array.isArray(exceptions)) {
    properties.$exception_list = (exceptions as ExceptionEntry[]).map(({ value, ...entry }) => ({
      ...(propertiesOf(entry) as object),
      value: errorMessageTemplate(entry.type ?? '', value ?? ''),
    }));
  }
  return {
    ...event,
    properties,
    $set: personOf(event.$set, identity.person),
    $set_once: event.$set_once && propertiesOf(event.$set_once),
  };
}

// With the recording alone, PostHog lists it under the person whose distinct id the recording
// carries, and finds that person by name or email once a $set has created it with them. Nothing
// else of the event may leave: the rest of it is what analytics would collect (ADR 056).
export function personEvent<Event extends PostHogEvent>(
  event: Event,
  person: readonly string[]
): Event | null {
  if (event.event !== '$set') return null;
  const { token, distinct_id, $process_person_profile, $set } = event.properties as Record<
    string,
    unknown
  >;
  return {
    ...event,
    properties: {
      token,
      distinct_id,
      $process_person_profile,
      $set: personOf($set, person),
    },
    $set: personOf(event.$set, person),
    $set_once: undefined,
  };
}
