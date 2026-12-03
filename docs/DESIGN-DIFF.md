# Design diff

Deviations from the Figma Make export in `/design-reference` and the reason for each. Everything not listed here matches the export's markup, spacing, copy and icons. This file is updated in every phase and finalised in Phase 12.

## Phase 1: tokens, UI kit, components, layouts

Compared side by side at 375, 768 and 1440 px: export UI kit (prototype switcher hidden) vs `/ui-kit`.

### Accessibility and contrast fixes (spec §4: WCAG 2.1 AA)

| Export | Implementation | Why |
|---|---|---|
| Lime icons on white: `.company-card h3 svg`, `.floating-card svg`, `.detail-content li svg`, `.quick-filters button:hover` | Green text `#527B12` | Lime on white is about 1.6:1; spec says lime is never text or foreground on white |
| `#5C870F` for small text (`.match b`, `.success-text`) | `#527B12` for small text; `#5C870F` kept for large headings only | `#5C870F` is 4.3:1 on white, which fails AA below 18px |
| Cool sage `#9BB0B5` as text on light surfaces: posted time, facet counts, workspace label, user subtitle, inactive stepper steps, table sub-text, kanban score labels, inactive mobile tabs, swatch hex | Muted `#5A6E66` (cool sage kept for icons, and for text on the ink admin nav) | `#9BB0B5` is 2.3:1 on white |
| `.alert small { opacity: .8 }` | Full opacity | axe colour-contrast failure on alert captions |
| Small controls (`btn.small` 36px, kanban icon 28px, toggle 24px, pagination 40px) | Same visual size, hit area extended to 44px with an invisible pseudo-element | Spec §4: 44px touch targets |
| Kit status badges were colour-only pills | `StatusChip` adds a distinct icon per status (same tones as the export) | Spec §4: status must differ by label and icon, not colour alone |
| Icon-only buttons without names (modal close, filter close, bell, save heart, kanban open, pagination arrows) | All have accessible names; save uses `aria-pressed` | Spec §4 |
| Logo button had `aria-label` that did not contain its visible text | Name comes from content ("RemoteBPO Hub home") | WCAG 2.5.3 label-in-name |
| Filter group headings were decorative chevrons | Real collapse toggles (`aria-expanded`), headings in correct order | Interactive affordance must work; axe heading-order |

### Structural and behavioural changes

| Export | Implementation | Why |
|---|---|---|
| "Prototype views" switcher | Removed | Prototype-only (DESIGN_CONTEXT step 0) |
| "UI kit" item in the public header | Removed; the kit is dev-only at `/ui-kit` | Not a production destination |
| Footer: "Pricing", "Contact us", "Accessibility" | "Why RemoteBPO Hub" (`/for-employers`), "About us" (`/about`); Accessibility dropped | No billing in the MVP; these routes do not exist in spec §9 |
| Footer bottom padding 110px | 64px (48px mobile) | The extra space only cleared the prototype switcher |
| Global `footer {}` and `table {}` selectors | Scoped to `.site-footer` and `.data-table` | The global rules leaked into `.candidate-card footer` (ink background inside a card) |
| `.large-ring` used fixed border colours (decorative) | `ProgressRing` arc is proportional to the value (conic gradient, same colours and sizes) | Ring must reflect real data |
| Native select arrow | Custom chevron (`lucide ChevronDown`) on a native `<select>` | Consistent look across browsers; native keyboard and mobile pickers kept |
| Skeleton was static | Subtle shimmer animation, disabled under `prefers-reduced-motion` | Communicates loading; motion preference respected |
| Kit headings used the "Inter:Bold" face family | Inter via `next/font` at weight 700 | Same rendering with a real font pipeline; the Figma static font URL is not a public asset |
| Job card title was a `<button>` | Heading containing a link; "View job" is a link | Navigation must be links (SSR, middle-click, SEO) |
| Status chip tones `blue`/`amber`/`purple`/`teal`/`green` | Same final colours as the export's theme-alignment overrides | The overrides block in `index.css` is folded into the base rules |

### Additions (same tokens and components, no new visual language)

- `/ui-kit` sections after the export's: supporting tokens, job and company cards, navigation and data (Tabs, DataTable, Pagination, Stepper, rings, metric cards, Kanban), feedback and overlays (Alert in all 4 tones, Toast, Modal, FilterPanel desktop and mobile), forms (Select with error, TextArea, Checkbox, FileUpload, WeeklyAvailabilityGrid, RatingInput and RatingStars, Avatar, CompanyLogo), layout preview links.
- Alert `warn` tone (`#F7F8E6` / `#4E5A16`) and Toast, neither of which exists in the export.
- Admin mobile navigation drawer (the export has no admin mobile navigation).

## Phase 3C: auth screens

Compared side by side with the design export at 375/768/1440.

| Export | Implementation | Why |
|---|---|---|
| Password strength meter and register flow | Live strength meter on `/register` (shared `passwordSchema` / `passwordChecks`) | Spec A8 password complexity; live feedback matches the export's intent |
| Verify / reset / MFA screens | Brand-aligned auth cards with brand ink surfaces | Spec A5/A8 screens live in the same design language |

### Deviations

- The auth screens are built on the shared `AuthShell`, not the export's standalone prototype frames: they reuse the workspace tokens, buttons and alerts so the flow reads as one product.
- No Google/LinkedIn OAuth yet (no credentials); the sign-in buttons remain placeholders until provider credentials exist.

## Phase 4-5: candidate and employer workspaces

### Candidate workspace

- Added screens beyond the export: onboarding wizard, dashboard "best next action", applications timeline, typing test, notifications, settings.
- Onboarding step 6 wires the weekly availability grid; step 7 is a prompt that launches the typing test (implemented in Phase 8).
- Workspace/availability grids use hourly granularity `{mon..sun: number[]}` of start hours 0-23 in the candidate's timezone (see DECISIONS.md).

### Employer workspace

- Added screens beyond the export: verification panel, company editor, job form, applicant kanban/detail, company verification page, messages, notifications, settings.
- Kanban and status tabs use `StatusChip` with a distinct icon per status (AA); the drag-and-drop column moves through `EMPLOYER_TRANSITIONS`.

## Phase 6: public pages

- Home renders live stats from the DB through the public stats endpoint; hero numbers are never hard-coded.
- Job detail renders SSR + JSON-LD, canonical metadata, OG tags and the compatibility breakdown for signed-in candidates only.
- Search filters live in URL query params, so a reload keeps the exact search.

## Phase 7-10: workspace, messaging, admin screens

- Admin workspace reuses the same `WorkspacePage` shell with an ink side nav (no bottom tabs, drawer on mobile).
- Applicant detail adds the private-notes panel (employers only) and the stage history; the candidate only ever sees history and status changes.
- Modals use the shared focus trap, Escape handling, scroll lock and focus restore (lib/useFocusTrap).

## Phase 11: error handling, offline, security UI

- Added branded 404, route error boundary and global error boundary; offline banner via online/offline events.
- Security headers added in `next.config.ts` (CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, COOP).
- Web proxy binary handling added for private-bucket downloads (resumes/logos) so PDFs/images pass byte-for-byte.

## Phase 12: e2e, containers, CI, docs

- Playwright suites in `e2e/` cover the public journey, candidate apply, employer pipeline and axe checks at 375/1440.
- Dockerfiles (`apps/api`, `apps/web`), `.dockerignore`, `docker-compose.yml` and the CI jobs (verify, database, e2e, containers) added.
- `docs/RUNBOOK.md`, `docs/SECURITY.md` and `docs/REQUIREMENTS_MATRIX.md` added for deployment, security and final audit.

