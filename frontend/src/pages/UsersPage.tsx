import React, { useEffect, useState } from 'react';
import { Plus, Trash2, KeyRound, Shield } from 'lucide-react';
import { Card } from '../components/ui/Card';
import { DataTable, Pagination } from '../components/ui/Table';
import { PageLoader } from '../components/ui/LoadingSpinner';
import { usersApi, teamsApi } from '../lib/api'; // teamsApi still used for team list in create form
import { format } from 'date-fns';
import toast from 'react-hot-toast';
import { useAuth } from '../contexts/AuthContext';
import { ConfirmModal } from '../components/ui/ConfirmModal';

export function UsersPage() {
  const [users, setUsers] = useState<any[]>([]);
  const [roles, setRoles] = useState<any[]>([]);
  const [teams, setTeams] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [showCreate, setShowCreate] = useState(false);
  const [showResetPwd, setShowResetPwd] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; email: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const { hasPermission } = useAuth();
  const LIMIT = 20;

  // Create form
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRoleIds, setNewRoleIds] = useState<string[]>([]);
  const [newTeamId, setNewTeamId] = useState('');
  const [newTeamRole, setNewTeamRole] = useState('MEMBER');
  const [newPwd, setNewPwd] = useState('');
  const [creating, setCreating] = useState(false);

  const loadUsers = async () => {
    setLoading(true);
    try {
      const [usersRes, rolesRes, teamsRes] = await Promise.all([
        usersApi.getAll({ page, limit: LIMIT }),
        usersApi.getRoles(),
        teamsApi.getAll(),
      ]);
      setUsers(usersRes.data.data);
      setTotal(usersRes.data.pagination.total);
      setRoles(rolesRes.data.data);
      setTeams(teamsRes.data.data);
    } catch {}
    setLoading(false);
  };

  useEffect(() => { loadUsers(); }, [page]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    try {
      await usersApi.create({
        email: newEmail,
        fullName: newName,
        password: newPassword,
        roleIds: newRoleIds,
        teamId: newTeamId || undefined,
        teamRole: newTeamId ? newTeamRole : undefined,
      });
      toast.success('User created — a welcome email has been sent');
      setShowCreate(false);
      setNewEmail(''); setNewName(''); setNewPassword(''); setNewRoleIds([]); setNewTeamId(''); setNewTeamRole('MEMBER');
      loadUsers();
    } catch (err: any) {
      toast.error(err.response?.data?.message || 'Failed to create user');
    }
    setCreating(false);
  };

  const handleDelete = async (id: string, email: string) => {
    setDeleteTarget({ id, email });
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await usersApi.delete(deleteTarget.id);
      toast.success('User deleted');
      setDeleteTarget(null);
      loadUsers();
    } catch {
      toast.error('Failed to delete user');
    }
    setDeleting(false);
  };

  const handleResetPassword = async () => {
    if (!showResetPwd || !newPwd) return;
    try {
      await usersApi.resetPassword(showResetPwd, newPwd);
      toast.success('Password reset successfully');
      setShowResetPwd(null);
      setNewPwd('');
    } catch {
      toast.error('Failed to reset password');
    }
  };

  const columns = [
    {
      key: 'fullName',
      header: 'User',
      render: (u: any) => (
        <div>
          <div className="font-medium text-slate-800">{u.fullName}</div>
          <div className="text-xs text-slate-400">{u.email}</div>
        </div>
      ),
    },
    {
      key: 'roles',
      header: 'Roles',
      render: (u: any) => (
        <div className="flex flex-wrap gap-1">
          {u.userRoles?.map((ur: any) => (
            <span key={ur.role.id} className="text-xs bg-blue-50 text-blue-700 border border-blue-200 px-2 py-0.5 rounded-full flex items-center gap-1">
              <Shield size={10} />
              {ur.role.name}
            </span>
          ))}
        </div>
      ),
    },
    {
      key: 'isActive',
      header: 'Status',
      render: (u: any) => (
        <span className={`text-xs px-2 py-1 rounded-full font-medium ${u.isActive ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-700'}`}>
          {u.isActive ? 'Active' : 'Inactive'}
        </span>
      ),
    },
    {
      key: 'lastLoginAt',
      header: 'Last Login',
      render: (u: any) => (
        <span className="text-xs text-slate-500">
          {u.lastLoginAt ? format(new Date(u.lastLoginAt), 'MMM dd, HH:mm') : 'Never'}
        </span>
      ),
    },
    {
      key: 'createdAt',
      header: 'Created',
      render: (u: any) => (
        <span className="text-xs text-slate-500">{format(new Date(u.createdAt), 'MMM dd, yyyy')}</span>
      ),
    },
    {
      key: 'actions',
      header: '',
      render: (u: any) => (
        <div className="flex items-center gap-1">
          {hasPermission('users:update') && (
            <button onClick={() => setShowResetPwd(u.id)} className="p-1.5 text-slate-400 hover:text-orange-600 hover:bg-orange-50 rounded" title="Reset Password">
              <KeyRound size={14} />
            </button>
          )}
          {hasPermission('users:delete') && (
            <button onClick={() => handleDelete(u.id, u.email)} className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded" title="Delete">
              <Trash2 size={14} />
            </button>
          )}
        </div>
      ),
    },
  ];

  if (loading && users.length === 0) return <PageLoader />;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-end">
        {hasPermission('users:create') && (
          <button onClick={() => setShowCreate(true)} className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium">
            <Plus size={16} /> Add User
          </button>
        )}
      </div>

      <Card padding="none">
        <DataTable columns={columns} data={users} keyExtractor={(u) => u.id} isLoading={loading} emptyMessage="No users found" />
        {total > LIMIT && <Pagination page={page} totalPages={Math.ceil(total / LIMIT)} total={total} limit={LIMIT} onPageChange={setPage} />}
      </Card>

      {/* Create User Modal */}
      {showCreate && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md p-6">
            <h3 className="text-lg font-bold text-slate-800 mb-5">Create User</h3>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Full Name *</label>
                <input required value={newName} onChange={(e) => setNewName(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Email *</label>
                <input required type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Password *</label>
                <input required type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" minLength={8} />
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 mb-1">Roles</label>
                <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg p-2 space-y-1">
                  {roles.map((role) => (
                    <label key={role.id} className="flex items-center gap-2 text-sm cursor-pointer hover:bg-slate-50 p-1 rounded">
                      <input
                        type="checkbox"
                        checked={newRoleIds.includes(role.id)}
                        onChange={(e) => setNewRoleIds(e.target.checked ? [...newRoleIds, role.id] : newRoleIds.filter((id) => id !== role.id))}
                        className="rounded"
                      />
                      <span>{role.name}</span>
                    </label>
                  ))}
                </div>
              </div>
              {teams.length > 0 && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1">Assign to Team</label>
                    <select value={newTeamId} onChange={(e) => setNewTeamId(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                      <option value="">— No team —</option>
                      {teams.map((t: any) => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  </div>
                  {newTeamId && (
                    <div>
                      <label className="block text-sm font-medium text-slate-700 mb-1">Team Role</label>
                      <select value={newTeamRole} onChange={(e) => setNewTeamRole(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                        <option value="MEMBER">Member</option>
                        <option value="LEAD">Lead</option>
                      </select>
                    </div>
                  )}
                </div>
              )}
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowCreate(false)} className="px-4 py-2 text-slate-600 text-sm">Cancel</button>
                <button type="submit" disabled={creating} className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium disabled:opacity-50">
                  {creating ? 'Creating...' : 'Create User'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset Password Modal */}
      {showResetPwd && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <h3 className="text-lg font-bold text-slate-800 mb-4">Reset Password</h3>
            <input
              type="password"
              value={newPwd}
              onChange={(e) => setNewPwd(e.target.value)}
              placeholder="New password (min 8 chars)"
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 mb-4"
              minLength={8}
            />
            <div className="flex justify-end gap-3">
              <button onClick={() => { setShowResetPwd(null); setNewPwd(''); }} className="px-4 py-2 text-slate-600 text-sm">Cancel</button>
              <button onClick={handleResetPassword} className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-sm font-medium">Reset</button>
            </div>
          </div>
        </div>
      )}

      <ConfirmModal
        open={!!deleteTarget}
        title="Delete User"
        message={<>Are you sure you want to delete <strong>{deleteTarget?.email}</strong>? This action cannot be undone.</>}
        confirmLabel="Delete User"
        variant="danger"
        loading={deleting}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
