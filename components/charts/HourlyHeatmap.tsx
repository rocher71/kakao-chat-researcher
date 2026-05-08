"use client";

import * as React from "react";
import type { HourlyHeatmap as HourlyHeatmapData } from "@/lib/parser/types";
import { cn } from "@/lib/utils";

const DOW_LABELS = ["일", "월", "화", "수", "목", "금", "토"] as const;
const HOURS = Array.from({ length: 24 }, (_, i) => i);

export type HourlyHeatmapProps = {
  data: HourlyHeatmapData;
  className?: string;
};

/**
 * 24×7 히트맵. Recharts 대신 CSS grid로 그려서 한국어 라벨을 깔끔하게 처리.
 * 색 강도는 max 대비 비율로 계산.
 */
export function HourlyHeatmap({ data, className }: HourlyHeatmapProps) {
  const max = React.useMemo(() => {
    let m = 0;
    for (const row of data) {
      for (const v of row) if (v > m) m = v;
    }
    return m;
  }, [data]);

  const total = React.useMemo(() => {
    let t = 0;
    for (const row of data) for (const v of row) t += v;
    return t;
  }, [data]);

  if (total === 0) {
    return (
      <EmptyState
        text="시간대별 데이터가 부족해요"
        className={className}
      />
    );
  }

  return (
    <div
      className={cn("w-full", className)}
      role="img"
      aria-label="요일별 시간대 메시지 빈도 히트맵"
    >
      {/* hour column headers (0, 3, 6, 9, 12, 15, 18, 21만 표시) */}
      <div className="mb-1 flex pl-8 text-[10px] text-muted-foreground">
        {HOURS.map((h) => (
          <div
            key={h}
            className="flex-1 text-center"
            aria-hidden
          >
            {h % 3 === 0 ? `${h}` : ""}
          </div>
        ))}
      </div>

      {/* rows */}
      <div className="space-y-0.5">
        {data.map((row, dow) => (
          <div key={dow} className="flex items-center gap-1">
            <div className="w-7 text-xs text-muted-foreground tabular-nums">
              {DOW_LABELS[dow]}
            </div>
            <div className="flex flex-1 gap-0.5">
              {row.map((count, hour) => {
                const intensity = max === 0 ? 0 : count / max;
                return (
                  <Cell
                    key={hour}
                    intensity={intensity}
                    count={count}
                    label={`${DOW_LABELS[dow]}요일 ${hour}시 ${count}건`}
                  />
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* legend */}
      <div className="mt-3 flex items-center justify-end gap-2 text-xs text-muted-foreground">
        <span>적음</span>
        <div className="flex gap-0.5" aria-hidden>
          {[0.05, 0.25, 0.5, 0.75, 1].map((i) => (
            <div
              key={i}
              className="size-3 rounded-[2px]"
              style={{
                backgroundColor: `oklch(0.55 0.15 230 / ${i})`,
              }}
            />
          ))}
        </div>
        <span>많음</span>
      </div>
    </div>
  );
}

function Cell({
  intensity,
  count,
  label,
}: {
  intensity: number;
  count: number;
  label: string;
}) {
  // intensity 0이면 매우 옅은 배경, 아니면 oklch alpha 기반
  const bg =
    count === 0
      ? "oklch(0.94 0 0 / 1)"
      : `oklch(0.55 0.15 230 / ${Math.max(0.1, intensity)})`;
  return (
    <div
      className="aspect-square min-h-3 flex-1 rounded-[2px] dark:bg-muted/40"
      style={{ backgroundColor: bg }}
      title={label}
      aria-label={label}
    />
  );
}

function EmptyState({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex h-32 items-center justify-center rounded-md border border-dashed text-sm text-muted-foreground",
        className,
      )}
    >
      {text}
    </div>
  );
}

export default HourlyHeatmap;
