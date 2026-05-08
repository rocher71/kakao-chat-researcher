"use client";

import * as React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Sparkles, Lock, AlertCircle, Loader2, KeyRound } from "lucide-react";
import type { ChatStats } from "@/lib/parser/types";
import { cn } from "@/lib/utils";

export type AIReportProps = {
  /** 결정적 통계 — LLM에 컨텍스트로 전달될 데이터 */
  stats: ChatStats;
  /**
   * 사용자가 의도(intent)를 입력하고 분석 시작 버튼을 누르면 호출됨.
   * Phase 4의 ai-integrator가 이 콜백 안에서 BYOK 클라이언트로 스트리밍 호출.
   * 호출 측은 streaming/report/error를 갱신해 다시 props로 내려줘야 함.
   */
  onRequestAI: (intent: string) => Promise<void> | void;
  /**
   * 사용자 API 키 설정 여부.
   * false면 입력 영역을 잠그고 ApiKeyVault로 안내.
   */
  hasApiKey: boolean;
  /** 누적된 마크다운 리포트 (스트리밍 중에는 부분 텍스트). null이면 미시작. */
  report: string | null;
  /** 현재 스트리밍 중인지 */
  streaming: boolean;
  /** 에러 메시지 */
  error: string | null;
  /** 키 설정으로 스크롤·포커스 이동시키는 콜백 (선택). */
  onOpenKeyVault?: () => void;
  className?: string;
};

const INTENT_PRESETS: { label: string; value: string }[] = [
  {
    label: "관계 분위기 분석",
    value: "이 대화의 전반적인 분위기와 사람들 사이의 관계를 분석해줘.",
  },
  {
    label: "주요 화제 요약",
    value: "주요 대화 주제 3~5개를 뽑고, 각 주제가 얼마나 자주 등장했는지 알려줘.",
  },
  {
    label: "응답 패턴",
    value:
      "누가 누구의 메시지에 빠르게 답하는지, 응답 패턴에서 보이는 흥미로운 점이 있는지 알려줘.",
  },
  {
    label: "시간대별 특징",
    value: "특정 시간대에 어떤 종류의 대화가 오가는지 패턴을 찾아줘.",
  },
];

/**
 * AI 분석 리포트 영역.
 *
 * Phase 3 시점: UI만 완성. 실제 onRequestAI 구현, hasApiKey 판정,
 * report/streaming/error 상태 관리는 Phase 4의 ai-integrator가 채운다.
 *
 * 부모 (`app/page.tsx`)는:
 *  1. ApiKeyVault 컴포넌트로부터 키 존재 여부를 받아 hasApiKey로 전달
 *  2. AsyncIterable<string> 결과를 토큰 단위로 누적해 report에 setState
 *  3. streaming 플래그와 error 메시지를 함께 관리
 */
export function AIReport({
  stats,
  onRequestAI,
  hasApiKey,
  report,
  streaming,
  error,
  onOpenKeyVault,
  className,
}: AIReportProps) {
  const [intent, setIntent] = React.useState("");
  const disabled = !hasApiKey || streaming || intent.trim().length === 0;

  const submit = async () => {
    if (disabled) return;
    await onRequestAI(intent.trim());
  };

  return (
    <section
      className={cn("rounded-2xl border bg-card p-5 md:p-6", className)}
      aria-label="AI 심층 분석"
    >
      <header className="mb-4 flex items-start justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-semibold">
            <Sparkles className="size-5 text-primary" aria-hidden />
            AI 심층 분석
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            결정적 통계만으로는 보이지 않는 패턴을 자연어로 풀어내요. 본인의
            Anthropic API 키가 필요해요. 키와 대화 내용은 서버를 거치지 않고
            브라우저에서만 사용돼요.
          </p>
        </div>
      </header>

      {/* 키 미설정 — 잠금 UI */}
      {!hasApiKey && (
        <Alert className="mb-4">
          <Lock />
          <AlertTitle>AI 분석을 보려면 API 키를 설정하세요</AlertTitle>
          <AlertDescription>
            <p>
              아래 키 보관함에 본인의 Anthropic API 키를 넣어주세요. 키는 이
              브라우저(localStorage)에만 저장되고, 우리 서버나 외부로 전송되지
              않아요. 호출 비용은 본인 Anthropic 계정에 청구돼요.
            </p>
            {onOpenKeyVault && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-2"
                onClick={onOpenKeyVault}
              >
                <KeyRound aria-hidden /> API 키 설정하기
              </Button>
            )}
          </AlertDescription>
        </Alert>
      )}

      {/* 의도 입력 */}
      <div className="space-y-3">
        <label htmlFor="ai-intent" className="text-sm font-medium">
          무엇이 궁금한가요?
        </label>
        <div className="flex flex-wrap gap-1.5">
          {INTENT_PRESETS.map((p) => (
            <Button
              key={p.label}
              type="button"
              variant="outline"
              size="sm"
              disabled={!hasApiKey || streaming}
              onClick={() => setIntent(p.value)}
            >
              {p.label}
            </Button>
          ))}
        </div>
        <Textarea
          id="ai-intent"
          value={intent}
          onChange={(e) => setIntent(e.target.value)}
          placeholder="예: 이 대화에서 사람들이 가장 자주 다투는 주제는?"
          disabled={!hasApiKey || streaming}
          className="min-h-20"
        />
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            컨텍스트로 전달되는 정보: 총 {stats.metadata.totalMessages}개 메시지의
            요약 통계 (대화 원문은 전송되지 않습니다).
          </p>
          <Button type="button" onClick={submit} disabled={disabled}>
            {streaming ? (
              <>
                <Loader2 className="animate-spin" aria-hidden /> 분석 중…
              </>
            ) : (
              <>
                <Sparkles aria-hidden /> 분석 시작
              </>
            )}
          </Button>
        </div>
      </div>

      {/* 에러 */}
      {error && (
        <Alert variant="destructive" className="mt-4">
          <AlertCircle />
          <AlertTitle>분석 중 오류가 발생했어요</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {/* 결과 */}
      {report !== null && (
        <article
          className="prose prose-sm dark:prose-invert mt-5 max-w-none rounded-lg border bg-background p-4"
          aria-live="polite"
          aria-busy={streaming || undefined}
        >
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{report}</ReactMarkdown>
          {streaming && (
            <span
              className="ml-0.5 inline-block h-4 w-1 animate-pulse bg-primary align-middle"
              aria-hidden
            />
          )}
        </article>
      )}
    </section>
  );
}

export default AIReport;
