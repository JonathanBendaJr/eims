import React from 'react';
import {
  Database, Globe, Server, Network, Shield, Wifi,
  Router, HardDrive, Monitor, Cpu, Box, Radio,
  PhoneCall, Cloud, Lock,
} from 'lucide-react';

export type ResourceType =
  | 'DATABASE'
  | 'WEB_SERVICE'
  | 'NETWORK_DEVICE'
  | 'PHYSICAL_SERVER'
  | 'VIRTUAL_SERVER'
  | 'FIREWALL'
  | 'SWITCH'
  | 'ROUTER'
  | 'WIRELESS_CONTROLLER'
  | 'PABX'
  | string;

interface IconDef {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  color: string;        // Tailwind text color class
  label: string;
}

const ICON_MAP: Record<string, IconDef> = {
  DATABASE:            { icon: Database,  color: 'text-blue-500',    label: 'Database' },
  WEB_SERVICE:         { icon: Globe,     color: 'text-emerald-500', label: 'Web / API' },
  PHYSICAL_SERVER:     { icon: Server,    color: 'text-slate-500',   label: 'Physical Server' },
  VIRTUAL_SERVER:      { icon: Monitor,   color: 'text-violet-500',  label: 'Virtual Server' },
  FIREWALL:            { icon: Shield,    color: 'text-red-500',     label: 'Firewall' },
  ROUTER:              { icon: Router,    color: 'text-orange-500',  label: 'Router' },
  SWITCH:              { icon: Network,   color: 'text-cyan-500',    label: 'Switch' },
  NETWORK_DEVICE:      { icon: HardDrive, color: 'text-indigo-500',  label: 'Network Device' },
  WIRELESS_CONTROLLER: { icon: Wifi,      color: 'text-sky-500',     label: 'Wireless Controller' },
  PABX:                { icon: PhoneCall, color: 'text-pink-500',    label: 'PABx / PBX' },
  CLOUD:               { icon: Cloud,     color: 'text-blue-400',    label: 'Cloud Service' },
  VPN:                 { icon: Lock,      color: 'text-amber-500',   label: 'VPN' },
};

const FALLBACK: IconDef = { icon: Box, color: 'text-slate-400', label: 'Resource' };

export function getResourceIconDef(type: ResourceType): IconDef {
  return ICON_MAP[type?.toUpperCase?.()] ?? FALLBACK;
}

export function getResourceLabel(type: ResourceType): string {
  return getResourceIconDef(type).label;
}

interface ResourceIconProps {
  type: ResourceType;
  size?: number;
  className?: string;
  /** If true, applies the type's colour; if false, inherits current colour */
  colored?: boolean;
}

export function ResourceIcon({ type, size = 18, className = '', colored = true }: ResourceIconProps) {
  const def = getResourceIconDef(type);
  const Icon = def.icon;
  return <Icon size={size} className={`${colored ? def.color : ''} ${className}`.trim()} />;
}
