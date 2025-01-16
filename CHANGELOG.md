# Changelog

## Unreleased

- Isolated data and forms between guest and signed-in accounts; late responses from a
  previous account are ignored.
- Health records are saved before the form clears, with retry feedback, duplicate
  submission protection and validation of both blood-pressure values.
- PDF generation loads on demand with pending and error states.
- Incomplete or malformed Supabase settings disable sign-in but keep guest access.
- Updated vulnerable dependencies, with scoped minimatch overrides for the lint tools.
- Added record submission, account isolation and lint-toolchain tests.
- Added the MIT license and third-party notices; replaced the starter SVGs.
- Restored lint and TypeScript validation without weakening their rules.
- Split context providers from reusable hooks; initialized offline authentication
  loading correctly and ignored obsolete health-record sync responses.
- Fixed symptom selection state typing and removed unused declarations/imports.
- Completed Supabase schema metadata while retaining strict query validation.
- Preserved appointment recurrence through service/database mapping and added an
  unapplied migration for existing databases.
- Repaired inconsistent optional-dependency lock entries for clean installation.
- Added typecheck/test commands, four mapping regressions and compile-only query contracts.
