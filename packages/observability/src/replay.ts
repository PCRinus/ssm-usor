const asterisks = (text: string) => text.replace(/\S/g, '*');

// The edges refuse a digit across one separator, so a longer number, such as an IBAN or a
// document number, is never masked in part.
const personalPatterns = [
  /(?<!\d[ -]?)[1-9](?:[ -]?\d){12}(?![ -]?\d)/g,
  /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+/gu,
  /(?<![\d+/])(?:(?:\+|00)40[ .\-/]?(?:\(0\)[ .\-/]?)?|\(0|0)[237](?:[ .\-/)]{0,2}\d){8}(?![ .\-/]?\d)/g,
];

// Names have no pattern; the markers carry them. This catches a CNP, an email address or a
// phone number that shows where no marker was placed.
export function maskPersonalPatterns(text: string) {
  return personalPatterns.reduce((masked, pattern) => masked.replace(pattern, asterisks), text);
}

const maskedAttributes = new Set([
  'title',
  'alt',
  'aria-label',
  'aria-description',
  'aria-valuetext',
  'aria-placeholder',
  'placeholder',
  'label',
  'value',
  'data-value',
  'download',
  'srcdoc',
  'rr_src',
  'data',
  'srcset',
  'action',
  'formaction',
  'poster',
  'xlink:href',
]);

// rrweb's maskAllInputs preset omits file inputs and takes precedence over maskInputOptions.
const maskInputOptions = {
  color: true,
  date: true,
  'datetime-local': true,
  email: true,
  file: true,
  hidden: true,
  month: true,
  number: true,
  password: true,
  range: true,
  search: true,
  select: true,
  tel: true,
  text: true,
  textarea: true,
  time: true,
  url: true,
  week: true,
};

const mask = (text: string) => '*'.repeat(text.length);

function isStaticAsset(address: string) {
  try {
    const url = new URL(address, window.location.href);
    return (
      url.origin === window.location.origin &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      /^\/(assets|brand)\//.test(url.pathname)
    );
  } catch {
    return false;
  }
}

export function replayPrivacy(maskField: (text: string, element: Element) => string = mask) {
  function maskInputFn(text: string, element?: Element | null) {
    if (
      !element ||
      element.matches(
        'input[type=file], input[type=hidden], input[type=password], [data-rr-is-password]'
      ) ||
      /password/i.test(element.getAttribute('autocomplete') ?? '')
    ) {
      return mask(text);
    }
    return maskField(text, element);
  }

  function maskAttributeFn(name: string, value: string, element?: Element) {
    // rrweb serializes initial field values as attributes and subsequent edits as input events.
    if (name === 'value' && element?.matches('input, textarea, select')) {
      return maskInputFn(value, element);
    }
    // The replayer matches a select's value to its options, so they need the same masking.
    if (name === 'value' && element?.matches('option')) {
      return maskInputFn(value, element.closest('select'));
    }
    if (maskedAttributes.has(name)) return mask(value);
    if ((name === 'href' || name === 'src') && !isStaticAsset(value)) return mask(value);
    return value;
  }

  return {
    maskAllInputs: false,
    maskInputOptions,
    maskInputFn,
    maskTextSelector: '*',
    maskAttributeFn,
    blockSelector: '[data-no-replay]',
    recordBody: false,
    recordHeaders: false,
    captureJsonLd: false,
  };
}
