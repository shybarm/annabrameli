# Clinic visual refinement

Prepared on branch codex/clinic-design-20261205 from origin/main 69404bbb8b0ebdbc0dc7361883901451b8d3242b. Original dirty checkout preserved. Not deployed.

- Retain existing rose identity, portrait assets, medical content and all integration logic.
- Public-only deeper rose and readable secondary text, quieter surfaces, consistent buttons and focus styles. Preserve dark/high-contrast modes.
- Navigation points to existing homepage sections and contact. Pages explicitly awaiting content review are not restored to the header.
- More focused hero, visible mobile actions, lighter credential section, full-width press item, immediate homepage content rendering.
- Booking URLs and analytics callbacks unchanged. No form submitted or messages sent.

Validation: production build (including prerender and content style), TypeScript, desktop and 390px browser review of homepage, contact and about. Header navigation checked in mobile. Local preview at http://127.0.0.1:5198/.

Publication requires approval of this concrete design. Live source revision has not been independently mapped to a Git commit; no live release is claimed. Before publishing, refresh remote and compare intervening changes.
