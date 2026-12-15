# ADR 054: Evacuation plans — schematic editor, print layouts, public tool and fire-safety set integration

- Status: accepted
- Date: 2026-12-11
- Amends [ADR 020](adr-020-fire-safety-from-ten-employees.md) (the evacuation plan moves from "What is left out" to a phased feature of its own).
- Prototype: branch `prototype/evacuation-plan-editor` (`2834aa68d`), capturing both the interactive editor workbench and the public marketing layout validated before this ADR.
- Related: #1146 (Track B AI credits beyond imports, Track C evacuation plan gap), #278 (H.G. 1425/2006 art. 103(2)), #1430 (optional email-capture levers on the public tool).

## Context

[ADR 020](adr-020-fire-safety-from-ten-employees.md) left the evacuation plan out of the fire-safety set because an evacuation plan is drawn rather than merged from a Word template, and a drawing editor is a feature of its own. Providers currently draw plans outside the app or buy pre-printed PVC boards with A4 pockets, then upload the result as a client file (ADR 013).

Two Romanian legal rules govern evacuation plans, and neither uses the ten-employee threshold of OMAI 163/2007 art. 20 (1):

- **Fire-safety wall plan and annex 2 model (OMAI 163/2007 art. 29).** Art. 20 (1) limits only art. 17–18 to operators from ten employees; workplace fire-defence organization under art. 20 (3) lit. e), art. 23 lit. d) and art. 28 reaches every operator, and art. 29 alin. (1) makes evacuation plans for people mandatory regardless of headcount:
  1. **per level**, when more than 30 people can be present simultaneously on that level (employees, clients and visitors together);
  2. **per room**, when at least 50 people can be present simultaneously in that room;
  3. **for every accommodation room** (hotels, guesthouses, dormitories), regardless of capacity.

  Art. 29 alin. (2)–(4) requires the level/room sketches to show evacuation routes in **green**, exits and stairs (interior and exterior), fire-safety means (extinguishers, interior hydrants, manual call points), refuge areas and terraces, and the prohibition on using lifts in case of fire, posted visibly per level or on the inside of room doors (including accommodation rooms). Art. 29 alin. (5) makes **OMAI 163/2007 annex 2** the model of the evacuation plan as a whole (both its level sketches and its written sections on general site layout, alarm means, evacuation order, goods and dangerous substances, access routes, fire-response instructions, and named responsibles). **SR ISO 23601** and **H.G. 971/2006 / SR EN ISO 7010** govern the graphical conventions: **A3** minimum for corridors/levels, **A4** for individual rooms/doors, the viewer's current location ("Vă aflați aici"), viewer-oriented rotation per posted wall, and standardized safety pictograms.

- **Occupational-safety evacuation duty (H.G. 1425/2006 art. 103 alin. (2), under art. 102 lit. b)).** Requires every employer, with no occupancy threshold, to draw up and post a workers' evacuation plan as part of serious and imminent danger measures.

In practice, many small clients below ten employees (a café, a guesthouse, a clinic) trigger OMAI 163/2007 art. 29 through clients or visitors, while even low-occupancy fixed-space employers may want a posted evacuation plan under H.G. 1425/2006 art. 103 (2). At the same time, many clients already have architect-drawn plans on paper or PVC boards, or work exclusively on mobile sites, so evacuation plans should never block generation of the rest of the fire-safety set.

We also phase the graphical wall poster (Phases 1–2) ahead of the written OMAI 163/2007 annex 2 document (Phase 3): splitting the drawn poster from the written annex is a product phasing choice so specialists get the drawing tool first, not a statutory separation.

Finally, Romanian specialists and business owners actively search for evacuation plan templates and generators. A fast, zero-account public version of the same editor can serve as an organic acquisition channel at near-zero marginal cost while demonstrating the product's craft.

## Decision

### 1. A purpose-built schematic editor in a shared package (`packages/evacuation-plan`)

The editor lives in a standalone workspace package with zero auth, Supabase or API coupling, so both the authenticated app and the public route mount the same component and print engine.

- **Compact, semantic JSON scene graph.** A plan is stored as a Zod-validated JSON document rather than raw SVG or generic diagram XML:
  - `meta`: company name, workplace name/address, level/room title, exterior assembly point, estimated maximum simultaneous occupancy (optional, entered by the user), drafted-by (`Întocmit`, editable free text — see §4), approved-by (`Aprobat`, legal representative), date, paper format (`A3` | `A4` | `A4_landscape`), poster layout, instruction text style (`detailed` | `concise`, defaulting to `detailed`), bilingual flag, lift prohibition mode (`auto` | `always` | `never`), and smoking rule (used in-app to suppress the designated-smoking-area notice when smoking is forbidden everywhere).
  - `rooms`: snap-to-grid spaces (`office`, `hallway`, `stairs`, `spiral_stairs`, `lift`, `wc`, `storage`, `terrace_refuge`, `exterior_stairs`, `exterior`), free wall partitions, structural pillars, ramps, and free labels (street names, courtyard labels, optional north arrow).
  - `openings`: wall-snapping openings (`single`, `double`, `sliding`, `fire_rated`, `garage`, `window`, `revolving`), with automatic horizontal/vertical wall alignment, flip-swing toggle, width, and an `isExit` flag marking green emergency exits.
  - `routes`: orthogonal green evacuation polylines (`primary` solid, `secondary` dashed) with directional arrowheads.
  - `symbols`: placed safety, fire-safety, utility and hazard pictograms, each with an optional short label (e.g. `P6`, `H1`, `TEG`) and an optional link to a `fire_equipment` or `fire_installations` row in-app.
  - `postingPoints`: one or more named **"Vă aflați aici"** wall locations, each carrying a viewer facing direction (`0`, `90`, `180`, `270`).
- **Guardrailed UX for 3–5 minutes per floor (validated in `prototype/evacuation-plan-editor`).**
  - Three-zone layout with collapsible side rails: left categorized palette, center interactive snap-to-grid SVG canvas (with canvas-only zoom & pan and direct endpoint resize handles on openings and free walls in addition to 4-corner handles on rooms, pillars and ramps), right context-sensitive inspector + collapsible live compliance summary.
  - **Trace-image underlay:** specialists can drop a photo or floor-plan image (_releveu_) underneath at adjustable opacity, trace walls and doors over it, and hide it automatically on print/export. The image stays local to the editing session and is never uploaded in the public tool.
  - **Ghost outlines & top-layer selection:** hovering any placement tool renders a dashed translucent ghost at exact snapped size. Selected room highlights and resize handles render on a top overlay layer above all walls so adjacent rooms never occlude selection borders.
  - **Effortless green evacuation routes:** supports both **one-gesture drag-to-draw** (straight or automatic 90° L-shaped arrow) and **click-to-chain** for multi-turn corridors, auto-finishing on exits, exit signs, assembly points, existing green routes (T-junction snap), repeat click, or right-click, with midpoint `+` handles for adding bends.
  - **Discoverable shortcuts:** OS-aware `⌘` / `Ctrl` shortcuts, a right-click context menu on every canvas element, and a centered **Scurtături** dialog (hidden on touch/coarse-pointer devices) — no hidden bindings.
- **Safety signs and technical marks.**
  - The palette, schematic, legend and PDF use the same normalized vectors. The [artwork register](../../packages/evacuation-plan/ARTWORK.md) links each sign to its source. Codes reference the intended safety sign. A general electrical panel is separate from the W012 warning, and an indoor hydrant is separate from a hose reel (F002).
  - Every `fire_equipment` and `fire_installations` kind in `packages/contracts/src/fire-safety.ts` maps to a dedicated canvas symbol:
    - `fire_equipment`: `extinguisher` (`F001` portable / `F009` wheeled), `sand_box` (_Ladă cu nisip_), `fire_post` (_Pichet de incendiu_ / `F004`), `fire_blanket` (`F016`), and `other` (generic fire-safety equipment marker carrying the row's label).
    - `fire_installations`: `detection_alarm` (fire alarm control panel + `F005` manual call point), `interior_hydrants` (indoor hydrant or `F002` for a reel), `exterior_hydrants` (exterior hydrant schematic), `sprinklers` (fixed sprinkler station), `smoke_exhaust` (smoke exhaust hatch / command), `emergency_lighting` (emergency lighting luminaire), `lightning_protection` (lightning protection / earthing point), `gas_detection` (gas detector / shutoff), and `other` (generic installation marker carrying the row's description).
    - Additional safety & utility symbols: dry riser, shutoff bowtie valves (gas/water), emergency stop switch, designated smoking area, electrical panels, first-aid and hazard pictograms.
  - Elements stay in their true semantic categories (**Spații și circulații**, **Uși, porți și ferestre**, **Mijloace de apărare**, **Prim ajutor și evacuare**, **Utilități și pericole**), ordered by real-world frequency inside each category rather than hidden in a "More symbols" bucket, paired with a pinned search box (`Caută element sau simbol…` matching Romanian names and ISO codes). Per [ADR 035](adr-035-su-terminology-and-romanian-urls.md), the interface uses _Mijloace de apărare_ and never uses _PSI_ outside _cadru tehnic PSI_.
- **Live compliance checks & auto-generated legend.**
  - The legend prints only the symbols actually placed on the plan (plus evacuation routes, posting point and lift prohibition when active).
  - A live non-blocking checklist flags missing exits, missing green routes, missing posting point, missing assembly point, a lift on the plan with lift prohibition turned off, and (in-app) unplaced point-based items from the workplace's _Mijloace de apărare_ list (building-wide installations such as `lightning_protection` and `emergency_lighting` remain placeable without triggering missing-item warnings).

### 2. Three print-ready vector poster layouts and multi-wall rotation

All three layouts render from the same scene JSON in **A3 landscape** (default for levels/corridors), **A4 portrait** (rooms/accommodation doors), or **A4 landscape**, with a **Detaliat** (default, full sentence-case text) / **Scurt** (concise bold commands for 1.5–2 m wall readability) instruction style toggle:

1. **Cadru românesc (3 coloane — Incendiu + Cutremur, default):** the ubiquitous Romanian wall frame — red left column (_Prevenirea incendiilor_, _În caz de incendiu_), blue emergency strip (`112` + company/workplace/level, omitting dead legacy `928`/`929` shortcodes) + map + compact legend + optional approval strip in the center, green/navy right column (_Evacuare de urgență_, _În caz de cutremur_). Includes a RO / RO+EN bilingual toggle with clean English and adapts the smoking rule from the client record in-app.
2. **SR ISO 23601:** safety-green top banner, ~72% map frame, right sidebar with legend, fire instructions and automatic lift prohibition banner.
3. **Doar schița (pentru panou PVC cu buzunar):** clean floor schematic with header and assembly point alone, for clients who already own pre-printed PVC evacuation boards with transparent A4 pockets.

**Multiple posting points per floor.** One floor plan can hold multiple named posting points (`Afiș 1 — Recepție (0°)`, `Afiș 2 — Hol Nord (180°)`). On export, each posting point generates its own poster page with the floor schematic rotated by `(360 - facing) % 360` so left and right on the paper match the building for a viewer facing that wall, while room labels and ISO pictograms counter-rotate to stay upright.

**Client-side vector PDF export and stored PDFs for the SU archive.** Exporting converts the composed SVG/poster layout directly into a crisp multi-page vector PDF in the browser (zero server compute, zero Gotenberg cold starts). In Phase 2, saving an in-app plan uploads that rendered vector PDF to `FileStore` alongside the scene JSON (`pdf_path` on `client_evacuation_plans`), so the server's PDF set archive (`apps/api/src/modules/documents/archive.ts`) can include each client's evacuation plan PDF directly without running Chromium on the server. If server-side PDF/A archival copies are later needed, Gotenberg's Chromium route in `apps/pdf` can be enabled as a follow-up without changing the poster renderer.

### 3. Two-page public experience (`ssmusor.ro` + `app.ssmusor.ro`)

The public experience splits into two distinct surfaces:

1. **Marketing & SEO page (`ssmusor.ro/plan-de-evacuare/`):** 100% static Astro inside `apps/marketing` (no React or CSS framework added). Presents the Romanian evacuation plan preview, OMAI 163/2007, H.G. 1425/2006 art. 103 (2) and ISO 23601 guidance, _Instrument public vs. În SSM Ușor_ comparison, FAQ structured data, and a primary CTA (**„Deschide editorul gratuit”**) that opens the full-screen editor in a **new tab**.
2. **Full-screen public editor (`app.ssmusor.ro/plan-de-evacuare`):** an unauthenticated, lazy-loaded route in `apps/app` outside `_authenticated.tsx` (alongside [contract.tsx](../../apps/app/src/routes/contract.tsx) and the auth routes), using a minimal single top bar so 100% of the viewport goes to the canvas.
   - Silently auto-saves the working draft in `localStorage` with a quiet _„Salvat local”_ cue. Clean first visits open a start dialog (**„Cum începi planul de evacuare?”**, offering a blank plan with optional _releveu_ photo upload or three starter examples); returning visits with a saved draft skip the dialog and load the draft directly. Clicking **„Plan nou”** in the top bar reopens the dialog with an amber replacement warning and pushes the prior plan onto Undo history. No `.json` export/import controls are shown to end users.
   - **Same-browser draft handoff.** The public editor retains the drawing in `localStorage`. A signed-in member can choose _„Salvează la un client”_ to copy it through the client wizard. Someone who starts anonymously can sign in and reopen the editor in the same browser. The original drawing stays local. A direct handoff through registration remains a separate onboarding improvement.
   - **Generous, zero-cost gating:** full drawing, trace underlay, all three poster layouts, and A3/A4 (portrait and landscape) vector PDF export for **the currently selected single posting point** are completely free without signup, carrying a subtle colophon line (_„Realizat cu ssmusor.ro”_) in the footer. Account/trial (Phase 2+) unlocks: unbranded PDF export, saving per client/workplace/level, synced _Mijloace de apărare_ list, batch multi-posting-point rotated PDF export, written Anexa nr. 2, and AI sketch-to-plan scaffolding. Optional non-blocking email-capture levers remain parked in #1430.

### 4. In-app fire-safety set integration (optional per fixed-space workplace)

Evacuation plans are **optional in readiness** (never blocking generation of the rest of the fire-safety set, since clients may already hold architect-drawn plans or operate on mobile sites only) and **always available** for any fixed-space workplace:

- **Navigation decision, 2026-12-14 (D).** _Planuri de evacuare_ in _Clienții tăi_ lists all clients' plans together. Search by plan or client and filter by paper format. Choosing one or more clients enables workplace and locality search. The workplace filter shows only their sites with plans and is omitted when just one site applies. Removing a client drops its workplace selections. _Documentație SU_ links to the same list filtered to its client, or starts creation for that client when it has an active fixed space and no plans. Plan counts are separate from document readiness.
- **Creation and reuse.** Pick the client, then the active fixed workplace and floor or room. Start blank, use an example or reuse a drawing from the same workplace. Copying is available only in the wizard. List actions are edit and PDF download. The full-screen editor saves the scene and its multi-page PDF together with optimistic version checks. Delete requires confirmation inside the editor. Archived records remain downloadable.
- **Soft art. 29 prompt:** for a fixed-space workplace without a saved plan, when more than 30 current employees are assigned there or the client holds an accommodation CAEN (5510, 5520, 5590), the app highlights a non-blocking suggestion citing OMAI 163/2007 art. 29. This is a heuristic only — it cannot automatically detect high-visitor venues (such as a small café) because visitor headcount is not stored on the client record — which is why the add action stays open on every fixed-space workplace.
- **Cardinality, lifecycle & archive inclusion:** one fixed-space workplace holds `0..N` evacuation plans (e.g., _Parter_, _Etaj 1_, _Camera 104_), stored in Postgres (`client_evacuation_plans`) with their scene JSON, metadata, and `pdf_path` in `FileStore`, scoped by `organization_id` under RLS. Evacuation plans do not use the Word draft/issued revision workflow of ADR 005: each saved plan keeps its current scene JSON and its latest client-rendered multi-posting-point vector PDF in `FileStore`. That stored PDF is downloadable individually from _Planuri de evacuare_ and is included automatically in the client's SU PDF archive (`apps/api/src/modules/documents/archive.ts`, `format === 'pdf'`); the Word `.docx` archive remains Word-only. The SU PDF archive appends plans in descending order of last edit with a number, workplace and floor or room in each filename. It can contain just plans.
- **Client data pre-fill & who drafts the plan:** company name, workplace address, smoking rule, legal representative (`Aprobat`), and assembly point pre-fill automatically from the client. The wizard shows the recorded building levels alongside the address, and the specialist chooses a title for the specific floor or room. Because [ADR 020](adr-020-fire-safety-from-ten-employees.md) records that evacuation plans are not the `cadru tehnic PSI`'s work, the `Întocmit` (drafted-by) field is **not** pre-filled with the fire-safety technician: it stays an editable free-text field defaulting blank so the specialist can enter whoever prepared the plan.
- **Synced _Mijloace de apărare_ list:** the left sidebar shows the workplace's recorded extinguishers and installations from _Mijloace de apărare_, checking each point-based item off as it is placed on the floor plan.

### 5. Written Anexa nr. 2 companion document (Phase 3)

As a companion step inside _Documentație SU_, we add the written evacuation plan sections following **OMAI 163/2007 annex 2** (Word/PDF template via `packages/document-engine`, paired with the drawn level sketches): organization and workplace facts, general site plan reference, estimated maximum simultaneous occupancy (entered on the plan/document form, never guessed from employee count), alarm means, evacuation order and priorities, assembly point, goods and dangerous/valuable materials to protect or evacuate (reading from the client's substances list where present, together with destination/storage locations and safety measures), auxiliary evacuation materials (mobile lighting, transport), exterior access and evacuation routes, fire-response instructions, named evacuation and roll-call responsibles per level, and an index of the client's drawn evacuation plans. It applies whenever the client has at least one evacuation plan (or opts in), and never blocks clients without one.

### 6. Optional AI sketch-to-plan scaffold via organization AI credits (Phase 4)

Because the scene is a compact semantic JSON object rather than raw vector paths, vision scaffolding integrates cleanly with the existing Cloudflare AI Gateway (`packages/import/src/gateway.ts`) and organization AI credits ledger (ADR 029, ADR 030):

- **Sketch / floor-plan photo → editable scaffold:** a member uploads a photograph of a hand-drawn sketch or architectural _releveu_; a vision model produces an initial validated scene JSON (rooms, walls, doors, labels) that opens directly in the editor for review and refinement.
- Charged in organization AI credits (exact credit cost settled from measured token usage before launch, following ADR 030's charge-on-start, refund-on-our-failure rule). Never offered on the anonymous public route.

## Alternatives rejected

- **Embedding `diagrams.net`, Excalidraw or tldraw.** Generic diagrammers overwhelm specialists with hundreds of non-domain shapes, lack wall-snapping doors and ISO 23601 poster rotation/auto-legend, produce verbose XML/canvas formats that are brittle for AI scaffolding, and (for tldraw) carry commercial watermark licensing.
- **Natural-language chat editing inside the canvas.** Once direct manipulation takes 3–5 minutes per floor, typing Romanian instructions and waiting for JSON patches (while spending AI credits) is slower and less predictable than dragging rooms or routes directly. AI credits are reserved for photo/sketch → scaffold, where they save real time.
- **Gating by the ten-employee headcount threshold.** OMAI 163/2007 art. 29 applies by simultaneous occupancy (>30/level, ≥50/room) and accommodation rooms, while H.G. 1425/2006 art. 103 (2) has no threshold at all; a headcount gate would misclassify small HoReCa/hotel clients and block low-occupancy fixed spaces.
- **Gating public PDF export behind signup or a diagonal watermark.** A watermarked poster cannot be hung on a wall, killing organic sharing in Romanian SSM groups, while forcing signup before export pulls one-off small-business owners (non-ICP) into external-service trials.
- **Hosting the public editor inside `apps/marketing` as an Astro React island, or spinning up a dedicated subdomain SPA (`instrumente.ssmusor.ro`) on day one.** Adding React + Tailwind v4 to `apps/marketing` complicates a zero-framework static site, and a separate subdomain adds a new Worker/DNS/CI pipeline and breaks same-origin `localStorage` handoff to `app.ssmusor.ro`. Because the editor lives in `packages/evacuation-plan`, moving it to a dedicated subdomain later remains trivial if a multi-tool hub emerges.
- **Exposing `.json` save/load buttons to end users.** Non-technical specialists do not know what a JSON file is; silent `localStorage` auto-save plus the **Plan nou** dialog covers the standalone workflow cleanly.
- **Grouping specialized symbols in a separate "Mai multe simboluri" drawer.** Breaks semantic lookup; keeping symbols in their true categories ordered by real-world frequency alongside a palette search box gives both simplicity and completeness.

## Consequences

- `apps/marketing` stays 100% static Astro; only one new static landing page (`/plan-de-evacuare/`) is added there.
- `apps/app` gains an unauthenticated public route (`/plan-de-evacuare`) outside `_authenticated.tsx`, code-split so anonymous visitors never download authenticated dashboard chunks.
- `packages/evacuation-plan` becomes the single source of truth for the scene schema, SVG catalogue of ISO 7010 safety signs, ISO 7001 public information symbols and local technical marks, canvas editor, validation checks, and A3/A4 vector PDF poster generator.
- Evacuation plans stay optional for SU document generation. Clients with only mobile workplaces have no creation action on _Documentație SU_.
- The _Documentație SU_ and _Puncte de lucru_ articles cover the directory, workplace details and PDF archive.

## Order of work

1. **This ADR, the pointer note in [ADR 020](adr-020-fire-safety-from-ten-employees.md), and the glossary in `CONTEXT.md`.**
2. **Phase 1 — Shared editor package & two-page public launch:**
   - `packages/evacuation-plan`: Zod scene schema, shared safety sign vectors and Romanian technical symbols, 3-zone schematic editor (drag-to-draw & auto-finish green routes, 4-corner resize, wall-snapping openings, trace underlay, search + frequency-ordered categories, OS-aware shortcuts & context menu), live OMAI 163/2007 & ISO 23601 checks, all 3 A3/A4 poster layouts, client-side vector PDF export.
   - In parallel once the package API is set:
     - public route `app.ssmusor.ro/plan-de-evacuare` in `apps/app` (`localStorage` auto-save, Start / **Plan nou** dialog, free export for the currently selected single posting point with subtle colophon, quiet SSM Ușor link);
     - static marketing & SEO landing page `ssmusor.ro/plan-de-evacuare/` in `apps/marketing` (opening the editor in a new tab).
3. **Phase 2 — In-app `Documentație SU` integration:**
   - Migration (`client_evacuation_plans`), RLS policies, `FileStore` PDF storage, `packages/contracts`, API CRUD routes and generated client.
   - Workplace editor entry point on _Documentație SU_, art. 29 soft prompt (>30 assigned employees or accommodation CAEN), client auto-fill with blank editable `Întocmit`, synced _Mijloace de apărare_ list, batch multi-posting-point rotated PDF export, unbranded export, signed-in public draft handoff (_„Salvează la un client”_), SU PDF archive inclusion (`archive.ts`), help articles and `## Actualizări`.
4. **Phase 3 — Written Anexa nr. 2 companion document:**
   - Optional built-in document in _Documentație SU_ (`packages/document-engine` template + merge context referencing the client's drawn plans, occupancy, substances, assembly point and named evacuation responsibles).
5. **Phase 4 — AI sketch-to-plan scaffold (organization AI credits):**
   - Vision sketch / floor-plan photo → validated scene JSON scaffold via Cloudflare AI Gateway and the credits ledger.
