# kakao-chat-researcher

카카오톡 채팅 CSV(`date`, `user`, `message`)를 업로드하면 통계와 AI 인사이트를 제공하는 오픈소스 웹앱. **데이터는 사용자 브라우저를 떠나지 않으며, 창작자는 인프라 비용 0**으로 운영됩니다 (BYOK 클라이언트 사이드 LLM 호출).

## 하네스: kakao-chat-researcher

**목표:** 카카오톡 채팅 CSV 분석 웹앱(Next.js, Vercel BYOK)을 처음부터 끝까지 구축·운영·확장한다.

**트리거:**
- 프로젝트 구축·재구축·일부 재실행 요청 시 `build-kakao-analyzer` 스킬을 사용한다.
- 카카오톡 CSV 포맷·엣지 케이스 질문 → `kakao-csv-spec`
- 통계 분석 레시피 → `chat-statistics`
- 자연어 목표 → 분석 프롬프트 변환 → `intent-prompt`
- 클라이언트 사이드 API 키 보관/마스킹 → `byok-pattern`
- 단순 질문이나 좁은 수정은 직접 응답 가능 (스킬 호출 강제 아님).

**스택:** TypeScript, Next.js 16 App Router, Tailwind, shadcn/ui, Vercel AI SDK v6, Recharts, papaparse, Web Worker. UI 한국어 우선.

**핵심 원칙:**
- CSV는 **절대 서버로 전송하지 않는다.** 모든 분석은 브라우저(Worker 포함)에서 수행.
- LLM 호출은 사용자가 입력한 키로 **브라우저에서 직접 Anthropic API에 호출** (`dangerouslyAllowBrowser`).
- 키는 `localStorage`에만 저장하고, 사용자가 언제든 삭제할 수 있는 UI를 제공한다.
- "데이터는 당신 브라우저를 떠나지 않습니다" 메시지를 첫 화면과 README 첫 줄에 명시한다.

**변경 이력:**

| 날짜 | 변경 내용 | 대상 | 사유 |
|------|----------|------|------|
| 2026-05-08 | 초기 하네스 구성 (6 agents + 5 skills) | 전체 | - |
| 2026-05-08 | Phase 1~5 빌드 완료 (Next.js 16 웹앱, 60+74 tests pass) | 전체 | - |
