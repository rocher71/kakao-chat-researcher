import type { ChatStats, KakaoMessage } from '@/lib/parser/types';
import { tokenize } from '@/lib/utils/korean';

/**
 * 사용자별 상위 단어. type === 'message'만 대상.
 *
 * 절차:
 *  1) tokenize() — NFKC + 조사 분리 + stopword 제거
 *  2) 사용자별 빈도 카운트
 *  3) count desc, 동률은 word asc로 정렬, top N (default 20)
 *
 * 결과 배열 자체는 (메인 사용자 순 == 메시지 수 desc는 아님) 그냥 등장 순서로 두는 게
 * computeAllStats 쪽에서 users 배열과 join하기 쉽다.
 */
export function computeWords(
  messages: KakaoMessage[],
  topN: number = 20,
): ChatStats['words'] {
  const perUser = new Map<string, Map<string, number>>();

  for (const m of messages) {
    if (m.type !== 'message') continue;
    const tokens = tokenize(m.text);
    if (tokens.length === 0) continue;
    let freq = perUser.get(m.user);
    if (!freq) {
      freq = new Map<string, number>();
      perUser.set(m.user, freq);
    }
    for (const t of tokens) {
      freq.set(t, (freq.get(t) ?? 0) + 1);
    }
  }

  const out: ChatStats['words'] = [];
  for (const [user, freq] of perUser) {
    const entries = Array.from(freq.entries());
    entries.sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
    });
    out.push({
      user,
      topWords: entries.slice(0, topN).map(([word, count]) => ({ word, count })),
    });
  }

  return out;
}
