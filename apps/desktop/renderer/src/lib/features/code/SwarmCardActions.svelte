<svelte:options runes={true} />

<!--
  What the user can do with a swarm card that waits on someone: a Review card
  is accepted (a writer's changes are applied to the project), sent back with
  a note (a fresh subagent retries with it) or given up; a Failed card is
  retried with a note. The same moves the lead makes. Shared by the card row
  in the Subagents panel's list and by the subagent's detail, so the answer is
  one click from wherever the card is being read.
-->

<script lang="ts">
  import { t } from 'svelte-i18n';
  import { Button, Input } from '$lib/components/ui';
  import { toastStore } from '$lib/stores/toast.svelte';
  import type { SwarmCard } from '$shared/agente-protocol';
  import { swarmStore } from './swarm.svelte';

  let { chatId, card }: { chatId: string; card: SwarmCard } = $props();

  let writing = $state(false);
  let note = $state('');
  let moving = $state(false);

  async function move(to: 'done' | 'backlog' | 'failed', text?: string) {
    moving = true;
    try {
      const said = await swarmStore.move(chatId, card.id, to, text);
      if (said) toastStore.success(said, 3500);
      writing = false;
      note = '';
    } catch (error) {
      toastStore.error(error instanceof Error ? error.message : String(error));
    } finally {
      moving = false;
    }
  }

  function focusNote(node: HTMLInputElement) {
    node.focus();
  }
</script>

{#if card.status === 'review' || card.status === 'failed'}
  {#if writing}
    <form class="note" onsubmit={(event) => { event.preventDefault(); void move('backlog', note.trim() || undefined); }}>
      <Input
        variant="inline"
        class="note-input"
        bind:value={note}
        placeholder={$t('code.swarm.notePlaceholder')}
        aria-label={$t('code.swarm.notePlaceholder')}
        action={focusNote}
        onkeydown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); writing = false; } }}
      />
      <Button size="sm" variant="secondary" type="submit" disabled={moving}>{card.status === 'review' ? $t('code.swarm.sendBack') : $t('code.swarm.retry')}</Button>
    </form>
  {:else}
    <div class="actions">
      {#if card.status === 'review'}
        <Button size="sm" variant="secondary" disabled={moving} onclick={() => void move('done')}>{$t('code.swarm.accept')}</Button>
        <Button size="sm" variant="ghost" disabled={moving} onclick={() => (writing = true)}>{$t('code.swarm.sendBack')}</Button>
        <Button size="sm" variant="ghost" class="give-up" disabled={moving} onclick={() => void move('failed')}>{$t('code.swarm.giveUp')}</Button>
      {:else}
        <Button size="sm" variant="ghost" disabled={moving} onclick={() => (writing = true)}>{$t('code.swarm.retry')}</Button>
      {/if}
    </div>
  {/if}
{/if}

<style>
  .actions, .note { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem; min-width: 0; }
  .actions :global(.give-up:hover) { color: var(--error); }
  .note :global(.note-input) { min-width: 0; flex: 1; height: 1.75rem; padding: 0 0.5rem; border: 1px solid var(--border); border-radius: var(--float-row-radius); background: transparent; color: var(--foreground); font: inherit; font-size: var(--text-xs); outline: none; }
  .note :global(.note-input:focus-visible) { border-color: var(--brand-accent); }
</style>
