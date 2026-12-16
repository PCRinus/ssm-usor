# ADR 057: Settings in a window, kept in the address

- Status: accepted
- Date: 2026-12-16
- Design: canvas https://claude.ai/artifact/9y1GeUwbR97wGFFU5t5WvS.
- The section Documente holds the switch for the SSM Ușor line (#653, [document branding](../document-branding.md)).

## Context

`/setari` held one section, the setup guide, and `/profil` was a page of its own. The settings are about to grow, first with the switch of #653. They belong to no page: people open them in the middle of something, change one thing and go back.

Mircea chose a window over the page on a desktop, and a page with tabs on a phone. A drawer was ruled out for phones, since swiping it shut would throw away a typed password.

## Decision

- **One parameter.** `?setari=<section>` on the `_authenticated` layout says that the settings are open and where. It works over any page: `/clienti?status=archived&setari=profil`. There is no `/setari` and no `/profil`.
- **Two views of it.** From 768 px up the shell draws a window over the page. Below that it draws the settings in the page's place, with the sections as tabs. The page stays mounted and hidden, so a text typed on it is still there afterwards.
- **History.** Opening adds an entry, changing the section replaces it, and closing goes back to the page's own entry. An address opened directly with the settings open has no entry to go back to, so closing replaces it.
- **Unsaved text.** The forms live above both views, so turning the phone or changing the section keeps what was typed. Every way out (the close button, Esc, a click outside, Back, a link) is a navigation, and one guard asks before it throws away a changed profile or a typed new password. Signing out, from the phone's menu or in another tab, does not ask.
- **One way in.** Every link comes from `settingsLink(section, field?)`.

## Alternatives

- **Addresses of their own, shown as a window through route masking** (`/setari/profil`). The links are cleaner, but the parameter is still needed underneath, and a link opened directly would show a page where the menu shows a window, two desktop looks to keep. `settingsLink` keeps this move cheap if the settings ever hold much more.
- **Open state kept in memory.** No link to a section, Back would leave the page instead of closing the window, and a reload would close it.

## Consequences

- A page's own `useBlocker` has to let the settings open over it (`onlySettingsChange`), because the page is not left.
- A wrong authenticator code during a password change goes to the code page without asking, since the session is no longer fully signed in, and an unsaved document under the window is lost. Only platform admins have a second factor today; this needs an answer before members can add one.
- A dialog of the page that links into the settings closes itself first: on a phone it would stay on top of them.
