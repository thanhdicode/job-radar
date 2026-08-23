"use client";

import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";

interface BandDistributionChartProps {
  data: { name: string; value: number; color: string }[];
}

const DEFAULT_DATA = [
  { name: "CRITICAL", value: 12, color: "#F43F5E" },
  { name: "HOT", value: 26, color: "#D97706" },
  { name: "REVIEW", value: 48, color: "#8B5CF6" },
  { name: "STORE_ONLY", value: 96, color: "#71717A" },
];

export function BandDistributionChart({ data = DEFAULT_DATA }: Partial<BandDistributionChartProps>) {
  const total = data.reduce((sum, d) => sum + d.value, 0);

  return (
    <div className="bg-bg-surface p-5 rounded-card border border-border flex flex-col h-full">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-xs font-semibold tracking-tight text-fg-primary uppercase">Priority Distribution</h3>
        <span className="text-[10px] font-mono text-fg-muted">FastScore Bands</span>
      </div>
      <div className="flex-1 min-h-[200px] relative">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              cx="50%"
              cy="50%"
              innerRadius={55}
              outerRadius={75}
              paddingAngle={3}
              dataKey="value"
              strokeWidth={0}
            >
              {data.map((entry, index) => (
                <Cell key={`cell-${index}`} fill={entry.color} opacity={0.9} />
              ))}
            </Pie>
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
          </PieChart>
        </ResponsiveContainer>
        {/* Center label */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="text-center">
            <div className="text-lg font-bold font-mono text-fg-primary tabular-nums">{total}</div>
            <div className="text-[9px] font-mono text-fg-muted uppercase">Total</div>
          </div>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 mt-4 pt-4 border-t border-border text-xs font-mono">
        {data.map((d) => (
          <div key={d.name} className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
            <span className="text-fg-secondary text-[11px]">{d.name}</span>
            <span className="font-semibold text-fg-primary ml-auto text-[11px] tabular-nums">{d.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
