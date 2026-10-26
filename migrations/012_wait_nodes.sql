-- 待ちのノード（設計の正= docs/design.md 3-1・4-2b）
-- 状態「待ち（waiting）」をやめ、止まっている理由をいつも依存で表す。待つ相手は、普通のタスクと同じ表の行（kind）にして依存の線でつなぐ。
--   kind = 'task'  : 普通のタスク
--   kind = 'party' : 相手待ち（wait_who＝相手・wait_date＝見込み日）。来たら完了にする
--   kind = 'date'  : 日付待ち（wait_date＝その日からできる）。その日になったらサーバが完了にする
-- 待ち始めは created_at。
ALTER TABLE tasks ADD COLUMN kind TEXT NOT NULL DEFAULT 'task' CHECK (kind IN ('task', 'party', 'date'));
ALTER TABLE tasks ADD COLUMN wait_who TEXT;
ALTER TABLE tasks ADD COLUMN wait_date TEXT;

-- 今の「待ち」のタスクは、それぞれの前に相手待ちのノードを作ってつなぎ、未着手に戻す。
-- ノードの題名はメモの1行目（40字まで・無ければ「待ち: <タスクの題名>」）、待ち始めはタスクを最後に書き換えた時刻。
-- 新しい行と元のタスクを結ぶため、legacy_id を一時的に使う。
INSERT INTO tasks (parent_id, position, title, status, category_id, notes, kind, legacy_id, created_at, updated_at)
SELECT parent_id, position - 0.5,
       CASE WHEN length(trim(line, ' #-*')) > 40 THEN substr(trim(line, ' #-*'), 1, 40) || '…'
            WHEN trim(line, ' #-*') <> '' THEN trim(line, ' #-*') ELSE '待ち: ' || title END,
       'todo', category_id, '', 'party', 'wait-of:' || id, updated_at, updated_at
FROM (
  SELECT t.*, CASE WHEN instr(t.notes, char(10)) > 0 THEN substr(t.notes, 1, instr(t.notes, char(10)) - 1) ELSE t.notes END AS line
  FROM tasks t WHERE t.status = 'waiting'
);
INSERT INTO dependencies (task_id, depends_on_id)
SELECT CAST(substr(legacy_id, 9) AS INTEGER), id FROM tasks WHERE legacy_id LIKE 'wait-of:%';
UPDATE tasks SET legacy_id = NULL WHERE legacy_id LIKE 'wait-of:%';
UPDATE tasks SET status = 'todo' WHERE status = 'waiting';
-- 列の決まり（CHECK）にはまだ 'waiting' が残るが、作り直すと子の表まで消えるので触らない（アプリは書かない）。
