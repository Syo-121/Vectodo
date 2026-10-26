import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PROJECT_ROOT } from '../src/server/config.ts';
import { taskLine, todayText } from '../src/server/format.ts';
import { forAction, nextSteps } from '../src/shared/series.ts';
import { firstBlocker, waitLabel } from '../src/shared/waits.ts';
import { setup } from './helpers.ts';

const TODAY = '2026-10-26';

describe('待ちのノード（design 4-2b）', () => {
  it('相手待ちを作って止めるタスクにつなぐ: 親とカテゴリは止めるタスクから・子の数には入れない', () => {
    const { tasks, categories } = setup(TODAY);
    const cat = categories.create({ name: 'イベント' });
    const series = tasks.create({ title: '大会の準備', categoryId: cat.id });
    const step = tasks.create({ title: '告知する', parentId: series.id });
    const wait = tasks.create({ title: 'Discord の許可', kind: 'party', waitWho: '運営', waitDate: '2026-10-29', blocks: [step.id] });
    expect(wait).toMatchObject({ kind: 'party', waitWho: '運営', waitDate: '2026-10-29', parentId: series.id, categoryId: cat.id, status: 'todo' });
    const all = tasks.all();
    expect(all.find((t) => t.id === step.id)).toMatchObject({ blocked: true });
    expect(all.find((t) => t.id === step.id)!.dependsOn[0]).toMatchObject({ kind: 'party', waitWho: '運営' });
    expect(all.find((t) => t.id === series.id)!.children).toEqual({ total: 1, done: 0 });
    // 待ちのノードは着手できる子にも、行動の画面にも入らない
    expect(nextSteps(all).get(series.id)).toEqual([]);
    expect(forAction(all).map((t) => t.title)).toEqual(['告知する']);
    // 来たら完了 → 止めていたタスクが着手できる
    tasks.update(wait.id, { status: 'done' });
    expect(tasks.get(step.id).blocked).toBe(false);
  });

  it('日付待ちは、その日になったら完了になる・日付を後ろへずらすと未完了に戻る', () => {
    const { tasks, clock } = setup(TODAY);
    const step = tasks.create({ title: 'キックオフ' });
    const wait = tasks.create({ title: '11/1 になるまで', kind: 'date', waitDate: '2026-11-01', blocks: [step.id] });
    expect(wait.status).toBe('todo');
    expect(tasks.get(step.id).blocked).toBe(true);
    clock.current = '2026-11-01';
    expect(tasks.get(wait.id)).toMatchObject({ status: 'done', completedAt: '2026-11-01T00:00:00+09:00' });
    expect(tasks.get(step.id).blocked).toBe(false);
    // 「今日完了」には出さない（やったことではない）
    expect(tasks.today().doneToday).toEqual([]);
    tasks.update(wait.id, { waitDate: '2026-11-05' });
    expect(tasks.get(wait.id).status).toBe('todo');
    // 過ぎた日で作ったら、はじめから完了
    expect(tasks.create({ title: '過去', kind: 'date', waitDate: '2026-10-30' }).status).toBe('done');
  });

  it('作るときの決まり: 日付待ちは日付が要る・締切は付けない・普通のタスクとは行き来しない', () => {
    const { tasks } = setup(TODAY);
    expect(() => tasks.create({ title: 'x', kind: 'date' })).toThrow(/その日/);
    expect(() => tasks.create({ title: 'x', kind: 'party', dueDate: TODAY })).toThrow(/締切/);
    const t = tasks.create({ title: '普通' });
    expect(() => tasks.update(t.id, { kind: 'party' })).toThrow(/変えられない/);
    const w = tasks.create({ title: '返事', kind: 'party', waitWho: 'Aさん' });
    expect(tasks.update(w.id, { kind: 'date', waitDate: '2026-11-03' })).toMatchObject({ kind: 'date', waitWho: null, status: 'todo' });
  });

  it('見込み日を過ぎた相手待ちは、今日に「催促する？」で出る（MCP も）', () => {
    const { tasks, categories } = setup(TODAY);
    const step = tasks.create({ title: '振り込む' });
    tasks.create({ title: '請求書', kind: 'party', waitWho: '事務局', waitDate: '2026-10-25', blocks: [step.id] });
    tasks.create({ title: '返事', kind: 'party', waitDate: TODAY });
    const v = tasks.today();
    expect(v.nudge.map((t) => t.title)).toEqual(['請求書']);
    const cats = new Map(categories.list(true).map((c) => [c.id, c]));
    expect(todayText(v, cats)).toContain('催促する？');
    expect(taskLine(v.nudge[0]!, cats, undefined, TODAY)).toMatch(/相手待ち 事務局: 請求書 見込み 2026-10-25 待ち0日/);
    expect(taskLine(tasks.get(step.id), cats)).toMatch(/依存待ち:T-\d+\(相手待ち 事務局: 請求書\)/);
  });

  it('待ちの一覧: 相手待ち（見込み日順）→ 日付待ち、止めているタスクつき', () => {
    const { tasks } = setup(TODAY);
    const a = tasks.create({ title: 'A' });
    tasks.create({ title: '日付', kind: 'date', waitDate: '2026-10-30', blocks: [a.id] });
    tasks.create({ title: '遅い', kind: 'party', waitDate: '2026-11-10', blocks: [a.id] });
    tasks.create({ title: '早い', kind: 'party', waitDate: '2026-10-27' });
    const list = tasks.waits();
    expect(list.map((w) => w.wait.title)).toEqual(['早い', '遅い', '日付']);
    expect(list[1]!.blocks.map((b) => b.title)).toEqual(['A']);
  });

  it('行に出す「止めているもの」は待ちのノードを先に', () => {
    const ref = { id: 1, code: 'T-001', title: '前の工程', status: 'todo' as const, kind: 'task' as const, waitWho: null, waitDate: null };
    const party = { ...ref, id: 2, title: '許可', kind: 'party' as const, waitWho: '運営' };
    expect(firstBlocker([ref, party])).toBe(party);
    expect(waitLabel(party)).toBe('運営: 許可');
    expect(waitLabel({ ...ref, kind: 'date', waitDate: '2026-11-01' })).toBe('11/1 から');
  });
});

describe('移行（migration 012）', () => {
  it('状態「待ち」のタスクの前に相手待ちのノードを作ってつなぎ、未着手に戻す', () => {
    const { db, tasks } = setup(TODAY);
    const parent = tasks.create({ title: 'シリーズ' });
    const t = tasks.create({ title: '入金を確認', parentId: parent.id, notes: '- 事務局から振込の連絡待ち\n詳しく' });
    const u = tasks.create({ title: 'メモなし' });
    const long = tasks.create({ title: '長い', notes: `## ${'あ'.repeat(50)}` });
    db.prepare("UPDATE tasks SET status = 'waiting', updated_at = '2026-10-20T10:00:00+09:00' WHERE id IN (?, ?, ?)").run(t.id, u.id, long.id);
    // ALTER（列を足す）は済んでいるので、中身を移す部分だけ当て直す
    const sql = fs.readFileSync(path.join(PROJECT_ROOT, 'migrations/012_wait_nodes.sql'), 'utf8');
    db.exec(sql.split('\n').filter((l) => !l.startsWith('ALTER')).join('\n'));
    const after = tasks.get(t.id);
    expect(after.status).toBe('todo');
    expect(after.blocked).toBe(true);
    const node = tasks.get(after.dependsOn[0]!.id);
    expect(node).toMatchObject({ kind: 'party', title: '事務局から振込の連絡待ち', parentId: parent.id, status: 'todo', legacyId: null });
    expect(node.createdAt).toBe('2026-10-20T10:00:00+09:00');
    expect(tasks.get(tasks.get(u.id).dependsOn[0]!.id).title).toBe('待ち: メモなし');
    expect(tasks.get(tasks.get(long.id).dependsOn[0]!.id).title).toBe(`${'あ'.repeat(40)}…`);
  });
});
