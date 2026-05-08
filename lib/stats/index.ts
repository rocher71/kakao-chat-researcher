/**
 * 통계 통합 진입점.
 *
 * 시그니처는 _workspace/contracts.md §6-2와 일치해야 한다:
 *   computeAllStats(messages: KakaoMessage[]): ChatStats
 *   summarizeForLLM(stats: ChatStats): string
 */

import type {
  ChatStats,
  HourlyHeatmap,
  KakaoMessage,
} from '@/lib/parser/types';
import { computeHourly, topHourSlots } from './hourly';
import { computeUsers } from './users';
import { computeSessions } from './sessions';
import { computeWords } from './words';
import { summarizeLatency, computeResponseLatency } from './latency';

// re-export
export {
  computeHourly,
  topHourSlots,
  computeUsers,
  computeSessions,
  computeWords,
  summarizeLatency,
  computeResponseLatency,
};

/** ChatStats.metadata 산출. */
function computeMetadata(messages: KakaoMessage[]): ChatStats['metadata'] {
  if (messages.length === 0) {
    return {
      totalMessages: 0,
      totalUsers: 0,
      dateRange: { from: 0, to: 0 },
      sampled: false,
    };
  }
  const eligible = messages.filter((m) => m.type !== 'system');
  const users = new Set<string>();
  let from = Infinity;
  let to = -Infinity;
  for (const m of eligible) {
    users.add(m.user);
    if (m.ts < from) from = m.ts;
    if (m.ts > to) to = m.ts;
  }
  if (eligible.length === 0) {
    return {
      totalMessages: 0,
      totalUsers: 0,
      dateRange: { from: 0, to: 0 },
      sampled: false,
    };
  }
  return {
    totalMessages: eligible.length,
    totalUsers: users.size,
    dateRange: { from, to },
    sampled: false,
  };
}

/**
 * 모든 통계를 한 번에 계산.
 * 순수 함수 — DOM 의존 없음 (Web Worker 안전).
 */
export function computeAllStats(messages: KakaoMessage[]): ChatStats {
  return {
    metadata: computeMetadata(messages),
    hourly: computeHourly(messages),
    users: computeUsers(messages),
    sessions: computeSessions(messages),
    words: computeWords(messages),
    responseLatency: summarizeLatency(messages),
  };
}

// ──────────────────────────────────────────────────────────
// LLM 컨텍스트용 요약
// ──────────────────────────────────────────────────────────

const DOW_LABELS = ['일', '월', '화', '수', '목', '금', '토'] as const;

function formatRange(r: { from: number; to: number }): string {
  if (r.from === 0 && r.to === 0) return '없음';
  const f = new Date(r.from);
  const t = new Date(r.to);
  return `${formatDate(f)} ~ ${formatDate(t)}`;
}

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

function formatMs(ms: number): string {
  if (ms < 60_000) return `${Math.round(ms / 1000)}초`;
  if (ms < 60 * 60_000) return `${Math.round(ms / 60_000)}분`;
  return `${Math.round((ms / (60 * 60_000)) * 10) / 10}시간`;
}

function topHoursLabel(grid: HourlyHeatmap, n: number = 3): string[] {
  return topHourSlots(grid, n).map(
    (s) => `${DOW_LABELS[s.dayOfWeek]}요일 ${s.hour}시(${s.count})`,
  );
}

/**
 * LLM 컨텍스트용 짧은 텍스트 요약.
 * AI는 이 요약 외의 수치를 만들어내지 않도록 system prompt에서 제약한다.
 */
export function summarizeForLLM(stats: ChatStats): string {
  const meta = stats.metadata;
  const usersTop = stats.users
    .slice(0, 5)
    .map((u) => `${u.user}(${u.messageCount})`)
    .join(', ');
  const hoursTop = topHoursLabel(stats.hourly, 3).join(', ');
  const latencyTop = stats.responseLatency
    .slice(0, 3)
    .map((r) => `${r.user} ${formatMs(r.medianMs)}`)
    .join(', ');
  const wordsTop = stats.words
    .slice(0, 3)
    .map(
      (w) =>
        `${w.user}: ${w.topWords
          .slice(0, 5)
          .map((t) => t.word)
          .join('/')}`,
    )
    .join(' | ');

  return [
    `- 총 메시지: ${meta.totalMessages}`,
    `- 사용자: ${meta.totalUsers}명`,
    `- 기간: ${formatRange(meta.dateRange)}`,
    `- 활성 사용자 (top 5): ${usersTop || '없음'}`,
    `- 가장 활발한 시간대: ${hoursTop || '없음'}`,
    `- 응답 속도 중앙값 (top 3): ${latencyTop || '없음'}`,
    `- 세션 수: ${stats.sessions.count}, 평균 ${stats.sessions.avgDurationMin}분, 평균 ${stats.sessions.avgMessagesPerSession}개 메시지`,
    `- 주요 단어 (사용자별): ${wordsTop || '없음'}`,
  ].join('\n');
}
