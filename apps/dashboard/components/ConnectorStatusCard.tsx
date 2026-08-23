import { Badge } from './ui/Badge';

interface ConnectorStatusCardProps {
  name: string;
  type: string;
  status: "RUNNING" | "STARTING" | "STOPPED" | "ERROR";
  eventsProcessed?: number;
  lastActive?: string;
}

export function ConnectorStatusCard({
  name,
  type,
  status,
  eventsProcessed = 0,
  lastActive = "Active now"
}: ConnectorStatusCardProps) {
  const isHealthy = status === "RUNNING";
  const statusVariant = status === 'RUNNING' ? 'success' : status === 'ERROR' ? 'error' : 'neutral';

  return (
    <div className="bg-bg-surface p-4 rounded-card border border-border card-hover flex flex-col justify-between h-full">
      <div>
        <div className="flex items-center justify-between mb-1.5">
          <Badge variant={statusVariant} pulse={isHealthy}>
            {status}
          </Badge>
          <span className="text-[10px] font-mono text-fg-muted">{lastActive}</span>
        </div>
        <h4 className="font-semibold text-fg-primary text-sm tracking-tight">{name}</h4>
        <span className="text-[10px] font-mono text-fg-muted block mt-0.5">{type}</span>
      </div>

      <div className="mt-4 pt-3 border-t border-border flex items-center justify-between text-[11px] font-mono">
        <span className="text-fg-muted">INGESTED</span>
        <span className="font-bold text-fg-primary tabular-nums">{eventsProcessed.toLocaleString()}</span>
      </div>
    </div>
  );
}
