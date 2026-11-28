import React, { useEffect, useState } from 'react';
import { Card, KpiCard } from '../components/ui/Card';
import { DataTable } from '../components/ui/Table';
import { PageLoader } from '../components/ui/LoadingSpinner';
import { reportsApi } from '../lib/api';
import { FileText, Download, TrendingUp, TrendingDown, AlertCircle } from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell,
} from 'recharts';

export function ReportsPage() {
  const [summary, setSummary] = useState<any>(null);
  const [availability, setAvailability] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState('30d');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const loadData = async () => {
    setLoading(true);
    try {
      const since = from || (() => {
        const d = new Date();
        if (period === '7d') d.setDate(d.getDate() - 7);
        else if (period === '30d') d.setDate(d.getDate() - 30);
        else if (period === '90d') d.setDate(d.getDate() - 90);
        return d.toISOString();
      })();
      const until = to || new Date().toISOString();

      const [summaryRes, availRes] = await Promise.allSettled([
        reportsApi.getSummary(),
        reportsApi.getAvailability({ from: since, to: until }),
      ]);

      if (summaryRes.status === 'fulfilled') setSummary(summaryRes.value.data.data);
      if (availRes.status === 'fulfilled') setAvailability(availRes.value.data.data.report || []);
    } catch {}
    setLoading(false);
  };

  useEffect(() => { loadData(); }, [period, from, to]);

  const handleExportCsv = () => {
    if (!availability.length) return;
    const headers = ['Name', 'Type', 'Criticality', 'Uptime%', 'Total Checks', 'Failed Checks', 'Avg Response (ms)', 'Total Incidents', 'Downtime (s)'];
    const rows = availability.map((r) => [
      r.name, r.resourceType, r.criticality,
      r.availabilityPercentage, r.totalChecks, r.failedChecks,
      r.avgResponseTimeMs, r.totalIncidents, r.totalDowntimeSeconds,
    ]);
    const csv = [headers, ...rows].map((r) => r.map(String).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `eims-availability-report-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const availColumns = [
    { key: 'name', header: 'Resource', render: (r: any) => <div><div className="font-medium text-slate-800">{r.name}</div><div className="text-xs text-slate-400">{r.resourceType.replace('_', ' ')}</div></div> },
    { key: 'criticality', header: 'Criticality', render: (r: any) => <span className="text-xs font-medium">{r.criticality}</span> },
    {
      key: 'availabilityPercentage',
      header: 'Availability',
      render: (r: any) => (
        <div className="flex items-center gap-2">
          <div className="flex-1 bg-slate-100 rounded-full h-1.5 max-w-20">
            <div className="bg-green-500 h-1.5 rounded-full" style={{ width: `${Math.min(r.availabilityPercentage, 100)}%` }} />
          </div>
          <span className={`text-sm font-mono font-medium ${r.availabilityPercentage < 95 ? 'text-red-600' : r.availabilityPercentage < 99 ? 'text-orange-600' : 'text-green-600'}`}>
            {r.availabilityPercentage}%
          </span>
        </div>
      ),
    },
    { key: 'totalChecks', header: 'Checks', render: (r: any) => <span className="text-sm text-slate-600">{r.totalChecks}</span> },
    { key: 'failedChecks', header: 'Failed', render: (r: any) => <span className={`text-sm font-medium ${r.failedChecks > 0 ? 'text-red-600' : 'text-slate-400'}`}>{r.failedChecks}</span> },
    { key: 'avgResponseTimeMs', header: 'Avg Response', render: (r: any) => <span className="text-sm font-mono text-slate-600">{r.avgResponseTimeMs ? r.avgResponseTimeMs + 'ms' : '—'}</span> },
    { key: 'totalIncidents', header: 'Incidents', render: (r: any) => <span className={`text-sm font-medium ${r.totalIncidents > 0 ? 'text-orange-600' : 'text-slate-400'}`}>{r.totalIncidents}</span> },
  ];

  const chartData = availability.slice(0, 10).map((r) => ({
    name: r.name.length > 15 ? r.name.slice(0, 15) + '...' : r.name,
    uptime: r.availabilityPercentage,
  }));

  if (loading && !summary) return <PageLoader />;

  return (
    <div className="space-y-6">
      {/* Summary KPIs */}
      {summary && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <KpiCard title="Total Resources" value={summary.totalResources} icon={<FileText size={20} className="text-blue-600" />} iconBg="bg-blue-50" />
          <KpiCard title="Incidents (30d)" value={summary.totalIncidents30d} icon={<AlertCircle size={20} className="text-orange-600" />} iconBg="bg-orange-50" />
          <KpiCard title="Open Incidents" value={summary.openIncidents} icon={<AlertCircle size={20} className="text-red-600" />} iconBg="bg-red-50" />
          <KpiCard title="Critical (30d)" value={summary.criticalIncidents30d} icon={<TrendingDown size={20} className="text-red-600" />} iconBg="bg-red-50" />
          <KpiCard title="Avg Uptime" value={`${summary.avgUptimePercentage}%`} icon={<TrendingUp size={20} className="text-green-600" />} iconBg="bg-green-50" />
        </div>
      )}

      {/* Period selector */}
      <Card padding="sm">
        <div className="flex items-center gap-4 flex-wrap">
          <div className="flex items-center gap-2">
            <label className="text-sm font-medium text-slate-600">Period:</label>
            {['7d', '30d', '90d'].map((p) => (
              <button
                key={p}
                onClick={() => { setPeriod(p); setFrom(''); setTo(''); }}
                className={`px-3 py-1 rounded-lg text-xs font-medium ${period === p ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
              >
                Last {p}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setPeriod('custom'); }} className="border border-slate-300 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500" />
            <span className="text-xs text-slate-400">to</span>
            <input type="date" value={to} onChange={(e) => { setTo(e.target.value); setPeriod('custom'); }} className="border border-slate-300 rounded-lg px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500" />
          </div>
          <button onClick={handleExportCsv} className="ml-auto flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-medium hover:bg-slate-50">
            <Download size={12} /> Export CSV
          </button>
        </div>
      </Card>

      {/* Uptime chart */}
      {chartData.length > 0 && (
        <Card>
          <h3 className="text-sm font-semibold text-slate-700 mb-4">Resource Availability Overview</h3>
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={chartData} layout="vertical">
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
              <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11 }} tickFormatter={(v) => `${v}%`} />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 11 }} width={130} />
              <Tooltip formatter={(v: any) => [`${v}%`, 'Availability']} />
              <Bar dataKey="uptime" radius={[0, 4, 4, 0]}>
                {chartData.map((entry, i) => (
                  <Cell key={i} fill={entry.uptime >= 99 ? '#22c55e' : entry.uptime >= 95 ? '#f97316' : '#ef4444'} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </Card>
      )}

      {/* Availability table */}
      <Card padding="none">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-700">Availability Report</h3>
          <span className="text-xs text-slate-400">{availability.length} resources</span>
        </div>
        <DataTable columns={availColumns} data={availability} keyExtractor={(r) => r.id} isLoading={loading} emptyMessage="No data available" />
      </Card>
    </div>
  );
}
