import type { MysteryRevealSymbol, PayingSymbol, ZeusSymbol } from './zeusMysteryConfig';
import { PAYLINES, PAYTABLE, SCATTER_PAYS, ZEUS_MYSTERY } from './zeusMysteryConfig';
import type {
	ZeusBoard,
	ZeusCell,
	ZeusPaylineWin,
	ZeusPayoutCallout,
} from './zeusMysteryTypes';

const REEL_STOP_PAUSE_MS = 165;
const MYSTERY_POST_LAND_PAUSE_MS = 250;
const MYSTERY_CHARGE_MS = 600;
const MYSTERY_REVEAL_MS = 600;
const MYSTERY_RESULT_BEAT_MS = 500;
const FREE_SPIN_RESET_PAUSE_MS = 1600;
const PAYLINE_HIGHLIGHT_MS = 620;
const SCATTER_CALLOUT_MS = 760;
const FREE_SPINS_ANNOUNCEMENT_MS = 1700;

const PAYING_SYMBOLS: PayingSymbol[] = [
	'ALPHA',
	'DELTA',
	'PI',
	'PHI',
	'HORN',
	'PILLAR',
	'SWORDS',
	'WINGS',
	'HELMET',
];

const MYSTERY_REVEAL_SYMBOLS: MysteryRevealSymbol[] = [...PAYING_SYMBOLS, 'WILD'];

const SYMBOL_POOL: ZeusSymbol[] = [
	'ALPHA',
	'ALPHA',
	'DELTA',
	'DELTA',
	'PI',
	'PI',
	'PHI',
	'PHI',
	'HORN',
	'HORN',
	'HORN',
	'PILLAR',
	'PILLAR',
	'PILLAR',
	'SWORDS',
	'SWORDS',
	'WINGS',
	'WINGS',
	'HELMET',
	'HELMET',
	'HELMET',
	'WILD',
	'WILD',
	'SCATTER',
	'MYSTERY',
];

let nextCellId = 0;
const randomPayingSymbol = (): PayingSymbol =>
	PAYING_SYMBOLS[Math.floor(Math.random() * PAYING_SYMBOLS.length)];
const randomMysteryRevealSymbol = (): MysteryRevealSymbol =>
	MYSTERY_REVEAL_SYMBOLS[Math.floor(Math.random() * MYSTERY_REVEAL_SYMBOLS.length)];

const makeCell = (
	symbol: ZeusSymbol,
	options: Partial<Pick<ZeusCell, 'revealedAs' | 'sticky' | 'isRevealing' | 'isWin'>> = {},
): ZeusCell => ({
	id: `cell-${nextCellId++}`,
	symbol,
	sticky: false,
	isRevealing: false,
	isWin: false,
	...options,
});

const makeRandomBoard = (): ZeusBoard =>
	Array.from({ length: ZEUS_MYSTERY.rows }, () =>
		Array.from({ length: ZEUS_MYSTERY.reels }, () => {
			const symbol = SYMBOL_POOL[Math.floor(Math.random() * SYMBOL_POOL.length)];
			return makeCell(symbol);
		}),
	);

const sleep = (duration: number) => new Promise((resolve) => setTimeout(resolve, duration));

const rounded = (amount: number) => Math.round(amount * 100) / 100;

const evaluateBoard = (board: ZeusBoard, bet: number) => {
	const lineWins: ZeusPaylineWin[] = [];

	for (const [lineIndex, line] of PAYLINES.entries()) {
		const lineSymbols = line.map((row, reel) =>
			board[row][reel].revealedAs ?? board[row][reel].symbol,
		);
		const target = lineSymbols.find(
			(symbol) => symbol !== 'WILD' && symbol !== 'SCATTER' && symbol !== 'MYSTERY',
		) as PayingSymbol | undefined ?? randomPayingSymbol();
		if (!PAYING_SYMBOLS.includes(target)) continue;

		let runLength = 0;
		const run: ZeusCell[] = [];
		for (let reel = 0; reel < ZEUS_MYSTERY.reels; reel += 1) {
			const cell = board[line[reel]][reel];
			const symbol = cell.revealedAs ?? cell.symbol;
			if (symbol === target || symbol === 'WILD') {
				runLength += 1;
				run.push(cell);
			} else {
				break;
			}
		}

		if (runLength >= 3) {
			const pay = PAYTABLE[target as PayingSymbol][runLength as 3 | 4 | 5] ?? 0;
			lineWins.push({
				lineNumber: lineIndex + 1,
				symbol: target as PayingSymbol,
				matchCount: runLength,
				amount: rounded(pay * bet),
				positions: run.map((_, reel) => ({ reel, row: line[reel] })),
			});
		}
	}

	const scatterCount = board.flat().filter((cell) => cell.symbol === 'SCATTER').length;
	const scatterWin = (SCATTER_PAYS[scatterCount as 2 | 3 | 4 | 5] ?? 0) * bet;
	return {
		lineWins,
		scatterCount,
		scatterWin: rounded(scatterWin),
		win: rounded(lineWins.reduce((sum, line) => sum + line.amount, 0) + scatterWin),
	};
};

const scatterCountInColumns = (board: ZeusBoard, columns: number) =>
	board.flatMap((row) => row.slice(0, columns).filter((cell) => cell.symbol === 'SCATTER')).length;

const landReelsSequentially = async (resultBoard: ZeusBoard, turbo = false) => {
	stateZeusMock.reelsLandedCount = 0;
	const normalStopTimes = [950, 1200, 1450, 1700, 1950];
	const stopTimes = turbo ? normalStopTimes.map((time) => time / 2) : normalStopTimes;
	let elapsed = 0;
	for (let reel = 0; reel < ZEUS_MYSTERY.reels; reel += 1) {
		const wait = Math.max(0, stopTimes[reel] - elapsed);
		await sleep(wait);
		elapsed = stopTimes[reel];
		stateZeusMock.board = stateZeusMock.board.map((row, rowIndex) => {
			const nextRow = [...row];
			nextRow[reel] = { ...resultBoard[rowIndex][reel] };
			return nextRow;
		});
		stateZeusMock.reelsLandedCount = reel + 1;
	}
};

const revealMysteriesTogether = async () => {
	const mysteryPositions = new Map<string, { reel: number; row: number }>();
	stateZeusMock.board.forEach((row, rowIndex) =>
		row.forEach((cell, reelIndex) => {
			if (cell.symbol === 'MYSTERY') {
				mysteryPositions.set(`${reelIndex}-${rowIndex}`, { reel: reelIndex, row: rowIndex });
			}
		}),
	);
	for (const key of stateZeusMock.stickyMysteries.keys()) {
		const [reel, row] = key.split('-').map(Number);
		mysteryPositions.set(key, { reel, row });
	}
	stateZeusMock.board.flatMap((row, rowIndex) =>
		row.flatMap((cell, reelIndex) => {
			const shouldReveal =
				cell.symbol === 'MYSTERY' && (!cell.revealedAs || (!stateZeusMock.isFreeSpins && !cell.sticky));
			if (shouldReveal) mysteryPositions.set(`${reelIndex}-${rowIndex}`, { reel: reelIndex, row: rowIndex });
			return shouldReveal ? [{ reel: reelIndex, row: rowIndex }] : [];
		}),
	);
	const positions = [...mysteryPositions.values()];
	if (positions.length === 0) return;

	await sleep(MYSTERY_POST_LAND_PAUSE_MS);
	stateZeusMock.mysteryPhase = 'charge';
	await sleep(MYSTERY_CHARGE_MS);

	const revealedSymbol = randomMysteryRevealSymbol();
	for (const { reel, row } of positions) {
		const cell = stateZeusMock.board[row][reel];
		cell.revealedAs = revealedSymbol;
		cell.isRevealing = true;
		if (stateZeusMock.isFreeSpins) {
			cell.sticky = true;
			stateZeusMock.stickyMysteries.set(`${reel}-${row}`, revealedSymbol);
		}
	}

	stateZeusMock.mysteryPhase = 'reveal';
	await sleep(MYSTERY_REVEAL_MS);
	for (const { reel, row } of positions) {
		stateZeusMock.board[row][reel].isRevealing = false;
	}
	stateZeusMock.mysteryPhase = null;
	await sleep(MYSTERY_RESULT_BEAT_MS);
};

const applyStickyMysteries = (
	board: ZeusBoard,
	stickyMysteries: Map<string, MysteryRevealSymbol>,
) => {
	for (const position of stickyMysteries.keys()) {
		const [reel, row] = position.split('-').map(Number);
		board[row][reel] = makeCell('MYSTERY', { sticky: true, isRevealing: false });
	}
};

let freeSpinsAnnouncementTimer: ReturnType<typeof setTimeout> | undefined;

const startFreeSpins = (withPreviewMysteries: boolean) => {
	stateZeusMock.isFreeSpins = true;
	stateZeusMock.freeSpinsRemaining = ZEUS_MYSTERY.freeSpinsAwarded;
	stateZeusMock.freeSpinsTotal = ZEUS_MYSTERY.freeSpinsAwarded;
	stateZeusMock.freeSpinsPlayed = 0;
	stateZeusMock.showFreeSpinsWon = true;
	stateZeusMock.totalWin = 0;
	stateZeusMock.stickyMysteries.clear();

	if (withPreviewMysteries) {
		stateZeusMock.stickyMysteries.set('1-0', 'ALPHA');
		stateZeusMock.stickyMysteries.set('3-1', 'ALPHA');
	}

	if (withPreviewMysteries) {
		const board = makeRandomBoard();
		applyStickyMysteries(board, stateZeusMock.stickyMysteries);
		board[0][0] = makeCell('SCATTER');
		board[1][1] = makeCell('SCATTER');
		board[2][2] = makeCell('SCATTER');
		stateZeusMock.board = board;
		stateZeusMock.reelsLandedCount = ZEUS_MYSTERY.reels;
	}
	stateZeusMock.statusMessage = withPreviewMysteries
		? 'Eight Free Spins started. The revealed Mysteries stay locked in place.'
		: 'Three SCATTER symbols triggered eight Free Spins.';
	if (freeSpinsAnnouncementTimer) clearTimeout(freeSpinsAnnouncementTimer);
	freeSpinsAnnouncementTimer = setTimeout(
		() => (stateZeusMock.showFreeSpinsWon = false),
		FREE_SPINS_ANNOUNCEMENT_MS,
	);
};

export const DEMO_BET_LEVELS = [0.1, 0.2, 0.4, 0.6, 0.8, 1, 2, 4, 5, 10];

export const stateZeusMock = $state({
	board: makeRandomBoard(),
	bet: DEMO_BET_LEVELS[0],
	balance: 100,
	totalWin: 0,
	freeSpinsRemaining: 0,
	freeSpinsTotal: 0,
	freeSpinsPlayed: 0,
	isFreeSpins: false,
	showFreeSpinsWon: false,
	isSpinning: false,
	reelsLandedCount: ZEUS_MYSTERY.reels,
	mysteryPhase: null as 'charge' | 'reveal' | null,
	activeWinLine: null as ZeusPaylineWin | null,
	payoutCallout: null as ZeusPayoutCallout | null,
	statusMessage: 'Local mock ready. Spin uses demo credits only.',
	stickyMysteries: new Map<string, MysteryRevealSymbol>(),
});

const showLineWins = async (wins: ZeusPaylineWin[], initialTotal: number) => {
	let cumulativeAmount = initialTotal;
	for (const lineWin of wins) {
		stateZeusMock.activeWinLine = lineWin;
		for (const row of stateZeusMock.board) {
			for (const cell of row) cell.isWin = false;
		}
		for (const { reel, row } of lineWin.positions) {
			stateZeusMock.board[row][reel].isWin = true;
		}

		cumulativeAmount = rounded(cumulativeAmount + lineWin.amount);
		stateZeusMock.payoutCallout = {
			label: `${lineWin.symbol} · ${lineWin.matchCount} IN A ROW`,
			amount: lineWin.amount,
			multiplier: rounded(lineWin.amount / stateZeusMock.bet),
			lineNumber: lineWin.lineNumber,
			cumulativeAmount,
		};
		stateZeusMock.statusMessage = `${lineWin.symbol}, ${lineWin.matchCount} in a row on line ${lineWin.lineNumber}.`;
		await sleep(PAYLINE_HIGHLIGHT_MS);
		stateZeusMock.activeWinLine = null;
		for (const { reel, row } of lineWin.positions) {
			stateZeusMock.board[row][reel].isWin = false;
		}
	}
};

const showScatterWin = async (
	scatterCount: number,
	amount: number,
	cumulativeAmount: number,
) => {
	if (amount <= 0) return;
	for (const cell of stateZeusMock.board.flat()) {
		cell.isWin = cell.symbol === 'SCATTER';
	}
	stateZeusMock.payoutCallout = {
		label: `${scatterCount} SCATTER SYMBOLS`,
		amount,
		multiplier: rounded(amount / stateZeusMock.bet),
		cumulativeAmount,
	};
	await sleep(SCATTER_CALLOUT_MS);
	for (const cell of stateZeusMock.board.flat()) cell.isWin = false;
};

const runSpin = async (turbo = false) => {
	if (stateZeusMock.isSpinning) return;
	const isFreeSpin = stateZeusMock.isFreeSpins;
	if (!isFreeSpin && stateZeusMock.balance < stateZeusMock.bet) {
		stateZeusMock.statusMessage = 'Demo credits are low. Lower the play amount to continue testing.';
		return;
	}

	stateZeusMock.isSpinning = true;
	stateZeusMock.reelsLandedCount = 0;
	stateZeusMock.mysteryPhase = null;
	stateZeusMock.activeWinLine = null;
	stateZeusMock.payoutCallout = null;
	if (!isFreeSpin) stateZeusMock.totalWin = 0;
	if (!isFreeSpin) stateZeusMock.balance = rounded(stateZeusMock.balance - stateZeusMock.bet);

	try {
		const initialFeatureWin = isFreeSpin ? stateZeusMock.totalWin : 0;
		const resultBoard = makeRandomBoard();
		if (isFreeSpin) applyStickyMysteries(resultBoard, stateZeusMock.stickyMysteries);

		await landReelsSequentially(resultBoard, turbo);
		await revealMysteriesTogether();

		const result = evaluateBoard(stateZeusMock.board, stateZeusMock.bet);
		stateZeusMock.totalWin = rounded(initialFeatureWin + result.win);
		stateZeusMock.balance = rounded(stateZeusMock.balance + result.win);

		await showLineWins(result.lineWins, initialFeatureWin);
		await showScatterWin(result.scatterCount, result.scatterWin, stateZeusMock.totalWin);

		if (isFreeSpin) {
			stateZeusMock.freeSpinsPlayed += 1;
			stateZeusMock.freeSpinsRemaining = Math.max(0, stateZeusMock.freeSpinsRemaining - 1);
			if (stateZeusMock.freeSpinsRemaining === 0) {
				stateZeusMock.isFreeSpins = false;
				stateZeusMock.stickyMysteries.clear();
				stateZeusMock.statusMessage = `Free Spins complete. Feature win: ${stateZeusMock.totalWin.toFixed(2)} demo credits.`;
			} else {
				stateZeusMock.statusMessage = result.win > 0
					? `Free Spin ${stateZeusMock.freeSpinsPlayed} win: ${result.win.toFixed(2)} demo credits. Sticky Mysteries are held.`
					: `Free Spin ${stateZeusMock.freeSpinsPlayed} complete. Sticky Mysteries are held for spin ${stateZeusMock.freeSpinsPlayed + 1}.`;
			}
		} else if (result.scatterCount >= 3) {
			startFreeSpins(false);
			stateZeusMock.statusMessage = 'FREE SPINS WON — 8 SPINS';
			await sleep(FREE_SPINS_ANNOUNCEMENT_MS);
			stateZeusMock.showFreeSpinsWon = false;
		} else {
			stateZeusMock.statusMessage = result.win > 0
				? `Win: ${result.win.toFixed(2)} demo credits.`
				: 'No line win this spin. Try again or open a feature demo.';
		}
	} finally {
		stateZeusMock.mysteryPhase = null;
		stateZeusMock.activeWinLine = null;
		stateZeusMock.payoutCallout = null;
		for (const cell of stateZeusMock.board.flat()) cell.isWin = false;
		if (isFreeSpin) {
			await sleep(FREE_SPIN_RESET_PAUSE_MS);
			for (const position of stateZeusMock.stickyMysteries.keys()) {
				const [reel, row] = position.split('-').map(Number);
				stateZeusMock.board[row][reel] = makeCell('MYSTERY', { sticky: true, isRevealing: false });
			}
		}
		stateZeusMock.isSpinning = false;
	}
};

export const zeusMockActions = {
	spin: (turbo = false) => runSpin(turbo),
	buyBonus: () => {
		if (stateZeusMock.isSpinning || stateZeusMock.isFreeSpins) return;
		const cost = rounded(stateZeusMock.bet * 100);
		if (stateZeusMock.balance < cost) {
			stateZeusMock.statusMessage = 'Demo balance is too low for this feature purchase.';
			return;
		}
		stateZeusMock.balance = rounded(stateZeusMock.balance - cost);
		startFreeSpins(true);
		stateZeusMock.statusMessage = 'Eight Sticky Mystery Free Spins purchased.';
	},
	changeBet: (delta: number) => {
		const currentIndex = DEMO_BET_LEVELS.reduce(
			(bestIndex, amount, index) =>
				Math.abs(amount - stateZeusMock.bet) < Math.abs(DEMO_BET_LEVELS[bestIndex] - stateZeusMock.bet)
					? index
					: bestIndex,
			0,
		);
		const nextIndex = Math.max(0, Math.min(DEMO_BET_LEVELS.length - 1, currentIndex + delta));
		stateZeusMock.bet = DEMO_BET_LEVELS[nextIndex];
	},
	mysteryDemo: async () => {
		if (stateZeusMock.isSpinning) return;
		stateZeusMock.isSpinning = true;
		stateZeusMock.mysteryPhase = null;
		stateZeusMock.payoutCallout = null;
		stateZeusMock.activeWinLine = null;
		stateZeusMock.reelsLandedCount = 0;
		const resultBoard = makeRandomBoard();
		resultBoard[1][2] = makeCell('MYSTERY');
		try {
			await landReelsSequentially(resultBoard);
			await revealMysteriesTogether();
			stateZeusMock.statusMessage = 'Mystery reveal demo complete.';
		} finally {
			stateZeusMock.mysteryPhase = null;
			stateZeusMock.isSpinning = false;
		}
	},
	freeSpinsDemo: () => {
		if (stateZeusMock.isSpinning) return;
		startFreeSpins(true);
	},
};
