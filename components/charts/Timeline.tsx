"use client";

import * as React from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { KakaoMessage } from "@/lib/parser/types";
import { cn } from "@/lib/utils";

export type TimelineProps = {
  messages: KakaoMessage[];
  /** 'daily' | 'weekly' (default: 메시지 수에 따라 자동) */
  granularity?: "daily" | "weekly" | "auto";
  className?: string;
};

type Point = { ts: number; label: string; count: number };

function startOfDayUTC(ts: number): number {
  const d = new Date(ts);
  return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
}

function startOfWeekUTC(ts: number): number {
  // 일요일 시작 (JS Date.getDay 0=일)
  const d = new Date(ts);
  const day = d.getDay();
  const sun = new Date(d.getFullYear(), d.getMonth(), d.getDate() - day);
  return Date.UTC(sun.getFullYear(), sun.getMonth(), sun.getDate());
}

function formatLabel(ts: number, granularity: "daily" | "weekly"): string {
  const d = new Date(ts);
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  if (granularity === "weekly") return `${m}/${dd} 주`;
  return `${m}/${dd}`;
}

function aggregate(
  messages: KakaoMessage[],
  granularity: "daily" | "weekly",
): Point[] {
  const eligible = messages.filter((m) => m.type !== "system");
  if (eligible.length === 0) return [];

  const bucketStart = granularity === "weekly" ? startOfWeekUTC : startOfDayUTC;
  const map = new Map<number, number>();
  let minTs = Infinity;
  let maxTs = -Infinity;
  for (const m of eligible) {
    const k = bucketStart(m.ts);
    map.set(k, (map.get(k) ?? 0) + 1);
    if (k < minTs) minTs = k;
    if (k > maxTs) maxTs = k;
  }

  // 빈 구간 채워서 정렬된 시계열로
  const stepMs = granularity === "weekly" ? 7 * 86_400_000 : 86_400_000;
  const points: Point[] = [];
  for (let t = minTs; t <= maxTs; t += stepMs) {
    points.push({
      ts: t,
      label: formatLabel(t, granularity),
      count: map.get(t) ?? 0,
    });
  }
  return points;
}

/**
 * 일별 또는 주별 메시지 빈도 차트.
 * messages 수에 따라 자동으로 granularity 선택 (90일 넘으면 weekly).
 */
export function Timeline({
  messages,
  granularity = "auto",
  className,
}: TimelineProps) {
  const resolvedGranularity = React.useMemo<"daily" | "weekly">(() => {
    if (granularity !== "auto") return granularity;
    const eligible = messages.filter((m) => m.type !== "system");
    if (eligible.length === 0) return "daily";
    let min = Infinity;
    let max = -Infinity;
    for (const m of eligible) {
      if (m.ts < min) min = m.ts;
      if (m.ts > max) max = m.ts;
    }
    const days = (max - min) / 86_400_000;
    return days > 90 ? "weekly" : "daily";
  }, [messages, granularity]);

  const data = React.useMemo(
    () => aggregate(messages, resolvedGranularity),
    [messages, resolvedGranularity],
  );

  if (data.length === 0) {
    return (
      <div
        className={cn(
          "flex h-64 items-center justify-center rounded-md border border-dashed text-sm text-muted-foreground",
          className,
        )}
      >
        시계열 데이터가 부족해요
      </div>
    );
  }

  return (
    <div
      className={cn("w-full", className)}
      role="img"
      aria-label={`${resolvedGranularity === "weekly" ? "주별" : "일별"} 메시지 빈도 차트`}
    >
      <ResponsiveContainer width="100%" height={240}>
        <AreaChart
          data={data}
          margin={{ top: 8, right: 16, bottom: 8, left: 0 }}
        >
          <defs>
            <linearGradient id="timeline-grad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="oklch(0.65 0.15 230)" stopOpacity={0.5} />
              <stop offset="100%" stopColor="oklch(0.65 0.15 230)" stopOpacity={0.02} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="oklch(0.92 0 0)" />
          <XAxis
            dataKey="label"
            stroke="currentColor"
            className="text-muted-foreground"
            tick={{ fontSize: 11 }}
            interval="preserveStartEnd"
            minTickGap={24}
          />
          <YAxis
            stroke="currentColor"
            className="text-muted-foreground"
            tick={{ fontSize: 11 }}
            allowDecimals={false}
            width={36}
          />
          <Tooltip
            contentStyle={{
              borderRadius: 8,
              border: "1px solid oklch(0.92 0 0)",
              fontSize: 12,
            }}
            formatter={(value) => [`${value}개`, "메시지"]}
            labelFormatter={(label) => label}
          />
          <Area
            type="monotone"
            dataKey="count"
            stroke="oklch(0.55 0.18 230)"
            strokeWidth={2}
            fill="url(#timeline-grad)"
          />
        </AreaChart>
      </ResponsiveContainer>
      <p className="mt-1 text-right text-xs text-muted-foreground">
        {resolvedGranularity === "weekly" ? "주별" : "일별"} 집계
      </p>
    </div>
  );
}

export default Timeline;
