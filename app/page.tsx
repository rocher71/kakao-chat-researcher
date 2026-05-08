"use client";

import * as React from "react";
import {
  ShieldCheck,
  GitBranch,
  MessageSquareText,
  Activity,
  Users as UsersIcon,
  Clock,
  Hash,
  AlertTriangle,
  Download,
} from "lucide-react";
import { statsToMarkdown, downloadMarkdown } from "@/lib/export/markdown";
import { parseKakaoCSV } from "@/lib/parser";
import { computeAllStats } from "@/lib/stats";
import { streamAnalysis } from "@/lib/ai";
import type {
  ChatStats,
  KakaoMessage,
  ParseResult,
} from "@/lib/parser/types";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  DropZone,
  type DropZoneStatus,
} from "@/components/upload/DropZone";
import { HourlyHeatmap } from "@/components/charts/HourlyHeatmap";
import { UserFrequency } from "@/components/charts/UserFrequency";
import { Timeline } from "@/components/charts/Timeline";
import { WordCloud } from "@/components/charts/WordCloud";
import { StatsReport } from "@/components/report/StatsReport";
import { AIReport } from "@/components/report/AIReport";
import { ApiKeyVault } from "@/components/settings/ApiKeyVault";

type AnalysisState =
  | { status: "idle" }
  | { status: "running"; fileName: string }
  | {
      status: "ready";
      fileName: string;
      messages: KakaoMessage[];
      stats: ChatStats;
      warnings: string[];
      variant: ParseResult["variant"];
    }
  | { status: "error"; message: string };

export default function Home() {
  const [analysis, setAnalysis] = React.useState<AnalysisState>({
    status: "idle",
  });
  const [dzStatus, setDzStatus] = React.useState<DropZoneStatus>({
    kind: "idle",
  });

  // BYOK AI 통합 (Phase 4)
  const [hasApiKey, setHasApiKey] = React.useState(false);
  const [aiReport, setAiReport] = React.useState<string | null>(null);
  const [aiStreaming, setAiStreaming] = React.useState(false);
  const [aiError, setAiError] = React.useState<string | null>(null);
  const aiAbortRef = React.useRef<(() => void) | null>(null);

  // 언마운트 시 진행 중 스트림 정리
  React.useEffect(() => {
    return () => {
      aiAbortRef.current?.();
      aiAbortRef.current = null;
    };
  }, []);

  const onText = React.useCallback(
    async (raw: string, fileName: string) => {
      // 이전 분석의 스트림/리포트 정리
      aiAbortRef.current?.();
      aiAbortRef.current = null;
      setAiReport(null);
      setAiError(null);
      setAiStreaming(false);

      setAnalysis({ status: "running", fileName });
      setDzStatus({ kind: "parsing", fileName });

      try {
        // 메인 스레드 파싱 (Phase 3 범위). 100k 메시지 이상이면 Web Worker 도입 검토.
        const result = parseKakaoCSV(raw);
        if (result.messages.length === 0) {
          throw new Error(
            "메시지를 하나도 찾지 못했어요. 카카오톡에서 내보낸 CSV가 맞는지 확인해주세요.",
          );
        }
        const stats = computeAllStats(result.messages);
        setAnalysis({
          status: "ready",
          fileName,
          messages: result.messages,
          stats,
          warnings: result.warnings,
          variant: result.variant,
        });
        setDzStatus({ kind: "done", fileName });
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "분석 중 알 수 없는 오류가 발생했어요.";
        setAnalysis({ status: "error", message: msg });
        setDzStatus({ kind: "error", message: msg });
        throw err;
      }
    },
    [],
  );

  const onReset = React.useCallback(() => {
    aiAbortRef.current?.();
    aiAbortRef.current = null;
    setAnalysis({ status: "idle" });
    setDzStatus({ kind: "idle" });
    setAiReport(null);
    setAiError(null);
    setAiStreaming(false);
  }, []);

  const onOpenKeyVault = React.useCallback(() => {
    document
      .getElementById("api-key-vault")
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, []);

  // BYOK 스트리밍 호출. ChatStats는 ready 상태일 때만 존재하므로 여기서 가드.
  const onRequestAI = React.useCallback(
    async (intent: string) => {
      if (analysis.status !== "ready") return;

      // 이전 스트림이 있으면 취소
      aiAbortRef.current?.();
      aiAbortRef.current = null;

      setAiError(null);
      setAiReport(""); // 빈 문자열로 시작 → 결과 영역이 즉시 보이고 토큰이 채워짐
      setAiStreaming(true);

      const abort = streamAnalysis(
        analysis.stats,
        intent,
        (token) => {
          setAiReport((prev) => (prev ?? "") + token);
        },
        () => {
          setAiStreaming(false);
          aiAbortRef.current = null;
        },
        (err) => {
          setAiError(err.message);
          setAiStreaming(false);
          aiAbortRef.current = null;
        },
      );
      aiAbortRef.current = abort;
    },
    [analysis],
  );

  // 새 CSV 분석이 시작되면 이전 AI 리포트 초기화
  const onApiKeyChange = React.useCallback((next: boolean) => {
    setHasApiKey(next);
  }, []);

  return (
    <div className="flex min-h-full flex-col bg-background">
      <Header />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 md:px-6 md:py-10">
        {/* 보안 배너 */}
        <Alert className="mb-6 border-emerald-500/30 bg-emerald-500/5 text-emerald-900 dark:text-emerald-200">
          <ShieldCheck className="text-emerald-600" />
          <AlertTitle>데이터는 당신의 브라우저를 떠나지 않습니다</AlertTitle>
          <AlertDescription className="text-emerald-800/80 dark:text-emerald-200/80">
            업로드한 카카오톡 CSV는 서버로 전송되지 않고 브라우저 안에서만
            분석돼요. 페이지를 닫으면 모든 데이터가 사라집니다.
          </AlertDescription>
        </Alert>

        {/* 히어로 + 업로드 */}
        {analysis.status !== "ready" && (
          <section className="mb-8 text-center">
            <h1 className="text-3xl font-bold tracking-tight md:text-4xl">
              내 카톡 대화, 내 손으로 분석하기
            </h1>
            <p className="mx-auto mt-3 max-w-xl text-muted-foreground">
              카카오톡 PC에서 내보낸 CSV 파일을 올리면 누가 언제 얼마나
              이야기했는지, 어떤 단어를 자주 썼는지 30초 안에 보여드릴게요.
            </p>
          </section>
        )}

        <DropZone
          onText={onText}
          status={dzStatus}
          onReset={onReset}
          className={analysis.status === "ready" ? "mb-6" : "mb-10"}
        />

        {/* 결과 영역 */}
        {analysis.status === "ready" && (
          <Results
            analysis={analysis}
            hasApiKey={hasApiKey}
            aiReport={aiReport}
            aiStreaming={aiStreaming}
            aiError={aiError}
            onRequestAI={onRequestAI}
            onOpenKeyVault={onOpenKeyVault}
            onApiKeyChange={onApiKeyChange}
          />
        )}

        {analysis.status === "idle" && <UploadHints />}
      </main>

      <Footer />
    </div>
  );
}

// ──────────────────────────────────────────────────────────
// Sub-components
// ──────────────────────────────────────────────────────────

function Header() {
  return (
    <header className="border-b bg-background/80 backdrop-blur">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 md:px-6">
        <div className="flex items-center gap-2 font-semibold">
          <MessageSquareText className="size-5 text-primary" aria-hidden />
          <span>카톡 분석기</span>
          <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
            BETA
          </span>
        </div>
        <a
          href="https://github.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          aria-label="GitHub 저장소"
        >
          <GitBranch className="size-4" aria-hidden />
          <span className="hidden sm:inline">GitHub</span>
        </a>
      </div>
    </header>
  );
}

function UploadHints() {
  return (
    <section className="mt-2 grid gap-3 md:grid-cols-3">
      <Hint
        icon={<MessageSquareText className="size-4" aria-hidden />}
        title="카카오톡 PC에서 CSV 내보내기"
        body="채팅방 우측 상단 메뉴 → 대화 내보내기 → '텍스트만' 또는 '모든 메시지'를 선택하세요."
      />
      <Hint
        icon={<ShieldCheck className="size-4" aria-hidden />}
        title="100% 브라우저 안에서 처리"
        body="파일은 서버로 올라가지 않고, 분석이 끝나면 새로고침과 동시에 사라집니다."
      />
      <Hint
        icon={<Activity className="size-4" aria-hidden />}
        title="AI 심층 분석 (선택)"
        body="본인 Anthropic API 키로 직접 호출해요. 키와 대화 모두 우리 서버를 거치지 않아요."
      />
    </section>
  );
}

function Hint({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center gap-1.5 text-sm font-medium">
        {icon}
        <span>{title}</span>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">{body}</p>
    </div>
  );
}

function Results({
  analysis,
  hasApiKey,
  aiReport,
  aiStreaming,
  aiError,
  onRequestAI,
  onOpenKeyVault,
  onApiKeyChange,
}: {
  analysis: Extract<AnalysisState, { status: "ready" }>;
  hasApiKey: boolean;
  aiReport: string | null;
  aiStreaming: boolean;
  aiError: string | null;
  onRequestAI: (intent: string) => Promise<void> | void;
  onOpenKeyVault: () => void;
  onApiKeyChange: (hasKey: boolean) => void;
}) {
  const { stats, messages, warnings, variant } = analysis;

  return (
    <div className="space-y-8">
      {warnings.length > 0 && (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle>
            {warnings.length}건의 경고 (변형: {variant})
          </AlertTitle>
          <AlertDescription>
            <details>
              <summary className="cursor-pointer">
                일부 메시지를 정확히 해석하지 못했어요. 자세히 보기
              </summary>
              <ul className="mt-2 list-disc space-y-0.5 pl-4 text-xs">
                {warnings.slice(0, 8).map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
                {warnings.length > 8 && (
                  <li className="text-muted-foreground">
                    그 외 {warnings.length - 8}건
                  </li>
                )}
              </ul>
            </details>
          </AlertDescription>
        </Alert>
      )}

      {/* 결정적 리포트 */}
      <StatsReport stats={stats} />

      {/* 차트 그리드 */}
      <div className="grid gap-4 md:grid-cols-2">
        <ChartCard
          icon={<Clock className="size-4" aria-hidden />}
          title="요일·시간대별 활동"
          description="가로축은 시간(0~23시), 세로축은 요일이에요."
        >
          <HourlyHeatmap data={stats.hourly} />
        </ChartCard>

        <ChartCard
          icon={<UsersIcon className="size-4" aria-hidden />}
          title="사용자별 메시지 수"
          description="가장 많이 말한 사람부터."
        >
          <UserFrequency users={stats.users} />
        </ChartCard>

        <ChartCard
          icon={<Activity className="size-4" aria-hidden />}
          title="대화량 추이"
          description="기간에 따라 일별/주별로 자동 집계해요."
          className="md:col-span-2"
        >
          <Timeline messages={messages} />
        </ChartCard>

        <ChartCard
          icon={<Hash className="size-4" aria-hidden />}
          title="자주 쓰는 단어"
          description="사용자별로 탭을 바꿔보세요."
          className="md:col-span-2"
        >
          <WordCloud words={stats.words} />
        </ChartCard>
      </div>

      {/* AI 리포트 */}
      <AIReport
        stats={stats}
        hasApiKey={hasApiKey}
        report={aiReport}
        streaming={aiStreaming}
        error={aiError}
        onRequestAI={onRequestAI}
        onOpenKeyVault={onOpenKeyVault}
      />

      {/* MD 내보내기 */}
      <div className="flex justify-end">
        <button
          onClick={() => {
            const md = statsToMarkdown(stats, aiReport ?? undefined);
            downloadMarkdown(md);
          }}
          className="inline-flex items-center gap-2 rounded-lg border bg-card px-4 py-2 text-sm font-medium hover:bg-muted transition-colors"
        >
          <Download className="size-4" aria-hidden />
          마크다운으로 내보내기
        </button>
      </div>

      {/* 키 보관함 */}
      <ApiKeyVault onKeyChange={onApiKeyChange} />
    </div>
  );
}

function ChartCard({
  icon,
  title,
  description,
  children,
  className,
}: {
  icon: React.ReactNode;
  title: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={
        "rounded-2xl border bg-card p-4 md:p-5 " + (className ?? "")
      }
      aria-label={title}
    >
      <header className="mb-3">
        <h3 className="flex items-center gap-1.5 text-sm font-semibold">
          {icon}
          {title}
        </h3>
        {description && (
          <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
        )}
      </header>
      {children}
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t py-6 text-center text-xs text-muted-foreground">
      <p>
        카톡 분석기 — 모든 분석은 당신의 브라우저 안에서만 이뤄집니다.{" "}
        <a
          href="https://www.kakaocorp.com/"
          target="_blank"
          rel="noopener noreferrer"
          className="underline underline-offset-2"
        >
          카카오
        </a>
        와 무관한 비공식 도구입니다.
      </p>
    </footer>
  );
}
