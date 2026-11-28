import { describe, expect, it } from 'vitest';
import { ESTIMATES, withCurrent } from '../src/web/util.ts';

describe('時間の選択肢（design 7-6）', () => {
  const MINUTES: [number | null, string][] = [[null, '時間'], ...ESTIMATES];

  it('5m から始まる', () => {
    expect(ESTIMATES[0]).toEqual([5, '5m']);
  });

  it('選択肢にある値・未設定なら、そのまま', () => {
    expect(withCurrent(MINUTES, 30)).toBe(MINUTES);
    expect(withCurrent(MINUTES, null)).toBe(MINUTES);
  });

  it('選択肢に無い値は、大きさの順に差し込む', () => {
    const labels = (m: number) => withCurrent(MINUTES, m).map(([, l]) => l);
    expect(labels(90)).toEqual(['時間', '5m', '15m', '30m', '1h', '1h30m', '2h', '半日', '1日+']);
    expect(labels(3)).toEqual(['時間', '3m', '5m', '15m', '30m', '1h', '2h', '半日', '1日+']);
    expect(labels(600)).toEqual(['時間', '5m', '15m', '30m', '1h', '2h', '半日', '1日+', '10h']);
  });
});
