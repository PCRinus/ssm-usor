const category = 'analytics';
// Raise it when the cookies serve a new purpose, such as ads: everyone is asked again.
const revision = 1;

let library: ReturnType<typeof start> | undefined;

async function start() {
  // The build without the library's own window: its close button counts as a refusal, and ours
  // has to close without changing the answer.
  const { default: consent } =
    await import('vanilla-cookieconsent/dist/core/cookieconsent-core.esm.js');
  await consent.run({
    revision,
    manageScriptTags: false,
    // An empty domain keeps the cookie off app.ssmusor.ro and portal.ssmusor.ro.
    cookie: { name: 'ssmusor-cookies', domain: '', expiresAfterDays: 182 },
    categories: { [category]: {} },
    language: { default: 'ro', translations: {} },
  });
  return consent;
}

function load() {
  library ??= start().catch((error: unknown) => {
    library = undefined;
    throw error;
  });
  return library;
}

/** `undefined` until the visitor has answered, and again once the answer has expired. */
export async function readCookieAnswer(): Promise<boolean | undefined> {
  const consent = await load();
  // The cookie itself, because the library does not notice an answer given in another tab.
  const answer = consent.getCookie();
  return answer.revision === revision ? answer.categories.includes(category) : undefined;
}

export async function saveCookieAnswer(accepted: boolean) {
  const consent = await load();
  consent.acceptCategory(accepted ? [category] : []);
}
