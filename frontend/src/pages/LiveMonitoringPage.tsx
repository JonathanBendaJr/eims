import React, { useEffect, useState, useRef } from 'react';
import { RefreshCw, Play, Eye, Bell, BellOff, XCircle, CheckCircle2, AlertTriangle, X, Monitor } from 'lucide-react';
import { StatusBadge, CriticalityBadge } from '../components/ui/StatusBadge';
import { DataTable } from '../components/ui/Table';
import { Card } from '../components/ui/Card';
import { monitoringApi } from '../lib/api';
import { format, formatDistanceToNow } from 'date-fns';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { io } from 'socket.io-client';

interface StatusNotification {
  id: string;
  resourceName: string;
  resourceType: string;
  previousStatus: string;
  newStatus: string;
  timestamp: string;
  read: boolean;
}

export function LiveMonitoringPage() {
  const [resources, setResources] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [lastUpdate, setLastUpdate] = useState(new Date());
  const [notifications, setNotifications] = useState<StatusNotification[]>([]);
  const [bellOpen, setBellOpen] = useState(false);
  const bellRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  const unreadCount = notifications.filter((n) => !n.read).length;

  const loadLive = async () => {
    try {
      const { data } = await monitoringApi.getLive();
      setResources(data.data);
      setLastUpdate(new Date());
    } catch {}
    setLoading(false);
  };

  const handleStatusChange = (event: {
    resourceId: string; resourceName: string; resourceType: string;
    previousStatus: string; newStatus: string; timestamp: string;
  }) => {
    const notif: StatusNotification = {
      id: `${event.resourceId}-${event.timestamp}`,
      resourceName: event.resourceName,
      resourceType: event.resourceType,
      previousStatus: event.previousStatus,
      newStatus: event.newStatus,
      timestamp: event.timestamp,
      read: false,
    };

    setNotifications((prev) => [notif, ...prev].slice(0, 50));

    // Show toast pop-up
    if (event.newStatus === 'DOWN') {
      toast.custom(
        (t) => (
          <div className={`flex items-start gap-3 bg-white border border-red-200 shadow-xl rounded-xl px-4 py-3 max-w-sm ${t.visible ? 'animate-enter' : 'animate-leave'}`}>
            <div className="p-1.5 bg-red-100 rounded-lg shrink-0 mt-0.5">
              <XCircle size={16} className="text-red-600" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-800">Resource Offline</p>
              <p className="text-xs text-slate-500 truncate">{event.resourceName}</p>
              <p className="text-xs text-red-600 font-medium mt-0.5">Status changed to DOWN</p>
            </div>
            <button onClick={() => toast.dismiss(t.id)} className="text-slate-300 hover:text-slate-500 shrink-0">
              <X size={14} />
            </button>
          </div>
        ),
        { duration: 8000, position: 'top-right' },
      );
    } else if (event.newStatus === 'UP' && event.previousStatus === 'DOWN') {
      toast.custom(
        (t) => (
          <div className={`flex items-start gap-3 bg-white border border-green-200 shadow-xl rounded-xl px-4 py-3 max-w-sm ${t.visible ? 'animate-enter' : 'animate-leave'}`}>
            <div className="p-1.5 bg-green-100 rounded-lg shrink-0 mt-0.5">
              <CheckCircle2 size={16} className="text-green-600" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-800">Resource Restored</p>
              <p className="text-xs text-slate-500 truncate">{event.resourceName}</p>
              <p className="text-xs text-green-600 font-medium mt-0.5">Back online</p>
            </div>
            <button onClick={() => toast.dismiss(t.id)} className="text-slate-300 hover:text-slate-500 shrink-0">
              <X size={14} />
            </button>
          </div>
        ),
        { duration: 6000, position: 'top-right' },
      );
    } else if (event.newStatus === 'DEGRADED') {
      toast.custom(
        (t) => (
          <div className={`flex items-start gap-3 bg-white border border-amber-200 shadow-xl rounded-xl px-4 py-3 max-w-sm ${t.visible ? 'animate-enter' : 'animate-leave'}`}>
            <div className="p-1.5 bg-amber-100 rounded-lg shrink-0 mt-0.5">
              <AlertTriangle size={16} className="text-amber-600" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-800">Resource Degraded</p>
              <p className="text-xs text-slate-500 truncate">{event.resourceName}</p>
              <p className="text-xs text-amber-600 font-medium mt-0.5">Metrics threshold exceeded</p>
            </div>
            <button onClick={() => toast.dismiss(t.id)} className="text-slate-300 hover:text-slate-500 shrink-0">
              <X size={14} />
            </button>
          </div>
        ),
        { duration: 6000, position: 'top-right' },
      );
    }
  };

  // Close bell dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (bellRef.current && !bellRef.current.contains(e.target as Node)) {
        setBellOpen(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  useEffect(() => {
    loadLive();

    const socket = io('/', { path: '/ws' });
    socket.on('connect', () => socket.emit('subscribe:monitoring'));
    socket.on('monitoring:update', loadLive);
    socket.on('resource:status_change', handleStatusChange);

    const interval = setInterval(loadLive, 15000);
    return () => {
      socket.disconnect();
      clearInterval(interval);
    };
  }, []);

  const handleManualCheck = async (id: string, name: string) => {
    try {
      await monitoringApi.triggerCheck(id);
      toast.success(`Manual check triggered for ${name}`);
      setTimeout(loadLive, 3000);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to trigger check');
    }
  };

  const filtered = resources.filter((r) => {
    const matchSearch = !search || r.name.toLowerCase().includes(search.toLowerCase()) ||
      (r.serviceConfig?.url || '').toLowerCase().includes(search.toLowerCase());
    const matchStatus = !statusFilter || r.currentStatus === statusFilter;
    const matchType = !typeFilter || r.resourceType === typeFilter;
    return matchSearch && matchStatus && matchType;
  });

  const stats = {
    total: resources.length,
    up: resources.filter((r) => r.currentStatus === 'UP').length,
    down: resources.filter((r) => r.currentStatus === 'DOWN').length,
    degraded: resources.filter((r) => r.currentStatus === 'DEGRADED').length,
  };

  const columns = [
    {
      key: 'name',
      header: 'Resource',
      render: (r: any) => (
        <div>
          <div className="font-medium text-slate-800">{r.name}</div>
          <div className="text-xs text-slate-400">{r.resourceType.replace('_', ' ')}</div>
        </div>
      ),
    },
    {
      key: 'host',
      header: 'Host / URL',
      render: (r: any) => (
        <span className="text-xs font-mono text-slate-600 truncate block max-w-xs">
          {r.resourceType === 'WEB_SERVICE'
            ? (r.serviceConfig?.url || '—')
            : r.resourceType === 'DATABASE'
              ? (r.databaseConfig?.hostname ? `${r.databaseConfig.hostname}:${r.databaseConfig.port}` : '—')
              : (r.networkConfig?.hostname || '—')}
        </span>
      ),
    },
    {
      key: 'currentStatus',
      header: 'Status',
      render: (r: any) => <StatusBadge status={r.currentStatus} pulse={r.currentStatus === 'DOWN'} />,
    },
    {
      key: 'lastResponseTime',
      header: 'Response Time',
      render: (r: any) => (
        <span className={`text-sm font-mono ${r.lastResponseTime > 2000 ? 'text-orange-600' : 'text-slate-700'}`}>
          {r.lastResponseTime ? `${r.lastResponseTime}ms` : '—'}
        </span>
      ),
    },
    {
      key: 'lastCheckedAt',
      header: 'Last Checked',
      render: (r: any) => (
        <span className="text-xs text-slate-500">
          {r.lastCheckedAt ? format(new Date(r.lastCheckedAt), 'HH:mm:ss') : 'Never'}
        </span>
      ),
    },
    {
      key: 'criticality',
      header: 'Criticality',
      render: (r: any) => <CriticalityBadge value={r.criticality} />,
    },
    {
      key: 'responsibleName',
      header: 'Responsible',
      render: (r: any) => <span className="text-sm text-slate-600">{r.responsibleName}</span>,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (r: any) => (
        <div className="flex items-center gap-1">
          <button
            onClick={(e) => { e.stopPropagation(); navigate(`/resources/${r.id}`); }}
            className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
            title="View details"
          >
            <Eye size={14} />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); handleManualCheck(r.id, r.name); }}
            className="p-1.5 text-slate-400 hover:text-green-600 hover:bg-green-50 rounded transition-colors"
            title="Manual check"
          >
            <Play size={14} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Summary bar */}
      <div className="grid grid-cols-4 gap-4">
        {[
          { label: 'Total Monitored', value: stats.total, color: 'bg-blue-50 text-blue-700' },
          { label: 'Online', value: stats.up, color: 'bg-green-50 text-green-700' },
          { label: 'Offline', value: stats.down, color: 'bg-red-50 text-red-700' },
          { label: 'Degraded', value: stats.degraded, color: 'bg-orange-50 text-orange-700' },
        ].map((s) => (
          <div key={s.label} className={`rounded-xl p-4 ${s.color}`}>
            <div className="text-2xl font-bold">{s.value}</div>
            <div className="text-xs font-medium mt-0.5">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <Card padding="sm">
        <div className="flex items-center gap-3 flex-wrap">
          <input
            type="text"
            placeholder="Search resources..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 w-64"
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">All Statuses</option>
            <option value="UP">Online</option>
            <option value="DOWN">Offline</option>
            <option value="DEGRADED">Degraded</option>
            <option value="UNKNOWN">Unknown</option>
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">All Types</option>
            <option value="WEB_SERVICE">Web Services</option>
            <option value="DATABASE">Databases</option>
            <option value="NETWORK_DEVICE">Network Devices</option>
            <option value="SERVER">Servers</option>
          </select>
          <div className="ml-auto flex items-center gap-2 text-xs text-slate-400">
            <div className="w-2 h-2 bg-green-500 rounded-full status-pulse" />
            Live &mdash; Last update: {format(lastUpdate, 'HH:mm:ss')}
          </div>
          <button
            onClick={loadLive}
            className="p-2 text-slate-500 hover:text-blue-600 rounded-lg hover:bg-blue-50 transition-colors"
          >
            <RefreshCw size={16} />
          </button>

          {/* Notification Bell */}
          <div className="relative" ref={bellRef}>
            <button
              onClick={() => {
                setBellOpen((o) => !o);
                if (!bellOpen) {
                  setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
                }
              }}
              className="relative p-2 text-slate-500 hover:text-blue-600 rounded-lg hover:bg-blue-50 transition-colors"
              title="Notifications"
            >
              {unreadCount > 0 ? <Bell size={16} className="text-blue-600" /> : <Bell size={16} />}
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-0.5 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center leading-none">
                  {unreadCount > 99 ? '99+' : unreadCount}
                </span>
              )}
            </button>

            {bellOpen && (
              <div className="absolute right-0 top-full mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-2xl z-50 overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100">
                  <span className="text-sm font-semibold text-slate-800">Status Notifications</span>
                  {notifications.length > 0 && (
                    <button
                      onClick={() => setNotifications([])}
                      className="text-xs text-slate-400 hover:text-red-500 transition-colors"
                    >
                      Clear all
                    </button>
                  )}
                </div>
                <div className="max-h-96 overflow-y-auto divide-y divide-slate-50">
                  {notifications.length === 0 ? (
                    <div className="px-4 py-8 text-center text-slate-400 text-sm">
                      <Monitor size={24} className="mx-auto mb-2 opacity-30" />
                      No notifications yet
                    </div>
                  ) : (
                    notifications.map((n) => {
                      const isDown = n.newStatus === 'DOWN';
                      const isUp = n.newStatus === 'UP';
                      const isDegraded = n.newStatus === 'DEGRADED';
                      return (
                        <div key={n.id} className={`px-4 py-3 ${!n.read ? 'bg-blue-50/40' : ''}`}>
                          <div className="flex items-start gap-2.5">
                            <div className={`mt-0.5 p-1 rounded-md shrink-0 ${isDown ? 'bg-red-100' : isUp ? 'bg-green-100' : isDegraded ? 'bg-amber-100' : 'bg-slate-100'}`}>
                              {isDown && <XCircle size={13} className="text-red-600" />}
                              {isUp && <CheckCircle2 size={13} className="text-green-600" />}
                              {isDegraded && <AlertTriangle size={13} className="text-amber-600" />}
                              {!isDown && !isUp && !isDegraded && <Monitor size={13} className="text-slate-500" />}
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-medium text-slate-800 truncate">{n.resourceName}</p>
                              <p className={`text-xs font-semibold mt-0.5 ${isDown ? 'text-red-600' : isUp ? 'text-green-600' : isDegraded ? 'text-amber-600' : 'text-slate-600'}`}>
                                {n.previousStatus} → {n.newStatus}
                              </p>
                              <p className="text-[11px] text-slate-400 mt-0.5">
                                {formatDistanceToNow(new Date(n.timestamp), { addSuffix: true })}
                              </p>
                            </div>
                            {!n.read && <div className="w-1.5 h-1.5 bg-blue-500 rounded-full mt-1.5 shrink-0" />}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* Table */}
      <Card padding="none">
        <DataTable
          columns={columns}
          data={filtered}
          keyExtractor={(r) => r.id}
          isLoading={loading}
          emptyMessage="No resources found matching your filters"
        />
      </Card>
    </div>
  );
}
