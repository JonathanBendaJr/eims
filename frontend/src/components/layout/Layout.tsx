import React, { useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { Bell, Sun, Moon } from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { useTheme } from '../../contexts/ThemeContext';

const PAGE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/live': 'Live Monitoring',
  '/resources': 'Resources',
  '/incidents': 'Incidents',
  '/notifications': 'Notifications',
  '/reports': 'Reports & Analytics',
  '/users': 'User Management',
  '/audit': 'Audit Logs',
  '/settings': 'System Settings',
};

export function Layout() {
  const [collapsed, setCollapsed] = useState(false);
  const location = useLocation();
  const { user } = useAuth();
  const { isDark, toggleTheme } = useTheme();

  const sidebarWidth = collapsed ? 64 : 256;

  const pageTitle = Object.entries(PAGE_TITLES).find(([path]) =>
    path === '/' ? location.pathname === '/' : location.pathname.startsWith(path)
  )?.[1] || 'EIMS';

  return (
    <div className="flex min-h-screen bg-slate-100 dark:bg-slate-900 transition-colors duration-200">
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} />

      <div className="flex-1 flex flex-col min-w-0" style={{ marginLeft: sidebarWidth }}>
        {/* Header */}
        <header className="sticky top-0 z-30 bg-white dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 px-6 flex items-center justify-between h-16 shadow-sm transition-colors duration-200">
          <div>
            <h1 className="text-lg font-semibold text-slate-800 dark:text-slate-100">{pageTitle}</h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">Enterprise Infrastructure Monitoring System</p>
          </div>
          <div className="flex items-center gap-2">
            {/* Theme toggle */}
            <button
              onClick={toggleTheme}
              className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
              title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {isDark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors">
              <Bell size={18} />
            </button>
            <div className="flex items-center gap-2 bg-slate-100 dark:bg-slate-700 rounded-lg px-3 py-1.5">
              <div className="w-6 h-6 rounded-full bg-blue-500 flex items-center justify-center text-white text-xs font-bold">
                {user?.fullName.charAt(0)}
              </div>
              <span className="text-sm text-slate-700 dark:text-slate-200 font-medium">{user?.fullName}</span>
            </div>
          </div>
        </header>

        {/* Main content */}
        <main className="flex-1 p-6 overflow-auto">
          <Outlet />
        </main>

        {/* Footer */}
        <footer className="bg-white dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 px-6 py-3 text-center text-xs text-slate-400 dark:text-slate-500 transition-colors duration-200">
          Enterprise Infrastructure Monitoring System (EIMS) &mdash; &copy; {new Date().getFullYear()}
        </footer>
      </div>
    </div>
  );
}
