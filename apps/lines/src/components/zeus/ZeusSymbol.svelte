<script lang="ts">
	import type { ZeusSymbol } from '../../game/zeusMysteryConfig';

	let {
		symbol,
		revealedAs,
		compact = false
	}: {
		symbol: ZeusSymbol;
		revealedAs?: ZeusSymbol;
		compact?: boolean;
	} = $props();

	let displaySymbol = $derived(symbol === 'MYSTERY' && revealedAs ? revealedAs : symbol);
</script>

<img
	class="symbol-art {displaySymbol.toLowerCase()}"
	class:compact
	src={`/${displaySymbol}.png`}
	alt={displaySymbol}
	draggable="false"
/>

<style>
	.symbol-art {
		width: 100%;
		height: 100%;
		object-fit: contain;
		filter: drop-shadow(0 3px 3px #07131b99);
		user-select: none;
	}
	.symbol-art.compact {
		filter: drop-shadow(0 2px 2px #05090c99);
	}
</style>
