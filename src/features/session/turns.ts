import type { Item } from '@openworker-mobile/protocol';

/**
 * Groups a transcript the way the desktop does: the activity between your message and
 * the coworker's answer (tool calls, resolved approvals and the narration between them)
 * folds into one "N steps" block, and the final answer stays a normal message after it.
 */

type ToolItem = Extract<Item, { kind: 'tool' }>;
type ApprovalItem = Extract<Item, { kind: 'approval' }>;
type AssistantItem = Extract<Item, { kind: 'assistant' }>;
export type TurnItem = ToolItem | ApprovalItem | AssistantItem;

export interface Indexed<T extends Item = Item> {
  item: T;
  /** Position in the session's item list, for actions that address an item. */
  index: number;
}

export type Block =
  | { type: 'turn'; key: string; entries: Indexed<TurnItem>[]; live: boolean }
  | { type: 'item'; key: string; entry: Indexed };

const isResolvedApproval = (it: Item): it is ApprovalItem =>
  it.kind === 'approval' && !!it.resolved;

export function groupTranscript(items: Item[], running: boolean): Block[] {
  const blocks: Block[] = [];
  let run: Indexed<TurnItem>[] = [];

  const flush = (live: boolean) => {
    if (!run.length) return;
    const turn = run;
    run = [];
    const answers: Indexed<TurnItem>[] = [];
    // While a turn is live with activity, its trailing text is still narration.
    const keepTrailing = live && turn.some((e) => e.item.kind !== 'assistant');
    if (!keepTrailing)
      while (turn.length && turn[turn.length - 1].item.kind === 'assistant')
        answers.unshift(turn.pop() as Indexed<TurnItem>);
    if (turn.some((e) => e.item.kind !== 'assistant'))
      blocks.push({ type: 'turn', key: `t${turn[0].index}`, entries: turn, live });
    else turn.forEach((e) => blocks.push({ type: 'item', key: `i${e.index}`, entry: e }));
    answers.forEach((e) => blocks.push({ type: 'item', key: `i${e.index}`, entry: e }));
  };

  items.forEach((item, index) => {
    if (item.kind === 'tool' || item.kind === 'assistant' || isResolvedApproval(item)) {
      run.push({ item: item as TurnItem, index });
    } else {
      flush(false);
      blocks.push({ type: 'item', key: `i${index}`, entry: { item, index } });
    }
  });
  flush(running);
  return blocks;
}

export type StepRow =
  | { type: 'narration'; text: string }
  | { type: 'step'; tool: ToolItem; approval?: ApprovalItem }
  | { type: 'ask'; approval: ApprovalItem };

/**
 * The rows inside an open group. A resolved approval folds into its tool's row as a chip;
 * one with no matching call (usually declined) keeps its own "Wanted to …" row.
 */
export function stepRows(items: TurnItem[]): StepRow[] {
  const rows: StepRow[] = [];
  const rowOf = new Map<TurnItem, Extract<StepRow, { type: 'step' }>>();
  for (const it of items) {
    if (it.kind === 'assistant') {
      if (it.text) rows.push({ type: 'narration', text: it.text });
    } else if (it.kind === 'tool') {
      const row = { type: 'step' as const, tool: it };
      rowOf.set(it, row);
      rows.push(row);
    }
  }
  items.forEach((ap, at) => {
    if (ap.kind !== 'approval') return;
    let best: Extract<StepRow, { type: 'step' }> | undefined;
    if (ap.toolCallId) {
      // The server names the call an approval decided: trust that over any guess.
      const call = items.find(
        (it): it is ToolItem =>
          it.kind === 'tool' && it.callId === ap.toolCallId && it.name === ap.name,
      );
      best = call ? rowOf.get(call) : undefined;
      if (best?.approval) best = undefined;
    } else {
      // Older servers: the nearest unpaired call of the same tool.
      let bestDist = Infinity;
      items.forEach((it, i) => {
        if (it.kind !== 'tool' || it.name !== ap.name) return;
        const row = rowOf.get(it);
        if (!row || row.approval) return;
        if (Math.abs(i - at) < bestDist) {
          best = row;
          bestDist = Math.abs(i - at);
        }
      });
    }
    if (best && ap.resolved !== 'deny') best.approval = ap;
    else {
      const before = items
        .slice(0, at)
        .filter((it) => it.kind !== 'approval' && (it.kind !== 'assistant' || it.text)).length;
      rows.splice(before, 0, { type: 'ask', approval: ap });
    }
  });
  return rows;
}

/** "3 steps", counting tool calls and standalone asks, not narration. */
export function stepCount(rows: StepRow[]): number {
  return rows.filter((r) => r.type !== 'narration').length;
}
