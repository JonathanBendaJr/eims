import React from 'react';

type Status = 'UP' | 'DOWN' | 'DEGRADED' | 'MAINTENANCE' | 'UNKNOWN' | string;

const STATUS_CONFIG: Record<string, { label: string; className: string; dot: string }> = {
  UP: { label: 'Online', className: 'bg-green-50 text-green-700 border-green-200', dot: 'bg-green-500' },
  DOWN: { label: 'Offline', className: 'bg-red-50 text-red-700 border-red-200', dot: 'bg-red-500' },
  DEGRADED: { label: 'Degraded', className: 'bg-orange-50 text-orange-700 border-orange-200', dot: 'bg-orange-500' },
  MAINTENANCE: { label: 'Maintenance', className: 'bg-blue-50 text-blue-700 border-blue-200', dot: 'bg-blue-500' },
  UNKNOWN: { label: 'Unknown', className: 'bg-slate-50 text-slate-600 border-slate-200', dot: 'bg-slate-400' },
  OPEN: { label: 'Open', className: 'bg-red-50 text-red-700 border-red-200', dot: 'bg-red-500' },
  ACKNOWLEDGED: { label: 'Acknowledged', className: 'bg-yellow-50 text-yellow-700 border-yellow-200', dot: 'bg-yellow-500' },
  INVESTIGATING: { label: 'Investigating', className: 'bg-orange-50 text-orange-700 border-orange-200', dot: 'bg-orange-500' },
  RESOLVED: { label: 'Resolved', className: 'bg-green-50 text-green-700 border-green-200', dot: 'bg-green-500' },
  CLOSED: { label: 'Closed', className: 'bg-slate-50 text-slate-600 border-slate-200', dot: 'bg-slate-400' },
  CRITICAL: { label: 'Critical', className: 'bg-red-100 text-red-800 border-red-300', dot: 'bg-red-600' },
  HIGH: { label: 'High', className: 'bg-orange-100 text-orange-800 border-orange-300', dot: 'bg-orange-600' },
  MEDIUM: { label: 'Medium', className: 'bg-yellow-100 text-yellow-700 border-yellow-300', dot: 'bg-yellow-500' },
  LOW: { label: 'Low', className: 'bg-green-100 text-green-700 border-green-300', dot: 'bg-green-500' },
};

interface StatusBadgeProps {
  status: Status;
  pulse?: boolean;
  size?: 'sm' | 'md';
}

export function StatusBadge({ status, pulse, size = 'md' }: StatusBadgeProps) {
  const config = STATUS_CONFIG[status] || STATUS_CONFIG.UNKNOWN;
  const textSize = size === 'sm' ? 'text-xs' : 'text-xs';
  const padding = size === 'sm' ? 'px-1.5 py-0.5' : 'px-2.5 py-1';

  return (
    <span className={`inline-flex items-center gap-1.5 ${padding} rounded-full border font-medium ${textSize} ${config.className}`}>
      <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${config.dot} ${pulse ? 'status-pulse' : ''}`} />
      {config.label}
    </span>
  );
}

export function CriticalityBadge({ value }: { value: string }) {
  const config = STATUS_CONFIG[value] || STATUS_CONFIG.UNKNOWN;
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${config.className}`}>
      {value}
    </span>
  );
}
