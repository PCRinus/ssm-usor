# ADR 054: Evacuation plans — schematic editor, print layouts, public tool and fire-safety set integration

- Status: accepted
- Date: 2026-12-11
- Amends [ADR 020](adr-020-fire-safety-from-ten-employees.md) (the evacuation plan moves from "What is left out" to a phased feature of its own).
- Prototype: branch `prototype/evacuation-plan-editor` (`2834aa68d`), capturing both the interactive editor workbench and the public marketing layout validated before this ADR.
- Related: #1146 (Track B AI credits beyond imports, Track C evacuation plan gap), #278 (H.G. 1425/2006 art. 103(2)), #1430 (optional email-capture levers on the public tool).

## Context

[ADR 020](adr-020-fire-safety-from-ten-employees.md) left the evacuation plan out of the fire-safety set because an evacuation plan is drawn rather than merged from a Word template, and a drawing editor is a feature of its own. Providers currently draw plans outside the app or buy pre-printed PVC boards with A4 pockets, then upload the result as a client file (ADR 013).

Romanian law separates the evacuation plan into two connected parts and gates it by **occupancy and space type**, not by the ten-employee threshold of OMAI 163/2007 art. 20:

- **Obligation (OMAI 163/2007 art. 29 alin. (1)).** Evacuation plans for people are mandatory:
  1. **per level**, when more than 30 people can be present simultaneously on that level (employees, clients and visitors together);
  2. **per room**, when at least 50 people can be present simultaneously in that room;
  3. **for every accommodation room** (hotels, guesthouses, dormitories), regardless of capacity.
     H.G. 1425/2006 art. 103(2) also puts an evacuation plan obligation on the employer on the occupational safety side.
- **Wall-posted graphical plan (OMAI 163/2007 art. 29 alin. (2)–(4), SR ISO 23601, H.G. 971/2006 / SR EN ISO 7010).** Drawn from the sketch of the level or room, posted visibly on corridors/levels or on the inside of accommodation doors. Must show evacuation routes in **green**, exits and stairs (interior and exterior), fire-safety means (extinguishers, interior hydrants, manual call points), refuge areas and terraces, the viewer's current location ("Vă aflați aici"), and the explicit prohibition on using lifts in case of fire. SR ISO 23601 sets **A3** as the minimum format for corridors/levels, **A4** for individual rooms/doors, and requires each posted map to be **oriented to the viewer standing in front of that wall**.
- **Written evacuation organization (OMAI 163/2007 annex 2).** Records building and site facts, estimated maximum simultaneous occupancy, alarm methods, assembly points, evacuation priorities, and the people named per level to direct evacuation and verify attendance.

In practice, many small clients below ten employees (a café, a guesthouse, a clinic) need an evacuation plan, while a fifteen-employee firm with eight people on a floor does not — though specialists also choose to deliver one for smaller fixed spaces.

At the same time, Romanian specialists and business owners actively search for evacuation plan templates and generators. A fast, zero-account public version of the same editor can serve as an organic acquisition channel at near-zero marginal cost while demonstrating the product's craft.

## Decision

### 1. A purpose-built schematic editor in a shared package (`packages/evacuation-plan`)

The editor lives in a standalone workspace package with zero auth, Supabase or API coupling, so both the authenticated app and the public route mount the same component and print engine.

- **Compact, semantic JSON scene graph.** A plan is stored as a Zod-validated JSON document rather than raw SVG or generic diagram XML:
  - `meta`: company name, workplace name/address, level/room title, exterior assembly point, drafted-by (fire-safety technician), approved-by (legal representative), date, paper format (`A3` | `A4`), poster layout, bilingual flag, lift prohibition mode (`auto` | `always` | `never`), and smoking rule (used in-app to suppress the designated-smoking-area notice when smoking is forbidden everywhere).
  - `rooms`: snap-to-grid spaces (`office`, `hallway`, `stairs`, `spiral_stairs`, `lift`, `wc`, `storage`, `terrace_refuge`, `exterior_stairs`, `exterior`), free wall partitions, structural pillars, ramps, and free labels (street names, courtyard labels, optional north arrow).
  - `openings`: wall-snapping openings (`single`, `double`, `sliding`, `fire_rated`, `garage`, `window`, `revolving`), with automatic horizontal/vertical wall alignment, flip-swing toggle, width, and an `isExit` flag marking green emergency exits.
  - `routes`: orthogonal green evacuation polylines (`primary` solid, `secondary` dashed) with directional arrowheads.
  - `symbols`: placed safety, fire-safety, utility and hazard pictograms, each with an optional short label (e.g. `P6`, `H1`, `TEG`) and an optional link to a `fire_equipment` or `fire_installations` row in-app.
  - `postingPoints`: one or more named **"Vă aflați aici"** wall locations, each carrying a viewer facing direction (`0`, `90`, `180`, `270`).
- **Guardrailed UX for 3–5 minutes per floor (validated in `prototype/evacuation-plan-editor`).**
  - Three-zone layout: left categorized palette, center interactive snap-to-grid SVG canvas, right context-sensitive inspector + live compliance checklist.
  - **Trace-image underlay:** specialists can drop a photo or floor-plan image (_releveu_) underneath at adjustable opacity, trace walls and doors over it, and hide it automatically on print/export. The image stays local to the editing session and is never uploaded in the public tool.
  - **Ghost outlines & top-layer selection:** hovering any placement tool renders a dashed translucent ghost at exact snapped size (`R` rotates doors and posting points before placement). Selected room highlights and 4-corner resize handles render on a top overlay layer above all walls so adjacent rooms never occlude selection borders.
  - **Effortless green evacuation routes:** supports both **one-gesture drag-to-draw** (press, drag, release → straight or automatic 90° L-shaped arrow, done immediately) and **click-to-chain** for multi-turn corridors, which **auto-finishes** when clicking an emergency exit, exit sign, assembly point, an existing green route (T-junction snap), the last point again, or on right-click. Selected routes expose midpoint `+` handles to pull out new corners and draggable vertex handles.
  - **Discoverable shortcuts:** OS-aware `⌘` / `Ctrl` shortcuts (`C`, `V`, `D` duplicate, `Z` / `⇧Z` undo/redo, `R` rotate, `↑↓←→` grid nudge, `Delete`/`Backspace`), a right-click context menu on every canvas element, and a visible shortcuts popover — no hidden bindings.
- **Authentic ISO 7010 pictograms & frequency-ordered semantic categories.**
  - Production bundles verified public-domain **ISO 7010** SVG paths (including the F-series corner flame on `F001`, `F002`, `F005`, `F009`, `F016`, the 3-person `E007` assembly point, `E001`/`E002`, `E003`, `E010`–`E013`, `E024`, `W002`, `W012`, `W016`, `W021`, `W023`, `W029`, `P020`) plus standard Romanian technical schematics where ISO 7010 has none (shutoff bowtie valves for gas/water, fire alarm central panel, fixed sprinkler station, smoke exhaust hatch, dry riser, emergency stop switch, sand box / fire post, designated smoking area).
  - Every `fire_equipment` and `fire_installations` kind modelled in `packages/contracts/src/fire-safety.ts` maps 1-to-1 to a canvas symbol.
  - Elements stay in their true semantic categories (**Spații și circulații**, **Uși, porți și ferestre**, **Echipamente și instalații PSI**, **Prim ajutor și evacuare**, **Utilități și pericole**), ordered by real-world frequency inside each category rather than hidden in a "More symbols" bucket, paired with a pinned search box (`Caută element sau simbol…` matching Romanian names and ISO codes) and compact 3-column symbol tiles.
- **Live compliance checks & auto-generated legend.**
  - The legend prints only the symbols actually placed on the plan (plus evacuation routes, posting point and lift prohibition when active).
  - A live non-blocking checklist flags missing exits, missing green routes, missing posting point, missing assembly point, a lift on the plan with lift prohibition turned off, and (in-app) unplaced fire-safety means from the workplace inventory.

### 2. Three print-ready vector poster layouts and multi-wall rotation

All three layouts render from the same scene JSON in **A3 landscape** (default for levels/corridors) or **A4 portrait** (rooms/accommodation doors):

1. **Cadru românesc (3 coloane — Incendiu + Cutremur, default):** the ubiquitous Romanian wall frame — red left column (_Prevenirea incendiilor_, _În caz de incendiu_), blue emergency strip (`112` + company/workplace/level, omitting dead legacy `928`/`929` shortcodes) + map + compact legend + optional approval strip in the center, green/navy right column (_Evacuare de urgență_, _În caz de cutremur_). Includes a RO / RO+EN bilingual toggle with clean English and adapts the smoking rule from the client record in-app.
2. **SR ISO 23601:** safety-green top banner, ~72% map frame, right sidebar with legend, fire instructions and automatic lift prohibition banner.
3. **Doar schița (pentru panou PVC cu buzunar):** clean floor schematic with header and assembly point alone, for clients who already own pre-printed PVC evacuation boards with transparent A4 pockets.

**Multiple posting points per floor.** One floor plan can hold multiple named posting points (`Afiș 1 — Recepție (0°)`, `Afiș 2 — Hol Nord (180°)`). On export, each posting point generates its own poster page with the floor schematic rotated by `(360 - facing) % 360` so left and right on the paper match the building for a viewer facing that wall, while room labels and ISO pictograms counter-rotate to stay upright.

**Client-side vector PDF export.** Exporting converts the composed SVG/poster layout directly into a crisp vector PDF in the browser (zero server compute, zero Gotenberg cold starts). If server-side PDF/A archival copies are later needed to match the rest of the fire-safety set's issued revisions, Gotenberg's Chromium route in `apps/pdf` can be enabled as a follow-up without changing the poster renderer.

### 3. Two-page public experience (`ssmusor.ro` + `app.ssmusor.ro`)

The public experience splits into two distinct surfaces:

1. **Marketing & SEO page (`ssmusor.ro/plan-de-evacuare/`):** 100% static Astro inside `apps/marketing` (no React or CSS framework added). Presents the Romanian evacuation plan preview, OMAI 163/2007 and ISO 23601 guidance, _Instrument public vs. În SSM Ușor_ comparison, FAQ structured data, and a primary CTA (**„Deschide editorul gratuit”**) that opens the full-screen editor in a **new tab**.
2. **Full-screen public editor (`app.ssmusor.ro/plan-de-evacuare`):** a public, unauthenticated lazy-loaded route in `apps/app` alongside [contract.tsx](../../apps/app/src/routes/contract.tsx) (outside `_authenticated.tsx`), using a minimal single top bar so 100% of the viewport goes to the canvas.
   - Silently auto-saves the working draft in `localStorage` with a quiet _„Salvat local”_ cue and a **„Resetează planul”** button. No `.json` export/import controls are shown to end users.
   - **Same-origin handoff:** because the public editor shares origin with `app.ssmusor.ro`, a visitor who clicks _„Salvează în SSM Ușor”_ and creates a trial account keeps their `localStorage` draft straight into onboarding/a client; an already-signed-in member automatically gets a _„Salvează la un client”_ action.
   - **Generous, zero-cost gating:** full drawing, trace underlay, all three poster layouts, and A3/A4 vector PDF export for **1 posting point** are completely free without signup, carrying a subtle colophon line (_„Realizat cu ssmusor.ro”_) in the footer. Account/trial unlocks: unbranded PDF export, saving per client/workplace/level, synced _Mijloace de apărare_ checklist, batch multi-posting-point rotated PDF export, written Anexa nr. 2, and AI assistance. Optional non-blocking email-capture levers remain parked in #1430.

### 4. In-app fire-safety set integration (conditional / opt-in per workplace)

Because OMAI 163/2007 art. 29 depends on simultaneous occupancy and accommodation rooms rather than employee headcount alone, the evacuation plan is **conditional and opt-in per fixed-space workplace** — never blocking generation for clients who do not need one.

- **Default state:** `nu se aplică` until the specialist adds a plan for a fixed-space workplace (temporary/mobile sites never have evacuation plans).
- **Soft legal suggestion:** when a fixed-space workplace has more than 30 current employees assigned or the client holds an accommodation CAEN (5510, 5520, 5590), the app surfaces a non-blocking prompt citing OMAI 163/2007 art. 29.
- **Cardinality & storage:** one fixed-space workplace holds `0..N` evacuation plans (e.g., _Parter_, _Etaj 1_, _Camera 104_), stored in Postgres (`client_evacuation_plans`) with their scene JSON and metadata, scoped by `organization_id` under RLS.
- **Client data pre-fill & synced inventory:** company name, workplace address, building levels, smoking rule, fire-safety technician, legal representative, and assembly point pre-fill automatically from the client and organization. The left sidebar includes a **Mijloace din dosar** checklist of that workplace's recorded extinguishers and installations, checking each item off as it is placed on the floor plan.
- **Presence in Documentație SU:** once a client has at least one evacuation plan, it appears in the client's _Documentație SU_ tab (showing `nu se aplică` with the art. 29 explanation when none exists) and downloads individually or inside the SU set download.

### 5. Written Anexa nr. 2 companion document (Phase 3)

As a companion step inside `Documentație SU`, we add the written evacuation plan document following **OMAI 163/2007 annex 2** (Word/PDF template via `packages/document-engine`): organization/workplace facts, building summary, estimated maximum occupancy, assembly point, named evacuation and roll-call responsibles per level, and a list of the drawn floor/room evacuation plans attached. It applies whenever the client has at least one evacuation plan (or opts in), and never blocks smaller clients without one.

### 6. Optional AI sketch-to-plan scaffold via organization AI credits (Phase 4)

Because the scene is a compact semantic JSON object rather than raw vector paths, vision scaffolding integrates cleanly with the existing Cloudflare AI Gateway (`packages/import/src/gateway.ts`) and organization AI credits ledger (ADR 029, ADR 030):

- **Sketch / floor-plan photo → editable scaffold:** a member uploads a photograph of a hand-drawn sketch or architectural _releveu_; a vision model produces an initial validated scene JSON (rooms, walls, doors, labels) that opens directly in the editor for review and refinement.
- Charged in organization AI credits (exact credit cost settled from measured token usage before launch, following ADR 030's charge-on-start, refund-on-our-failure rule). Never offered on the anonymous public route.

## Alternatives rejected

- **Embedding `diagrams.net`, Excalidraw or tldraw.** Generic diagrammers overwhelm specialists with hundreds of non-domain shapes, lack wall-snapping doors and ISO 23601 poster rotation/auto-legend, produce verbose XML/canvas formats that are brittle for AI scaffolding, and (for tldraw) carry commercial watermark licensing.
- **Natural-language chat editing inside the canvas.** Once direct manipulation takes 3–5 minutes per floor, typing Romanian instructions and waiting for JSON patches (while spending AI credits) is slower and less predictable than dragging rooms or routes directly. AI credits are reserved for photo/sketch → scaffold, where they save real time.
- **Gating by the ten-employee headcount threshold.** OMAI 163/2007 art. 29 applies by simultaneous occupancy (>30/level, ≥50/room) and accommodation rooms, not employee count; a headcount gate would misclassify both small HoReCa/hotel clients and low-occupancy offices.
- **Gating public PDF export behind signup or a diagonal watermark.** A watermarked poster cannot be hung on a wall, killing organic sharing in Romanian SSM groups, while forcing signup before export pulls one-off small-business owners (non-ICP) into external-service trials.
- **Hosting the public editor inside `apps/marketing` as an Astro React island, or spinning up a dedicated subdomain SPA (`instrumente.ssmusor.ro`) on day one.** Adding React + Tailwind v4 to `apps/marketing` complicates a zero-framework static site, and a separate subdomain adds a new Worker/DNS/CI pipeline and breaks same-origin `localStorage` handoff to `app.ssmusor.ro`. Because the editor lives in `packages/evacuation-plan`, moving it to a dedicated subdomain later remains trivial if a multi-tool hub emerges.
- **Exposing `.json` save/load buttons to end users.** Non-technical specialists do not know what a JSON file is; silent `localStorage` auto-save plus a `Resetează` action covers the standalone workflow cleanly.
- **Grouping specialized symbols in a separate "Mai multe simboluri" drawer.** Breaks semantic lookup; keeping symbols in their true categories ordered by real-world frequency alongside a palette search box gives both simplicity and completeness.

## Consequences

- `apps/marketing` stays 100% static Astro; only one new static landing page (`/plan-de-evacuare/`) is added there.
- `apps/app` gains a second unauthenticated public route (`/plan-de-evacuare`), code-split so anonymous visitors never download authenticated dashboard chunks.
- `packages/evacuation-plan` becomes the single source of truth for the scene schema, ISO 7010 SVG catalogue, canvas editor, validation checks, and A3/A4 vector PDF poster generator.
- Existing clients' _Documentație SU_ readiness is unaffected: evacuation plans stay `nu se aplică` unless added for a fixed-space workplace.
- Help articles on _Documentație SU_ and _Mijloace de apărare_ will be updated when Phase 2 ships.

## Order of work

1. **This ADR and glossary in `CONTEXT.md`.**
2. **Phase 1 — Shared editor package & two-page public launch:**
   - `packages/evacuation-plan`: Zod scene schema, verified public-domain ISO 7010 SVG library + Romanian technical symbols, 3-zone schematic editor (drag-to-draw & auto-finish green routes, 4-corner resize, wall-snapping openings, trace underlay, search + frequency-ordered categories, OS-aware shortcuts & context menu), live OMAI 163/2007 & ISO 23601 checks, all 3 A3/A4 poster layouts, client-side vector PDF export.
   - In parallel once the package API is set:
     - public route `app.ssmusor.ro/plan-de-evacuare` in `apps/app` (`localStorage` auto-save, reset, 1-pin free export with subtle colophon, same-origin handoff);
     - static marketing & SEO landing page `ssmusor.ro/plan-de-evacuare/` in `apps/marketing` (opening the editor in a new tab).
3. **Phase 2 — In-app `Documentație SU` integration:**
   - Migration (`client_evacuation_plans`), RLS policies, `packages/contracts`, API CRUD routes and generated client.
   - Workplace editor entry point, art. 29 soft prompt (>30 employees or accommodation CAEN), client/organization auto-fill, synced _Mijloace de apărare_ tray, batch multi-posting-point rotated PDF export, unbranded export, _Documentație SU_ tab & archive inclusion, help articles and `## Actualizări`.
4. **Phase 3 — Written Anexa nr. 2 companion document:**
   - Conditional built-in document in _Documentație SU_ (`packages/document-engine` template + merge context referencing the client's drawn plans, occupancy, assembly point and named evacuation responsibles).
5. **Phase 4 — AI sketch-to-plan scaffold (organization AI credits):**
   - Vision sketch / floor-plan photo → validated scene JSON scaffold via Cloudflare AI Gateway and the credits ledger.
