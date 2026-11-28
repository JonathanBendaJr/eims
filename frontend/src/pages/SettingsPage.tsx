import React, { useEffect, useState } from 'react';
import { Card } from '../components/ui/Card';
import { ConfirmModal } from '../components/ui/ConfirmModal';
import { settingsApi, teamsApi, usersApi } from '../lib/api';
import toast from 'react-hot-toast';
import {
  Save, Database, Mail, Settings, AlertTriangle, CheckCircle,
  XCircle, Eye, EyeOff, RefreshCw, Send, Loader2, Users, Plus, Trash2, ChevronDown, ChevronRight, Image,
} from 'lucide-react';

// ─── reusable field components ───────────────────────────────────────────────

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-sm font-medium text-slate-700 mb-1">{label}</label>
      {children}
      {hint && <p className="text-xs text-slate-400 mt-1">{hint}</p>}
    </div>
  );
}

const inputCls = 'w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500';

function TextInput({ value, onChange, placeholder, type = 'text' }: { value: string; onChange: (v: string) => void; placeholder?: string; type?: string }) {
  return <input type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className={inputCls} />;
}

function NumberInput({ value, onChange, min }: { value: string; onChange: (v: string) => void; min?: string }) {
  return <input type="number" min={min} value={value} onChange={(e) => onChange(e.target.value)} className={inputCls} />;
}

function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <label className="flex items-center gap-3 cursor-pointer">
      <div
        onClick={() => onChange(!checked)}
        className={`relative w-10 h-6 rounded-full transition-colors ${checked ? 'bg-blue-600' : 'bg-slate-300'}`}
      >
        <span className={`absolute top-1 w-4 h-4 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : 'translate-x-1'}`} />
      </div>
      <span className="text-sm text-slate-700">{label}</span>
    </label>
  );
}

function PasswordInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={inputCls + ' pr-10'}
      />
      <button type="button" onClick={() => setShow(!show)} className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600">
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

function TestResult({ result }: { result: { success: boolean; error?: string; responseTime?: number; technicalDetails?: any } | null }) {
  if (!result) return null;
  return (
    <div className={`mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${result.success ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}`}>
      {result.success ? <CheckCircle size={16} className="mt-0.5 shrink-0" /> : <XCircle size={16} className="mt-0.5 shrink-0" />}
      <div>
        {result.success
          ? `Connected successfully${result.responseTime ? ` (${result.responseTime}ms)` : ''}${result.technicalDetails?.version ? ` — ${result.technicalDetails.version}` : ''}`
          : result.error || 'Connection failed'}
      </div>
    </div>
  );
}

// ─── tabs ─────────────────────────────────────────────────────────────────────

type Tab = 'general' | 'branding' | 'database' | 'smtp' | 'monitoring' | 'teams';

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'general',  label: 'General',            icon: <Settings size={15} /> },
  { id: 'branding', label: 'Branding',            icon: <Image size={15} /> },
  { id: 'database', label: 'Database Connection', icon: <Database size={15} /> },
  { id: 'smtp',     label: 'SMTP / Email',        icon: <Mail size={15} /> },
  { id: 'monitoring', label: 'Monitoring Defaults', icon: <RefreshCw size={15} /> },
  { id: 'teams',    label: 'Teams',               icon: <Users size={15} /> },
];

// ─── main page ────────────────────────────────────────────────────────────────

export function SettingsPage() {
  const [tab, setTab] = useState<Tab>('general');
  const [loading, setLoading] = useState(true);

  // ── teams ──
  const [teams, setTeams] = useState<any[]>([]);
  const [allUsers, setAllUsers] = useState<any[]>([]);
  const [expandedTeam, setExpandedTeam] = useState<string | null>(null);
  const [newTeamName, setNewTeamName] = useState('');
  const [newTeamDesc, setNewTeamDesc] = useState('');
  const [creatingTeam, setCreatingTeam] = useState(false);
  const [deleteTeamTarget, setDeleteTeamTarget] = useState<{ id: string; name: string } | null>(null);
  const [deletingTeam, setDeletingTeam] = useState(false);
  const [addMemberTeamId, setAddMemberTeamId] = useState<string | null>(null);
  const [addMemberUserId, setAddMemberUserId] = useState('');
  const [addMemberRole, setAddMemberRole] = useState('MEMBER');

  // ── branding ──
  const [brandingTitle, setBrandingTitle] = useState('LRA-EIMS');
  const [brandingLogo, setBrandingLogo] = useState('');
  const [savingBranding, setSavingBranding] = useState(false);

  // ── general ──
  const [orgName, setOrgName] = useState('');
  const [appName, setAppName] = useState('');
  const [timezone, setTimezone] = useState('UTC');
  const [defaultInterval, setDefaultInterval] = useState('5');
  const [defaultRetries, setDefaultRetries] = useState('3');
  const [defaultRetryInterval, setDefaultRetryInterval] = useState('30');
  const [defaultTimeout, setDefaultTimeout] = useState('30');
  const [dataRetention, setDataRetention] = useState('90');
  const [savingGeneral, setSavingGeneral] = useState(false);

  // ── database connection ──
  const [dbHost, setDbHost] = useState('');
  const [dbPort, setDbPort] = useState('1433');
  const [dbName, setDbName] = useState('');
  const [dbUser, setDbUser] = useState('');
  const [dbPassword, setDbPassword] = useState('');
  const [dbEncrypt, setDbEncrypt] = useState(false);
  const [dbTrustCert, setDbTrustCert] = useState(true);
  const [savingDb, setSavingDb] = useState(false);
  const [testingDb, setTestingDb] = useState(false);
  const [dbTestResult, setDbTestResult] = useState<any>(null);
  const [dbRestartRequired, setDbRestartRequired] = useState(false);

  // ── smtp ──
  const [smtpHost, setSmtpHost] = useState('');
  const [smtpPort, setSmtpPort] = useState('587');
  const [smtpSecure, setSmtpSecure] = useState(false);
  const [smtpUser, setSmtpUser] = useState('');
  const [smtpPass, setSmtpPass] = useState('');
  const [smtpFromName, setSmtpFromName] = useState('EIMS Monitoring');
  const [smtpFromEmail, setSmtpFromEmail] = useState('');
  const [smtpCc, setSmtpCc] = useState('');
  const [smtpBcc, setSmtpBcc] = useState('');
  const [smtpHasExistingPass, setSmtpHasExistingPass] = useState(false);
  const [smtpTestRecipient, setSmtpTestRecipient] = useState('');
  const [savingSmtp, setSavingSmtp] = useState(false);
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [smtpTestResult, setSmtpTestResult] = useState<any>(null);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [genRes, dbRes, smtpRes, brandRes] = await Promise.all([
          settingsApi.get(),
          settingsApi.getDatabaseConnection(),
          settingsApi.getSmtp(),
          settingsApi.getBranding(),
        ]);

        const s = genRes.data.data;
        if (s.general) {
          setOrgName(s.general.orgName || '');
          setAppName(s.general.appName || '');
          setTimezone(s.general.timezone || 'UTC');
        }
        if (s.monitoring) {
          setDefaultInterval(String(s.monitoring.defaultMonitoringInterval || 5));
          setDefaultRetries(String(s.monitoring.defaultRetryAttempts || 3));
          setDefaultRetryInterval(String(s.monitoring.defaultRetryInterval || 30));
          setDefaultTimeout(String(s.monitoring.defaultConnectionTimeout || 30));
        }
        if (s.data) setDataRetention(String(s.data.dataRetentionDays || 90));

        const brand = brandRes.data.data;
        if (brand) {
          setBrandingTitle(brand.appTitle || 'LRA-EIMS');
          setBrandingLogo(brand.logoUrl || '');
        }

        const db = dbRes.data.data;
        setDbHost(db.host || '');
        setDbPort(String(db.port || 1433));
        setDbName(db.database || '');
        setDbUser(db.username || '');
        setDbEncrypt(db.encrypt || false);
        setDbTrustCert(db.trustServerCertificate !== false);

        const smtp = smtpRes.data.data;
        setSmtpHost(smtp.smtpHost || '');
        setSmtpPort(String(smtp.smtpPort || 587));
        setSmtpSecure(smtp.smtpSecure || false);
        setSmtpUser(smtp.smtpUser || '');
        setSmtpFromName(smtp.fromName || 'EIMS Monitoring');
        setSmtpFromEmail(smtp.fromEmail || '');
        setSmtpCc(smtp.defaultCc || '');
        setSmtpBcc(smtp.defaultBcc || '');
        setSmtpHasExistingPass(smtp.hasPassword || false);
      } catch {}
      setLoading(false);
    })();
  }, []);

  const loadTeams = async () => {
    try {
      const [teamsRes, usersRes] = await Promise.all([teamsApi.getAll(), usersApi.getAll({ limit: 200 })]);
      setTeams(teamsRes.data.data);
      setAllUsers(usersRes.data.data);
    } catch {}
  };

  useEffect(() => { if (tab === 'teams') loadTeams(); }, [tab]);

  const handleCreateTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTeamName.trim()) return;
    setCreatingTeam(true);
    try {
      await teamsApi.create({ name: newTeamName.trim(), description: newTeamDesc.trim() || undefined });
      toast.success('Team created');
      setNewTeamName(''); setNewTeamDesc('');
      loadTeams();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to create team');
    }
    setCreatingTeam(false);
  };

  const handleDeleteTeam = (id: string, name: string) => {
    setDeleteTeamTarget({ id, name });
  };

  const confirmDeleteTeam = async () => {
    if (!deleteTeamTarget) return;
    setDeletingTeam(true);
    try {
      await teamsApi.delete(deleteTeamTarget.id);
      toast.success('Team deleted');
      setDeleteTeamTarget(null);
      loadTeams();
    } catch { toast.error('Failed to delete team'); }
    setDeletingTeam(false);
  };

  const handleAddMember = async (teamId: string) => {
    if (!addMemberUserId) return;
    try {
      await teamsApi.addMember(teamId, { userId: addMemberUserId, role: addMemberRole });
      toast.success('Member added');
      setAddMemberTeamId(null); setAddMemberUserId(''); setAddMemberRole('MEMBER');
      loadTeams();
    } catch (err: any) { toast.error(err.response?.data?.message || 'Failed to add member'); }
  };

  const handleRemoveMember = async (teamId: string, userId: string) => {
    try {
      await teamsApi.removeMember(teamId, userId);
      toast.success('Member removed');
      loadTeams();
    } catch { toast.error('Failed to remove member'); }
  };

  const handleUpdateMemberRole = async (teamId: string, userId: string, role: string) => {
    try {
      await teamsApi.updateMember(teamId, userId, { role });
      toast.success('Role updated');
      loadTeams();
    } catch { toast.error('Failed to update role'); }
  };

  // ── branding: logo file picker ──
  const handleLogoFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast.error('Please select an image file'); return; }
    if (file.size > 2 * 1024 * 1024) { toast.error('Image must be under 2 MB'); return; }
    const reader = new FileReader();
    reader.onload = () => setBrandingLogo(reader.result as string);
    reader.readAsDataURL(file);
  };

  // ── save branding ──
  const saveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brandingTitle.trim()) { toast.error('Page title is required'); return; }
    setSavingBranding(true);
    try {
      await settingsApi.saveBranding({ appTitle: brandingTitle.trim(), logoUrl: brandingLogo });
      toast.success('Branding saved');
      document.title = brandingTitle.trim();
      if (brandingLogo) {
        const link = document.querySelector<HTMLLinkElement>("link[rel~='icon']") || document.createElement('link');
        link.rel = 'icon';
        link.href = brandingLogo;
        if (!link.parentNode) document.head.appendChild(link);
      }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save branding');
    }
    setSavingBranding(false);
  };

  // ── save general ──
  const saveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingGeneral(true);
    try {
      await settingsApi.update({
        orgName, appName, timezone,
        defaultMonitoringInterval: parseInt(defaultInterval),
        defaultRetryAttempts: parseInt(defaultRetries),
        defaultRetryInterval: parseInt(defaultRetryInterval),
        defaultConnectionTimeout: parseInt(defaultTimeout),
        dataRetentionDays: parseInt(dataRetention),
      });
      toast.success('Settings saved');
    } catch { toast.error('Failed to save settings'); }
    setSavingGeneral(false);
  };

  // ── save database ──
  const saveDatabase = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingDb(true);
    setDbTestResult(null);
    try {
      const res = await settingsApi.saveDatabaseConnection({
        host: dbHost, port: parseInt(dbPort), database: dbName,
        username: dbUser, password: dbPassword || undefined,
        encrypt: dbEncrypt, trustServerCertificate: dbTrustCert,
      });
      setDbRestartRequired(res.data.data?.restartRequired ?? true);
      toast.success('Database connection settings saved');
      setDbPassword('');
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save database settings');
    }
    setSavingDb(false);
  };

  const testDatabase = async () => {
    if (!dbHost || !dbName || !dbUser || !dbPassword) {
      toast.error('Enter host, database, username, and password to test');
      return;
    }
    setTestingDb(true);
    setDbTestResult(null);
    try {
      const res = await settingsApi.testDatabaseConnection({
        host: dbHost, port: parseInt(dbPort), database: dbName, username: dbUser, password: dbPassword,
      });
      setDbTestResult(res.data.data);
    } catch { setDbTestResult({ success: false, error: 'Request failed' }); }
    setTestingDb(false);
  };

  // ── save smtp ──
  const saveSmtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSmtp(true);
    setSmtpTestResult(null);
    try {
      await settingsApi.saveSmtp({
        smtpHost, smtpPort: parseInt(smtpPort), smtpSecure,
        smtpUser: smtpUser || undefined,
        smtpPass: smtpPass || undefined,
        fromEmail: smtpFromEmail, fromName: smtpFromName,
        defaultCc: smtpCc || undefined, defaultBcc: smtpBcc || undefined,
      });
      toast.success('SMTP settings saved');
      if (smtpPass) { setSmtpHasExistingPass(true); setSmtpPass(''); }
    } catch (err: any) {
      toast.error(err?.response?.data?.message || 'Failed to save SMTP settings');
    }
    setSavingSmtp(false);
  };

  const testSmtp = async () => {
    if (!smtpHost || !smtpFromEmail || !smtpTestRecipient) {
      toast.error('Enter SMTP host, from email, and recipient to test');
      return;
    }
    setTestingSmtp(true);
    setSmtpTestResult(null);
    try {
      const res = await settingsApi.testSmtp({
        smtpHost, smtpPort: parseInt(smtpPort), smtpSecure,
        smtpUser: smtpUser || undefined,
        smtpPass: smtpPass || undefined,
        fromEmail: smtpFromEmail, fromName: smtpFromName,
        testRecipient: smtpTestRecipient,
      });
      const r = res.data.data;
      setSmtpTestResult(r);
      if (r.success) toast.success('Test email sent!');
      else toast.error(r.error || 'Test failed');
    } catch { setSmtpTestResult({ success: false, error: 'Request failed' }); }
    setTestingSmtp(false);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-32 gap-2 text-slate-400 text-sm">
        <Loader2 size={16} className="animate-spin" /> Loading settings…
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-5">
      {/* Tab bar */}
      <div className="flex gap-1 border-b border-slate-200">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors -mb-px ${
              tab === t.id
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-600 hover:text-slate-800'
            }`}
          >
            {t.icon}{t.label}
          </button>
        ))}
      </div>

      {/* ── GENERAL ── */}
      {tab === 'general' && (
        <form onSubmit={saveGeneral} className="space-y-5">
          <Card>
            <h3 className="text-base font-semibold text-slate-800 mb-5">Organization</h3>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Organization Name">
                <TextInput value={orgName} onChange={setOrgName} />
              </Field>
              <Field label="System Name">
                <TextInput value={appName} onChange={setAppName} />
              </Field>
              <Field label="Timezone">
                <select value={timezone} onChange={(e) => setTimezone(e.target.value)} className={inputCls}>
                  <option value="UTC">UTC</option>
                  <option value="Africa/Monrovia">Africa/Monrovia (Liberia)</option>
                  <option value="America/New_York">America/New_York (EST)</option>
                  <option value="America/Chicago">America/Chicago (CST)</option>
                  <option value="America/Los_Angeles">America/Los_Angeles (PST)</option>
                  <option value="Europe/London">Europe/London (GMT)</option>
                  <option value="Europe/Paris">Europe/Paris (CET)</option>
                  <option value="Asia/Dubai">Asia/Dubai (GST)</option>
                  <option value="Africa/Lagos">Africa/Lagos (WAT)</option>
                </select>
              </Field>
            </div>
          </Card>

          <Card>
            <h3 className="text-base font-semibold text-slate-800 mb-1">Data Retention</h3>
            <p className="text-sm text-slate-500 mb-4">Monitoring check records older than this number of days are automatically pruned.</p>
            <div className="max-w-xs">
              <Field label="Keep History (days)">
                <NumberInput value={dataRetention} onChange={setDataRetention} min="7" />
              </Field>
            </div>
          </Card>

          <div className="flex justify-end">
            <button type="submit" disabled={savingGeneral} className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium">
              {savingGeneral ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              {savingGeneral ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      )}

      {/* ── BRANDING ── */}
      {tab === 'branding' && (
        <form onSubmit={saveBranding} className="space-y-5">
          <Card>
            <h3 className="text-base font-semibold text-slate-800 mb-1">Page Title</h3>
            <p className="text-sm text-slate-500 mb-4">
              This text appears in the browser tab and in the sidebar of the application.
            </p>
            <div className="max-w-sm">
              <Field label="Application Title">
                <TextInput
                  value={brandingTitle}
                  onChange={setBrandingTitle}
                  placeholder="LRA-EIMS"
                />
              </Field>
            </div>
          </Card>

          <Card>
            <h3 className="text-base font-semibold text-slate-800 mb-1">Logo</h3>
            <p className="text-sm text-slate-500 mb-4">
              Upload a logo image (PNG, JPG, SVG — max 2 MB). It will appear in the sidebar next to the application title.
            </p>

            <div className="flex items-start gap-6">
              {/* Preview */}
              <div className="flex-shrink-0">
                {brandingLogo ? (
                  <img
                    src={brandingLogo}
                    alt="Logo preview"
                    className="w-20 h-20 object-contain border border-slate-200 rounded-xl bg-slate-50 p-2"
                  />
                ) : (
                  <div className="w-20 h-20 border-2 border-dashed border-slate-300 rounded-xl flex flex-col items-center justify-center text-slate-400 gap-1">
                    <Image size={24} />
                    <span className="text-xs">No logo</span>
                  </div>
                )}
              </div>

              {/* Upload + clear */}
              <div className="flex flex-col gap-3">
                <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg text-sm text-slate-700 hover:bg-slate-50 transition-colors">
                  <Image size={15} />
                  Choose image…
                  <input type="file" accept="image/*" className="hidden" onChange={handleLogoFile} />
                </label>
                {brandingLogo && (
                  <button
                    type="button"
                    onClick={() => setBrandingLogo('')}
                    className="text-xs text-red-500 hover:underline text-left"
                  >
                    Remove logo
                  </button>
                )}
                <p className="text-xs text-slate-400">Recommended: square PNG or SVG, at least 64×64 px.</p>
              </div>
            </div>
          </Card>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingBranding}
              className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium"
            >
              {savingBranding ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              {savingBranding ? 'Saving…' : 'Save Branding'}
            </button>
          </div>
        </form>
      )}

      {/* ── DATABASE CONNECTION ── */}
      {tab === 'database' && (
        <form onSubmit={saveDatabase} className="space-y-5">
          {dbRestartRequired && (
            <div className="flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3 text-sm text-amber-800">
              <AlertTriangle size={16} className="mt-0.5 shrink-0" />
              <span>Settings saved. <strong>Restart the server</strong> for the new database connection to take effect.</span>
            </div>
          )}

          <Card>
            <h3 className="text-base font-semibold text-slate-800 mb-1">SQL Server Connection</h3>
            <p className="text-sm text-slate-500 mb-5">
              These settings are stored in the database and also written to <code className="bg-slate-100 px-1 rounded">.env</code> on save.
              A server restart is required for a new connection to take effect.
            </p>

            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2 sm:col-span-1">
                <Field label="Server Hostname / IP" hint="e.g. localhost or 192.168.1.10">
                  <TextInput value={dbHost} onChange={setDbHost} placeholder="localhost" />
                </Field>
              </div>
              <Field label="Port" hint="Default: 1433">
                <NumberInput value={dbPort} onChange={setDbPort} min="1" />
              </Field>
              <Field label="Database Name">
                <TextInput value={dbName} onChange={setDbName} placeholder="eims_db" />
              </Field>
              <Field label="Username">
                <TextInput value={dbUser} onChange={setDbUser} placeholder="sa" />
              </Field>
              <div className="col-span-2">
                <Field label="Password" hint="Leave blank to keep the existing password unchanged.">
                  <PasswordInput value={dbPassword} onChange={setDbPassword} placeholder="Enter new password…" />
                </Field>
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-3">
              <Toggle checked={dbEncrypt} onChange={setDbEncrypt} label="Encrypt connection (TLS)" />
              <Toggle checked={dbTrustCert} onChange={setDbTrustCert} label="Trust server certificate (disable for verified CA in production)" />
            </div>

            <TestResult result={dbTestResult} />
          </Card>

          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={testDatabase}
              disabled={testingDb}
              className="flex items-center gap-2 px-4 py-2 border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-700 rounded-lg text-sm font-medium"
            >
              {testingDb ? <Loader2 size={15} className="animate-spin" /> : <RefreshCw size={15} />}
              Test Connection
            </button>
            <button type="submit" disabled={savingDb} className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium">
              {savingDb ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              {savingDb ? 'Saving…' : 'Save Settings'}
            </button>
          </div>
        </form>
      )}

      {/* ── SMTP / EMAIL ── */}
      {tab === 'smtp' && (
        <form onSubmit={saveSmtp} className="space-y-5">
          <Card>
            <h3 className="text-base font-semibold text-slate-800 mb-1">SMTP Configuration</h3>
            <p className="text-sm text-slate-500 mb-5">
              Used for all monitoring alert and recovery emails. Configuration is stored securely in the database — the password is encrypted at rest.
            </p>

            <div className="grid grid-cols-2 gap-4">
              <div className="col-span-2 sm:col-span-1">
                <Field label="SMTP Host" hint="e.g. smtp.gmail.com or mail.company.com">
                  <TextInput value={smtpHost} onChange={setSmtpHost} placeholder="smtp.gmail.com" />
                </Field>
              </div>
              <Field label="Port" hint="587 (STARTTLS) or 465 (SSL)">
                <NumberInput value={smtpPort} onChange={setSmtpPort} min="1" />
              </Field>
              <Field label="Username / Email">
                <TextInput value={smtpUser} onChange={setSmtpUser} placeholder="alerts@company.com" />
              </Field>
              <Field label="Password" hint={smtpHasExistingPass ? 'A password is already saved — enter a new one to change it.' : ''}>
                <PasswordInput value={smtpPass} onChange={setSmtpPass} placeholder={smtpHasExistingPass ? 'Enter new password to change…' : 'Password'} />
              </Field>
              <Field label="From Name">
                <TextInput value={smtpFromName} onChange={setSmtpFromName} placeholder="EIMS Monitoring" />
              </Field>
              <Field label="From Email Address">
                <TextInput value={smtpFromEmail} onChange={setSmtpFromEmail} placeholder="no-reply@company.com" type="email" />
              </Field>
              <Field label="Default CC" hint="Comma-separated addresses added to every alert email (optional)">
                <TextInput value={smtpCc} onChange={setSmtpCc} placeholder="manager@company.com" />
              </Field>
              <Field label="Default BCC" hint="Optional BCC addresses">
                <TextInput value={smtpBcc} onChange={setSmtpBcc} placeholder="" />
              </Field>
            </div>

            <div className="mt-4">
              <Toggle checked={smtpSecure} onChange={setSmtpSecure} label="Use SSL/TLS (port 465)" />
            </div>
          </Card>

          <Card>
            <h3 className="text-base font-semibold text-slate-800 mb-3">Send Test Email</h3>
            <div className="flex gap-3 items-end">
              <div className="flex-1">
                <Field label="Recipient">
                  <TextInput value={smtpTestRecipient} onChange={setSmtpTestRecipient} placeholder="your-email@company.com" type="email" />
                </Field>
              </div>
              <button
                type="button"
                onClick={testSmtp}
                disabled={testingSmtp}
                className="flex items-center gap-2 px-4 py-2 border border-slate-300 hover:bg-slate-50 disabled:opacity-50 text-slate-700 rounded-lg text-sm font-medium shrink-0"
              >
                {testingSmtp ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                Send Test
              </button>
            </div>
            {smtpTestResult && (
              <div className={`mt-3 flex items-start gap-2 rounded-lg px-3 py-2 text-sm ${smtpTestResult.success ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-800'}`}>
                {smtpTestResult.success ? <CheckCircle size={16} className="mt-0.5 shrink-0" /> : <XCircle size={16} className="mt-0.5 shrink-0" />}
                {smtpTestResult.success ? 'Test email sent successfully.' : smtpTestResult.error || 'Failed to send test email.'}
              </div>
            )}
          </Card>

          <div className="flex justify-end">
            <button type="submit" disabled={savingSmtp} className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium">
              {savingSmtp ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              {savingSmtp ? 'Saving…' : 'Save SMTP Settings'}
            </button>
          </div>
        </form>
      )}

      {/* ── MONITORING DEFAULTS ── */}
      {tab === 'monitoring' && (
        <form onSubmit={saveGeneral} className="space-y-5">
          <Card>
            <h3 className="text-base font-semibold text-slate-800 mb-1">Default Monitoring Parameters</h3>
            <p className="text-sm text-slate-500 mb-5">Applied to new resources. Existing resources keep their individually configured values.</p>
            <div className="grid grid-cols-2 gap-4">
              {([
                ['Check Interval (minutes)', defaultInterval, setDefaultInterval, '1'],
                ['Retry Attempts', defaultRetries, setDefaultRetries, '0'],
                ['Retry Interval (seconds)', defaultRetryInterval, setDefaultRetryInterval, '5'],
                ['Connection Timeout (seconds)', defaultTimeout, setDefaultTimeout, '5'],
              ] as [string, string, (v: string) => void, string][]).map(([label, value, setter, min]) => (
                <Field key={label} label={label}>
                  <NumberInput value={value} onChange={setter} min={min} />
                </Field>
              ))}
            </div>
          </Card>
          <div className="flex justify-end">
            <button type="submit" disabled={savingGeneral} className="flex items-center gap-2 px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium">
              {savingGeneral ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              {savingGeneral ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      )}

      {/* ── TEAMS ── */}
      {tab === 'teams' && (
        <div className="space-y-5">
          {/* Create team */}
          <Card>
            <h3 className="text-base font-semibold text-slate-800 mb-4">Create New Team</h3>
            <form onSubmit={handleCreateTeam} className="flex gap-3 items-end">
              <div className="flex-1">
                <Field label="Team Name">
                  <TextInput value={newTeamName} onChange={setNewTeamName} placeholder="e.g. Network Operations" />
                </Field>
              </div>
              <div className="flex-1">
                <Field label="Description (optional)">
                  <TextInput value={newTeamDesc} onChange={setNewTeamDesc} placeholder="Brief description" />
                </Field>
              </div>
              <button type="submit" disabled={creatingTeam || !newTeamName.trim()} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium shrink-0">
                {creatingTeam ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                Create Team
              </button>
            </form>
          </Card>

          {/* Teams list */}
          {teams.length === 0 ? (
            <Card>
              <p className="text-sm text-slate-400 text-center py-4">No teams yet. Create one above.</p>
            </Card>
          ) : teams.map((team: any) => {
            const isExpanded = expandedTeam === team.id;
            const usedIds = new Set(team.members?.map((m: any) => m.userId));
            const availableUsers = allUsers.filter((u: any) => !usedIds.has(u.id));

            return (
              <Card key={team.id}>
                <div className="flex items-center justify-between cursor-pointer" onClick={() => setExpandedTeam(isExpanded ? null : team.id)}>
                  <div className="flex items-center gap-3">
                    {isExpanded ? <ChevronDown size={16} className="text-slate-400" /> : <ChevronRight size={16} className="text-slate-400" />}
                    <div>
                      <div className="font-semibold text-slate-800">{team.name}</div>
                      {team.description && <div className="text-xs text-slate-400">{team.description}</div>}
                    </div>
                    <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">{team.members?.length || 0} members</span>
                    <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">{team._count?.resources || 0} resources</span>
                  </div>
                  <button onClick={(e) => { e.stopPropagation(); handleDeleteTeam(team.id, team.name); }} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded transition-colors">
                    <Trash2 size={14} />
                  </button>
                </div>

                {isExpanded && (
                  <div className="mt-4 space-y-3">
                    {/* Members */}
                    <table className="w-full text-sm border border-slate-100 rounded-lg overflow-hidden">
                      <thead className="bg-slate-50">
                        <tr>
                          <th className="text-left px-3 py-2 text-xs text-slate-500 font-medium">Name</th>
                          <th className="text-left px-3 py-2 text-xs text-slate-500 font-medium">Email</th>
                          <th className="text-left px-3 py-2 text-xs text-slate-500 font-medium">Role</th>
                          <th className="px-3 py-2" />
                        </tr>
                      </thead>
                      <tbody>
                        {team.members?.length === 0 && (
                          <tr><td colSpan={4} className="text-center text-slate-400 text-xs py-3">No members yet</td></tr>
                        )}
                        {team.members?.map((m: any) => (
                          <tr key={m.userId} className="border-t border-slate-50">
                            <td className="px-3 py-2 font-medium text-slate-700">{m.user?.fullName}</td>
                            <td className="px-3 py-2 text-slate-500 text-xs">{m.user?.email}</td>
                            <td className="px-3 py-2">
                              <select
                                value={m.role}
                                onChange={(e) => handleUpdateMemberRole(team.id, m.userId, e.target.value)}
                                className="border border-slate-200 rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-blue-500"
                              >
                                <option value="MEMBER">Member</option>
                                <option value="LEAD">Lead</option>
                              </select>
                            </td>
                            <td className="px-3 py-2 text-right">
                              <button onClick={() => handleRemoveMember(team.id, m.userId)} className="p-1 text-slate-400 hover:text-red-600 rounded">
                                <Trash2 size={13} />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>

                    {/* Add member */}
                    {addMemberTeamId === team.id ? (
                      <div className="flex gap-2 items-end pt-1">
                        <div className="flex-1">
                          <label className="block text-xs font-medium text-slate-600 mb-1">User</label>
                          <select value={addMemberUserId} onChange={(e) => setAddMemberUserId(e.target.value)} className="w-full border border-slate-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                            <option value="">— Select user —</option>
                            {availableUsers.map((u: any) => <option key={u.id} value={u.id}>{u.fullName} ({u.email})</option>)}
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-slate-600 mb-1">Role</label>
                          <select value={addMemberRole} onChange={(e) => setAddMemberRole(e.target.value)} className="border border-slate-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                            <option value="MEMBER">Member</option>
                            <option value="LEAD">Lead</option>
                          </select>
                        </div>
                        <button onClick={() => handleAddMember(team.id)} disabled={!addMemberUserId} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium">Add</button>
                        <button onClick={() => { setAddMemberTeamId(null); setAddMemberUserId(''); }} className="px-3 py-1.5 text-slate-500 text-sm">Cancel</button>
                      </div>
                    ) : (
                      <button onClick={() => { setAddMemberTeamId(team.id); setAddMemberUserId(''); setAddMemberRole('MEMBER'); }} className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 font-medium">
                        <Plus size={13} /> Add member
                      </button>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <ConfirmModal
        open={!!deleteTeamTarget}
        title="Delete Team"
        message={<>Are you sure you want to delete team <strong>{deleteTeamTarget?.name}</strong>? This action cannot be undone.</>}
        confirmLabel="Delete Team"
        variant="danger"
        loading={deletingTeam}
        onConfirm={confirmDeleteTeam}
        onCancel={() => setDeleteTeamTarget(null)}
      />
    </div>
  );
}
