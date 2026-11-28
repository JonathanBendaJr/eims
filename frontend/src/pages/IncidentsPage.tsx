import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Eye, CheckCircle, ChevronDown } from 'lucide-react';
import { Card } from '../components/ui/Card';
import { DataTable, Pagination } from '../components/ui/Table';
import { StatusBadge } from '../components/ui/StatusBadge';
import { PageLoader } from '../components/ui/LoadingSpinner';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { incidentsApi } from '../lib/api';
import { format } from 'date-fns';
import toast from 'react-hot-toast';

export function IncidentsPage() {
  const [incidents, setIncidents] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [statusFilter, setStatusFilter] = useState('');
  const [severityFilter, setSeverityFilter] = useState('');
  const [search, setSearch] = useState('');
  const [acknowledgeTarget, setAcknowledgeTarget] = useState<string | null>(null);
  const [acknowledging, setAcknowledging] = useState(false);
  const navigate = useNavigate();
  const LIMIT = 20;

  const loadIncidents = async () => {
    setLoading(true);
    try {
      const { data } = await incidentsApi.getAll({
        page,
        limit: LIMIT,
        status: statusFilter || undefined,
        severity: severityFilter || undefined,
        search: search || undefined,
      });
      setIncidents(data.data);
      setTotal(data.pagination.total);
    } catch {}
    setLoading(false);
  };

  useEffect(() => { loadIncidents(); }, [page, statusFilter, severityFilter, search]);

  const handleAcknowledge = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setAcknowledgeTarget(id);
  };

  const confirmAcknowledge = async () => {
    if (!acknowledgeTarget) return;
    setAcknowledging(true);
    try {
      await incidentsApi.acknowledge(acknowledgeTarget);
      toast.success('Incident acknowledged');
      setAcknowledgeTarget(null);
      loadIncidents();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to acknowledge');
    }
    setAcknowledging(false);
  };

  const columns = [
    {
      key: 'incidentNumber',
      header: 'Incident #',
      render: (inc: any) => (
        <span className="font-mono text-sm text-blue-600 font-medium">{inc.incidentNumber}</span>
      ),
    },
    {
      key: 'title',
      header: 'Title',
      render: (inc: any) => (
        <div>
          <div className="text-sm font-medium text-slate-800">{inc.title}</div>
          <div className="text-xs text-slate-400">{inc.resource?.name}</div>
        </div>
      ),
    },
    {
      key: 'severity',
      header: 'Severity',
      render: (inc: any) => <StatusBadge status={inc.severity} />,
    },
    {
      key: 'status',
      header: 'Status',
      render: (inc: any) => <StatusBadge status={inc.status} />,
    },
    {
      key: 'detectedAt',
      header: 'Detected',
      render: (inc: any) => (
        <span className="text-xs text-slate-500">{format(new Date(inc.detectedAt), 'MMM dd, HH:mm')}</span>
      ),
    },
    {
      key: 'responsibleName',
      header: 'Responsible',
      render: (inc: any) => <span className="text-sm text-slate-600">{inc.responsibleName}</span>,
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (inc: any) => (
        <div className="flex items-center gap-1">
          <button
            onClick={(e) => { e.stopPropagation(); navigate(`/incidents/${inc.id}`); }}
            className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded transition-colors"
            title="View"
          >
            <Eye size={14} />
          </button>
          {inc.status === 'OPEN' && (
            <button
              onClick={(e) => handleAcknowledge(inc.id, e)}
              className="p-1.5 text-slate-400 hover:text-green-600 hover:bg-green-50 rounded transition-colors"
              title="Acknowledge"
            >
              <CheckCircle size={14} />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Filters */}
      <Card padding="sm">
        <div className="flex items-center gap-3 flex-wrap">
          <input
            type="text"
            placeholder="Search incidents..."
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 w-64"
          />
          <select
            value={statusFilter}
            onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">All Statuses</option>
            <option value="OPEN">Open</option>
            <option value="ACKNOWLEDGED">Acknowledged</option>
            <option value="INVESTIGATING">Investigating</option>
            <option value="RESOLVED">Resolved</option>
            <option value="CLOSED">Closed</option>
          </select>
          <select
            value={severityFilter}
            onChange={(e) => { setSeverityFilter(e.target.value); setPage(1); }}
            className="border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">All Severities</option>
            <option value="CRITICAL">Critical</option>
            <option value="HIGH">High</option>
            <option value="MEDIUM">Medium</option>
            <option value="LOW">Low</option>
          </select>
          <span className="ml-auto text-xs text-slate-400">{total} incidents</span>
        </div>
      </Card>

      {/* Table */}
      <Card padding="none">
        <DataTable
          columns={columns}
          data={incidents}
          keyExtractor={(i) => i.id}
          isLoading={loading}
          emptyMessage="No incidents found"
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

      <ConfirmModal
        open={!!acknowledgeTarget}
        title="Acknowledge Incident"
        message="Are you sure you want to acknowledge this incident? This will mark it as acknowledged."
        confirmLabel="Acknowledge"
        variant="warning"
        loading={acknowledging}
        onConfirm={confirmAcknowledge}
        onCancel={() => setAcknowledgeTarget(null)}
      />
    </div>
  );
}

export function IncidentDetailPage() {
  const navigate = useNavigate();
  const [incident, setIncident] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [note, setNote] = useState('');
  const [newStatus, setNewStatus] = useState('');

  const [confirmingStatus, setConfirmingStatus] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const id = window.location.pathname.split('/').pop()!;

  useEffect(() => {
    incidentsApi.getById(id)
      .then(({ data }) => setIncident(data.data))
      .catch(() => navigate('/incidents'))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <PageLoader />;
  if (!incident) return null;

  const handleAddNote = async () => {
    if (!note.trim()) return;
    try {
      await incidentsApi.addNote(id, note);
      toast.success('Note added');
      setNote('');
      const { data } = await incidentsApi.getById(id);
      setIncident(data.data);
    } catch {
      toast.error('Failed to add note');
    }
  };

  const handleUpdateStatus = () => {
    if (!newStatus) return;
    setConfirmingStatus(true);
  };

  const confirmUpdateStatus = async () => {
    setUpdatingStatus(true);
    try {
      await incidentsApi.updateStatus(id, { status: newStatus });
      toast.success('Status updated');
      const { data } = await incidentsApi.getById(id);
      setIncident(data.data);
      setNewStatus('');
      setConfirmingStatus(false);
    } catch {
      toast.error('Failed to update status');
    }
    setUpdatingStatus(false);
  };

  const downtimeFormatted = incident.totalDowntimeSeconds
    ? `${Math.floor(incident.totalDowntimeSeconds / 60)}m ${incident.totalDowntimeSeconds % 60}s`
    : 'Ongoing';

  return (
    <div className="space-y-5 max-w-5xl">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-3">
            <button onClick={() => navigate('/incidents')} className="text-blue-600 hover:underline text-sm">
              ← Incidents
            </button>
            <span className="text-slate-300">/</span>
            <span className="text-sm font-mono text-slate-600">{incident.incidentNumber}</span>
          </div>
          <h2 className="text-xl font-bold text-slate-800 mt-2">{incident.title}</h2>
        </div>
        <StatusBadge status={incident.severity} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Main info */}
        <div className="lg:col-span-2 space-y-5">
          <Card>
            <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide mb-4">Incident Details</h3>
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              {[
                ['Status', <StatusBadge status={incident.status} />],
                ['Severity', <StatusBadge status={incident.severity} />],
                ['Resource', incident.resource?.name],
                ['Resource Type', incident.resource?.resourceType?.replace('_', ' ')],
                ['Detected At', incident.detectedAt ? format(new Date(incident.detectedAt), 'PPpp') : 'N/A'],
                ['Resolved At', incident.resolvedAt ? format(new Date(incident.resolvedAt), 'PPpp') : 'Open'],
                ['Total Downtime', downtimeFormatted],
                ['Failed Attempts', incident.failedAttempts],
                ['Responsible', incident.responsibleName],
                ['Assigned Tech', incident.assignedTech?.fullName || 'Unassigned'],
                ['Error Code', incident.errorCode || '—'],
              ].map(([label, value]) => (
                <div key={label as string}>
                  <dt className="text-slate-500">{label as string}</dt>
                  <dd className="font-medium text-slate-800 mt-0.5">{value as any}</dd>
                </div>
              ))}
            </dl>
            {incident.errorMessage && (
              <div className="mt-4 bg-red-50 border border-red-200 rounded-lg p-3">
                <p className="text-xs font-medium text-red-700 mb-1">Error Message</p>
                <p className="text-sm text-red-800 font-mono">{incident.errorMessage}</p>
              </div>
            )}
          </Card>

          {/* Notes */}
          <Card>
            <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide mb-4">Investigation Notes</h3>
            <div className="space-y-3 mb-4 max-h-64 overflow-y-auto">
              {incident.notes?.length === 0 ? (
                <p className="text-sm text-slate-400">No notes yet.</p>
              ) : (
                incident.notes?.map((n: any) => (
                  <div key={n.id} className="bg-slate-50 rounded-lg p-3">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium text-slate-600">{n.user?.fullName}</span>
                      <span className="text-xs text-slate-400">{format(new Date(n.createdAt), 'MMM dd, HH:mm')}</span>
                    </div>
                    <p className="text-sm text-slate-700">{n.note}</p>
                  </div>
                ))
              )}
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Add investigation note..."
                className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                onKeyDown={(e) => e.key === 'Enter' && handleAddNote()}
              />
              <button
                onClick={handleAddNote}
                className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700"
              >
                Add
              </button>
            </div>
          </Card>
        </div>

        {/* Sidebar actions */}
        <div className="space-y-5">
          <Card>
            <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide mb-4">Update Status</h3>
            <select
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 mb-3"
            >
              <option value="">Select new status...</option>
              <option value="ACKNOWLEDGED">Acknowledged</option>
              <option value="INVESTIGATING">Investigating</option>
              <option value="RESOLVED">Resolved</option>
              <option value="CLOSED">Closed</option>
            </select>
            <button
              onClick={handleUpdateStatus}
              disabled={!newStatus}
              className="w-full py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-slate-200 disabled:text-slate-400 text-white rounded-lg text-sm font-medium"
            >
              Update Status
            </button>
          </Card>

          <Card>
            <h3 className="text-sm font-semibold text-slate-600 uppercase tracking-wide mb-3">Timeline</h3>
            <div className="space-y-2 text-xs">
              {incident.detectedAt && (
                <div className="flex gap-2">
                  <div className="w-2 h-2 bg-red-500 rounded-full mt-1 flex-shrink-0" />
                  <div>
                    <div className="font-medium text-slate-700">Detected</div>
                    <div className="text-slate-400">{format(new Date(incident.detectedAt), 'MMM dd, HH:mm:ss')}</div>
                  </div>
                </div>
              )}
              {incident.acknowledgedAt && (
                <div className="flex gap-2">
                  <div className="w-2 h-2 bg-yellow-500 rounded-full mt-1 flex-shrink-0" />
                  <div>
                    <div className="font-medium text-slate-700">Acknowledged</div>
                    <div className="text-slate-400">{format(new Date(incident.acknowledgedAt), 'MMM dd, HH:mm:ss')}</div>
                  </div>
                </div>
              )}
              {incident.resolvedAt && (
                <div className="flex gap-2">
                  <div className="w-2 h-2 bg-green-500 rounded-full mt-1 flex-shrink-0" />
                  <div>
                    <div className="font-medium text-slate-700">Resolved</div>
                    <div className="text-slate-400">{format(new Date(incident.resolvedAt), 'MMM dd, HH:mm:ss')}</div>
                  </div>
                </div>
              )}
            </div>
          </Card>
        </div>
      </div>

      <ConfirmModal
        open={confirmingStatus}
        title="Update Incident Status"
        message={<>Are you sure you want to change the status to <strong>{newStatus}</strong>?</>}
        confirmLabel="Update Status"
        variant="warning"
        loading={updatingStatus}
        onConfirm={confirmUpdateStatus}
        onCancel={() => setConfirmingStatus(false)}
      />
    </div>
  );
}
