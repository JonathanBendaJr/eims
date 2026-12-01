import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, Play, Clock, RefreshCw, Edit2,
  CheckCircle2, XCircle, AlertTriangle, Activity, User, Mail,
} from 'lucide-react';
import { ResourceIcon, getResourceLabel } from '../components/ui/ResourceIcon';
import { Card } from '../components/ui/Card';
import { StatusBadge, CriticalityBadge } from '../components/ui/StatusBadge';
import { PageLoader } from '../components/ui/LoadingSpinner';
import { resourcesApi, monitoringApi } from '../lib/api';
import { format, formatDistanceToNow } from 'date-fns';
import toast from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-3">{title}</h3>
      {children}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between items-start py-2 border-b border-slate-100 last:border-0">
      <span className="text-sm text-slate-500 shrink-0 w-44">{label}</span>
      <span className="text-sm text-slate-800 font-medium text-right break-all">{value ?? '—'}</span>
    </div>
  );
}

function StatTile({ icon, label, value, sub, color }: { icon: React.ReactNode; label: string; value: string | number; sub?: string; color: string }) {
  return (
    <div className={`rounded-xl border p-4 flex items-start gap-3 ${color}`}>
      <div className="mt-0.5">{icon}</div>
      <div>
        <div className="text-2xl font-bold text-slate-800">{value}</div>
        <div className="text-xs font-medium text-slate-600">{label}</div>
        {sub && <div className="text-xs text-slate-400 mt-0.5">{sub}</div>}
      </div>
    </div>
  );
}

export function ResourceDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const [resource, setResource] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);

  const load = async () => {
    if (!id) return;
    setLoading(true);
    try {
      const { data } = await resourcesApi.getById(id);
      setResource(data.data);
    } catch {
      toast.error('Resource not found');
      navigate('/resources');
    }
    setLoading(false);
  };

  useEffect(() => { load(); }, [id]);

  const handleManualCheck = async () => {
    setChecking(true);
    try {
      await monitoringApi.triggerCheck(id!);
      toast.success('Check triggered');
      setTimeout(load, 3000);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to trigger check');
    }
    setChecking(false);
  };

  if (loading) return <div className="flex items-center justify-center h-64"><PageLoader /></div>;
  if (!resource) return null;

  const r = resource;
  const cfg = r.monitoringConfig;
  const checks: any[] = r.monitoringChecks || [];
  const incidents: any[] = r.incidents || [];

  // Stats derived from recent checks (use last 50 for stats)
  const recentChecks = checks.slice(0, 50);
  const successCount = recentChecks.filter((c: any) => c.status === 'SUCCESS').length;
  const uptimePct = recentChecks.length ? Math.round((successCount / recentChecks.length) * 100) : null;
  const avgResponse = recentChecks.length
    ? Math.round(recentChecks.reduce((s: number, c: any) => s + (c.responseTime || 0), 0) / recentChecks.length)
    : null;
  const openIncidents = (r.incidents || []).filter((i: any) => i.status !== 'CLOSED' && i.status !== 'RESOLVED');

  // Server metrics — extracted from the most recent successful check that has them
  const SERVER_DEVICE_TYPES = ['PHYSICAL_SERVER', 'VIRTUAL_SERVER'];
  const isServerResource = r.networkConfig && SERVER_DEVICE_TYPES.includes(r.networkConfig.deviceType);
  const latestMetrics = (() => {
    if (!isServerResource) return null;
    for (const c of recentChecks) {
      if (!c.technicalDetails) continue;
      try {
        const td = typeof c.technicalDetails === 'string' ? JSON.parse(c.technicalDetails) : c.technicalDetails;
        if (td?.serverMetrics && (td.serverMetrics.cpuPercent != null || td.serverMetrics.memoryPercent != null || td.serverMetrics.storagePercent != null)) {
          return { metrics: td.serverMetrics, checkedAt: c.checkedAt };
        }
      } catch {}
    }
    return null;
  })();
  const nc = r.networkConfig;

  // Sort checks newest-first
  const sortedChecks = [...checks].sort(
    (a, b) => new Date(b.checkedAt).getTime() - new Date(a.checkedAt).getTime(),
  ).slice(0, 100);

  const canEdit = hasPermission('resources:update');

  // Build config section based on type
  const renderConfig = () => {
    if (r.resourceType === 'WEB_SERVICE' && r.serviceConfig) {
      const sc = r.serviceConfig;
      return (
        <div>
          <InfoRow label="URL" value={<a href={sc.url} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline font-mono text-xs">{sc.url}</a>} />
          <InfoRow label="Method" value={sc.httpMethod || 'GET'} />
          <InfoRow label="Expected Status" value={sc.expectedStatusCode || 200} />
          <InfoRow label="Check SSL" value={sc.checkSsl ? 'Yes' : 'No'} />
          <InfoRow label="Verify SSL" value={sc.verifySsl ? 'Yes' : 'No'} />
          {sc.expectedResponseText && <InfoRow label="Expected Text" value={<span className="font-mono text-xs">{sc.expectedResponseText}</span>} />}
        </div>
      );
    }
    if (r.resourceType === 'DATABASE' && r.databaseConfig) {
      const dc = r.databaseConfig;
      return (
        <div>
          <InfoRow label="Database Type" value={dc.dbType} />
          <InfoRow label="Host" value={<span className="font-mono text-xs">{dc.hostname}</span>} />
          <InfoRow label="Port" value={dc.port} />
          <InfoRow label="Database Name" value={dc.databaseName} />
          <InfoRow label="Username" value={dc.username} />
          <InfoRow label="Timeout" value={`${dc.connectionTimeout}s`} />
        </div>
      );
    }
    if (r.networkConfig) {
      const nc = r.networkConfig;
      return (
        <div>
          <InfoRow label="Device Type" value={nc.deviceType || 'Generic'} />
          <InfoRow label="Hostname / IP" value={<span className="font-mono text-xs">{nc.hostname}</span>} />
          <InfoRow label="IP Address" value={nc.ipAddress} />
          <InfoRow label="Protocol" value={nc.protocol} />
          {nc.port && <InfoRow label="Port" value={nc.port} />}
          {nc.protocol === 'SNMP' && <>
            <InfoRow label="SNMP Version" value={nc.snmpVersion || 'v2c'} />
            <InfoRow label="SNMP Community" value={nc.snmpCommunity || 'public'} />
            <InfoRow label="SNMP Port" value={nc.snmpPort || 161} />
          </>}
          {nc.protocol === 'SSH' && <>
            <InfoRow label="SSH Port" value={nc.sshPort || 22} />
            <InfoRow label="SSH OS" value={nc.sshOs === 'WINDOWS' ? 'Windows Server' : 'Linux / Unix'} />
            <InfoRow label="SSH Username" value={nc.sshUsername} />
            {nc.jumpHost && <InfoRow label="Jump Host" value={<span className="font-mono text-xs">{nc.jumpHost}:{nc.jumpPort || 22}</span>} />}
            {nc.cpuAlertThreshold != null && <InfoRow label="CPU Alert" value={`${nc.cpuAlertThreshold}%`} />}
            {nc.memoryAlertThreshold != null && <InfoRow label="Memory Alert" value={`${nc.memoryAlertThreshold}%`} />}
            {nc.storageAlertThreshold != null && <InfoRow label="Storage Alert" value={`${nc.storageAlertThreshold}%`} />}
          </>}
        </div>
      );
    }
    return <p className="text-sm text-slate-400">No configuration available.</p>;
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-start gap-4">
          <button onClick={() => navigate(-1)} className="mt-1 p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors">
            <ArrowLeft size={18} />
          </button>
          <div>
            <div className="flex items-center gap-2 mb-1">
              <ResourceIcon type={r.resourceType} size={20} />
              <h1 className="text-xl font-bold text-slate-900">{r.name}</h1>
              <StatusBadge status={r.currentStatus} pulse={r.currentStatus === 'DOWN'} />
            </div>
            {r.description && <p className="text-sm text-slate-500">{r.description}</p>}
            <div className="flex items-center gap-3 mt-1">
              <span className="text-xs text-slate-400 uppercase tracking-wide">{getResourceLabel(r.resourceType)}</span>
              <CriticalityBadge value={r.criticality} />
              {r.monitoringStatus
                ? <span className="text-xs text-green-600 font-medium flex items-center gap-1"><Activity size={11} />Monitoring active</span>
                : <span className="text-xs text-slate-400">Monitoring paused</span>}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {canEdit && (
            <button onClick={() => navigate(`/resources/${id}/edit`)} className="flex items-center gap-2 px-4 py-2 border border-slate-300 text-slate-700 text-sm font-medium rounded-lg hover:bg-slate-50 transition-colors">
              <Edit2 size={14} />
              Edit
            </button>
          )}
          {hasPermission('monitoring:execute') && (
            <button onClick={handleManualCheck} disabled={checking} className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 disabled:opacity-60 transition-colors">
              {checking ? <RefreshCw size={14} className="animate-spin" /> : <Play size={14} />}
              {checking ? 'Checking…' : 'Run Check'}
            </button>
          )}
        </div>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatTile
          icon={<Activity size={18} className="text-blue-600" />}
          label="Last Response"
          value={r.lastResponseTime ? `${r.lastResponseTime}ms` : '—'}
          sub={r.lastCheckedAt ? formatDistanceToNow(new Date(r.lastCheckedAt), { addSuffix: true }) : 'Never checked'}
          color="bg-blue-50 border-blue-100"
        />
        <StatTile
          icon={<CheckCircle2 size={18} className="text-green-600" />}
          label="Uptime (last 50)"
          value={uptimePct !== null ? `${uptimePct}%` : '—'}
          sub={`${successCount} / ${recentChecks.length} checks passed`}
          color="bg-green-50 border-green-100"
        />
        <StatTile
          icon={<Clock size={18} className="text-indigo-600" />}
          label="Avg Response"
          value={avgResponse !== null ? `${avgResponse}ms` : '—'}
          sub="last 50 checks"
          color="bg-indigo-50 border-indigo-100"
        />
        <StatTile
          icon={<AlertTriangle size={18} className={openIncidents.length > 0 ? 'text-red-600' : 'text-slate-400'} />}
          label="Open Incidents"
          value={openIncidents.length}
          sub={openIncidents.length > 0 ? 'requires attention' : 'no active incidents'}
          color={openIncidents.length > 0 ? 'bg-red-50 border-red-100' : 'bg-slate-50 border-slate-100'}
        />
      </div>

      {/* Server Metrics Panel — only for physical/virtual servers */}
      {isServerResource && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-5">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-700">Server Resource Metrics</h3>
            {latestMetrics && (
              <span className="text-xs text-slate-400">
                Last collected {formatDistanceToNow(new Date(latestMetrics.checkedAt), { addSuffix: true })}
              </span>
            )}
          </div>
          {latestMetrics ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
              {/* CPU */}
              {(() => {
                const val = latestMetrics.metrics.cpuPercent;
                const threshold = nc?.cpuAlertThreshold;
                const exceeded = threshold != null && val != null && val >= threshold;
                const color = exceeded ? 'bg-red-500' : val > 80 ? 'bg-orange-400' : 'bg-blue-500';
                return (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-medium text-slate-600">CPU Usage</span>
                      <span className={`text-sm font-bold ${exceeded ? 'text-red-600' : 'text-slate-800'}`}>
                        {val != null ? `${val}%` : '—'}
                      </span>
                    </div>
                    <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                      <div className={`h-3 rounded-full transition-all ${color}`} style={{ width: val != null ? `${val}%` : '0%' }} />
                    </div>
                    {threshold != null && (
                      <p className="text-xs text-slate-400 mt-1">Alert threshold: {threshold}%{exceeded && <span className="text-red-500 font-medium ml-1">⚠ Exceeded</span>}</p>
                    )}
                  </div>
                );
              })()}
              {/* Memory */}
              {(() => {
                const val = latestMetrics.metrics.memoryPercent;
                const threshold = nc?.memoryAlertThreshold;
                const exceeded = threshold != null && val != null && val >= threshold;
                const color = exceeded ? 'bg-red-500' : val > 80 ? 'bg-orange-400' : 'bg-purple-500';
                return (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-medium text-slate-600">Memory Usage</span>
                      <span className={`text-sm font-bold ${exceeded ? 'text-red-600' : 'text-slate-800'}`}>
                        {val != null ? `${val}%` : '—'}
                      </span>
                    </div>
                    <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                      <div className={`h-3 rounded-full transition-all ${color}`} style={{ width: val != null ? `${val}%` : '0%' }} />
                    </div>
                    {threshold != null && (
                      <p className="text-xs text-slate-400 mt-1">Alert threshold: {threshold}%{exceeded && <span className="text-red-500 font-medium ml-1">⚠ Exceeded</span>}</p>
                    )}
                  </div>
                );
              })()}
              {/* Storage */}
              {(() => {
                const val = latestMetrics.metrics.storagePercent;
                const threshold = nc?.storageAlertThreshold;
                const exceeded = threshold != null && val != null && val >= threshold;
                const color = exceeded ? 'bg-red-500' : val > 80 ? 'bg-orange-400' : 'bg-teal-500';
                return (
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-xs font-medium text-slate-600">Storage Usage</span>
                      <span className={`text-sm font-bold ${exceeded ? 'text-red-600' : 'text-slate-800'}`}>
                        {val != null ? `${val}%` : '—'}
                      </span>
                    </div>
                    <div className="h-3 bg-slate-100 rounded-full overflow-hidden">
                      <div className={`h-3 rounded-full transition-all ${color}`} style={{ width: val != null ? `${val}%` : '0%' }} />
                    </div>
                    {threshold != null && (
                      <p className="text-xs text-slate-400 mt-1">Alert threshold: {threshold}%{exceeded && <span className="text-red-500 font-medium ml-1">⚠ Exceeded</span>}</p>
                    )}
                  </div>
                );
              })()}
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center py-6 text-slate-400">
              <Activity size={28} className="mb-2 opacity-40" />
              <p className="text-sm">No metrics collected yet.</p>
              <p className="text-xs mt-1">Metrics are collected automatically each SSH check cycle.</p>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left column */}
        <div className="lg:col-span-2 space-y-6">
          {/* Configuration */}
          <Card>
            <Section title="Configuration">
              {renderConfig()}
            </Section>
          </Card>

          {/* Monitoring config */}
          <Card>
            <Section title="Monitoring Schedule">
              {cfg ? (
                <div className="grid grid-cols-2 gap-x-8">
                  <InfoRow label="Check Interval" value={`${cfg.interval} min`} />
                  <InfoRow label="Retry Attempts" value={cfg.retryAttempts} />
                  <InfoRow label="Retry Interval" value={`${cfg.retryInterval}s`} />
                  <InfoRow label="Timeout" value={`${cfg.connectionTimeout}s`} />
                  <InfoRow label="Failure Threshold" value={cfg.failureThreshold} />
                  <InfoRow label="Monitor Weekends" value={cfg.monitorWeekends ? 'Yes' : 'No'} />
                  {cfg.monitoringStartTime && <InfoRow label="Window Start" value={cfg.monitoringStartTime} />}
                  {cfg.monitoringEndTime && <InfoRow label="Window End" value={cfg.monitoringEndTime} />}
                </div>
              ) : <p className="text-sm text-slate-400">No monitoring config.</p>}
            </Section>
          </Card>

          {/* Recent check history */}
          <Card>
            <Section title={`Check History (${sortedChecks.length} checks · newest first)`}>
              {sortedChecks.length === 0 ? (
                <p className="text-sm text-slate-400 py-4 text-center">No checks recorded yet.</p>
              ) : (
                <div className="overflow-auto" style={{ maxHeight: '360px' }}>
                  <table className="w-full text-xs" style={{ minWidth: '520px' }}>
                    <thead className="sticky top-0 bg-white z-10">
                      <tr className="border-b border-slate-100">
                        <th className="text-left pb-2 pt-1 text-slate-400 font-medium whitespace-nowrap">Date / Time ▼</th>
                        <th className="text-left pb-2 pt-1 text-slate-400 font-medium">Status</th>
                        <th className="text-right pb-2 pt-1 text-slate-400 font-medium whitespace-nowrap">Response</th>
                        <th className="text-left pb-2 pt-1 text-slate-400 font-medium pl-4">Message</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedChecks.map((c: any) => (
                        <tr key={c.id} className="border-b border-slate-50 hover:bg-slate-50 transition-colors">
                          <td className="py-1.5 font-mono text-slate-500 whitespace-nowrap pr-4">
                            {format(new Date(c.checkedAt), 'dd/MM/yyyy HH:mm:ss')}
                          </td>
                          <td className="py-1.5 whitespace-nowrap">
                            {c.status === 'SUCCESS'
                              ? <span className="inline-flex items-center gap-1 text-green-600"><CheckCircle2 size={11} />UP</span>
                              : c.status === 'DEGRADED'
                                ? <span className="inline-flex items-center gap-1 text-orange-500"><AlertTriangle size={11} />DEGRADED</span>
                                : <span className="inline-flex items-center gap-1 text-red-600"><XCircle size={11} />DOWN</span>}
                          </td>
                          <td className={`py-1.5 text-right font-mono whitespace-nowrap ${(c.responseTime || 0) > 2000 ? 'text-orange-600' : 'text-slate-600'}`}>
                            {c.responseTime != null ? `${c.responseTime}ms` : '—'}
                          </td>
                          <td className="py-1.5 pl-4 text-slate-500 max-w-xs truncate">
                            {c.errorMessage || c.statusCode || ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Section>
          </Card>
        </div>

        {/* Right column */}
        <div className="space-y-6">
          {/* Responsible */}
          <Card>
            <Section title="Responsible Contact">
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <User size={14} className="text-slate-400" />
                  <span className="text-sm text-slate-700 font-medium">{r.responsibleName || '—'}</span>
                </div>
                <div className="flex items-center gap-2">
                  <Mail size={14} className="text-slate-400" />
                  <a href={`mailto:${r.responsibleEmail}`} className="text-sm text-blue-600 hover:underline">{r.responsibleEmail}</a>
                </div>
              </div>
            </Section>
          </Card>

          {/* Open incidents */}
          <Card>
            <Section title="Active Incidents">
              {openIncidents.length === 0 ? (
                <p className="text-sm text-slate-400 py-2 text-center">No active incidents</p>
              ) : (
                <div className="space-y-2">
                  {openIncidents.map((inc: any) => (
                    <div key={inc.id} className="p-3 rounded-lg border border-red-100 bg-red-50 cursor-pointer hover:bg-red-100 transition-colors" onClick={() => navigate(`/incidents/${inc.id}`)}>
                      <div className="flex items-center justify-between mb-1">
                        <StatusBadge status={inc.severity} size="sm" />
                        <StatusBadge status={inc.status} size="sm" />
                      </div>
                      <p className="text-xs text-slate-700 mt-1 line-clamp-2">{inc.title}</p>
                      <p className="text-xs text-slate-400 mt-1">{formatDistanceToNow(new Date(inc.detectedAt), { addSuffix: true })}</p>
                    </div>
                  ))}
                </div>
              )}
            </Section>
          </Card>

          {/* Meta */}
          <Card>
            <Section title="Details">
              <InfoRow label="Resource ID" value={<span className="font-mono text-xs text-slate-400">{r.id?.slice(0, 8)}…</span>} />
              <InfoRow label="Category" value={r.category} />
              <InfoRow label="Created" value={r.createdAt ? format(new Date(r.createdAt), 'dd MMM yyyy') : '—'} />
              <InfoRow label="Last Updated" value={r.updatedAt ? formatDistanceToNow(new Date(r.updatedAt), { addSuffix: true }) : '—'} />
              <InfoRow
                label="Next Check"
                value={cfg?.nextCheckAt
                  ? formatDistanceToNow(new Date(cfg.nextCheckAt), { addSuffix: true })
                  : '—'}
              />
            </Section>
          </Card>
        </div>
      </div>
    </div>
  );
}
