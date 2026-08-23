"use client";

import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, Area, AreaChart, ReferenceLine } from "recharts";

interface LatencyTrendChartProps {
  data?: { time: string; p50: number; p95: number }[];
}

const DEFAULT_DATA = [
  { time: "00:00", p50: 84, p95: 310 },
  { time: "04:00", p50: 92, p95: 290 },
  { time: "08:00", p50: 110, p95: 380 },
  { time: "12:00", p50: 105, p95: 340 },
  { time: "16:00", p50: 125, p95: 420 },
  { time: "20:00", p50: 88, p95: 310 },
];

export function LatencyTrendChart({ data = DEFAULT_DATA }: LatencyTrendChartProps) {
  return (
    <div className="bg-bg-surface p-5 rounded-card border border-border flex flex-col h-full">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="text-xs font-semibold tracking-tight text-fg-primary uppercase">Internal Alert Latency</h3>
          <p className="text-[10px] font-mono text-fg-muted mt-0.5">SLO Target: P50 ≤ 250ms · P95 ≤ 750ms</p>
        </div>
        <div className="flex gap-3 text-[10px] font-mono">
          <span className="flex items-center gap-1.5 text-fg-primary">
            <span className="w-1.5 h-1.5 rounded-full bg-accent"></span> P50
          </span>
          <span className="flex items-center gap-1.5 text-fg-secondary">
            <span className="w-1.5 h-1.5 rounded-full bg-fg-muted"></span> P95
          </span>
        </div>
      </div>
      <div className="flex-1 min-h-[200px]">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <defs>
              <linearGradient id="p50Gradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#8B5CF6" stopOpacity={0.2} />
                <stop offset="100%" stopColor="#8B5CF6" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="p95Gradient" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#71717A" stopOpacity={0.1} />
                <stop offset="100%" stopColor="#71717A" stopOpacity={0} />
              </linearGradient>
            </defs>
            <XAxis dataKey="time" stroke="#71717A" fontSize={10} fontFamily="monospace" tickLine={false} axisLine={false} />
            <YAxis stroke="#71717A" fontSize={10} fontFamily="monospace" tickLine={false} axisLine={false} />
            <Tooltip
              contentStyle={{
                backgroundColor: "#16161A",
                borderColor: "rgba(255,255,255,0.08)",
                borderRadius: "8px",
                fontSize: "11px",
                fontFamily: "monospace",
                boxShadow: "0 4px 12px rgba(0,0,0,0.3)",
              }}
              itemStyle={{ color: "#F4F4F5" }}
            />
            <ReferenceLine y={250} stroke="#8B5CF6" strokeDasharray="3 3" strokeOpacity={0.4} label={{ value: "P50 SLO", position: "right", fill: "#8B5CF6", fontSize: 9 }} />
            <Area type="monotone" dataKey="p50" stroke="#8B5CF6" strokeWidth={1.5} fill="url(#p50Gradient)" dot={false} />
            <Area type="monotone" dataKey="p95" stroke="#71717A" strokeWidth={1.5} strokeDasharray="3 3" fill="url(#p95Gradient)" dot={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
