---
name: open-pencil
description: >-
  Design, iterate on, audit, and export UI mockups, wireframes, components,
  boards, and slides in OpenPencil via the open-pencil MCP server. Use whenever
  the user asks to design a feature, create a mockup or wireframe, refine a UI,
  or work with .fig / OpenPencil files—prefer this over standalone HTML mockups
  or one-off artifacts.
---

# OpenPencil Design Workflow

Use OpenPencil (via the `open-pencil` MCP server) as the shared visual canvas for UI design across all agents (Claude, ChatGPT/Codex, and Antigravity). Never fall back to throwaway local HTML mockups when OpenPencil is available.

## 1. Preflight: Ensure OpenPencil Is Running & Connected

1. Call `list_documents` on the `open-pencil` MCP server.
2. If the call fails because OpenPencil is not running, launch it:
   ```bash
   open -a OpenPencil
   ```
   Wait briefly (~2–3 seconds) and call `list_documents` again.
3. Choose the target document:
   - If the user already has a relevant document open, inspect it (`get_page_tree` / `get_document_info`) and work in it.
   - If the repository has an existing `.fig` file (e.g., under `designs/`), open it with `open_document`.
   - Otherwise, create a new document with `create_document` (default `kind: "design"`).

## 2. Gather Context Before Drawing

- **Read the authoring reference first:** Call `get_authoring_reference` before calling `render` in a session so your JSX uses valid OpenPencil elements, layout props, variables, and helpers.
- **Follow the project's house style:** When designing SSM Ușor screens, read `.agents/skills/product-design/house-style.md` and inspect the relevant app's theme tokens, fonts, and components so the mockup matches the real product.
- **Reuse existing components & tokens:** Check `list_collections`, `list_variables`, and `list_components` before inventing duplicate styles.

## 3. Authoring Best Practices

- **Use Auto Layout everywhere:** Prefer `flex="col"` / `flex="row"`, `gap`, `p`/`px`/`py`, and `w`/`h` set to `"hug"` or `"fill"`. Reserve absolute `x`/`y` for intentional overlays or artwork.
- **Name layers semantically:** Give frames, sections, and components clear designer-friendly names (`"Header"`, `"Primary CTA"`, `"Pricing Card"`)—never leave default names.
- **Use design variables for themes:** Define reusable tokens with `defineVars` / `defineMode` (e.g., Light/Dark surfaces, ink, accent, spacing, radii) rather than scattering raw hex codes.
- **Use real icons:** Prefer `<Icon name="lucide:..." />` (or `search_icons`) over emoji or rough placeholder boxes.
- **Edit in place when iterating:** To refine an existing section without losing IDs or structure, read it with `get_jsx` and re-render with `replace_id` (using `keepChildren` where appropriate), or use targeted `update_node` / `set_*` tools.
- **Keep screens organized:** When placing multiple screens or variants on a page, space them cleanly or use `arrange`.

## 4. Verify & Visually Inspect Before Finishing

Always verify the rendered output—never assume a `render` call looks right without checking:

1. **Run `lint`** (and `lint_fix` for safe auto-fixes) to catch contrast, spacing, naming, and touch-target issues.
2. **Run `analyze_overlaps`** to ensure no unintended collisions or clipping.
3. **Frame the canvas** with `zoom_to_fit` on the top-level frame IDs so the user sees the design immediately in OpenPencil.
4. **Visually inspect:** Call `export_image` (PNG) and review the rendered image for hierarchy, alignment, contrast, and text wrapping. Fix any visual defects at their source (never hide overflow with `overflow="hidden"` to mask broken layout).

## 5. Save & Hand Off Cleanly

- Save the `.fig` file to a consistent repo location (e.g., `designs/<feature-name>.fig`) via `save_document` when the user wants it tracked, so any other agent or human can reopen and continue iterating on it.
- In your reply, summarize what was designed/changed, note any saved `.fig` path, and embed or share the exported preview image when helpful.
