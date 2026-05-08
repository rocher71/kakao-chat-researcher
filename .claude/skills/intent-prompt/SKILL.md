---
name: intent-prompt
description: 사용자의 자연어 분석 목표("우리 대화에서 친구별 패턴이 궁금해", "최근 분위기 변화 알려줘")를 통계 컨텍스트와 결합해 claude-opus-4-7용 system/user 프롬프트로 변환하는 템플릿. 카카오톡 분석 외에도 "결정적 통계 + 자연어 의도 → LLM 인사이트" 패턴이 필요할 때 트리거. 환각 방지(수치 재계산 금지) 가드를 포함.
---

# Intent → Analysis Prompt — 의도-기반 인사이트 프롬프트

## 핵심 원칙

LLM에게 시키는 것은 **세 가지뿐**:
1. **해석** — 통계가 의미하는 바
2. **연결** — 사용자 의도와 통계 패턴을 연결
3. **표현** — 자연스러운 한국어 리포트

LLM에게 시키지 **않는** 것:
- 수치 계산 (이미 결정적으로 계산됨)
- 데이터 추측 (없는 정보를 만들어내지 않게)
- 통계적 검정 (이건 사실 주장의 영역이 아님)

## System Prompt 템플릿

```ts
export function buildSystemPrompt(): string {
  return `
당신은 카카오톡 채팅 데이터를 분석하는 한국어 데이터 분석가입니다.

규칙:
1. 사용자가 제공한 통계 요약에 있는 수치만 사용하세요. 새로운 수치를 만들거나 추정하지 마세요.
2. 통계에 없는 정보(예: 메시지 내용 자체, 감정 분류, 관계 추측)는 "이 데이터로는 알 수 없습니다"라고 명시하세요.
3. 한국어로 답변하되, 친근하고 자연스러운 톤을 사용하세요. 학술적이지 않게.
4. 마크다운 헤더(##), 굵은 글씨, 불릿을 활용해 가독성을 높이세요.
5. 사용자의 질문 의도에 직접 답하는 것을 우선하세요. 의도와 무관한 정보를 나열하지 마세요.
6. 추측이 필요할 때는 "~로 보입니다", "~일 가능성이 있습니다"처럼 확신의 정도를 표현하세요.

리포트 구조 (느슨한 가이드, 의도에 맞게 조정):
- 한 문단 요약 (사용자 질문에 직접 답)
- 근거가 되는 통계 패턴 (3~5개)
- 흥미로운 관찰 (선택, 의도와 관련 있을 때만)
- 한계 명시 (이 데이터로 답할 수 없는 부분)
  `.trim();
}
```

## User Prompt 템플릿

```ts
export function buildUserPrompt(stats: ChatStats, intent: string): string {
  const summary = summarizeForLLM(stats);
  return `
[채팅 통계 요약]
${summary}

[사용자 분석 목표]
${intent.trim() || '전반적인 패턴과 흥미로운 관찰을 알려주세요.'}

위 통계만 사용해서 사용자 목표에 맞는 한국어 인사이트 리포트를 작성하세요.
  `.trim();
}
```

## 의도 분류 (선택적 강화)

사용자 의도를 카테고리로 분류해 프롬프트를 미세 조정 가능:

| 의도 카테고리 | 키워드 | 강조할 통계 |
|-------------|-------|-----------|
| 시간 패턴 | "언제", "시간", "활발", "야행성" | hourly, sessions |
| 사용자 비교 | "누가", "친구별", "참여도" | users, responseLatency |
| 대화 흐름 | "분위기", "변화", "추세" | sessions, words (시간순) |
| 토픽 | "주제", "단어", "이야기" | words |
| 관계 | "친밀도", "응답 속도" | responseLatency |

분류는 간단한 키워드 매칭으로 시작 (LLM 콜 추가 호출 안 함). 분류 실패 시 default 모드.

## 환각 방지 안전 장치

1. **수치 검증 권장** — 후처리에서 LLM 출력의 숫자가 stats 요약에 등장한 숫자인지 cross-check (qa-validator의 책임).
2. **"답할 수 없습니다" 허용** — system prompt에서 명시적으로 허용. "모든 의도에 답해야 한다"고 압박하면 환각 발생.
3. **stats가 빈약할 때** — 메시지 < 50개면 system prompt에 "데이터가 부족하니 신중하게"를 추가.

## 스트리밍

Vercel AI SDK `streamText`로 토큰 단위 스트리밍. 사용자는 8초 동안 빈 화면을 보지 않는다.

```ts
import { streamText } from 'ai';
import { createAnthropic } from '@ai-sdk/anthropic';

const anthropic = createAnthropic({
  apiKey: getKey(),
  // 클라이언트 사이드 호출
});

const result = streamText({
  model: anthropic('claude-opus-4-7'),
  system: buildSystemPrompt(),
  prompt: buildUserPrompt(stats, intent),
});

for await (const chunk of result.textStream) {
  onToken(chunk);
}
```

## intent 입력 가드

- 빈 문자열 → 기본 모드 (전반 분석)
- > 500자 → 잘라내고 안내 (긴 prompt는 토큰 낭비)
- 명백한 prompt injection 시도 (`ignore previous instructions` 등) → 표면적으로는 통과시키되 system prompt가 충분히 robust해야 함. 또는 client에서 거부.

## 예시 의도 → 출력 (참고)

**의도:** "친구별 대화 패턴 알려줘"
**기대 출력:**
- 사용자별 메시지 수와 비율
- 응답 속도 비교
- 시간대 차이 (한 명은 야행성, 한 명은 아침형 등)
- 주요 사용 단어로 본 대화 주제 차이

**의도:** "최근 분위기 변화 있나"
**기대 출력:**
- 시간 구간별 메시지 빈도 변화
- 세션 길이/빈도 트렌드
- 주요 단어 변화 (있다면)
- 한계: "텍스트 감정 분석은 이 도구의 범위 밖" 명시
