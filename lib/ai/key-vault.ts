/**
 * BYOK API Key Vault — 클라이언트 사이드 키 보관소.
 *
 * 보안 원칙:
 *  - localStorage에만 저장. 우리 서버로 전송하지 않는다.
 *  - 형식 검증 후에만 저장 (잘못된 키로 API 호출 시도 방지).
 *  - 마스킹된 표현은 *표시용*. 실제 호출에는 원본 키 사용.
 *  - SSR 환경(window 없음)에서 안전하게 동작.
 *  - 로컬스토리지 직접 조작은 이 모듈을 통해서만.
 */
const STORAGE_KEY = 'anthropic_api_key';

/**
 * Anthropic API 키 형식 검증.
 *
 * 표준 prefix는 `sk-ant-`이고, 그 뒤에 영숫자/`_`/`-`가 충분히 따라옴.
 * Anthropic이 새 prefix(예: `sk-ant-api03-`)를 추가했을 가능성을 위해
 * 정규식은 prefix 이후 길이만 보고, 세부 형식은 강제하지 않는다.
 */
export function isValidShape(key: string): boolean {
  return /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(key);
}

/** 저장된 키를 가져옴. SSR 환경에서는 null. */
export function getKey(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    // localStorage 비활성(privacy mode 등) 환경 대비
    return null;
  }
}

/**
 * 키 저장. 형식 검증 실패 시 throw.
 *
 * @throws Error('잘못된 API 키 형식입니다.')
 */
export function setKey(key: string): void {
  const trimmed = key.trim();
  if (!isValidShape(trimmed)) {
    throw new Error('잘못된 API 키 형식입니다. sk-ant-로 시작해야 해요.');
  }
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, trimmed);
  } catch (err) {
    // localStorage quota exceeded 또는 비활성화 — 사용자에게 친화적으로 알림
    throw new Error(
      '키를 브라우저에 저장하지 못했어요. 브라우저 설정에서 저장소가 차단됐을 수 있어요.',
    );
  }
}

/** 키 삭제. */
export function clearKey(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 무시
  }
}

/** 키 존재 여부. */
export function hasKey(): boolean {
  return getKey() !== null;
}

/**
 * 키 마스킹 (UI 표시용).
 *
 * 입력: `sk-ant-A1234567890abcdefXYZ`
 * 출력: `sk-ant-A...fXYZ`
 *
 * 키가 너무 짧으면 `***`만 반환.
 */
export function maskKey(key: string): string {
  if (typeof key !== 'string' || key.length < 12) return '***';
  return `${key.slice(0, 8)}...${key.slice(-4)}`;
}
