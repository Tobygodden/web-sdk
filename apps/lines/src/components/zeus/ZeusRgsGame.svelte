<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { API_AMOUNT_MULTIPLIER } from 'constants-shared/bet';
	import {
		requestAuthenticate,
		requestBet,
		requestEndEvent,
		requestEndRound,
	} from 'rgs-requests';
	import { createPlayBookUtils } from '../../../../../packages/utils-book/src/createPlayBookUtils';
	import { stateBet } from 'state-shared';
	import ZeusMysteryScene from './ZeusMysteryScene.svelte';
	import { ZEUS_MYSTERY, type MysteryRevealSymbol, type PayingSymbol } from '../../game/zeusMysteryConfig';
	import type {
		ZeusBoard,
		ZeusPaylineWin,
		ZeusPayoutCallout,
	} from '../../game/zeusMysteryTypes';
	import {
		assertUnifiedMysteryReveals,
		normalizeMysteryRevealSymbol,
		normalizeZeusBoard,
		normalizeZeusSymbol,
		parseZeusBookEvents,
		type ZeusBookEvent,
	} from '../../game/zeusMysteryRgsBook';

	const REEL_STOP_MS = 165;
	const MYSTERY_POST_LAND_PAUSE_MS = 250;
	const MYSTERY_CHARGE_MS = 600;
	const MYSTERY_REVEAL_MS = 600;
	const MYSTERY_RESULT_BEAT_MS = 500;
	const FREE_SPIN_RESET_PAUSE_MS = 1600;
	const PAYLINE_HIGHLIGHT_MS = 620;
	const sleep = (duration: number) => new Promise((resolve) => setTimeout(resolve, duration));
	const toCredits = (amount: number) => amount / API_AMOUNT_MULTIPLIER;

	type Position = { reel: number; row: number };
	type ZeusBookContext = { bookEvents: ZeusBookEvent[] };
	type RgsRound = {
		active?: boolean;
		amount?: number;
		payout?: number;
		payoutMultiplier?: number;
		mode?: string;
		state?: unknown[];
	};

	let nextRgsBoardId = 0;
	let game = $state({
		board: [] as ZeusBoard,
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
		statusMessage: 'Connecting to the Remote Game Server.',
	});
	let errorMessage = $state('');
	let isAuthenticated = $state(false);
	let wallet = $state({
		currency: 'USD',
		balanceAmount: 0,
		betAmount: 1,
		activeBetModeKey: 'BASE',
		betAmountOptions: [] as number[],
	});
	let stickyMysteries = new Map<string, MysteryRevealSymbol>();
	let mysteryRevealSeenThisRound = false;
	let currentMysteryRevealSymbol: MysteryRevealSymbol | null = null;
	let turboSpin = false;
	const timedSleep = (duration: number) => sleep(turboSpin ? Math.round(duration * 0.35) : duration);

	const localCurrencyAmount = (value: unknown) =>
		typeof value === 'number' && Number.isFinite(value) ? toCredits(value) : undefined;
	const getSessionID = () => page.url.searchParams.get('sessionID') ?? '';
	const getRgsUrl = () => page.url.searchParams.get('rgs_url') ?? '';
	const getLanguage = () => {
		const language = page.url.searchParams.get('lang');
		return language === 'br' ? 'pt' : language || 'en';
	};
	const hasMultipleRevealEvents = (bookEvents: ZeusBookEvent[]) =>
		bookEvents.filter((bookEvent) => bookEvent.type === 'reveal').length > 1;
	const recordBookEvent = (bookEvent: ZeusBookEvent) => {
		void requestEndEvent({
			eventIndex: bookEvent.index,
			rgsUrl: getRgsUrl(),
			sessionID: getSessionID(),
		})
			.then((response) => {
				if (response?.error) console.error('RGS book event acknowledgement failed.');
			})
			.catch(() => console.error('RGS book event acknowledgement failed.'));
	};

	const updateBalance = (amount: unknown) => {
		const balance = localCurrencyAmount(amount);
		if (balance !== undefined) wallet.balanceAmount = balance;
	};

	const readPosition = (value: unknown): Position => {
		if (typeof value !== 'object' || value === null) {
			throw new Error('RGS book event contains an invalid symbol position.');
		}
		const position = value as Record<string, unknown>;
		const reel = Number(position.reel);
		const row = Number(position.row);
		if (
			!Number.isInteger(reel) ||
			!Number.isInteger(row) ||
			reel < 0 ||
			reel >= ZEUS_MYSTERY.reels ||
			row < 0 ||
			row >= ZEUS_MYSTERY.rows
		) {
			throw new Error('RGS book event contains a symbol position outside the 5×3 board.');
		}
		return { reel, row };
	};

	const currentMysteryPositions = () =>
		game.board.flatMap((row, rowIndex) =>
			row.flatMap((cell, reelIndex) =>
				cell.symbol === 'MYSTERY' ? [{ reel: reelIndex, row: rowIndex }] : [],
			),
		);

	const runMysteryReveal = async (
		positions: Position[],
		symbols: MysteryRevealSymbol[],
	) => {
		if (positions.length === 0 || symbols.length === 0) {
			throw new Error('RGS Mystery reveal event is missing positions or a result symbol.');
		}
		if (game.isFreeSpins) assertUnifiedMysteryReveals(symbols);
		const symbol = symbols[0];
		if (game.isFreeSpins && currentMysteryRevealSymbol && currentMysteryRevealSymbol !== symbol) {
			throw new Error('RGS changed the shared Mystery result during one Free Spin.');
		}

		const revealPositions = new Map<string, Position>();
		for (const position of positions) revealPositions.set(`${position.reel}-${position.row}`, position);
		if (game.isFreeSpins) {
			for (const position of currentMysteryPositions()) {
				revealPositions.set(`${position.reel}-${position.row}`, position);
			}
			for (const key of stickyMysteries.keys()) {
				const [reel, row] = key.split('-').map(Number);
				if (game.board[row]?.[reel]?.symbol !== 'MYSTERY') {
					throw new Error('RGS reveal omitted a sticky Mystery position.');
				}
				revealPositions.set(key, { reel, row });
			}
		}

		const allPositions = [...revealPositions.values()];
		for (const { reel, row } of allPositions) {
			if (game.board[row]?.[reel]?.symbol !== 'MYSTERY') {
				throw new Error('RGS Mystery reveal points to a non-Mystery symbol.');
			}
		}

		await timedSleep(MYSTERY_POST_LAND_PAUSE_MS);
		game.mysteryPhase = 'charge';
		await timedSleep(MYSTERY_CHARGE_MS);
		for (const { reel, row } of allPositions) {
			const cell = game.board[row][reel];
			const symbolForCell =
				!game.isFreeSpins && symbols.length === allPositions.length
					? symbols[allPositions.findIndex((position) => position.reel === reel && position.row === row)]
					: symbol;
			cell.revealedAs = symbolForCell;
			cell.isRevealing = true;
			if (game.isFreeSpins) {
				cell.sticky = true;
				stickyMysteries.set(`${reel}-${row}`, symbolForCell);
			}
		}
		game.mysteryPhase = 'reveal';
		mysteryRevealSeenThisRound = true;
		currentMysteryRevealSymbol = symbol;
		await timedSleep(MYSTERY_REVEAL_MS);
		for (const { reel, row } of allPositions) game.board[row][reel].isRevealing = false;
		game.mysteryPhase = null;
		await timedSleep(MYSTERY_RESULT_BEAT_MS);
	};

	const animateWinningLines = async (event: ZeusBookEvent) => {
		const rawWins = Array.isArray(event.wins) ? event.wins : [];
		const totalWin = localCurrencyAmount(event.totalWin);
		for (const rawWin of rawWins) {
			if (typeof rawWin !== 'object' || rawWin === null) {
				throw new Error('RGS winInfo event contains an invalid line result.');
			}
			const win = rawWin as Record<string, unknown>;
			const symbol = normalizeZeusSymbol(win.symbol);
			if (symbol === 'WILD' || symbol === 'SCATTER' || symbol === 'MYSTERY') {
				throw new Error(`RGS winInfo event has invalid paying symbol ${symbol}.`);
			}
			if (!Array.isArray(win.positions) || win.positions.length < 3) {
				throw new Error('RGS winInfo event is missing its winning positions.');
			}
			const positions = win.positions.map(readPosition);
			const meta =
				typeof win.meta === 'object' && win.meta !== null
					? (win.meta as Record<string, unknown>)
					: {};
			const rawAmount = Number(win.win);
			if (!Number.isFinite(rawAmount) || rawAmount < 0) {
				throw new Error('RGS winInfo event contains an invalid payout.');
			}
			const amount = toCredits(rawAmount);
			const lineNumber = Number(meta.lineIndex) + 1;
			const payoutSymbol = symbol as PayingSymbol;
			const lineWin: ZeusPaylineWin = {
				lineNumber: Number.isInteger(lineNumber) && lineNumber > 0 ? lineNumber : 1,
				symbol: payoutSymbol,
				matchCount: Number(win.kind) || positions.length,
				amount,
				positions,
			};

			for (const row of game.board) for (const cell of row) cell.isWin = false;
			for (const { reel, row } of positions) game.board[row][reel].isWin = true;
			game.activeWinLine = lineWin;
			game.payoutCallout = {
				label: `${payoutSymbol} · ${lineWin.matchCount} IN A ROW`,
				amount,
				multiplier: wallet.betAmount > 0 ? amount / wallet.betAmount : 0,
				lineNumber: lineWin.lineNumber,
				cumulativeAmount: totalWin ?? game.totalWin + amount,
			};
			game.totalWin = totalWin ?? game.totalWin + amount;
			await timedSleep(PAYLINE_HIGHLIGHT_MS);
			game.activeWinLine = null;
			for (const { reel, row } of positions) game.board[row][reel].isWin = false;
		}
		if (totalWin !== undefined) game.totalWin = totalWin;
	};

	const bookEventHandlers: Record<
		string,
		(event: ZeusBookEvent, context: ZeusBookContext) => Promise<void>
	> = {
		reveal: async (event, context) => {
			if (!Array.isArray(event.board)) throw new Error('RGS reveal event is missing its board.');
			if (
				game.isFreeSpins &&
				game.freeSpinsPlayed > 0 &&
				(stickyMysteries.size > 0 || currentMysteryPositions().length > 0) &&
				!mysteryRevealSeenThisRound
			) {
				throw new Error('The RGS book skipped the shared Mystery reveal on a Free Spin.');
			}
			mysteryRevealSeenThisRound = false;
			currentMysteryRevealSymbol = null;
			const board = normalizeZeusBoard(event.board, `rgs-${nextRgsBoardId++}`);
			const embeddedMysteries = board.flatMap((row, rowIndex) =>
				row.flatMap((cell, reelIndex) =>
					cell.symbol === 'MYSTERY' && cell.revealedAs
						? [{ position: { reel: reelIndex, row: rowIndex }, symbol: cell.revealedAs }]
						: [],
				),
			);
			if (game.isFreeSpins && embeddedMysteries.length > 0) {
				assertUnifiedMysteryReveals(embeddedMysteries.map((item) => item.symbol));
			}
			game.board = board;
			game.reelsLandedCount = 0;
			const normalStopTimes = [950, 1200, 1450, 1700, 1950];
			const stopTimes = turboSpin ? normalStopTimes.map((time) => time / 2) : normalStopTimes;
			let reelElapsed = 0;
			for (let reel = 0; reel < ZEUS_MYSTERY.reels; reel += 1) {
				const target = stopTimes[reel];
				await sleep(Math.max(0, target - reelElapsed));
				reelElapsed = target;
				game.reelsLandedCount = reel + 1;
			}
			if (game.isFreeSpins) {
				const revealPositions = new Map<string, Position>();
				for (const item of embeddedMysteries) {
					revealPositions.set(`${item.position.reel}-${item.position.row}`, item.position);
				}
				for (const key of stickyMysteries.keys()) {
					const [reel, row] = key.split('-').map(Number);
					revealPositions.set(key, { reel, row });
				}
				const positions = [...revealPositions.values()];
				const revealSymbol =
					embeddedMysteries[0]?.symbol ??
					[...stickyMysteries.values()][0];
				if (positions.length > 0 && revealSymbol) {
					await runMysteryReveal(positions, [revealSymbol]);
				}
			} else if (embeddedMysteries.length > 0) {
				await runMysteryReveal(
					embeddedMysteries.map((item) => item.position),
					embeddedMysteries.map((item) => item.symbol),
				);
			}
			if (
				context.bookEvents.filter((bookEvent) => bookEvent.type === 'reveal').length > 1
			) {
			recordBookEvent(event);
			}
		},
		mysteryReveal: async (event) => {
			const rawReveals = Array.isArray(event.reveals)
				? event.reveals
				: Array.isArray(event.targets)
					? event.targets
					: [];
			const topLevelSymbol =
				event.symbol ?? event.revealedAs ?? event.targetSymbol ?? event.mysteryResult;
			const revealTargets = rawReveals.map((item) => {
				if (typeof item !== 'object' || item === null) {
					return item === undefined ? undefined : normalizeMysteryRevealSymbol(item);
				}
				const record = item as Record<string, unknown>;
				const target = record.symbol ?? record.revealedAs ?? record.targetSymbol;
				return target === undefined ? undefined : normalizeMysteryRevealSymbol(target);
			});
			const normalizedTopLevel =
				topLevelSymbol === undefined
					? undefined
					: normalizeMysteryRevealSymbol(topLevelSymbol);
			const definedTargets = revealTargets.filter(
				(target): target is MysteryRevealSymbol => target !== undefined,
			);
			if (normalizedTopLevel !== undefined && definedTargets.length > 0) {
				if (definedTargets.some((target) => target !== normalizedTopLevel)) {
					throw new Error('RGS Mystery reveal fields disagree about the result symbol.');
				}
			}
			const finalTargets =
				definedTargets.length > 0
					? definedTargets
					: normalizedTopLevel === undefined
						? []
						: [normalizedTopLevel];
			if (finalTargets.length === 0) {
				throw new Error('RGS Mystery reveal event is missing its result symbol.');
			}
			if (game.isFreeSpins) assertUnifiedMysteryReveals(finalTargets);

			const rawPositions = Array.isArray(event.positions)
				? event.positions
				: rawReveals
						.map((item) =>
							typeof item === 'object' && item !== null
								? (item as Record<string, unknown>).position
								: undefined,
						)
						.filter((position) => position !== undefined);
			const positions = rawPositions.length
				? rawPositions.map(readPosition)
				: currentMysteryPositions();
			const symbols =
				!game.isFreeSpins && finalTargets.length === 1 && positions.length > 1
					? Array.from({ length: positions.length }, () => finalTargets[0])
					: finalTargets;
			await runMysteryReveal(positions, symbols);
		},
		winInfo: animateWinningLines,
		setTotalWin: async (event) => {
			const amount = localCurrencyAmount(event.amount);
			if (amount === undefined) throw new Error('RGS setTotalWin event has no amount.');
			game.totalWin = amount;
		},
		finalWin: async (event) => {
			const amount = localCurrencyAmount(event.amount);
			if (amount !== undefined) game.totalWin = amount;
		},
		setWin: async (event) => {
			const amount = localCurrencyAmount(event.amount);
			if (amount !== undefined) game.totalWin = amount;
		},
		freeSpinTrigger: async (event) => {
			const total = Number(event.totalFs);
			if (!Number.isInteger(total) || total < 1) {
				throw new Error('RGS Free Spins event contains an invalid spin count.');
			}
			stickyMysteries = new Map();
			mysteryRevealSeenThisRound = false;
			currentMysteryRevealSymbol = null;
			game.isFreeSpins = true;
			game.freeSpinsRemaining = total;
			game.freeSpinsTotal = total;
			game.freeSpinsPlayed = 0;
			game.showFreeSpinsWon = true;
			game.totalWin = 0;
			setTimeout(() => (game.showFreeSpinsWon = false), 1700);
			game.statusMessage = `FREE SPINS WON — ${total} SPINS`;
		},
		updateFreeSpin: async (event) => {
			const played = Number(event.amount);
			const total = Number(event.total);
			if (!Number.isInteger(played) || !Number.isInteger(total) || total < 1) {
				throw new Error('RGS Free Spins progress event is invalid.');
			}
			if (
				game.isFreeSpins &&
				game.freeSpinsPlayed > 0 &&
				(stickyMysteries.size > 0 || currentMysteryPositions().length > 0) &&
				!mysteryRevealSeenThisRound
			) {
				throw new Error('The RGS book skipped the shared Mystery reveal on a Free Spin.');
			}
			game.freeSpinsPlayed = played;
			game.freeSpinsTotal = total;
			game.freeSpinsRemaining = Math.max(0, total - played);
			game.isFreeSpins = true;
			mysteryRevealSeenThisRound = false;
		},
		freeSpinEnd: async (event) => {
			if (
				(stickyMysteries.size > 0 || currentMysteryPositions().length > 0) &&
				!mysteryRevealSeenThisRound
			) {
				throw new Error('The RGS book ended Free Spins before revealing all sticky Mysteries.');
			}
			const amount = localCurrencyAmount(event.amount);
			if (amount !== undefined) game.totalWin = amount;
			game.isFreeSpins = false;
			game.freeSpinsRemaining = 0;
			wallet.activeBetModeKey = 'BASE';
			stickyMysteries.clear();
			mysteryRevealSeenThisRound = false;
			currentMysteryRevealSymbol = null;
		},
		createBonusSnapshot: async () => {},
		updateGlobalMult: async () => {},
	};

	const { playBookEvents } = createPlayBookUtils({
		bookEventHandlerMap: bookEventHandlers,
		debug: import.meta.env.DEV,
	});

	const syncEndRound = async () => {
		const response = await requestEndRound({
			sessionID: getSessionID(),
			rgsUrl: getRgsUrl(),
		});
		if (response?.error) throw new Error('The Remote Game Server could not finish the round.');
		if (response?.balance?.amount !== undefined) updateBalance(response.balance.amount);
	};

	const playRound = async (round: RgsRound) => {
		const bookEvents = parseZeusBookEvents(round.state);
		const hasMultipleReveals = hasMultipleRevealEvents(bookEvents);
		const hasPayout = Number(round.payoutMultiplier) > 0;
		const isBonusRound =
			hasMultipleReveals && (round.active === true || hasPayout);
		let deferredBalance: number | undefined;

		if (hasPayout && !isBonusRound) {
			const response = await requestEndRound({
				sessionID: getSessionID(),
				rgsUrl: getRgsUrl(),
			});
			if (response?.error) throw new Error('The Remote Game Server could not finish the round.');
			deferredBalance = response?.balance?.amount;
		}

		const wasFreeSpin = game.isFreeSpins;
		await playBookEvents(bookEvents);

		if (
			wasFreeSpin &&
			(stickyMysteries.size > 0 || currentMysteryPositions().length > 0) &&
			!mysteryRevealSeenThisRound
		) {
			throw new Error('The RGS book did not reveal all sticky Mysteries for this Free Spin.');
		}

		if (isBonusRound) await syncEndRound();
		else if (deferredBalance !== undefined) updateBalance(deferredBalance);

		game.statusMessage = game.isFreeSpins
			? `Free Spin ${Math.min(game.freeSpinsPlayed + 1, game.freeSpinsTotal)} of ${game.freeSpinsTotal}.`
			: 'Round complete.';
	};

	const handleSpin = async (turbo = false, bonus = false) => {
		turboSpin = turbo;
		if (game.isSpinning) return;
		const requiredAmount = bonus ? wallet.betAmount * 100 : wallet.betAmount;
		if (!game.isFreeSpins && requiredAmount > wallet.balanceAmount) {
			game.statusMessage = 'The selected play amount exceeds the available balance.';
			return;
		}
		errorMessage = '';
		game.isSpinning = true;
		game.totalWin = 0;
		game.payoutCallout = null;
		game.activeWinLine = null;
		try {
			const response = await requestBet({
				rgsUrl: getRgsUrl(),
				sessionID: getSessionID(),
				currency: wallet.currency,
				mode: wallet.activeBetModeKey,
				amount: bonus ? wallet.betAmount * 100 : wallet.betAmount,
			});
			if (response?.error) throw new Error('The Remote Game Server rejected the play request.');
			if (response?.balance?.amount !== undefined) updateBalance(response.balance.amount);
			if (!response?.round) throw new Error('The Remote Game Server returned no round.');
			await playRound(response.round as RgsRound);
		} catch {
			console.error('Zeus RGS round failed.');
			errorMessage = 'The game could not complete this round. Reload to continue.';
			game.statusMessage = errorMessage;
		} finally {
			game.mysteryPhase = null;
			game.activeWinLine = null;
			game.payoutCallout = null;
			for (const row of game.board) for (const cell of row) cell.isWin = false;
			if (game.isFreeSpins) {
				await timedSleep(FREE_SPIN_RESET_PAUSE_MS);
				for (const key of stickyMysteries.keys()) {
					const [reel, row] = key.split('-').map(Number);
					if (game.board[row]?.[reel]) {
						game.board[row][reel] = {
							...game.board[row][reel],
							symbol: 'MYSTERY',
							revealedAs: undefined,
							sticky: true,
							isRevealing: false,
						};
					}
				}
			}
			if (bonus && !game.isFreeSpins) wallet.activeBetModeKey = 'BASE';
			game.isSpinning = false;
		}
	};

	const buyBonus = async () => {
		if (game.isSpinning || game.isFreeSpins) return;
		const cost = wallet.betAmount * 100;
		if (cost > wallet.balanceAmount) {
			game.statusMessage = 'The selected feature cost exceeds the available balance.';
			return;
		}
		wallet.activeBetModeKey = 'bonus';
		await handleSpin(false, true);
	};

	const changeBet = (delta: number) => {
		if (game.isSpinning || game.isFreeSpins) return;
		const options = wallet.betAmountOptions;
		if (!options.length) return;
		let selectedIndex = options.reduce(
			(bestIndex, amount, index) =>
				Math.abs(amount - wallet.betAmount) < Math.abs(options[bestIndex] - wallet.betAmount)
					? index
					: bestIndex,
			0,
		);
		selectedIndex = Math.max(0, Math.min(options.length - 1, selectedIndex + delta));
		wallet.betAmount = options[selectedIndex];
	};

	const authenticate = async () => {
		try {
			const authenticateData = await requestAuthenticate({
				rgsUrl: getRgsUrl(),
				sessionID: getSessionID(),
				language: getLanguage(),
			});
			if (authenticateData?.error) {
				throw new Error('The Remote Game Server rejected this session.');
			}

			let resumeRound: RgsRound | null = null;
			if (authenticateData?.balance) {
				wallet.currency = authenticateData.balance.currency;
				stateBet.currency = authenticateData.balance.currency;
				updateBalance(authenticateData.balance.amount);
			}
			if (authenticateData?.config) {
				const options = (authenticateData.config.betLevels ?? []).map(
					(level) => level / API_AMOUNT_MULTIPLIER,
				);
				wallet.betAmountOptions = options;
				if (authenticateData.config.mode) {
					wallet.activeBetModeKey = authenticateData.config.mode;
				}
				const configuredDefault =
					typeof authenticateData.config.defaultBetLevel === 'number'
						? authenticateData.config.defaultBetLevel / API_AMOUNT_MULTIPLIER
						: options[0];
				if (configuredDefault !== undefined) {
					wallet.betAmount = configuredDefault;
				}
			}
			if (authenticateData?.round) {
				if (authenticateData.round.state) {
					resumeRound = authenticateData.round as RgsRound;
				}
				if (authenticateData.round.amount) {
					const amount = authenticateData.round.amount / API_AMOUNT_MULTIPLIER;
					wallet.betAmount = amount;
				}
				if (authenticateData.round.mode) {
					wallet.activeBetModeKey = authenticateData.round.mode;
				}
			}

			isAuthenticated = true;
			game.statusMessage = 'Remote Game Server connected.';
			if (!resumeRound) return;
			if (!resumeRound.active) {
				try {
					restoreInactiveRound(resumeRound);
				} catch {
					errorMessage = 'The previous round could not be restored. Reload to continue.';
					game.statusMessage = errorMessage;
					game.isSpinning = true;
				}
				return;
			}

			game.isSpinning = true;
			try {
				await playRound(resumeRound);
			} catch {
				errorMessage = 'The active round could not be resumed. Reload to continue.';
				game.statusMessage = errorMessage;
				game.isSpinning = true;
				return;
			}
			game.isSpinning = false;
			game.mysteryPhase = null;
		} catch {
			errorMessage = 'Authentication failed. Check the session details, then reload.';
			game.statusMessage = errorMessage;
		}
	};

	const restoreInactiveRound = (round: RgsRound) => {
		const events = parseZeusBookEvents(round.state);
		const lastReveal = [...events].reverse().find((event) => event.type === 'reveal');
		if (lastReveal && Array.isArray(lastReveal.board)) {
			game.board = normalizeZeusBoard(lastReveal.board, `resume-${nextRgsBoardId++}`);
			game.reelsLandedCount = ZEUS_MYSTERY.reels;
		}
		game.totalWin = toCredits(Number(round.payout ?? 0));
		game.statusMessage = 'Previous round restored from the Remote Game Server.';
	};

	onMount(() => {
		void authenticate();
	});

	const reloadPage = () => window.location.reload();
</script>

{#if isAuthenticated}
<ZeusMysteryScene
	board={game.board}
	bet={wallet.betAmount}
	balance={wallet.balanceAmount}
	totalWin={game.totalWin}
	freeSpinsRemaining={game.freeSpinsRemaining}
	freeSpinsTotal={game.freeSpinsTotal}
	freeSpinsPlayed={game.freeSpinsPlayed}
	isFreeSpins={game.isFreeSpins}
	showFreeSpinsWon={game.showFreeSpinsWon}
	isSpinning={game.isSpinning}
	isLocalPreview={false}
	socialMode={page.url.searchParams.get('social') === 'true'}
	currencyLabel={wallet.currency}
	reelsLandedCount={game.reelsLandedCount}
	mysteryPhase={game.mysteryPhase}
	activeWinLine={game.activeWinLine}
	payoutCallout={game.payoutCallout}
	statusMessage={errorMessage || game.statusMessage}
	onSpin={handleSpin}
	onBetChange={changeBet}
	onMysteryDemo={() => {}}
	onFreeSpinsDemo={() => {}}
	onBonusBuy={buyBonus}
/>
{:else}
	<main class="rgs-auth-status" role="status" aria-live="polite">
		<p>{errorMessage || 'Authenticating with the Remote Game Server…'}</p>
		{#if errorMessage}<button onclick={reloadPage}>Reload</button>{/if}
	</main>
{/if}

<style>
	.rgs-auth-status {
		min-height: 100vh;
		display: grid;
		align-content: center;
		justify-items: center;
		gap: 14px;
		padding: 24px;
		box-sizing: border-box;
		background: #111a20;
		color: #f4eddd;
		font: 14px/1.6 system-ui, sans-serif;
		text-align: center;
	}

	.rgs-auth-status button {
		border: 1px solid #c9ad6c;
		padding: 10px 18px;
		background: #28363a;
		color: #fff0c2;
		font: inherit;
		cursor: pointer;
	}
</style>
