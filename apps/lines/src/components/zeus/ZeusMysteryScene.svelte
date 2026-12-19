<script lang="ts">
	import { onMount } from 'svelte';
	import ZeusSymbol from './ZeusSymbol.svelte';
	import ZeusReels from '../../lib/ZeusReels.svelte';
	import {
		ZEUS_MYSTERY,
		ZEUS_SYMBOLS,
		PAYTABLE,
		SCATTER_PAYS,
		GAME_RULES,
		SOCIAL_GAME_RULES,
		SOCIAL_MODE_COPY,
		GENERAL_DISCLAIMER,
		LOCAL_MOCK_NOTICE,
		filterSocialModeText,
		type ZeusSymbol as ZeusSymbolType,
		type PayingSymbol
	} from '../../game/zeusMysteryConfig';
	import type { ZeusMysterySceneProps, ZeusCell } from '../../game/zeusMysteryTypes';
	import { playZeusSound, setZeusAudioMuted, startZeusMusic, setZeusFeatureMusic, setZeusMusicDuck, prewarmZeusAudio } from '../../game/zeusMysteryAudio';
	import { initializeZeusSfx, playZeusSfx, stopZeusSfx } from '../../lib/zeusSfx';
	import { numberToCurrencyString } from 'utils-shared/amount';

	let {
		board,
		bet,
		balance,
		totalWin,
		freeSpinsRemaining,
		freeSpinsTotal,
		freeSpinsPlayed,
		isFreeSpins,
		showFreeSpinsWon,
		isSpinning,
		isLocalPreview,
		socialMode,
		currencyLabel,
		reelsLandedCount,
		mysteryPhase,
		activeWinLine,
		payoutCallout,
		statusMessage,
		onSpin,
		onBetChange,
		onMysteryDemo,
		onFreeSpinsDemo,
		onBonusBuy
	}: ZeusMysterySceneProps = $props();

	let infoOpen = $state(false);
	let devOpen = $state(false);
	let muted = $state(false);
	let audioReady = $state(false);
	let activeTab = $state<'paytable' | 'rules'>('paytable');
	let turboSpin = $state(false);
	let bonusModalOpen = $state(false);
	let celebration = $state<{ title: string; target: number } | null>(null);
	let celebrationValue = $state(0);
	let celebrationTimer: ReturnType<typeof setInterval> | undefined;
	let freeSpinsCompleteSummary = $state(false);
	let wasInFreeSpins = false;
	let previousCelebrationTotal = 0;
	let autoFreeSpinTimer: ReturnType<typeof setTimeout> | undefined;
	let previousReelCount = 0;
	let previousMysteryPhase: 'charge' | 'reveal' | null = null;
	let previousCalloutKey = '';
	let previousFreeSpinAnnouncement = false;
	let previousScatterAnticipation = false;
	let sfxStatus = $state('Initializing…');
	const payingSymbols = ZEUS_SYMBOLS.filter(
		(symbol): symbol is PayingSymbol => !['WILD', 'SCATTER', 'MYSTERY'].includes(symbol)
	);
	const safeSocialMode = $derived(
		socialMode || ['XGC', 'XSC'].includes(currencyLabel.toUpperCase())
	);
	const visibleRules = $derived(safeSocialMode ? SOCIAL_GAME_RULES : GAME_RULES);
	const filtered = (text: string) => (safeSocialMode ? filterSocialModeText(text) : text);

	onMount(() => {
		audioReady = true;
		startZeusMusic(false);
		const unlockAudio = () => {
			startZeusMusic(false);
			prewarmZeusAudio();
			void initializeZeusSfx();
		};
		const updateSfxStatus = (event: Event) =>
			(sfxStatus = (event as CustomEvent<string>).detail ?? ((window as Window & { __sfxStatus?: string }).__sfxStatus ?? 'Unknown'));
		window.addEventListener('zeus-sfx-status', updateSfxStatus);
		window.addEventListener('pointerdown', unlockAudio, { once: true });
		window.addEventListener('click', unlockAudio, { once: true });
		window.addEventListener('keydown', unlockAudio, { once: true });
		sfxStatus = (window as Window & { __sfxStatus?: string }).__sfxStatus ?? 'Initializing…';
		return () => {
			window.removeEventListener('zeus-sfx-status', updateSfxStatus);
			window.removeEventListener('pointerdown', unlockAudio);
			window.removeEventListener('click', unlockAudio);
			window.removeEventListener('keydown', unlockAudio);
		};
	});

	$effect(() => {
		setZeusFeatureMusic(isFreeSpins);
	});

	$effect(() => {
		if (reelsLandedCount >= ZEUS_MYSTERY.reels) stopZeusSfx('reel_spin');
	});

	$effect(() => {
		if (!audioReady) return;
		if (!isSpinning) {
			previousReelCount = 0;
			return;
		}
		while (previousReelCount < reelsLandedCount) {
			const landed = visibleRows.flatMap((row) => row[previousReelCount]).filter(Boolean);
			if (landed.some((cell) => cell?.symbol === 'SCATTER' || cell?.symbol === 'MYSTERY')) {
				playZeusSound('scatterPing');
			}
			previousReelCount += 1;
		}
	});

	$effect(() => {
		if (!audioReady) return;
		if (mysteryPhase !== previousMysteryPhase) {
			if (mysteryPhase === 'charge') playZeusSound('mysteryCharge');
			if (mysteryPhase === 'reveal') {
				void playZeusSfx('mystery_reveal').catch(() => undefined);
				playZeusSound('thunder');
			}
			previousMysteryPhase = mysteryPhase;
		}
	});

	$effect(() => {
		if (!audioReady) return;
		const key = payoutCallout
			? `${payoutCallout.label}:${payoutCallout.amount}:${payoutCallout.lineNumber ?? ''}`
			: '';
		if (key && key !== previousCalloutKey) void playZeusSfx('win_fanfare').catch(() => undefined);
		previousCalloutKey = key;
	});

	$effect(() => {
		if (!audioReady) return;
		if (showFreeSpinsWon && !previousFreeSpinAnnouncement) playZeusSound('freeSpins');
		previousFreeSpinAnnouncement = showFreeSpinsWon;
	});

	$effect(() => {
		if (!audioReady) return;
		if (scatterAnticipation && !previousScatterAnticipation) playZeusSound('suspense');
		previousScatterAnticipation = scatterAnticipation;
	});

	function handleSpin() {
		if (isSpinning) return;
		prewarmZeusAudio();
		void initializeZeusSfx();
		void playZeusSfx('reel_spin').catch(() => undefined);
		playZeusSound('spin');
		startZeusMusic(isFreeSpins);
		onSpin(turboSpin);
	}

	function testSfx() {
		prewarmZeusAudio();
		void playZeusSfx('reel_stop').catch(() => undefined);
		void playZeusSfx('win_fanfare').catch(() => undefined);
	}

	function testThud() {
		void initializeZeusSfx();
		void playZeusSfx('reel_stop').catch(() => undefined);
	}

	function startCelebration(title: string, target: number) {
		if (celebrationTimer) clearInterval(celebrationTimer);
		celebration = { title, target };
		celebrationValue = 0;
		const started = performance.now();
		celebrationTimer = setInterval(() => {
			const progress = Math.min(1, (performance.now() - started) / 900);
			celebrationValue = target * (1 - Math.pow(1 - progress, 3));
			if (progress >= 1) {
				celebrationValue = target;
				if (celebrationTimer) clearInterval(celebrationTimer);
				celebrationTimer = undefined;
			}
		}, 30);
	}

	function skipCelebration() {
		if (!celebration) return;
		if (celebrationTimer) clearInterval(celebrationTimer);
		celebrationTimer = undefined;
		celebrationValue = celebration.target;
		celebration = null;
	}

	$effect(() => {
		if (!isFreeSpins && wasInFreeSpins && freeSpinsTotal > 0) {
			freeSpinsCompleteSummary = true;
		}
		wasInFreeSpins = isFreeSpins;
	});

	$effect(() => {
		if (isFreeSpins && freeSpinsRemaining > 0 && !isSpinning) {
			autoFreeSpinTimer = setTimeout(handleSpin, 100);
			return () => {
				if (autoFreeSpinTimer) clearTimeout(autoFreeSpinTimer);
			};
		}
	});

	$effect(() => {
		if (totalWin <= 0) {
			previousCelebrationTotal = 0;
			return;
		}
		if (isSpinning || totalWin === previousCelebrationTotal) return;
		const ratio = bet > 0 ? totalWin / bet : 0;
		let title = '';
		if (ratio >= 100) title = 'EPIC WIN';
		else if (ratio >= 40) title = 'MEGA WIN';
		else if (ratio >= 15) title = 'BIG WIN';
		else if (ratio >= 5) title = 'NICE WIN';
		if (title) {
			playZeusSound('coinShower');
			setZeusMusicDuck(true);
			startCelebration(title, totalWin);
			setTimeout(() => setZeusMusicDuck(false), 2600);
		}
		previousCelebrationTotal = totalWin;
	});

	function toggleMute() {
		muted = !muted;
		setZeusAudioMuted(muted);
	}

	let visibleRows = $derived.by(() => {
		if (!board?.length) return [];
		// Accept either row-major (3 × 5) or reel-major (5 × 3) preview boards.
		if (board.length === ZEUS_MYSTERY.reels && board[0]?.length === ZEUS_MYSTERY.rows) {
			return Array.from({ length: ZEUS_MYSTERY.rows }, (_, row) =>
				Array.from({ length: ZEUS_MYSTERY.reels }, (_, reel) => board[reel]?.[row])
			);
		}
		return board.slice(0, ZEUS_MYSTERY.rows).map((row) => row.slice(0, ZEUS_MYSTERY.reels));
	});
	const scatterAnticipation = $derived(
		isSpinning &&
			reelsLandedCount < ZEUS_MYSTERY.reels &&
			visibleRows.reduce((count, row) =>
				count + row.slice(0, 4).filter((cell) => cell?.symbol === 'SCATTER').length,
			0) >= 2
	);

	function cellLabel(cell: ZeusCell | undefined) {
		if (!cell) return 'Empty reel position';
		return cell.symbol === 'MYSTERY' && cell.revealedAs
			? `Mystery revealed as ${cell.revealedAs}${cell.sticky ? ', locked' : ''}`
			: `${cell.symbol}${cell.sticky ? ', locked' : ''}`;
	}

	function money(value: number) {
		return Number.isFinite(value) ? numberToCurrencyString(value) : numberToCurrencyString(0);
	}

	function linePoints(positions: { reel: number; row: number }[]) {
		return positions.map(({ reel, row }) => `${50 + reel * 100},${50 + row * 100}`).join(' ');
	}
</script>

<svelte:head>
	<title>{ZEUS_MYSTERY.title} — Local Preview</title>
	<meta name="description" content="A local development preview of an original Greek-myth slot prototype." />
</svelte:head>

<main class="scene" class:feature-active={isFreeSpins || showFreeSpinsWon} class:anticipation={scatterAnticipation} class:turbo={turboSpin}>
	<div class="atmosphere" aria-hidden="true"><i class="cloud c1"></i><i class="cloud c2"></i></div>
	<div class="storm-sky" aria-hidden="true">
		<img src="/scene_bg.png" alt="" />
		<svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
			<defs>
				<linearGradient id="skywash" x2="0" y2="1">
					<stop stop-color="#172a3a" />
					<stop offset=".56" stop-color="#35434a" />
					<stop offset="1" stop-color="#171e24" />
				</linearGradient>
				<radialGradient id="stormlight">
					<stop stop-color="#d6b875" stop-opacity=".36" />
					<stop offset="1" stop-color="#d6b875" stop-opacity="0" />
				</radialGradient>
				<linearGradient id="bolt" x2="0" y2="1">
					<stop stop-color="#fff1bf" stop-opacity=".9" />
					<stop offset="1" stop-color="#fff1bf" stop-opacity="0" />
				</linearGradient>
			</defs>
			<rect width="1440" height="900" fill="url(#skywash)" />
			<ellipse cx="760" cy="315" rx="590" ry="350" fill="url(#stormlight)" />
			<path d="M190 216c151-95 255-20 362-84 103-62 202-49 279 9 128-20 211 28 275 94-149-28-238 28-365 2-147-30-238 35-551-21Z" fill="#101c27" opacity=".55" />
			<path d="m1000 74-58 184 55-22-62 196 123-247-67 25 72-136Z" fill="url(#bolt)" opacity=".62" />
			<path d="M0 676h1440v224H0z" fill="#111b20" opacity=".6" />
			<g fill="#182127" stroke="#92794c" stroke-opacity=".36" stroke-width="5">
				<path d="M188 647V399h45v248h-45Zm-16-253h78l-12-29h-54l-12 29Zm-21 273h120l-12 31H163l-12-31Z" />
				<path d="M1107 657V367h55v290h-55Zm-19-299h94l-15-35h-64l-15 35Zm-23 320h140l-14 33h-112l-14-33Z" />
				<path d="M294 480c173-70 293-76 427-70 169 8 267 61 407 81l-8 25c-171-26-281-63-414-64-143-1-250 12-401 54l-11-26Z" />
			</g>
			<path d="M0 730c260-82 481-36 691-2 247 40 452-15 749-27v199H0V730Z" fill="#10171b" opacity=".9" />
		</svg>
	</div>
	<div class="scene-grain" aria-hidden="true"></div>

	{#if isLocalPreview}
		<details class="dev-test stage-dev" bind:open={devOpen}>
			<summary title="Open Dev Test Bar" aria-label="Open dev tools">
				<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14.7 6.3a4 4 0 0 0-5-5l2.1 2.1-2.8 2.8-2.1-2.1a4 4 0 0 0 5 5l7.8 7.8a2 2 0 0 0 2.8-2.8l-7.8-7.8Z" /><path d="M4 20l4-4" /></svg>
			</summary>
			<div class="dev-actions">
				<button onclick={onMysteryDemo} disabled={isSpinning}>MYSTERY REVEAL DEMO</button>
				<button onclick={onFreeSpinsDemo} disabled={isSpinning}>FREE SPINS DEMO · 8</button>
				<button onclick={testSfx}>TEST SFX</button>
				<button onclick={testThud}>TEST THUD</button>
				<span class="sfx-status">SFX Status: {sfxStatus}</span>
				<span class="version-badge">v2-drum</span>
				<span>LOCAL PREVIEW CONTROLS</span>
			</div>
		</details>
	{/if}

	<div class="stage-controls" aria-label="Stage controls">
		<button class="stage-control mute-button" onclick={toggleMute} aria-label={muted ? 'Unmute game sounds' : 'Mute game sounds'} title={muted ? 'Unmute sounds' : 'Mute sounds'}>
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10v4h4l5 4V6l-5 4H4Z" />{#if muted}<path d="m17 9 5 6m0-6-5 6" />{:else}<path d="M16 9a4 4 0 0 1 0 6m2-9a8 8 0 0 1 0 12" />{/if}</svg>
		</button>
		<button class="stage-control info-button" onclick={() => (infoOpen = true)} aria-label="Open information and paytable"><span>i</span></button>
	</div>

	<section class="game-layout" aria-label="Zeus Mystery slot game">
		<div class="game-heading">
			<div class="edition"><span></span> OLYMPUS · 20 FIXED LINES <span></span></div>
			<h2><img class="game-logo" src="/game_logo.png" alt="Wrath of Zeus" /></h2>
			<p>20 FIXED LINES <b>·</b> 5 REELS <b>·</b> 3 ROWS</p>
		</div>

		<img class="zeus-mascot" src="/zeus_mascot.png" alt="Zeus mascot" />
		<div class="machine-stage">
			<div class="machine-shell">
			<div class="machine-top">
				<div class="machine-rule"></div>
				<div class="reel-labels">{#each Array(ZEUS_MYSTERY.reels) as _, i}<span>REEL 0{i + 1}</span>{/each}</div>
				<div class="machine-rule"></div>
			</div>
			<div class="reel-window" class:spinning={isSpinning} aria-label="Five reels by three rows">
				<ZeusReels
					spinning={isSpinning}
					targetCols={visibleRows}
					isFreeSpins={isFreeSpins}
				/>
				{#if mysteryPhase === 'charge'}
					<svg class="mystery-arcs" viewBox="0 0 500 300" preserveAspectRatio="none" aria-hidden="true">
						<path d="M35 78 C110 25 145 230 205 102 S310 42 465 155" />
						<path d="M18 220 C95 105 180 270 260 92 S385 245 482 48" />
					</svg>
				{/if}
				{#if activeWinLine}
					<svg class="payline-trace" viewBox="0 0 500 300" preserveAspectRatio="none" aria-label={`Payline ${activeWinLine.lineNumber} winning trace`}>
						<polyline points={linePoints(activeWinLine.positions)} />
						{#each activeWinLine.positions as position}
							<circle cx={50 + position.reel * 100} cy={50 + position.row * 100} r="7" />
						{/each}
					</svg>
				{/if}
				{#if payoutCallout}
					<div class="payout-callout" aria-live="polite">
						<span>{payoutCallout.label}{payoutCallout.lineNumber ? ` · LINE ${payoutCallout.lineNumber}` : ''}</span>
						<strong>{money(payoutCallout.amount)}</strong>
						{#if payoutCallout.cumulativeAmount > payoutCallout.amount}<i>ROUND {money(payoutCallout.cumulativeAmount)}</i>{/if}
					</div>
				{/if}
				{#if isSpinning}<div class="spin-sheen" aria-hidden="true"></div>{/if}
			</div>
			<div class="machine-bottom"><span></span> ZEUS MYSTERY <span></span></div>
			</div>
		</div>

		<div class="status-row" aria-live="polite">
			<div class="status-copy"><span class="status-mark"></span>{filtered(statusMessage || (isFreeSpins ? 'THE GODS HAVE GRANTED YOU ANOTHER CHANCE' : 'THE TEMPLE AWAITS YOUR OFFERING'))}</div>
			{#if totalWin > 0}
				<div class="win-readout"><small>LAST WIN</small><strong>{money(totalWin)}</strong></div>
			{/if}
		</div>

		{#if isFreeSpins || showFreeSpinsWon}
			<div class="free-spin-banner">
				{#if showFreeSpinsWon}
					<div class="free-award"><small>ZEUS HAS SPOKEN</small><strong>FREE SPINS WON — {freeSpinsTotal || ZEUS_MYSTERY.freeSpinsAwarded} SPINS</strong></div>
				{:else}
					<div class="free-award"><small>FEATURE IN PROGRESS</small><strong>FREE SPINS</strong></div>
					<div class="spin-count"><span>SPIN</span><b>{Math.min(freeSpinsPlayed + 1, freeSpinsTotal || ZEUS_MYSTERY.freeSpinsAwarded)}</b><span>OF {freeSpinsTotal || ZEUS_MYSTERY.freeSpinsAwarded}</span></div>
				{/if}
			</div>
		{/if}

		<div class="control-deck">
			<img class="control-bar-art" src="/control_bar.png" alt="" />
			<div class="bet-control">
				<span class="control-label">{safeSocialMode ? 'PLAY AMOUNT' : 'BET / SPIN'}</span>
				<div class="bet-stepper">
					<strong>{money(bet)}</strong>
				</div>
			</div>
			<button class="bet-minus" onclick={() => onBetChange(-1)} aria-label={safeSocialMode ? 'Decrease play amount' : 'Decrease bet'} disabled={isSpinning}>−</button>
			<button class="bet-plus" onclick={() => onBetChange(1)} aria-label={safeSocialMode ? 'Increase play amount' : 'Increase bet'} disabled={isSpinning}>+</button>
			<button class="bonus-buy-button" onclick={() => (bonusModalOpen = true)} disabled={isSpinning || isFreeSpins}>
				<strong>{#if safeSocialMode}GET<br />FEATURE{:else}BUY<br />BONUS{/if}</strong>
			</button>
			<button class="spin-button" onclick={handleSpin} disabled={isSpinning}>
				<span class="spin-icon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 11a8 8 0 0 0-14.8-3M4 4v4h4M4 13a8 8 0 0 0 14.8 3M20 20v-4h-4" /></svg></span>
				<span>{isSpinning ? 'SPINNING' : isFreeSpins ? 'SPIN FREE' : 'SPIN'}</span>
				<small>{isFreeSpins ? 'NO ADDITIONAL CREDITS' : safeSocialMode ? 'PLAY ONE ROUND' : 'LET THE FATES TURN'}</small>
			</button>
			<div class="dock-win"><span>WIN</span><strong>{money(totalWin)}</strong></div>
			<div class="balance-control">
				<span class="control-label">TOTAL BALANCE</span>
				<strong>{money(balance)}</strong>
				<span class="balance-note">{isLocalPreview ? 'LOCAL PREVIEW CREDITS' : 'REMOTE GAME BALANCE'}</span>
			</div>
		</div>

	</section>

	{#if infoOpen}
		<div class="modal-backdrop" role="presentation" onclick={(event) => event.target === event.currentTarget && (infoOpen = false)}>
			<section class="info-modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
				<header class="modal-header">
					<div><span>OLYMPUS / FIELD GUIDE</span><h2 id="modal-title">THE GODS' <em>CODEX</em></h2></div>
					<button class="close-button" onclick={() => (infoOpen = false)} aria-label="Close game information">×</button>
				</header>
				<nav class="modal-tabs" aria-label="Information sections">
					<button class:active={activeTab === 'paytable'} onclick={() => (activeTab = 'paytable')}>SYMBOLS & PAYTABLE</button>
					<button class:active={activeTab === 'rules'} onclick={() => (activeTab = 'rules')}>RULES & PREVIEW</button>
				</nav>
				<div class="modal-content">
					{#if activeTab === 'paytable'}
						<p class="modal-intro">
							{safeSocialMode
								? 'Line prizes are illustrative multiples of the selected play amount. Highest values begin with the first reel.'
								: 'Line prizes are shown in illustrative bet multiples. Highest values begin with the first reel.'}
						</p>
						<div class="symbol-catalog">
							<div class="pay-columns"><span>SYMBOL</span><span>3 OF A KIND</span><span>4 OF A KIND</span><span>5 OF A KIND</span></div>
							{#each ZEUS_SYMBOLS as symbol}
								<div class="catalog-item">
									<div class="catalog-art"><ZeusSymbol {symbol} compact /></div>
									<div class="catalog-name">{symbol}</div>
									{#if payingSymbols.includes(symbol as PayingSymbol)}
										<div class="pay-value">{PAYTABLE[symbol as PayingSymbol][3] ?? '—'}×</div>
										<div class="pay-value">{PAYTABLE[symbol as PayingSymbol][4] ?? '—'}×</div>
										<div class="pay-value">{PAYTABLE[symbol as PayingSymbol][5] ?? '—'}×</div>
									{:else if symbol === 'SCATTER'}
										<div class="catalog-special">SCATTER PAYS · 2 {SCATTER_PAYS[2]}× / 3 {SCATTER_PAYS[3]}× / 4 {SCATTER_PAYS[4]}× / 5 {SCATTER_PAYS[5]}×</div>
									{:else if symbol === 'WILD'}
										<div class="catalog-special">SUBSTITUTES<br />FOR PAYING SYMBOLS</div>
									{:else}
										<div class="catalog-special">REVEALS A<br />MATCHING SYMBOL</div>
									{/if}
								</div>
							{/each}
						</div>
						<p class="paytable-key">
							{safeSocialMode
								? 'Paytable rows: 3 / 4 / 5 symbols, left to right. Values are multiples of the selected play amount. Scatter awards are separate.'
								: 'Paytable rows: 3 / 4 / 5 symbols, left to right. Values are × total bet. Scatter pays are separate.'}
						</p>
					{:else}
						<div class="rules-list">
							{#each visibleRules as rule, i}
								<div class="rule-item"><span>0{i + 1}</span><p>{filtered(rule)}</p></div>
							{/each}
						</div>
						<div class="social-notice"><span>DISPLAY MODE</span><p>{filtered(SOCIAL_MODE_COPY)}</p></div>
						<div class="disclaimer">
							<span>GENERAL DISCLAIMER</span>
							<p>{filtered(GENERAL_DISCLAIMER)}</p>
						</div>
						{#if isLocalPreview}
							<div class="social-notice local-preview-notice">
								<span>LOCAL PREVIEW NOTICE</span>
								<p>{filtered(LOCAL_MOCK_NOTICE)}</p>
							</div>
						{/if}
					{/if}
				</div>
				<footer class="modal-footer"><span>PREVIEW VALUES ONLY · SUBJECT TO CHANGE</span><button onclick={() => (infoOpen = false)}>BACK TO TEMPLE <span>→</span></button></footer>
			</section>
		</div>
	{/if}

	{#if celebration}
		<button class="win-celebration" onclick={skipCelebration} aria-label={`Skip ${celebration.title} celebration`}>
			<div class="celebration-burst" aria-hidden="true"></div>
			<span>{celebration.title}</span>
			<strong>{money(celebrationValue)}</strong>
			<small>TAP TO SKIP</small>
		</button>
	{/if}

	{#if freeSpinsCompleteSummary}
		<button class="free-spins-summary" onclick={() => (freeSpinsCompleteSummary = false)}>
			<small>FREE SPINS COMPLETE</small>
			<strong>TOTAL WIN</strong>
			<span>{money(totalWin)}</span>
		</button>
	{/if}

	{#if bonusModalOpen}
		<div class="modal-backdrop bonus-backdrop" role="presentation" onclick={(event) => event.target === event.currentTarget && (bonusModalOpen = false)}>
			<section class="bonus-modal" role="dialog" aria-modal="true" aria-labelledby="bonus-title">
				<small>STICKY MYSTERY FREE SPINS</small>
				<h2 id="bonus-title">Start 8 Sticky Mystery Free Spins for {money(bet * 100)} (100× bet)?</h2>
				<div>
					<button class="bonus-cancel" onclick={() => (bonusModalOpen = false)}>CANCEL</button>
					<button class="bonus-confirm" onclick={() => { bonusModalOpen = false; onBonusBuy(); }}>{safeSocialMode ? 'GET FEATURE' : 'BUY BONUS'}</button>
				</div>
			</section>
		</div>
	{/if}
</main>

<style>
	:global(*) { box-sizing: border-box; }
	:global(html), :global(body) { margin: 0; min-width: 320px; min-height: 100%; }
	:global(body) { overflow: auto !important; background: #78d7ee; }
	:global(button) { font: inherit; }

	.scene {
		--gold: #d5b56f; --gold-bright: #f0d596; --ink: #101a21; --muted: #a9aaa1;
		position: relative; isolation: isolate; min-height: 100dvh; overflow: hidden;
		width:min(100vw,177.7778vh);height:min(100vh,56.25vw);min-height:0;aspect-ratio:16/9;margin:auto;
		color:#24180f;background:#70d5ef url("/scene_bg.png") center / contain no-repeat;
		font-family: "Avenir Next", Avenir, "Segoe UI", sans-serif;
		display: flex; flex-direction: column;
	}
	.scene::before { content:"";position:fixed;z-index:-4;inset:-8%;background:url("/scene_bg.png") center / cover no-repeat;filter:blur(24px) brightness(.88);transform:scale(1.08); }
	.storm-sky { opacity:.18; }
	.storm-sky img { width:100%;height:100%;object-fit:cover;filter:blur(18px) brightness(.9);transform:scale(1.12); }
	.storm-sky svg { display:none; }
	.game-layout { width:100%!important;height:100%!important;padding:0!important; }
	.game-heading { position:absolute;z-index:20;left:50%;top:1.5%;transform:translateX(-50%);margin:0!important; }
	.game-heading .edition,.game-heading p { display:none; }
	.game-heading h2 { margin:0!important; }
	.game-heading h2 .game-logo { width:31%!important;height:10%!important;max-height:72px; }
	.game-heading h2 .game-logo { width:260px!important;height:auto!important;max-height:none!important; }
	.machine-stage { position:absolute!important;left:24.627%;top:25.132%;width:50.744%;height:50.132%;align-items:stretch!important;justify-content:stretch!important; }
	.machine-shell { width:100%!important;padding:0!important;border:0!important;box-shadow:none!important;background:rgba(250,244,230,.96)!important; }
	.machine-shell::before,.machine-shell::after,.machine-top { display:none!important; }
	.reel-window { position:absolute!important;inset:0!important;width:100%!important;height:100%!important;padding:0!important;border:5px solid #18120E!important;box-shadow:inset 0 0 0 3px #F5B82E,8px 8px 0 #18120E!important;background:#FAF4E6!important;grid-template-columns:repeat(5,minmax(0,1fr))!important;gap:0!important; }
	.reel-column { height:100%; }
	.symbol-cell { height:33.333%;min-height:0!important;aspect-ratio:auto!important;background:#FAF4E6!important; }
	.symbol-cell :global(.symbol-art) { width:82%!important;height:82%!important;max-width:82%!important;max-height:82%!important;aspect-ratio:1/1!important;object-fit:contain!important; }
	.control-deck { position:absolute;z-index:25;left:50%;bottom:3.5%;transform:translateX(-50%);width:62%!important;padding:0!important;border:0!important; }
	.control-deck { bottom:2.2%;width:78%!important;grid-template-columns:.85fr 1fr 1.25fr 1fr!important;align-items:center;gap:10px!important;padding:7px 10px!important;border:3px solid #18120e!important;border-radius:999px!important;background:rgba(18,14,12,.85)!important;box-shadow:5px 5px 0 #18120e!important; }
	.control-deck .control-label,.balance-control .balance-note { display:none!important; }
	.control-deck .bet-control,.control-deck .balance-control { color:#fff!important;text-align:center; }
	.control-deck .bet-stepper { justify-content:center;gap:5px!important; }
	.control-deck .bet-stepper strong,.control-deck .balance-control strong { color:#fff2b2!important;text-shadow:2px 2px 0 #18120e;box-shadow:none!important;border:0!important;background:transparent!important;padding:0!important;font-size:11px!important; }
	.control-deck .spin-button { min-height:52px!important;border-radius:14px!important;box-shadow:5px 5px 0 #18120e!important; }
	.stage-controls { position:absolute;z-index:40;top:10px;right:10px;display:flex;gap:7px; }
	.stage-control { width:36px!important;height:36px!important;padding:0!important;border:3.5px solid #18120e!important;border-radius:50%!important;background:#fff2b2!important;color:#18120e!important;box-shadow:3px 3px 0 #18120e!important;display:grid!important;place-items:center!important; }
	.stage-controls .info-button span { border:0!important;width:auto!important;height:auto!important;font-weight:900!important; }
	.stage-dev { position:absolute!important;z-index:39!important;top:10px!important;right:96px!important;width:auto!important; }
	.stage-dev summary { width:36px;height:36px;border:3.5px solid #18120e;border-radius:50%;background:#35d5ef;box-shadow:3px 3px 0 #18120e;display:grid!important;place-items:center!important;color:#18120e!important; }
	.stage-dev .dev-mark { border:0!important;width:auto!important;font-size:8px!important; }
	.stage-dev .dev-actions { position:absolute;right:0;top:44px;width:max-content; }
	.status-row { position:absolute;z-index:25;left:4%;right:4%;bottom:13%; }
	.zeus-mascot { position:absolute!important;z-index:18!important;right:-18%!important;bottom:-12%!important;width:31%!important;height:auto!important;max-width:none!important;margin:0!important; }
	.atmosphere { position:absolute;inset:0;pointer-events:none;overflow:hidden;z-index:-1; }
	.cloud { position:absolute;width:140px;height:28px;border-radius:50%;background:#fff9d7aa;filter:blur(5px);animation:cloud-drift 18s linear infinite; }
	.cloud.c1 { left:-10%;top:18%; }.cloud.c2 { right:-8%;top:30%;animation-duration:24s;animation-direction:reverse; }
	.storm-sky { position: absolute; inset: 0; z-index: -3; overflow: hidden; background: linear-gradient(#65cdf3,#bdebf2 72%,#e9d28d); }
	.storm-sky svg { width: 100%; height: 100%; position: absolute; inset: 0; }
	.storm-sky::after { content: ""; position: absolute; inset: 0; background: linear-gradient(90deg,#101921b8,transparent 40%,#101921a6),linear-gradient(0deg,#10171bf2 0%,transparent 52%,#10171b70); }
	.scene-grain { position: fixed; inset: 0; z-index: -1; pointer-events: none; opacity: .12; background-image: url("data:image/svg+xml,%3Csvg viewBox='0 0 180 180' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.82' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)' opacity='.22'/%3E%3C/svg%3E"); }
	.topbar { height:78px;display:flex;align-items:center;gap:13px;padding:0 clamp(18px,4vw,58px);border-bottom:3.5px solid #1e1610;background:#fff4c7cc;position:relative;z-index:1;box-shadow:0 5px 0 #e0ad45; }
	.brand-mark { width:38px;height:38px;border:1px solid #d5b56f88;transform:rotate(45deg);display:grid;place-items:center;color:var(--gold-bright); }
	.brand-mark span { transform:rotate(-45deg);font-family:Georgia,serif;font-size:24px; }
	.brand-copy p,.brand-copy h1 { margin:0; }
	.brand-copy p { font-size:8px;letter-spacing:.23em;color:#b4a276; }
	.brand-copy h1 { margin-top:3px;font:700 17px/1 Georgia,serif;letter-spacing:.1em; }
	.brand-copy h1 span { color:var(--gold);font-weight:400; }
	.top-actions { margin-left:auto;display:flex;align-items:center;gap:20px; }
	.credit-tag { display:flex;align-items:center;gap:8px;font-size:9px;letter-spacing:.12em;color:#c5c2b8; }
	.credit-tag strong { color:#f0d596;font:600 11px "Courier New",monospace;letter-spacing:.02em; }
	.tiny-dot,.status-mark { display:inline-block;width:6px;height:6px;background:#d5b56f;border-radius:50%;box-shadow:0 0 10px #eacb77aa; }
	button { cursor:pointer; }
	.info-button { background:transparent;color:#eee5d1;border:1px solid #9f895d80;height:35px;padding:0 12px;display:flex;align-items:center;gap:8px;font-size:9px;letter-spacing:.13em; }
	.mute-button { width:35px;height:35px;display:grid;place-items:center;border:1px solid #9f895d80;background:transparent;color:#eee5d1; }
	.mute-button svg { width:17px;height:17px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round; }
	.mute-button:hover { border-color:var(--gold);color:var(--gold-bright); }
	.info-button:hover,.dev-actions button:hover:not(:disabled),.modal-footer button:hover { border-color:var(--gold);color:var(--gold-bright); }
	.info-button span:first-child { border:1px solid #cfb674;border-radius:50%;width:16px;height:16px;display:grid;place-items:center;font-family:Georgia,serif;font-size:11px; }
	.game-layout { width:min(980px,100%); margin:0 auto; padding:20px 24px 16px; flex:1;display:flex;flex-direction:column;align-items:center;position:relative;z-index:0; }
	.game-heading { text-align:center;margin:0 0 16px; }
	.edition { display:flex;align-items:center;justify-content:center;gap:10px;color:#d1b778;font-size:8px;letter-spacing:.29em; }
	.edition span { width:24px;height:1px;background:#b99b5c;opacity:.8; }
	.game-heading h2 { margin:7px 0 5px;font:500 clamp(23px,4vw,36px)/1 Georgia, "Times New Roman", serif;letter-spacing:.09em;color:#f6efdf;text-shadow:0 3px 16px #0a1015; }
	.game-heading h2 .game-logo { width:min(420px,78vw); height:112px; object-fit:contain; display:block; margin:0 auto; }
	.game-heading p { margin:0;color:#c4c4b7;font-size:8px;letter-spacing:.22em; }
	.game-heading p b { padding:0 7px;color:#d4b872; }

	.machine-stage { width:min(980px,100%);display:flex;align-items:center;justify-content:center;position:relative; }
	.zeus-mascot { width:245px; max-width:28%; height:auto; object-fit:contain; margin-right:-18px; align-self:flex-end; filter:drop-shadow(0 12px 18px #05090c99); }
	.turbo-toggle { border:1px solid #8f805c;color:#cfc8b6;background:#172127;padding:7px 8px;font-size:7px;letter-spacing:.12em;cursor:pointer; }
	.turbo-toggle.active { border-color:#f0d596;color:#171812;background:#d8b96f;box-shadow:0 0 12px #d8b96f77; }
	.machine-shell { width:min(736px,100%);padding:26px 34px 15px;position:relative;background:#f6df9d;border:4px solid #1e1610;box-shadow:12px 14px 0 #1e1610,inset 0 0 0 5px #fff6d2,inset 0 0 0 9px #d39a2e; }
	.machine-shell::before,.machine-shell::after { content:"";position:absolute;top:62px;bottom:18px;width:24px;background:repeating-linear-gradient(90deg,#fff9df 0 5px,#d9c48a 5px 9px,#fff2bd 9px 13px);border:4px solid #1e1610;box-shadow:5px 5px 0 #1e1610;z-index:2; }
	.machine-shell::before { left:-30px; }.machine-shell::after { right:-30px; }
	.machine-top { position:relative;display:flex;align-items:center;gap:10px;margin:-42px 2px 14px;padding-top:24px; }
	.machine-top::before { content:"";position:absolute;top:-13px;left:50%;width:62%;height:38px;transform:translateX(-50%);background:#efc64f;border:4px solid #1e1610;clip-path:polygon(50% 0,100% 65%,93% 100%,7% 100%,0 65%);box-shadow:0 8px 0 #1e1610; }
	.machine-top::after { content:"";position:absolute;left:18%;right:18%;top:20px;height:8px;background:#fff4b6;border:3px solid #1e1610;border-radius:3px; }
	.machine-rule { height:1px;background:linear-gradient(90deg,transparent,#9d8554aa);flex:1; }
	.machine-rule:last-child { transform:rotate(180deg); }
	.reel-labels { display:grid;grid-template-columns:repeat(5,1fr);width:87%;text-align:center;gap:5px; }
	.reel-labels span { color:#a99973;font:8px "Courier New",monospace;letter-spacing:.1em; }
	.reel-window { position:relative;display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:0;padding:8px;background:#fff9eb;border:4px solid #1e1610;box-shadow:inset 0 0 0 3px #ead79d,8px 8px 0 #1e1610;overflow:hidden;transform:translateZ(0);contain:layout paint; }
	.reel-column { display:grid;grid-template-rows:repeat(3,1fr);gap:0;min-width:0;border-right:2px solid #d8c69d99; }
	.reel-column:last-child { border-right:0; }
	.symbol-cell { position:relative;aspect-ratio:1.13/1;min-height:76px;display:grid;place-items:center;overflow:hidden;background:#fff9eb;border:0;border-bottom:2px solid #d8c69d99;box-shadow:none;transition:transform .25s, opacity .25s; }
	.symbol-cell:last-child { border-bottom:0; }
	.symbol-cell :global(.symbol-art) { width:76%;height:76%; }
	.symbol-cell.mystery { background:radial-gradient(ellipse,#604d2b,#25251f 72%);border-color:#e3c778; }
	.symbol-cell.revealed { background:radial-gradient(ellipse,#515039,#252b28 72%); }
	.symbol-cell.sticky { border-color:#e8cf88;box-shadow:inset 0 0 13px #d5b56f3b,0 0 12px #d5b56f22; }
	.symbol-cell.winning { animation: win-pulse 1s ease-in-out infinite alternate; border-color:#f3d989; }
	.symbol-cell.flipping { animation: reveal-flash .72s ease-out; }
	.mystery-flip { position:absolute;inset:0;perspective:360px; }
	.flip-face { position:absolute;inset:0;display:grid;place-items:center;backface-visibility:hidden; }
	.flip-face :global(.symbol-art) { width:76%;height:76%; }
	.mystery-face { animation: mystery-face-turn .72s ease-in-out both; }
	.reveal-face { transform:rotateY(180deg);opacity:0;animation: reveal-face-turn .72s ease-in-out both; }
	.mystery-face .mystery-sigil { z-index:1; }
	.mystery-face .mystery-word { z-index:1; }
	.reveal-lightning { position:absolute;inset:12%;width:76%;height:76%;opacity:0;filter:drop-shadow(0 0 9px #fff2b4);animation: lightning-flash .72s ease-out both;pointer-events:none; }
	.reveal-lightning path { fill:#fff4c8;stroke:#e7c86f;stroke-width:2;stroke-linejoin:round; }
	.mystery-sigil { position:absolute;display:grid;place-items:center;width:31px;height:31px;border:1px solid #e0c77e;border-radius:50%;color:#f3d984;font:italic 22px Georgia,serif;background:#231f17d9;box-shadow:0 0 17px #c7a85a55; }
	.mystery-word { position:absolute;bottom:6px;color:#ebd490;font:8px "Courier New",monospace;letter-spacing:.16em; }
	.lock-caption { position:absolute;bottom:5px;color:#dfcc93;font:7px "Courier New",monospace;letter-spacing:.12em; }
	.win-star { position:absolute;right:5px;top:5px;width:8px;height:8px;background:#ffe9a7;clip-path:polygon(50% 0,62% 37%,100% 50%,62% 63%,50% 100%,38% 63%,0 50%,38% 37%);filter:drop-shadow(0 0 5px #ffe29c); }
	.empty-glyph { color:#806e4b;font-size:26px; }
	.spin-sheen { position:absolute;inset:0;background:linear-gradient(110deg,transparent 32%,#d8c17a23 48%,transparent 64%);animation:sheen .7s linear infinite;pointer-events:none; }
	.machine-bottom { display:flex;justify-content:center;gap:13px;padding-top:8px;color:#d5b56f;font:10px Georgia,serif;letter-spacing:.28em; }
	.machine-bottom span { width:5px;height:5px;background:#f0d596;transform:rotate(45deg); }
	.status-row { width:min(736px,100%);min-height:31px;display:flex;align-items:center;justify-content:space-between;gap:15px;padding:7px 2px; }
	.status-copy { color:#c9c7ba;font-size:9px;letter-spacing:.13em;display:flex;align-items:center;gap:8px; }
	.status-mark { width:5px;height:5px;flex:none; }
	.win-readout { display:flex;align-items:baseline;gap:8px;white-space:nowrap;padding:5px 9px;border:3.5px solid #1e1610;border-radius:999px;background:#ffcf39;box-shadow:4px 4px 0 #1e1610;color:#1e1610; }
	.win-readout small { color:#d1b778;font-size:8px;letter-spacing:.16em; }
	.win-readout strong { color:#f6df9e;font:700 16px "Courier New",monospace; }
	.free-spin-banner { display:flex;align-items:center;justify-content:center;gap:14px;margin:4px 0 8px;padding:7px 25px;border-block:1px solid #d5b56f66;background:linear-gradient(90deg,transparent,#77623b74,transparent);text-align:center; }
	.free-spin-banner small { display:block;color:#dfc981;font-size:7px;letter-spacing:.2em; }
	.free-spin-banner strong { font:16px Georgia,serif;letter-spacing:.17em; }
	.spin-count { display:flex;align-items:center;gap:7px;margin-left:6px;padding-left:12px;border-left:1px solid #d5b56f55; }
	.spin-count b { font:25px Georgia,serif;color:#f3d98e; }.spin-count span { width:auto;text-align:left;font-size:7px;line-height:1.5;letter-spacing:.1em;color:#d4c7a4; }
	.control-deck { width:min(736px,100%);display:grid;grid-template-columns:1fr 1.12fr 1fr;align-items:center;gap:12px;padding:10px 0 7px;border-top:1px solid #d5b56f35; }
	.control-label { display:block;color:#aaa797;font-size:8px;letter-spacing:.17em;margin-bottom:5px; }
	.bet-stepper { display:flex;align-items:center;gap:10px; }
	.bet-stepper button { width:32px;height:32px;border:3.5px solid #1e1610;color:#1e1610;background:#35d5ef;font-weight:900;font-size:19px;line-height:1;box-shadow:4px 4px 0 #1e1610; }
	.bet-stepper button:active { transform:translate(3px,3px);box-shadow:1px 1px 0 #1e1610; }
	.bet-stepper button:disabled,.spin-button:disabled,.dev-actions button:disabled { opacity:.48;cursor:not-allowed; }
	.bet-stepper strong,.balance-control strong { color:#1e1610;font:900 14px "Courier New",monospace;white-space:nowrap;padding:5px 8px;border:3.5px solid #1e1610;border-radius:999px;background:#fff9eb;box-shadow:4px 4px 0 #1e1610; }
	.spin-button { display:flex;align-items:center;justify-content:center;gap:8px;flex-wrap:wrap;min-height:60px;border:3.5px solid #1e1610;border-radius:18px;background:linear-gradient(#fff37a 0 22%,#f4bf27 23% 70%,#d99010 71%);color:#1e1610;box-shadow:7px 7px 0 #1e1610,inset 0 3px 0 #fffbd1;transition:transform .08s,box-shadow .08s,opacity .16s;text-shadow:1px 1px #fff6ad;font-weight:900; }
	.spin-button:hover:not(:disabled) { transform:translateY(-2px); }
	.spin-button:active:not(:disabled) { transform:translate(5px,5px);box-shadow:2px 2px 0 #1e1610,inset 0 3px 7px #9b5f1666; }
	.spin-button span:nth-child(2) { font:700 18px Georgia,serif;letter-spacing:.17em; }
	.spin-button .spin-icon { width:21px;height:21px;display:block; }
	.spin-button .spin-icon svg { width:100%;height:100%;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round; }
	.spin-button small { flex-basis:100%;margin-top:-6px;font-size:7px;letter-spacing:.17em; }
	.balance-control { text-align:right; }.balance-control strong { display:block; }.balance-note { display:block;color:#8e928d;font-size:7px;letter-spacing:.1em;margin-top:4px; }
	.modal-backdrop { position:fixed;inset:0;z-index:10;display:grid;place-items:center;padding:18px;background:#070d12d9;backdrop-filter:blur(5px); }
	.info-modal { width:min(760px,100%);max-height:min(88dvh,820px);display:flex;flex-direction:column;background:linear-gradient(145deg,#253239,#151f25 68%);border:1px solid #b59a5f;box-shadow:0 24px 80px #000b,inset 0 0 0 4px #111a20; }
	.modal-header { display:flex;align-items:center;justify-content:space-between;padding:19px 23px 14px;border-bottom:1px solid #c3a66149; }
	.modal-header > div > span { color:#cfb978;font-size:8px;letter-spacing:.2em; }
	.modal-header h2 { margin:6px 0 0;font:500 24px Georgia,serif;letter-spacing:.1em; }.modal-header h2 em { color:#e4c77e;font-style:normal; }
	.close-button { width:34px;height:34px;border:1px solid #a18a59;background:transparent;color:#ead9ad;font-size:24px;line-height:1; }
	.modal-tabs { display:flex;padding:0 23px;border-bottom:1px solid #c3a66138; }
	.modal-tabs button { padding:12px 15px;border:0;border-bottom:2px solid transparent;background:transparent;color:#a9aaa1;font-size:9px;letter-spacing:.14em; }
	.modal-tabs button.active { color:#f1d994;border-bottom-color:#d6b96d; }
	.modal-content { overflow:auto;padding:16px 23px 20px; }
	.modal-intro { margin:0 0 13px;color:#c6c3b7;font-size:11px; }
	.symbol-catalog { display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px; }
	.catalog-item { min-height:111px;padding:9px 8px;display:grid;grid-template-columns:40px 1fr;grid-template-rows:22px auto;column-gap:9px;background:#111b20a3;border:1px solid #9980504d; }
	.catalog-art { grid-row:1 / span 2;width:40px;height:40px;align-self:center; }.catalog-name { align-self:center;color:#e9d9b3;font:10px Georgia,serif;letter-spacing:.08em; }
	.catalog-special { color:#a9aaa1;font-size:8px;line-height:1.5;letter-spacing:.04em; }
	.paytable-key { color:#a7a79f;font-size:9px;margin:12px 0 0; }
	.rules-list { display:grid;gap:3px; }.rule-item { display:grid;grid-template-columns:36px 1fr;gap:10px;padding:10px 2px;border-bottom:1px solid #d5b56f24; }.rule-item span { color:#d7bc78;font:11px "Courier New",monospace; }.rule-item p { margin:0;color:#d7d3c8;font-size:11px;line-height:1.55; }
	.social-notice,.disclaimer { margin-top:13px;padding:11px 13px;background:#c4a55c0d;border-left:2px solid #c3a55f; }.social-notice span,.disclaimer span { color:#d5b56f;font-size:8px;letter-spacing:.15em; }.social-notice p,.disclaimer p { margin:5px 0 0;color:#c6c3b7;font-size:10px;line-height:1.55; }
	.disclaimer { border-left-color:#ad8063;background:#af79550d; }.disclaimer span { color:#d3a181; }
	.modal-footer { display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 23px;border-top:1px solid #c3a66139;color:#92958e;font-size:7px;letter-spacing:.14em; }.modal-footer button { border:0;background:transparent;color:#dfc982;font-size:9px;letter-spacing:.1em;cursor:pointer; }.modal-footer button span { margin-left:8px; }
	@keyframes win-pulse { from { transform:scale(1); } to { transform:scale(1.035); } }
	@keyframes mystery-face-turn { 0%,40% { transform:rotateY(0);opacity:1; } 54%,100% { transform:rotateY(-180deg);opacity:0; } }
	@keyframes reveal-face-turn { 0%,40% { transform:rotateY(180deg);opacity:0; } 54%,100% { transform:rotateY(0);opacity:1; } }
	@keyframes lightning-flash { 0%,35%,72%,100% { opacity:0; } 39% { opacity:1; } 48% { opacity:.25; } 58% { opacity:.9; } }
	@keyframes reveal-flash { 0%,100% { transform:scale(1);opacity:1; } 42%,56% { transform:scale(1.045);opacity:.82; } }
	@keyframes sheen { to { transform:translateX(110%); } }
	@media (min-height:900px) { .game-layout { justify-content:center;padding-top:28px;padding-bottom:25px; }.game-heading { margin-bottom:22px; }.symbol-cell { min-height:92px; } }
	@media (max-width:600px) {
		.topbar { height:64px;padding:0 14px;gap:10px; }.brand-mark { width:31px;height:31px; }.brand-copy p { font-size:7px; }.brand-copy h1 { font-size:14px; }.top-actions { gap:7px; }.credit-tag { font-size:7px;gap:5px; }.credit-tag strong { font-size:9px; }.info-button,.mute-button { width:31px;height:31px;padding:0 7px; }.info-label { display:none; }
		.game-layout { padding:18px 12px 12px; }.game-heading { margin-bottom:13px; }.game-heading h2 { font-size:25px; }.edition { font-size:7px; }
		.machine-shell { padding:9px 8px 7px; }.machine-shell::before,.machine-shell::after { width:7px; }.reel-labels span { font-size:6px; }.reel-window { gap:3px;padding:5px; }.reel-column { gap:3px; }.symbol-cell { min-height:55px;aspect-ratio:.97/1; }.symbol-cell :global(.symbol-art) { width:83%;height:83%; }.mystery-word { font-size:6px;bottom:3px; }.lock-caption { font-size:6px;bottom:3px; }.mystery-sigil { width:25px;height:25px;font-size:18px; }
		.machine-bottom { font-size:8px; }.status-row { align-items:flex-start; }.status-copy { font-size:8px;line-height:1.5; }.win-readout { flex-direction:column;gap:2px; }.win-readout strong { font-size:12px; }
		.control-deck { grid-template-columns:1fr 1.05fr;gap:10px;padding-top:12px; }.balance-control { grid-column:1 / -1;display:flex;align-items:baseline;justify-content:space-between;text-align:left; }.balance-control .control-label { margin:0; }.balance-control strong { font-size:12px; }.balance-note { margin:0; }
		.spin-button { min-height:52px;gap:5px; }.spin-button span:nth-child(2) { font-size:15px; }.spin-button small { font-size:6px; }
		.symbol-catalog { grid-template-columns:repeat(2,minmax(0,1fr)); }.catalog-item { min-height:100px; }.modal-backdrop { padding:9px; }.info-modal { max-height:94dvh; }.modal-header { padding:15px 15px 12px; }.modal-header h2 { font-size:21px; }.modal-tabs { padding:0 10px; }.modal-tabs button { flex:1;padding:11px 5px;font-size:8px; }.modal-content { padding:13px 13px 16px; }.modal-footer { padding:11px 13px; }
	}

	.dev-test { position:relative;z-index:3;width:100%;background:#10191eeF;border-bottom:1px solid #c29d5740;color:#c8b783; }
	.dev-test summary { min-height:32px;display:flex;align-items:center;gap:10px;padding:0 clamp(16px,4vw,58px);list-style:none;cursor:pointer;font:8px "Courier New",monospace;letter-spacing:.16em; }
	.dev-test summary::-webkit-details-marker { display:none; }
	.dev-mark { padding:3px 5px;border:1px solid #9f7950;color:#e0bb74;font-weight:bold; }
	.dev-hint { color:#777f7d;letter-spacing:.1em; }
	.dev-chevron { margin-left:auto;color:#e3c67d;font-size:15px;transition:transform .2s; }
	.dev-test[open] .dev-chevron { transform:rotate(45deg); }
	.dev-actions { display:flex;align-items:center;gap:8px;padding:8px clamp(16px,4vw,58px) 10px;border-top:1px solid #b99a5c24; }
	.dev-actions button { padding:7px 10px;border:1px solid #88724b;background:#172228;color:#eddaa6;font-size:8px;letter-spacing:.1em; }
	.dev-actions button:hover:not(:disabled) { background:#2a342f;border-color:#e3c67d; }
	.dev-actions button:disabled { opacity:.45;cursor:not-allowed; }
	.dev-actions > span { margin-left:auto;color:#787e7b;font-size:7px;letter-spacing:.12em; }
	.dev-actions .sfx-status { margin-left:0;max-width:min(58vw,620px);overflow-wrap:anywhere;line-height:1.35; }
	.feature-active .topbar { background:#241d12e8;border-bottom-color:#e8c45e70; }
	.feature-active .storm-sky::after { background:linear-gradient(90deg,#251a0db8,transparent 40%,#21180fa6),linear-gradient(0deg,#17140ff2 0%,transparent 52%,#33220b70); }
	.feature-active .machine-shell { border-color:#e8c45e;box-shadow:0 22px 52px #050b0fc2,inset 0 0 0 4px #17140d,inset 0 0 0 5px #e8c45e88; }
	.feature-active .machine-bottom { color:#ffdc74; }
	.reel-column { transition:opacity .18s,transform .18s; }
	.reel-column { position:relative;overflow:hidden; }
	.reel-window { background:#FAF4E6;border:5px solid #18120E;box-shadow:inset 0 0 0 3px #F5B82E,inset 0 0 0 5px #FAF4E6,8px 8px 0 #18120E;grid-template-columns:repeat(5,minmax(0,1fr));gap:0;padding:8px; }
	.reel-column { border-right:2px solid rgba(24,18,14,.18); }
	.reel-column:last-child { border-right:0; }
	.zeus-mascot { position:absolute;right:-48px;bottom:-8px;z-index:12;width:210px;max-width:none;pointer-events:none;filter:drop-shadow(5px 6px 0 #18120E); }
	.mystery-arcs { position:absolute;z-index:8;inset:0;width:100%;height:100%;pointer-events:none;overflow:visible;filter:drop-shadow(0 0 7px #67ddff) drop-shadow(0 0 14px #dffcff); }
	.mystery-arcs path { fill:none;stroke:#aef3ff;stroke-width:3;stroke-dasharray:18 9;animation:mystery-arc .18s linear infinite; }
	@keyframes mystery-arc { to { stroke-dashoffset:-27; } }
	.symbol-cell.charging { animation:mystery-charge-pulse .32s ease-in-out infinite alternate!important; }
	@keyframes mystery-charge-pulse { from { filter:brightness(1);box-shadow:0 0 8px #67ddff66,inset 0 0 14px #67ddff55; } to { filter:brightness(1.22);box-shadow:0 0 22px #67ddffaa,inset 0 0 28px #67ddff99; } }
	.symbol-cell.flipping { animation:mystery-card-flip .35s cubic-bezier(.2,.8,.2,1) both!important; }
	@keyframes mystery-card-flip { 0% { transform:rotateY(0) scale(1);filter:brightness(1); } 48% { transform:rotateY(90deg) scale(.92);filter:brightness(2.8); } 100% { transform:rotateY(0) scale(1);filter:brightness(1); } }
	.symbol-cell { background:linear-gradient(145deg,#1b242ae8,#090d12f2);box-shadow:inset 0 1px 0 #ffffff12,inset 0 -8px 18px #0009,0 5px 10px #000b; }
	.symbol-cell :global(.symbol-art) { filter:drop-shadow(0 7px 5px #000c) drop-shadow(0 0 5px #d9b76a33); }
	.reel-column.awaiting-land { opacity:.75;transform:translateY(2px); }
	.reel-column.landed { opacity:1;transform:translateY(0); }
	.reel-motion-strip { position:absolute;z-index:6;inset:0 0 auto;height:200%;display:grid;grid-template-rows:repeat(24,1fr);gap:0;pointer-events:none;will-change:transform;transform:translate3d(0,0,0);backface-visibility:hidden; }
	.reel-motion-strip img { width:100%;height:100%;object-fit:contain; }
	.scene.turbo .reel-motion-strip { animation-duration:.065s; }
	.reel-window.spinning .reel-column.landed { animation:land-pop .12s cubic-bezier(.18,.89,.32,1.28) both; }
	.scene.anticipation { animation:camera-pulse 1.1s ease-in-out infinite alternate; }
	.scene.anticipation .reel-window { border:2px solid #ffe49a;box-shadow:0 0 20px #ffd86fbb,0 0 48px #55cfff88,inset 0 0 22px #69d8ff77; }
	.symbol-cell.charging { animation:charge-pulse .7s ease-in-out infinite alternate;border-color:#fff0a2;box-shadow:inset 0 0 21px #f2bf3b70,0 0 16px #e4b83d80; }
	.symbol-cell.sticky { border:2px solid #ffe07a;outline:1px solid #8e6424;outline-offset:-5px;box-shadow:inset 0 0 16px #e9b83b66,0 0 13px #f4c54c55; }
	.symbol-cell.sticky::after { content:"";position:absolute;z-index:2;right:5px;top:4px;width:10px;height:16px;background:#fff0a1;clip-path:polygon(54% 0,100% 0,68% 40%,100% 40%,22% 100%,39% 53%,0 53%);filter:drop-shadow(0 0 3px #ffdc62); }
	.payline-trace { position:absolute;inset:0;width:100%;height:100%;z-index:4;pointer-events:none;overflow:visible; }
	.payline-trace polyline { fill:none;stroke:#fff0a1;stroke-width:3.5;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke;filter:drop-shadow(0 0 5px #f4c54c);stroke-dasharray:850;animation:trace-in .55s ease-out both; }
	.payline-trace circle { fill:#fff5c1;stroke:#b18428;stroke-width:2;vector-effect:non-scaling-stroke;filter:drop-shadow(0 0 5px #f2c44e); }
	.payout-callout { position:absolute;z-index:5;left:50%;top:50%;transform:translate(-50%,-50%);min-width:175px;display:flex;flex-direction:column;align-items:center;padding:13px 22px 11px;border:1px solid #ffedaf;background:#17170fdc;box-shadow:0 8px 30px #06090bc9,inset 0 0 0 3px #dfb84c4a;text-align:center;animation:callout-in .28s ease-out both;pointer-events:none; }
	.payout-callout > span { color:#f4dc91;font-size:8px;letter-spacing:.18em; }
	.payout-callout strong { margin-top:3px;color:#fff0bb;font:700 clamp(21px,4vw,33px) "Courier New",monospace;text-shadow:0 2px 14px #e8bc456b;white-space:nowrap; }
	.payout-callout i { margin-top:5px;color:#d4c48f;font:normal 7px "Courier New",monospace;letter-spacing:.08em; }
	.free-spin-banner { min-height:54px; }
	.free-award small { display:block;color:#f2d36e;font-size:7px;letter-spacing:.2em; }
	.free-award strong { display:block;color:#fff0bd;font:700 15px Georgia,serif;letter-spacing:.1em; }
	.symbol-catalog { display:block;overflow-x:auto; }
	.pay-columns,.catalog-item { min-width:560px;display:grid;grid-template-columns:42px minmax(120px,1fr) repeat(3,minmax(82px,.55fr));align-items:center;column-gap:8px; }
	.pay-columns { position:sticky;top:0;z-index:1;padding:7px 9px;background:#27343a;color:#d8c27e;font-size:7px;letter-spacing:.12em;text-align:center; }
	.pay-columns span:first-child { grid-column:1 / 3;text-align:left; }
	.catalog-item { min-height:54px;padding:6px 9px;grid-template-rows:1fr;border-top:0;background:#111b20a3;border-inline:1px solid #9980504d;border-bottom:1px solid #9980504d; }
	.catalog-art { grid-row:1;width:36px;height:36px;align-self:center; }
	.pay-value { padding:7px 4px;color:#f0d68f;text-align:center;font:11px "Courier New",monospace;background:#d4b4630c;border-left:1px solid #9e84434d; }
	.catalog-special { grid-column:3 / 6;align-self:center;color:#c7c2ae;text-align:center;font-size:8px;line-height:1.5;letter-spacing:.04em; }
	@keyframes charge-pulse { from { transform:scale(.98); } to { transform:scale(1.035); } }
	@keyframes land-pop { 0% { transform:translate3d(0,-8px,0); } 55% { transform:translate3d(0,9px,0); } 78% { transform:translate3d(0,-3px,0); } 100% { transform:translate3d(0,0,0); } }
	@keyframes reel-scroll-down { from { transform:translateY(-50%); } to { transform:translateY(0); } }
	@keyframes camera-pulse { from { transform:scale(1); } to { transform:scale(1.012); } }
	@keyframes celebration-shake { 0%,100% { transform:translate(0); } 20% { transform:translate(-8px,4px) rotate(-.4deg); } 40% { transform:translate(7px,-3px) rotate(.4deg); } 60% { transform:translate(-5px,-2px); } 80% { transform:translate(4px,3px); } }
	.win-celebration::after { content:"";position:absolute;inset:0;background-image:radial-gradient(circle,#ffe69b 0 2px,transparent 3px),radial-gradient(circle,#74dbff 0 1px,transparent 2px);background-size:71px 67px,97px 89px;background-position:0 0,31px 19px;animation:particle-float 1.4s linear infinite;opacity:.65;pointer-events:none; }
	.win-celebration::before { content:"";position:absolute;inset:-30% 0 0;background-image:radial-gradient(ellipse 5px 9px at 50% 50%,#fff5b5 0 2px,#bd8428 3px 5px,#f8db75 6px 7px,transparent 8px);background-size:53px 67px;animation:coin-rain .72s linear infinite;opacity:.9;pointer-events:none; }
	@keyframes coin-rain { from { transform:translateY(-20%); } to { transform:translateY(35%); } }
	@keyframes particle-float { from { transform:translateY(22px) rotate(0); } to { transform:translateY(-35px) rotate(12deg); } }
	.win-celebration { position:fixed;z-index:30;inset:0;width:100%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;border:0;background:#090d12aa;color:#fff5be;animation:celebration-shake .5s ease-in-out 2;cursor:pointer;backdrop-filter:blur(3px); }
	.win-celebration { background:radial-gradient(circle at 50% 42%,#d9ad4a33 0 8%,transparent 38%),radial-gradient(ellipse at 50% 50%,#1a1e22cc 0 22%,#070a0ddd 62%,#050709ee 100%); }
	.win-celebration span { z-index:1;font:900 clamp(38px,10vw,94px)/.9 Georgia,serif;background:linear-gradient(180deg,#fff9c9 0%,#dcb34f 38%,#fff1a6 52%,#95621d 72%,#f0cf70 100%);background-clip:text;-webkit-background-clip:text;color:transparent;-webkit-text-stroke:1px #fff1aa;text-shadow:0 5px 0 #593817,0 10px 24px #000,0 0 32px #ffc84aaa;letter-spacing:.04em;animation:win-title-slam .48s cubic-bezier(.16,1.4,.3,1) both; }
	@keyframes win-title-slam { 0% { transform:scale(2.1);opacity:0;filter:blur(5px); } 68% { transform:scale(.94);opacity:1;filter:blur(0); } 82% { transform:scale(1.07); } 100% { transform:scale(1); } }
	.win-celebration strong { z-index:1;font:700 clamp(28px,6vw,58px)/1 "Courier New",monospace;margin-top:18px; }
	.win-celebration small { z-index:1;margin-top:18px;font-size:9px;letter-spacing:.25em; }
	.celebration-burst { position:absolute;width:70vmin;height:70vmin;border-radius:50%;background:repeating-conic-gradient(from 0deg,#ffe895 0 4deg,transparent 4deg 12deg,#62d8ff66 12deg 15deg,transparent 15deg 24deg);filter:blur(1px);animation:camera-pulse .7s ease-in-out infinite alternate; }
	.free-spins-summary { position:fixed;z-index:29;left:50%;top:50%;transform:translate(-50%,-50%);min-width:min(520px,86vw);padding:28px;border:3px solid #ffe49a;background:linear-gradient(135deg,#5b1f32,#171a29);color:#fff4b7;box-shadow:0 0 70px #ffd75f99;cursor:pointer;text-align:center; }
	.free-spins-summary small,.free-spins-summary strong,.free-spins-summary span { display:block; }
	.free-spins-summary small { font-size:11px;letter-spacing:.22em; }
	.free-spins-summary strong { font:900 clamp(24px,6vw,52px) Georgia,serif;margin:8px 0; }
	.free-spins-summary span { font:700 28px "Courier New",monospace; }
	.bonus-modal { width:min(520px,92vw);padding:28px;border:2px solid #f0d596;background:#111a20;color:#f4eddd;text-align:center;box-shadow:0 22px 70px #000c; }
	.bonus-modal small { color:#dcbf70;font-size:8px;letter-spacing:.2em; }
	.bonus-modal h2 { font:700 20px/1.35 Georgia,serif;margin:14px 0 22px; }
	.bonus-modal > div { display:flex;justify-content:center;gap:12px; }
	.bonus-modal button { min-width:130px;padding:12px;border:1px solid #d0ad62;cursor:pointer;letter-spacing:.12em; }
	.bonus-cancel { background:#1c252b;color:#ddd4be; }
	.bonus-confirm { background:#d7b86d;color:#171812;font-weight:800; }
	@keyframes trace-in { from { stroke-dashoffset:850;opacity:.2; } to { stroke-dashoffset:0;opacity:1; } }
	@keyframes callout-in { from { opacity:0;transform:translate(-50%,-44%) scale(.94); } to { opacity:1;transform:translate(-50%,-50%) scale(1); } }
	@media(max-width:600px) {
		.dev-test summary { min-height:30px;gap:7px; }.dev-actions { flex-wrap:wrap; }.dev-actions > span { flex-basis:100%;margin:0; }
		.payout-callout { min-width:136px;padding:8px 14px; }.payout-callout > span { font-size:7px; }
		.free-award strong { font-size:12px; }.free-spin-banner { padding-inline:8px; }
	}
	@media(prefers-reduced-motion:reduce) {
		*,*::before,*::after { animation-duration:.01ms!important;animation-iteration-count:1!important;scroll-behavior:auto!important; }
	}

	/* Reels are a strict 5 × 3 board; these final overrides prevent legacy row/cell rules from squashing sprites. */
	.scene {
		width:100vw!important;
		height:100dvh!important;
		min-height:100dvh!important;
		aspect-ratio:auto!important;
		margin:0!important;
		background:#70d5ef url("/scene_bg.png") center center / cover no-repeat!important;
	}
	.scene::before { display:none!important; }
	.storm-sky { width:100%;height:100%;opacity:1!important; }
	.storm-sky img { object-fit:cover!important;filter:none!important;transform:none!important; }
	.reel-window { display:grid!important;grid-template-columns:repeat(5,minmax(0,1fr))!important;grid-template-rows:none!important; }
	.reel-column { display:grid!important;grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-columns:minmax(0,1fr)!important;height:100%!important;min-height:0!important;gap:0!important; }
	.symbol-cell { height:auto!important;min-height:0!important;aspect-ratio:auto!important;display:flex!important;align-items:center!important;justify-content:center!important;overflow:hidden!important; }
	.symbol-cell :global(.symbol-art) { width:auto!important;height:82%!important;max-width:82%!important;max-height:82%!important;aspect-ratio:1/1!important;object-fit:contain!important;display:block!important; }
	.game-heading h2 .game-logo { width:280px!important;height:auto!important;max-height:none!important; }
	.machine-stage { left:24.627%!important;top:25.132%!important;width:50.744%!important;height:50.132%!important; }
	.game-heading { left:50%!important;top:1.5%!important;transform:translateX(-50%)!important; }
	.zeus-mascot { position:absolute!important;right:auto!important;left:1%!important;bottom:25%!important;width:15%!important;height:auto!important;max-width:none!important;transform:none!important;z-index:15!important;pointer-events:none!important; }
	.status-row { display:none!important; }
	.control-deck {
		left:50%!important;bottom:0!important;width:min(96vw,1100px)!important;max-width:none!important;height:auto!important;
		position:absolute!important;display:block!important;border:0!important;border-radius:0!important;background:transparent!important;
		box-shadow:none!important;padding:0!important;transform:translateX(-50%)!important;
	}
	.control-bar-art { display:block!important;width:100%!important;height:auto!important;aspect-ratio:16 / 3!important;object-fit:fill!important;position:relative!important;z-index:1!important;pointer-events:none!important; }
	.control-deck .bet-control { position:absolute!important;z-index:3!important;left:14.2%!important;top:55%!important;width:11%!important;transform:translate(-50%,-50%)!important;color:#fff!important;text-align:center!important; }
	.control-deck .bet-control .control-label { display:none!important; }
	.control-deck .bet-stepper { position:relative!important;display:flex!important;justify-content:center!important;align-items:center!important;width:100%!important;height:100%!important;gap:0!important; }
	.control-deck .bet-stepper button { position:absolute!important;z-index:5!important;top:50%!important;width:12%!important;height:70%!important;padding:0!important;border:0!important;border-radius:50%!important;background:transparent!important;color:transparent!important;box-shadow:none!important;transform:translateY(-50%)!important;font-size:18px!important; }
	.control-deck .bet-stepper button:first-child { left:7.5%!important; }
	.control-deck .bet-stepper button:last-child { left:25.5%!important; }
	.control-deck .bet-stepper strong { padding:0!important;border:0!important;background:transparent!important;box-shadow:none!important;color:#fff!important;text-shadow:0 2px 0 #140E0A,0 0 6px rgba(0,0,0,.9)!important;font:900 clamp(10px,1vw,16px)/1 'Arial Black','Montserrat','Helvetica Neue',sans-serif!important;letter-spacing:.5px!important;white-space:nowrap!important; }
	.control-deck .bet-minus,.control-deck .bet-plus { position:absolute!important;z-index:6!important;top:50%!important;width:5.5%!important;height:48%!important;padding:0!important;border:0!important;border-radius:50%!important;background:transparent!important;color:transparent!important;transform:translateY(-50%)!important;cursor:pointer!important; }
	.control-deck .bet-minus { left:7.4%!important;top:55%!important;transform:translate(-50%,-50%)!important; }
	.control-deck .bet-plus { left:21.1%!important;top:55%!important;transform:translate(-50%,-50%)!important; }
	.control-deck .bonus-buy-button { position:absolute!important;z-index:3!important;left:33.8%!important;top:53%!important;width:10%!important;height:64%!important;padding:2px!important;border:0!important;border-radius:0!important;background:transparent!important;color:#fff!important;box-shadow:none!important;transform:translate(-50%,-50%)!important;font:900 clamp(11px,1.3vw,17px)/1.05 'Arial Black','Montserrat','Helvetica Neue',sans-serif!important;letter-spacing:.5px!important;text-align:center!important;text-shadow:0 2px 0 #140E0A,0 0 6px rgba(0,0,0,.9)!important; }
	.control-deck .bonus-buy-button strong { font-size:inherit!important;white-space:normal!important; }
	.control-deck .spin-button { position:absolute!important;z-index:4!important;left:50%!important;top:51%!important;width:17.5%!important;aspect-ratio:1!important;height:auto!important;min-width:0!important;min-height:0!important;border:0!important;border-radius:50%!important;box-shadow:none!important;background:transparent!important;transform:translate(-50%,-50%)!important;color:#18120e!important; }
	.control-deck .spin-button:active { transform:translate(-50%,-50%) scale(.96)!important; }
	.control-deck .spin-button small { display:none!important; }
	.control-deck .spin-button span:nth-child(2) { font:900 clamp(11px,1vw,17px)/1 'Impact','Arial Black','Trebuchet MS',system-ui,sans-serif!important;text-shadow:-2px -2px 0 #fff4b0,2px -2px 0 #fff4b0,-2px 2px 0 #fff4b0,2px 2px 0 #fff4b0!important; }
	.control-deck .balance-control { position:absolute!important;z-index:3!important;left:84.8%!important;top:54%!important;width:13%!important;transform:translate(-50%,-50%)!important;text-align:center!important;color:#fff!important; }
	.control-deck .balance-control .control-label,.control-deck .balance-control .balance-note { display:none!important; }
	.control-deck .balance-control::before { content:"BALANCE";display:block;color:#d6b66b;font:900 clamp(7px,.65vw,11px)/1 'Impact','Arial Black','Trebuchet MS',system-ui,sans-serif!important;letter-spacing:.18em!important;margin-bottom:3px!important; }
	.control-deck .balance-control strong { display:block!important;padding:0!important;border:0!important;background:transparent!important;box-shadow:none!important;color:#fff!important;font:900 clamp(11px,1.1vw,18px)/1 'Impact','Arial Black','Trebuchet MS',system-ui,sans-serif!important;text-shadow:-2px -2px 0 #18120e,2px -2px 0 #18120e,-2px 2px 0 #18120e,2px 2px 0 #18120e!important;font-variant-numeric:tabular-nums!important; }
	.control-deck .dock-win { position:absolute!important;z-index:3!important;left:66.8%!important;top:54%!important;width:13%!important;transform:translate(-50%,-50%)!important;text-align:center!important;color:#fff!important; }
	.control-deck .dock-win span { display:block!important;color:#d6b66b!important;font:900 clamp(7px,.65vw,11px)/1 'Impact','Arial Black','Trebuchet MS',system-ui,sans-serif!important;letter-spacing:.18em!important; }
	.control-deck .dock-win strong { display:block!important;margin-top:3px!important; }
	.control-deck .dock-win strong { color:#fff!important;text-shadow:-2px -2px 0 #18120e,2px -2px 0 #18120e,-2px 2px 0 #18120e,2px 2px 0 #18120e!important;font:900 clamp(11px,1.1vw,18px)/1 'Impact','Arial Black','Trebuchet MS',system-ui,sans-serif!important;font-variant-numeric:tabular-nums!important; }
	.stage-controls { top:10px!important;right:10px!important;gap:7px!important; }
	.stage-control { width:44px!important;height:44px!important;border:3px solid #18120E!important;border-radius:50%!important;background:#18120E!important;color:#D8B66A!important;box-shadow:inset 0 0 0 1px #D8B66A!important; }
	.stage-control svg { width:20px;height:20px;fill:none;stroke:#D8B66A;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round; }
	.stage-controls .info-button span { color:#D8B66A!important;font:700 20px Georgia,serif!important; }
	.stage-dev { position:absolute!important;z-index:39!important;top:10px!important;right:108px!important;width:44px!important; }
	.stage-dev summary { width:44px!important;height:44px!important;padding:0!important;border:3px solid #18120E!important;border-radius:50%!important;background:#18120E!important;box-shadow:inset 0 0 0 1px #D8B66A!important;display:grid!important;place-items:center!important;color:#D8B66A!important; }
	.stage-dev summary svg { width:21px;height:21px;fill:none;stroke:#D8B66A;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round; }
	.stage-dev .dev-actions { position:absolute;right:0;top:52px;width:max-content; }

	@media (orientation: portrait) {
		.scene { width:100vw!important;height:100dvh!important;overflow:hidden!important; }
		.game-layout { position:absolute!important;left:0!important;top:12vh!important;width:100vw!important;height:56.25vw!important;display:block!important;padding:0!important;margin:0!important; }
		.machine-stage { position:relative!important;left:auto!important;top:auto!important;width:100vw!important;height:56.25vw!important;aspect-ratio:16 / 9!important;margin:0!important; }
		.machine-shell { position:absolute!important;left:23.8%!important;top:23.5%!important;width:52.4%!important;height:53.5%!important;margin:0!important;padding:0!important; }
		.machine-shell .machine-top,.machine-shell .machine-bottom { display:none!important; }
		.reel-window { position:absolute!important;inset:0!important; }
		.game-heading { top:13vh!important; }
		.zeus-mascot { display:none!important; }
		.control-deck { left:50%!important;bottom:auto!important;top:calc(12vh + 56.25vw + 1vh)!important;width:98vw!important;height:auto!important;aspect-ratio:16 / 3!important; }
	}
</style>
