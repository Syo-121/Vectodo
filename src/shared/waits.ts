// 待ちのノード（相手待ち・日付待ち・design 4-2b）の言い方。画面と MCP で同じものを使う純粋関数。
// 止まっている理由はいつも依存で表す: 止めているのが自分のタスクか、相手（party）か、日付（date）かの違いだけ。

import { diffDays } from './dates.ts';
import type { TaskKind } from './constants.ts';

interface WaitLike {
  title: string;
  kind: TaskKind;
  waitWho: string | null;
  waitDate: string | null;
}

/** M/D（年が違えば YYYY/M/D） */
function md(date: string, today?: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  return today && today.slice(0, 4) !== date.slice(0, 4) ? `${y}/${m}/${d}` : `${m}/${d}`;
}

/** 日付待ちの題名の既定（題名を入れなかったとき） */
export function dateWaitTitle(date: string): string {
  return `${md(date)} になるまで`;
}

/** 待ちの一言。相手待ち＝「運営: Discord の許可」・日付待ち＝「11/1 から」 */
export function waitLabel(w: WaitLike, today?: string): string {
  if (w.kind === 'party') return w.waitWho ? `${w.waitWho}: ${w.title}` : w.title;
  if (w.kind === 'date' && w.waitDate) return `${md(w.waitDate, today)} から`;
  return w.title;
}

/** 本人待ちと見なす相手待ちの相手 */
const SELF_NAMES = ['本人', '自分'];

/** 相手待ちで、相手が本人（AI に任せた作業が、こちらの番で止まっている・design 4-10） */
export function isSelfWait(w: Pick<WaitLike, 'kind' | 'waitWho'>): boolean {
  return w.kind === 'party' && w.waitWho !== null && SELF_NAMES.includes(w.waitWho.trim());
}

/** 待ち始めてからの日数（待ち始め＝作った日） */
export function waitedDays(createdAt: string, today: string): number {
  return Math.max(0, diffDays(today, createdAt.slice(0, 10)));
}

/** 止めているもののうち、行に出す1件: 待ちのノードがあればそれ（相手・日付のほうが知りたい）、無ければ最初の依存先 */
export function firstBlocker<T extends WaitLike & { status: string }>(dependsOn: T[]): T | undefined {
  const open = dependsOn.filter((d) => d.status === 'todo' || d.status === 'doing');
  return open.find((d) => d.kind !== 'task') ?? open[0];
}
