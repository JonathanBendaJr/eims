import React, { useState, useEffect } from 'react';
import { X, Database, Globe, Network, CheckCircle, XCircle, Loader } from 'lucide-react';
import { resourcesApi, monitoringApi, teamsApi } from '../../lib/api';
import toast from 'react-hot-toast';

type ResourceType = 'WEB_SERVICE' | 'DATABASE' | 'NETWORK_DEVICE';

interface AddResourceModalProps {
  onClose: () => void;
  onSuccess: () => void;
}

export function AddResourceModal({ onClose, onSuccess }: AddResourceModalProps) {
  const [activeType, setActiveType] = useState<ResourceType>('WEB_SERVICE');
  const [loading, setLoading] = useState(false);
  const [testResult, setTestResult] = useState<any>(null);
  const [testing, setTesting] = useState(false);
  const [teams, setTeams] = useState<any[]>([]);

  // Common fields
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

  useEffect(() => {
    teamsApi.getAll().then(({ data }) => setTeams(data.data)).catch(() => {});
  }, []);

  // Auto-populate responsible person from team lead when team changes
  const handleTeamChange = (newTeamId: string) => {
    setTeamId(newTeamId);
    if (!newTeamId) return;
    const team = teams.find((t: any) => t.id === newTeamId);
    if (!team) return;
    const lead = (team.members || []).find((m: any) => m.role === 'LEAD');
    if (lead?.user) {
      setResponsibleName(lead.user.fullName || '');
      setResponsibleEmail(lead.user.email || '');
    }
  };

  const teamMembers: { id: string; fullName: string; email: string }[] = teams
    .find((t: any) => t.id === teamId)?.members?.map((m: any) => m.user).filter(Boolean) ?? [];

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

  // Web service fields
  const [url, setUrl] = useState('');
  const [serviceType, setServiceType] = useState('WEB_SERVICE');
  const [httpMethod, setHttpMethod] = useState('GET');
  const [expectedStatusCode, setExpectedStatusCode] = useState('200');
  const [checkSsl, setCheckSsl] = useState(true);
  const [verifySsl, setVerifySsl] = useState(true);
  const [expectedResponseText, setExpectedResponseText] = useState('');

  // Database fields
  const [dbType, setDbType] = useState('MSSQL');
  const [hostname, setHostname] = useState('');
  const [port, setPort] = useState('1433');
  const [databaseName, setDatabaseName] = useState('');
  const [oracleConnType, setOracleConnType] = useState<'SID' | 'SERVICE_NAME'>('SID');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  // Network fields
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

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      let result: any;
      if (activeType === 'DATABASE') {
        const { data } = await monitoringApi.testDatabase({ dbType, hostname, port: parseInt(port), databaseName, username, password, connectionTimeout: parseInt(connectionTimeout), ...(dbType === 'ORACLE' ? { oracleConnType } : {}) });
        result = data.data;
      } else if (activeType === 'WEB_SERVICE') {
        const { data } = await monitoringApi.testService({ url, httpMethod, expectedStatusCode: parseInt(expectedStatusCode), requestTimeout: parseInt(connectionTimeout), verifySsl });
        result = data.data;
      } else {
        const networkTestPayload: any = { hostname: networkHostname, protocol, port: networkPort ? parseInt(networkPort) : undefined, connectionTimeout: parseInt(connectionTimeout) };
        if (protocol === 'SNMP') { networkTestPayload.snmpVersion = snmpVersion; networkTestPayload.snmpCommunity = snmpCommunity; networkTestPayload.snmpPort = parseInt(snmpPort); }
        if (protocol === 'SSH') {
          networkTestPayload.sshPort = parseInt(sshPort);
          networkTestPayload.sshUsername = sshUsername;
          networkTestPayload.sshPassword = sshPassword;
          networkTestPayload.sshCommand = sshCommand || undefined;
          networkTestPayload.sshOs = sshOs;
          if (useJumpHost && jumpHost) {
            networkTestPayload.jumpHost = jumpHost;
            networkTestPayload.jumpPort = parseInt(jumpPort);
            networkTestPayload.jumpUsername = jumpUsername || undefined;
            networkTestPayload.jumpPassword = jumpPassword || undefined;
            networkTestPayload.jumpOs = jumpOs;
          }
          networkTestPayload.deviceType = networkDeviceType;
        }
        const { data } = await monitoringApi.testNetwork(networkTestPayload);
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
    setLoading(true);

    try {
      const common = {
        name, description, category, responsibleName, responsibleEmail,
        additionalRecipients: additionalRecipients.length > 0 ? additionalRecipients : undefined,
        escalationEmail: escalationEmail || undefined,
        escalationAfterMinutes: escalationAfterMinutes ? parseInt(escalationAfterMinutes) : undefined,
        teamId: teamId || undefined,
        criticality,
        interval: parseInt(interval), retryAttempts: parseInt(retryAttempts),
        retryInterval: parseInt(retryInterval), connectionTimeout: parseInt(connectionTimeout),
      };

      if (activeType === 'WEB_SERVICE') {
        await resourcesApi.createWebService({
          ...common, url, serviceType, httpMethod, expectedStatusCode: parseInt(expectedStatusCode),
          requestTimeout: parseInt(connectionTimeout), checkSsl, verifySsl,
          expectedResponseText: expectedResponseText || undefined,
        });
      } else if (activeType === 'DATABASE') {
        await resourcesApi.createDatabase({
          ...common, dbType, hostname, port: parseInt(port), databaseName, username, password, ...(dbType === 'ORACLE' ? { oracleConnType } : {}),
        });
      } else {
        const networkPayload: any = { ...common, hostname: networkHostname, deviceType: networkDeviceType, protocol, port: networkPort ? parseInt(networkPort) : undefined };
        if (protocol === 'SNMP') { networkPayload.snmpVersion = snmpVersion; networkPayload.snmpCommunity = snmpCommunity; networkPayload.snmpPort = parseInt(snmpPort); }
        if (protocol === 'SSH') {
          networkPayload.sshPort = parseInt(sshPort);
          networkPayload.sshUsername = sshUsername;
          networkPayload.sshPassword = sshPassword;
          networkPayload.sshCommand = sshCommand || undefined;
          networkPayload.sshOs = sshOs;
          if (useJumpHost && jumpHost) {
            networkPayload.jumpHost = jumpHost;
            networkPayload.jumpPort = parseInt(jumpPort);
            networkPayload.jumpUsername = jumpUsername || undefined;
            networkPayload.jumpPassword = jumpPassword || undefined;
            networkPayload.jumpOs = jumpOs;
          }
          if (networkDeviceType === 'PHYSICAL_SERVER' || networkDeviceType === 'VIRTUAL_SERVER') {
            if (cpuAlertThreshold) networkPayload.cpuAlertThreshold = parseInt(cpuAlertThreshold);
            if (memoryAlertThreshold) networkPayload.memoryAlertThreshold = parseInt(memoryAlertThreshold);
            if (storageAlertThreshold) networkPayload.storageAlertThreshold = parseInt(storageAlertThreshold);
          }
        }
        await resourcesApi.createNetwork(networkPayload);
      }

      toast.success('Resource created successfully');
      onSuccess();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to create resource');
    }
    setLoading(false);
  };

  const dbPorts: Record<string, string> = { MSSQL: '1433', MYSQL: '3306', POSTGRESQL: '5432', ORACLE: '1521' };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-slate-200 sticky top-0 bg-white z-10">
          <h2 className="text-lg font-bold text-slate-800">Add Monitored Resource</h2>
          <button onClick={onClose} className="p-2 hover:bg-slate-100 rounded-lg">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {/* Type selector */}
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Resource Type</label>
            <div className="grid grid-cols-3 gap-3">
              {([
                ['WEB_SERVICE', 'Web Service / API', Globe],
                ['DATABASE', 'Database', Database],
                ['NETWORK_DEVICE', 'Network / Server', Network],
              ] as const).map(([type, label, Icon]) => (
                <button
                  key={type}
                  type="button"
                  onClick={() => setActiveType(type)}
                  className={`flex flex-col items-center gap-2 p-4 rounded-xl border-2 transition-all ${
                    activeType === type
                      ? 'border-blue-500 bg-blue-50 text-blue-700'
                      : 'border-slate-200 text-slate-600 hover:border-blue-300'
                  }`}
                >
                  <Icon size={22} />
                  <span className="text-xs font-medium">{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Common fields */}
          <div className="grid grid-cols-2 gap-4">
            <div className="col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">Resource Name *</label>
              <input required value={name} onChange={(e) => setName(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="Production API Server" />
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
                <select value={teamId} onChange={(e) => handleTeamChange(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                  <option value="">— Unassigned —</option>
                  {teams.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                {teamId && teamMembers.length > 0 && (
                  <p className="text-xs text-blue-600 mt-1">Responsible person auto-filled from team lead.</p>
                )}
              </div>
            )}
            <div className="col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">Additional Notification Emails</label>
              {teamMembers.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {teamMembers.filter((m) => !additionalRecipients.includes(m.email)).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => addRecipient(m.email)}
                      className="inline-flex items-center gap-1 text-xs border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-slate-600 hover:text-blue-700 rounded-full px-2 py-0.5 transition-colors"
                      title={m.email}
                    >
                      + {m.fullName}
                    </button>
                  ))}
                </div>
              )}
              <div
                className="min-h-[40px] border border-slate-300 rounded-lg px-2 py-1.5 flex flex-wrap gap-1.5 items-center cursor-text focus-within:ring-2 focus-within:ring-blue-500"
                onClick={() => (document.getElementById('recipient-input') as HTMLInputElement)?.focus()}
              >
                {additionalRecipients.map((email) => (
                  <span key={email} className="inline-flex items-center gap-1 bg-blue-50 text-blue-700 text-xs border border-blue-200 rounded-full px-2 py-0.5">
                    {email}
                    <button type="button" onClick={() => setAdditionalRecipients((prev) => prev.filter((e) => e !== email))} className="ml-1 hover:text-red-600">×</button>
                  </span>
                ))}
                <input
                  id="recipient-input"
                  list="team-member-emails"
                  value={recipientInput}
                  onChange={(e) => setRecipientInput(e.target.value)}
                  onKeyDown={handleRecipientKeyDown}
                  onBlur={() => { if (recipientInput) addRecipient(recipientInput); }}
                  placeholder={additionalRecipients.length === 0 ? 'Type email and press Enter or comma…' : ''}
                  className="flex-1 min-w-[180px] outline-none text-sm bg-transparent py-0.5"
                />
                {teamMembers.length > 0 && (
                  <datalist id="team-member-emails">
                    {teamMembers.map((m) => <option key={m.id} value={m.email} label={m.fullName} />)}
                  </datalist>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-1">Separate emails with Enter or comma. Click team member name above to add them quickly.</p>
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

          {/* Type-specific fields */}
          {activeType === 'WEB_SERVICE' && (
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
                <input required value={url} onChange={(e) => setUrl(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 font-mono" placeholder="https://api.example.com/health" />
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
                <label className="block text-sm font-medium text-slate-700 mb-1">Expected Response Text (optional)</label>
                <input value={expectedResponseText} onChange={(e) => setExpectedResponseText(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder='e.g. "status":"ok"' />
              </div>
              <div className="flex items-center gap-6">
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={checkSsl} onChange={(e) => setCheckSsl(e.target.checked)} className="rounded" /> Check SSL Certificate</label>
                <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={verifySsl} onChange={(e) => setVerifySsl(e.target.checked)} className="rounded" /> Verify SSL Certificate</label>
              </div>
            </div>
          )}

          {activeType === 'DATABASE' && (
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
                  <label className="block text-sm font-medium text-slate-700 mb-1">Hostname / IP Address *</label>
                  <input required value={hostname} onChange={(e) => setHostname(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="db-server.internal" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">{dbType === 'ORACLE' ? (oracleConnType === 'SID' ? 'SID *' : 'Service Name *') : 'Database Name *'}</label>
                  <input required value={databaseName} onChange={(e) => setDatabaseName(e.target.value)} placeholder={dbType === 'ORACLE' ? (oracleConnType === 'SID' ? 'e.g. appdb, ORCL' : 'e.g. appdb.domain.com') : ''} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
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
                  <label className="block text-sm font-medium text-slate-700 mb-1">Connection Timeout (s)</label>
                  <input type="number" value={connectionTimeout} onChange={(e) => setConnectionTimeout(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Username *</label>
                  <input required value={username} onChange={(e) => setUsername(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Password *</label>
                  <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                </div>
              </div>
            </div>
          )}

          {activeType === 'NETWORK_DEVICE' && (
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
                  <label className="block text-sm font-medium text-slate-700 mb-1">Hostname / IP Address *</label>
                  <input required value={networkHostname} onChange={(e) => setNetworkHostname(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="192.168.1.1" />
                </div>
                {(protocol === 'TCP' || protocol === 'HTTP' || protocol === 'HTTPS') && (
                  <div className="col-span-2">
                    <label className="block text-sm font-medium text-slate-700 mb-1">Port</label>
                    <input type="number" value={networkPort} onChange={(e) => setNetworkPort(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="80" />
                  </div>
                )}
                {protocol === 'SNMP' && (
                  <>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">SNMP Version</label>
                      <select value={snmpVersion} onChange={(e) => setSnmpVersion(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                        <option value="v2c">v2c (recommended)</option>
                        <option value="v1">v1</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">SNMP Port</label>
                      <input type="number" value={snmpPort} onChange={(e) => setSnmpPort(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                    </div>
                    <div className="col-span-2">
                      <label className="block text-sm font-medium text-slate-700 mb-1">Community String</label>
                      <input value={snmpCommunity} onChange={(e) => setSnmpCommunity(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="public" />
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
                      <input value={sshUsername} onChange={(e) => setSshUsername(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="monitor" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Password</label>
                      <input type="password" value={sshPassword} onChange={(e) => setSshPassword(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Command <span className="text-slate-400 font-normal">(optional)</span></label>
                      <input value={sshCommand} onChange={(e) => setSshCommand(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder={sshOs === 'WINDOWS' ? 'Get-Date' : 'uptime'} />
                    </div>
                    {/* Jump host toggle */}
                    <div className="col-span-2">
                      <label className="flex items-center gap-2 text-sm font-medium text-slate-700 cursor-pointer select-none">
                        <input type="checkbox" checked={useJumpHost} onChange={(e) => setUseJumpHost(e.target.checked)} className="rounded" />
                        Use Jump Host / Bastion Server
                      </label>
                      <p className="text-xs text-slate-400 mt-1">Enable if the target server is only reachable through an intermediate (bastion) host on your network.</p>
                    </div>
                    {useJumpHost && (
                      <>
                        <div className="col-span-2 bg-amber-50 border border-amber-200 rounded-lg p-3">
                          <p className="text-xs text-amber-700 font-medium">Jump Host Configuration</p>
                          <p className="text-xs text-amber-600 mt-0.5">EIMS will SSH into the jump host first, then tunnel through it to reach the target server.</p>
                        </div>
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
                          <input value={jumpHost} onChange={(e) => setJumpHost(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="bastion.internal or 192.168.1.5" />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Jump Host Username</label>
                          <input value={jumpUsername} onChange={(e) => setJumpUsername(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="Same as target if blank" />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Jump Host Password</label>
                          <input type="password" value={jumpPassword} onChange={(e) => setJumpPassword(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="Same as target if blank" />
                        </div>
                      </>
                    )}
                    {/* Metric alert thresholds — only for server types */}
                    {(networkDeviceType === 'PHYSICAL_SERVER' || networkDeviceType === 'VIRTUAL_SERVER') && (
                      <>
                        <div className="col-span-2 bg-blue-50 border border-blue-200 rounded-lg p-3 mt-1">
                          <p className="text-xs text-blue-700 font-medium">Server Metric Alert Thresholds</p>
                          <p className="text-xs text-blue-600 mt-0.5">EIMS will collect CPU, Memory, and Storage via SSH each check cycle and alert when any metric reaches its threshold.</p>
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">CPU Alert Threshold (%)</label>
                          <input
                            type="number" min="1" max="100"
                            value={cpuAlertThreshold}
                            onChange={(e) => setCpuAlertThreshold(e.target.value)}
                            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                            placeholder="e.g. 90"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Memory Alert Threshold (%)</label>
                          <input
                            type="number" min="1" max="100"
                            value={memoryAlertThreshold}
                            onChange={(e) => setMemoryAlertThreshold(e.target.value)}
                            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                            placeholder="e.g. 85"
                          />
                        </div>
                        <div>
                          <label className="block text-sm font-medium text-slate-700 mb-1">Storage Alert Threshold (%)</label>
                          <input
                            type="number" min="1" max="100"
                            value={storageAlertThreshold}
                            onChange={(e) => setStorageAlertThreshold(e.target.value)}
                            className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                            placeholder="e.g. 80"
                          />
                        </div>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {/* Monitoring Configuration */}
          <div className="border-t border-slate-100 pt-4">
            <h3 className="text-sm font-semibold text-slate-700 mb-4">Monitoring Configuration</h3>
            <div className="grid grid-cols-3 gap-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Check Interval (min)</label>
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

          {/* Test connection result */}
          {testResult && (
            <div className={`flex items-start gap-3 p-4 rounded-xl border ${testResult.success ? 'bg-green-50 border-green-200' : 'bg-red-50 border-red-200'}`}>
              {testResult.success ? <CheckCircle size={18} className="text-green-600 flex-shrink-0 mt-0.5" /> : <XCircle size={18} className="text-red-600 flex-shrink-0 mt-0.5" />}
              <div className="text-sm">
                <div className={`font-medium ${testResult.success ? 'text-green-700' : 'text-red-700'}`}>
                  {testResult.success ? '✓ Connection successful' : '✗ Connection failed'}
                </div>
                {testResult.responseTime && <div className="text-slate-600 mt-0.5">Response time: {testResult.responseTime}ms</div>}
                {testResult.errorMessage && <div className="text-red-600 mt-0.5">{testResult.errorMessage}</div>}
                {testResult.technicalDetails?.version && <div className="text-slate-500 mt-0.5">Version: {testResult.technicalDetails.version}</div>}
              </div>
            </div>
          )}

          {/* Footer buttons */}
          <div className="flex items-center justify-between pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testing}
              className="flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg text-sm font-medium hover:bg-slate-50 disabled:opacity-50"
            >
              {testing ? <Loader size={14} className="animate-spin" /> : null}
              {testing ? 'Testing...' : 'Test Connection'}
            </button>
            <div className="flex items-center gap-3">
              <button type="button" onClick={onClose} className="px-4 py-2 text-slate-600 hover:text-slate-800 text-sm">
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="flex items-center gap-2 px-6 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white rounded-lg text-sm font-medium"
              >
                {loading ? <Loader size={14} className="animate-spin" /> : null}
                {loading ? 'Creating...' : 'Add Resource'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
