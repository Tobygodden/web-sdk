<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { playZeusSfx } from './zeusSfx';

	type ReelCell = { symbol?: string; revealedAs?: string; sticky?: boolean };
	type Coordinate = { col: number; row: number };

	let {
		spinning,
		targetCols,
		isFreeSpins = false,
		onAllLanded
	}: {
		spinning: boolean;
		targetCols: ReelCell[][];
		isFreeSpins?: boolean;
		onAllLanded?: () => void;
	} = $props();

	const fallback = ['ALPHA', 'DELTA', 'PI', 'PHI', 'HORN', 'PILLAR', 'SWORDS', 'WINGS', 'HELMET', 'WILD', 'SCATTER', 'MYSTERY'];
	const revealSymbols = ['ALPHA', 'DELTA', 'PI', 'PHI', 'HORN', 'PILLAR', 'SWORDS', 'WINGS', 'HELMET', 'WILD'];
	const sleep = (duration: number) => new Promise((resolve) => setTimeout(resolve, duration));

	let displayBoard = $state<string[][]>(Array.from({ length: 5 }, (_, col) =>
		Array.from({ length: 3 }, (_, row) => fallback[(col * 3 + row) % fallback.length])
	));
	let stickyCoords = $state<Coordinate[]>([]);
	let mysteryPhase = $state<'idle' | 'charge' | 'revealed'>('idle');
	let revealedCoords = $state<Coordinate[]>([]);
	let running = $state(false);
	let initialized = $state(false);
	let strips = $state<HTMLDivElement[]>([]);
	let lastAnimatedSpinId = -1;
	let spinSequence = 0;
	let previousSpinning = false;
	let teaseAudioContext: AudioContext | null = null;

	function randomSymbol(col: number, row: number) {
		return fallback[(col * 5 + row + Math.floor(Math.random() * fallback.length)) % fallback.length];
	}

	function randomBoard() {
		return Array.from({ length: 5 }, (_, col) =>
			Array.from({ length: 3 }, (_, row) => randomSymbol(col, row))
		);
	}

	function landedBoard() {
		if (targetCols.length === 3) {
			return Array.from({ length: 5 }, (_, col) =>
				Array.from({ length: 3 }, (_, row) => targetCols[row]?.[col]?.symbol ?? fallback[col])
			);
		}
		return Array.from({ length: 5 }, (_, col) =>
			Array.from({ length: 3 }, (_, row) => targetCols[col]?.[row]?.symbol ?? fallback[col])
		);
	}

	function targetCell(col: number, row: number) {
		if (targetCols.length === 3) return targetCols[row]?.[col];
		return targetCols[col]?.[row];
	}

	function mysteryPositions(board: string[][]) {
		const positions: Coordinate[] = [];
		for (let col = 0; col < 5; col += 1) {
			for (let row = 0; row < 3; row += 1) {
				if (board[col]?.[row] === 'MYSTERY') positions.push({ col, row });
			}
		}
		return positions;
	}

	function coordinateKey({ col, row }: Coordinate) {
		return `${col}-${row}`;
	}

	function sharedMysterySymbol(positions: Coordinate[]) {
		for (const { col, row } of positions) {
			const revealedAs = targetCell(col, row)?.revealedAs;
			if (revealedAs) return revealedAs;
		}
		return revealSymbols[Math.floor(Math.random() * revealSymbols.length)];
	}

	function startTeaseSound() {
		try {
			teaseAudioContext ??= new AudioContext();
			const context = teaseAudioContext;
			void context.resume();
			const oscillator = context.createOscillator();
			const gain = context.createGain();
			const now = context.currentTime;
			oscillator.type = 'sawtooth';
			oscillator.frequency.setValueAtTime(90, now);
			oscillator.frequency.exponentialRampToValueAtTime(260, now + 1.4);
			gain.gain.setValueAtTime(0.0001, now);
			gain.gain.exponentialRampToValueAtTime(0.035, now + 0.18);
			gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.4);
			oscillator.connect(gain).connect(context.destination);
			oscillator.start(now);
			oscillator.stop(now + 1.45);
		} catch {
			// Audio enhancement is optional when browser audio policies block it.
		}
	}

	function secondScatterColumn(board: string[][]) {
		let scatterCount = 0;
		for (let col = 0; col < 5; col += 1) {
			for (let row = 0; row < 3; row += 1) {
				if (board[col]?.[row] !== 'SCATTER') continue;
				scatterCount += 1;
				if (scatterCount === 2) return col;
			}
		}
		return -1;
	}

	async function revealMysteries() {
		let board = landedBoard();
		if (isFreeSpins) {
			board = board.map((column) => [...column]);
			for (const { col, row } of stickyCoords) board[col][row] = 'MYSTERY';
			const mysteryKeys = new Set(mysteryPositions(board).map(coordinateKey));
			for (const position of mysteryPositions(board)) {
				if (!stickyCoords.some((sticky) => coordinateKey(sticky) === coordinateKey(position))) {
					stickyCoords = [...stickyCoords, position];
				}
			}
			for (let col = 0; col < 5; col += 1) {
				for (let row = 0; row < 3; row += 1) {
					if (mysteryKeys.has(`${col}-${row}`)) board[col][row] = 'MYSTERY';
				}
			}
		}
		displayBoard = board;

		const positions = mysteryPositions(displayBoard);
		if (positions.length === 0) {
			onAllLanded?.();
			return;
		}

		await sleep(250);
		mysteryPhase = 'charge';
		void playZeusSfx('mystery_reveal').catch(() => undefined);
		await sleep(450);
		const revealedSymbol = sharedMysterySymbol(positions);
		const keys = new Set(positions.map(coordinateKey));
		displayBoard = displayBoard.map((column, col) =>
			column.map((symbol, row) => keys.has(`${col}-${row}`) ? revealedSymbol : symbol)
		);
		revealedCoords = positions;
		mysteryPhase = 'revealed';
		await sleep(250);
		await sleep(500);
		mysteryPhase = 'idle';
		revealedCoords = [];
		onAllLanded?.();
	}

	async function startSpin(spinId: number) {
		if (running || spinId === lastAnimatedSpinId) return;
		lastAnimatedSpinId = spinId;
		running = true;
		mysteryPhase = 'idle';
		if (isFreeSpins) {
			displayBoard = displayBoard.map((column, col) =>
				column.map((symbol, row) =>
					stickyCoords.some((sticky) => sticky.col === col && sticky.row === row) ? 'MYSTERY' : symbol
				)
			);
		}
		displayBoard = randomBoard();
		const board = landedBoard();
		const secondScatterCol = secondScatterColumn(board);
		await tick();

		requestAnimationFrame(() => {
			let landed = 0;
			for (let col = 0; col < 5; col += 1) {
				const strip = strips[col];
				if (!strip) continue;
				strip.getAnimations().forEach((animation) => animation.cancel());
				const baseDuration = 950 + col * 200;
				const duration = secondScatterCol >= 0 && secondScatterCol < 4 && col > secondScatterCol
					? baseDuration + (col - secondScatterCol) * 1400
					: baseDuration;
				const animation = strip.animate([
					{ transform: 'translate3d(0, 0, 0)' },
					{ transform: 'translate3d(0, 8%, 0)', offset: 0.92 },
					{ transform: 'translate3d(0, 0, 0)' }
				], {
					duration,
					easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
					fill: 'forwards'
				});
				animation.onfinish = () => {
					void playZeusSfx('reel_stop').catch(() => undefined);
					if (col === secondScatterCol && secondScatterCol < 4) startTeaseSound();
					landed += 1;
					if (landed === 5) {
						running = false;
						void revealMysteries();
					}
				};
			}
		});
	}

	$effect(() => {
		if (!initialized) return;
		if (spinning && !previousSpinning) {
			spinSequence += 1;
			void startSpin(spinSequence);
		} else if (!spinning) {
			running = false;
		}
		previousSpinning = spinning;
	});

	onMount(() => {
		const initial = landedBoard();
		displayBoard = initial;
		initialized = true;
	});
</script>

<div class="waapi-reels" aria-label="Five reels by three rows">
	{#each Array(5) as _, col}
		<div class="reel-clip" bind:this={strips[col]}>
			<div class="symbol-strip">
				{#each Array(3) as _, row}
					<div
						class="strip-cell"
						class:mystery-charge={mysteryPhase === 'charge' && displayBoard[col]?.[row] === 'MYSTERY'}
						class:mystery-revealed={mysteryPhase === 'revealed' && revealedCoords.some((position) => position.col === col && position.row === row)}
					>
						<img
							class="symbol-art"
							src={`./${displayBoard[col]?.[row] ?? fallback[col]}.png`}
							alt={displayBoard[col]?.[row] ?? fallback[col]}
							draggable="false"
						/>
					</div>
				{/each}
			</div>
		</div>
	{/each}
</div>

<style>
	.waapi-reels { position:absolute;inset:0;z-index:8;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));overflow:hidden;pointer-events:none;contain:layout paint; }
	.reel-clip { position:relative;height:100%;overflow:hidden; }
	.symbol-strip { position:absolute;inset:0;display:flex;flex-direction:column;will-change:transform; }
	.strip-cell { flex:0 0 33.3333%;height:33.3333%;display:grid;place-items:center;background:transparent;transform-origin:center; }
	.symbol-art { width:82%;height:82%;object-fit:contain;background:transparent; }
	.strip-cell.mystery-charge .symbol-art { animation:mystery-charge 450ms ease-in-out alternate infinite; }
	.strip-cell.mystery-revealed { animation:mystery-pop 250ms cubic-bezier(.2,.9,.2,1.2) both,mystery-flash 250ms ease-out both; }
	@keyframes mystery-charge { from { filter:drop-shadow(0 0 12px #00E5FF) brightness(1.3); } to { filter:drop-shadow(0 0 22px #00E5FF) brightness(1.55); } }
	@keyframes mystery-pop { 0% { transform:scale(.75); } 58% { transform:scale(1.08); } 100% { transform:scale(1); } }
	@keyframes mystery-flash { 0%,100% { filter:brightness(1); } 50% { filter:brightness(2) drop-shadow(0 0 14px #fff); } }
</style>
