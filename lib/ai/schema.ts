/**
 * AI 입력 검증.
 *
 * 클라이언트 사이드에서 LLM 호출 전에 입력을 정규화/검증한다.
 *  - 키 형식: `key-vault.isValidShape`로 위임
 *  - intent: 빈 값 default, 500자 cap (`prompts.sanitizeIntent`로 위임)
 *
 * 외부에서 단일 진입점으로 사용하기 위한 thin wrapper 모음.
 */
import { isValidShape } from './key-vault';
import { sanitizeIntent } from './prompts';

/**
 * Anthropic API 키 형식 검증.
 *
 * @returns true면 형식적으로 OK. 실제 권한은 API 호출 시점에만 확인 가능.
 */
export function validateKey(key: string): boolean {
  return isValidShape(key);
}

/**
 * 자연어 의도 정규화.
 *
 *  - 빈 값 → 기본 의도("전반적인 패턴...")
 *  - 500자 초과 → 잘라냄
 *
 * @returns 항상 비지 않은 문자열
 */
export function validateIntent(intent: string): string {
  return sanitizeIntent(intent);
}
