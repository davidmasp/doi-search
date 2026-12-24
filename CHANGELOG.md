# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.3.2] - 2026-12-24
### Added
- `CONTRIBUTING.md`, stating that outside contributions (including pull requests) are not accepted for now and that forks are welcome, with what the licenses ask of a shared fork. The README links to it, and its License section now says DOI Search is licensed under the MIT License.

### Changed
- The `New files` and `Template file path` settings now appear in Obsidian's settings search. The settings tab uses Obsidian's declarative settings API; names, descriptions, defaults and stored values are unchanged.
- `Biorxiv search` now falls back to the same Europe PMC and Crossref lookup as `Search` when the bioRxiv API is unavailable, and shows a notice when it does.

### Fixed
- `Biorxiv search` no longer fails with an uncaught `Unexpected end of JSON input` error when the bioRxiv API returns an error or an empty response.
- `Biorxiv search` now ignores spaces and line breaks around the selected DOI.

## [1.3.1] - 2026-12-22
### Changed
- Renamed three commands so they no longer repeat the plugin name, which Obsidian already shows in the command palette: `DOI search` is now `Search`, `DOI list search` is now `List search`, and `URL DOI search` is now `URL search`. Command IDs are unchanged, so custom hotkeys keep working.
- The plugin is now marked as desktop only (`isDesktopOnly: true`), because it has not been tested on mobile.
- The minimum Obsidian version is now `1.16.1` (was `0.15.0`).

## [1.3.0] - 2026-12-21
### Added
- README "Network requests" section listing what each command sends and to which service.
- Progress notice for `DOI list search` that shows the overall count and each DOI as waiting, processing, created, not created, or failed, then a summary. It works on mobile, and hiding it does not stop the search.

### Changed
- Clarified that DOI Search contributions use the MIT License and preserved the Obsidian Sample Plugin license in the third-party notices.
- Renamed the plugin to **DOI Search**. The manifest ID changed from `obsidian-genes` to `doi-search`, so Obsidian installs it as a new plugin in `.obsidian/plugins/doi-search/`. `just localbuild` now installs there, and the package metadata was updated to match. The README explains how to carry over `data.json` settings and hotkeys from the old ID.
- Settings now load only `newFilesFolder` and `templatePath`. Gene-only keys in a `data.json` copied from the old plugin are ignored and removed on the next save.
- `manifest.json`'s `authorUrl` now points to https://github.com/davidmasp instead of the sample plugin's https://obsidian.md.
- Aligned `package.json`'s version with the manifest (`1.2.0`) so `npm version` bumps from the real plugin version.

### Removed
- `Search selected gene` and `Complete gene card` commands, the `Number of results` and `Gene template file path` settings, the gene-card template, and all Clinical Tables and HGNC requests. These moved to the standalone [Gene Search](https://github.com/davidmasp/gene-search) plugin (`gene-search`).
- Leftover sample-plugin code: the "Genes" ribbon icon and its placeholder notice, the placeholder status bar text, and the five-minute `setInterval` console log.
- Routine debug `console.log` output (note paths and file names, vault file counts, DOIs being processed, and Europe PMC full-text URLs). Actionable errors are still logged with `console.error`/`console.warn` and still shown in a notice or dialog.
- The empty sample-plugin `styles.css`. The plugin ships no CSS.

### Fixed
- Article commands create missing output folders, including nested folders, before writing notes.
- bioRxiv lookups use Obsidian's HTTP API to avoid browser CORS restrictions.
- DOI notes for Science papers now use the journal name `Science` in `{{journal}}`, the fallback template's journal link, and the note filename, instead of `Science(newYork,N.y.)` derived from Europe PMC's `Science (New York, N.Y.)` title.
- `DOI list search` no longer aborts the whole list when one DOI throws (for example, on a Europe PMC HTTP 503 or a network error). That DOI is reported as failed, the remaining DOIs are still processed, and links for the notes that were created are still inserted.

## [1.2.0] - 2026-10-18
### Added
- Crossref fallback for `DOI search`, `DOI list search`, and `URL DOI search` when a DOI is not yet indexed in Europe PMC (for example, recently published Cell/Elsevier articles).
- Shared `PaperMetadata` model that normalizes Europe PMC and Crossref results before note creation.

### Changed
- Refactored DOI article creation into a shared `writeArticleNote` path used by both providers.
- Bumped plugin version to `1.2.0` and added the missing `1.1.0` and new `1.2.0` entries to `versions.json`.

## [1.1.0] - 2026-02-15
### Added
- New article filename sanitization to prevent invalid file path segments before note creation.
- More specific modal errors for Europe PMC no-results and unexpected hit counts, duplicate article conflicts, invalid generated article names, and no-results in arXiv and bioRxiv.

### Changed
- Bumped plugin version to `1.1.0` in `manifest.json`.
- Updated `README.md` with current plugin behavior, commands, settings, and development usage.
- Updated `manifest.json` description text and removed `fundingUrl`.
- Updated `Justfile` `localbuild` recipe to ensure plugin directory exists and copy both `main.js` and `manifest.json`.

### Fixed
- Improved article creation error reporting by surfacing the underlying file creation error message.
