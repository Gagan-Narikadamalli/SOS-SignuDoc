# SOS-SignNow design system

The SOS installation uses the identity already established in the SOS Parsippany Arrival Form (Drop-off & Pickup Log). The original public logo is `https://successonthespectrum.com/wp-content/uploads/2026/03/header-logo.webp`, as referenced by that application's deployed source. Its original 175 × 99 WebP and a lossless PNG conversion live locally under `public/brand/`. The PNG is used by email clients and the shared brand components. Replace neither with a generated mark nor with the generic SignuDoc stroke. Existing administrator-uploaded logos and custom accent colors take precedence.

## Tokens

| Purpose | Value |
| --- | --- |
| SOS navy | `#0f294c` |
| Ocean-blue primary accent | `#3a6ea5` |
| Sky blue accent | `#3facd4` |
| Gold brand detail | `#d4af37` |
| Paper/surfaces | White and light blue-gray |

The shared CSS variables are in `src/app/globals.css`; dynamic custom colors are handled by `src/lib/brand-color.ts`. Keep status colors semantic and use gold sparingly. The primary brand and compact editor mark are in `src/components/layout/brand.tsx`. Avoid separate page-specific logos.

## Workspace navigation

The existing `/dashboard` route remains the Documents library, preserving bookmarks, links and existing workflows. `/overview` is the separate workspace dashboard, linked from the logo and sidebar. Dashboard totals are specifically the signed-in user's document records. Documents supports the existing personal, team and administrator scopes; other users' drafts remain private. The new search page uses those same authorized document queries and personal templates. Search submits only when the user presses Search, rather than sending a network request for every keystroke.

The sidebar offers document status filters, a persistent collapse preference, a mobile drawer, search (Cmd/Ctrl+K), and real administration sections for authorized administrators. It does not introduce duplicate document repositories or fake analytics. The seven-day expiration count uses the same filtering rule in the dashboard and document library.

The field editor, template workflow, saved named sender fields, signing access and signing/export services continue to use their existing implementation. Branding must not alter PDF contents or field coordinates, legal consent, audit chains, or signing permissions.

Other SOS projects serve as read-only design references. Do not couple the runtime to another project's URLs or modify its code, database, or deployment.
