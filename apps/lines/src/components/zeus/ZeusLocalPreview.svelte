<script lang="ts">
	import { page } from '$app/state';
	import ZeusMysteryScene from './ZeusMysteryScene.svelte';
	import { stateZeusMock, zeusMockActions } from '../../game/zeusMysteryMockRgs.svelte';
	import { stateBet } from 'state-shared';

	stateBet.currency = 'USD';
</script>

<ZeusMysteryScene
	board={stateZeusMock.board}
	bet={stateZeusMock.bet}
	balance={stateZeusMock.balance}
	totalWin={stateZeusMock.totalWin}
	freeSpinsRemaining={stateZeusMock.freeSpinsRemaining}
	freeSpinsTotal={stateZeusMock.freeSpinsTotal}
	freeSpinsPlayed={stateZeusMock.freeSpinsPlayed}
	isFreeSpins={stateZeusMock.isFreeSpins}
	showFreeSpinsWon={stateZeusMock.showFreeSpinsWon}
	isSpinning={stateZeusMock.isSpinning}
	isLocalPreview={true}
	socialMode={page.url.searchParams.get('social') === 'true'}
	currencyLabel="USD"
	reelsLandedCount={stateZeusMock.reelsLandedCount}
	mysteryPhase={stateZeusMock.mysteryPhase}
	activeWinLine={stateZeusMock.activeWinLine}
	payoutCallout={stateZeusMock.payoutCallout}
	statusMessage={stateZeusMock.statusMessage}
	onSpin={zeusMockActions.spin}
	onBetChange={zeusMockActions.changeBet}
	onMysteryDemo={zeusMockActions.mysteryDemo}
	onFreeSpinsDemo={zeusMockActions.freeSpinsDemo}
	onBonusBuy={zeusMockActions.buyBonus}
/>
