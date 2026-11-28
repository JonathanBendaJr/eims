import React, { useEffect, useState } from 'react';
import { Card } from '../components/ui/Card';
import { DataTable, Pagination } from '../components/ui/Table';
import { auditApi } from '../lib/api';
import { format } from 'date-fns';

export function AuditPage() {
  const [logs, setLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [module, setModule] = useState('');
  const LIMIT = 25;

  const loadLogs = async () => {
    setLoading(true);
    try {
      const { data } = await auditApi.getLogs({ page, limit: LIMIT, search: search || undefined, module: module || undefined });
      setLogs(data.data);
      setTotal(data.pagination.total);
    } catch {}
    setLoading(false);
  };

  useEffect(() => { loadLogs(); }, [page, search, module]);

  const ACTION_COLORS: Record<string, string> = {
    LOGIN: 'bg-green-50 text-green-700',
    LOGOUT: 'bg-slate-50 text-slate-600',
    LOGIN_FAILED: 'bg-red-50 text-red-700',
    CREATE_RESOURCE: 'bg-blue-50 text-blue-700',
    UPDATE_RESOURCE: 'bg-orange-50 text-orange-700',
    DELETE_RESOURCE: 'bg-red-50 text-red-700',
    CREATE_USER: 'bg-blue-50 text-blue-700',
    DELETE_USER: 'bg-red-50 text-red-700',
    MANUAL_CHECK: 'bg-purple-50 text-purple-700',
    UPDATE_SETTINGS: 'bg-yellow-50 text-yellow-700',
    ACKNOWLEDGE_INCIDENT: 'bg-teal-50 text-teal-700',
  };

  const columns = [
    {
      key: 'createdAt',
      header: 'Time',
      render: (l: any) => <span className="text-xs font-mono text-slate-500">{format(new Date(l.createdAt), 'MM/dd HH:mm:ss')}</span>,
    },
    {
      key: 'userEmail',
      header: 'User',
      render: (l: any) => (
        <div>
          <div className="text-sm font-medium text-slate-700">{l.user?.fullName || 'System'}</div>
          <div className="text-xs text-slate-400">{l.userEmail}</div>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      render: (l: any) => (
        <span className={`text-xs px-2 py-1 rounded font-mono font-medium ${ACTION_COLORS[l.action] || 'bg-slate-50 text-slate-600'}`}>
          {l.action}
        </span>
      ),
    },
    { key: 'module', header: 'Module', render: (l: any) => <span className="text-xs text-slate-600 capitalize">{l.module}</span> },
    { key: 'resourceName', header: 'Resource', render: (l: any) => <span className="text-xs text-slate-600">{l.resourceName || '—'}</span> },
    { key: 'ipAddress', header: 'IP', render: (l: any) => <span className="text-xs font-mono text-slate-400">{l.ipAddress || '—'}</span> },
  ];

  return (
    <div className="space-y-5">
      <Card padding="sm">
        <div className="flex items-center gap-3 flex-wrap">
          <input
            type="text"
            placeholder="Search..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 w-64"
          />
          <select value={module} onChange={(e) => { setModule(e.target.value); setPage(1); }} className="border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
            <option value="">All Modules</option>
            <option value="auth">Authentication</option>
            <option value="resources">Resources</option>
            <option value="users">Users</option>
            <option value="incidents">Incidents</option>
            <option value="monitoring">Monitoring</option>
            <option value="settings">Settings</option>
            <option value="notifications">Notifications</option>
          </select>
          <span className="ml-auto text-xs text-slate-400">{total} records</span>
        </div>
      </Card>
      <Card padding="none">
        <DataTable columns={columns} data={logs} keyExtractor={(l) => l.id} isLoading={loading} emptyMessage="No audit logs found" />
        {total > LIMIT && <Pagination page={page} totalPages={Math.ceil(total / LIMIT)} total={total} limit={LIMIT} onPageChange={setPage} />}
      </Card>
    </div>
  );
}
