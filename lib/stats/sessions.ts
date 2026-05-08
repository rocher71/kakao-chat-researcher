import type { KakaoMessage, SessionSummary } from '@/lib/parser/types';

/** 30분 이상 gap → 새 세션. */
export const SESSION_GAP_MS = 30 * 60 * 1000;

type Session = {
  startTs: number;
  endTs: number;
  messageCount: number;
};

/**
 * 메시지를 세션 단위로 분리.
 * - system 메시지는 세션 분리에서 제외 (잡음)
 * - 연속 메시지 간격이 SESSION_GAP_MS 초과면 새 세션
 *
 * 경계 케이스:
 *  - 정확히 30분 (== SESSION_GAP_MS): 같은 세션으로 본다 (gap > 30분만 분리)
 *  - 메시지 0개: count=0, longestSession=zero session
 */
export function computeSessions(messages: KakaoMessage[]): SessionSummary {
  const eligible = messages.filter((m) => m.type !== 'system');
  // 보장: 시간순. parser가 정렬하지만 방어.
  eligible.sort((a, b) => a.ts - b.ts);

  if (eligible.length === 0) {
    return {
      count: 0,
      avgDurationMin: 0,
      avgMessagesPerSession: 0,
      longestSession: { startTs: 0, endTs: 0, messageCount: 0 },
    };
  }

  const sessions: Session[] = [];
  let cur: Session = {
    startTs: eligible[0].ts,
    endTs: eligible[0].ts,
    messageCount: 1,
  };

  for (let i = 1; i < eligible.length; i++) {
    const m = eligible[i];
    const gap = m.ts - eligible[i - 1].ts;
    if (gap > SESSION_GAP_MS) {
      sessions.push(cur);
      cur = { startTs: m.ts, endTs: m.ts, messageCount: 1 };
    } else {
      cur.endTs = m.ts;
      cur.messageCount++;
    }
  }
  sessions.push(cur);

  // 평균 통계
  let totalDurationMs = 0;
  let totalMessages = 0;
  let longest: Session = sessions[0];
  for (const s of sessions) {
    totalDurationMs += s.endTs - s.startTs;
    totalMessages += s.messageCount;
    if (s.messageCount > longest.messageCount) longest = s;
  }

  const avgDurationMin =
    Math.round((totalDurationMs / sessions.length / 60000) * 100) / 100;
  const avgMessagesPerSession =
    Math.round((totalMessages / sessions.length) * 100) / 100;

  return {
    count: sessions.length,
    avgDurationMin,
    avgMessagesPerSession,
    longestSession: {
      startTs: longest.startTs,
      endTs: longest.endTs,
      messageCount: longest.messageCount,
    },
  };
}

/** 디버그/고급 통계 용도. 외부 export 안 함. */
export function _splitSessionsForTest(messages: KakaoMessage[]): Session[] {
  const eligible = messages
    .filter((m) => m.type !== 'system')
    .sort((a, b) => a.ts - b.ts);
  if (eligible.length === 0) return [];
  const out: Session[] = [];
  let cur: Session = {
    startTs: eligible[0].ts,
    endTs: eligible[0].ts,
    messageCount: 1,
  };
  for (let i = 1; i < eligible.length; i++) {
    const m = eligible[i];
    const gap = m.ts - eligible[i - 1].ts;
    if (gap > SESSION_GAP_MS) {
      out.push(cur);
      cur = { startTs: m.ts, endTs: m.ts, messageCount: 1 };
    } else {
      cur.endTs = m.ts;
      cur.messageCount++;
    }
  }
  out.push(cur);
  return out;
}
