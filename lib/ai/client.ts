/**
 * BYOK Anthropic 스트리밍 클라이언트.
 *
 * 핵심 보안 모델:
 *  - 사용자 자신의 API 키를 사용자 자신의 브라우저에서 사용자 자신의 데이터에 사용.
 *  - 우리(앱) 서버를 거치지 않고 `https://api.anthropic.com`에 직접 호출.
 *  - 키는 `key-vault`에서만 읽음 (메모리 외 노출 없음).
 *  - `anthropic-dangerous-direct-browser-access: true` 헤더로 Anthropic의
 *    브라우저 직접 호출 차단을 명시적으로 우회 (BYOK이므로 안전).
 *
 * 스트리밍:
 *  - Vercel AI SDK `streamText` 사용. 토큰 단위로 onToken 콜백 호출.
 *  - 호출자에게 abort 함수를 반환해 언마운트/재호출 시 이전 스트림 취소 가능.
 */
import { createAnthropic } from '@ai-sdk/anthropic';
import { streamText, APICallError } from 'ai';
import type { ChatStats } from '@/lib/parser/types';
import { getKey } from './key-vault';
import { buildSystemPrompt, buildUserPrompt } from './prompts';

const MODEL = 'claude-opus-4-7';

/**
 * 결정적 통계 + 자연어 의도 → 스트리밍 한국어 인사이트 리포트.
 *
 * @param stats   ChatStats (LLM에는 `summarizeForLLM`을 거친 텍스트 요약만 전달)
 * @param intent  사용자가 입력한 자연어 분석 목표
 * @param onToken 부분 텍스트 콜백 (스트리밍 chunk마다)
 * @param onDone  스트리밍 정상 완료 시 1회 호출
 * @param onError 스트리밍 중 오류 시 1회 호출 (호출자가 UI에 표시)
 *
 * @returns abort 함수 — 호출하면 진행 중인 스트림을 즉시 취소
 */
export function streamAnalysis(
  stats: ChatStats,
  intent: string,
  onToken: (token: string) => void,
  onDone: () => void,
  onError: (error: Error) => void,
): () => void {
  const apiKey = getKey();

  if (!apiKey) {
    // 비동기적으로 호출해 호출자가 abort 함수를 먼저 받게 한다.
    queueMicrotask(() => {
      onError(new Error('API 키가 설정되지 않았습니다.'));
    });
    return () => {};
  }

  const controller = new AbortController();
  let aborted = false;
  let doneFired = false;

  // 비동기 IIFE로 streamText 실행. 반환값은 abort 함수만.
  (async () => {
    try {
      const anthropic = createAnthropic({
        apiKey,
        // BYOK: 사용자 키를 사용자 브라우저에서 직접 호출.
        // Anthropic SDK의 브라우저 직접 호출 차단 우회 헤더.
        headers: {
          'anthropic-dangerous-direct-browser-access': 'true',
        },
      });

      const result = streamText({
        model: anthropic(MODEL),
        system: buildSystemPrompt(),
        prompt: buildUserPrompt(stats, intent),
        abortSignal: controller.signal,
      });

      for await (const chunk of result.textStream) {
        if (aborted) return;
        if (chunk) onToken(chunk);
      }

      if (!aborted && !doneFired) {
        doneFired = true;
        onDone();
      }
    } catch (err) {
      if (aborted) return; // abort는 정상 흐름 — 에러로 보고하지 않음
      onError(toFriendlyError(err));
    }
  })();

  return () => {
    if (aborted) return;
    aborted = true;
    try {
      controller.abort();
    } catch {
      // 무시
    }
  };
}

/**
 * Anthropic/AI SDK 에러를 사용자 친화적 메시지로 변환.
 *
 * 키는 절대 메시지에 포함하지 않는다 (key-vault 원칙).
 */
function toFriendlyError(err: unknown): Error {
  if (err instanceof DOMException && err.name === 'AbortError') {
    return new Error('분석이 중단되었습니다.');
  }

  // AI SDK의 APICallError는 statusCode 등을 노출
  if (APICallError.isInstance(err)) {
    const status = err.statusCode;
    if (status === 401 || status === 403) {
      return new Error(
        'API 키가 유효하지 않거나 권한이 없어요. 키를 다시 확인해주세요.',
      );
    }
    if (status === 429) {
      return new Error(
        '요청이 너무 많아 잠시 제한된 상태예요. 잠시 후 다시 시도해주세요.',
      );
    }
    if (status === 400) {
      return new Error(
        '요청 형식에 문제가 있어요. 데이터가 너무 크거나 모델 설정이 잘못됐을 수 있어요.',
      );
    }
    if (status && status >= 500) {
      return new Error(
        'Anthropic API 서버에 일시적인 문제가 있어요. 잠시 후 다시 시도해주세요.',
      );
    }
    return new Error(`API 호출 중 오류가 발생했어요. (status ${status ?? 'unknown'})`);
  }

  if (err instanceof Error) {
    // 네트워크 오류 등
    if (/network|fetch|failed to fetch/i.test(err.message)) {
      return new Error(
        '네트워크 연결을 확인해주세요. Anthropic API에 도달하지 못했어요.',
      );
    }
    return new Error(err.message || '알 수 없는 오류가 발생했어요.');
  }

  return new Error('알 수 없는 오류가 발생했어요.');
}
