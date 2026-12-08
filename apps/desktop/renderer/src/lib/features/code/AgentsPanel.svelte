<svelte:options runes={true} />

<!--
  The Subagents pane: every subagent of the conversation and, when swarm mode
  is on, the board they work — one pane instead of a Board pane stacked over
  a Subagent pane. Two states, one scroll:

  - List: the swarm switch as a plain row; then the board's cards grouped by
    column (Review first when stacked: it is the one state that needs you);
    then what the members told each other; then the subagents no card owns.
    A card that has a subagent shows that subagent's live activity and time on
    its right edge, so the board is never a stale plan.
  - Detail: a back row, the card the subagent works (its links, files and the
    Accept / Send back / Give up answer), then the subagent itself.

  Scannable, flat: rows on the pane's canvas lit on hover, no card frames, no
  frame around the switch. Edges: mark and card id hard left in columns, the
  title beside them, state and time hard right. Defaults and settled states
  stay grey; working is the bright row, review the amber `◆`, failed red.
-->

<script lang="ts">
  import { t } from 'svelte-i18n';
  import { Button, Switch } from '$lib/components/ui';
  import TileMeter from '$lib/components/ui/TileMeter.svelte';
  import { ChevronLeft } from '$lib/icons';
  import type { ChatSession } from '$lib/types/chat';
  import { toastStore } from '$lib/stores/toast.svelte';
  import { confirmStore } from '$lib/stores/confirm.svelte';
  import { formatToolDuration, titleCaseToolName } from '$lib/utils/tool-ui';
  import { copy } from '$lib/copy';
  import type { CodeChild, OrchestratorTaskSummary, SwarmCard } from '$shared/agente-protocol';
  import { codeStore } from './code.svelte';
  import { orchestratorTasks } from './code-ipc';
  import { driverBadgeLabel } from './drivers.svelte';
  import { subagentFocus } from './subagent-focus.svelte';
  import { childActivity, childElapsedMs, sessionChildren } from './subagent-row';
  import { cardWhoLabel, cardsByChild, feedsOf } from './swarm-lanes';
  import { columnsOf, swarmStore, tallyOf } from './swarm.svelte';
  import SubagentView from './SubagentView.svelte';
  import SwarmCardActions from './SwarmCardActions.svelte';
  import SwarmFindingList from './SwarmFindingList.svelte';

  let { chat }: { chat: ChatSession } = $props();

  const chatId = $derived(chat.id);
  const run = $derived(codeStore.runFor(chat.id));
  const children = $derived(sessionChildren(chat.messages, run?.children ?? []));
  const childById = $derived(new Map(children.map((child) => [child.id, child])));
  const board = $derived(swarmStore.boardFor(chat.id));
  const cardByChild = $derived(cardsByChild(board));
  const enabled = $derived(!!board?.enabled);
  const columns = $derived(columnsOf(board));
  const tally = $derived(tallyOf(board));
  const findings = $derived(board?.findings ?? []);
  /** Subagents no board card owns: plain spawns, and swarm-off conversations. */
  const others = $derived(children.filter((child) => !cardByChild.has(child.id)));
  const childId = $derived(subagentFocus.get(chat.id));
  const focusedCard = $derived(childId ? cardByChild.get(childId) : undefined);
  const live = $derived(children.some((child) => child.status === 'running'));
  const sessionId = $derived(codeStore.sessionIdFor(chat.id));

  let now = $state(Date.now());
  $effect(() => {
    if (!live) return;
    const timer = setInterval(() => (now = Date.now()), 1000);
    return () => clearInterval(timer);
  });

  $effect(() => {
    void sessionId;
    void swarmStore.load(chatId).catch(() => {});
  });

  let delegatedTasks = $state<OrchestratorTaskSummary[]>([]);
  $effect(() => {
    const sid = sessionId;
    void board;
    if (!sid) {
      delegatedTasks = [];
      return;
    }
    let active = true;
    void orchestratorTasks(sid)
      .then((list) => { if (active) delegatedTasks = list; })
      .catch(() => {});
    return () => { active = false; };
  });

  /** The switch follows the store; a failed change puts it back. */
  let checked = $state(false);
  let switching = $state(false);
  $effect(() => { checked = enabled; });

  async function toggle(on: boolean) {
    switching = true;
    try {
      await swarmStore.setEnabled(chatId, on);
    } catch (error) {
      checked = swarmStore.enabled(chatId);
      toastStore.error(String(error));
    } finally {
      switching = false;
    }
  }

  /** Unreviewed or unstarted work goes with a clear: ask before dropping it. */
  function clearBoard() {
    const pending = (board?.cards ?? []).filter((card) => card.status === 'review' || card.status === 'backlog').length;
    const go = () => void swarmStore.clear(chatId).catch((error) => toastStore.error(String(error)));
    if (!pending) return go();
    confirmStore.show({
      title: $t('code.swarm.clearTitle'),
      message: $t('code.swarm.clearMessage', { values: { n: pending } }),
      confirmLabel: $t('code.swarm.clear'),
      danger: true,
      onConfirm: go
    });
  }

  function childOf(card: SwarmCard): CodeChild | undefined {
    return card.child_id ? childById.get(card.child_id) : undefined;
  }

  function mark(card: SwarmCard): string {
    return card.status === 'done' ? '✓' : card.status === 'failed' ? '✕' : card.status === 'review' ? '◆' : '○';
  }

  /**
   * The right edge: what a working card's subagent is doing, or that it
   * failed. Every other state is the heading the card sits under — said once.
   */
  function cardState(card: SwarmCard, child: CodeChild | undefined): string {
    if (card.status === 'working') return (child && childActivity(child)) || $t('code.swarm.column.working');
    if (card.status === 'failed') return $t('code.swarm.lane.failed');
    return '';
  }

  /** What a card waits for and whom it feeds. */
  function links(card: SwarmCard): string {
    const parts: string[] = [];
    if (card.status === 'backlog' && card.depends_on?.length) parts.push($t('code.swarm.waitsFor', { values: { cards: card.depends_on.join(', ') } }));
    const feeds = feedsOf(board, card);
    if (feeds.length) parts.push($t('code.swarm.lane.feeds', { values: { cards: feeds.join(', ') } }));
    return parts.join(' · ');
  }

  function owned(card: SwarmCard): string {
    const owns = card.owns ?? [];
    return owns.length <= 2 ? owns.join(', ') : `${owns.slice(0, 2).join(', ')} +${owns.length - 2}`;
  }

  function changed(card: SwarmCard): string[] {
    return (card.work?.files ?? []).map((file) => file.path);
  }

  function childState(child: CodeChild): string {
    if (child.status === 'running') return childActivity(child) ?? copy.status.working;
    return child.status === 'error' ? copy.tool.failed : copy.tool.done;
  }

  function elapsedLabel(child: CodeChild | undefined): string {
    const ms = child ? childElapsedMs(child, now) : undefined;
    return ms === undefined ? '' : formatToolDuration(ms);
  }

  function open(id: string) {
    subagentFocus.open(chatId, id);
  }
</script>

<!-- A card's facts under its title: who works it, its links, files, result. -->
{#snippet cardFacts(card: SwarmCard, child: CodeChild | undefined, withResult: boolean)}
  {@const who = cardWhoLabel(card, child)}
  {@const linkText = links(card)}
  {#if who || driverBadgeLabel(card.instance_id)}<span class="line">{#if driverBadgeLabel(card.instance_id)}{driverBadgeLabel(card.instance_id)} · {/if}{who}</span>{/if}
  {#if linkText}<span class="line">{linkText}</span>{/if}
  {#if card.owns?.length && card.status !== 'done'}<span class="line mono" title={card.owns.join('\n')}>{owned(card)}</span>{/if}
  {#if card.status === 'review' && changed(card).length}<span class="line" title={changed(card).join('\n')}>{$t('code.swarm.changes', { values: { n: changed(card).length } })}</span>{/if}
  {#if withResult && card.result && card.status !== 'working' && card.status !== 'backlog'}<span class="result">{card.result}</span>{/if}
{/snippet}

{#if childId}
  {#key childId}
    <SubagentView {chat} {childId}>
      {#snippet lead()}
        <div class="back">
          <Button variant="plain" type="button" class="back-btn ui-local-7a3e1c55" onclick={() => subagentFocus.close(chatId)}>
            <ChevronLeft class="size-3.5" />{$t('sessionHud.allSubagents')}
          </Button>
        </div>
        {#if focusedCard}
          {@const card = focusedCard}
          <section class="focus-card status-{card.status}" aria-label={card.title}>
            <span class="mark" aria-hidden="true">{#if card.status === 'working'}<TileMeter mode={run?.stopping ? 'stopped' : 'busy'} />{:else}{mark(card)}{/if}</span>
            <span class="id">{card.id}</span>
            <span class="body">
              <span class="title">{card.title}</span>
              {@render cardFacts(card, childOf(card), false)}
              <SwarmCardActions {chatId} {card} />
            </span>
          </section>
        {/if}
      {/snippet}
    </SubagentView>
  {/key}
{:else}
  <div class="pane-body agents" data-agents-panel>
    <label class="switch-row">
      <span class="switch-text">
        <span class="switch-title">{$t('code.swarm.mode')}</span>
        <span class="switch-hint">{enabled ? $t('code.swarm.onHint') : $t('code.swarm.offHint')}</span>
      </span>
      <Switch label={$t('code.swarm.mode')} bind:checked disabled={switching} onchange={(on) => void toggle(on)} />
    </label>

    {#if tally.total}
      <p class="tally" role="status">
        {$t('code.swarm.cards', { values: { n: tally.total } })}
        {#if tally.working}<span> · {$t('code.swarm.working', { values: { n: tally.working } })}</span>{/if}
        {#if tally.review}<span class="needs-you"> · {$t('code.swarm.toReview', { values: { n: tally.review } })}</span>{/if}
        {#if tally.failed}<span class="failed-count"> · {$t('code.swarm.failed', { values: { n: tally.failed } })}</span>{/if}
      </p>

      <div class="columns">
        {#each columns as column (column.id)}
          {#if column.cards.length}
            <section class="column col-{column.id}" aria-labelledby={`agents-${chatId}-${column.id}`}>
              <h3 class="pane-heading" id={`agents-${chatId}-${column.id}`}>{$t(`code.swarm.column.${column.id}`)}<span class="pane-count">{column.cards.length}</span></h3>
              {#each column.cards as card (card.id)}
                {@const child = childOf(card)}
                <div class="card-wrap">
                  <Button variant="plain" type="button" class="card status-{card.status} ui-local-7a3e1c55" disabled={!card.child_id}
                    onclick={() => card.child_id && open(card.child_id)} title={card.child_id ? $t('code.swarm.openCard') : undefined}>
                    <span class="mark" aria-hidden="true">{#if card.status === 'working'}<TileMeter mode={run?.stopping ? 'stopped' : 'busy'} />{:else}{mark(card)}{/if}</span>
                    <span class="id">{card.id}</span>
                    <span class="body">
                      <span class="head">
                        <span class="title">{card.title}</span>
                        <span class="side" class:ui-shimmer-text={card.status === 'working' && !!child && child.status === 'running'}>{cardState(card, child)}{#if card.status !== 'backlog' && elapsedLabel(child)}<span class="time">{elapsedLabel(child)}</span>{/if}</span>
                      </span>
                      {@render cardFacts(card, child, true)}
                    </span>
                  </Button>
                  {#if card.status === 'review' || card.status === 'failed'}
                    <div class="card-actions"><SwarmCardActions {chatId} {card} /></div>
                  {/if}
                </div>
              {/each}
            </section>
          {/if}
        {/each}
      </div>

      {#if findings.length}
        <section class="findings" aria-labelledby={`agents-${chatId}-findings`}>
          <h3 class="pane-heading" id={`agents-${chatId}-findings`}>{$t('code.swarm.lane.findings')}<span class="pane-count">{findings.length}</span></h3>
          <div class="findings-list"><SwarmFindingList {findings} /></div>
        </section>
      {/if}
    {:else if enabled}
      <p class="pane-empty">{$t('code.swarm.emptyOn')}</p>
    {/if}

    {#if others.length}
      <section aria-labelledby={`agents-${chatId}-others`}>
        <h3 class="pane-heading" id={`agents-${chatId}-others`}>{$t('sessionHud.subagents')}<span class="pane-count">{others.length}</span></h3>
        {#each others as child (child.id)}
          <Button variant="plain" type="button" class="pane-row other ui-local-7a3e1c55" onclick={() => open(child.id)} data-subagent-pick={child.id}>
            <span class="dot" data-state={child.status} aria-hidden="true"></span>
            <span class="pane-row-label">{child.description || titleCaseToolName(child.kind)}</span>
            <span class="pane-row-aside" class:text-error={child.status === 'error'}>
              <span class:ui-shimmer-text={child.status === 'running'}>{childState(child)}</span>{#if elapsedLabel(child)}<span class="time">{elapsedLabel(child)}</span>{/if}
            </span>
          </Button>
        {/each}
      </section>
    {/if}

    {#if delegatedTasks.length}
      <section aria-labelledby={`agents-${chatId}-delegated`}>
        <h3 class="pane-heading" id={`agents-${chatId}-delegated`}>{$t('code.swarm.delegatedTitle')}<span class="pane-count">{delegatedTasks.length}</span></h3>
        {#each delegatedTasks as task (task.task_id)}
          <div class="pane-row delegated">
            <span class="mark" aria-hidden="true">{task.status === 'completed' ? '✓' : task.status === 'failed' || task.status === 'cancelled' ? '✕' : '●'}</span>
            <span class="pane-row-label"><span class="driver">{driverBadgeLabel(task.instance_id) || task.instance_id}</span> {task.summary || task.error || task.task_id}</span>
            <span class="pane-row-aside">{task.status}</span>
          </div>
        {/each}
      </section>
    {/if}

    {#if !tally.total && !others.length && !delegatedTasks.length && !enabled}
      <p class="pane-empty">{$t('sessionHud.none')}</p>
    {/if}

    {#if tally.total && !tally.working}
      <div class="foot"><Button size="sm" variant="ghost" onclick={clearBoard}>{$t('code.swarm.clear')}</Button></div>
    {/if}
  </div>
{/if}

<style>
  .agents { container-type: inline-size; }

  /* The switch is a row like the rest: label hard left, switch hard right. */
  .switch-row { display: flex; align-items: center; gap: 1rem; padding: 0.375rem 0.5rem; border-radius: var(--float-row-radius); cursor: pointer; transition: background-color var(--motion-instant) var(--motion-ease); }
  .switch-row:hover { background: var(--float-row-hover); }
  .switch-text { display: grid; min-width: 0; flex: 1; gap: 0.125rem; }
  .switch-title { font-size: var(--text-sm); font-weight: 500; color: var(--foreground); }
  .switch-hint { font-size: var(--text-xs); line-height: 1.45; color: var(--muted-foreground); }
  .tally { margin: -0.5rem 0 0; padding: 0 0.5rem; font-size: var(--text-xs); color: var(--muted-foreground); font-variant-numeric: tabular-nums; }
  .needs-you { color: var(--warning); font-weight: 500; }
  .failed-count { color: var(--error); }

  /* Stacked in a side pane, Review leads (it is the one state waiting on you);
     wide, the board reads left to right like any kanban. */
  .columns { display: flex; flex-direction: column; gap: 1rem; }
  .col-review { order: -1; }
  @container (min-width: 52rem) {
    .columns { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); align-items: start; }
    .col-review { order: 0; }
  }
  .column { display: grid; gap: 1px; min-width: 0; }

  /* mark · id · body: the id is a column so cards line up and findings
     (`c1 → c2`) can be matched by eye. */
  :global(.card.ui-local-7a3e1c55), .focus-card {
    display: grid; grid-template-columns: 1rem 1.75rem minmax(0, 1fr); column-gap: 0.5rem; align-items: baseline;
    width: 100%; min-width: 0; padding: 0.4375rem 0.5rem; border-radius: var(--float-row-radius);
    text-align: left; font: inherit; font-size: var(--text-xs); color: var(--muted-foreground);
    transition: background-color var(--motion-instant) var(--motion-ease);
  }
  :global(.card.ui-local-7a3e1c55:not(:disabled)) { cursor: pointer; }
  :global(.card.ui-local-7a3e1c55:not(:disabled):hover), :global(.card.ui-local-7a3e1c55:focus-visible) { background: var(--float-row-hover); }
  /* A card nobody works yet is waiting, not unavailable: no half-faded look. */
  :global(.card.ui-local-7a3e1c55:disabled) { opacity: 1; cursor: default; }
  /* On the title's line, not the card's middle. */
  .mark { display: inline-flex; justify-content: center; align-self: start; padding-top: 0.1875rem; font-size: var(--text-xs); line-height: 1; }
  .id { font-variant-numeric: tabular-nums; }
  .body { display: grid; gap: 0.125rem; min-width: 0; }
  .head { display: flex; align-items: baseline; gap: 0.75rem; min-width: 0; }
  .title { min-width: 0; flex: 1; font-size: var(--text-sm); color: var(--text-secondary, var(--foreground)); overflow-wrap: anywhere; }
  .side { display: inline-flex; flex-shrink: 0; gap: 0.5rem; max-width: 50%; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  .time { font-variant-numeric: tabular-nums; }
  .line { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .line.mono { font-family: var(--font-mono); }
  .result { display: -webkit-box; -webkit-line-clamp: 3; line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; line-height: 1.5; color: var(--prose-ink, var(--foreground)); }

  :global(.status-working.ui-local-7a3e1c55) .title, .focus-card.status-working .title { color: var(--foreground); font-weight: 500; }
  :global(.status-working.ui-local-7a3e1c55) .side { color: var(--foreground); }
  :global(.status-review.ui-local-7a3e1c55) .mark, .focus-card.status-review .mark { color: var(--warning); }
  :global(.status-review.ui-local-7a3e1c55) .title { color: var(--foreground); font-weight: 500; }
  :global(.status-failed.ui-local-7a3e1c55) .mark, :global(.status-failed.ui-local-7a3e1c55) .side, .focus-card.status-failed .mark { color: var(--error); }
  :global(.status-done.ui-local-7a3e1c55) .title { color: var(--muted-foreground); }
  /* Actions start on the card's title edge (past mark and id). */
  .card-actions { padding: 0 0.5rem 0.375rem calc(0.5rem + 1rem + 1.75rem + 1rem); }

  .findings-list { padding: 0 0.5rem; }

  .dot { width: 0.4375rem; height: 0.4375rem; flex-shrink: 0; border-radius: var(--radius-full); background: color-mix(in srgb, var(--muted-foreground) 70%, transparent); }
  .dot[data-state='running'] { background: var(--brand-accent); }
  .dot[data-state='error'] { background: var(--destructive); }
  :global(.other.ui-local-7a3e1c55) .pane-row-aside { display: inline-flex; gap: 0.5rem; }
  .delegated { font-size: var(--text-xs); color: var(--muted-foreground); }
  .delegated .driver { font-weight: 500; color: var(--foreground); }

  .foot { display: flex; }

  /* Detail: one back row, then the card being read, then the subagent. */
  .back { margin: -0.25rem 0 -0.5rem; }
  :global(.back-btn.ui-local-7a3e1c55) { display: inline-flex; align-items: center; gap: 0.25rem; height: 1.75rem; padding: 0 0.5rem 0 0.25rem; border-radius: var(--radius-full); color: var(--muted-foreground); font-size: var(--text-xs); transition: background-color var(--motion-instant) var(--motion-ease), color var(--motion-instant) var(--motion-ease); }
  :global(.back-btn.ui-local-7a3e1c55:hover), :global(.back-btn.ui-local-7a3e1c55:focus-visible) { background: var(--float-row-hover); color: var(--foreground); }
  .focus-card .body :global(.actions), .focus-card .body :global(.note) { margin-top: 0.375rem; }
</style>
