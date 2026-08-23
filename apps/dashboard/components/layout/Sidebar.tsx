"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { 
  Radar, 
  LayoutDashboard, 
  LineChart, 
  Target, 
  Radio, 
  Network, 
  Settings 
} from "lucide-react";
import { clsx } from "clsx";

const NAV_ITEMS = [
  { href: "/overview", label: "Overview", icon: LayoutDashboard },
  { href: "/analytics", label: "Analytics", icon: LineChart },
  { href: "/leads", label: "Leads", icon: Target },
  { href: "/sources", label: "Sources", icon: Radio },
  { href: "/connectors", label: "Connectors", icon: Network },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="w-64 border-r border-[#1E2A47] bg-[#0B1220] flex flex-col h-screen sticky top-0">
      <div className="h-16 flex items-center px-6 gap-3 border-b border-[#1E2A47]">
        <div className="bg-[#00D4FF]/10 p-2 rounded-lg text-[#00D4FF]">
          <Radar className="w-6 h-6 animate-pulse" />
        </div>
        <div>
          <h1 className="font-bold text-lg leading-none tracking-wider text-white">JobRadar</h1>
          <span className="text-[10px] text-[#00D4FF] tracking-widest uppercase font-semibold">Intelligence</span>
        </div>
      </div>

      <nav className="flex-1 px-4 py-6 space-y-1.5 overflow-y-auto">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href || pathname?.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={clsx(
                "flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors",
                isActive 
                  ? "bg-[#00D4FF]/10 text-[#00D4FF] border border-[#00D4FF]/20" 
                  : "text-slate-400 hover:text-slate-200 hover:bg-[#131C31]"
              )}
            >
              <Icon className={clsx("w-4 h-4", isActive ? "text-[#00D4FF]" : "text-slate-400")} />
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="p-4 border-t border-[#1E2A47]">
        <div className="bg-[#131C31] rounded-lg p-3 border border-[#1E2A47]">
          <div className="flex items-center gap-2 mb-1">
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#00E676] opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#00E676]"></span>
            </span>
            <span className="text-xs font-semibold text-slate-300">Radar Active</span>
          </div>
          <p className="text-[11px] text-slate-500">Latency SLO &lt; 250ms</p>
        </div>
      </div>
    </aside>
  );
}
