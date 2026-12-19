import type { MysteryRevealSymbol, PayingSymbol, ZeusSymbol } from './zeusMysteryConfig';

export type PaylinePosition = {
	reel: number;
	row: number;
};

export type ZeusCell = {
	id: string;
	symbol: ZeusSymbol;
	revealedAs?: MysteryRevealSymbol;
	sticky: boolean;
	isRevealing: boolean;
	isWin: boolean;
};

export type ZeusBoard = ZeusCell[][];

export type ZeusPaylineWin = {
	lineNumber: number;
	symbol: PayingSymbol;
	matchCount: number;
	amount: number;
	positions: PaylinePosition[];
};

export type ZeusPayoutCallout = {
	label: string;
	amount: number;
	multiplier: number;
	lineNumber?: number;
	cumulativeAmount: number;
};

export type MysteryRevealPhase = 'charge' | 'reveal' | null;

export type ZeusMysterySceneProps = {
	board: ZeusBoard;
	bet: number;
	balance: number;
	totalWin: number;
	freeSpinsRemaining: number;
	freeSpinsTotal: number;
	freeSpinsPlayed: number;
	isFreeSpins: boolean;
	showFreeSpinsWon: boolean;
	isSpinning: boolean;
	isLocalPreview: boolean;
	socialMode: boolean;
	currencyLabel: string;
	reelsLandedCount: number;
	mysteryPhase: MysteryRevealPhase;
	activeWinLine: ZeusPaylineWin | null;
	payoutCallout: ZeusPayoutCallout | null;
	statusMessage: string;
	onSpin: (turbo?: boolean) => void;
	onBetChange: (delta: number) => void;
	onMysteryDemo: () => void;
	onFreeSpinsDemo: () => void;
	onBonusBuy: () => void;
};
