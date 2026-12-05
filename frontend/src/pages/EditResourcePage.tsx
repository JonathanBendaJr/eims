import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, CheckCircle, XCircle, Loader } from 'lucide-react';
import { resourcesApi, monitoringApi, teamsApi } from '../lib/api';
import { PageLoader } from '../components/ui/LoadingSpinner';
import toast from 'react-hot-toast';

export function EditResourcePage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [loadingResource, setLoadingResource] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);
  const [teams, setTeams] = useState<any[]>([]);
  const [resourceType, setResourceType] = useState('WEB_SERVICE');

  // Common
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('');
  const [responsibleName, setResponsibleName] = useState('');
  const [responsibleEmail, setResponsibleEmail] = useState('');
  const [additionalRecipients, setAdditionalRecipients] = useState<string[]>([]);
  const [recipientInput, setRecipientInput] = useState('');
  const [escalationEmail, setEscalationEmail] = useState('');
  const [escalationAfterMinutes, setEscalationAfterMinutes] = useState('');
  const [teamId, setTeamId] = useState('');
  const [criticality, setCriticality] = useState('MEDIUM');
  const [interval, setInterval] = useState('5');
  const [retryAttempts, setRetryAttempts] = useState('3');
  const [retryInterval, setRetryInterval] = useState('30');
  const [connectionTimeout, setConnectionTimeout] = useState('30');

  // Web service
  const [url, setUrl] = useState('');
  const [serviceType, setServiceType] = useState('WEB_SERVICE');
  const [httpMethod, setHttpMethod] = useState('GET');
  const [expectedStatusCode, setExpectedStatusCode] = useState('200');
  const [checkSsl, setCheckSsl] = useState(true);
  const [verifySsl, setVerifySsl] = useState(true);
  const [expectedResponseText, setExpectedResponseText] = useState('');

  // Database
  const [dbType, setDbType] = useState('MSSQL');
  const [hostname, setHostname] = useState('');
  const [port, setPort] = useState('1433');
  const [databaseName, setDatabaseName] = useState('');
  const [oracleConnType, setOracleConnType] = useState<'SID' | 'SERVICE_NAME'>('SID');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  // Network
  const [networkHostname, setNetworkHostname] = useState('');
  const [networkDeviceType, setNetworkDeviceType] = useState('GENERIC');
  const [protocol, setProtocol] = useState('PING');
  const [networkPort, setNetworkPort] = useState('');
  const [snmpVersion, setSnmpVersion] = useState('v2c');
  const [snmpCommunity, setSnmpCommunity] = useState('public');
  const [snmpPort, setSnmpPort] = useState('161');
  const [sshPort, setSshPort] = useState('22');
  const [sshUsername, setSshUsername] = useState('');
  const [sshPassword, setSshPassword] = useState('');
  const [sshCommand, setSshCommand] = useState('');
  const [sshOs, setSshOs] = useState<'LINUX' | 'WINDOWS'>('LINUX');
  const [useJumpHost, setUseJumpHost] = useState(false);
  const [jumpHost, setJumpHost] = useState('');
  const [jumpPort, setJumpPort] = useState('22');
  const [jumpUsername, setJumpUsername] = useState('');
  const [jumpPassword, setJumpPassword] = useState('');
  const [jumpOs, setJumpOs] = useState<'LINUX' | 'WINDOWS'>('LINUX');
  const [cpuAlertThreshold, setCpuAlertThreshold] = useState('');
  const [memoryAlertThreshold, setMemoryAlertThreshold] = useState('');
  const [storageAlertThreshold, setStorageAlertThreshold] = useState('');

  useEffect(() => {
    teamsApi.getAll().then(({ data }) => setTeams(data.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (!id) return;
    setLoadingResource(true);
    resourcesApi.getById(id).then(({ data }) => {
      const r = data.data;
      setResourceType(r.resourceType);
      setName(r.name ?? '');
      setDescription(r.description ?? '');
      setCategory(r.category ?? '');
      setResponsibleName(r.responsibleName ?? '');
      setResponsibleEmail(r.responsibleEmail ?? '');
      setTeamId(r.teamId ?? '');
      setCriticality(r.criticality ?? 'MEDIUM');
      setEscalationEmail(r.escalationEmail ?? '');
      setEscalationAfterMinutes(r.escalationAfterMinutes != null ? String(r.escalationAfterMinutes) : '');

      let parsed: string[] = [];
      try { parsed = JSON.parse(r.additionalRecipients || '[]'); } catch {}
      setAdditionalRecipients(Array.isArray(parsed) ? parsed : []);

      const mon = r.monitoringConfig;
      if (mon) {
        setInterval(String(mon.interval ?? 5));
        setRetryAttempts(String(mon.retryAttempts ?? 3));
        setRetryInterval(String(mon.retryInterval ?? 30));
        setConnectionTimeout(String(mon.connectionTimeout ?? 30));
      }

      if (r.resourceType === 'WEB_SERVICE' && r.serviceConfig) {
        const sc = r.serviceConfig;
        setUrl(sc.url ?? '');
        setServiceType(sc.serviceType ?? 'WEB_SERVICE');
        setHttpMethod(sc.httpMethod ?? 'GET');
        setExpectedStatusCode(String(sc.expectedStatusCode ?? 200));
        setCheckSsl(sc.checkSsl ?? true);
        setVerifySsl(sc.verifySsl ?? true);
        setExpectedResponseText(sc.expectedResponseText ?? '');
      }

      if (r.resourceType === 'DATABASE' && r.databaseConfig) {
        const dc = r.databaseConfig;
        setDbType(dc.dbType ?? 'MSSQL');
        setHostname(dc.hostname ?? '');
        setPort(String(dc.port ?? 1433));
        setDatabaseName(dc.databaseName ?? '');
        setUsername(dc.username ?? '');
        if (dc.extraOptions) {
          try { const eo = JSON.parse(dc.extraOptions); setOracleConnType(eo.connType ?? 'SID'); } catch {}
        }
      }

      if (r.resourceType === 'NETWORK_DEVICE' && r.networkConfig) {
        const nc = r.networkConfig;
        setNetworkHostname(nc.hostname ?? '');
        setNetworkDeviceType(nc.deviceType ?? 'GENERIC');
        setProtocol(nc.protocol ?? 'PING');
        setNetworkPort(nc.port ? String(nc.port) : '');
        setSnmpVersion(nc.snmpVersion ?? 'v2c');
        setSnmpCommunity(nc.snmpCommunity ?? 'public');
        setSnmpPort(String(nc.snmpPort ?? 161));
        setSshPort(String(nc.sshPort ?? 22));
        setSshUsername(nc.sshUsername ?? '');
        setSshCommand(nc.sshCommand ?? '');
        setSshOs((nc.sshOs as any) ?? 'LINUX');
        setUseJumpHost(!!nc.jumpHost);
        setJumpHost(nc.jumpHost ?? '');
        setJumpPort(String(nc.jumpPort ?? 22));
        setJumpUsername(nc.jumpUsername ?? '');
        setJumpOs((nc.jumpOs as any) ?? 'LINUX');
        setCpuAlertThreshold(nc.cpuAlertThreshold != null ? String(nc.cpuAlertThreshold) : '');
        setMemoryAlertThreshold(nc.memoryAlertThreshold != null ? String(nc.memoryAlertThreshold) : '');
        setStorageAlertThreshold(nc.storageAlertThreshold != null ? String(nc.storageAlertThreshold) : '');
      }
    }).catch(() => toast.error('Failed to load resource'))
      .finally(() => setLoadingResource(false));
  }, [id]);

  const addRecipient = (email: string) => {
    const e = email.trim().toLowerCase();
    if (e && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && !additionalRecipients.includes(e)) {
      setAdditionalRecipients((prev) => [...prev, e]);
    }
    setRecipientInput('');
  };

  const handleRecipientKeyDown = (ev: React.KeyboardEvent<HTMLInputElement>) => {
    if (ev.key === 'Enter' || ev.key === ',') { ev.preventDefault(); addRecipient(recipientInput); }
    if (ev.key === 'Backspace' && !recipientInput && additionalRecipients.length) {
      setAdditionalRecipients((prev) => prev.slice(0, -1));
    }
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      let result: any;
      if (resourceType === 'DATABASE') {
        const { data } = await monitoringApi.testDatabase({ dbType, hostname, port: parseInt(port), databaseName, username, password, connectionTimeout: parseInt(connectionTimeout), ...(dbType === 'ORACLE' ? { oracleConnType } : {}) });
        result = data.data;
      } else if (resourceType === 'WEB_SERVICE') {
        const { data } = await monitoringApi.testService({ url, httpMethod, expectedStatusCode: parseInt(expectedStatusCode), requestTimeout: parseInt(connectionTimeout), verifySsl });
        result = data.data;
      } else {
        const payload: any = { hostname: networkHostname, protocol, port: networkPort ? parseInt(networkPort) : undefined, connectionTimeout: parseInt(connectionTimeout) };
        if (protocol === 'SNMP') { payload.snmpVersion = snmpVersion; payload.snmpCommunity = snmpCommunity; payload.snmpPort = parseInt(snmpPort); }
        if (protocol === 'SSH') {
          payload.sshPort = parseInt(sshPort); payload.sshUsername = sshUsername; payload.sshPassword = sshPassword;
          payload.sshCommand = sshCommand || undefined; payload.sshOs = sshOs;
          if (useJumpHost && jumpHost) { payload.jumpHost = jumpHost; payload.jumpPort = parseInt(jumpPort); payload.jumpUsername = jumpUsername || undefined; payload.jumpPassword = jumpPassword || undefined; payload.jumpOs = jumpOs; }
          payload.deviceType = networkDeviceType;
        }
        const { data } = await monitoringApi.testNetwork(payload);
        result = data.data;
      }
      setTestResult(result);
    } catch (err: any) {
      setTestResult({ success: false, errorMessage: err.response?.data?.message || 'Test failed' });
    }
    setTesting(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!id) return;
    setSaving(true);
    try {
      const common: any = {
        name, description, category, responsibleName, responsibleEmail,
        additionalRecipients,
        escalationEmail: escalationEmail || null,
        escalationAfterMinutes: escalationAfterMinutes ? parseInt(escalationAfterMinutes) : null,
        teamId: teamId || undefined,
        criticality,
        interval: parseInt(interval), retryAttempts: parseInt(retryAttempts),
        retryInterval: parseInt(retryInterval), connectionTimeout: parseInt(connectionTimeout),
      };

      if (resourceType === 'WEB_SERVICE') {
        Object.assign(common, { url, serviceType, httpMethod, expectedStatusCode: parseInt(expectedStatusCode), requestTimeout: parseInt(connectionTimeout), checkSsl, verifySsl, expectedResponseText: expectedResponseText || undefined });
      } else if (resourceType === 'DATABASE') {
        Object.assign(common, { dbType, hostname, port: parseInt(port), databaseName, username });
        if (password) common.password = password;
        if (dbType === 'ORACLE') common.oracleConnType = oracleConnType;
      } else {
        Object.assign(common, { hostname: networkHostname, deviceType: networkDeviceType, protocol, port: networkPort ? parseInt(networkPort) : undefined });
        if (protocol === 'SNMP') { common.snmpVersion = snmpVersion; common.snmpCommunity = snmpCommunity; common.snmpPort = parseInt(snmpPort); }
        if (protocol === 'SSH') {
          common.sshPort = parseInt(sshPort); common.sshUsername = sshUsername; common.sshCommand = sshCommand || undefined; common.sshOs = sshOs;
          if (sshPassword) common.sshPassword = sshPassword;
          if (useJumpHost && jumpHost) { common.jumpHost = jumpHost; common.jumpPort = parseInt(jumpPort); common.jumpUsername = jumpUsername || undefined; common.jumpOs = jumpOs; if (jumpPassword) common.jumpPassword = jumpPassword; }
          else { common.jumpHost = null; }
          if (networkDeviceType === 'PHYSICAL_SERVER' || networkDeviceType === 'VIRTUAL_SERVER') {
            common.cpuAlertThreshold = cpuAlertThreshold || null;
            common.memoryAlertThreshold = memoryAlertThreshold || null;
            common.storageAlertThreshold = storageAlertThreshold || null;
          }
        }
      }

      await resourcesApi.update(id, common);
      toast.success('Resource updated successfully');
      navigate(`/resources/${id}`);
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to update resource');
    }
    setSaving(false);
  };

  const dbPorts: Record<string, string> = { MSSQL: '1433', MYSQL: '3306', POSTGRESQL: '5432', ORACLE: '1521' };

  if (loadingResource) return <div className="flex items-center justify-center h-64"><PageLoader /></div>;

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button onClick={() => navigate(-1)} className="p-2 hover:bg-slate-100 rounded-lg text-slate-500">
          <ArrowLeft size={18} />
        </button>
        <h1 className="text-xl font-bold text-slate-800">Edit Resource</h1>
      </div>

      <form onSubmit={handleSubmit} className="bg-white rounded-2xl shadow border border-slate-100 p-6 space-y-6">
        {/* Resource type (read-only display) */}
        <div>
          <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Resource Type</label>
          <span className="inline-block bg-slate-100 text-slate-700 text-sm font-medium px-3 py-1 rounded-lg">
            {resourceType === 'WEB_SERVICE' ? 'Web Service / API' : resourceType === 'DATABASE' ? 'Database' : 'Network / Server'}
          </span>
          <p className="text-xs text-slate-400 mt-1">Resource type cannot be changed after creation.</p>
        </div>

        {/* Common fields */}
        <div className="grid grid-cols-2 gap-4">
          <div className="col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1">Resource Name *</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          <div className="col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
            <input value={description} onChange={(e) => setDescription(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Responsible Person</label>
            <input value={responsibleName} onChange={(e) => setResponsibleName(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Responsible Email *</label>
            <input required type="email" value={responsibleEmail} onChange={(e) => setResponsibleEmail(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Criticality</label>
            <select value={criticality} onChange={(e) => setCriticality(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
              <option value="CRITICAL">Critical</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Category</label>
            <input value={category} onChange={(e) => setCategory(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="Production, Staging..." />
          </div>
          {teams.length > 0 && (
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Team</label>
              <select value={teamId} onChange={(e) => setTeamId(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option value="">— Unassigned —</option>
                {teams.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </div>
          )}
          <div className="col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1">Additional Notification Emails</label>
            <div
              className="min-h-[40px] border border-slate-300 rounded-lg px-2 py-1.5 flex flex-wrap gap-1.5 items-center cursor-text focus-within:ring-2 focus-within:ring-blue-500"
              onClick={() => (document.getElementById('recipient-edit-input') as HTMLInputElement)?.focus()}
            >
              {additionalRecipients.map((email) => (
                <span key={email} className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 text-xs border border-blue-200 rounded-full px-2 py-0.5">
                  {email}
                  <button type="button" onClick={() => setAdditionalRecipients((prev) => prev.filter((e) => e !== email))} className="ml-1 hover:text-red-600">×</button>
                </span>
              ))}
              <input
                id="recipient-edit-input"
                value={recipientInput}
                onChange={(e) => setRecipientInput(e.target.value)}
                onKeyDown={handleRecipientKeyDown}
                onBlur={() => { if (recipientInput) addRecipient(recipientInput); }}
                placeholder={additionalRecipients.length === 0 ? 'Type email and press Enter or comma…' : ''}
                className="flex-1 min-w-[180px] outline-none text-sm bg-transparent py-0.5"
              />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Escalation Email</label>
            <input type="email" value={escalationEmail} onChange={(e) => setEscalationEmail(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="escalation@organization.org" />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Escalate After (minutes)</label>
            <input type="number" min="5" value={escalationAfterMinutes} onChange={(e) => setEscalationAfterMinutes(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="e.g. 30" />
            <p className="text-xs text-slate-400 mt-1">Send escalation email if incident is not resolved within this time.</p>
          </div>
        </div>

        {/* Web service fields */}
        {resourceType === 'WEB_SERVICE' && (
          <div className="space-y-4 border-t border-slate-100 pt-4">
            <h3 className="text-sm font-semibold text-slate-700">Service Configuration</h3>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Service Type</label>
              <select value={serviceType} onChange={(e) => setServiceType(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                <option value="WEB_SERVICE">Web Service</option>
                <option value="WEB_APPLICATION">Web Application</option>
                <option value="REST_API">REST API</option>
                <option value="SOAP_API">SOAP Web Service</option>
                <option value="API_GATEWAY">API Gateway</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">URL *</label>
              <input required value={url} onChange={(e) => setUrl(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">HTTP Method</label>
                <select value={httpMethod} onChange={(e) => setHttpMethod(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                  <option>GET</option><option>POST</option><option>HEAD</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Expected Status</label>
                <input type="number" value={expectedStatusCode} onChange={(e) => setExpectedStatusCode(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Timeout (s)</label>
                <input type="number" value={connectionTimeout} onChange={(e) => setConnectionTimeout(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Expected Response Text</label>
              <input value={expectedResponseText} onChange={(e) => setExpectedResponseText(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div className="flex items-center gap-6">
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={checkSsl} onChange={(e) => setCheckSsl(e.target.checked)} className="rounded" /> Check SSL</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={verifySsl} onChange={(e) => setVerifySsl(e.target.checked)} className="rounded" /> Verify SSL</label>
            </div>
          </div>
        )}

        {/* Database fields */}
        {resourceType === 'DATABASE' && (
          <div className="space-y-4 border-t border-slate-100 pt-4">
            <h3 className="text-sm font-semibold text-slate-700">Database Configuration</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Database Type</label>
                <select value={dbType} onChange={(e) => { setDbType(e.target.value); setPort(dbPorts[e.target.value] || '1433'); }} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                  <option value="MSSQL">SQL Server (MSSQL)</option>
                  <option value="MYSQL">MySQL</option>
                  <option value="POSTGRESQL">PostgreSQL</option>
                  <option value="ORACLE">Oracle</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Port</label>
                <input type="number" value={port} onChange={(e) => setPort(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div className="col-span-2">
                <label className="block text-sm font-medium text-slate-700 mb-1">Hostname / IP *</label>
                <input required value={hostname} onChange={(e) => setHostname(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">{dbType === 'ORACLE' ? (oracleConnType === 'SID' ? 'SID *' : 'Service Name *') : 'Database Name *'}</label>
                <input required value={databaseName} onChange={(e) => setDatabaseName(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              {dbType === 'ORACLE' && (
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Connection Type</label>
                  <select value={oracleConnType} onChange={(e) => setOracleConnType(e.target.value as 'SID' | 'SERVICE_NAME')} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                    <option value="SID">SID</option>
                    <option value="SERVICE_NAME">Service Name</option>
                  </select>
                </div>
              )}
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Username *</label>
                <input required value={username} onChange={(e) => setUsername(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Password <span className="text-slate-400 font-normal text-xs">(leave blank to keep existing)</span></label>
                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="••••••••" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Connection Timeout (s)</label>
                <input type="number" value={connectionTimeout} onChange={(e) => setConnectionTimeout(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
            </div>
          </div>
        )}

        {/* Network fields */}
        {resourceType === 'NETWORK_DEVICE' && (
          <div className="space-y-4 border-t border-slate-100 pt-4">
            <h3 className="text-sm font-semibold text-slate-700">Network Configuration</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Device Type</label>
                <select value={networkDeviceType} onChange={(e) => setNetworkDeviceType(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                  <option value="GENERIC">Generic Device</option>
                  <option value="ROUTER">Router</option>
                  <option value="SWITCH">Switch</option>
                  <option value="POE_SWITCH">PoE Switch</option>
                  <option value="FIREWALL">Firewall</option>
                  <option value="WIRELESS_CONTROLLER">Wireless Controller</option>
                  <option value="PABX">PABx</option>
                  <option value="PHYSICAL_SERVER">Physical Server</option>
                  <option value="VIRTUAL_SERVER">Virtual Server</option>
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Protocol</label>
                <select value={protocol} onChange={(e) => setProtocol(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                  <option value="PING">ICMP Ping</option>
                  <option value="TCP">TCP Port Check</option>
                  <option value="SNMP">SNMP</option>
                  <option value="SSH">SSH</option>
                  <option value="DNS">DNS Resolution</option>
                  <option value="HTTP">HTTP Check</option>
                  <option value="HTTPS">HTTPS Check</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-sm font-medium text-slate-700 mb-1">Hostname / IP *</label>
                <input required value={networkHostname} onChange={(e) => setNetworkHostname(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              {(protocol === 'TCP' || protocol === 'HTTP' || protocol === 'HTTPS') && (
                <div className="col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1">Port</label>
                  <input type="number" value={networkPort} onChange={(e) => setNetworkPort(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                </div>
              )}
              {protocol === 'SNMP' && (
                <>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">SNMP Version</label>
                    <select value={snmpVersion} onChange={(e) => setSnmpVersion(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                      <option value="v2c">v2c</option><option value="v1">v1</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">SNMP Port</label>
                    <input type="number" value={snmpPort} onChange={(e) => setSnmpPort(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  </div>
                  <div className="col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">Community String</label>
                    <input value={snmpCommunity} onChange={(e) => setSnmpCommunity(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  </div>
                </>
              )}
              {protocol === 'SSH' && (
                <>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Target OS</label>
                    <select value={sshOs} onChange={(e) => setSshOs(e.target.value as 'LINUX' | 'WINDOWS')} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                      <option value="LINUX">Linux / Unix</option>
                      <option value="WINDOWS">Windows Server</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">SSH Port</label>
                    <input type="number" value={sshPort} onChange={(e) => setSshPort(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Username</label>
                    <input value={sshUsername} onChange={(e) => setSshUsername(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Password <span className="text-slate-400 font-normal text-xs">(blank = keep existing)</span></label>
                    <input type="password" value={sshPassword} onChange={(e) => setSshPassword(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="••••••••" />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Command <span className="text-slate-400 font-normal">(optional)</span></label>
                    <input value={sshCommand} onChange={(e) => setSshCommand(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  </div>
                  <div className="col-span-2">
                    <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer">
                      <input type="checkbox" checked={useJumpHost} onChange={(e) => setUseJumpHost(e.target.checked)} className="rounded" />
                      Use Jump Host / Bastion Server
                    </label>
                  </div>
                  {useJumpHost && (
                    <>
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">Jump Host OS</label>
                        <select value={jumpOs} onChange={(e) => setJumpOs(e.target.value as 'LINUX' | 'WINDOWS')} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                          <option value="LINUX">Linux / Unix</option>
                          <option value="WINDOWS">Windows Server</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">Jump Host Port</label>
                        <input type="number" value={jumpPort} onChange={(e) => setJumpPort(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                      </div>
                      <div className="col-span-2">
                        <label className="block text-sm font-medium text-slate-700 mb-1">Jump Host Hostname / IP *</label>
                        <input value={jumpHost} onChange={(e) => setJumpHost(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500" />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">Jump Host Username</label>
                        <input value={jumpUsername} onChange={(e) => setJumpUsername(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">Jump Host Password <span className="text-slate-400 font-normal text-xs">(blank = keep)</span></label>
                        <input type="password" value={jumpPassword} onChange={(e) => setJumpPassword(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                      </div>
                    </>
                  )}
                  {(networkDeviceType === 'PHYSICAL_SERVER' || networkDeviceType === 'VIRTUAL_SERVER') && (
                    <>
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">CPU Alert Threshold (%)</label>
                        <input type="number" min="1" max="100" value={cpuAlertThreshold} onChange={(e) => setCpuAlertThreshold(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="e.g. 90" />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">Memory Alert Threshold (%)</label>
                        <input type="number" min="1" max="100" value={memoryAlertThreshold} onChange={(e) => setMemoryAlertThreshold(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="e.g. 85" />
                      </div>
                      <div>
                        <label className="block text-sm font-medium text-slate-700 mb-1">Storage Alert Threshold (%)</label>
                        <input type="number" min="1" max="100" value={storageAlertThreshold} onChange={(e) => setStorageAlertThreshold(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="e.g. 80" />
                      </div>
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        )}

        {/* Monitoring config */}
        <div className="border-t border-slate-100 pt-4">
          <h3 className="text-sm font-semibold text-slate-700 mb-4">Monitoring Configuration</h3>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Interval (min)</label>
              <input type="number" min="1" value={interval} onChange={(e) => setInterval(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Retry Attempts</label>
              <input type="number" min="0" max="10" value={retryAttempts} onChange={(e) => setRetryAttempts(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 mb-1">Retry Interval (s)</label>
              <input type="number" min="10" value={retryInterval} onChange={(e) => setRetryInterval(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
            </div>
          </div>
        </div>

        {/* Test result */}
        {testResult && (
          <div className={`flex items-start gap-3 p-4 rounded-xl border ${testResult.success ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
            {testResult.success ? <CheckCircle size={18} className="text-green-600 mt-0.5" /> : <XCircle size={18} className="text-red-600 mt-0.5" />}
            <div className="text-sm">
              <div className={`font-medium ${testResult.success ? 'text-green-700' : 'text-red-700'}`}>{testResult.success ? '✓ Connection successful' : '✗ Connection failed'}</div>
              {testResult.responseTime && <div className="text-slate-600 mt-0.5">Response: {testResult.responseTime}ms</div>}
              {testResult.errorMessage && <div className="text-red-600 mt-0.5">{testResult.errorMessage}</div>}
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between pt-4 border-t border-slate-100">
          <button type="button" onClick={handleTestConnection} disabled={testing} className="flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium hover:bg-slate-50 disabled:opacity-50">
            {testing ? <Loader size={14} className="animate-spin" /> : null}
            {testing ? 'Testing...' : 'Test Connection'}
          </button>
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => navigate(-1)} className="px-4 py-2 text-slate-600 hover:text-slate-800 text-sm">Cancel</button>
            <button type="submit" disabled={saving} className="flex items-center gap-2 px-6 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white rounded-lg text-sm font-medium">
              {saving ? <Loader size={14} className="animate-spin" /> : null}
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
