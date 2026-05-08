"use client";

import * as React from "react";
import { topHourSlots } from "@/lib/stats";
import type { ChatStats } from "@/lib/parser/types";
import {
  MessageSquare,
  Users,
  Calendar,
  Clock,
  Hourglass,
  Zap,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type StatsReportProps = {
  stats: ChatStats;
  className?: string;
};

const DOW_LABELS = ["일", "월", "화", "수", "목", "금", "토"] as const;

function formatDate(ts: number): string {
  if (!ts) return "-";
  const d = new Date(ts);
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, "0")}.${String(d.getDate()).padStart(2, "0")}`;
}

function formatMs(ms: number): string {
  if (!ms || ms <= 0) return "-";
  if (ms < 60_000) return `${Math.round(ms / 1000)}초`;
  if (ms < 60 * 60_000) return `${Math.round(ms / 60_000)}분`;
  return `${(ms / (60 * 60_000)).toFixed(1)}시간`;
}

function daysBetween(from: number, to: number): number {
  if (!from || !to) return 0;
  return Math.max(1, Math.round((to - from) / 86_400_000) + 1);
}

/**
 * Free 모드 결정적 리포트.
 * 통계 수치를 자연스러운 한국어 문장으로 풀어냄. AI 호출 없음.
 */
export function StatsReport({ stats, className }: StatsReportProps) {
  const meta = stats.metadata;
  const topUsers = stats.users.slice(0, 3);
  const topHours = topHourSlots(stats.hourly, 3);
  const topLatency = [...stats.responseLatency].sort(
    (a, b) => a.medianMs - b.medianMs,
  )[0];
  const days = daysBetween(meta.dateRange.from, meta.dateRange.to);
  const avgPerDay = days > 0 ? Math.round(meta.totalMessages / days) : 0;

  if (meta.totalMessages === 0) {
    return (
      <div
        className={cn(
          "rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground",
          className,
        )}
      >
        분석할 메시지가 없어요. CSV 파일을 다시 확인해주세요.
      </div>
    );
  }

  return (
    <div className={cn("space-y-6", className)}>
      {/* 핵심 수치 카드 */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat
          icon={<MessageSquare className="size-4" aria-hidden />}
          label="총 메시지"
          value={`${meta.totalMessages.toLocaleString("ko-KR")}개`}
          sub={`하루 평균 ${avgPerDay.toLocaleString("ko-KR")}개`}
        />
        <Stat
          icon={<Users className="size-4" aria-hidden />}
          label="참여자"
          value={`${meta.totalUsers}명`}
          sub={topUsers[0] ? `최다: ${topUsers[0].user}` : undefined}
        />
        <Stat
          icon={<Calendar className="size-4" aria-hidden />}
          label="분석 기간"
          value={`${days}일`}
          sub={`${formatDate(meta.dateRange.from)} ~ ${formatDate(meta.dateRange.to)}`}
        />
        <Stat
          icon={<Hourglass className="size-4" aria-hidden />}
          label="세션 수"
          value={`${stats.sessions.count}개`}
          sub={`평균 ${stats.sessions.avgDurationMin}분`}
        />
      </div>

      {/* 자연어 요약 */}
      <div className="space-y-3 rounded-xl border bg-card p-5 text-[15px] leading-relaxed">
        <h3 className="text-base font-semibold">한눈에 보는 대화 요약</h3>

        <p>
          <strong>{formatDate(meta.dateRange.from)}</strong>부터{" "}
          <strong>{formatDate(meta.dateRange.to)}</strong>까지 약{" "}
          <strong>{days}일</strong> 동안{" "}
          <strong>{meta.totalUsers}명</strong>이 총{" "}
          <strong>{meta.totalMessages.toLocaleString("ko-KR")}개</strong>의
          메시지를 주고받았어요.
        </p>

        {topUsers.length > 0 && (
          <p>
            가장 많이 메시지를 보낸 사람은{" "}
            <strong>{topUsers[0].user}</strong>님으로{" "}
            <strong>{topUsers[0].messageCount}개</strong>를 보냈고
            {topUsers[1] && (
              <>
                , 다음으로 <strong>{topUsers[1].user}</strong>(
                {topUsers[1].messageCount}개)
              </>
            )}
            {topUsers[2] && (
              <>
                , <strong>{topUsers[2].user}</strong>(
                {topUsers[2].messageCount}개)
              </>
            )}
            {topUsers.length > 0 ? " 순이에요." : "이에요."}
          </p>
        )}

        {topHours.length > 0 && (
          <p>
            <Clock className="mr-1 inline size-4 align-text-bottom" aria-hidden />
            가장 활발한 시간대는{" "}
            <strong>
              {DOW_LABELS[topHours[0].dayOfWeek]}요일 {topHours[0].hour}시
            </strong>{" "}
            ({topHours[0].count}건)
            {topHours[1] && (
              <>
                이고, 그 다음은{" "}
                <strong>
                  {DOW_LABELS[topHours[1].dayOfWeek]}요일 {topHours[1].hour}시
                </strong>
              </>
            )}
            {topHours[2] && (
              <>
                ,{" "}
                <strong>
                  {DOW_LABELS[topHours[2].dayOfWeek]}요일 {topHours[2].hour}시
                </strong>
              </>
            )}
            {topHours.length > 0 ? "이에요." : ""}
          </p>
        )}

        <p>
          <Hourglass className="mr-1 inline size-4 align-text-bottom" aria-hidden />
          하나의 대화 흐름(세션)은 평균{" "}
          <strong>{stats.sessions.avgDurationMin}분</strong> 지속되었고, 한
          세션당 평균{" "}
          <strong>{stats.sessions.avgMessagesPerSession}개</strong>의 메시지가
          오갔어요. 가장 긴 세션은{" "}
          <strong>{stats.sessions.longestSession.messageCount}개</strong>의
          메시지로 이어졌어요.
        </p>

        {topLatency && (
          <p>
            <Zap className="mr-1 inline size-4 align-text-bottom" aria-hidden />
            응답이 가장 빠른 사람은 <strong>{topLatency.user}</strong>님으로,
            메시지에 평균{" "}
            <strong>{formatMs(topLatency.medianMs)}</strong> 안에 답장했어요.
          </p>
        )}
      </div>
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {icon}
        <span>{label}</span>
      </div>
      <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p>
      {sub && (
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{sub}</p>
      )}
    </div>
  );
}

export default StatsReport;
