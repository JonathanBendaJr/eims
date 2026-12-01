import React, { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard, Server, Database, Globe, Network, Activity, AlertTriangle,
  Bell, Settings, Users, FileText, ChevronDown, ChevronRight, Shield, LogOut, Menu,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useBranding } from '../../contexts/BrandingContext';

interface NavItem {
  label: string;
  to?: string;
  icon: React.ReactNode;
  children?: { label: string; to: string }[];
}

const navItems: NavItem[] = [
  { label: 'Dashboard', to: '/', icon: <LayoutDashboard size={18} /> },
  {
    label: 'Resources',
    icon: <Server size={18} />,
    children: [
      { label: 'All Resources', to: '/resources' },
      { label: 'Databases', to: '/resources?type=DATABASE' },
      { label: 'Applications & Services', to: '/resources?type=WEB_SERVICE' },
      { label: 'Servers & Network', to: '/resources?type=NETWORK_DEVICE' },
    ],
  },
  { label: 'Live Monitoring', to: '/live', icon: <Activity size={18} /> },
  { label: 'Incidents', to: '/incidents', icon: <AlertTriangle size={18} /> },
  { label: 'Notifications', to: '/notifications', icon: <Bell size={18} /> },
  { label: 'Reports & Analytics', to: '/reports', icon: <FileText size={18} /> },
  { label: 'User Management', to: '/users', icon: <Users size={18} /> },
  { label: 'Audit Logs', to: '/audit', icon: <Shield size={18} /> },
  { label: 'System Settings', to: '/settings', icon: <Settings size={18} /> },
];

export function Sidebar({ collapsed, onToggle }: { collapsed: boolean; onToggle: () => void }) {
  const location = useLocation();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const { appTitle, logoUrl } = useBranding();
  const [openGroups, setOpenGroups] = useState<Set<string>>(new Set(['Resources']));

  const toggleGroup = (label: string) => {
    setOpenGroups((prev) => {
      const next = new Set(prev);
      next.has(label) ? next.delete(label) : next.add(label);
      return next;
    });
  };

  const isGroupActive = (item: NavItem) =>
    item.children?.some((c) => location.pathname === c.to || location.pathname.startsWith(c.to.split('?')[0]));

  return (
    <aside
      className={`fixed left-0 top-0 h-screen bg-slate-900 text-slate-100 flex flex-col transition-all duration-300 z-40 ${collapsed ? 'w-16' : 'w-64'}`}
    >
      {/* Logo / Header */}
      <div className="flex items-center gap-3 px-4 py-4 border-b border-slate-700 min-h-16">
        {logoUrl ? (
          <img src={logoUrl} alt="Logo" className="flex-shrink-0 w-8 h-8 rounded-lg object-contain bg-white p-0.5" />
        ) : (
          <div className="flex-shrink-0 w-8 h-8 bg-blue-500 rounded-lg flex items-center justify-center font-bold text-sm">
            {appTitle.charAt(0).toUpperCase()}
          </div>
        )}
        {!collapsed && (
          <div className="overflow-hidden">
            <div className="text-sm font-bold leading-tight text-white truncate">{appTitle}</div>
            <div className="text-xs text-slate-400 truncate">Infrastructure Monitor</div>
          </div>
        )}
        <button
          onClick={onToggle}
          className="ml-auto text-slate-400 hover:text-white p-1 rounded"
          aria-label="Toggle sidebar"
        >
          <Menu size={16} />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto py-3 px-2">
        {navItems.map((item) => {
          if (item.children) {
            const isOpen = openGroups.has(item.label);
            const active = isGroupActive(item);

            return (
              <div key={item.label}>
                <button
                  onClick={() => toggleGroup(item.label)}
                  className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                    active ? 'text-white bg-slate-700/60' : 'text-slate-400 hover:text-white hover:bg-slate-800'
                  }`}
                >
                  <span className="flex-shrink-0">{item.icon}</span>
                  {!collapsed && (
                    <>
                      <span className="flex-1 text-left">{item.label}</span>
                      {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    </>
                  )}
                </button>
                {!collapsed && isOpen && (
                  <div className="ml-9 mt-1 space-y-0.5">
                    {item.children.map((child) => (
                      <NavLink
                        key={child.to}
                        to={child.to}
                        className={({ isActive }) =>
                          `block px-3 py-1.5 rounded text-xs transition-colors ${
                            isActive ? 'text-white bg-blue-600' : 'text-slate-400 hover:text-white hover:bg-slate-800'
                          }`
                        }
                      >
                        {child.label}
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            );
          }

          return (
            <NavLink
              key={item.to}
              to={item.to!}
              end={item.to === '/'}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors ${
                  isActive ? 'text-white bg-blue-600' : 'text-slate-400 hover:text-white hover:bg-slate-800'
                }`
              }
            >
              <span className="flex-shrink-0">{item.icon}</span>
              {!collapsed && <span>{item.label}</span>}
            </NavLink>
          );
        })}
      </nav>

      {/* User info at bottom */}
      {user && (
        <div className="border-t border-slate-700 p-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate('/profile')}
              className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center text-white text-sm font-bold flex-shrink-0 hover:bg-blue-400 transition-colors"
              title="View profile"
            >
              {user.fullName.charAt(0).toUpperCase()}
            </button>
            {!collapsed && (
              <button onClick={() => navigate('/profile')} className="overflow-hidden flex-1 text-left hover:opacity-80">
                <div className="text-xs font-medium text-white truncate">{user.fullName}</div>
                <div className="text-xs text-slate-400 truncate">{user.email}</div>
              </button>
            )}
            <button
              onClick={logout}
              className="text-slate-400 hover:text-red-400 transition-colors p-1"
              title="Logout"
            >
              <LogOut size={16} />
            </button>
          </div>
        </div>
      )}
    </aside>
  );
}
