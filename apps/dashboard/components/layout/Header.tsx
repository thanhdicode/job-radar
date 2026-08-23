"use client";

import { LiveIndicator } from "@/components/LiveIndicator";
import { User, Bell } from "lucide-react";

interface HeaderProps {
  title?: string;
  subtitle?: string;
}

export function Header({ title, subtitle }: HeaderProps) {
  return (
    <header className="h-16 border-b border-[#1E2A47] bg-[#0B1220]/80 backdrop-blur px-8 flex items-center justify-between sticky top-0 z-10">
      <div>
        {title && <h2 className="text-lg font-bold text-white tracking-tight">{title}</h2>}
        {subtitle && <p className="text-xs text-slate-400">{subtitle}</p>}
      </div>

      <div className="flex items-center gap-4">
        <LiveIndicator />
        <div className="h-4 w-px bg-[#1E2A47]" />
        <button className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-[#131C31] transition-colors relative">
          <Bell className="w-4 h-4" />
          <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 bg-[#FF6B35] rounded-full"></span>
        </button>
        <div className="flex items-center gap-2.5 pl-2">
          <div className="w-8 h-8 rounded-full bg-[#00D4FF]/10 border border-[#00D4FF]/30 flex items-center justify-center text-[#00D4FF]">
            <User className="w-4 h-4" />
          </div>
          <span className="text-xs font-medium text-slate-300">Admin</span>
        </div>
      </div>
    </header>
  );
}
