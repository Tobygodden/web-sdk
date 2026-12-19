import { ZEUS_MYSTERY, ZEUS_SYMBOLS, type MysteryRevealSymbol, type ZeusSymbol } from './zeusMysteryConfig';
import type { ZeusBoard, ZeusCell } from './zeusMysteryTypes';

export type ZeusBookEvent = {
	index: number;
	type: string;
	[key: string]: unknown;
};

type RawZeusCell = string | Record<string, unknown>;

const SUPPORTED_BOOK_EVENTS = new Set([
	'reveal',
	'winInfo',
	'setTotalWin',
	'freeSpinTrigger',
	'updateFreeSpin',
	'freeSpinEnd',
	'setWin',
	'finalWin',
	'createBonusSnapshot',
	'updateGlobalMult',
	'mysteryReveal',
]);

const asRecord = (value: unknown): Record<string, unknown> | undefined =>
	typeof value === 'object' && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: undefined;

export const normalizeZeusSymbol = (value: unknown): ZeusSymbol => {
	if (typeof value !== 'string') {
		throw new Error('RGS book event contains a symbol without a string name.');
	}
	const normalized = value.trim().toUpperCase().replace(/[\s-]+/g, '_');
	if (ZEUS_SYMBOLS.includes(normalized as ZeusSymbol)) return normalized as ZeusSymbol;
	throw new Error(`Unsupported Zeus symbol in RGS book: ${value}`);
};

export const normalizeMysteryRevealSymbol = (value: unknown): MysteryRevealSymbol => {
	const symbol = normalizeZeusSymbol(value);
	if (symbol === 'MYSTERY' || symbol === 'SCATTER') {
		throw new Error(`RGS Mystery reveal cannot resolve to ${symbol}.`);
	}
	return symbol;
};

export const parseZeusBookEvents = (value: unknown): ZeusBookEvent[] => {
	if (!Array.isArray(value) || value.length === 0) {
		throw new Error('RGS round is missing its math-sdk book event sequence.');
	}
	return value.map((rawEvent, sequenceIndex) => {
		const event = asRecord(rawEvent);
		if (!event || typeof event.type !== 'string') {
			throw new Error(`RGS book event ${sequenceIndex} is not a typed event.`);
		}
		if (!SUPPORTED_BOOK_EVENTS.has(event.type)) {
			throw new Error(`Unsupported Zeus math-sdk book event: ${event.type}`);
		}
		if (typeof event.index !== 'number' || !Number.isInteger(event.index)) {
			throw new Error(`RGS book event ${event.type} is missing its integer index.`);
		}
		return event as ZeusBookEvent;
	});
};

const normalizeCell = (rawCell: RawZeusCell, id: string): ZeusCell => {
	const record = typeof rawCell === 'string' ? undefined : rawCell;
	const rawName = record?.name ?? record?.symbol ?? record?.id ?? rawCell;
	const originalSymbol = record?.originalSymbol ?? record?.sourceSymbol;
	let symbol = normalizeZeusSymbol(rawName);
	let revealValue =
		record?.revealedAs ?? record?.revealAs ?? record?.targetSymbol ?? record?.mysteryResult;

	if (symbol !== 'MYSTERY' && originalSymbol === 'MYSTERY') {
		revealValue = revealValue ?? rawName;
		symbol = 'MYSTERY';
	}

	const revealedAs = revealValue === undefined ? undefined : normalizeMysteryRevealSymbol(revealValue);
	return {
		id,
		symbol,
		revealedAs,
		sticky: record?.sticky === true || record?.isSticky === true,
		isRevealing: false,
		isWin: false,
	};
};

export const normalizeZeusBoard = (rawBoard: unknown, boardId: string): ZeusBoard => {
	if (!Array.isArray(rawBoard) || rawBoard.length === 0) {
		throw new Error('The RGS reveal event does not contain a board.');
	}
	const firstRow = rawBoard[0];
	if (!Array.isArray(firstRow)) throw new Error('The RGS reveal board is not a matrix.');
	const isReelMajor =
		rawBoard.length === ZEUS_MYSTERY.reels && firstRow.length === ZEUS_MYSTERY.rows;
	const isRowMajor =
		rawBoard.length === ZEUS_MYSTERY.rows && firstRow.length === ZEUS_MYSTERY.reels;
	if (!isReelMajor && !isRowMajor) {
		throw new Error(
			`Expected a ${ZEUS_MYSTERY.reels}×${ZEUS_MYSTERY.rows} Zeus board from RGS.`,
		);
	}

	return Array.from({ length: ZEUS_MYSTERY.rows }, (_, row) =>
		Array.from({ length: ZEUS_MYSTERY.reels }, (_, reel) => {
			const rawCell = (isReelMajor ? rawBoard[reel] : rawBoard[row]) as RawZeusCell[];
			return normalizeCell(
				rawCell[isReelMajor ? row : reel],
				`${boardId}-${reel}-${row}`,
			);
		}),
	);
};

export const assertUnifiedMysteryReveals = (symbols: MysteryRevealSymbol[]) => {
	if (new Set(symbols).size > 1) {
		throw new Error('RGS returned different Mystery results for one Free Spin.');
	}
};
