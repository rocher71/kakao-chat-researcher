"use client";

import * as React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Cell,
} from "recharts";
import type { UserStat } from "@/lib/parser/types";
import { cn } from "@/lib/utils";

export type UserFrequencyProps = {
  users: UserStat[];
  /** 표시할 사용자 수 (default 10) */
  topN?: number;
  className?: string;
};

const PALETTE = [
  "oklch(0.65 0.15 230)",
  "oklch(0.7 0.13 200)",
  "oklch(0.7 0.12 170)",
  "oklch(0.72 0.13 145)",
  "oklch(0.72 0.13 70)",
  "oklch(0.7 0.16 35)",
  "oklch(0.65 0.18 15)",
  "oklch(0.6 0.18 350)",
  "oklch(0.6 0.18 320)",
  "oklch(0.6 0.18 285)",
];

/**
 * 사용자별 메시지 수 막대 차트.
 */
export function UserFrequency({
  users,
  topN = 10,
  className,
}: UserFrequencyProps) {
  const data = React.useMemo(() => {
    return users.slice(0, topN).map((u) => ({
      user: u.user,
      messages: u.messageCount,
      avgLen: u.avgMessageLength,
      media: u.mediaCount,
    }));
  }, [users, topN]);

  if (data.length === 0) {
    return (
      <div
        className={cn(
          "flex h-64 items-center justify-center rounded-md border border-dashed text-sm text-muted-foreground",
          className,
        )}
      >
        사용자 데이터가 없어요
      </div>
    );
  }

  return (
    <div
      className={cn("w-full", className)}
      role="img"
      aria-label="사용자별 메시지 수 막대 차트"
    >
      <ResponsiveContainer width="100%" height={Math.max(220, data.length * 36)}>
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 8, right: 24, bottom: 8, left: 8 }}
        >
          <CartesianGrid
            strokeDasharray="3 3"
            stroke="oklch(0.92 0 0)"
            horizontal={false}
          />
          <XAxis
            type="number"
            stroke="currentColor"
            className="text-muted-foreground"
            tick={{ fontSize: 11 }}
          />
          <YAxis
            type="category"
            dataKey="user"
            width={80}
            stroke="currentColor"
            className="text-muted-foreground"
            tick={{ fontSize: 12 }}
          />
          <Tooltip
            cursor={{ fill: "oklch(0.95 0 0 / 0.5)" }}
            contentStyle={{
              borderRadius: 8,
              border: "1px solid oklch(0.92 0 0)",
              fontSize: 12,
            }}
            formatter={(value, name) => {
              if (name === "messages") return [`${value}개`, "메시지"];
              return [value, name];
            }}
            labelFormatter={(label) => `${label}님`}
          />
          <Bar dataKey="messages" radius={[0, 4, 4, 0]}>
            {data.map((_, idx) => (
              <Cell key={idx} fill={PALETTE[idx % PALETTE.length]} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export default UserFrequency;
