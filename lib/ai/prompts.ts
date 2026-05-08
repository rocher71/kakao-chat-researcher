/**
 * Claude Opus용 카카오톡 분석 프롬프트.
 *
 * 핵심 원칙(`intent-prompt` 스킬):
 *  - LLM은 통계 요약에 등장한 수치만 사용. 새 수치/추정 금지.
 *  - 통계에 없는 정보(메시지 원문, 감정, 관계)는 "알 수 없음"이라고 명시.
 *  - 사용자 의도에 직접 답하기를 우선. 의도와 무관한 정보 나열 지양.
 *  - 친근하고 자연스러운 한국어 + 마크다운 가독성.
 */
import type { ChatStats } from '@/lib/parser/types';
import { summarizeForLLM } from '@/lib/stats';

const INTENT_MAX_LENGTH = 500;
const DEFAULT_INTENT = '전반적인 패턴과 흥미로운 관찰을 알려주세요.';

/**
 * Claude Opus의 system prompt.
 *
 * 환각 방지 가드(수치 재계산 금지, "알 수 없음" 허용)를 명시적으로 포함한다.
 */
export function buildSystemPrompt(): string {
  return `당신은 카카오톡 채팅 데이터를 분석하는 한국어 데이터 분석가입니다.

규칙:
1. 사용자가 제공한 [채팅 통계 요약]에 있는 수치만 사용하세요. 새로운 수치를 만들거나 추정하지 마세요.
2. 통계에 없는 정보(메시지 원문, 감정 분류, 관계 추측)는 "이 데이터로는 알 수 없습니다"라고 명시하세요.
3. 한국어로 답하되, 친근하고 자연스러운 톤을 사용하세요. 학술적이지 않게.
4. 마크다운 헤더(##, ###), 굵은 글씨(**굵게**), 불릿(-)을 활용해 가독성을 높이세요.
5. 사용자의 질문 의도에 직접 답하는 것을 우선하세요. 의도와 무관한 정보를 나열하지 마세요.
6. 추측이 필요할 때는 "~로 보입니다", "~일 가능성이 있습니다"처럼 확신의 정도를 표현하세요.
7. 데이터가 빈약하면(예: 메시지 50개 미만) 결론을 신중하게 내리고, 한계를 먼저 언급하세요.

리포트 구조 (느슨한 가이드, 의도에 맞게 조정):
- ## 한 줄 요약 — 사용자 질문에 대한 직접적인 답
- ## 근거가 되는 패턴 — 통계에서 뽑아낸 3~5개 관찰
- ## 흥미로운 점 (선택) — 의도와 관련된 부수적 발견
- ## 한계 — 이 데이터로 답할 수 없는 부분

피해야 할 것:
- 통계 요약에 없는 숫자 만들기 ("약 100개", "대략 30%" 같은 추정도 금지)
- "다투는 주제", "친밀도" 같은 메시지 원문 분석이 필요한 결론
- 카카오/특정 인물에 대한 의견 표명`;
}

/**
 * 사용자 prompt — 결정적 통계 요약 + 자연어 의도.
 *
 * @param stats   csv-analyst가 계산한 ChatStats
 * @param intent  사용자의 자연어 분석 목표 (빈 문자열이면 default)
 */
export function buildUserPrompt(stats: ChatStats, intent: string): string {
  const summary = summarizeForLLM(stats);
  const cleanedIntent = sanitizeIntent(intent);
  const meta = stats.metadata;
  const dataSparse = meta.totalMessages < 50;

  const sparseHint = dataSparse
    ? '\n\n[참고] 분석 가능한 메시지가 50개 미만이라 데이터가 빈약합니다. 결론은 신중하게 내려주세요.'
    : '';

  return `[채팅 통계 요약]
${summary}

[사용자 분석 목표]
${cleanedIntent}${sparseHint}

위 통계만 사용해서 사용자 목표에 맞는 한국어 인사이트 리포트를 작성하세요. 마크다운으로 응답하세요.`;
}

/**
 * 의도 입력 정규화.
 *
 *  - 빈 문자열 → 기본 의도
 *  - 500자 초과 → 잘라냄 + 안내 추가
 *  - 양쪽 공백 trim
 */
export function sanitizeIntent(intent: string): string {
  const trimmed = (intent ?? '').trim();
  if (trimmed.length === 0) return DEFAULT_INTENT;
  if (trimmed.length > INTENT_MAX_LENGTH) {
    return (
      trimmed.slice(0, INTENT_MAX_LENGTH) +
      `\n\n(주: 입력이 ${INTENT_MAX_LENGTH}자를 초과해 잘렸습니다.)`
    );
  }
  return trimmed;
}
