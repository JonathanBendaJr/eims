import React, { useEffect, useState } from 'react';
import {
  Server, Database, Globe, Network, CheckCircle, XCircle, AlertTriangle,
  Activity, TrendingUp, RefreshCw, Wifi,
} from 'lucide-react';
import { StatusBadge } from '../components/ui/StatusBadge';
import { PageLoader } from '../components/ui/LoadingSpinner';
import { resourcesApi, monitoringApi, incidentsApi } from '../lib/api';
import {
  PieChart, Pie, Cell, Tooltip, ResponsiveContainer, AreaChart, Area,
  XAxis, YAxis, CartesianGrid, Legend, BarChart, Bar,
} from 'recharts';
import { format, parseISO } from 'date-fns';
import { useNavigate } from 'react-router-dom';

const STATUS_COLORS: Record<string, string> = {
  UP: '#22c55e',
  DOWN: '#ef4444',
  DEGRADED: '#f97316',
  UNKNOWN: '#94a3b8',
  MAINTENANCE: '#3b82f6',
};

export function DashboardPage() {
  const [stats, setStats] = useState<any>(null);
  const [liveResources, setLiveResources] = useState<any[]>([]);
  const [analytics, setAnalytics] = useState<any>(null);
  const [recentIncidents, setRecentIncidents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [lastRefresh, setLastRefresh] = useState(new Date());
  const navigate = useNavigate();

  const loadData = async () => {
    try {
      const [statsRes, liveRes, analyticsRes, incidentsRes] = await Promise.allSettled([
        resourcesApi.getDashboardStats(),
        monitoringApi.getLive(),
        monitoringApi.getAnalytics('7d'),
        incidentsApi.getAll({ page: 1, limit: 5, status: 'OPEN' }),
      ]);

      if (statsRes.status === 'fulfilled') setStats(statsRes.value.data.data);
      if (liveRes.status === 'fulfilled') setLiveResources(liveRes.value.data.data.slice(0, 10));
      if (analyticsRes.status === 'fulfilled') setAnalytics(analyticsRes.value.data.data);
      if (incidentsRes.status === 'fulfilled') setRecentIncidents(incidentsRes.value.data.data);
      setLastRefresh(new Date());
    } catch {}
    setLoading(false);
  };

  useEffect(() => {
    loadData();
    const interval = setInterval(loadData, 30000); // Refresh every 30s
    return () => clearInterval(interval);
  }, []);

  if (loading) return <PageLoader />;

  const statusDistribution = stats
    ? [
        { name: 'Online', value: stats.up, color: STATUS_COLORS.UP },
        { name: 'Offline', value: stats.down, color: STATUS_COLORS.DOWN },
        { name: 'Degraded', value: stats.degraded, color: STATUS_COLORS.DEGRADED },
        { name: 'Unknown', value: stats.unknown, color: STATUS_COLORS.UNKNOWN },
      ].filter((s) => s.value > 0)
    : [];

  const checksByStatus = analytics?.checksByStatus || [];
  const checksData = checksByStatus.map((c: any) => ({
    name: c.status,
    count: c._count.status,
  }));

  // Build incident trend data from incidents by day
  const incidentsByDay = analytics?.incidentsByDay || [];
  const dayMap: Record<string, number> = {};
  incidentsByDay.forEach((inc: any) => {
    const day = format(parseISO(inc.detectedAt), 'MM/dd');
    dayMap[day] = (dayMap[day] || 0) + 1;
  });
  const incidentTrend = Object.entries(dayMap).slice(-7).map(([date, count]) => ({ date, count }));

  const topFailing = analytics?.topFailingResources || [];

  return (
    <div className="space-y-6">
      {/* Refresh indicator */}
      <div className="flex items-center justify-between">
        <p className="text-xs text-slate-400">
          Last updated: {format(lastRefresh, 'HH:mm:ss')} &mdash; Auto-refresh every 30s
        </p>
        <button
          onClick={loadData}
          className="flex items-center gap-1.5 text-xs text-blue-600 hover:text-blue-700"
        >
          <RefreshCw size={12} />
          Refresh Now
        </button>
      </div>

      {/* ── KPI Summary Cards ── */}
      {/* Row 1: Status metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-4">
        {/* Total Resources */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Total</span>
            <div className="p-2 bg-blue-50 rounded-lg">
              <Server size={16} className="text-blue-600" />
            </div>
          </div>
          <div>
            <p className="text-3xl font-bold text-slate-800">{stats?.total ?? 0}</p>
            <p className="text-xs text-slate-400 mt-0.5">monitored resources</p>
          </div>
          <div className="h-1 w-full bg-blue-100 rounded-full">
            <div className="h-1 bg-blue-500 rounded-full w-full" />
          </div>
        </div>

        {/* Online */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Online</span>
            <div className="p-2 bg-green-50 rounded-lg">
              <CheckCircle size={16} className="text-green-600" />
            </div>
          </div>
          <div>
            <p className="text-3xl font-bold text-green-600">{stats?.up ?? 0}</p>
            <p className="text-xs text-slate-400 mt-0.5">reachable now</p>
          </div>
          <div className="h-1 w-full bg-green-100 rounded-full">
            <div
              className="h-1 bg-green-500 rounded-full"
              style={{ width: stats?.total ? `${Math.round((stats.up / stats.total) * 100)}%` : '0%' }}
            />
          </div>
        </div>

        {/* Offline */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Offline</span>
            <div className="p-2 bg-red-50 rounded-lg">
              <XCircle size={16} className="text-red-600" />
            </div>
          </div>
          <div>
            <p className="text-3xl font-bold text-red-600">{stats?.down ?? 0}</p>
            <p className="text-xs text-slate-400 mt-0.5">unreachable</p>
          </div>
          <div className="h-1 w-full bg-red-100 rounded-full">
            <div
              className="h-1 bg-red-500 rounded-full"
              style={{ width: stats?.total ? `${Math.round((stats.down / stats.total) * 100)}%` : '0%' }}
            />
          </div>
        </div>

        {/* Degraded */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Degraded</span>
            <div className="p-2 bg-orange-50 rounded-lg">
              <AlertTriangle size={16} className="text-orange-500" />
            </div>
          </div>
          <div>
            <p className="text-3xl font-bold text-orange-500">{stats?.degraded ?? 0}</p>
            <p className="text-xs text-slate-400 mt-0.5">threshold breached</p>
          </div>
          <div className="h-1 w-full bg-orange-100 rounded-full">
            <div
              className="h-1 bg-orange-400 rounded-full"
              style={{ width: stats?.total ? `${Math.round(((stats.degraded ?? 0) / stats.total) * 100)}%` : '0%' }}
            />
          </div>
        </div>

        {/* Active Incidents */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Incidents</span>
            <div className="p-2 bg-rose-50 rounded-lg">
              <Activity size={16} className="text-rose-600" />
            </div>
          </div>
          <div>
            <p className="text-3xl font-bold text-rose-600">{stats?.activeIncidents ?? 0}</p>
            <p className="text-xs text-slate-400 mt-0.5">open right now</p>
          </div>
          <div className="h-1 w-full bg-rose-100 rounded-full">
            <div className="h-1 bg-rose-500 rounded-full" style={{ width: (stats?.activeIncidents ?? 0) > 0 ? '100%' : '0%' }} />
          </div>
        </div>

        {/* Overall Uptime */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Uptime</span>
            <div className="p-2 bg-teal-50 rounded-lg">
              <TrendingUp size={16} className="text-teal-600" />
            </div>
          </div>
          <div>
            <p className="text-3xl font-bold text-teal-600">{stats?.uptimePercentage ?? 100}%</p>
            <p className="text-xs text-slate-400 mt-0.5">overall availability</p>
          </div>
          <div className="h-1 w-full bg-teal-100 rounded-full">
            <div
              className="h-1 bg-teal-500 rounded-full"
              style={{ width: `${stats?.uptimePercentage ?? 100}%` }}
            />
          </div>
        </div>
      </div>

      {/* Row 2: Resource type breakdown */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-5 py-4 flex items-center gap-4">
          <div className="p-2.5 bg-indigo-50 rounded-xl">
            <Globe size={20} className="text-indigo-600" />
          </div>
          <div>
            <p className="text-2xl font-bold text-slate-800">{stats?.webServices ?? 0}</p>
            <p className="text-xs text-slate-500">Web Apps / APIs</p>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-5 py-4 flex items-center gap-4">
          <div className="p-2.5 bg-purple-50 rounded-xl">
            <Database size={20} className="text-purple-600" />
          </div>
          <div>
            <p className="text-2xl font-bold text-slate-800">{stats?.databases ?? 0}</p>
            <p className="text-xs text-slate-500">Databases</p>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-5 py-4 flex items-center gap-4">
          <div className="p-2.5 bg-cyan-50 rounded-xl">
            <Network size={20} className="text-cyan-600" />
          </div>
          <div>
            <p className="text-2xl font-bold text-slate-800">{stats?.networkDevices ?? 0}</p>
            <p className="text-xs text-slate-500">Network / Servers</p>
          </div>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm px-5 py-4 flex items-center gap-4">
          <div className="p-2.5 bg-green-50 rounded-xl">
            <Wifi size={20} className="text-green-600" />
          </div>
          <div>
            <p className="text-2xl font-bold text-slate-800">{stats?.resolvedToday ?? 0}</p>
            <p className="text-xs text-slate-500">Resolved Today</p>
          </div>
        </div>
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Status Distribution Pie */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
          <h3 className="text-sm font-semibold text-slate-700 mb-4">Infrastructure Health</h3>
          {statusDistribution.length > 0 ? (
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie
                  data={statusDistribution}
                  cx="50%"
                  cy="50%"
                  innerRadius={55}
                  outerRadius={80}
                  paddingAngle={3}
                  dataKey="value"
                >
                  {statusDistribution.map((entry, index) => (
                    <Cell key={index} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip formatter={(value: any, name: any) => [value, name]} />
                <Legend iconType="circle" iconSize={8} />
              </PieChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-48 flex items-center justify-center text-slate-400 text-sm">No data</div>
          )}
        </div>

        {/* Incident Trend */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 lg:col-span-2">
          <h3 className="text-sm font-semibold text-slate-700 mb-4">Incident Trend (Last 7 Days)</h3>
          {incidentTrend.length > 0 ? (
            <ResponsiveContainer width="100%" height={200}>
              <AreaChart data={incidentTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} allowDecimals={false} />
                <Tooltip />
                <Area type="monotone" dataKey="count" name="Incidents" fill="#fce7f3" stroke="#e11d48" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-48 flex items-center justify-center text-slate-400 text-sm">No incidents in the past 7 days</div>
          )}
        </div>
      </div>

      {/* Bottom row: Live status + Recent incidents */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Live Resource Status */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-700">Live Resource Status</h3>
            <button
              onClick={() => navigate('/live')}
              className="text-xs text-blue-600 hover:text-blue-700"
            >
              View all →
            </button>
          </div>
          <div className="divide-y divide-slate-50">
            {liveResources.length === 0 ? (
              <div className="px-6 py-8 text-center text-slate-400 text-sm">No resources registered</div>
            ) : (
              liveResources.map((r) => (
                <div key={r.id} className="flex items-center justify-between px-6 py-3 hover:bg-slate-50 cursor-pointer" onClick={() => navigate(`/resources/${r.id}`)}>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-slate-800 truncate">{r.name}</p>
                    <p className="text-xs text-slate-400">{r.resourceType.replace('_', ' ')}</p>
                  </div>
                  <div className="flex items-center gap-3 flex-shrink-0">
                    {r.lastResponseTime && (
                      <span className="text-xs text-slate-400">{r.lastResponseTime}ms</span>
                    )}
                    <StatusBadge status={r.currentStatus} pulse={r.currentStatus === 'DOWN'} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Recent Incidents */}
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
            <h3 className="text-sm font-semibold text-slate-700">Active Incidents</h3>
            <button
              onClick={() => navigate('/incidents')}
              className="text-xs text-blue-600 hover:text-blue-700"
            >
              View all →
            </button>
          </div>
          <div className="divide-y divide-slate-50">
            {recentIncidents.length === 0 ? (
              <div className="px-6 py-8 text-center text-green-600 text-sm font-medium">
                ✓ No active incidents
              </div>
            ) : (
              recentIncidents.map((inc) => (
                <div
                  key={inc.id}
                  className="px-6 py-3 hover:bg-slate-50 cursor-pointer"
                  onClick={() => navigate(`/incidents/${inc.id}`)}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800 truncate">{inc.title}</p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {inc.incidentNumber} &mdash; {inc.resource?.name}
                      </p>
                    </div>
                    <StatusBadge status={inc.severity} size="sm" />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Top Failing Resources */}
      {topFailing.length > 0 && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6">
          <h3 className="text-sm font-semibold text-slate-700 mb-4">Most Frequently Failing Resources (Last 7 Days)</h3>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={topFailing.slice(0, 8)} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis type="number" tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="resource.name" tick={{ fontSize: 11 }} width={120} />
              <Tooltip />
              <Bar dataKey="_count.resourceId" name="Failed Checks" fill="#ef4444" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
