import { Notice } from 'obsidian';

type DoiStatus = 'waiting' | 'processing' | 'created' | 'notCreated' | 'failed';

interface DoiProgressItem {
	doi: string;
	status: DoiStatus;
	/** Short failure reason shown after the status, if any. */
	reason: string;
	/** Date.now() when processing started, for the elapsed-time counter. */
	startedAt: number;
}

const STATUS_MARKERS: Record<DoiStatus, string> = {
	waiting: '⏳',
	processing: '🔄',
	created: '✅',
	notCreated: '⚠️',
	failed: '❌'
};

const STATUS_LABELS: Record<DoiStatus, string> = {
	waiting: 'waiting',
	processing: 'processing…',
	created: 'created',
	notCreated: 'not created',
	failed: 'failed'
};

const OUTCOMES: DoiStatus[] = ['created', 'notCreated', 'failed'];

// At most this many lines list DOIs, so long lists stay readable (also on
// mobile). DOIs that do not fit are collapsed into "+N more" lines.
const MAX_LIST_LINES = 6;
// Finished DOIs kept visible above the current one in a collapsed list.
const ROWS_BEFORE_CURRENT = 1;
// A slow lookup shows its elapsed time, so the notice visibly keeps ticking.
const SHOW_ELAPSED_AFTER_SECONDS = 3;
const TICK_INTERVAL_MS = 1000;
// When every DOI was created the summary hides itself. Otherwise it stays until
// clicked, because DOIs that were not created are dropped from the inserted links.
const SUCCESS_SUMMARY_DURATION_MS = 10000;
const MAX_REASON_LENGTH = 80;

/**
 * Progress indicator for `DOI list search`. It is a persistent Notice (status
 * bar items do not work on mobile), updated as each DOI starts and finishes,
 * and replaced by a summary notice when the search is over.
 *
 * Every Notice call is guarded, so the indicator can never interrupt the
 * search. Clicking the notice hides it early; the search continues and the
 * summary is still shown at the end.
 */
export class DoiListProgress {
	private readonly items: DoiProgressItem[];
	private notice: Notice | null = null;
	private tickTimer: number | null = null;
	/** Status text of the DOI being processed, updated in place by the timer. */
	private currentStatusEl: HTMLElement | null = null;
	private finished = false;

	constructor(dois: string[]) {
		this.items = dois.map((doi): DoiProgressItem => ({ doi, status: 'waiting', reason: '', startedAt: 0 }));

		try {
			this.notice = new Notice(this.render(), 0);
			this.tickTimer = window.setInterval(() => this.tick(), TICK_INTERVAL_MS);
		} catch (error) {
			console.warn('DOI list search: could not show the progress notice.', error);
		}
	}

	markProcessing(index: number): void {
		this.setStatus(index, 'processing');
	}

	markCreated(index: number): void {
		this.setStatus(index, 'created');
	}

	markNotCreated(index: number): void {
		this.setStatus(index, 'notCreated');
	}

	markFailed(index: number, error: unknown): void {
		this.setStatus(index, 'failed', describeError(error));
	}

	/** Replaces the progress notice with a summary. Safe to call more than once. */
	finish(): void {
		if (this.finished) {
			return;
		}
		this.finished = true;

		if (this.tickTimer !== null) {
			window.clearInterval(this.tickTimer);
			this.tickTimer = null;
		}

		// Once the search is over, no DOI may still be reported as waiting or processing.
		for (const item of this.items) {
			if (item.status === 'waiting' || item.status === 'processing') {
				item.status = 'notCreated';
				item.reason = 'not processed';
			}
		}

		try {
			this.notice?.hide();
		} catch (error) {
			console.warn('DOI list search: could not hide the progress notice.', error);
		}
		this.notice = null;

		// Use a new notice so the summary is shown even if the progress notice was dismissed.
		const allCreated = this.items.every((item) => item.status === 'created');
		try {
			new Notice(this.render(), allCreated ? SUCCESS_SUMMARY_DURATION_MS : 0);
		} catch (error) {
			console.warn('DOI list search: could not show the summary notice.', error);
		}
	}

	private setStatus(index: number, status: DoiStatus, reason = ''): void {
		const item = this.items[index];
		if (!item || this.finished) {
			return;
		}

		item.status = status;
		item.reason = reason;
		if (status === 'processing') {
			item.startedAt = Date.now();
		}

		if (!this.notice) {
			return;
		}
		try {
			this.notice.setMessage(this.render());
		} catch (error) {
			console.warn('DOI list search: could not update the progress notice.', error);
		}
	}

	private tick(): void {
		const current = this.items.find((item) => item.status === 'processing');
		if (!current || !this.currentStatusEl) {
			return;
		}

		const text = ` — ${describeStatus(current)}`;
		if (this.currentStatusEl.textContent !== text) {
			this.currentStatusEl.setText(text);
		}
	}

	private render(): DocumentFragment {
		this.currentStatusEl = null;
		return createFragment((frag) => {
			if (this.finished) {
				this.renderSummary(frag);
			} else {
				this.renderProgress(frag);
			}
		});
	}

	private renderProgress(frag: DocumentFragment): void {
		const total = this.items.length;
		const started = this.items.filter((item) => item.status !== 'waiting').length;
		const done = this.items.filter((item) => OUTCOMES.includes(item.status)).length;

		frag.createDiv().createEl('strong', { text: `DOI list search: ${started}/${total}` });
		frag.createEl('progress', { attr: { value: done, max: total, style: 'width: 100%' } });

		// Keep the DOI being processed (or the next one to start) in view.
		let focus = this.items.findIndex((item) => item.status === 'processing');
		if (focus < 0) {
			focus = Math.min(done, total - 1);
		}

		const [start, end] = visibleRange(total, focus);
		if (start > 0) {
			frag.createDiv({ text: `+${start} more done (${describeOutcomes(this.items.slice(0, start))})` });
		}
		for (const item of this.items.slice(start, end)) {
			this.renderRow(frag, item);
		}
		if (end < total) {
			frag.createDiv({ text: `+${total - end} more waiting` });
		}
	}

	private renderSummary(frag: DocumentFragment): void {
		const created = this.items.filter((item) => item.status === 'created').length;
		const problems = this.items.filter((item) => item.status !== 'created');
		const counts = [`${created} created`];
		if (problems.length > 0) {
			counts.push(describeOutcomes(problems));
		}
		frag.createDiv().createEl('strong', { text: `DOI list search finished: ${counts.join(', ')}` });

		// Short lists show every DOI. Long lists show only the DOIs that were not
		// created, since the created ones are inserted as links.
		const rows = this.items.length <= MAX_LIST_LINES ? this.items : problems;
		const shown = rows.length <= MAX_LIST_LINES ? rows : rows.slice(0, MAX_LIST_LINES - 1);
		for (const item of shown) {
			this.renderRow(frag, item);
		}
		if (shown.length < rows.length) {
			const hidden = rows.slice(shown.length);
			frag.createDiv({ text: `+${hidden.length} more (${describeOutcomes(hidden)})` });
		}

		if (problems.length > 0) {
			frag.createDiv({ text: 'Click to dismiss.' });
		}
	}

	private renderRow(parent: DocumentFragment, item: DoiProgressItem): void {
		// Long DOIs wrap instead of overflowing the notice.
		const row = parent.createDiv({ attr: { style: 'overflow-wrap: anywhere' } });
		row.createSpan({ text: `${STATUS_MARKERS[item.status]} ${item.doi}` });
		const statusEl = row.createSpan({ text: ` — ${describeStatus(item)}` });
		if (item.status === 'processing') {
			this.currentStatusEl = statusEl;
		}
	}
}

function describeStatus(item: DoiProgressItem): string {
	let text = STATUS_LABELS[item.status];
	if (item.status === 'processing') {
		const seconds = Math.floor((Date.now() - item.startedAt) / 1000);
		if (seconds >= SHOW_ELAPSED_AFTER_SECONDS) {
			text += ` ${seconds} s`;
		}
	}
	return item.reason ? `${text}: ${item.reason}` : text;
}

/** For example "7 created, 1 failed". Statuses without DOIs are left out. */
function describeOutcomes(items: DoiProgressItem[]): string {
	return OUTCOMES
		.map((status) => ({ status, count: items.filter((item) => item.status === status).length }))
		.filter(({ count }) => count > 0)
		.map(({ status, count }) => `${count} ${STATUS_LABELS[status]}`)
		.join(', ');
}

/**
 * Rows [start, end) to list one by one: every row of a short list, otherwise
 * a window around `focus`. Each side of a long list that is cut off gets one
 * "+N more" line, and the list never exceeds MAX_LIST_LINES lines.
 */
function visibleRange(total: number, focus: number): [number, number] {
	if (total <= MAX_LIST_LINES) {
		return [0, total];
	}

	const start = focus - ROWS_BEFORE_CURRENT;
	if (start <= 1) {
		// Near the top: rows from the first DOI and one "+N more" line below.
		return [0, MAX_LIST_LINES - 1];
	}

	const end = start + MAX_LIST_LINES - 2;
	if (end >= total - 1) {
		// Near the bottom: one "+N more" line above and rows up to the last DOI.
		return [total - MAX_LIST_LINES + 1, total];
	}
	return [start, end];
}

/** Short, single-line reason for a failure, such as "Request failed, status 503". */
function describeError(error: unknown): string {
	const { message, status } = (error ?? {}) as { message?: unknown; status?: unknown };
	let reason = typeof error === 'string' ? error : typeof message === 'string' ? message : '';
	if (!reason && typeof status === 'number') {
		reason = `HTTP ${status}`;
	}

	reason = reason.replace(/\s+/g, ' ').trim();
	return reason.length > MAX_REASON_LENGTH ? `${reason.slice(0, MAX_REASON_LENGTH - 1)}…` : reason;
}
