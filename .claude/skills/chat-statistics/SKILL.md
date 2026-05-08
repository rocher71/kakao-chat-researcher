---
name: chat-statistics
description: 채팅 메시지 배열에서 결정적 통계(시간대 히트맵, 사용자별 빈도, 응답 latency, 세션 분리, 한글 토큰화 + TF top-N)를 계산하는 레시피 모음. KakaoMessage[] 또는 유사한 채팅 데이터 통계가 필요하면 즉시 트리거. 통계 함수 작성, 차트용 데이터 형태 변환, LLM 컨텍스트용 요약 생성에 사용.
---

# Chat Statistics — 결정적 통계 레시피

## 핵심 원칙

**통계는 LLM에게 다시 계산시키지 않는다.** 결정적으로 한 번 계산하고, LLM에게는 해석만 시킨다. 모든 함수는 (1) 순수, (2) Worker 안전 (DOM 의존 X), (3) 단위 테스트 가능.

## 데이터 모델

`ChatStats` 통합 타입 (csv-analyst가 export):

```ts
export type ChatStats = {
  metadata: {
    totalMessages: number;
    totalUsers: number;
    dateRange: { from: number; to: number };  // epoch ms
    sampled: boolean;  // >50MB 입력 시 true
  };
  hourly: HourlyHeatmap;       // 24×7 grid
  users: UserStat[];            // sorted desc by messageCount
  sessions: SessionSummary;     // 분리된 세션 요약
  words: { user: string; topWords: { word: string; count: number }[] }[];
  responseLatency: { user: string; medianMs: number; p95Ms: number }[];
};
```

## 1. 24×7 시간대 히트맵

```ts
export type HourlyHeatmap = number[][];  // [day-of-week 0-6][hour 0-23]

export function computeHourly(messages: KakaoMessage[]): HourlyHeatmap {
  const grid: number[][] = Array.from({ length: 7 }, () => Array(24).fill(0));
  for (const m of messages) {
    if (m.type === 'system') continue;
    const d = new Date(m.ts);
    grid[d.getDay()][d.getHours()]++;
  }
  return grid;
}
```

요일 0=일요일 (JS Date 컨벤션). 시각화 시 한국어 라벨로 매핑 (`['일', '월', '화', '수', '목', '금', '토']`).

## 2. 사용자별 빈도

```ts
export type UserStat = {
  user: string;
  messageCount: number;
  charCount: number;
  mediaCount: number;     // 사진/이모티콘 등
  avgMessageLength: number;
  firstSeen: number;
  lastSeen: number;
};
```

- `system` 메시지는 제외.
- 결과 배열은 `messageCount` 기준 내림차순 정렬.

## 3. 응답 latency

같은 사용자가 연속으로 보낸 메시지는 무시. 다른 사용자 → 본인 메시지의 시간 차이만 계산.

```ts
function computeResponseLatency(messages: KakaoMessage[]): Map<string, number[]> {
  const filtered = messages.filter(m => m.type === 'message');
  const latencies = new Map<string, number[]>();
  for (let i = 1; i < filtered.length; i++) {
    const prev = filtered[i - 1];
    const cur = filtered[i];
    if (prev.user === cur.user) continue;
    const diff = cur.ts - prev.ts;
    if (diff > 24 * 60 * 60 * 1000) continue;  // 하루 넘는 gap은 다른 대화로 간주
    if (!latencies.has(cur.user)) latencies.set(cur.user, []);
    latencies.get(cur.user)!.push(diff);
  }
  return latencies;
}
```

각 user의 latency 배열에서 median, p95 계산.

## 4. 세션 분리

연속된 메시지 사이 gap이 30분 이상이면 새 세션.

```ts
export type SessionSummary = {
  count: number;
  avgDurationMin: number;
  avgMessagesPerSession: number;
  longestSession: { startTs: number; endTs: number; messageCount: number };
};

const SESSION_GAP_MS = 30 * 60 * 1000;
```

세션 별로 user 분포도 계산 가능 (어떤 사용자가 주도하는 세션인지).

## 5. 한글 토큰화 + TF top-N

조사 분리 + stopword 제거.

```ts
// lib/utils/korean.ts
const PARTICLES = ['은', '는', '이', '가', '을', '를', '의', '에', '에서', '와', '과', '도', '만', '으로', '로', '에게', '한테'];
const STOPWORDS = new Set(['그', '저', '이', '나', '너', '우리', '있', '없', '하', '되', '있다', '없다', '하다', '되다']);

export function tokenize(text: string): string[] {
  return text
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')  // 특수문자 제거 (이모지 제외 시 \p{L} 충분)
    .split(/\s+/)
    .map(w => stripParticle(w))
    .filter(w => w.length >= 2 && !STOPWORDS.has(w));
}

function stripParticle(word: string): string {
  for (const p of PARTICLES.sort((a, b) => b.length - a.length)) {
    if (word.endsWith(p) && word.length - p.length >= 2) return word.slice(0, -p.length);
  }
  return word;
}
```

**경고:** 이는 간이 토큰화다. 정확도 높이려면 KoNLPy/Mecab 같은 형태소 분석기가 필요하지만, 브라우저에서 실행 어려움. 트레이드오프로 간이 방식 채택.

## 6. LLM 컨텍스트용 요약

ChatStats 전체를 LLM에 보내면 컨텍스트 한계. 다음과 같이 요약:

```ts
export function summarizeForLLM(stats: ChatStats): string {
  return `
- 총 메시지: ${stats.metadata.totalMessages}
- 기간: ${formatRange(stats.metadata.dateRange)}
- 활성 사용자 (top 5): ${stats.users.slice(0, 5).map(u => `${u.user}(${u.messageCount})`).join(', ')}
- 가장 활발한 시간대: ${topHours(stats.hourly).join(', ')}
- 평균 응답 속도 (median): ${stats.responseLatency.slice(0, 3).map(r => `${r.user} ${formatMs(r.medianMs)}`).join(', ')}
- 세션 수: ${stats.sessions.count}, 평균 ${stats.sessions.avgDurationMin}분
- 주요 단어 (top user 3명): ${stats.words.slice(0, 3).map(w => `${w.user}: ${w.topWords.slice(0, 5).map(t => t.word).join('/')}`).join(' | ')}
  `.trim();
}
```

LLM은 이 요약과 사용자의 자연어 의도를 받아 인사이트 작성. 환각을 막기 위해 **system prompt에 "이 요약 외의 수치를 만들어내지 말라"**고 명시.

## 통합 entrypoint

```ts
// lib/stats/index.ts
export function computeAllStats(messages: KakaoMessage[]): ChatStats {
  return {
    metadata: computeMetadata(messages),
    hourly: computeHourly(messages),
    users: computeUsers(messages),
    sessions: computeSessions(messages),
    words: computeWords(messages),
    responseLatency: computeLatency(messages),
  };
}
```

## 테스트 권장

각 통계 함수에 fixture 기반 단위 테스트:

```ts
test('computeHourly counts correctly', () => {
  const msgs = [
    { ts: ymd(2024, 3, 15, 14, 0), user: 'A', text: 'hi', type: 'message' },
    { ts: ymd(2024, 3, 15, 14, 30), user: 'B', text: 'yo', type: 'message' },
  ];
  const grid = computeHourly(msgs);
  expect(grid[5][14]).toBe(2);  // 2024-03-15 = 금요일 = day 5
});
```

## 성능

- 100k 메시지까지: 단일 패스 < 200ms
- 그 이상: Web Worker로 오프로드 (`new Worker(new URL('./stats.worker.ts', import.meta.url))`)
- 1M+: chunk 단위 처리 + progress 콜백
