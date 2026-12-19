<script lang="ts">
	import { onMount, tick } from 'svelte';
	import ZeusSymbol from '../components/zeus/ZeusSymbol.svelte';
	import { playZeusSfx } from './zeusSfx';

	type ReelCell = { symbol?: string; revealedAs?: string; sticky?: boolean };

	let {
		spinning,
		targetCols,
		onAllLanded
	}: {
		spinning: boolean;
		targetCols: ReelCell[][];
		onAllLanded?: () => void;
	} = $props();

	const fallback = ['ALPHA', 'DELTA', 'PI', 'PHI', 'HORN', 'PILLAR', 'SWORDS', 'WINGS', 'HELMET', 'WILD', 'SCATTER', 'MYSTERY'];
	let displayedCols = $state<ReelCell[][]>(Array.from({ length: 5 }, () => [
		{ symbol: 'ALPHA' }, { symbol: 'DELTA' }, { symbol: 'PI' }
	]));
	let running = $state(false);
	let initialized = $state(false);
	let strips = $state<HTMLDivElement[]>([]);
	let stripSymbols = $state<string[][]>(Array.from({ length: 5 }, () => fallback.slice(0, 18)));
	let teasingCols = $state<number[]>([]);
	let mysteryPhase = $state<'idle' | 'charge' | 'reveal'>('idle');
	let mysteryPositions = $state<{ reel: number; row: number }[]>([]);
	let mysteryRevealSymbol = $state('WILD');
	let mysteryRevealed = $state(false);
	let lastAnimatedSpinId = -1;
	let spinSequence = 0;
	let previousSpinning = false;
	let teaseAudioContext: AudioContext | null = null;
	const sleep = (duration: number) => new Promise((resolve) => setTimeout(resolve, duration));

	function targetCell(row: number, reel: number) {
		if (targetCols.length === 3) return targetCols[row]?.[reel];
		return targetCols[reel]?.[row];
	}

	function currentMysteryPositions() {
		const positions: { reel: number; row: number }[] = [];
		for (let row = 0; row < 3; row += 1) {
			for (let reel = 0; reel < 5; reel += 1) {
				const cell = targetCell(row, reel);
				if (cell?.symbol === 'MYSTERY' || (cell?.sticky && cell.symbol === 'MYSTERY')) {
					positions.push({ reel, row });
				}
			}
		}
		return positions;
	}

	function sharedMysterySymbol(positions: { reel: number; row: number }[]) {
		for (const { reel, row } of positions) {
			const revealedAs = targetCell(row, reel)?.revealedAs;
			if (revealedAs) return revealedAs;
		}
		const revealSymbols = ['ALPHA', 'DELTA', 'PI', 'PHI', 'HORN', 'PILLAR', 'SWORDS', 'WINGS', 'HELMET', 'WILD'];
		return revealSymbols[Math.floor(Math.random() * revealSymbols.length)];
	}

	function isMysteryOverlayPosition(reel: number, row: number) {
		return mysteryPhase !== 'idle' && mysteryPositions.some(
			(position) => position.reel === reel && position.row === row
		);
	}

	async function finishMysteryAndNotify(onFinished: () => void) {
		const positions = currentMysteryPositions();
		if (positions.length === 0) {
			onFinished();
			return;
		}
		mysteryPositions = positions;
		mysteryRevealSymbol = sharedMysterySymbol(positions);
		mysteryRevealed = false;
		await sleep(250);
		mysteryPhase = 'charge';
		void playZeusSfx('mystery_reveal').catch(() => undefined);
		await sleep(450);
		await tick();
		mysteryPhase = 'reveal';
		await sleep(130);
		mysteryRevealed = true;
		await tick();
		await sleep(130);
		await sleep(500);
		mysteryPhase = 'idle';
		mysteryPositions = [];
		mysteryRevealed = false;
		onFinished();
	}

	function targetColumn(col: number) {
		const target = targetCols.length === 3
			? targetCols.map((row) => row?.[col]).filter(Boolean)
			: targetCols[col];
		if (target?.length === 3) return target as ReelCell[];
		return displayedCols[col];
	}

	function randomSymbols(count: number) {
		return Array.from({ length: count }, (_, i) => fallback[(i * 5 + Math.floor(Math.random() * fallback.length)) % fallback.length]);
	}

	function secondScatterColumn(columns: ReelCell[][]) {
		let scatterCount = 0;
		for (let col = 0; col < 5; col += 1) {
			const column = columns.length === 3
				? columns.map((row) => row?.[col]).filter(Boolean) as ReelCell[]
				: columns[col];
			for (const cell of column ?? []) {
				if (cell.symbol !== 'SCATTER') continue;
				scatterCount += 1;
				if (scatterCount === 2) return col;
			}
		}
		return -1;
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

	async function startSpin(spinId: number) {
		if (running || spinId === lastAnimatedSpinId) return;
		lastAnimatedSpinId = spinId;
		running = true;
		teasingCols = [];
		stripSymbols = Array.from({ length: 5 }, (_, col) => {
			const target = targetColumn(col).map((cell) => cell.symbol ?? fallback[col]);
			const previous = displayedCols[col].map((cell) => cell.symbol ?? fallback[col]);
			return [...target, ...randomSymbols(12), ...previous];
		});
		const secondScatterCol = secondScatterColumn(targetCols);
		await tick();
		for (const strip of strips) {
			strip.getAnimations().forEach((animation) => animation.cancel());
			strip.style.transform = 'translate3d(0, -500%, 0)';
		}

		requestAnimationFrame(() => {
			let landed = 0;
			for (let col = 0; col < 5; col += 1) {
				const strip = strips[col];
				if (!strip) continue;
				strip.getAnimations().forEach((animation) => animation.cancel());
				// Moving the strip by -500% of its viewport-height box advances 15 three-row cells.
				const baseDuration = 950 + col * 200;
				const duration = secondScatterCol >= 0 && secondScatterCol < 4 && col > secondScatterCol
					? baseDuration + (col - secondScatterCol) * 1400
					: baseDuration;
				const animation = strip.animate([
					{ transform: 'translate3d(0, -500%, 0)' },
					{ transform: 'translate3d(0, 1%, 0)', offset: 0.92 },
					{ transform: 'translate3d(0, 0, 0)' }
				], {
					duration,
					easing: col > secondScatterCol && secondScatterCol >= 0
						? 'cubic-bezier(0.12, 0.75, 0.12, 1)'
						: 'cubic-bezier(0.22, 1, 0.36, 1)',
					fill: 'forwards'
				});
				animation.onfinish = () => {
					void playZeusSfx('reel_stop').catch(() => undefined);
					if (col === secondScatterCol && secondScatterCol < 4) {
						teasingCols = Array.from({ length: 5 }, (_, c) => c).filter((c) => c > secondScatterCol);
						startTeaseSound();
					}
					teasingCols = teasingCols.filter((c) => c !== col);
					landed += 1;
					if (landed === 5) {
						displayedCols = Array.from({ length: 5 }, (_, col) => targetColumn(col).map((cell) => ({ ...cell })));
						running = false;
						void finishMysteryAndNotify(() => onAllLanded?.());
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
		const initial = targetCols;
		if (initial?.length === 3) {
			displayedCols = Array.from({ length: 5 }, (_, col) =>
				initial.map((row) => row?.[col]).filter(Boolean).map((cell) => ({ ...cell }))
			);
		}
		stripSymbols = Array.from({ length: 5 }, (_, col) => [
			...displayedCols[col].map((cell) => cell.symbol ?? fallback[col]),
			...randomSymbols(15)
		]);
		initialized = true;
	});
</script>

<div class="waapi-reels" aria-label="Five reels by three rows">
	{#each Array(5) as _, col}
		<div class="reel-clip" class:teasing={teasingCols.includes(col)}>
			<div class="symbol-strip" bind:this={strips[col]}>
				{#each stripSymbols[col] as symbol, row}
					<div
						class="strip-cell"
						class:mystery-underlying-hidden={row < 3 && isMysteryOverlayPosition(col, row)}
					>
						<ZeusSymbol symbol={symbol as never} />
					</div>
				{/each}
			</div>
		</div>
	{/each}
	{#if mysteryPhase !== 'idle'}
		<div class="mystery-overlay" aria-hidden="true">
			{#each mysteryPositions as position}
				<div
					class="mystery-tile"
					class:charge={mysteryPhase === 'charge'}
					class:revealing={mysteryPhase === 'reveal'}
					class:sticky={targetCell(position.row, position.reel)?.sticky}
					style={`left:${position.reel * 20}%;top:${position.row * 33.3333}%;`}
				>
					<img
						class="mystery-symbol"
						src={mysteryPhase === 'reveal' && mysteryRevealed
							? `/${mysteryRevealSymbol}.png`
							: '/MYSTERY.png'}
						alt={mysteryPhase === 'reveal' && mysteryRevealed ? mysteryRevealSymbol : 'Mystery'}
					/>
				</div>
			{/each}
		</div>
	{/if}
</div>

<style>
	.waapi-reels { position:absolute;inset:0;z-index:8;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));overflow:hidden;pointer-events:none;contain:layout paint; }
	.reel-clip { position:relative;height:100%;overflow:hidden; }
	.reel-clip.teasing { z-index:2;box-shadow:inset 0 0 0 3px #ffd84a,inset 0 0 12px 5px #ffd84a,0 0 14px 3px #35dfff,0 0 24px 7px rgba(53,223,255,.72);animation:tease-pulse .7s ease-in-out infinite alternate; }
	@keyframes tease-pulse { from { filter:brightness(1); } to { filter:brightness(1.22); } }
	.symbol-strip { position:absolute;left:0;right:0;top:0;height:100%;display:flex;flex-direction:column;will-change:transform;transform:translate3d(0,-500%,0); }
	.strip-cell { flex:0 0 33.3333%;height:33.3333%;display:grid;place-items:center; }
	.strip-cell :global(.symbol-art) { width:82%;height:82%;object-fit:contain; }
	.strip-cell.mystery-underlying-hidden :global(.symbol-art) { opacity:0!important; }
	.mystery-overlay { position:absolute;inset:0;z-index:20;pointer-events:none; }
	.mystery-tile { position:absolute;width:20%;height:33.3333%;display:grid;place-items:center;border:2px solid transparent;box-sizing:border-box;background:transparent; }
	.mystery-symbol { width:82%;height:82%;object-fit:contain;background:transparent;user-select:none; }
	.mystery-tile.charge .mystery-symbol { animation:mystery-charge 450ms ease-in-out infinite alternate; }
	.mystery-tile.charge::after { content:'✦';position:absolute;right:8%;top:-4%;color:#fff;font-size:22px;text-shadow:0 0 5px #fff,0 0 12px #63efff;animation:spark .28s linear infinite alternate; }
	.mystery-tile.revealing .mystery-symbol { animation:mystery-pop 260ms cubic-bezier(.2,.9,.2,1.2) both,mystery-flash 260ms ease-out both; }
	.mystery-tile.sticky { border-color:#f7d978;box-shadow:inset 0 0 13px rgba(247,217,120,.7),0 0 13px rgba(247,217,120,.55); }
	@keyframes mystery-charge { from { filter:drop-shadow(0 0 12px #00E5FF) brightness(1.3); } to { filter:drop-shadow(0 0 22px #00E5FF) brightness(1.55); } }
	@keyframes spark { from { transform:rotate(-18deg) scale(.7); } to { transform:rotate(18deg) scale(1.25); } }
	@keyframes mystery-pop { 0% { transform:scale(.65); } 58% { transform:scale(1.12); } 100% { transform:scale(1); } }
	@keyframes mystery-flash { 0%,100% { filter:brightness(1); } 50% { filter:brightness(2) drop-shadow(0 0 14px #fff); } }
</style>
