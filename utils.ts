import { requestUrl } from 'obsidian';

const DOI_PATTERN = /10\.\d{4,9}\/[-._;()/:A-Z0-9]+/i;
const DOI_META_NAMES = new Set([
    "citation_doi",
    "dc.identifier",
    "dc.identifier.doi",
    "prism.doi",
    "doi"
]);

function cleanDoiValue(value: string): string | null {
    const match = value
        .trim()
        .replace(/^doi:\s*/i, "")
        .replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "")
        .replace(/^urn:doi:/i, "")
        .match(DOI_PATTERN);

    if (!match) {
        return null;
    }

    let doi = match[0].replace(/[<>"'\s]+$/g, "").replace(/[.,;:]+$/g, "");

    while (doi.endsWith(")") && (doi.match(/\(/g) || []).length < (doi.match(/\)/g) || []).length) {
        doi = doi.slice(0, -1);
    }

    return doi;
}

export function extractDoiFromHtml(html: string): string | null {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const metaTags = Array.from(doc.querySelectorAll("meta"));

    for (const tag of metaTags) {
        const name = (tag.getAttribute("name") || tag.getAttribute("property") || "").toLowerCase();
        if (!DOI_META_NAMES.has(name)) {
            continue;
        }

        const content = tag.getAttribute("content");
        if (!content) {
            continue;
        }

        const doi = cleanDoiValue(content);
        if (doi) {
            return doi;
        }
    }

    return cleanDoiValue(html);
}

export async function extractDoiFromUrl(url: string): Promise<string | null> {
    const response = await requestUrl({
        url,
        headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"
        }
    });

    return extractDoiFromHtml(response.text);
}

// Response types cover only the fields this plugin reads. They describe JSON
// from remote APIs, so most fields are optional or nullable and the code keeps
// its fallbacks for missing values. Each response is typed once, where it
// leaves requestUrl (whose `json` is `any`), without runtime validation, so
// malformed responses fail the same way they did before these types existed.

export interface EuropePmcAuthor {
    lastName?: string | null;
}

export interface EuropePmcFullTextUrl {
    site?: string | null;
    documentStyle?: string | null;
    url?: string | null;
}

export interface EuropePmcResult {
    title?: string | null;
    authorString?: string | null;
    abstractText?: string | null;
    doi?: string | null;
    pubYear?: string | null;
    authorList?: { author?: EuropePmcAuthor[] | null } | null;
    journalInfo?: { journal?: { title?: string | null } | null } | null;
    bookOrReportDetails?: { publisher?: string | null } | null;
    fullTextUrlList?: { fullTextUrl?: EuropePmcFullTextUrl[] | null } | null;
}

// Europe PMC always returns hitCount and resultList for a search, even when
// nothing matches.
export interface EuropePmcSearchResponse {
    hitCount: number;
    resultList: { result: EuropePmcResult[] };
}

export interface CrossrefAuthor {
    family?: string | null;
    given?: string | null;
    name?: string | null;
    sequence?: string | null;
}

interface CrossrefDate {
    "date-parts"?: Array<Array<number | null> | null> | null;
}

export interface CrossrefWork {
    DOI?: string | null;
    author?: Array<CrossrefAuthor | null> | null;
    "container-title"?: string[] | null;
    "short-container-title"?: string[] | null;
    publisher?: string | null;
    issued?: CrossrefDate | null;
    published?: CrossrefDate | null;
    "published-print"?: CrossrefDate | null;
    resource?: { primary?: { URL?: string | null } | null } | null;
    title?: string[] | null;
    abstract?: string | null;
}

interface CrossrefWorkResponse {
    message?: CrossrefWork | null;
}

export interface BiorxivPaper {
    title?: string | null;
    abstract?: string | null;
    authors?: string | null;
    doi?: string | null;
    date?: string | null;
}

export interface BiorxivDetailsResponse {
    collection?: BiorxivPaper[] | null;
}

export interface ArxivPaper {
    title: string;
    summary: string;
    authors: string;
    year: string;
    id: string;
}

export interface PaperMetadata {
    masterLink: string;
    linkChain: string;
    journal: string;
    title: string;
    authors: string;
    abstract: string;
    doi: string;
    firstAuthorLastname: string;
    year: string;
    source: string;
}

// Journal names that replace the generic normalization below for specific raw
// provider titles. Titles are compared ignoring case and whitespace, so adding
// an override is a one-line [raw title, journal name] entry.
const JOURNAL_NAME_OVERRIDES: Array<[rawTitle: string, journalName: string]> = [
    // Europe PMC returns the NLM catalog title for Science.
    ["Science (New York, N.Y.)", "Science"]
];

function journalTitleKey(value: string): string {
    return value.replace(/\s+/g, "").toLowerCase();
}

function normalizeJournalName(value: string): string {
    const key = journalTitleKey(value);
    for (const [rawTitle, journalName] of JOURNAL_NAME_OVERRIDES) {
        if (journalTitleKey(rawTitle) === key) {
            return journalName;
        }
    }

    return value
        .split(" ")
        .map((word: string) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
        .join("");
}

export function extractPaperInfo(result: EuropePmcResult): [string, string, string] {
    const firstAuthor: EuropePmcAuthor = result.authorList?.author?.[0] || {};
    let firstAuthorLastname = firstAuthor.lastName || "";
    if (!firstAuthorLastname) {
        firstAuthorLastname = (result.authorString || "").split(",")[0].split(" ").pop() || "";
    }

    let journal = result.journalInfo?.journal?.title || "";
    if (!journal) {
        journal = result.bookOrReportDetails?.publisher || "";
    }

    const year = result.pubYear || "";

    return [firstAuthorLastname, normalizeJournalName(journal), year];
}

// Europe PMC can omit fullTextUrlList. The note links have always required it,
// so a result without it still throws a TypeError here, and List search still
// reports that DOI as failed. Only the error message differs from the one the
// JavaScript engine used to raise.
function getFullTextUrls(result: EuropePmcResult): EuropePmcFullTextUrl[] {
    const fullTextUrls = result.fullTextUrlList?.fullTextUrl;
    if (!fullTextUrls) {
        throw new TypeError("Europe PMC result has no full-text URL list");
    }
    return fullTextUrls;
}

export function generateLinkChain(result: EuropePmcResult): string {
    const linksArr = getFullTextUrls(result).map((i) =>
        `[${i.site} ${i.documentStyle}](${i.url})`
    );
    return linksArr.join(" | ");
}

export function generateMasterLink(result: EuropePmcResult): string {
    const firstUrl = getFullTextUrls(result)[0];
    if (!firstUrl) {
        return "";
    }
    return `${firstUrl.url}`;
}

export function parseArxivXML(xml: string): ArxivPaper | null {
    const parser = new DOMParser();
    const xmlDoc = parser.parseFromString(xml, "text/xml");

    const entry = xmlDoc.querySelector("entry");
    if (!entry) {
        return null;
    }

    const title = entry.querySelector("title")?.textContent || "";
    const summary = entry.querySelector("summary")?.textContent || "";
    const authors = Array.from(entry.querySelectorAll("author")).map(author => author.querySelector("name")?.textContent || "").join(", ");
    const published = entry.querySelector("published")?.textContent || "";
    const year = new Date(published).getFullYear().toString();
    const id = entry.querySelector("id")?.textContent || "";

    return {
        title,
        summary,
        authors,
        year,
        id
    };
}

export function buildEuropePmcMetadata(result: EuropePmcResult, fallbackDoi: string): PaperMetadata {
    const [firstAuthorLastname, journal, year] = extractPaperInfo(result);

    return {
        masterLink: generateMasterLink(result),
        linkChain: generateLinkChain(result),
        journal,
        title: result.title || "",
        authors: result.authorString || "",
        abstract: result.abstractText || "",
        doi: result.doi || fallbackDoi,
        firstAuthorLastname,
        year,
        source: "Europe PMC"
    };
}

function decodeEntities(value: string): string {
    return value
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&");
}

function stripMarkup(value: string): string {
    return decodeEntities(value.replace(/<[^>]*>/g, " "))
        .replace(/\s+/g, " ")
        .trim();
}

function formatCrossrefAuthor(author: CrossrefAuthor | null): string {
    const family = (author?.family || author?.name || "").trim();
    const given = (author?.given || "").trim();

    if (!family) {
        return "";
    }

    if (!given) {
        return family;
    }

    const initials = given
        .split(/[\s.-]+/)
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase())
        .join("");

    return `${family} ${initials}`.trim();
}

// Returns null when bioRxiv cannot give a usable answer: a network failure, an
// HTTP error, or a body that is empty or not JSON (during outages the API can
// send an empty body even with status 200). A DOI that bioRxiv does not know
// still returns a response, with an empty collection.
export async function fetchBiorxivDetails(doi: string): Promise<BiorxivDetailsResponse | null> {
    try {
        const response = await requestUrl({
            url: `https://api.biorxiv.org/details/biorxiv/${doi}/na/json`,
            throw: false
        });

        if (response.status >= 400) {
            console.warn(`bioRxiv lookup failed for DOI "${doi}": HTTP ${response.status}`);
            return null;
        }

        // The json getter parses on access and throws on an empty or invalid body.
        return (response.json as BiorxivDetailsResponse | null) ?? null;
    } catch (error) {
        console.warn(`bioRxiv lookup failed for DOI "${doi}":`, error);
        return null;
    }
}

// Crossref registers DOIs at publication time, so it can resolve very recent
// articles (e.g. new Cell/Elsevier issues) that Europe PMC has not indexed yet.
export async function fetchCrossrefWork(doi: string): Promise<CrossrefWork | null> {
    try {
        const response = await requestUrl({
            url: `https://api.crossref.org/works/${encodeURIComponent(doi)}`,
            headers: {
                "Accept": "application/json"
            }
        });

        const body = response.json as CrossrefWorkResponse | null | undefined;
        const message = body?.message;
        if (message && message.DOI) {
            return message;
        }

        return null;
    } catch (error) {
        console.warn(`Crossref lookup failed for DOI "${doi}":`, error);
        return null;
    }
}

export function buildCrossrefMetadata(message: CrossrefWork, fallbackDoi: string): PaperMetadata {
    const authors = Array.isArray(message.author) ? message.author : [];
    const firstAuthor: CrossrefAuthor = authors.find((author) => author?.sequence === "first") || authors[0] || {};

    const journal =
        message["container-title"]?.[0] ||
        message["short-container-title"]?.[0] ||
        message.publisher ||
        "";

    const dateParts =
        message.issued?.["date-parts"]?.[0] ||
        message.published?.["date-parts"]?.[0] ||
        message["published-print"]?.["date-parts"]?.[0] ||
        [];
    const year = dateParts[0] ? String(dateParts[0]) : "";

    const doi = message.DOI || fallbackDoi;
    const doiUrl = `https://doi.org/${doi}`;
    const publisherUrl = message.resource?.primary?.URL || "";

    // Crossref has no equivalent of Europe PMC's fullTextUrlList; build a
    // smaller link chain from the canonical DOI and the publisher landing page.
    const links = [`[DOI](${doiUrl})`];
    if (publisherUrl && publisherUrl !== doiUrl) {
        links.push(`[Publisher](${publisherUrl})`);
    }

    return {
        masterLink: doiUrl,
        linkChain: links.join(" | "),
        journal: normalizeJournalName(journal),
        title: stripMarkup(message.title?.[0] || ""),
        authors: authors.map(formatCrossrefAuthor).filter(Boolean).join(", "),
        abstract: stripMarkup(message.abstract || ""),
        doi,
        firstAuthorLastname: firstAuthor.family || firstAuthor.name || "",
        year,
        source: "Crossref"
    };
}
