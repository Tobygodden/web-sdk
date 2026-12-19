export const ZEUS_MYSTERY = {
	id: 'zeus_mystery',
	title: 'ZEUS MYSTERY',
	reels: 5,
	rows: 3,
	paylines: 20,
	freeSpinsAwarded: 8,
} as const;

export const ZEUS_SYMBOLS = [
	'ALPHA',
	'DELTA',
	'PI',
	'PHI',
	'HORN',
	'PILLAR',
	'SWORDS',
	'WINGS',
	'HELMET',
	'WILD',
	'SCATTER',
	'MYSTERY',
] as const;

export type ZeusSymbol = (typeof ZEUS_SYMBOLS)[number];
export type PayingSymbol = Exclude<ZeusSymbol, 'WILD' | 'SCATTER' | 'MYSTERY'>;
export type MysteryRevealSymbol = Exclude<ZeusSymbol, 'SCATTER' | 'MYSTERY'>;

// Local preview values are illustrative only and are not certified game math.
export const PAYTABLE: Record<PayingSymbol, Partial<Record<3 | 4 | 5, number>>> = {
	ALPHA: { 3: 0.5, 4: 1.5, 5: 5 },
	DELTA: { 3: 0.4, 4: 1.2, 5: 4 },
	PI: { 3: 0.3, 4: 1, 5: 3 },
	PHI: { 3: 0.25, 4: 0.75, 5: 2.5 },
	HORN: { 3: 0.2, 4: 0.6, 5: 2 },
	PILLAR: { 3: 0.2, 4: 0.5, 5: 1.5 },
	SWORDS: { 3: 0.15, 4: 0.4, 5: 1 },
	WINGS: { 3: 0.1, 4: 0.3, 5: 0.8 },
	HELMET: { 3: 0.1, 4: 0.25, 5: 0.6 },
};

export const SCATTER_PAYS: Partial<Record<2 | 3 | 4 | 5, number>> = {
	2: 0.5,
	3: 2,
	4: 10,
	5: 50,
};

export const PAYLINES: number[][] = [
	[0, 0, 0, 0, 0],
	[1, 1, 1, 1, 1],
	[2, 2, 2, 2, 2],
	[0, 1, 2, 1, 0],
	[2, 1, 0, 1, 2],
	[0, 0, 1, 2, 2],
	[2, 2, 1, 0, 0],
	[1, 0, 1, 2, 1],
	[1, 2, 1, 0, 1],
	[0, 1, 1, 1, 2],
	[2, 1, 1, 1, 0],
	[0, 1, 0, 1, 2],
	[2, 1, 2, 1, 0],
	[1, 1, 0, 1, 1],
	[1, 1, 2, 1, 1],
	[0, 2, 1, 0, 2],
	[2, 0, 1, 2, 0],
	[0, 0, 2, 0, 0],
	[2, 2, 0, 2, 2],
	[1, 0, 0, 0, 1],
];

export const GAME_RULES = [
	'Five reels, three rows, and 20 fixed paylines. Wins count left to right from the first reel.',
	'Three or more SCATTER symbols award eight Free Spins. Free Spins do not cost a bet.',
	'MYSTERY symbols reveal as one matching paying symbol. In Free Spins, revealed Mystery symbols stay locked in place until the feature ends.',
	'WILD substitutes for paying symbols. SCATTER awards are shown separately from line wins.',
	'The paytable shows illustrative preview values in bet multiples. This local mock is not certified game math.',
];

export const SOCIAL_GAME_RULES = [
	'Five reels, three rows, and 20 fixed lines. Awards begin on the first reel.',
	'Three or more SCATTER symbols award eight Free Spins. Free Spins require no additional credits.',
	'MYSTERY symbols reveal as one shared symbol. In Free Spins, Mystery positions stay locked and reveal together.',
	'WILD substitutes for paying symbols. SCATTER awards are shown separately from line awards.',
	'Preview values are shown as multiples of the selected play amount. This interface does not certify game math.',
];

export const SOCIAL_MODE_COPY =
	'XGC and XSC are display-only credit labels. They have no external value and cannot be exchanged or redeemed.';

export const GENERAL_DISCLAIMER =
	'Malfunction voids all wins and plays. A consistent internet connection is required. In the event of a disconnection, reload the game to finish any uncompleted rounds. The expected return is calculated over many plays. The game display is not representative of any physical device and is for illustrative purposes only. Winnings are settled according to the amount received from the Remote Game Server and not from events within the web browser. TM and © 2026 Engine.';

export const LOCAL_MOCK_NOTICE =
	'Local test mode is not connected to Stake Engine. Demo credits have no external value.';

const SOCIAL_MODE_BANNED_WORDS =
	/\b(cash|dollars?|redeem(?:able|ption)?|purchase|sweepstakes|prize|winner|withdraw)\b/gi;

export const filterSocialModeText = (text: string) =>
	text.replace(SOCIAL_MODE_BANNED_WORDS, (match) => '*'.repeat(match.length));
