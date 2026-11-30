# VIE Group Content Repository

This repository owns structured website content and uploaded assets for the VIE Group website.

The website implementation stays in `vie-group/vie-group.github.io`. This repository is intended to reduce coupling between site code, editable content, and large uploaded materials.

## Directory Layout

```text
data/
  site.json
  news.json
  team.json
  publications.json
  seminars.json
  activities.json
  activity-details.json

assets/
  team/<person-name>/
    image.*
  seminars/<year>/<seminar-id>/
    image.*
    paper.*
    slides.*
  publications/<year>/<publication-id>/
  activities/<year>/<activity-id>/

archive/
  manifests/
  legacy-media/

schemas/
scripts/
.github/
  ISSUE_TEMPLATE/
  workflows/
docs/
```

## Ownership

- `data/` contains reviewable JSON records.
- `assets/team/` contains portrait images uploaded through team edit workflows.
- `assets/seminars/` contains files uploaded through seminar issue workflows.
- `assets/publications/` contains files uploaded through publication edit workflows.
- `assets/activities/` is reserved for recovered or newly added activity photos.
- `archive/manifests/` stores recovery and migration manifests.
- `archive/legacy-media/` is reserved for later migration of old `media/` assets from the website repository.
- `schemas/` and `scripts/` will hold content validation and migration tools.
- `.github/ISSUE_TEMPLATE/` and `.github/workflows/` own seminar submission/deletion and manual content update flows.

## Path Policy

Content records should prefer repository-relative paths:

```json
"slides": "assets/seminars/2026/example-seminar/slides.pptx"
```

The website repository should resolve these paths through a configurable content base URL. Existing legacy `media/...` references may remain in `vie-group.github.io` until the legacy media migration is completed.

## Current Scope

This repository currently contains:

- current `data/*.json`
- current workflow-localized seminar assets under `assets/seminars/`
- legacy Team records imported into `data/team.json`
- seminar submission, edit, and deletion issue templates
- publication edit issue template
- team edit issue template
- content update workflows for News, Team, Publications, and Seminars
- validation scripts and CI

`vie-group.github.io` is the presentation layer. It consumes this repository at runtime through `content-source.json`.

Historical seminar rows from the recovered legacy `presentation/index.html` were imported into `data/seminars.json`. The import can be rerun from a local checkout:

```bash
npm run import:legacy-presentation
```

Historical publication rows from the recovered legacy `publication/index.html` were imported into `data/publications.json`. The import can be rerun from a local checkout:

```bash
npm run import:legacy-publication
```

Historical team rows and portrait/profile paths from the recovered legacy `team/index.html` were imported into `data/team.json`. The import can be rerun from a local checkout:

```bash
npm run import:legacy-team
```

## Published URLs

GitHub Pages publishes this repository at:

```text
https://vie-group.github.io/vie-group-content/
```

Important public endpoints:

```text
https://vie-group.github.io/vie-group-content/data/seminars.json
https://vie-group.github.io/vie-group-content/data/publications.json
https://vie-group.github.io/vie-group-content/data/team.json
https://vie-group.github.io/vie-group-content/assets/team/
https://vie-group.github.io/vie-group-content/assets/seminars/
https://vie-group.github.io/vie-group-content/rss.xml
```

The website repository does not need a sync commit after content changes.

## Editing One Seminar

Preferred path:

1. Open `https://vie-group.github.io/presentation/?manage=1`.
2. Click `EDIT` on the seminar row to edit, or open `https://vie-group.github.io/edit-seminar/?manage=1` and choose a record.
3. Check the pre-filled metadata and links.
4. Keep an existing URL/path if it should remain unchanged.
5. Clear a URL/path if the field should be removed.
6. On the GitHub issue page, drag a replacement file into the matching attachment section when replacing image, paper, or slides.
7. Submit the issue.

The `seminar-edit` workflow treats the issue as the complete desired final record for that seminar. Keep the `Original Seminar ID` input unchanged to identify the current record. Changing the date updates the stored ID's date prefix, migrates local attachments to `assets/seminars/<new-year>/<new-id>/`, replaces old seminar date tokens in filenames (YYYY-MM-DD, YYYY_MM_DD, YYYYMMDD), and rewrites all material links. The title suffix stays stable when the title is edited. Entire directories owned only by this seminar are moved, including unreferenced files; shared assets are copied so other seminars keep working. Filename or record-ID conflicts fail before any migration.

Previous IDs and asset paths are retained only as lookup aliases for old edit links and Issue retries; migrated files are not duplicated in their old directories. Deletion still verifies the original submission Issue. Reopening an already edited submission cannot recreate or roll back the record. External URLs, legacy `media/` assets in the website repository, document contents, and historical GitHub Issue text are not renamed.

Unlike seminar deletion, editing is not limited to the original submitter. The workflow processes issues opened by recognized `vie-group` organization members, with a repository-admin fallback for organization owners whose private membership is reported by GitHub as `CONTRIBUTOR`.

If GitHub private membership visibility causes false negatives for non-admin organization members, add an `ORG_MEMBERSHIP_TOKEN` repository secret with `read:org` permission so the workflow can verify membership through the organization API.

For failed content issues opened by outside users, a repository owner/admin can force a retry by reopening the issue or by commenting `/force-merge`. The aliases `/force-retry` and `/retry-content` also work. The forced path still runs the normal parser and content validation before creating and merging a PR.

## Editing One Publication

Preferred path:

1. Open `https://vie-group.github.io/publication/?manage=1`.
2. Click `(edit publication...)`, or open `https://vie-group.github.io/edit-publication/?manage=1` and choose a record.
3. Check the pre-filled metadata and links.
4. Keep an existing URL/path if it should remain unchanged.
5. Clear a URL/path if the field should be removed.
6. On the GitHub issue page, drag a replacement file into the matching attachment section when replacing PDF, slide, poster, or code.
7. Submit the issue.

The `publication-edit` workflow treats the issue as the complete desired final record for that publication. `Original Publication ID` remains stable even if year, authors, or title changes. Attachments override matching URL fields and are copied into `assets/publications/<year>/<publication-id>/`.

## Editing Team Members

Preferred path:

1. Open `https://vie-group.github.io/team/?manage=1`.
2. Click `(edit team...)` and choose `Add Person` or `Edit Existing People`; row `[edit]` links open the edit mode directly.
3. Use `Add Person` for new people.
4. Use `Edit Existing People` for single-record update/delete, or select multiple cards and stage a batch status move.
5. Use `Target Group` or `Batch Target Group` as the final status: `faculty`, `current`, or `alumni`.
6. To move current students to alumni, move the selected cards to alumni and fill shared `Year`, `Degree`, and `Destination` values as needed.
7. On the GitHub issue page, drag a replacement portrait into `Image Attachment` when replacing one person's image.
8. Submit the issue.

The `team-edit` workflow updates one team record for normal issues, or multiple team records when the website-generated issue includes `Batch Changes`. Uploaded portraits are copied into `assets/team/<person-name>/`.
