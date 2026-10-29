import { describe, expect, it } from 'vitest';
import { myTurn, needDays, NEXT_KINDS, nextReason, overdueWaits, rankNext, waitingSoon } from '../src/shared/next.ts';
import { todayText } from '../src/server/format.ts';
import type { Task } from '../src/shared/types.ts';
import { setup } from './helpers.ts';

const TODAY = '2026-10-14';
let seq = 100;
function task(p: Partial<Task> = {}): Task {
  const id = p.id ?? ++seq;
  return {
    id,
    code: `T-${id}`,
    parentId: null,
    parentTitle: null,
    position: 0,
    title: `t${id}`,
    status: 'todo',
    categoryId: null,
    priority: null,
    dueDate: null,
    dueTime: null,
    estimateMin: null,
    notes: '',
    recurrence: null,
    legacyId: null,
    actualMin: null,
    createdAt: `${TODAY}T09:00:00+09:00`,
    updatedAt: `${TODAY}T09:00:00+09:00`,
    completedAt: null,
    doDates: [],
    dependsOn: [],
    blocked: false,
    children: { total: 0, done: 0 },
    kind: 'task',
    waitWho: null,
    waitDate: null,
    ...p,
  };
}
const day = (n: number) => {
  const d = new Date(`${TODAY}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

describe('次にやること（design 4-10）', () => {
  it('段の順: 期限切れ → 今日締切（時刻順）→ 今日やる日 → 締切が迫る ／ 7日以内 → 進行中 → 急がないけど高', () => {
    const list = [
      task({ title: '高だけ', priority: 1 }),
      task({ title: '5日後', dueDate: day(5), estimateMin: 60 }),
      task({ title: '迫る', dueDate: day(2), estimateMin: 60 }),
      task({ title: '今日やる', doDates: [{ date: TODAY, minutes: 60 }] }),
      task({ title: '進行中', status: 'doing' }),
      task({ title: '今日18時', dueDate: TODAY, dueTime: '18:00' }),
      task({ title: '今日9時', dueDate: TODAY, dueTime: '09:00' }),
      task({ title: '過ぎた', dueDate: day(-1) }),
    ];
    expect(rankNext(list, TODAY).map((n) => [n.task.title, n.kind])).toEqual([
      ['過ぎた', 'overdue'],
      ['今日9時', 'dueToday'],
      ['今日18時', 'dueToday'],
      ['今日やる', 'doToday'],
      ['迫る', 'atRisk'],
      ['5日後', 'dueSoon'],
      ['進行中', 'doing'],
      ['高だけ', 'important'],
    ]);
    // 「次にやること」に並べるのは急ぐ段だけ（残りは「手が空いたら」）
    expect(NEXT_KINDS).toEqual(['overdue', 'dueToday', 'doToday', 'atRisk']);
  });

  it('進行中では順位を上げない: 締切ややる日があればその段・無ければ「進行中」（7日以内の締切より後）', () => {
    const list = [
      task({ title: '進行中だけ', status: 'doing', priority: 1 }),
      task({ title: '進行中で迫る', status: 'doing', dueDate: day(2) }),
      task({ title: '進行中で今日やる', status: 'doing', doDates: [{ date: TODAY, minutes: null }] }),
      task({ title: '進行中で6日後', status: 'doing', dueDate: day(6) }),
      task({ title: '未着手で明日', dueDate: day(1), estimateMin: 60 }),
    ];
    expect(rankNext(list, TODAY).map((n) => [n.task.title, n.kind])).toEqual([
      ['進行中で今日やる', 'doToday'],
      ['未着手で明日', 'atRisk'],
      ['進行中で迫る', 'atRisk'],
      ['進行中で6日後', 'dueSoon'],
      ['進行中だけ', 'doing'],
    ]);
  });

  it('同じ段の中では、優先度の未設定は「中」と同じ（「低」より上）', () => {
    const list = [
      task({ id: 1, title: '低', priority: 3, doDates: [{ date: TODAY, minutes: null }] }),
      task({ id: 2, title: '未設定', doDates: [{ date: TODAY, minutes: null }] }),
      task({ id: 3, title: '中', priority: 2, doDates: [{ date: TODAY, minutes: null }] }),
      task({ id: 4, title: '高', priority: 1, doDates: [{ date: TODAY, minutes: null }] }),
    ];
    expect(rankNext(list, TODAY).map((n) => n.task.title)).toEqual(['高', '未設定', '中', '低']);
  });

  it('着手できないもの（待ちのノード・依存待ち）と、候補にならないもの（先の締切・日付も優先度も無い）は入れない', () => {
    const list = [
      task({ title: '待ち', kind: 'party', priority: 1 }),
      task({ title: '依存待ち', blocked: true, dueDate: TODAY }),
      task({ title: '10日後', dueDate: day(10), priority: 1 }),
      task({ title: 'なにもなし' }),
      task({ title: '済', status: 'done', dueDate: TODAY }),
    ];
    expect(rankNext(list, TODAY)).toEqual([]);
    expect(waitingSoon(list, TODAY).map((t) => t.title)).toEqual(['依存待ち']);
  });

  it('締切が迫る＝締切までの日数 − 必要な日数（見積÷2h 切り上げ・なしは2h 扱いで1日）≦ 2', () => {
    expect([needDays(null), needDays(60), needDays(120), needDays(240), needDays(480)]).toEqual([1, 1, 1, 2, 4]);
    const kinds = rankNext(
      [
        task({ title: '3日後1h', dueDate: day(3), estimateMin: 60 }),
        task({ title: '4日後1h', dueDate: day(4), estimateMin: 60 }),
        task({ title: '6日後1日+', dueDate: day(6), estimateMin: 480 }),
      ],
      TODAY,
    ).map((n) => [n.task.title, n.kind]);
    expect(kinds).toEqual([
      // 余裕はどちらも 2（3−1・6−4）。余裕が同じなら優先度、次に締切が早い順
      ['3日後1h', 'atRisk'],
      ['6日後1日+', 'atRisk'],
      ['4日後1h', 'dueSoon'],
    ]);
  });

  it('見積 30m 以下の小さいタスクは、締切の前日から「締切が迫る」', () => {
    const kinds = rankNext(
      [
        task({ title: '明後日5m', dueDate: day(2), estimateMin: 5 }),
        task({ title: '明日5m', dueDate: day(1), estimateMin: 5 }),
        task({ title: '明後日見積なし', dueDate: day(2) }),
      ],
      TODAY,
    ).map((n) => [n.task.title, n.kind]);
    expect(kinds).toEqual([
      ['明日5m', 'atRisk'],
      ['明後日見積なし', 'atRisk'],
      ['明後日5m', 'dueSoon'],
    ]);
  });

  it('子が残っている親は出さず、着手できる子に段を受け継ぐ（子自身の段が上ならそちら）', () => {
    const parent = task({ id: 10, title: '10/18 ブログ', doDates: [{ date: TODAY, minutes: null }], children: { total: 3, done: 1 } });
    const done = task({ id: 11, parentId: 10, title: 'ネタ', status: 'done' });
    const next = task({ id: 12, parentId: 10, title: '執筆' });
    const later = task({ id: 13, parentId: 10, title: '公開', blocked: true });
    const doing = task({ id: 14, parentId: 10, title: '画像', status: 'doing' });
    const ranked = rankNext([parent, done, next, later, doing], TODAY);
    expect(ranked.map((n) => [n.task.title, n.kind, n.via?.title ?? null])).toEqual([
      // 画像は進行中の子だが、親の「今日やる日」を受け継ぐほうが上
      ['執筆', 'doToday', '10/18 ブログ'],
      ['画像', 'doToday', '10/18 ブログ'],
    ]);
    expect(nextReason(ranked[0]!)).toBe('「10/18 ブログ」の次の工程（今日やると決めた）');
  });

  it('親が進行中なだけなら、子に「進行中」を配らない（子は自分の締切・やる日・状態で決まる）', () => {
    const parent = task({ id: 20, title: '移行', status: 'doing', children: { total: 3, done: 0 } });
    const later = task({ id: 21, parentId: 20, title: '買う', doDates: [{ date: day(4), minutes: null }], dueDate: day(27) });
    const judge = task({ id: 22, parentId: 20, title: '判断する', priority: 3 });
    const own = task({ id: 23, parentId: 20, title: '作業中', status: 'doing' });
    expect(rankNext([parent, later, judge, own], TODAY).map((n) => [n.task.title, n.kind, n.via?.title ?? null])).toEqual([
      ['作業中', 'doing', null],
    ]);
    // 親が進行中でも、締切が迫れば子に受け継ぐ
    const due = { ...parent, dueDate: day(1) };
    expect(rankNext([due, later, judge, own], TODAY).map((n) => [n.task.title, n.kind])).toEqual([
      // 余裕が同じなら優先度（未設定＝中・判断するは低）、次に番号順
      ['買う', 'atRisk'],
      ['作業中', 'atRisk'],
      ['判断する', 'atRisk'],
    ]);
  });

  it('理由の一言', () => {
    const r = (p: Partial<Task>) => nextReason(rankNext([task(p)], TODAY)[0]!);
    expect(r({ dueDate: day(-2) })).toBe('締切を2日過ぎている');
    expect(r({ dueDate: TODAY, dueTime: '14:55' })).toBe('今日 14:55 が締切');
    // 時刻を渡すと、過ぎた今日締切はそう言う（ちょうどの時刻はまだ過ぎていない）
    const due = rankNext([task({ dueDate: TODAY, dueTime: '14:55' })], TODAY)[0]!;
    expect([nextReason(due, '14:55'), nextReason(due, '14:56')]).toEqual(['今日 14:55 が締切', '今日 14:55 の締切を過ぎた']);
    expect(r({ dueDate: TODAY })).toBe('今日が締切');
    expect(r({ status: 'doing' })).toBe('手を付けている途中');
    expect(r({ doDates: [{ date: day(-1), minutes: null }] })).toBe('やる日を過ぎて持ち越し');
    expect(r({ dueDate: day(2), estimateMin: 240 })).toBe('締切まであと2日・見積半日');
    expect(r({ dueDate: day(2) })).toBe('締切まであと2日');
    expect(r({ dueDate: day(6) })).toBe('締切まであと6日');
    expect(r({ priority: 1 })).toBe('急がないけど優先度「高」');
  });

  it('今日の画面（サーバ）に ranked と waiting が入る', () => {
    const { tasks } = setup(TODAY);
    const a = tasks.create({ title: '予習', dueDate: TODAY, dueTime: '14:55', estimateMin: 60, priority: 1 });
    tasks.create({ title: '後', dependsOn: [a.id], dueDate: day(1) });
    tasks.create({ title: '進行中', status: 'doing' });
    const v = tasks.today();
    expect(v.ranked.map((n) => n.task.title)).toEqual(['予習', '進行中']);
    expect(v.waiting.map((t) => t.title)).toEqual(['後']);
    // 今日の流れの締切の印: 今日が締切で時刻のあるものだけ
    expect(v.deadlines.map((t) => t.title)).toEqual(['予習']);
    // 空きに置いたもの: 今日のやる日に時刻があるものだけ（時刻順）
    tasks.setDoDates(a.id, [{ date: TODAY, minutes: 60, start: '12:00' }]);
    const b = tasks.create({ title: '朝', doDates: [{ date: TODAY, minutes: null, start: '09:30' }] });
    tasks.create({ title: '明日', doDates: [{ date: day(1), minutes: null, start: '09:00' }] });
    expect(tasks.today().placed.map((t) => t.title)).toEqual(['朝', '予習']);
    // かかった時間は完了のあとに残せる
    tasks.update(b.id, { status: 'done' });
    expect(tasks.update(b.id, { actualMin: 20 }).actualMin).toBe(20);
    expect(tasks.today().placed.map((t) => t.title)).toEqual(['予習']);
  });

  it('本人待ち（相手待ちで相手が本人）は「Claude が待っている」に出て、催促には出ない（MCP も）', () => {
    const { tasks, categories } = setup(TODAY);
    const work = tasks.create({ title: '設定を新しい置き場へ移す', status: 'doing' });
    const mine = tasks.create({ title: '別の PC で導入の手順を流す', kind: 'party', waitWho: '本人', waitDate: day(-3), blocks: [work.id] });
    tasks.create({ title: '請求書', kind: 'party', waitWho: '事務局', waitDate: day(-1) });
    const v = tasks.today();
    expect(v.myTurn.map((m) => [m.task.title, m.blocks.map((b) => b.title)])).toEqual([
      ['別の PC で導入の手順を流す', ['設定を新しい置き場へ移す']],
    ]);
    expect(v.nudge.map((t) => t.title)).toEqual(['請求書']);
    // 止められている作業は依存待ちなので、次にやることにも手が空いたらにも出ない
    expect(v.ranked.map((n) => n.task.title)).toEqual([]);
    const text = todayText(v, new Map(categories.list(true).map((c) => [c.id, c])));
    expect(text).toContain('## Claude が待っている（本人の番）（1）');
    expect(text).toContain(`← 止めている: ${work.code} 設定を新しい置き場へ移す`);
    // 済ませれば消える
    tasks.update(mine.id, { status: 'done' });
    expect(tasks.today().myTurn).toEqual([]);
  });

  it('本人待ちの判定: 相手が「本人」「自分」（前後の空白は無視）の相手待ちだけ', () => {
    const list = [
      task({ title: '本人', kind: 'party', waitWho: ' 本人 ' }),
      task({ title: '自分', kind: 'party', waitWho: '自分' }),
      task({ title: '相手', kind: 'party', waitWho: '運営' }),
      task({ title: '相手なし', kind: 'party' }),
      task({ title: '日付', kind: 'date', waitDate: day(1) }),
      task({ title: '済', kind: 'party', waitWho: '本人', status: 'done' }),
    ];
    expect(myTurn(list).map((m) => m.task.title)).toEqual(['本人', '自分']);
    expect(overdueWaits(list.map((t) => ({ ...t, waitDate: day(-1) })), TODAY).map((t) => t.title)).toEqual(['相手', '相手なし']);
  });
});
