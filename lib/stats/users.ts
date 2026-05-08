import type { KakaoMessage, UserStat } from '@/lib/parser/types';
import { graphemeLength } from '@/lib/utils/emoji';

/**
 * 사용자별 메시지 통계.
 *
 * 규칙:
 *  - system 메시지는 카운트 제외.
 *  - charCount: 그래핌 클러스터 기준 (이모지 1글자 = 1).
 *  - mediaCount: type === 'media' 카운트.
 *  - avgMessageLength: type==='message' 메시지의 charCount 평균.
 *  - 결과는 messageCount 기준 내림차순 정렬.
 */
export function computeUsers(messages: KakaoMessage[]): UserStat[] {
  const map = new Map<
    string,
    {
      messageCount: number;
      charCount: number;
      mediaCount: number;
      textMessageCount: number; // avgMessageLength 분모
      firstSeen: number;
      lastSeen: number;
    }
  >();

  for (const m of messages) {
    if (m.type === 'system') continue;
    const u = m.user;
    let entry = map.get(u);
    if (!entry) {
      entry = {
        messageCount: 0,
        charCount: 0,
        mediaCount: 0,
        textMessageCount: 0,
        firstSeen: m.ts,
        lastSeen: m.ts,
      };
      map.set(u, entry);
    }
    entry.messageCount++;
    if (m.ts < entry.firstSeen) entry.firstSeen = m.ts;
    if (m.ts > entry.lastSeen) entry.lastSeen = m.ts;

    if (m.type === 'media') {
      entry.mediaCount++;
      // 미디어 placeholder 텍스트 길이는 charCount에 더하지 않는다 (분석에 노이즈).
    } else {
      const len = graphemeLength(m.text);
      entry.charCount += len;
      entry.textMessageCount++;
    }
  }

  const out: UserStat[] = [];
  for (const [user, e] of map) {
    out.push({
      user,
      messageCount: e.messageCount,
      charCount: e.charCount,
      mediaCount: e.mediaCount,
      avgMessageLength:
        e.textMessageCount > 0
          ? Math.round((e.charCount / e.textMessageCount) * 100) / 100
          : 0,
      firstSeen: e.firstSeen,
      lastSeen: e.lastSeen,
    });
  }

  out.sort((a, b) => b.messageCount - a.messageCount);
  return out;
}
