---
name: byok-pattern
description: 사용자가 자기 LLM API 키를 브라우저에 입력하는 BYOK(Bring Your Own Key) 패턴 — localStorage 보관, 마스킹 표시, 안전한 삭제, dangerouslyAllowBrowser 가드, CSP 화이트리스트, 신뢰 메시지를 다룬다. 클라이언트 사이드에서 LLM API를 직접 호출하는 모든 작업에서 즉시 사용. Anthropic/OpenAI/기타 BYOK 통합 시 트리거.
---

# BYOK Pattern — 클라이언트 사이드 API 키 안전 보관

## 핵심 원칙

**키는 사용자의 것이다.** 우리는 (1) 안전하게 보관하고, (2) 사용자가 통제할 수 있게 하며, (3) 우리 서버로 절대 보내지 않는다. 이 세 가지 원칙을 지키면 BYOK는 사용자가 신뢰할 만한 패턴이다.

## 보관 위치 결정

| 옵션 | 장점 | 단점 | 권장 |
|------|------|------|------|
| `localStorage` | 영속, 간단, 사용자가 DevTools로 확인 가능 | XSS 취약 | **기본** |
| `sessionStorage` | 탭 닫으면 사라짐 | 매번 입력해야 함 | "기억 안 함" 옵션 |
| `IndexedDB` | 더 큰 용량, 같은 보안 모델 | 복잡 | 키만 저장하므로 과함 |
| 메모리만 | 새로고침 시 사라짐 | UX 나쁨 | 거부 |
| Cookie | 자동 전송 위험 | 우리 서버로 갈 수 있음 | **금지** |

**결정:** `localStorage` 사용. XSS 취약성은 (a) 우리 코드가 외부 스크립트 안 부르고, (b) CSP로 막고, (c) 사용자가 직접 삭제 가능하게 해서 완화.

## key-vault 구현

```ts
// lib/ai/key-vault.ts

const KEY_NAME = 'anthropic_api_key';

export function getKey(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(KEY_NAME);
}

export function setKey(key: string): void {
  if (!isValidShape(key)) throw new Error('잘못된 API 키 형식입니다.');
  localStorage.setItem(KEY_NAME, key);
}

export function clearKey(): void {
  localStorage.removeItem(KEY_NAME);
}

export function hasKey(): boolean {
  return getKey() !== null;
}

export function maskKey(key: string): string {
  if (key.length < 12) return '***';
  return `${key.slice(0, 7)}...${key.slice(-4)}`;
}

function isValidShape(key: string): boolean {
  // Anthropic 키 형식: sk-ant-...
  return /^sk-ant-[A-Za-z0-9_-]{20,}$/.test(key);
}
```

**주의:**
- `getKey`는 SSR 환경에서 `null` 반환 (window 가드).
- `setKey`는 형식 검증 실패 시 throw — 잘못된 키로 API 호출 시도조차 안 함.
- `maskKey`는 *표시용*. 호출 시에는 원본 키 사용.

## ApiKeyVault UI

```
┌─────────────────────────────────────────┐
│ API 키 설정                              │
├─────────────────────────────────────────┤
│ 현재 키: sk-ant-A...zXyZ  [삭제]         │
│                                         │
│ [새 키 입력 _____________________]      │
│ [저장]                                  │
│                                         │
│ ⚠ 키는 당신의 브라우저에만 저장됩니다.   │
│   서버로 전송되지 않습니다.              │
│                                         │
│ Anthropic 콘솔에서 키 발급 →            │
└─────────────────────────────────────────┘
```

**필수 요소:**
- 마스킹된 현재 키 표시
- 삭제 버튼 (확인 prompt 권장)
- 새 키 입력 (type=password)
- 보안 안내 메시지
- 키 발급 링크 (https://console.anthropic.com)

## API 호출 패턴

```ts
// lib/ai/client.ts
import { createAnthropic } from '@ai-sdk/anthropic';
import { streamText } from 'ai';
import { getKey } from './key-vault';

export async function streamAnalysis(
  stats: ChatStats,
  intent: string,
  onToken: (t: string) => void,
): Promise<void> {
  const apiKey = getKey();
  if (!apiKey) throw new Error('API 키가 설정되지 않았습니다.');

  const anthropic = createAnthropic({
    apiKey,
    // 키를 fetch URL/headers 외 다른 곳에 노출하지 않음
  });

  const result = streamText({
    model: anthropic('claude-opus-4-7'),
    system: buildSystemPrompt(),
    prompt: buildUserPrompt(stats, intent),
  });

  for await (const chunk of result.textStream) {
    onToken(chunk);
  }
}
```

## `dangerouslyAllowBrowser`

`@anthropic-ai/sdk`를 직접 쓸 경우 `dangerouslyAllowBrowser: true`가 필요. 이름이 무서운 이유는 *다른 사람의 키를 하드코딩*하면 위험하기 때문. **사용자 자신의 키를 사용자 자신의 브라우저에서 사용자 자신의 데이터에 쓰는 BYOK**에서는 위험하지 않다.

Vercel AI SDK의 `@ai-sdk/anthropic`는 내부적으로 처리. 별도 플래그 불필요한 경우가 많지만, 빌드 시 경고가 나오면 명시.

## CSP (Content Security Policy)

`next.config.js` 또는 미들웨어에서:

```ts
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",  // Next.js 요구
  "style-src 'self' 'unsafe-inline'",
  "connect-src 'self' https://api.anthropic.com",  // ← 핵심
  "img-src 'self' data:",
  "font-src 'self' data:",
].join('; ');
```

`connect-src`에 `api.anthropic.com`만 허용. 다른 곳으로 데이터 빠지는 것을 브라우저가 차단.

## 절대 하지 말 것

- ❌ 키를 console.log
- ❌ 키를 URL query string에 포함
- ❌ 키를 `<form>` action으로 우리 서버에 전송
- ❌ 키를 에러 메시지에 그대로 포함
- ❌ 키를 Sentry/PostHog 등 텔레메트리에 전송
- ❌ 키를 cookie에 저장 (자동 전송 위험)
- ❌ 키를 React state에 둔 채 그대로 직렬화/persist

## 검증 (qa-validator용)

1. 키 입력 후 새로고침 → 키 유지 (localStorage 동작 확인)
2. 삭제 버튼 → localStorage 비워짐 + UI 즉시 반영
3. DevTools Network 탭: API 호출 시 Authorization 헤더에만 키 존재. 우리 서버(같은 origin) 요청에는 키 미포함.
4. DevTools Console: 키 전체가 로그에 출력되지 않음 (마스킹된 형태만)
5. 잘못된 키 형식 → setKey가 throw, localStorage 미저장
6. 401 응답 → 사용자 친화 메시지, 키 자동 삭제는 하지 않음

## README 보안 메시지 권장 문구

```markdown
## 🔒 데이터 보안

이 앱은 **당신의 데이터를 우리 서버로 보내지 않습니다.**

- 카카오톡 CSV는 브라우저에서만 분석됩니다
- API 키는 당신의 브라우저(localStorage)에만 저장됩니다
- AI 분석 호출은 **당신의 브라우저에서 직접 Anthropic API**로 갑니다 (우리를 거치지 않음)

직접 확인하고 싶다면 F12 → Network 탭을 열고 분석을 실행하세요.
`api.anthropic.com` 외에는 어떤 외부 요청도 발생하지 않습니다.
```
