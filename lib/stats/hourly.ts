import type { HourlyHeatmap, KakaoMessage } from '@/lib/parser/types';

/**
 * 24×7 시간대 히트맵.
 *
 * 반환: grid[dayOfWeek 0-6][hour 0-23]
 *  - dayOfWeek: 0=일요일 (JavaScript Date 컨벤션)
 *  - 시각화 시 한국어 라벨: ['일','월','화','수','목','금','토']
 *
 * 시스템 메시지는 제외하고, 미디어는 포함 (활동 시점은 의미 있음).
 */
export function computeHourly(messages: KakaoMessage[]): HourlyHeatmap {
  const grid: number[][] = Array.from({ length: 7 }, () =>
    new Array<number>(24).fill(0),
  );
  for (const m of messages) {
    if (m.type === 'system') continue;
    const d = new Date(m.ts);
    const dow = d.getDay();
    const hr = d.getHours();
    if (dow >= 0 && dow < 7 && hr >= 0 && hr < 24) {
      grid[dow][hr]++;
    }
  }
  return grid;
}

/** 가장 활성도 높은 (요일,시간) top-N 반환. 시각화 보조용. */
export function topHourSlots(
  grid: HourlyHeatmap,
  n: number = 3,
): { dayOfWeek: number; hour: number; count: number }[] {
  const flat: { dayOfWeek: number; hour: number; count: number }[] = [];
  for (let d = 0; d < 7; d++) {
    for (let h = 0; h < 24; h++) {
      flat.push({ dayOfWeek: d, hour: h, count: grid[d][h] });
    }
  }
  flat.sort((a, b) => b.count - a.count);
  return flat.slice(0, n);
}
