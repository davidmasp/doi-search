# Agent Notes

## Project

DOI Search (plugin ID `doi-search`, formerly Genes / `obsidian-genes`) is an Obsidian plugin for paper-note generation from selected DOI, DOI list, URL, arXiv, and bioRxiv identifiers. The gene lookup commands moved to the separate Gene Search plugin (`davidmasp/gene-search`, local checkout `~/code/gene-search`); do not add gene features here.

Core source files live at the repository root:

- `main.ts`: plugin commands and Obsidian integration
- `utils.ts`: provider/API helpers
- `templates.ts`: article-note template fallback
- `progress.ts`: progress notice for `DOI list search`
- `manifest.json`: Obsidian plugin metadata

## Development

- Install dependencies with `npm install`.
- Build with `npm run build`.
- Use `npm run dev` for watch mode.
- Use `just localbuild` to build and copy the plugin into `${VAULT}/.obsidian/plugins/doi-search/` (`VAULT` comes from `.env`).

## Documentation

- Project documentation lives in `README.md`.
- Keep the README's "Network requests" section in sync whenever a command adds, removes, or changes a remote request.

## Commits

- Commit only when explicitly told to commit.
- When committing, include yourself as a co-author with a `Co-authored-by:` trailer.
- For Codex, use `Co-authored-by: Codex <codex@openai.com>`.
