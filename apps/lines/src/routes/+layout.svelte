<script lang="ts">
	import { onMount, type Component, type Snippet } from 'svelte';
	import { page } from '$app/state';
	import ZeusRgsGame from '../components/zeus/ZeusRgsGame.svelte';

	type Props = { children: Snippet };

	const props: Props = $props();
	let LocalPreview = $state<Component | null>(null);
	let localPreviewError = $state('');
	const sessionID = $derived(page.url.searchParams.get('sessionID') ?? '');
	const rgsUrl = $derived(page.url.searchParams.get('rgs_url') ?? '');

	const hasRgsParameters = $derived(
		page.url.searchParams.has('sessionID') || page.url.searchParams.has('rgs_url'),
	);
	const hasCompleteRgsParameters = $derived(
		Boolean(
			page.url.searchParams.has('sessionID') &&
				page.url.searchParams.has('rgs_url') &&
				sessionID &&
				rgsUrl,
		),
	);

	onMount(() => {
		if (import.meta.env.DEV && !hasRgsParameters) {
			void import('../components/zeus/ZeusLocalPreview.svelte')
				.then((module) => {
					LocalPreview = module.default;
				})
				.catch((error) => {
					console.error('Local preview failed to initialize.', error);
					localPreviewError = error instanceof Error ? error.message : String(error);
				});
		}
	});
</script>

{#if import.meta.env.DEV && !hasRgsParameters}
	{#if LocalPreview}
		<LocalPreview />
	{:else}
		<main style="min-height:100vh;display:grid;place-items:center;background:#111a20;color:#f4eddd;font:14px system-ui,sans-serif">
			{#if localPreviewError}
				<div role="alert">Local preview failed to initialize: {localPreviewError}</div>
			{:else}
				Loading local test preview…
			{/if}
		</main>
	{/if}
{:else if hasRgsParameters && hasCompleteRgsParameters}
	<ZeusRgsGame />
{:else if hasRgsParameters}
	<main style="min-height:100vh;display:grid;place-items:center;padding:24px;background:#111a20;color:#f4eddd;font:14px/1.6 system-ui,sans-serif;text-align:center">
		<div>
			<h1>RGS session details are incomplete</h1>
			<p>Both <code>sessionID</code> and <code>rgs_url</code> are required. The local preview is disabled for this URL.</p>
		</div>
	</main>
{:else}
	<main style="min-height:100vh;display:grid;place-items:center;padding:24px;background:#111a20;color:#f4eddd;font:14px/1.6 system-ui,sans-serif;text-align:center">
		<div>
			<h1>RGS session required</h1>
			<p>Open the production game with its session URL. Local test controls are only available in development.</p>
		</div>
	</main>
{/if}

{@render props.children()}