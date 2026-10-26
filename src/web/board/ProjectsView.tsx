// プロジェクト（design 7-14・2026-10-20 本人要望）: 子を持つ親（プロジェクト・シリーズ）の一覧。
// いちばん上の親ごとに1枚のカードで、締切（無ければ工程の締切）の近い順。
// カードは タイトル・1行の情報・ゲージ・次の工程 の4段で高さをそろえる（2026-10-22 本人要望。工程の中身はシリーズの図で）。
// タイトルでシリーズの図へ、番号で詳細へ、「次」の工程の名前でその工程の詳細へ。

import { useNavigate } from 'react-router';
import { diffDays } from '../../shared/dates.ts';
import type { Category } from '../../shared/types.ts';
import { firstBlocker } from '../../shared/waits.ts';
import { BlockerText, CloseButton } from '../components/TaskRow.tsx';
import { useOpenTask } from '../nav.ts';
import { cx, fmtDate, isDimmed } from '../util.ts';
import type { ProjectNode } from './logic.ts';

interface Props {
  projects: ProjectNode[];
  today: string;
  categories: Map<number, Category>;
}

export function ProjectsView({ projects, today, categories }: Props) {
  if (projects.length === 0) {
    return (
      <p className="px-4 py-8 text-center text-sm text-zinc-400">
        子タスクを持つ親はまだない。タスクの詳細で子を足すと、ここに並ぶ。
      </p>
    );
  }
  return (
    <div className="grid gap-3 px-4 pb-4 md:grid-cols-2">
      {projects.map((p) => (
        <ProjectCard key={p.task.id} node={p} today={today} categories={categories} />
      ))}
    </div>
  );
}

function ProjectCard({ node, today, categories }: { node: ProjectNode } & Omit<Props, 'projects'>) {
  const navigate = useNavigate();
  const openTask = useOpenTask();
  const t = node.task;
  const cat = t.categoryId !== null ? categories.get(t.categoryId) : undefined;
  const { total, done } = t.children;
  const pct = total ? Math.round((done / total) * 100) : 0;

  return (
    <section className="rounded-xl border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-baseline gap-2">
        <button
          type="button"
          onClick={() => navigate(`/board?v=series&s=${t.id}`)}
          className={cx(
            'min-w-0 flex-1 truncate text-left font-semibold leading-snug hover:underline',
            isDimmed(t) && 'opacity-60',
          )}
          title={`${t.title}（シリーズの図で見る）`}
        >
          {t.title}
        </button>
        <button
          type="button"
          onClick={() => openTask(t.id)}
          className="shrink-0 text-xs text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-300"
          title="詳細を開く"
        >
          {t.code}
        </button>
      </div>

      <div className="mt-1 flex h-4 items-center gap-x-3 overflow-hidden whitespace-nowrap text-xs text-zinc-500 dark:text-zinc-400">
        {cat && (
          <span className="flex items-center gap-1">
            <span className="size-2 rounded-full" style={{ background: cat.color }} />
            {cat.name}
          </span>
        )}
        {t.status === 'doing' && <span className="font-medium text-indigo-600 dark:text-indigo-400">進行中</span>}
        {t.blocked && (firstBlocker(t.dependsOn) ? (
          <span className="truncate"><BlockerText blocker={firstBlocker(t.dependsOn)!} today={today} /></span>
        ) : (
          <span>⛓ 待ち{t.waitVia ? `（親 ${t.waitVia.code}）` : ''}</span>
        ))}
        <Due node={node} today={today} />
      </div>

      <div className="mt-2 flex h-6 items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${pct}%` }} />
        </div>
        <span className="shrink-0 text-xs tabular-nums text-zinc-500">
          {done}/{total}
        </span>
        {node.finished && <CloseButton task={t} />}
      </div>

      <div className="mt-1 flex h-4 items-center gap-1 whitespace-nowrap text-xs">
        {node.finished ? (
          <span className="text-emerald-600 dark:text-emerald-400">工程が全部済んだ</span>
        ) : node.next[0] ? (
          <>
            <span className="shrink-0 text-zinc-500">次:</span>
            <button
              type="button"
              onClick={() => openTask(node.next[0]!.id)}
              className="min-w-0 truncate text-indigo-600 hover:underline dark:text-indigo-400"
              title={node.next[0].title}
            >
              {node.next[0].title}
            </button>
            {node.next.length > 1 && <span className="shrink-0 text-zinc-400">ほか{node.next.length - 1}</span>}
          </>
        ) : (
          <span className="truncate text-zinc-400">次: いま手を付けられる工程はない（待っている）</span>
        )}
      </div>
    </section>
  );
}

/** 自分の締切（無ければ工程のいちばん近い締切）。過ぎたら赤・今日は橙・3日以内は黄 */
function Due({ node, today }: { node: ProjectNode; today: string }) {
  const own = node.task.dueDate;
  const date = own ?? node.nextDue;
  if (!date) return null;
  const left = diffDays(date, today);
  return (
    <span
      className={cx(
        left < 0 && 'font-medium text-red-600 dark:text-red-400',
        left === 0 && 'font-medium text-orange-600 dark:text-orange-400',
        left > 0 && left <= 3 && 'text-amber-600 dark:text-amber-400',
      )}
    >
      ⏰ {fmtDate(date, today)}
      {own && node.task.dueTime && ` ${node.task.dueTime}`}
      {!own && '（工程）'}
    </span>
  );
}
