import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Plus, Eye, Pencil, Trash2, Play, Database, Globe, Network } from 'lucide-react';
import { Card } from '../components/ui/Card';
import { DataTable, Pagination } from '../components/ui/Table';
import { StatusBadge, CriticalityBadge } from '../components/ui/StatusBadge';
import { PageLoader } from '../components/ui/LoadingSpinner';
import { resourcesApi, monitoringApi } from '../lib/api';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';
import { AddResourceModal } from '../components/resources/AddResourceModal';
import { ConfirmModal } from '../components/ui/ConfirmModal';

export function ResourcesPage() {
  const [resources, setResources] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const LIMIT = 20;

  const typeFilter = searchParams.get('type') || '';

  const loadResources = async () => {
    setLoading(true);
    try {
      const { data } = await resourcesApi.getAll({
        page, limit: LIMIT,
        search: search || undefined,
        resourceType: typeFilter || undefined,
      });
      setResources(data.data);
      setTotal(data.pagination.total);
    } catch {}
    setLoading(false);
  };

  useEffect(() => { loadResources(); }, [page, search, typeFilter]);

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await resourcesApi.delete(deleteTarget.id);
      toast.success(`${deleteTarget.name} deleted`);
      setDeleteTarget(null);
      loadResources();
    } catch {
      toast.error('Failed to delete resource');
    }
    setDeleting(false);
  };

  const handleManualCheck = async (id: string, name: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await monitoringApi.triggerCheck(id);
      toast.success(`Check triggered for ${name}`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed');
    }
  };

  const getTypeIcon = (type: string) => {
    switch (type) {
      case 'DATABASE': return <Database size={14} className="text-purple-600" />;
      case 'WEB_SERVICE': return <Globe size={14} className="text-indigo-600" />;
      default: return <Network size={14} className="text-cyan-600" />;
    }
  };

  const columns = [
    {
      key: 'name',
      header: 'Resource',
      render: (r: any) => (
        <div className="flex items-start gap-2">
          {getTypeIcon(r.resourceType)}
          <div>
            <div className="font-medium text-slate-800">{r.name}</div>
            <div className="text-xs text-slate-400">{r.description?.slice(0, 50) || r.resourceType.replace('_', ' ')}</div>
          </div>
        </div>
      ),
    },
    {
      key: 'hostUrl',
      header: 'Host / URL',
      render: (r: any) => {
        let display = '—';
        if (r.resourceType === 'WEB_SERVICE') {
          display = r.serviceConfig?.url || '—';
        } else if (r.resourceType === 'DATABASE') {
          const h = r.databaseConfig?.hostname;
          const p = r.databaseConfig?.port;
          display = h ? (p ? `${h}:${p}` : h) : '—';
        } else if (r.networkConfig) {
          const h = r.networkConfig?.hostname;
          const p = r.networkConfig?.port;
          display = h ? (p ? `${h}:${p}` : h) : '—';
        }
        return (
          <span className="text-xs font-mono text-slate-500 max-w-[200px] truncate block" title={display}>
            {display}
          </span>
        );
      },
    },
    {
      key: 'currentStatus',
      header: 'Status',
      render: (r: any) => <StatusBadge status={r.currentStatus} pulse={r.currentStatus === 'DOWN'} />,
    },
    {
      key: 'criticality',
      header: 'Criticality',
      render: (r: any) => <CriticalityBadge value={r.criticality} />,
    },
    {
      key: 'lastResponseTime',
      header: 'Response',
      render: (r: any) => (
        <span className={`text-xs font-mono ${(r.lastResponseTime || 0) > 2000 ? 'text-orange-600' : 'text-slate-600'}`}>
          {r.lastResponseTime ? `${r.lastResponseTime}ms` : '—'}
        </span>
      ),
    },
    {
      key: 'lastCheckedAt',
      header: 'Last Check',
      render: (r: any) => (
        <span className="text-xs text-slate-500">
          {r.lastCheckedAt ? format(new Date(r.lastCheckedAt), 'MM/dd HH:mm') : 'Never'}
        </span>
      ),
    },
    {
      key: 'responsibleName',
      header: 'Responsible',
      render: (r: any) => <span className="text-sm text-slate-600">{r.responsibleName}</span>,
    },
    {
      key: 'actions',
      header: '',
      render: (r: any) => (
        <div className="flex items-center gap-1">
          <button onClick={(e) => { e.stopPropagation(); navigate(`/resources/${r.id}`); }} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded" title="View"><Eye size={14} /></button>
          {hasPermission('resources:update') && <button onClick={(e) => { e.stopPropagation(); navigate(`/resources/${r.id}/edit`); }} className="p-1.5 text-slate-400 hover:text-orange-600 hover:bg-orange-50 rounded" title="Edit"><Pencil size={14} /></button>}
          {hasPermission('monitoring:execute') && <button onClick={(e) => handleManualCheck(r.id, r.name, e)} className="p-1.5 text-slate-400 hover:text-green-600 hover:bg-green-50 rounded" title="Check"><Play size={14} /></button>}
          {hasPermission('resources:delete') && <button onClick={(e) => { e.stopPropagation(); setDeleteTarget({ id: r.id, name: r.name }); }} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded" title="Delete"><Trash2 size={14} /></button>}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <div />
        {hasPermission('resources:create') && (
          <button
            onClick={() => setShowModal(true)}
            className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium"
          >
            <Plus size={16} />
            Add Resource
          </button>
        )}
      </div>

      <Card padding="sm">
        <div className="flex items-center gap-3 flex-wrap">
          <input
            type="text"
            placeholder="Search resources..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 w-64"
          />
          {typeFilter && (
            <span className="text-xs bg-blue-50 text-blue-700 border border-blue-200 px-3 py-1 rounded-full">
              Type: {typeFilter.replace('_', ' ')}
            </span>
          )}
          <span className="ml-auto text-xs text-slate-400">{total} resources</span>
        </div>
      </Card>

      <Card padding="none">
        <DataTable
          columns={columns}
          data={resources}
          keyExtractor={(r) => r.id}
          isLoading={loading}
          emptyMessage="No resources found. Add your first resource to begin monitoring."
        />
        {total > LIMIT && (
          <Pagination
            page={page}
            totalPages={Math.ceil(total / LIMIT)}
            total={total}
            limit={LIMIT}
            onPageChange={setPage}
          />
        )}
      </Card>

      {showModal && (
        <AddResourceModal
          onClose={() => setShowModal(false)}
          onSuccess={() => { setShowModal(false); loadResources(); }}
        />
      )}

      <ConfirmModal
        open={!!deleteTarget}
        title="Delete Resource"
        message={<>Are you sure you want to delete <strong>{deleteTarget?.name}</strong>? This will permanently remove the resource and all its monitoring history. This action cannot be undone.</>}
        confirmLabel="Delete Resource"
        variant="danger"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
