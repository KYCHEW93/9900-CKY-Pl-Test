# Changelog

All notable changes to the Plan web app are recorded here.
Format based on [Keep a Changelog](https://keepachangelog.com/). Versions use `MAJOR.MINOR.PATCH`.

> Changes made before v2.0.0 were not tracked in this file.

## [2.0.3] - 2026-12-17

### Changed
- Edge function (`index.ts`, deployed in Supabase as `resolve-link`): location search now falls back to the
  other OpenStreetMap service (Photon <-> Nominatim) when the first one fails, and the error message lists
  what each service answered (e.g. `photon: The search service answered 403; nominatim: ...`).
- Edge function: the contact email in the User-Agent can now be set with the Supabase secret `CONTACT_EMAIL`
  instead of editing the code. Nominatim may refuse requests that carry the placeholder address.
- Version label updated to `v2.0.3`. **The edge function must be re-deployed in Supabase for this to take effect.**

## [2.0.2] - 2026-12-16

### Fixed
- The "Back to top" button was hidden behind the Netlify badge on mobile.
  It now sits one button height (44px) higher: bottom offset 16px -> 60px.

### Changed
- Version label updated to `v2.0.2`.

## [2.0.1] - 2026-12-15

### Changed
- Header logo (next to the "Plan" title) enlarged so its detail is easier to see:
  96px on desktop, 64px on phones (up to 560px wide), 52px on small phones (up to 380px wide).
  Corner rounding and spacing to the title adjusted to match.
- Version label under the tab box updated from `v2.0` to `v2.0.1`.

### Added
- This changelog (`CHANGELOG.md`).

## [2.0.0] - 2026-12-15

### Added
- Version label ("v2.0") shown centered below the Itinerary / Map / Planner / Locations tab box.
  Hidden in the view-only shared mode, like the tabs.
- Icons for the live day information on the Itinerary and Planner tabs:
  sunrise, sunset, season, temperature, humidity and rain (chance and amount).
- Dynamic season icon that follows the season calculated for each day
  (Southern Hemisphere flip included):
  Spring = seedling, Summer = sun, Autumn = leaf, Winter = snowflake, Tropical = palm tree.
  Hovering the season shows its name.

### Changed
- Sunrise and sunset are now two separate items (previously one combined line) so each has its own icon.
- Header logo enlarged from 34px to 60px on desktop (superseded by 2.0.1).

## How to add an entry
Add a new `## [x.y.z] - YYYY-MM-DD` section at the top, under the intro, with any of:
`### Added`, `### Changed`, `### Fixed`, `### Removed`. Then update the `<small class="ver">` label in `index.html`.
