# 카톡 분석기 — 내 채팅 데이터, 내 브라우저에서만

> [English](./README.en.md) · 한국어

> **데이터는 당신의 브라우저를 떠나지 않습니다.**
> 카카오톡 CSV는 우리 서버로 전송되지 않고, 모든 분석은 당신의 브라우저 안에서만 수행돼요.
> AI 분석을 사용할 때도 당신의 API 키로 브라우저에서 직접 Anthropic에 호출합니다 — 우리를 거치지 않아요.

## 소개

`kakao-chat-researcher`는 카카오톡 채팅 내역(CSV)을 업로드하면 시간대 히트맵, 사용자별 빈도, 응답 속도, 세션 분석, 자주 쓰는 단어 등을 보여주고, 원한다면 자연어로 질문해 AI 인사이트 리포트까지 받을 수 있는 오픈소스 웹앱이에요. 통계 모드는 API 키 없이 무료로 쓸 수 있고, AI 모드는 당신의 Anthropic API 키만 있으면 됩니다 (BYOK, Bring Your Own Key).

## 스크린샷

> TODO: 스크린샷 추가 (`docs/screenshot.png`)
> 메인 페이지에서 CSV를 드롭하고 통계 차트 + AI 리포트가 나오는 모습 권장.

## 두 가지 모드

| 모드 | API 키 필요 | 기능 |
|------|------------|------|
| **Free** | 불필요 | 시간대 히트맵, 사용자별 빈도, 응답 속도, 세션 분석, 단어 빈도 등 통계 차트 4종 |
| **AI** | Anthropic 키 (BYOK) | 위 통계 + 자연어 목표를 받아 한국어 인사이트 리포트 자동 작성 |

두 모드 모두 채팅 데이터는 브라우저에서만 다뤄집니다. AI 모드에서도 LLM에는 **메시지 원문이 아니라 통계 요약 텍스트(8라인 정도)만** 전달돼요.

## 바로 사용하기

배포된 데모: `https://YOUR_VERCEL_URL` (배포 후 채워주세요)

쓰는 법은 간단해요. 위 URL에 들어가서 카카오톡 CSV를 드롭하면 끝입니다. 회원가입도, 키도 필요 없습니다 (Free 모드 기준).

## 셀프 호스팅 (Vercel)

Vercel에 한 번의 클릭으로 자기 계정에 배포할 수 있어요.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/{YOUR_GITHUB_USERNAME}/kakao-chat-researcher)

> 이 앱은 정적 자산만 서빙해요. 백엔드 DB도, 환경 변수도 필요 없습니다. Vercel Free 플랜으로 충분합니다.

## 카카오톡 CSV 추출 방법

PC 카카오톡에서 추출하는 방법이에요 (모바일은 텍스트 파일이라 별도 변환 필요).

1. PC 카카오톡 실행 → 분석할 채팅방 열기
2. 채팅방 우측 상단 메뉴 (≡) 클릭
3. **대화 내보내기** → **모든 메시지** 선택
4. 저장 위치 지정 후 `.csv` 또는 `.txt`로 저장

CSV 헤더는 `date,user,message` 형식이어야 해요. 카톡이 만들어 주는 표준/분리형 변형을 자동 감지합니다 (헤더 없는 경우 포함). 자세한 포맷 변형은 `_workspace/contracts.md`와 `.claude/skills/kakao-csv-spec/SKILL.md`를 참고하세요.

## API 키 발급 (AI 모드)

AI 모드는 Anthropic의 Claude를 사용해요. 키는 본인 계정에서 직접 발급합니다.

1. https://console.anthropic.com 접속 → 회원가입/로그인
2. 좌측 메뉴의 **API Keys** → **Create Key**
3. 발급된 `sk-ant-...` 키를 복사
4. 앱 우측 상단의 **API 키 설정**에 붙여넣기 → 저장

**비용 안내:** Anthropic는 사용량 기반 과금이에요. 1회 분석은 통상적으로 1~5센트 수준이지만 채팅 길이와 모델에 따라 달라질 수 있어요. 콘솔에서 사용량 한도(usage limit)를 설정해두는 것을 권장합니다.

키는 당신의 브라우저 `localStorage`에만 저장돼요. **삭제** 버튼 한 번에 지울 수 있고, 우리 서버는 키를 보지 않습니다.

## 데이터 미전송 직접 확인하는 법

말로만 "안전합니다"가 아니라, 직접 보세요.

1. 브라우저에서 앱을 연 다음 **F12** 또는 **개발자 도구** 열기
2. **Network** 탭 선택 → **Preserve log** 체크 (선택)
3. CSV를 업로드하고 분석 버튼을 눌러보기
4. 발생한 요청을 확인하면:
   - 우리 도메인(`YOUR_VERCEL_URL` 등)으로 가는 요청은 정적 자산(JS, CSS, 폰트)뿐
   - 채팅 데이터를 본문에 담은 요청 **없음**
   - AI 모드일 때만 `api.anthropic.com`으로 직접 호출 (당신의 키로)

이 검증을 더 깊이 하고 싶다면 코드를 직접 확인해도 좋아요 — `lib/parser/`, `lib/stats/`, `lib/ai/client.ts`가 핵심입니다.

## 프롬프트 투명성

AI 모드에서 LLM에 어떤 프롬프트와 가드를 보내는지 전부 공개해요. `_workspace/ai-prompts.md`에 system prompt 전문, 환각 방지 규칙, 사용자 입력 정규화 정책이 기록돼 있습니다.

## CLI 분석 (API 키 불필요)

Claude Max / Claude Pro 구독자라면 `claude` CLI를 통해 API 키 없이 로컬에서 AI 분석을 실행할 수 있어요.

**전제조건:** Claude Code가 설치·로그인되어 있어야 합니다.

```bash
# Claude Code 설치 (Claude Max / Pro 계정 필요)
npm install -g @anthropic-ai/claude-code

# 처음 실행 시 로그인 (claude.ai 계정 사용)
claude
```

**사용법:**

```bash
git clone https://github.com/{YOUR_GITHUB_USERNAME}/kakao-chat-researcher.git
cd kakao-chat-researcher
npm install

# 통계 + AI 인사이트 분석
npm run analyze -- ~/Downloads/KakaoTalk_chat.csv

# 분석 의도 지정
npm run analyze -- ~/Downloads/KakaoTalk_chat.csv "친구별 대화 패턴이 궁금해"
npm run analyze -- chat.csv "누가 제일 많이 말해?"
```

출력 예시:
```
── 채팅 통계 요약 ────────────────────────────────
- 총 메시지: 1,234개 (사용자 4명)
- 기간: 2023-01-01 ~ 2024-12-31 (365일)
...
────────────────────────────────────────────────

── AI 인사이트 리포트 ──────────────────────────

## 한 줄 요약
홍길동님이 전체 대화의 42%를 이끌며 가장 활발한 참여자입니다.
...
```

> **데이터 프라이버시:** CLI도 웹앱과 동일한 원칙을 따릅니다. CSV 원문은 LLM에 전달되지 않고, 통계 요약(8줄 정도)만 전달됩니다.

## 개발자용

### 기술 스택

- **프레임워크:** Next.js 16 (App Router) + React 19
- **언어:** TypeScript
- **스타일:** Tailwind CSS v4 + shadcn/ui (base-nova)
- **AI:** Vercel AI SDK v6 + `@ai-sdk/anthropic` (`claude-opus-4-7`)
- **데이터:** papaparse + Web Worker
- **차트:** Recharts
- **테스트:** Vitest

### 로컬 실행

```bash
git clone https://github.com/{YOUR_GITHUB_USERNAME}/kakao-chat-researcher.git
cd kakao-chat-researcher
nvm use 20            # Node 20+ 필요
npm install
npm run dev           # http://localhost:3000
```

### 테스트 / 빌드

```bash
npm test              # vitest run (74개 테스트)
npm run build         # Next.js 정적 빌드
```

### 디렉토리 구조 (요약)

```
app/                 # Next.js App Router (page.tsx, layout.tsx)
components/          # UI 컴포넌트 (charts, report, upload, settings)
lib/
  parser/            # 카톡 CSV 파서 + 도메인 타입 SSoT
  stats/             # 통계 계산 + Web Worker
  ai/                # BYOK 키 볼트 + Anthropic 호출 + 프롬프트
__tests__/           # vitest 테스트
_workspace/          # 에이전트 산출물 (gitignored)
```

## 기여하기

이슈와 PR 환영해요. 기여 전에:

1. `npm test`가 통과하는지 확인
2. 보안 원칙 위반 없는지 확인 — 채팅 데이터를 우리 서버로 보내는 코드는 머지하지 않습니다
3. 사용자 메시지 원문이 LLM 프롬프트에 들어가지 않는지 확인 (요약만 허용)

## 라이선스

[MIT](./LICENSE) © 2026 kakao-chat-researcher contributors
