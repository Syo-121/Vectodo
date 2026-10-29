// 今日（design 7-3・4-10・4-11）: いちばん上に「次にやること」（期限切れ・今日締切・今日やる日・締切が迫るものを急ぐ順に1本で。
// なぜそれかの一言と、今日やる／明日のボタン）、その下に目標の進み具合と［＋］（design 7-15）、「今日の流れ」（Google の予定と締切を
// 1本の時間軸に並べ、このあとの空きを出す）、「Claude が待っている」（本人待ちのノード）、「閉じる？」、「催促する？」（見込み日を過ぎた
// 相手待ち・design 4-2b）、畳んだ「手が空いたら」（7日以内の締切・進行中・急がないけど優先度「高」）「待っているもの」「今日完了」。
// 並べ方はサーバが shared/next.ts の rankNext で決める（MCP の今日と同じ順）。右上は今日の分の時間と、このあとの空き。

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { dayFlow, fmtClock } from '../../shared/flow.ts';
import { duePassed, NEXT_KINDS, nextReason } from '../../shared/next.ts';
import type { Category, MyTurn, NextItem, NextKind, Task } from '../../shared/types.ts';
import { api, useCategories, useGoalPlans, useGoals, useOverlay, useSettings, useToday, useWrite } from '../api.ts';
import { GoalTodayRow } from '../components/GoalParts.tsx';
import { planTask } from '../goalPlans.ts';
import { PageHeader } from '../components/Layout.tsx';
import { FlowSection, useNow } from '../components/TodayFlow.tsx';
import { CloseButton, TaskRow } from '../components/TaskRow.tsx';
import { useLocalState } from '../storage.ts';
import { toast } from '../toast.ts';
import { addDays, CARD, cx, fmtDate, fmtMonthDay, fmtSpan } from '../util.ts';

const TONE: Record<NextKind, string> = {
  overdue: 'text-red-600 dark:text-red-400',
  dueToday: 'text-orange-600 dark:text-orange-400',
  doing: 'text-indigo-600 dark:text-indigo-400',
  doToday: 'text-indigo-600 dark:text-indigo-400',
  atRisk: 'text-amber-600 dark:text-amber-400',
  dueSoon: 'text-zinc-500 dark:text-zinc-400',
  important: 'text-zinc-500 dark:text-zinc-400',
};
const H2 = 'px-7 pb-2 text-xs font-semibold tracking-wide text-zinc-500';
/** 今日の分＝期限切れ・今日締切・今日やる日（持ち越し含む）と、やる日に今日が入っているもの（進行中を今日の空きに置いた など） */
const TODAY_SHARE: NextKind[] = ['overdue', 'dueToday', 'doToday'];

export function TodayPage() {
  const { data: v, isLoading } = useToday();
  const { data: cats = [] } = useCategories(true);
  const { data: settings } = useSettings();
  const [spareOpen, setSpareOpen] = useLocalState('today.spareOpen', false);
  const [waitOpen, setWaitOpen] = useLocalState('today.waitOpen', false);
  const [showDone, setShowDone] = useState(false);
  const categories = new Map(cats.map((c) => [c.id, c]));
  const now = useNow();
  const { data: gcal } = useOverlay(v?.today ?? '', v?.today ?? '', !!v);
  // 目標は、いま数えているもの（始まっていない・終わったものは出さない）
  const { data: goals = [] } = useGoals();
  const activeGoals = goals.filter((g) => !g.progress.notStarted && !g.progress.ended);
  // 今日の目標をやる時間（design 4-14）。まだのものは置いたタスクと同じに今日の流れへ混ぜる
  const { data: plans = [] } = useGoalPlans(v?.today ?? '', v?.today ?? '', !!v);

  if (isLoading || !v) return <p className="p-4 text-sm text-zinc-400">読み込み中…</p>;
  const today = v.today;
  const connected = gcal?.connected ?? false;
  const dayStart = settings?.dayStartMin ?? 8 * 60;
  const dayEnd = settings?.dayEndMin ?? 23 * 60;
  const placed = [...v.placed, ...plans.filter((p) => !p.done && p.start).map(planTask)];
  const flow = dayFlow({
    today,
    events: gcal?.events ?? [],
    deadlines: v.deadlines,
    placed,
    now,
    dayStart,
    dayEnd,
  });
  const clock = fmtClock(now);
  const next = v.ranked.filter((n) => NEXT_KINDS.includes(n.kind));
  // 手が空いたら: 7日以内の締切（日ごと）・進行中・急がないけど優先度「高」
  const soon = v.ranked.filter((n) => n.kind === 'dueSoon');
  const doing = v.ranked.filter((n) => n.kind === 'doing');
  const important = v.ranked.filter((n) => n.kind === 'important');
  const spare = soon.length + doing.length + important.length;

  // 今日の分の時間（その日の配分時間、無ければ見積）を、このあとの空き（Google につながっていなければ1日の容量）と比べる
  const share = v.ranked.filter((n) => TODAY_SHARE.includes(n.kind) || n.plannedToday);
  const load = share.reduce(
    (sum, n) => sum + (n.task.doDates.find((d) => d.date === today)?.minutes ?? n.task.estimateMin ?? 0),
    0,
  );
  // 使える時間＝このあとの空き＋予定に重ねて置いた時間（ながら）
  const room = connected ? flow.freeMin + flow.alongMin : (settings?.dailyCapacityMin ?? 360);
  // 今日の分の進み具合（済んだものと合わせて）
  const left = share.length;
  const done = v.doneToday.length;
  // 子が全部終わった親（design 4-3）。つながっていないとき、前の版で保存した返事には無いので空として扱う
  const closable = v.closable ?? [];
  const nudge = v.nudge ?? [];
  const myTurn = v.myTurn ?? [];
  const empty = next.length === 0 && myTurn.length === 0 && v.waiting.length === 0 && closable.length === 0 && nudge.length === 0;

  return (
    <div>
      <PageHeader title={`今日 ${fmtMonthDay(today, today)}`}>
        {load > 0 && (
          <span
            className={cx(
              'text-xs',
              load > room
                ? 'font-medium text-red-600 dark:text-red-400'
                : load > room * 0.8
                  ? 'text-amber-600 dark:text-amber-400'
                  : 'text-zinc-500',
            )}
          >
            今日の分 {fmtSpan(load)}／{connected ? `空き ${fmtSpan(flow.freeMin)}` : fmtSpan(room)}
            {connected && flow.alongMin > 0 && <span className="block text-right">＋ながら {fmtSpan(flow.alongMin)}</span>}
          </span>
        )}
      </PageHeader>
      <GcalWarning />

      {empty && (
        <p className="px-4 py-8 text-center text-sm text-zinc-400">
          {spare > 0 ? '急ぐものはない。手が空いたら下から。' : '今日やることはない。右下の＋から追加できる。'}
        </p>
      )}

      {next.length > 0 && (
        <section className="mt-3">
          <h2 className={cx(H2, 'flex items-baseline')}>
            次にやること
            {done + left > 0 && (
              <span className="ml-auto font-normal">
                今日の分 {done}/{done + left} 完了
              </span>
            )}
          </h2>
          <div className={cx(CARD, 'border-indigo-200 dark:border-indigo-900')}>
            {next.map((n) => (
              <NextRow key={n.task.id} n={n} today={today} now={clock} categories={categories} />
            ))}
          </div>
        </section>
      )}

      {activeGoals.length > 0 && (
        <section className="mt-6">
          <h2 className={cx(H2, 'flex items-baseline')}>
            目標
            <Link to="/goals" className="ml-auto font-normal text-indigo-600 dark:text-indigo-400">
              すべて →
            </Link>
          </h2>
          <div className={CARD}>
            {activeGoals.map((g) => (
              <GoalTodayRow key={g.id} g={g} plans={plans.filter((p) => p.goalId === g.id)} />
            ))}
          </div>
        </section>
      )}

      {(connected || v.deadlines.length > 0 || placed.length > 0) && (
        <FlowSection
          flow={flow}
          now={now}
          today={today}
          connected={connected}
          dayStart={dayStart}
          dayEnd={dayEnd}
          candidates={v.ranked.filter((n) => !v.placed.some((t) => t.id === n.task.id))}
          placed={placed}
          deadlines={v.deadlines}
          events={gcal?.events ?? []}
        />
      )}

      {myTurn.length > 0 && (
        <section className="mt-6">
          <h2 className={H2}>Claude が待っている（{myTurn.length}）</h2>
          <div className={CARD}>
            {myTurn.map((m) => (
              <MyTurnRow key={m.task.id} m={m} today={today} categories={categories} />
            ))}
          </div>
        </section>
      )}

      {closable.length > 0 && (
        <section className="mt-6">
          <h2 className={H2}>子が全部終わった（{closable.length}）</h2>
          <div className={CARD}>
            {closable.map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                today={today}
                categories={categories}
                showParent
                note={<div className="mt-0.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">シリーズの工程が全部済んだ。閉じていい？</div>}
                actions={<CloseButton task={t} />}
              />
            ))}
          </div>
        </section>
      )}

      {nudge.length > 0 && (
        <section className="mt-6">
          <h2 className={H2}>見込みを過ぎた待ち（{nudge.length}）</h2>
          <div className={CARD}>
            {nudge.map((t) => (
              <TaskRow
                key={t.id}
                task={t}
                today={today}
                categories={categories}
                showParent
                note={<div className="mt-0.5 text-xs font-medium text-amber-600 dark:text-amber-400">見込みの日を過ぎた。催促する？</div>}
                actions={<NudgeButtons task={t} today={today} />}
              />
            ))}
          </div>
        </section>
      )}

      {spare > 0 && (
        <Fold
          title="手が空いたら"
          summary={[
            soon.length > 0 && `近いうち ${daySummary(soon, today)}`,
            doing.length > 0 && `進行中 ${doing.length}`,
            important.length > 0 && `優先度「高」 ${important.length}`,
          ]
            .filter(Boolean)
            .join('・')}
          open={spareOpen}
          onToggle={() => setSpareOpen(!spareOpen)}
        >
          {byDay(soon, today).map(([date, items]) => (
            <div key={date}>
              <SubHead>
                締切{' '}
                {fmtDate(date, today) === fmtMonthDay(date, today)
                  ? fmtMonthDay(date, today)
                  : `${fmtDate(date, today)} ${fmtMonthDay(date, today)}`}
              </SubHead>
              {items.map((n) => (
                <NextRow key={n.task.id} n={n} today={today} now={clock} categories={categories} />
              ))}
            </div>
          ))}
          {doing.length > 0 && (
            <div>
              <SubHead>手を付けている途中</SubHead>
              {doing.map((n) => (
                <NextRow key={n.task.id} n={n} today={today} now={clock} categories={categories} />
              ))}
            </div>
          )}
          {important.length > 0 && (
            <div>
              <SubHead>急がないけど優先度「高」</SubHead>
              {important.map((n) => (
                <NextRow key={n.task.id} n={n} today={today} now={clock} categories={categories} />
              ))}
            </div>
          )}
        </Fold>
      )}

      {v.waiting.length > 0 && (
        <Fold
          title="待っているもの"
          summary={`${v.waiting.length} 件（依存待ち）`}
          open={waitOpen}
          onToggle={() => setWaitOpen(!waitOpen)}
        >
          {v.waiting.map((t) => (
            <TaskRow key={t.id} task={t} today={today} categories={categories} showParent />
          ))}
        </Fold>
      )}

      {done > 0 && (
        <div className="mt-6">
          <button type="button" onClick={() => setShowDone(!showDone)} className="px-7 py-1 text-xs text-zinc-500">
            {showDone ? '▾' : '▸'} 今日完了した {done} 件
          </button>
          {showDone && (
            <div className={cx('mt-1', CARD)}>
              {v.doneToday.map((t) => (
                <TaskRow key={t.id} task={t} today={today} categories={categories} showParent />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** 見込みを過ぎた相手待ち: 来た（完了）／見込みを3日のばす（催促したあと） */
function NudgeButtons({ task: t, today }: { task: Task; today: string }) {
  const write = useWrite((patch: { status?: 'done'; waitDate?: string }) => api.update(t.id, patch));
  const later = addDays(today, 3);
  const base = 'rounded-md border px-2.5 py-1 text-xs';
  return (
    <>
      <button
        type="button"
        className={cx(base, 'border-emerald-500 bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300')}
        onClick={() => write.mutate({ status: 'done' }, { onSuccess: () => toast(`${t.code} 来た`) })}
      >
        来た
      </button>
      <button
        type="button"
        className={cx(base, 'border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300')}
        onClick={() => write.mutate({ waitDate: later }, { onSuccess: () => toast(`${t.code} の見込みを ${fmtMonthDay(later, today)} にした`) })}
      >
        見込みを3日のばす
      </button>
    </>
  );
}

/** 本人待ちのノード: 何を止めているか（「〇〇」の続きを Claude が待っている）と［済ませた］ */
function MyTurnRow({ m, today, categories }: { m: MyTurn; today: string; categories: Map<number, Category> }) {
  const t = m.task;
  const write = useWrite(() => api.update(t.id, { status: 'done' }));
  const what = m.blocks.map((b) => `「${b.title}」`).join('・');
  return (
    <TaskRow
      task={t}
      today={today}
      categories={categories}
      showParent={m.blocks.length === 0}
      note={
        <div className="mt-0.5 text-xs font-medium text-indigo-600 dark:text-indigo-400">
          {what ? `${what}の続きを Claude が待っている` : 'Claude が待っている'}
        </div>
      }
      actions={
        <button
          type="button"
          className="rounded-md border border-emerald-500 bg-emerald-50 px-2.5 py-1 text-xs text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
          onClick={() => write.mutate(undefined, { onSuccess: () => toast(`${t.code} 済ませた`) })}
        >
          済ませた
        </button>
      }
    />
  );
}

/** 畳んだ節の中の小見出し */
function SubHead({ children }: { children: React.ReactNode }) {
  return (
    <div className="border-b border-zinc-200/70 bg-zinc-50 px-3.5 py-1.5 text-xs text-zinc-500 first:rounded-t-xl dark:border-zinc-800 dark:bg-zinc-800/40">
      {children}
    </div>
  );
}

/** 1行: タイトルの下に「なぜそれか」の一言、右（スマホは下の段）に今日やる／明日 */
function NextRow({ n, today, now, categories }: { n: NextItem; today: string; now: string; categories: Map<number, Category> }) {
  return (
    <TaskRow
      task={n.task}
      today={today}
      categories={categories}
      showParent={!n.via}
      carriedOver={n.carriedOver}
      note={
        <div className={cx('mt-0.5 text-xs font-medium', duePassed(n, now) ? TONE.overdue : TONE[n.kind])}>
          {nextReason(n, now)}
        </div>
      }
      actions={<PlanButtons task={n.task} today={today} planned={n.plannedToday} />}
    />
  );
}

/**
 * 今日やる（やる日に今日を入れる・持ち越しの過ぎた日は外す）／明日（今日と過ぎた日を外して明日を入れる）。
 * 今日やると決めたものは「✓ 今日やる」になり、押すと今日を外す
 */
function PlanButtons({ task: t, today, planned }: { task: Task; today: string; planned: boolean }) {
  const set = useWrite((dates: Task['doDates']) => api.setDates(t.id, dates));
  const tomorrow = addDays(today, 1);
  const ahead = t.doDates.filter((d) => d.date > today);
  const todayMin = t.doDates.find((d) => d.date === today)?.minutes ?? null;
  const base = 'rounded-md border px-2.5 py-1 text-xs';
  const off = cx(base, 'border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300');
  return (
    <>
      {planned ? (
        <button
          type="button"
          className={cx(base, 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300')}
          onClick={() => set.mutate(t.doDates.filter((d) => d.date !== today))}
        >
          ✓ 今日やる
        </button>
      ) : (
        <button
          type="button"
          className={off}
          onClick={() =>
            set.mutate([...ahead, { date: today, minutes: null }], { onSuccess: () => toast(`${t.code} を今日やるに入れた`) })
          }
        >
          今日やる
        </button>
      )}
      <button
        type="button"
        className={off}
        onClick={() =>
          set.mutate([...ahead.filter((d) => d.date !== tomorrow), { date: tomorrow, minutes: todayMin }], {
            onSuccess: () => toast(`${t.code} を明日に回した`),
          })
        }
      >
        明日
      </button>
    </>
  );
}

function Fold({
  title,
  summary,
  open,
  onToggle,
  children,
}: {
  title: string;
  summary: string;
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}) {
  return (
    <section className="mt-6">
      <button type="button" onClick={onToggle} className={cx(H2, 'flex w-full items-baseline gap-2 text-left')}>
        <span className="shrink-0">
          {open ? '▾' : '▸'} {title}
        </span>
        <span className="min-w-0 truncate font-normal">{summary}</span>
      </button>
      {open && <div className={cx(CARD, 'overflow-hidden')}>{children}</div>}
    </section>
  );
}

/** 締切の日（親から受け継いだものは親の締切）ごとにまとめる */
function byDay(items: NextItem[], today: string): [string, NextItem[]][] {
  const m = new Map<string, NextItem[]>();
  for (const n of items) {
    const d = addDays(today, n.daysLeft ?? 0);
    m.set(d, [...(m.get(d) ?? []), n]);
  }
  return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
}

/** 「明日 2・10/17(金) 3」 */
function daySummary(items: NextItem[], today: string): string {
  return byDay(items, today)
    .map(([d, xs]) => `${fmtDate(d, today)} ${xs.length}`)
    .join('・');
}

/**
 * Google カレンダーとのつながりが切れていたら目立たせる（design 4-7）。
 * 一度つないだことがある（予定を覚えている）のに今つながっていない＝通知が止まっている。
 * 同意画面が「テスト」のままだと7日で切れるので、つなぎ直しを促す。
 */
function GcalWarning() {
  const { data: st } = useQuery({ queryKey: ['gcal'], queryFn: api.gcalStatus, staleTime: 60_000 });
  if (!st || !st.configured || st.connected || st.events === 0) return null;
  return (
    <Link
      to="/settings"
      className="mx-4 mb-2 block rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300"
    >
      ⚠ Google カレンダーとのつながりが切れている（予定と通知が止まっている）。PC で 設定 →「Google につなぐ」から、つなぎ直して。
    </Link>
  );
}
