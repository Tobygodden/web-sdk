<script lang="ts">
	import { onDestroy, onMount } from 'svelte';
	import ZeusSymbol from './ZeusSymbol.svelte';

	type ReelCell = { symbol?: string; revealedAs?: string; sticky?: boolean };

	let {
		spinning,
		turbo,
		board,
		onReelStop
	}: {
		spinning: boolean;
		turbo: boolean;
		board?: ReelCell[][];
		onReelStop?: (column: number) => void;
	} = $props();

	let host: HTMLDivElement;
	let frame = 0;
	let started = false;
	let destroyed = false;
	let spinStarted = 0;
	let strips: HTMLDivElement[] = [];
	let finished = $state(false);
	let reelSymbols = $state(Array.from({ length: 5 }, () => Array.from({ length: 3 }, (_, i) => ['ALPHA', 'DELTA', 'PI'][i])));
	const stopped = new Set<number>();
	const stopTimes = [950, 1150, 1350, 1550, 1750];
	const fallback = ['ALPHA', 'DELTA', 'PI', 'PHI', 'HORN', 'PILLAR', 'SWORDS', 'WINGS', 'HELMET', 'WILD', 'SCATTER', 'MYSTERY'];

	function stopAt(col: number) {
		return turbo ? stopTimes[col] * 0.72 : stopTimes[col];
	}

	function boardColumn(col: number) {
		return (board ?? []).map((row) => row?.[col]?.symbol).filter(Boolean) as string[];
	}

	function currentIdle(col: number) {
		const target = boardColumn(col);
		return target.length === 3 ? target : reelSymbols[col].slice(0, 3);
	}

	function linearStrip(previous: string[], target: string[]) {
		const outcomes = target.length === 3 ? target : previous;
		const cells = [...outcomes];
		for (let i = 0; i < 12; i += 1) {
			cells.push(fallback[(i * 5 + outcomes.join('').length) % fallback.length]);
		}
		cells.push(previous[0] ?? fallback[0], previous[1] ?? fallback[1], previous[2] ?? fallback[2]);
		return cells;
	}

	function animate(now: number) {
		if (!started || destroyed) return;
		const elapsed = now - spinStarted;
		const cellHeight = (host?.clientHeight || 1) / 3;
		for (let col = 0; col < strips.length; col += 1) {
			const strip = strips[col];
			if (!strip) continue;
			const duration = stopAt(col);
			let y = -15 * cellHeight;
			let moving = elapsed < duration;
			if (elapsed < 90) {
				const p = elapsed / 90;
				y = -15 * cellHeight - 14 * (1 - Math.pow(1 - p, 3));
			} else if (elapsed < duration) {
				const p = Math.min(1, (elapsed - 90) / (duration - 90));
				const eased = p < 0.5
					? 4 * p * p * p
					: 1 - Math.pow(-2 * p + 2, 3) / 2;
				y = -15 * cellHeight * (1 - eased);
			} else if (elapsed < duration + 130) {
				const p = (elapsed - duration) / 130;
				const spring = 18 * (1 - p) * Math.exp(-7 * p);
				y = spring;
			} else {
				y = 0;
				moving = false;
			}
			strip.style.transform = `translate3d(0, ${y}px, 0)`;
			strip.style.filter = moving ? 'blur(1.5px)' : 'none';

			if (elapsed >= duration && !stopped.has(col)) {
				stopped.add(col);
				onReelStop?.(col);
			}
		}
		if (stopped.size === 5) {
			setTimeout(() => { finished = true; }, 130);
		}
		frame = requestAnimationFrame(animate);
	}

	$effect(() => {
		if (!spinning && reelSymbols.some((cells) => cells.length === 18)) {
			reelSymbols = reelSymbols.map((_, col) => {
				const outcome = boardColumn(col);
				return outcome.length === 3 ? outcome : reelSymbols[col].slice(0, 3);
			});
		}
	});

	$effect(() => {
		if (spinning && host && !started) {
			started = true;
			finished = false;
			spinStarted = performance.now();
			stopped.clear();
			const previousSymbols = reelSymbols.map((cells) => cells.slice(0, 3));
			reelSymbols = reelSymbols.map((_, col) => {
				const previous = previousSymbols[col];
				const target = boardColumn(col).length === 3 ? boardColumn(col) : previous;
				return linearStrip(previous, target);
			});
			cancelAnimationFrame(frame);
			requestAnimationFrame(() => {
				frame = requestAnimationFrame(animate);
			});
		} else if (!spinning && started) {
			started = false;
			cancelAnimationFrame(frame);
		}
	});

	onMount(() => {
		reelSymbols = reelSymbols.map((_, col) => {
			const outcome = boardColumn(col);
			return outcome.length === 3 ? outcome : reelSymbols[col];
		});
		if (spinning) {
			started = true;
			spinStarted = performance.now();
			frame = requestAnimationFrame(animate);
		}
	});

	onDestroy(() => {
		destroyed = true;
		cancelAnimationFrame(frame);
	});
</script>

{#if finished}
	<div class="static-reel-grid" aria-label="Five reels by three rows">
		{#each Array(5) as _, col}
			<div class="reel-column">
				{#each Array(3) as _, row}
					{@const cell = board?.[row]?.[col]}
					<div class="symbol-cell">{#if cell?.symbol}<ZeusSymbol symbol={cell.symbol as never} revealedAs={cell.revealedAs as never | undefined} />{/if}</div>
				{/each}
			</div>
		{/each}
	</div>
{:else}
	<div class="reel-engine" bind:this={host} aria-hidden="true">
		{#each Array(5) as _, col}
			<div class="reel-clip">
				<div class="symbol-strip" class:spinning-strip={reelSymbols[col].length === 18} bind:this={strips[col]} data-column={col} style={`transform: translate3d(0, ${-(15 * ((host?.clientHeight || 0) / 3))}px, 0)`}>
					{#each reelSymbols[col] as symbol}
						<div class="strip-tile"><img class="moving-symbol" src={`/${symbol}.png`} alt="" draggable="false" /></div>
					{/each}
				</div>
			</div>
		{/each}
	</div>
{/if}

<style>
	.reel-engine { position:absolute;inset:0;z-index:8;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));overflow:hidden;pointer-events:none;contain:layout paint; }
	.reel-clip { position:relative;height:100%;overflow:hidden; }
	.symbol-strip { position:absolute;inset:0 0 auto;height:100%;display:flex;flex-direction:column;will-change:transform,filter;backface-visibility:hidden;transform:translate3d(0,0,0); }
	.symbol-strip.spinning-strip { height:600%; }
	.strip-tile { flex:0 0 33.333333%;height:33.333333%;display:grid;place-items:center; }
	.symbol-strip.spinning-strip .strip-tile { flex:0 0 16.666667%;height:16.666667%; }
	.strip-tile img { width:82%;height:82%;object-fit:contain; }
	.static-reel-grid { position:absolute;inset:0;z-index:8;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));background:#faf4e6; }
	.reel-column { display:grid;grid-template-rows:repeat(3,minmax(0,1fr)); }
	.symbol-cell { display:grid;place-items:center;overflow:hidden; }
	.symbol-cell :global(.symbol-art) { width:82%;height:82%;object-fit:contain; }
</style>
