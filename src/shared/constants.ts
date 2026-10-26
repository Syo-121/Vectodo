// 状態・優先度の定数。画面が zod を読み込まずに済むよう schemas.ts から分けてある。

export const STATUSES = ['todo', 'doing', 'done', 'canceled'] as const;
export const OPEN_STATUSES = ['todo', 'doing'] as const;
export type Status = (typeof STATUSES)[number];

export const STATUS_LABEL: Record<Status, string> = {
  todo: '未着手',
  doing: '進行中',
  done: '完了',
  canceled: '中止',
};
/**
 * タスクの種類（design 3-1・4-2b）。待ちのノードは、待つ相手を依存の線の先に置くための行:
 * party＝相手待ち（来たら完了）・date＝日付待ち（その日になったらサーバが完了にする）
 */
export const TASK_KINDS = ['task', 'party', 'date'] as const;
export type TaskKind = (typeof TASK_KINDS)[number];
export type WaitKind = Exclude<TaskKind, 'task'>;
export const WAIT_LABEL: Record<WaitKind, string> = { party: '相手待ち', date: '日付待ち' };

export const PRIORITY_LABEL: Record<number, string> = { 1: '高', 2: '中', 3: '低' };

/** ノートの色（Google Keep と同じ並び・design 3-6e） */
export const NOTE_COLORS = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'pink', 'brown', 'gray'] as const;
export type NoteColor = (typeof NOTE_COLORS)[number];

/** 依存の図で、親を持たないタスクどうしをまとめた仮のシリーズ（id 0・v4） */
export const TOP_SERIES_TITLE = '親なし（いちばん上の段）';

export function isOpen(status: Status): boolean {
  return (OPEN_STATUSES as readonly string[]).includes(status);
}
