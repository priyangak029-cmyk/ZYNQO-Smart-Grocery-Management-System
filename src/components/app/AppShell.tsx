import React, { useState } from 'react';
import {
  BarChart3,
  Bell,
  Boxes,
  CalendarClock,
  LayoutDashboard,
  LogOut,
  Menu,
  Package,
  Receipt,
  RefreshCw,
  Settings,
  TrendingUp,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { ZynqoLogo } from '../ZynqoBrand';
import type { AppScreen, Language, StoreSettings, User } from '../../types';
import { getT } from '../../i18n/translations';

interface AppShellProps {
  user: User;
  store: StoreSettings;
  activeScreen: AppScreen;
  language: Language;
  isOnline: boolean;
  pendingSyncCount: number;
  alertCount: number;
  syncing: boolean;
  onNavigate: (screen: AppScreen) => void;
  onSyncNow: () => void;
  onLogout: () => void;
  onBackToWebsite: () => void;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  user,
  store,
  activeScreen,
  language,
  isOnline,
  pendingSyncCount,
  alertCount,
  syncing,
  onNavigate,
  onSyncNow,
  onLogout,
  onBackToWebsite,
  children,
}) => {
  const t = getT(language);
  const isOwner = user.role === 'owner';
  const canBill = isOwner || user.can_billing === 1;
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);

  type NavItem = {
    id: AppScreen;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
    badge?: number;
  };

  const allNavItems: NavItem[] = [
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard, visible: true },
    { id: 'billing', label: t.nav.billing, icon: Receipt, visible: canBill },
    { id: 'products', label: t.nav.products, icon: Package, visible: true },
    { id: 'inventory', label: t.nav.inventory, icon: Boxes, visible: true },
    { id: 'expiry', label: t.nav.expiry, icon: CalendarClock, visible: true },
    { id: 'forecast', label: t.nav.forecast, icon: TrendingUp, visible: true },
    { id: 'alerts', label: t.nav.alerts, icon: Bell, visible: true, badge: alertCount },
    { id: 'reports', label: t.nav.reports, icon: BarChart3, visible: isOwner },
    { id: 'settings', label: t.nav.settings, icon: Settings, visible: true },
  ];

  const navItems = allNavItems.filter((item) => item.visible);

  const mobileTabs: Array<{ id: AppScreen; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    { id: canBill ? 'billing' : 'products', label: canBill ? t.nav.billing : t.nav.products, icon: canBill ? Receipt : Package },
    { id: 'expiry', label: t.nav.expiry, icon: CalendarClock },
    { id: 'alerts', label: t.nav.alerts, icon: Bell },
  ];

  return (
    <div className="min-h-screen bg-[#F6F8F7] text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-30">
        <div className="h-16 px-5 border-b border-slate-100 flex items-center justify-between">
          <ZynqoLogo variant="light" size="sm" />
        </div>

        <div className="px-4 py-3 border-b border-slate-100">
          <p className="text-xs font-bold text-slate-900 truncate">{store.name}</p>
          <p className="text-[11px] text-slate-500 truncate">
            {user.name} · {isOwner ? t.roles.owner : t.roles.employee}
          </p>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const active = activeScreen === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                className={`w-full min-h-[42px] px-3.5 py-2 rounded-xl text-sm font-semibold flex items-center justify-between transition-colors ${
                  active
                    ? 'bg-[#064E3B] text-white'
                    : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-950'
                }`}
              >
                <span className="inline-flex items-center gap-3 truncate">
                  <item.icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span
                    className={`font-mono-tabular text-[11px] font-bold px-1.5 py-0.5 rounded-md ${
                      active ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Connectivity & Sync Status */}
        <div className="p-3 border-t border-slate-100 space-y-2">
          <div
            className={`px-3 py-2.5 rounded-xl border text-xs ${
              isOnline
                ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                : 'bg-amber-50 border-amber-200 text-amber-950'
            }`}
          >
            <div className="flex items-center justify-between font-semibold">
              <span className="inline-flex items-center gap-1.5">
                {isOnline ? <Wifi className="w-3.5 h-3.5 text-emerald-700" /> : <WifiOff className="w-3.5 h-3.5 text-amber-700" />}
                {isOnline ? t.status.online : t.status.offline}
              </span>
              {pendingSyncCount > 0 && (
                <span className="font-mono-tabular font-bold">{pendingSyncCount}</span>
              )}
            </div>
            {pendingSyncCount > 0 && isOnline && (
              <button
                type="button"
                disabled={syncing}
                onClick={onSyncNow}
                className="mt-2 w-full py-1.5 bg-[#064E3B] text-white rounded-lg text-[11px] font-semibold inline-flex items-center justify-center gap-1"
              >
                <RefreshCw className={`w-3 h-3 ${syncing ? 'animate-spin' : ''}`} />
                {syncing ? t.status.syncing : `${t.status.syncNow} (${pendingSyncCount})`}
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={onBackToWebsite}
              className="flex-1 py-2 px-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg truncate"
            >
              {t.nav.backToSite}
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="py-2 px-2.5 text-xs font-semibold text-red-700 hover:bg-red-50 rounded-lg inline-flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" />
              {t.nav.logout}
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Compact Header */}
      <header className="lg:hidden sticky top-0 z-30 h-13 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 flex items-center justify-between gap-3">
        <ZynqoLogo variant="light" size="sm" />

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => (pendingSyncCount > 0 && isOnline ? onSyncNow() : onNavigate('settings'))}
            className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 ${
              isOnline ? 'bg-emerald-50 text-emerald-900' : 'bg-amber-50 text-amber-900'
            }`}
          >
            {isOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            <span>{isOnline ? t.status.online : t.status.offline}</span>
            {pendingSyncCount > 0 && <span className="font-mono-tabular font-bold">({pendingSyncCount})</span>}
          </button>

          <button
            type="button"
            onClick={() => setMobileMoreOpen(true)}
            className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
            aria-label="Open Navigation Menu"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-64 pb-20 lg:pb-8">
        {!isOnline && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-8 py-2 text-xs font-medium text-amber-950 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2">
              <WifiOff className="w-3.5 h-3.5 shrink-0" />
              {t.status.offlineModeNote}
            </span>
            {pendingSyncCount > 0 && (
              <span className="font-mono-tabular font-bold shrink-0">
                {t.status.pendingSync}: {pendingSyncCount}
              </span>
            )}
          </div>
        )}

        <div className="max-w-7xl mx-auto p-4 sm:p-6 lg:p-8">{children}</div>
      </main>

      {/* Mobile Bottom Tab Bar (Compact 56px height) */}
      <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-14 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-5">
        {mobileTabs.map((tab) => {
          const active = activeScreen === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onNavigate(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold ${
                active ? 'text-[#064E3B]' : 'text-slate-500'
              }`}
            >
              <tab.icon className="w-4 h-4" />
              <span className="truncate max-w-[60px]">{tab.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMoreOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-500"
        >
          <Settings className="w-4 h-4" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile Full Navigation Drawer */}
      {mobileMoreOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-end sm:items-center justify-center">
          <div className="bg-white w-full sm:max-w-sm rounded-t-3xl sm:rounded-2xl p-5 space-y-3 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <p className="font-display font-bold text-slate-900">{store.name}</p>
                <p className="text-xs text-slate-500">
                  {user.name} · {isOwner ? t.roles.owner : t.roles.employee}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMobileMoreOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onNavigate(item.id);
                    setMobileMoreOpen(false);
                  }}
                  className={`min-h-[48px] px-3 py-2.5 rounded-xl border text-left text-xs font-semibold flex items-center gap-2.5 ${
                    activeScreen === item.id
                      ? 'bg-[#064E3B] text-white border-[#064E3B]'
                      : 'bg-slate-50 text-slate-800 border-slate-200'
                  }`}
                >
                  <item.icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-100 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  onBackToWebsite();
                }}
                className="flex-1 min-h-[44px] rounded-xl border border-slate-300 text-xs font-semibold text-slate-700"
              >
                {t.nav.backToSite}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMoreOpen(false);
                  onLogout();
                }}
                className="flex-1 min-h-[44px] rounded-xl bg-red-50 text-red-800 text-xs font-semibold"
              >
                {t.nav.logout}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
