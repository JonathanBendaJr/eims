import React, { useEffect, useState, useRef, useCallback } from 'react';
import { io } from 'socket.io-client';
import { publicDisplayApi } from '../lib/api';
import { format } from 'date-fns';
import {
  AlertTriangle, CheckCircle2, XCircle, Activity, Clock, Maximize2,
  TrendingUp, AlertCircle, Minimize2, RefreshCw, Filter, ChevronDown,
} from 'lucide-react';
import { ResourceIcon, EffectiveResourceIcon, getResourceLabel, getEffectiveLabel } from '../components/ui/ResourceIcon';
import type { ResourceType } from '../components/ui/ResourceIcon';

// ── constants ──────────────────────────────────────────────────────────────
const PAGE_INTERVAL_MS = 12000;
const REFRESH_INTERVAL_MS = 20000;
const MIN_CARD_W = 170; // px — card shrinks below this feels cramped
const MIN_CARD_H = 108; // px
const GRID_GAP   = 12;  // px — matches gap-3

// ── helpers ────────────────────────────────────────────────────────────────
function useClock() {
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function statusColors(status: string) {
  switch (status) {
    case 'UP':       return { bg: 'bg-emerald-500/15', border: 'border-emerald-500/40', text: 'text-emerald-400', dot: 'bg-emerald-400', pulse: false };
    case 'DOWN':     return { bg: 'bg-red-500/15',     border: 'border-red-500/50',     text: 'text-red-400',     dot: 'bg-red-400',     pulse: true  };
    case 'DEGRADED': return { bg: 'bg-amber-500/15',   border: 'border-amber-500/40',   text: 'text-amber-400',   dot: 'bg-amber-400',   pulse: true  };
    default:         return { bg: 'bg-slate-700/40',   border: 'border-slate-600/40',   text: 'text-slate-400',   dot: 'bg-slate-500',   pulse: false };
  }
}

function statusLabel(status: string) {
  if (status === 'UP') return 'ONLINE';
  if (status === 'DOWN') return 'OFFLINE';
  if (status === 'DEGRADED') return 'DEGRADED';
  return status || 'UNKNOWN';
}

const ALL_STATUSES = ['UP', 'DOWN', 'DEGRADED', 'UNKNOWN'];
const ALL_TYPES = [
  'DATABASE','WEB_SERVICE','PHYSICAL_SERVER','VIRTUAL_SERVER',
  'FIREWALL','ROUTER','SWITCH','NETWORK_DEVICE','WIRELESS_CONTROLLER','PABX',
];

function incidentSeverityColor(severity: string) {
  if (severity === 'CRITICAL') return 'text-red-400 bg-red-500/20 border-red-500/40';
  if (severity === 'HIGH')     return 'text-orange-400 bg-orange-500/20 border-orange-500/40';
  if (severity === 'MEDIUM')   return 'text-amber-400 bg-amber-500/20 border-amber-500/40';
  return 'text-blue-400 bg-blue-500/20 border-blue-500/40';
}

// ── card size tier based on how many cards fit per page ───────────────────
function cardTier(count: number) {
  if (count <= 6)  return { p: 'p-4',   nameSize: 'text-sm',  metaSize: 'text-xs', iconSize: 20, dotSize: 'w-3 h-3' };
  if (count <= 12) return { p: 'p-3.5', nameSize: 'text-sm',  metaSize: 'text-xs', iconSize: 18, dotSize: 'w-2.5 h-2.5' };
  if (count <= 24) return { p: 'p-3',   nameSize: 'text-xs',  metaSize: 'text-[11px]', iconSize: 15, dotSize: 'w-2 h-2' };
  return               { p: 'p-2',   nameSize: 'text-[11px]', metaSize: 'text-[10px]', iconSize: 13, dotSize: 'w-1.5 h-1.5' };
}

// ── main component ─────────────────────────────────────────────────────────
export function WallDisplayPage() {
  const now = useClock();
  const [resources, setResources] = useState<any[]>([]);
  const [incidents, setIncidents] = useState<any[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [page, setPage] = useState(0);
  const [lastUpdate, setLastUpdate] = useState(new Date());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [gridCols, setGridCols] = useState(4);
  const [cardsPerPage, setCardsPerPage] = useState(12);
  const [filterStatus, setFilterStatus] = useState<string[]>([]);
  const [filterType, setFilterType] = useState<string[]>([]);
  const [showFilters, setShowFilters] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(320);
  const isDraggingRef = useRef(false);
  const dragStartXRef = useRef(0);
  const dragStartWidthRef = useRef(320);
  const pageTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);

  const handleDragStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    isDraggingRef.current = true;
    dragStartXRef.current = e.clientX;
    dragStartWidthRef.current = sidebarWidth;
    const onMove = (ev: MouseEvent) => {
      if (!isDraggingRef.current) return;
      const delta = dragStartXRef.current - ev.clientX;
      setSidebarWidth(Math.max(220, Math.min(600, dragStartWidthRef.current + delta)));
    };
    const onUp = () => {
      isDraggingRef.current = false;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  }, [sidebarWidth]);

  const filteredResources = resources.filter((r) => {
    if (filterStatus.length && !filterStatus.includes(r.currentStatus)) return false;
    if (filterType.length && !filterType.includes(r.resourceType)) return false;
    return true;
  });
  const totalPages = Math.ceil(filteredResources.length / cardsPerPage);

  // ── dynamic layout calculation ──────────────────────────────────────────
  const calcLayout = useCallback(() => {
    const el = gridRef.current;
    if (!el) return;
    const W = el.clientWidth;
    const H = el.clientHeight;
    const cols = Math.max(2, Math.floor((W + GRID_GAP) / (MIN_CARD_W + GRID_GAP)));
    const rows = Math.max(1, Math.floor((H + GRID_GAP) / (MIN_CARD_H + GRID_GAP)));
    setGridCols(cols);
    setCardsPerPage(cols * rows);
  }, []);

  useEffect(() => {
    calcLayout();
    const ro = new ResizeObserver(calcLayout);
    if (gridRef.current) ro.observe(gridRef.current);
    return () => ro.disconnect();
  }, [calcLayout]);

  const load = async (manual = false) => {
    if (manual) setRefreshing(true);
    try {
      const [liveRes, incRes, sumRes] = await Promise.allSettled([
        publicDisplayApi.getLive(),
        publicDisplayApi.getIncidents(10),
        publicDisplayApi.getSummary(),
      ]);
      if (liveRes.status === 'fulfilled') setResources(liveRes.value.data.data || []);
      if (incRes.status === 'fulfilled')  setIncidents(incRes.value.data.data || []);
      if (sumRes.status === 'fulfilled')  setSummary(sumRes.value.data.data);
      setLastUpdate(new Date());
    } catch {}
    if (manual) setRefreshing(false);
  };

  // Auto-advance pages
  useEffect(() => {
    if (pageTimerRef.current) clearInterval(pageTimerRef.current);
    if (totalPages > 1) {
      pageTimerRef.current = setInterval(
        () => setPage((p) => (p + 1) % totalPages),
        PAGE_INTERVAL_MS,
      );
    }
    return () => { if (pageTimerRef.current) clearInterval(pageTimerRef.current); };
  }, [totalPages]);

  // Reset page when resources change
  useEffect(() => { if (page >= totalPages && totalPages > 0) setPage(0); }, [totalPages]);

  // Data load + Socket.IO + poll
  useEffect(() => {
    load();
    const socket = io('/', { path: '/ws' });
    socket.on('connect', () => socket.emit('subscribe:monitoring'));
    socket.on('monitoring:update', () => load());
    const poll = setInterval(() => load(), REFRESH_INTERVAL_MS);
    return () => { socket.disconnect(); clearInterval(poll); };
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
      setIsFullscreen(true);
    } else {
      document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  const pageResources = filteredResources.slice(page * cardsPerPage, (page + 1) * cardsPerPage);

  const stats = {
    total:    resources.length,
    up:       resources.filter((r) => r.currentStatus === 'UP').length,
    down:     resources.filter((r) => r.currentStatus === 'DOWN').length,
    degraded: resources.filter((r) => r.currentStatus === 'DEGRADED').length,
  };

  const toggleFilter = (arr: string[], setArr: (v: string[]) => void, val: string) => {
    setArr(arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]);
    setPage(0);
  };

  const healthPct = stats.total > 0 ? Math.round((stats.up / stats.total) * 100) : 100;
  const activeIncidents = incidents.filter((i) =>
    ['OPEN', 'ACKNOWLEDGED', 'INVESTIGATING'].includes(i.status),
  );

  return (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col overflow-hidden select-none"
         style={{ fontFamily: "'Segoe UI', system-ui, sans-serif" }}>

      {/* ── HEADER ──────────────────────────────────────────────────────── */}
      <header className="flex items-center justify-between px-8 py-4 bg-slate-900 border-b border-slate-800 shrink-0">
        {/* Brand */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center">
              <Activity size={20} className="text-white" />
            </div>
            <div>
              <div className="text-lg font-bold tracking-tight text-white leading-none">EIMS</div>
              <div className="text-xs text-slate-400 leading-none mt-0.5">Infrastructure Monitoring</div>
            </div>
          </div>
          <div className="h-8 w-px bg-slate-700" />
          <span className="text-sm text-slate-300 font-medium">Operations Wall Display</span>
        </div>

        {/* Live clock + controls */}
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 text-emerald-400">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span className="text-xs font-medium">LIVE</span>
          </div>
          <div className="text-right">
            <div className="text-2xl font-mono font-bold tracking-widest text-white">
              {format(now, 'HH:mm:ss')}
            </div>
            <div className="text-xs text-slate-400 text-right">
              {format(now, 'EEE, dd MMM yyyy')}
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={() => load(true)}
              disabled={refreshing}
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-700 rounded-lg transition-colors disabled:opacity-50"
              title="Refresh now"
            >
              <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
            </button>
            <button
              onClick={toggleFullscreen}
              className="p-2 text-slate-400 hover:text-white hover:bg-slate-700 rounded-lg transition-colors"
              title={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
            >
              {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>
          </div>
        </div>
      </header>

      {/* ── KPI BAR ─────────────────────────────────────────────────────── */}
      <div className="grid grid-cols-5 gap-px bg-slate-800 border-b border-slate-800 shrink-0">
        {[
          { label: 'Total Resources', value: stats.total, color: 'text-blue-400',    icon: <Activity size={18} /> },
          { label: 'Online',          value: stats.up,    color: 'text-emerald-400', icon: <CheckCircle2 size={18} /> },
          { label: 'Offline',         value: stats.down,  color: 'text-red-400',     icon: <XCircle size={18} /> },
          { label: 'Degraded',        value: stats.degraded, color: 'text-amber-400', icon: <AlertTriangle size={18} /> },
          { label: 'Active Incidents', value: activeIncidents.length, color: activeIncidents.length > 0 ? 'text-red-400' : 'text-slate-400', icon: <AlertCircle size={18} /> },
        ].map(({ label, value, color, icon }) => (
          <div key={label} className="bg-slate-900 px-6 py-4 flex items-center gap-4">
            <div className={`${color} opacity-80`}>{icon}</div>
            <div>
              <div className={`text-3xl font-bold font-mono leading-none ${color}`}>{value}</div>
              <div className="text-xs text-slate-500 mt-1 uppercase tracking-wide">{label}</div>
            </div>
          </div>
        ))}
      </div>

      {/* ── MAIN CONTENT ────────────────────────────────────────────────── */}
      <div className="flex flex-1 overflow-hidden">

        {/* Resource grid */}
        <div className="flex-1 p-5 overflow-hidden flex flex-col">
          {/* Section header + Filter bar */}
          <div className="mb-3 shrink-0 space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold text-slate-300 uppercase tracking-widest">Resource Status</span>
                <span className="text-xs text-slate-600">
                  {filteredResources.length}{filteredResources.length !== resources.length ? `/${resources.length}` : ''} resource{resources.length !== 1 ? 's' : ''}
                  {totalPages > 1 && ` · page ${page + 1}/${totalPages}`}
                </span>
                {totalPages > 1 && (
                  <div className="flex items-center gap-1.5">
                    {Array.from({ length: totalPages }).map((_, i) => (
                      <button key={i} onClick={() => setPage(i)}
                        className={`h-2 rounded-full transition-all duration-300 ${i === page ? 'bg-blue-400 w-4' : 'w-2 bg-slate-600 hover:bg-slate-500'}`}
                      />
                    ))}
                  </div>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button onClick={() => setShowFilters((v) => !v)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs transition-colors ${showFilters ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white hover:bg-slate-700'}`}>
                  <Filter size={12} />
                  Filter
                  {(filterStatus.length + filterType.length) > 0 && (
                    <span className="ml-1 bg-blue-400 text-slate-900 rounded-full w-4 h-4 flex items-center justify-center font-bold text-[10px]">
                      {filterStatus.length + filterType.length}
                    </span>
                  )}
                </button>
                <div className="flex items-center gap-1.5 text-xs text-slate-500">
                  <Clock size={12} />
                  <span>{format(lastUpdate, 'HH:mm:ss')}</span>
                </div>
              </div>
            </div>

            {/* Filter panel */}
            {showFilters && (
              <div className="bg-slate-800/80 rounded-xl p-3 flex flex-wrap gap-4 border border-slate-700/50">
                <div>
                  <div className="text-xs text-slate-500 uppercase tracking-wide mb-1.5">Status</div>
                  <div className="flex flex-wrap gap-1">
                    {ALL_STATUSES.map((s) => {
                      const active = filterStatus.includes(s);
                      const col = s === 'UP' ? 'emerald' : s === 'DOWN' ? 'red' : s === 'DEGRADED' ? 'amber' : 'slate';
                      return (
                        <button key={s} onClick={() => toggleFilter(filterStatus, setFilterStatus, s)}
                          className={`px-2 py-0.5 rounded-full text-xs font-medium border transition-colors ${active ? `bg-${col}-500/20 border-${col}-500/50 text-${col}-300` : 'border-slate-600 text-slate-500 hover:border-slate-500 hover:text-slate-300'}`}>
                          {s}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-slate-500 uppercase tracking-wide mb-1.5">Type</div>
                  <div className="flex flex-wrap gap-1">
                    {ALL_TYPES.map((t) => {
                      const active = filterType.includes(t);
                      return (
                        <button key={t} onClick={() => toggleFilter(filterType, setFilterType, t)}
                          className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-xs border transition-colors ${active ? 'bg-blue-500/20 border-blue-500/50 text-blue-300' : 'border-slate-600 text-slate-500 hover:border-slate-500 hover:text-slate-300'}`}>
                          <ResourceIcon type={t as ResourceType} size={11} colored={active} />
                          {getResourceLabel(t as ResourceType)}
                        </button>
                      );
                    })}
                  </div>
                </div>
                {(filterStatus.length + filterType.length) > 0 && (
                  <button onClick={() => { setFilterStatus([]); setFilterType([]); setPage(0); }}
                    className="self-end text-xs text-slate-500 hover:text-red-400 transition-colors ml-auto">
                    Clear all
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Cards — grid grows to fill available height; ResizeObserver drives cols+cardsPerPage */}
          <div
            ref={gridRef}
            className="flex-1 overflow-hidden"
            style={{ display: 'grid', gridTemplateColumns: `repeat(${gridCols}, 1fr)`, gap: `${GRID_GAP}px`, alignContent: 'start' }}
          >
            {pageResources.map((r) => {
              const sc  = statusColors(r.currentStatus);
              const sz  = cardTier(cardsPerPage);
              return (
                <div
                  key={r.id}
                  className={`${sc.bg} border ${sc.border} rounded-xl ${sz.p} flex flex-col gap-2 relative overflow-hidden transition-all duration-500`}
                >
                  {r.currentStatus === 'DOWN' && (
                    <div className="absolute inset-0 rounded-xl opacity-10 bg-red-500 animate-pulse pointer-events-none" />
                  )}

                  {/* Top row: type icon + status */}
                  <div className="flex items-start justify-between">
                    <div>
                      <EffectiveResourceIcon resource={r} size={sz.iconSize} />
                    </div>
                    <div className="flex items-center gap-1">
                      <span className={`${sz.dotSize} rounded-full ${sc.dot} ${sc.pulse ? 'animate-pulse' : ''}`} />
                      <span className={`${sz.metaSize} font-bold tracking-widest ${sc.text}`}>
                        {statusLabel(r.currentStatus)}
                      </span>
                    </div>
                  </div>

                  {/* Resource name + specific device type */}
                  <div>
                    <div className={`${sz.nameSize} font-semibold text-white leading-tight truncate`}>{r.name}</div>
                    <div className={`${sz.metaSize} text-slate-500 mt-0.5 truncate`}>{getEffectiveLabel(r)}</div>
                  </div>

                  {/* Metrics */}
                  <div className="flex items-center justify-between mt-auto pt-1.5 border-t border-slate-700/50">
                    <span className={`${sz.metaSize} font-mono ${(r.lastResponseTime || 0) > 2000 ? 'text-amber-400' : 'text-slate-400'}`}>
                      {r.lastResponseTime ? `${r.lastResponseTime}ms` : '—'}
                    </span>
                    <span className={`${sz.metaSize} text-slate-600`}>
                      {r.lastCheckedAt ? format(new Date(r.lastCheckedAt), 'HH:mm') : 'Never'}
                    </span>
                  </div>
                </div>
              );
            })}

            {filteredResources.length === 0 && (
              <div className="flex flex-col items-center justify-center py-20 text-slate-600" style={{ gridColumn: `span ${gridCols}` }}>
                <Activity size={40} className="mb-3 opacity-30" />
                <p className="text-sm">{resources.length === 0 ? 'No resources configured for monitoring' : 'No resources match the current filters'}</p>
              </div>
            )}
          </div>
        </div>

        {/* ── DRAG DIVIDER ─────────────────────────────────────────────── */}
        <div
          onMouseDown={handleDragStart}
          className="w-1.5 bg-slate-800 hover:bg-blue-500/50 cursor-col-resize transition-colors shrink-0 flex items-center justify-center group"
          title="Drag to resize sidebar"
        >
          <div className="w-0.5 h-8 bg-slate-600 group-hover:bg-blue-400 rounded-full transition-colors" />
        </div>

        {/* ── RIGHT SIDEBAR: Incidents + Health ────────────────────────── */}
        <div className="bg-slate-900 border-l border-slate-800 flex flex-col overflow-hidden shrink-0" style={{ width: `${sidebarWidth}px` }}>

          {/* Health meter */}
          <div className="p-5 border-b border-slate-800">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-widest">System Health</span>
              <TrendingUp size={14} className="text-slate-500" />
            </div>
            <div className="text-5xl font-bold font-mono text-center mb-3"
                 style={{ color: healthPct === 100 ? '#34d399' : healthPct >= 80 ? '#fbbf24' : '#f87171' }}>
              {healthPct}%
            </div>
            {/* Bar */}
            <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-1000"
                style={{
                  width: `${healthPct}%`,
                  background: healthPct === 100 ? '#34d399' : healthPct >= 80 ? '#fbbf24' : '#f87171',
                }}
              />
            </div>
            <div className="flex justify-between text-xs text-slate-600 mt-1.5">
              <span>{stats.up} online</span>
              <span>{stats.down + stats.degraded} issues</span>
            </div>
          </div>

          {/* Avg uptime */}
          {summary && (
            <div className="px-5 py-3 border-b border-slate-800 flex items-center justify-between">
              <span className="text-xs text-slate-500 uppercase tracking-wide">30-day Avg Uptime</span>
              <span className="text-sm font-bold font-mono text-emerald-400">{summary.avgUptimePercentage}%</span>
            </div>
          )}

          {/* Active incidents */}
          <div className="flex-1 overflow-hidden flex flex-col">
            <div className="px-5 py-3 flex items-center justify-between border-b border-slate-800 shrink-0">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-widest">Active Incidents</span>
              {activeIncidents.length > 0 && (
                <span className="text-xs bg-red-500/20 text-red-400 border border-red-500/30 px-2 py-0.5 rounded-full font-bold">
                  {activeIncidents.length}
                </span>
              )}
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
              {activeIncidents.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-10 text-slate-700">
                  <CheckCircle2 size={28} className="mb-2 opacity-40" />
                  <p className="text-xs text-center">No active incidents</p>
                </div>
              ) : (
                activeIncidents.map((inc) => (
                  <div
                    key={inc.id}
                    className={`border rounded-lg p-3 ${incidentSeverityColor(inc.severity)}`}
                  >
                    <div className="flex items-start justify-between gap-2 mb-1">
                      <span className="text-xs font-mono font-bold opacity-70">{inc.incidentNumber}</span>
                      <span className={`text-xs font-bold px-1.5 py-0.5 rounded ${incidentSeverityColor(inc.severity)}`}>
                        {inc.severity}
                      </span>
                    </div>
                    <div className="text-xs font-medium text-white leading-snug mb-1 line-clamp-2">{inc.title}</div>
                    <div className="flex items-center justify-between text-xs opacity-60">
                      <span>{inc.resource?.name}</span>
                      <span>{inc.detectedAt ? format(new Date(inc.detectedAt), 'HH:mm') : ''}</span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ── STATUS BAR ──────────────────────────────────────────────────── */}
      <div className="flex items-center justify-between px-8 py-2 bg-slate-900 border-t border-slate-800 shrink-0">
        {/* Scrolling ticker for DOWN/DEGRADED resources */}
        <div className="flex-1 overflow-hidden mr-8">
          {(stats.down > 0 || stats.degraded > 0) ? (
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-red-400 shrink-0 uppercase tracking-wide">Alert</span>
              <div className="text-xs text-slate-400 truncate">
                {resources
                  .filter((r) => r.currentStatus !== 'UP')
                  .map((r) => `${r.name} [${statusLabel(r.currentStatus)}]`)
                  .join('  ·  ')}
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 text-emerald-500">
              <CheckCircle2 size={12} />
              <span className="text-xs font-medium">All systems operational</span>
            </div>
          )}
        </div>
        <div className="text-xs text-slate-600 shrink-0">
          EIMS — Enterprise Infrastructure Monitoring System
        </div>
      </div>
    </div>
  );
}
