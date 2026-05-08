import type { ChatStats, KakaoMessage } from '@/lib/parser/types';

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/**
 * 사용자별 응답 latency 분포 (ms).
 *
 * 정의:
 *  - filtered = type === 'message' 만
 *  - 직전 메시지의 user !== 현재 메시지의 user 이면 latency 측정
 *  - 같은 user 연속 메시지는 모두 무시
 *  - 24시간 초과 gap은 dropping (다른 대화로 간주)
 */
export function computeResponseLatency(
  messages: KakaoMessage[],
): Map<string, number[]> {
  const filtered = messages
    .filter((m) => m.type === 'message')
    .sort((a, b) => a.ts - b.ts);

  const latencies = new Map<string, number[]>();
  for (let i = 1; i < filtered.length; i++) {
    const prev = filtered[i - 1];
    const cur = filtered[i];
    if (prev.user === cur.user) continue;
    const diff = cur.ts - prev.ts;
    if (diff <= 0 || diff > ONE_DAY_MS) continue;
    let arr = latencies.get(cur.user);
    if (!arr) {
      arr = [];
      latencies.set(cur.user, arr);
    }
    arr.push(diff);
  }
  return latencies;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (base + 1 < sorted.length) {
    return Math.round(sorted[base] + rest * (sorted[base + 1] - sorted[base]));
  }
  return sorted[base];
}

/** ChatStats['responseLatency'] 형태로 변환. user 정렬은 medianMs asc. */
export function summarizeLatency(
  messages: KakaoMessage[],
): ChatStats['responseLatency'] {
  const map = computeResponseLatency(messages);
  const out: ChatStats['responseLatency'] = [];
  for (const [user, arr] of map) {
    if (arr.length === 0) continue;
    const sorted = [...arr].sort((a, b) => a - b);
    out.push({
      user,
      medianMs: quantile(sorted, 0.5),
      p95Ms: quantile(sorted, 0.95),
    });
  }
  // 빠른 응답자 → 느린 응답자 순
  out.sort((a, b) => a.medianMs - b.medianMs);
  return out;
}
