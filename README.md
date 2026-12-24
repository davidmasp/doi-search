# DOI Search

Opinionated Obsidian plugin that creates paper notes from selected identifiers: DOIs, DOI lists, publisher URLs, arXiv IDs, and bioRxiv DOIs. 📄

Current version: `1.3.1`

Requires Obsidian `1.16.1` or later on desktop. Mobile is not supported.

> DOI Search was previously called **Genes** (plugin ID `obsidian-genes`). The gene lookup commands now live in the separate [Gene Search](https://github.com/davidmasp/gene-search) plugin. If you used the old plugin, see [Migrating from the Genes plugin](#migrating-from-the-genes-plugin).

## What it does

The plugin provides 5 editor commands:

1. `Search`
Looks up the selected DOI in Europe PMC, builds a paper note from a template, creates a new file, and replaces the selected DOI with a wiki-link to the created note. If Europe PMC has no record yet (common for very recently published articles), the lookup falls back to Crossref.

2. `List search`
Processes a selected newline-separated DOI list through the same workflow as `Search` (including the Crossref fallback), then replaces the original list with the created wiki-links. While it runs, a progress notice shows the overall count and marks each DOI as waiting, processing, created, not created, or failed (with a short reason). It ends with a summary, which stays until clicked if any DOI was not created. Clicking the progress notice hides it without stopping the search, and a DOI that fails (for example, on a temporary Europe PMC error) does not stop the rest of the list.

3. `URL search`
Fetches the selected URL, extracts a DOI from publisher metadata or page text, then runs the same workflow as `Search` (including the Crossref fallback).

4. `Arxiv search`
Looks up the selected arXiv ID via arXiv API, builds a paper note from a template, creates a new file, and replaces the selected ID with a wiki-link.

5. `Biorxiv search`
Looks up the selected DOI via bioRxiv API, builds a paper note from a template, creates a new file, and replaces the selected DOI with a wiki-link. If the bioRxiv API is unavailable, it says so and uses the same Europe PMC and Crossref lookup as `Search`.

## Settings

The plugin adds a settings tab with:

- `New files`: folder where article notes are created (default: `articles`)
- `Template file path`: vault path to the article template (default: `templates/article-template.md`)

Article commands create the output folder and any missing parent folders on first use. Leave `New files` empty or enter `/` to save notes at the vault root.

## Template placeholders

When creating article files, the plugin reads `Template file path` and replaces these placeholders:

- `{{link}}`
- `{{link_chain}}`
- `{{journal}}`
- `{{title}}`
- `{{authors}}`
- `{{abstract}}`
- `{{doi}}`
- `{{date_added}}` (YYYY-MM-DD)

If the template file does not exist or cannot be read, it falls back to a built-in template.

## File naming behavior

Created article files are named from provider-specific slugs:

- DOI (Europe PMC or Crossref): `<FirstAuthorLastName> <JournalName> <Year>.md`
- arXiv: `<FirstAuthor> Arxiv <Year>.md`
- bioRxiv: `<FirstAuthorLastName> Biorxiv <Year>.md`

The plugin checks for duplicates both by target path and by basename across the vault before creating a new note.

## Network requests

Every command needs network access. A command sends only the selected text (or the DOI extracted from it) to the services listed below. Note contents, templates, and other vault data are never sent. Templates are read and notes are written locally. The plugin has no telemetry and makes no requests until you run a command.

| Command | What leaves your vault | Where it goes |
| --- | --- | --- |
| `Search` | The selected DOI | [Europe PMC](https://europepmc.org) REST search (`www.ebi.ac.uk/europepmc/webservices/rest/search`). If Europe PMC has no record, the same DOI is sent to the [Crossref](https://www.crossref.org) REST API (`api.crossref.org/works/<doi>`). |
| `List search` | Each DOI in the selected list, one request at a time | Same as `Search`: Europe PMC first, then Crossref for any DOI Europe PMC has no record of. |
| `URL search` | The selected URL | The plugin first requests the URL directly from its own host (for example, the publisher's site), using a browser-like `User-Agent`, and extracts the DOI from the page locally. The extracted DOI then goes to Europe PMC and, if needed, Crossref, as in `Search`. |
| `Arxiv search` | The selected arXiv ID | [arXiv API](https://info.arxiv.org/help/api/index.html) (`export.arxiv.org/api/query`). |
| `Biorxiv search` | The selected DOI | [bioRxiv API](https://api.biorxiv.org) (`api.biorxiv.org/details/biorxiv/<doi>`), via Obsidian's HTTP API. If the bioRxiv API is unavailable (a failed request, or an empty or invalid response), the same DOI goes to Europe PMC and, if needed, Crossref, as in `Search`. |

Links in created notes, such as `doi.org` and the full-text links returned by Europe PMC, are only opened if you click them.

## Migrating from the Genes plugin

The plugin ID changed from `obsidian-genes` to `doi-search`. Obsidian treats this as a different plugin: it gets its own folder, its own settings file, and its own hotkey entries. Command IDs did not change, so carrying settings and hotkeys over is a copy-and-rename.

1. **Install DOI Search** into `<vault>/.obsidian/plugins/doi-search/` (for local builds, run `just localbuild`).
2. **Carry over your paper-note settings.** Copy `<vault>/.obsidian/plugins/obsidian-genes/data.json` to `<vault>/.obsidian/plugins/doi-search/data.json`, or set `New files` and `Template file path` again in DOI Search's settings. DOI Search reads only `newFilesFolder` and `templatePath`. The copied gene keys (`hsNumber`, `geneTemplatePath`) are ignored and removed the next time DOI Search saves its settings.
3. **Reapply custom hotkeys.** Custom hotkeys are stored in `<vault>/.obsidian/hotkeys.json` under the plugin ID. Rebind them in **Settings → Hotkeys**, or rename the keys in that file while Obsidian is closed:

   | Old key | New key |
   | --- | --- |
   | `obsidian-genes:retrieve-doi-info` | `doi-search:retrieve-doi-info` |
   | `obsidian-genes:retrieve-doi-list-info` | `doi-search:retrieve-doi-list-info` |
   | `obsidian-genes:retrieve-url-doi-info` | `doi-search:retrieve-url-doi-info` |
   | `obsidian-genes:retrieve-arxiv-info` | `doi-search:retrieve-arxiv-info` |
   | `obsidian-genes:retrieve-biorxiv-info` | `doi-search:retrieve-biorxiv-info` |

4. **Keep the gene commands, if you use them.** Install [Gene Search](https://github.com/davidmasp/gene-search) (plugin ID `gene-search`) and follow its README to carry over `hsNumber`, `geneTemplatePath`, and the `selection-search-genes` / `fill-gene-card` hotkeys.
5. **Disable and remove the old plugin** (Settings → Community plugins), then delete `<vault>/.obsidian/plugins/obsidian-genes/` once you have copied what you need.

DOI Search and Gene Search can be enabled in the same vault. They use different plugin IDs, folders, settings files, and command IDs.

In the command palette, commands now appear as `DOI Search: …` instead of `Genes: …`.

## Development

Install dependencies:

```bash
npm install
```

Build:

```bash
npm run build
```

Watch mode:

```bash
npm run dev
```

Build and copy into the local vault set by `VAULT` in `.env` (installs to `${VAULT}/.obsidian/plugins/doi-search/`):

```bash
just localbuild
```

## Notes

- DOI lookups prefer Europe PMC and fall back to Crossref when Europe PMC has not indexed the DOI yet. Crossref often has no abstract for Cell/Elsevier articles, so the note's abstract can be empty on the fallback path, and its link chain is shorter than Europe PMC's.
- This plugin is intentionally tailored for a specific research workflow, not a general-purpose literature manager. 🔬

## Contributing

DOI Search does not accept outside contributions, but you are welcome to fork it. See [Contributing](CONTRIBUTING.md) for details.

## License

DOI Search is licensed under the [MIT License](LICENSE).
Material from the Obsidian Sample Plugin is covered by the terms in
[Third-party notices](THIRD_PARTY_NOTICES.md).
