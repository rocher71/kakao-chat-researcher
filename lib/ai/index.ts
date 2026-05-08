/**
 * BYOK AI 통합 모듈 진입점.
 *
 * 외부에서는 이 파일만 import하면 충분.
 *  - key-vault : 사용자 API 키 보관/마스킹/삭제 (localStorage)
 *  - prompts   : claude-opus-4-7용 system/user prompt 빌더
 *  - client    : 스트리밍 분석 클라이언트 (직접 Anthropic API 호출)
 *  - schema    : 입력 검증 (키 형식, 의도 길이)
 */
export {
  getKey,
  setKey,
  clearKey,
  hasKey,
  maskKey,
  isValidShape,
} from './key-vault';

export { buildSystemPrompt, buildUserPrompt, sanitizeIntent } from './prompts';

export { streamAnalysis } from './client';

export { validateKey, validateIntent } from './schema';
