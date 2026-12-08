/**
 * Which subagent each conversation's Subagents pane has open. The pill over
 * the composer, the swarm lanes and the pane's own list write it; the
 * conversation's workspace reads it, so they never pass callbacks through
 * CodeSurface. `at` makes picking the same child again (after the pane was
 * closed) a new request, so the pane reopens. No pick: the pane shows its list.
 */
class SubagentFocus {
  picked = $state<Record<string, { id: string; at: number }>>({});

  open(chatId: string, id: string): void {
    this.picked[chatId] = { id, at: Date.now() };
  }

  /** Back to the pane's list. */
  close(chatId: string): void {
    delete this.picked[chatId];
  }

  get(chatId: string): string | null {
    return this.picked[chatId]?.id ?? null;
  }
}

export const subagentFocus = new SubagentFocus();
