"use client";

import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from "recharts";

interface SourcePerformanceChartProps {
  data?: { source: string; leads: number }[];
}

const DEFAULT_DATA = [
  { source: "ATS", leads: 85 },
  { source: "Threads", leads: 54 },
  { source: "FB", leads: 64 },
  { source: "X", leads: 42 },
  { source: "Bluesky", leads: 28 },
  { source: "Discord", leads: 19 },
];

const BAR_COLOR = "#8B5CF6";
const BAR_HOVER_COLOR = "#7C3AED";

export function SourcePerformanceChart({ data = DEFAULT_DATA }: SourcePerformanceChartProps) {
  return (
    <div className="bg-bg-surface p-5 rounded-card border border-border flex flex-col h-full">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xs font-semibold tracking-tight text-fg-primary uppercase">Source Throughput</h3>
        <span className="text-[10px] font-mono text-fg-muted">24h Ingestion</span>
      </div>
      <div className="flex-1 min-h-[200px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
            <XAxis dataKey="source" stroke="#71717A" fontSize={10} fontFamily="monospace" tickLine={false} axisLine={false} />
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
              cursor={{ fill: "rgba(255,255,255,0.03)" }}
            />
            <Bar dataKey="leads" radius={[4, 4, 0, 0]} maxBarSize={32}>
              {data.map((_, index) => (
                <Cell key={`cell-${index}`} fill={BAR_COLOR} fillOpacity={0.8} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
