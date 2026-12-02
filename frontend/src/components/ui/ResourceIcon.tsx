import React from 'react';
import { Database, Globe, Wifi, Cloud, Phone, KeyRound, Box, HardDrive } from 'lucide-react';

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
  | 'CLOUD'
  | 'VPN'
  | string;

// ── Custom SVG icons ──────────────────────────────────────────────────────────

function PhysicalServerSvg({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
         stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
         strokeLinejoin="round" className={className}>
      <rect x="2" y="3" width="20" height="5" rx="1"/>
      <rect x="2" y="10" width="20" height="5" rx="1"/>
      <rect x="2" y="17" width="20" height="4" rx="1"/>
      <line x1="4" y1="5.5" x2="14" y2="5.5" strokeWidth="1"/>
      <line x1="4" y1="12.5" x2="14" y2="12.5" strokeWidth="1"/>
      <circle cx="19" cy="5.5" r="1" fill="currentColor" stroke="none"/>
      <circle cx="19" cy="12.5" r="1" fill="currentColor" stroke="none"/>
    </svg>
  );
}

function VirtualServerSvg({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
         stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
         strokeLinejoin="round" className={className}>
      {/* back VM */}
      <rect x="6" y="11" width="14" height="9" rx="1"/>
      {/* mid VM */}
      <rect x="3" y="7" width="14" height="9" rx="1"/>
      {/* front VM */}
      <rect x="2" y="3" width="13" height="8" rx="1"/>
      <line x1="4" y1="6" x2="10" y2="6" strokeWidth="1"/>
    </svg>
  );
}

function FirewallSvg({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
         stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
         strokeLinejoin="round" className={className}>
      <path d="M12 2L3 6.5V12c0 5 3.8 8.8 9 10.3C18.2 20.8 22 17 22 12V6.5L12 2z"/>
      <line x1="7" y1="9" x2="17" y2="9"/>
      <line x1="7" y1="12.5" x2="17" y2="12.5"/>
      <line x1="7" y1="16" x2="17" y2="16"/>
    </svg>
  );
}

function RouterSvg({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
         stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
         strokeLinejoin="round" className={className}>
      {/* chassis */}
      <rect x="2" y="13" width="20" height="7" rx="1.5"/>
      {/* uplink cables */}
      <line x1="7"  y1="13" x2="5"  y2="8"/>
      <line x1="12" y1="13" x2="12" y2="7"/>
      <line x1="17" y1="13" x2="19" y2="8"/>
      {/* uplink endpoints */}
      <circle cx="5"  cy="7"  r="1.5" fill="currentColor" stroke="none"/>
      <circle cx="12" cy="6"  r="1.5" fill="currentColor" stroke="none"/>
      <circle cx="19" cy="7"  r="1.5" fill="currentColor" stroke="none"/>
      {/* front ports */}
      <circle cx="6"  cy="16.5" r="0.9" fill="currentColor" stroke="none"/>
      <circle cx="10" cy="16.5" r="0.9" fill="currentColor" stroke="none"/>
      <circle cx="14" cy="16.5" r="0.9" fill="currentColor" stroke="none"/>
      <circle cx="18" cy="16.5" r="0.9" fill="currentColor" stroke="none"/>
    </svg>
  );
}

function SwitchSvg({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
         stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
         strokeLinejoin="round" className={className}>
      {/* chassis - wide flat box */}
      <rect x="1" y="7" width="22" height="10" rx="1.5"/>
      {/* port array */}
      <rect x="3"   y="10" width="2.2" height="4" rx="0.4" fill="currentColor" stroke="none"/>
      <rect x="6.5" y="10" width="2.2" height="4" rx="0.4" fill="currentColor" stroke="none"/>
      <rect x="10"  y="10" width="2.2" height="4" rx="0.4" fill="currentColor" stroke="none"/>
      <rect x="13.5" y="10" width="2.2" height="4" rx="0.4" fill="currentColor" stroke="none"/>
      {/* uplink / SFP ports (narrower, different) */}
      <rect x="17.5" y="10" width="1.5" height="4" rx="0.3" fill="none" strokeWidth="1.2"/>
      <rect x="20"   y="10" width="1.5" height="4" rx="0.3" fill="none" strokeWidth="1.2"/>
    </svg>
  );
}

function NetworkDeviceSvg({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
         stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
         strokeLinejoin="round" className={className}>
      {/* patch panel / generic appliance box */}
      <rect x="2" y="6" width="20" height="12" rx="1.5"/>
      {/* RJ45 port grid */}
      <rect x="4"  y="9" width="3" height="3" rx="0.5" strokeWidth="1.2"/>
      <rect x="9"  y="9" width="3" height="3" rx="0.5" strokeWidth="1.2"/>
      <rect x="14" y="9" width="3" height="3" rx="0.5" strokeWidth="1.2"/>
      <line x1="4" y1="14" x2="6"  y2="14"/>
      <line x1="9" y1="14" x2="11" y2="14"/>
      <line x1="14" y1="14" x2="16" y2="14"/>
      <circle cx="20" cy="12" r="1" fill="currentColor" stroke="none"/>
    </svg>
  );
}

function WirelessControllerSvg({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
         stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
         strokeLinejoin="round" className={className}>
      {/* controller box */}
      <rect x="6" y="14" width="12" height="6" rx="1.5"/>
      {/* wifi waves */}
      <path d="M5 10.5a9.5 9.5 0 0 1 14 0"/>
      <path d="M8 13a5.5 5.5 0 0 1 8 0"/>
      {/* center dot */}
      <circle cx="12" cy="17" r="1.2" fill="currentColor" stroke="none"/>
      {/* antenna */}
      <line x1="9"  y1="14" x2="8"  y2="11"/>
      <line x1="15" y1="14" x2="16" y2="11"/>
    </svg>
  );
}

function PabxSvg({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
         stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
         strokeLinejoin="round" className={className}>
      {/* PBX chassis */}
      <rect x="3" y="4" width="18" height="16" rx="2"/>
      {/* keypad dots */}
      <circle cx="9"  cy="9"  r="1" fill="currentColor" stroke="none"/>
      <circle cx="12" cy="9"  r="1" fill="currentColor" stroke="none"/>
      <circle cx="15" cy="9"  r="1" fill="currentColor" stroke="none"/>
      <circle cx="9"  cy="12" r="1" fill="currentColor" stroke="none"/>
      <circle cx="12" cy="12" r="1" fill="currentColor" stroke="none"/>
      <circle cx="15" cy="12" r="1" fill="currentColor" stroke="none"/>
      {/* handset indicator */}
      <path d="M7 16 Q9 14 11 16" strokeWidth="1.2"/>
    </svg>
  );
}

function VpnSvg({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none"
         stroke="currentColor" strokeWidth="1.5" strokeLinecap="round"
         strokeLinejoin="round" className={className}>
      {/* tunnel outer */}
      <path d="M3 12 Q3 5 12 5 Q21 5 21 12 Q21 19 12 19 Q3 19 3 12z"/>
      {/* encrypted key symbol */}
      <circle cx="10" cy="12" r="2.5"/>
      <line x1="12.5" y1="12" x2="17" y2="12"/>
      <line x1="15"   y1="12" x2="15" y2="10.5"/>
      <line x1="17"   y1="12" x2="17" y2="10.5"/>
    </svg>
  );
}

// ── Icon definitions ──────────────────────────────────────────────────────────

type SvgIconType = React.ComponentType<{ size?: number; className?: string }>;

interface IconDef {
  icon: SvgIconType;
  color: string;
  label: string;
}

const ICON_MAP: Record<string, IconDef> = {
  // ── Main resource categories ───────────────────────────────────────────────
  DATABASE:            { icon: Database,              color: 'text-blue-500',    label: 'Database' },
  WEB_SERVICE:         { icon: Globe,                 color: 'text-emerald-500', label: 'Web / API' },
  NETWORK_DEVICE:      { icon: NetworkDeviceSvg,       color: 'text-indigo-400',  label: 'Network Device' },

  // ── Network device sub-types ───────────────────────────────────────────────
  FIREWALL:            { icon: FirewallSvg,            color: 'text-red-500',     label: 'Firewall' },
  ROUTER:              { icon: RouterSvg,              color: 'text-orange-500',  label: 'Router' },
  SWITCH:              { icon: SwitchSvg,              color: 'text-cyan-500',    label: 'Switch' },
  POE_SWITCH:          { icon: SwitchSvg,              color: 'text-teal-500',    label: 'PoE Switch' },
  PHYSICAL_SERVER:     { icon: PhysicalServerSvg,      color: 'text-slate-400',   label: 'Physical Server' },
  VIRTUAL_SERVER:      { icon: VirtualServerSvg,       color: 'text-violet-500',  label: 'Virtual Server' },
  WIRELESS_CONTROLLER: { icon: WirelessControllerSvg,  color: 'text-sky-500',     label: 'Wireless Controller' },
  PABX:                { icon: PabxSvg,                color: 'text-pink-500',    label: 'PABx / PBX' },
  CLOUD:               { icon: Cloud,                  color: 'text-blue-400',    label: 'Cloud Service' },
  VPN:                 { icon: VpnSvg,                 color: 'text-amber-500',   label: 'VPN' },
  GENERIC:             { icon: NetworkDeviceSvg,       color: 'text-indigo-400',  label: 'Network Device' },

  // ── Database sub-types ─────────────────────────────────────────────────────
  MSSQL:               { icon: Database,              color: 'text-blue-600',    label: 'MS SQL Server' },
  MYSQL:               { icon: Database,              color: 'text-orange-500',  label: 'MySQL' },
  POSTGRESQL:          { icon: Database,              color: 'text-indigo-500',  label: 'PostgreSQL' },
  ORACLE:              { icon: Database,              color: 'text-orange-600',  label: 'Oracle DB' },

  // ── Web service sub-types ──────────────────────────────────────────────────
  REST_API:            { icon: Globe,                 color: 'text-emerald-500', label: 'REST API' },
  WEB_APPLICATION:     { icon: Globe,                 color: 'text-green-500',   label: 'Web Application' },
  SOAP_API:            { icon: Globe,                 color: 'text-teal-500',    label: 'SOAP Web Service' },
  API_GATEWAY:         { icon: Globe,                 color: 'text-cyan-600',    label: 'API Gateway' },
};

const FALLBACK: IconDef = { icon: Box, color: 'text-slate-400', label: 'Resource' };

export function getResourceIconDef(type: ResourceType): IconDef {
  return ICON_MAP[type?.toUpperCase?.()] ?? FALLBACK;
}

export function getResourceLabel(type: ResourceType): string {
  return getResourceIconDef(type).label;
}

// ── Effective-type helpers (use sub-type when available) ──────────────────────

interface ResourceWithSubType {
  resourceType: string;
  networkConfig?: { deviceType?: string | null } | null;
  databaseConfig?: { dbType?: string | null } | null;
  serviceConfig?: { serviceType?: string | null } | null;
}

/** Returns the most specific type key to use for icon + label lookup. */
export function getEffectiveType(r: ResourceWithSubType): string {
  if (r.resourceType === 'NETWORK_DEVICE') {
    const dt = r.networkConfig?.deviceType;
    if (dt && dt !== 'GENERIC') return dt.toUpperCase();
  }
  if (r.resourceType === 'DATABASE') {
    const db = r.databaseConfig?.dbType;
    if (db) return db.toUpperCase();
  }
  if (r.resourceType === 'WEB_SERVICE') {
    const st = r.serviceConfig?.serviceType;
    if (st && st !== 'WEB_SERVICE') return st.toUpperCase();
  }
  return r.resourceType;
}

/** Returns the specific sub-type label (e.g. "MS SQL Server", "Firewall"). */
export function getEffectiveLabel(r: ResourceWithSubType): string {
  return getResourceIconDef(getEffectiveType(r)).label;
}

// ── Components ────────────────────────────────────────────────────────────────

interface ResourceIconProps {
  type: ResourceType;
  size?: number;
  className?: string;
  colored?: boolean;
}

export function ResourceIcon({ type, size = 18, className = '', colored = true }: ResourceIconProps) {
  const def = getResourceIconDef(type);
  const Icon = def.icon as React.ComponentType<{ size?: number; className?: string }>;
  return <Icon size={size} className={`${colored ? def.color : ''} ${className}`.trim()} />;
}

/** Icon that uses the most specific sub-type available. */
export function EffectiveResourceIcon({
  resource, size = 18, className = '', colored = true,
}: {
  resource: ResourceWithSubType;
  size?: number;
  className?: string;
  colored?: boolean;
}) {
  return <ResourceIcon type={getEffectiveType(resource) as ResourceType} size={size} className={className} colored={colored} />;
}
