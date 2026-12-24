
import { TFile, App, Editor, Modal, Notice, Plugin, PluginSettingTab, normalizePath, requestUrl } from 'obsidian';
import type { SettingDefinitionItem } from 'obsidian';
import { extractDoiFromUrl, buildEuropePmcMetadata, buildCrossrefMetadata, fetchBiorxivDetails, fetchCrossrefWork, parseArxivXML } from './utils';
import type { EuropePmcSearchResponse, PaperMetadata } from './utils';
import { generateArticleTemplate } from './templates';
import { DoiListProgress } from './progress';

interface DoiSearchSettings {
	newFilesFolder: string;
	templatePath: string;
}

const DEFAULT_SETTINGS: DoiSearchSettings = {
	newFilesFolder: 'articles',
	templatePath: 'templates/article-template.md'
}

function sanitizeFileNameSegment(value: string): string {
	return value
		// C0 control characters (U+0000 to U+001F) only; DEL and C1 (U+007F to U+009F) are kept.
		.replace(/(?![\u007f-\u009f])\p{Cc}/gu, ' ')
		.replace(/[\\/:]/g, ' ')
		.replace(/\s+/g, ' ')
		.replace(/^\.+/, '')
		.replace(/\.+$/, '')
		.trim();
}

export default class DoiSearchPlugin extends Plugin {
	settings: DoiSearchSettings;

	async onload() {
		await this.loadSettings();

		this.addCommand({
			id: 'retrieve-doi-info',
			name: 'Search',
			editorCallback: async (editor: Editor) => {
				const selection = editor.getSelection();
				await this.createArticleFromDoi(selection, editor);
			}
		});

		this.addCommand({
			id: 'retrieve-doi-list-info',
			name: 'List search',
			editorCallback: async (editor: Editor) => {
				const selection = editor.getSelection();
				await this.createEuropePmcArticlesFromDoiList(selection, editor);
			}
		});

		this.addCommand({
			id: 'retrieve-url-doi-info',
			name: 'URL search',
			editorCallback: async (editor: Editor) => {
				const selection = editor.getSelection().trim();

				try {
					const doi = await extractDoiFromUrl(selection);
					if (!doi) {
						new ErrorNoDoiInUrl(this.app).open();
						return;
					}

					await this.createArticleFromDoi(doi, editor);
				} catch (error) {
					const errorMessage = error instanceof Error ? error.message : String(error);
					new ErrorDoiExtraction(this.app, errorMessage).open();
					console.error(`Failed to extract DOI from URL: ${errorMessage}`);
				}
			}
		});

		this.addCommand({
			id: 'retrieve-arxiv-info',
			name: 'Arxiv search',
			editorCallback: async (editor: Editor) => {
				const selection = editor.getSelection();

				const query_url = `https://export.arxiv.org/api/query?id_list=${selection}`;
				const response = await requestUrl({ url: query_url });
				const data = response.text;

				const paperInfo = parseArxivXML(data);

				if (!paperInfo) {
					new ErrorNoPaperArxiv(this.app).open();
					return;
				}

				const { title, summary, authors, year, id } = paperInfo;

				const articleTxt = await generateArticleTemplate(
					this.app.vault,
					this.settings.templatePath,
				 	id,
					`[Arxiv](${id})`,
					"Arxiv",
					title,
					authors,
					summary
				)

				const folder = normalizePath(this.settings.newFilesFolder);
				const rawSlug = `${authors.split(",")[0]} Arxiv ${year}`;
				const slug = sanitizeFileNameSegment(rawSlug);
				if (!slug) {
					new ErrorInvalidArticleName(this.app, rawSlug).open();
					return;
				}
				const fileName = `${slug}.md`;
				const filePath = folder && folder !== "/" ? `${folder}/${fileName}` : fileName;

				// check if file exists in that specific path
				const vault = this.app.vault;
				const fileExists = await vault.adapter.exists(filePath);
				if (fileExists) {
					new ErrorArticleAlreadyExists(this.app, fileName).open();
					return;
				}

				const all_files: TFile[] = vault.getFiles();
				const vaultFileExists = all_files.some(file => file.basename === slug);
				
				if (vaultFileExists) {
					new ErrorArticleAlreadyExistsInVault(this.app, fileName).open();
					return;
				}

				try {
					if (!(await this.ensureOutputFolder(folder))) return;
					await this.app.vault.create(filePath, articleTxt);
				} catch (error) {
					const errorMessage = error instanceof Error ? error.message : String(error);
					new ErrorArticleCreation(this.app, errorMessage).open();
					console.error(`Failed to create file: ${errorMessage}`);
					return;
				}

				const txtback = `[[${slug}]]`;
				editor.replaceSelection(txtback);
			}
		});

		this.addCommand({
			id: 'retrieve-biorxiv-info',
			name: 'Biorxiv search',
			editorCallback: async (editor: Editor) => {
				const selection = editor.getSelection().trim();

				const data = await fetchBiorxivDetails(selection);
				if (!data) {
					new Notice('bioRxiv API is unavailable. Trying Europe PMC and Crossref instead.');
					try {
						await this.createArticleFromDoi(selection, editor);
					} catch (error) {
						const errorMessage = error instanceof Error ? error.message : String(error);
						new Notice(`Could not look up this DOI in Europe PMC or Crossref: ${errorMessage}`);
						console.error(`bioRxiv fallback failed for DOI "${selection}":`, error);
					}
					return;
				}

				if (!data.collection || data.collection.length === 0) {
					new ErrorNoPaperBiorxiv(this.app).open();
					return;
				}

				const paper = data.collection[0];
				const title = paper.title || "";
				const abstract = (paper.abstract || "").replace(/\n\n/g, " ");
				const authors = paper.authors || "";
				const doi = paper.doi || selection;
				const date = paper.date || "";
				const year = date.split("-")[0];

				const doiUrl = `https://doi.org/${doi}`;
				const masterLink = doiUrl;
				const linkChain = `[Biorxiv](https://www.biorxiv.org/content/${doi})`;

				const articleTxt = await generateArticleTemplate(
					this.app.vault,
					this.settings.templatePath,
					masterLink,
					linkChain,
					"Biorxiv",
					title,
					authors,
					abstract,
					doi
				)

				const folder = normalizePath(this.settings.newFilesFolder);
				// Get first author's last name (authors are semicolon separated)
				const firstAuthor = authors.split(";")[0].split(",")[0].trim();
				const rawSlug = `${firstAuthor} Biorxiv ${year}`;
				const slug = sanitizeFileNameSegment(rawSlug);
				if (!slug) {
					new ErrorInvalidArticleName(this.app, rawSlug).open();
					return;
				}
				const fileName = `${slug}.md`;
				const filePath = folder && folder !== "/" ? `${folder}/${fileName}` : fileName;

				// check if file exists in that specific path
				const vault = this.app.vault;
				const fileExists = await vault.adapter.exists(filePath);
				if (fileExists) {
					new ErrorArticleAlreadyExists(this.app, fileName).open();
					return;
				}

				const all_files: TFile[] = vault.getFiles();
				const vaultFileExists = all_files.some(file => file.basename === slug);
				
				if (vaultFileExists) {
					new ErrorArticleAlreadyExistsInVault(this.app, fileName).open();
					return;
				}

				try {
					if (!(await this.ensureOutputFolder(folder))) return;
					await this.app.vault.create(filePath, articleTxt);
				} catch (error) {
					const errorMessage = error instanceof Error ? error.message : String(error);
					new ErrorArticleCreation(this.app, errorMessage).open();
					console.error(`Failed to create file: ${errorMessage}`);
					return;
				}

				const txtback = `[[${slug}]]`;
				editor.replaceSelection(txtback);
			}
		});

		this.addSettingTab(new DoiSearchSettingTab(this.app, this));
	}

	private async ensureOutputFolder(folder: string): Promise<boolean> {
		if (!folder || folder === '/') return true;

		const vault = this.app.vault;
		let path = '';
		for (const segment of folder.split('/')) {
			path = path ? `${path}/${segment}` : segment;
			let entry = await vault.adapter.stat(path);
			if (!entry) {
				try {
					await vault.createFolder(path);
					continue;
				} catch (error) {
					// Another command may have created this segment while we waited.
					entry = await vault.adapter.stat(path);
					if (!entry) throw error;
				}
			}
			if (entry.type === 'file') {
				new Notice(`Cannot create article note because "${path}" is a file. Choose a folder in DOI Search settings.`);
				return false;
			}
		}
		return true;
	}

	async createArticleFromDoi(doiInput: string, editor: Editor) {
		const doiQuery = doiInput.trim();
		const query = `DOI:"${doiQuery}"`;

		const base_url = "https://www.ebi.ac.uk/europepmc/webservices/rest/search";
		const params: { [key: string]: string } = {
			query: query,
			resultType: "core",
			cursorMark: "*",
			pageSize: "25",
			format: "json"
		};

		const url = new URL(base_url);
		Object.keys(params).forEach(key => url.searchParams.append(key, params[key]));

		const response = await requestUrl({ url: url.toString() });
		const data = response.json as EuropePmcSearchResponse;

		if (data.hitCount > 1) {
			new ErrorUnexpectedEuropePmcHits(this.app, data.hitCount).open();
			return;
		}

		if (data.hitCount === 1) {
			const result = data.resultList.result[0];
			await this.writeArticleNote(buildEuropePmcMetadata(result, doiQuery), editor);
			return;
		}

		// Europe PMC has not indexed this DOI yet (common for very recent articles).
		// Fall back to Crossref, which registers DOIs at publication time.
		const crossrefMessage = await fetchCrossrefWork(doiQuery);
		if (!crossrefMessage) {
			new ErrorNoPaperEuropePmc(this.app).open();
			return;
		}

		const metadata = buildCrossrefMetadata(crossrefMessage, doiQuery);
		if (!metadata.abstract) {
			new Notice('Note created from Crossref: no abstract available for this DOI.');
		}
		await this.writeArticleNote(metadata, editor);
	}

	async writeArticleNote(metadata: PaperMetadata, editor: Editor) {
		const articleTxt = await generateArticleTemplate(
			this.app.vault,
			this.settings.templatePath,
			metadata.masterLink,
			metadata.linkChain,
			metadata.journal,
			metadata.title,
			metadata.authors,
			metadata.abstract,
			metadata.doi
		)

		const folder = normalizePath(this.settings.newFilesFolder);
		const rawSlug = `${metadata.firstAuthorLastname} ${metadata.journal} ${metadata.year}`;
		const slug = sanitizeFileNameSegment(rawSlug);
		if (!slug) {
			new ErrorInvalidArticleName(this.app, rawSlug).open();
			return;
		}
		const fileName = `${slug}.md`;
		const filePath = folder && folder !== "/" ? `${folder}/${fileName}` : fileName;

		// check if file exists in that specific path
		const vault = this.app.vault;
		const fileExists = await vault.adapter.exists(filePath);
		if (fileExists) {
			new ErrorArticleAlreadyExists(this.app, fileName).open();
			return;
		}

		const all_files: TFile[] = vault.getFiles();
		const vaultFileExists = all_files.some(file => file.basename === slug);
		
		if (vaultFileExists) {
			new ErrorArticleAlreadyExistsInVault(this.app, fileName).open();
			return;
		}

		try {
			if (!(await this.ensureOutputFolder(folder))) return;
			await this.app.vault.create(filePath, articleTxt);
		} catch (error) {
			const errorMessage = error instanceof Error ? error.message : String(error);
			new ErrorArticleCreation(this.app, errorMessage).open();
			console.error(`Failed to create file: ${errorMessage}`);
			return;
		}

		const txtback = `[[${slug}]]`;
		editor.replaceSelection(txtback);
	}

	async createEuropePmcArticlesFromDoiList(doiInput: string, editor: Editor) {
		const seen = new Set<string>();
		const dois = doiInput
			.split(/\r?\n/)
			.map((line) => line.trim())
			.filter((doi) => {
				if (!doi || seen.has(doi)) {
					return false;
				}

				seen.add(doi);
				return true;
			});

		if (dois.length === 0) {
			new Notice('Select one DOI per line before running List search.');
			return;
		}

		const links: string[] = [];
		// Shown before the first lookup and always finished, so it can never be
		// left reporting a DOI as processing.
		const progress = new DoiListProgress(dois);

		try {
			for (const [index, doi] of dois.entries()) {
				progress.markProcessing(index);

				let replacement: string | null = null;
				const captureEditor = {
					replaceSelection: (text: string) => {
						replacement = text;
					}
				} as Editor;

				try {
					await this.createArticleFromDoi(doi, captureEditor);
				} catch (error) {
					// requestUrl throws on HTTP errors (such as a Europe PMC 503) and on
					// network failures. Report this DOI and continue with the rest.
					console.error(`DOI list search: could not process DOI "${doi}".`, error);
					progress.markFailed(index, error);
					continue;
				}

				if (replacement) {
					links.push(replacement);
					progress.markCreated(index);
				} else {
					progress.markNotCreated(index);
				}
			}
		} finally {
			progress.finish();
		}

		if (links.length === 0) {
			new Notice('No article notes were created from the selected DOI list.');
			return;
		}

		editor.replaceSelection(links.join('\n'));
	}

	async loadSettings() {
		// Keep only DOI Search's own keys. A data.json copied from the old
		// obsidian-genes plugin also holds gene-only keys, which are dropped here
		// and disappear from disk on the next save.
		// loadData() returns whatever data.json holds; read it as possibly
		// partial settings and fall back to the defaults key by key.
		const saved = ((await this.loadData()) ?? {}) as Partial<DoiSearchSettings>;
		this.settings = {
			newFilesFolder: saved.newFilesFolder ?? DEFAULT_SETTINGS.newFilesFolder,
			templatePath: saved.templatePath ?? DEFAULT_SETTINGS.templatePath
		};
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}
}

class ErrorNoPaperEuropePmc extends Modal {
	constructor(app: App) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.setText('🔎 No paper found for this DOI in Europe PMC.');
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class ErrorUnexpectedEuropePmcHits extends Modal {
	hitCount: number;

	constructor(app: App, hitCount: number) {
		super(app);
		this.hitCount = hitCount;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.setText(`⚠️ Expected 1 paper, but got ${this.hitCount}.`);
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class ErrorNoDoiInUrl extends Modal {
	constructor(app: App) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.setText('No DOI found in the selected URL.');
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class ErrorDoiExtraction extends Modal {
	errorMessage: string;

	constructor(app: App, errorMessage: string) {
		super(app);
		this.errorMessage = errorMessage;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.setText(`Failed to extract a DOI from the selected URL.\n${this.errorMessage}`);
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class ErrorArticleAlreadyExists extends Modal {
	fileName: string;

	constructor(app: App, fileName: string) {
		super(app);
		this.fileName = fileName;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.setText(`📄 Article already exists: ${this.fileName}`);
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class ErrorArticleAlreadyExistsInVault extends Modal {
	fileName: string;

	constructor(app: App, fileName: string) {
		super(app);
		this.fileName = fileName;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.setText(`📄 Article already exists in vault: ${this.fileName}`);
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class ErrorArticleCreation extends Modal {
	errorMessage: string;

	constructor(app: App, errorMessage: string) {
		super(app);
		this.errorMessage = errorMessage;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.setText(`⚠️ Failed to create the article file.\n${this.errorMessage}`);
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class ErrorInvalidArticleName extends Modal {
	rawName: string;

	constructor(app: App, rawName: string) {
		super(app);
		this.rawName = rawName;
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.setText(`⚠️ Could not create a valid file name from: ${this.rawName}`);
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class ErrorNoPaperArxiv extends Modal {
	constructor(app: App) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.setText('🔎 No paper found for this arXiv ID.');
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class ErrorNoPaperBiorxiv extends Modal {
	constructor(app: App) {
		super(app);
	}

	onOpen() {
		const { contentEl } = this;
		contentEl.setText('🔎 No paper found for this DOI in bioRxiv.');
	}

	onClose() {
		const { contentEl } = this;
		contentEl.empty();
	}
}

class DoiSearchSettingTab extends PluginSettingTab {
	plugin: DoiSearchPlugin;

	constructor(app: App, plugin: DoiSearchPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	// Declarative settings (Obsidian 1.13.0+), indexed by Obsidian's settings
	// search. Each control's key is a property of this.plugin.settings; the
	// default PluginSettingTab read/write path updates it and calls saveData()
	// on every change. display() is not implemented: Obsidian skips it when this
	// returns definitions, and minAppVersion (1.16.1) is above 1.13.0.
	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				name: 'New files',
				desc: 'Path to create new article files',
				control: { type: 'text', key: 'newFilesFolder', placeholder: 'articles' }
			},
			{
				name: 'Template file path',
				desc: 'Path to the template file in your vault (e.g., templates/article-template.md)',
				control: { type: 'text', key: 'templatePath', placeholder: 'templates/article-template.md' }
			}
		];
	}
}
