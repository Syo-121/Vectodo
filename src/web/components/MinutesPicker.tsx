// 時間（分）を選ぶチップの並び＋最後の「その他」で分の数字を入れる欄（見積・かかった時間・design 7-6）。
// 選択肢に無い値（45m・1h30m など）は「その他」の位置にその値を出して光らせる。押すと数字の欄に戻して直せる。

import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { fmtMin } from '../util.ts';

/** 入れられる上限（打ち間違いで桁が増えたものを弾く・約166時間） */
const MAX_MIN = 9999;

function parseMin(s: string): number | null {
  const n = Math.round(Number(s));
  return n >= 1 && n <= MAX_MIN ? n : null;
}

export function MinutesPicker({
  value,
  options,
  onChange,
  chipCls,
  live = false,
}: {
  value: number | null;
  /** 並べる選択肢（未設定の「－」も呼ぶ側が入れる） */
  options: [number | null, string][];
  onChange: (v: number | null) => void;
  /** チップの見た目（詳細と「詳しく」で違う） */
  chipCls: (active: boolean) => string;
  /**
   * 打つたびに onChange する（あとで1回だけ保存するフォーム用）。打ちかけのまま Ctrl＋Enter で作成しても
   * その値が入るように。空・おかしな値のあいだは、欄を開く前の値に戻しておく
   */
  live?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  /** 欄を開く前の値（Esc で戻す） */
  const before = useRef<number | null>(null);
  /** 閉じる処理を1回だけにする（Enter で閉じたあとに blur が来ても二重に保存しない） */
  const open = useRef(false);
  /** 選択肢に無い値なら、その値（「その他」の位置に出す） */
  const custom = value !== null && !options.some(([m]) => m === value) ? value : null;
  const typed = parseMin(text);

  const start = () => {
    before.current = value;
    open.current = true;
    setText(custom !== null ? String(custom) : '');
    // iPhone は、押した処理の中でフォーカスしないと数字キーが出ないので、先に欄を描いてからすぐ当てる
    flushSync(() => setEditing(true));
    inputRef.current?.focus();
  };
  const finish = (apply: boolean) => {
    if (!open.current) return;
    open.current = false;
    setEditing(false);
    if (!apply) {
      if (live && value !== before.current) onChange(before.current);
      return;
    }
    if (!live && typed !== null && typed !== value) onChange(typed);
  };

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {options.map(([m, label]) => (
        <button key={String(m)} type="button" className={chipCls(m === value)} onClick={() => onChange(m)}>
          {label}
        </button>
      ))}
      {editing ? (
        <span className="inline-flex items-center gap-1.5 text-sm">
          <input
            ref={inputRef}
            type="number"
            inputMode="numeric"
            enterKeyHint="done"
            min={1}
            max={MAX_MIN}
            step={1}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (live) onChange(parseMin(e.target.value) ?? before.current);
            }}
            onBlur={() => finish(true)}
            onKeyDown={(e) => {
              if (e.nativeEvent.isComposing) return;
              if (e.key === 'Enter') {
                // Ctrl＋Enter（⌘＋Enter）は「詳しく」の作成へそのまま流す（live なので値はもう入っている）
                if (!e.ctrlKey && !e.metaKey) e.preventDefault();
                finish(true);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                finish(false);
              }
            }}
            placeholder="45"
            aria-label="時間（分）"
            className="w-20 rounded-md border border-indigo-500 bg-transparent px-2 py-1 text-sm outline-none"
          />
          <span className="text-zinc-500 dark:text-zinc-400">分</span>
          {typed !== null && typed >= 60 && <span className="text-xs text-zinc-400">＝{fmtMin(typed)}</span>}
        </span>
      ) : (
        <button type="button" className={chipCls(custom !== null)} onClick={start}>
          {custom !== null ? fmtMin(custom) : 'その他'}
        </button>
      )}
    </div>
  );
}
