import React, { useEffect, useState } from 'react';
import { Card } from '../components/ui/Card';
import { DataTable, Pagination } from '../components/ui/Table';
import { notificationsApi } from '../lib/api';
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import { Mail, CheckCircle, XCircle, Loader } from 'lucide-react';

export function NotificationsPage() {
  const [config, setConfig] = useState<any>(null);
  const [logs, setLogs] = useState<any[]>([]);
  const [logTotal, setLogTotal] = useState(0);
  const [logPage, setLogPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testEmail, setTestEmail] = useState('');
  const [testResult, setTestResult] = useState<any>(null);
  const LIMIT = 15;

  // Form state
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [fromEmail, setFromEmail] = useState('');
  const [fromName, setFromName] = useState('EIMS Monitoring');

  const loadData = async () => {
    setLoading(true);
    try {
      const [configRes, logsRes] = await Promise.allSettled([
        notificationsApi.getEmailConfig(),
        notificationsApi.getLogs({ page: logPage, limit: LIMIT }),
      ]);

      if (configRes.status === 'fulfilled' && configRes.value.data.data) {
        const c = configRes.value.data.data;
        setConfig(c);
        setSmtpHost(c.smtpHost || '');
        setSmtpPort(String(c.smtpPort || 587));
        setSmtpSecure(c.smtpSecure || false);
        setSmtpUser(c.smtpUser || '');
        setFromEmail(c.fromEmail || '');
        setFromName(c.fromName || 'EIMS Monitoring');
      }

      if (logsRes.status === 'fulfilled') {
        setLogs(logsRes.value.data.data);
        setLogTotal(logsRes.value.data.pagination.total);
      }
    } catch {}
    setLoading(false);
  };

  useEffect(() => { loadData(); }, [logPage]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await notificationsApi.saveEmailConfig({ smtpHost, smtpPort: parseInt(smtpPort), smtpSecure, smtpUser: smtpUser || undefined, smtpPass: smtpPass || undefined, fromEmail, fromName });
      toast.success('Email configuration saved');
      setSmtpPass('');
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to save');
    }
    setSaving(false);
  };

  const handleTest = async () => {
    if (!testEmail) { toast.error('Enter test email address'); return; }
    setTesting(true);
    setTestResult(null);
    try {
      const { data } = await notificationsApi.testEmail({ smtpHost, smtpPort: parseInt(smtpPort), smtpSecure, smtpUser: smtpUser || undefined, smtpPass: smtpPass || undefined, fromEmail, fromName, testEmail });
      setTestResult(data.data);
    } catch (err: any) {
      setTestResult({ success: false, message: err.response?.data?.message || 'Test failed' });
    }
    setTesting(false);
  };

  const logColumns = [
    { key: 'createdAt', header: 'Time', render: (l: any) => <span className="text-xs text-slate-500">{format(new Date(l.createdAt), 'MM/dd HH:mm')}</span> },
    { key: 'recipientEmail', header: 'Recipient', render: (l: any) => <span className="text-sm text-slate-700">{l.recipientEmail}</span> },
    { key: 'subject', header: 'Subject', render: (l: any) => <span className="text-sm text-slate-600 truncate block max-w-xs">{l.subject}</span> },
    { key: 'notifType', header: 'Type', render: (l: any) => <span className={`text-xs px-2 py-0.5 rounded font-medium ${l.notifType === 'FAILURE' ? 'bg-red-50 text-red-700' : l.notifType === 'RECOVERY' ? 'bg-green-50 text-green-700' : 'bg-slate-50 text-slate-600'}`}>{l.notifType}</span> },
    { key: 'status', header: 'Status', render: (l: any) => <span className={`text-xs px-2 py-0.5 rounded font-medium ${l.status === 'SENT' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>{l.status}</span> },
  ];

  return (
    <div className="space-y-6 max-w-5xl">
      {/* SMTP Config */}
      <Card>
        <h3 className="text-base font-semibold text-slate-800 mb-5 flex items-center gap-2"><Mail size={18} /> Email (SMTP) Configuration</h3>
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">SMTP Host *</label>
              <input required value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="smtp.gmail.com" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Port</label>
              <input type="number" value={smtpPort} onChange={(e) => setSmtpPort(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Username</label>
              <input value={smtpUser} onChange={(e) => setSmtpUser(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Password {config?.hasPassword ? '(leave blank to keep existing)' : ''}</label>
              <input type="password" value={smtpPass} onChange={(e) => setSmtpPass(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder={config?.hasPassword ? '••••••••' : 'Enter password'} />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">From Email *</label>
              <input required type="email" value={fromEmail} onChange={(e) => setFromEmail(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">From Name</label>
              <input value={fromName} onChange={(e) => setFromName(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={smtpSecure} onChange={(e) => setSmtpSecure(e.target.checked)} className="rounded" /> Use TLS/SSL (port 465)</label>

          {/* Test email */}
          <div className="bg-slate-50 rounded-xl p-4 mt-2">
            <h4 className="text-sm font-medium text-slate-700 mb-3">Test Configuration</h4>
            <div className="flex gap-3">
              <input
                type="email"
                value={testEmail}
                onChange={(e) => setTestEmail(e.target.value)}
                placeholder="Send test to this email..."
                className="flex-1 border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button type="button" onClick={handleTest} disabled={testing} className="flex items-center gap-2 px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 rounded-lg text-sm font-medium disabled:opacity-50">
                {testing ? <Loader size={14} className="animate-spin" /> : <Mail size={14} />}
                Send Test
              </button>
            </div>
            {testResult && (
              <div className={`flex items-center gap-2 mt-3 text-sm ${testResult.success ? 'text-green-700' : 'text-red-700'}`}>
                {testResult.success ? <CheckCircle size={16} /> : <XCircle size={16} />}
                {testResult.message}
              </div>
            )}
          </div>

          <div className="flex justify-end">
            <button type="submit" disabled={saving} className="px-6 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium">
              {saving ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        </form>
      </Card>

      {/* Notification Logs */}
      <Card padding="none">
        <div className="px-6 py-4 border-b border-slate-100">
          <h3 className="text-base font-semibold text-slate-800">Notification History</h3>
        </div>
        <DataTable columns={logColumns} data={logs} keyExtractor={(l) => l.id} isLoading={loading} emptyMessage="No notification history" />
        {logTotal > LIMIT && <Pagination page={logPage} totalPages={Math.ceil(logTotal / LIMIT)} total={logTotal} limit={LIMIT} onPageChange={setLogPage} />}
      </Card>
    </div>
  );
}
