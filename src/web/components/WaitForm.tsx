// 待ちのノードを足す小さなフォーム（design 4-2b）。タスクの詳細の「先にやる」とシリーズの図で使う。
// 相手待ち＝何を待つか・相手・見込み日（どれも後から直せる）／日付待ち＝その日（その日になったら自動で済む）。

import { useState } from 'react';
import { WAIT_LABEL, type WaitKind } from '../../shared/constants.ts';
import type { TaskDetail } from '../../shared/types.ts';
import { dateWaitTitle } from '../../shared/waits.ts';
import { api, useWrite } from '../api.ts';
import { toast } from '../toast.ts';
import { cx } from '../util.ts';
import { DatePicker } from './DatePicker.tsx';

const inputCls =
  'min-w-0 rounded-md border border-zinc-300 bg-transparent px-2.5 py-1.5 text-sm outline-none focus:border-indigo-500 dark:border-zinc-700';

interface Props {
  kind: WaitKind;
  /** この待ちが止めるタスク（詳細から足すとき）。親とカテゴリはサーバがそのタスクに合わせる */
  blocks?: number[];
  /** 置く親（シリーズの図から足すとき。null＝いちばん上の段） */
  parentId?: number | null;
  onDone: (created?: TaskDetail) => void;
}

export function WaitForm({ kind: initial, blocks, parentId, onDone }: Props) {
  const [kind, setKind] = useState<WaitKind>(initial);
  const [title, setTitle] = useState('');
  const [who, setWho] = useState('');
  const [date, setDate] = useState<string | null>(null);
  const create = useWrite(() =>
    api.create({
      title: title.trim() || dateWaitTitle(date!),
      kind,
      waitWho: kind === 'party' ? who.trim() || null : null,
      waitDate: date,
      ...(blocks ? { blocks } : {}),
      ...(parentId !== undefined ? { parentId } : {}),
    }),
  );
  const ready = kind === 'party' ? title.trim() !== '' : date !== null;
  const submit = () => {
    if (!ready || create.isPending) return;
    create.mutate(undefined, {
      onSuccess: (t) => {
        toast(`${t.code} ${WAIT_LABEL[kind]}を足した`);
        onDone(t);
      },
    });
  };

  return (
    <form
      className="mt-2 space-y-2 rounded-lg border border-amber-300 bg-amber-50/60 p-3 dark:border-amber-800 dark:bg-amber-950/30"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <div className="flex gap-1.5 text-xs">
        {(['party', 'date'] as const).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setKind(k)}
            className={cx(
              'rounded-full px-2.5 py-1',
              kind === k ? 'bg-amber-600 text-white' : 'bg-white text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300',
            )}
          >
            {k === 'party' ? '⏳ ' : '📆 '}
            {WAIT_LABEL[k]}
          </button>
        ))}
      </div>
      {kind === 'party' ? (
        <>
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="何を待つか（例: 参加の許可）"
            className={cx(inputCls, 'w-full')}
          />
          <div className="flex flex-wrap items-center gap-2">
            <input value={who} onChange={(e) => setWho(e.target.value)} placeholder="相手（例: 運営）" className={cx(inputCls, 'w-40')} />
            <DatePicker value={date} onChange={setDate} clearable placeholder="見込み日（なくてよい）" />
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <DatePicker value={date} onChange={setDate} placeholder="この日からできる" />
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={date ? dateWaitTitle(date) : '名前（なくてよい）'}
            className={cx(inputCls, 'flex-1')}
          />
        </div>
      )}
      <div className="flex items-center gap-3 text-sm">
        <button
          type="submit"
          disabled={!ready || create.isPending}
          className="rounded-md bg-amber-600 px-3 py-1.5 text-white disabled:opacity-40"
        >
          足す
        </button>
        <button type="button" onClick={() => onDone()} className="text-zinc-500">
          やめる
        </button>
        <span className="text-xs text-zinc-500">
          {kind === 'party' ? '来たら丸を押して済みにする' : 'その日になったら自動で済む'}
        </span>
      </div>
    </form>
  );
}
