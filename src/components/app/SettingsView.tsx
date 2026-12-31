import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Globe,
  RefreshCw,
  Shield,
  Store,
  UserPlus,
  Users,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { Language, PendingOp, StoreSettings, User } from '../../types';
import { getT } from '../../i18n/translations';
import { api } from '../../lib/api';
import { usePWAInstall } from '../../hooks/usePWAInstall';

interface SettingsViewProps {
  user: User;
  store: StoreSettings;
  language: Language;
  isOnline: boolean;
  simulatedOffline: boolean;
  pendingOps: PendingOp[];
  lastSyncedAt: string | null;
  syncing: boolean;
  onLanguageChange: (lang: Language) => Promise<void>;
  onToggleSimulatedOffline: (val: boolean) => void;
  onTriggerSync: () => Promise<void>;
  onStoreUpdated: (store: StoreSettings) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  user,
  store,
  language,
  isOnline,
  simulatedOffline,
  pendingOps,
  lastSyncedAt,
  syncing,
  onLanguageChange,
  onToggleSimulatedOffline,
  onTriggerSync,
  onStoreUpdated,
}) => {
  const t = getT(language);
  const isOwner = user.role === 'owner';
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  // Store settings form
  const [storeName, setStoreName] = useState(store.name);
  const [storeAddress, setStoreAddress] = useState(store.address);
  const [storePhone, setStorePhone] = useState(store.phone);
  const [gstNumber, setGstNumber] = useState(store.gst_number);
  const [reminderDays, setReminderDays] = useState(String(store.expiry_reminder_days || 15));
  const [lowStockThreshold, setLowStockThreshold] = useState(String(store.low_stock_threshold || 10));
  const [storeMsg, setStoreMsg] = useState('');

  // Employees state
  const [employees, setEmployees] = useState<User[]>([]);
  const [empName, setEmpName] = useState('');
  const [empUsername, setEmpUsername] = useState('');
  const [empPassword, setEmpPassword] = useState('');
  const [empCanBilling, setEmpCanBilling] = useState(true);
  const [empMsg, setEmpMsg] = useState('');
  const [empError, setEmpError] = useState('');

  useEffect(() => {
    setStoreName(store.name);
    setStoreAddress(store.address);
    setStorePhone(store.phone);
    setGstNumber(store.gst_number);
    setReminderDays(String(store.expiry_reminder_days || 15));
    setLowStockThreshold(String(store.low_stock_threshold || 10));
  }, [store]);

  useEffect(() => {
    if (isOwner && isOnline) {
      api
        .getEmployees()
        .then((res) => setEmployees(res.employees))
        .catch(() => {});
    }
  }, [isOwner, isOnline]);

  const handleSaveStore = async (e: React.FormEvent) => {
    e.preventDefault();
    setStoreMsg('');
    try {
      const res = await api.updateStoreSettings({
        name: storeName,
        address: storeAddress,
        phone: storePhone,
        gst_number: gstNumber,
        expiry_reminder_days: Number(reminderDays) || 15,
        low_stock_threshold: Number(lowStockThreshold) || 10,
      });
      onStoreUpdated(res.store);
      setStoreMsg('Store settings saved.');
    } catch (err) {
      setStoreMsg(err instanceof Error ? err.message : 'Unable to save settings.');
    }
  };

  const handleCreateEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmpError('');
    setEmpMsg('');
    try {
      const res = await api.createEmployee({
        name: empName,
        username: empUsername,
        password: empPassword,
        can_billing: empCanBilling,
      });
      setEmployees((prev) => [res.employee, ...prev]);
      setEmpName('');
      setEmpUsername('');
      setEmpPassword('');
      setEmpCanBilling(true);
      setEmpMsg(`Employee account created for ${res.employee.email}.`);
    } catch (err) {
      setEmpError(err instanceof Error ? err.message : 'Unable to create employee.');
    }
  };

  const toggleEmployeeField = async (emp: User, field: 'can_billing' | 'is_active') => {
    try {
      const nextVal = emp[field] === 1 ? false : true;
      const res = await api.updateEmployee(emp.id, { [field]: nextVal });
      setEmployees((prev) => prev.map((e) => (e.id === emp.id ? res.employee : e)));
    } catch (err) {
      setEmpError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <h1 className="font-display text-2xl font-bold text-slate-900">{t.settings.title}</h1>

      {/* Language Switcher */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0">
            <Globe className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-base font-bold text-slate-900">{t.settings.languageTitle}</h2>
            <p className="text-xs text-slate-500 mt-0.5">{t.settings.languageDesc}</p>
          </div>
        </div>
        <div className="inline-flex p-1 bg-slate-100 rounded-xl self-start sm:self-center shrink-0">
          <button
            type="button"
            onClick={() => onLanguageChange('en')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
              language === 'en' ? 'bg-[#064E3B] text-white' : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            English
          </button>
          <button
            type="button"
            onClick={() => onLanguageChange('ta')}
            className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
              language === 'ta' ? 'bg-[#064E3B] text-white' : 'text-slate-700 hover:text-slate-900'
            }`}
          >
            தமிழ் (Tamil)
          </button>
        </div>
      </div>

      {/* Offline Storage & Sync Center */}
      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                isOnline ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-800'
              }`}
            >
              {isOnline ? <Wifi className="w-5 h-5" /> : <WifiOff className="w-5 h-5" />}
            </div>
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">{t.settings.offlineTitle}</h2>
              <p className="text-xs text-slate-500 mt-0.5">{t.settings.offlineDesc}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={simulatedOffline}
                onChange={(e) => onToggleSimulatedOffline(e.target.checked)}
                className="accent-amber-700"
              />
              {t.status.simulateOffline}
            </label>
            <button
              type="button"
              disabled={!isOnline || syncing || pendingOps.length === 0}
              onClick={onTriggerSync}
              className="px-4 py-2 bg-[#064E3B] hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? t.status.syncing : t.status.syncNow}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100 text-xs">
          <div className="p-3 rounded-xl bg-slate-50">
            <span className="text-slate-500">Connection Status</span>
            <p className={`mt-1 font-bold ${isOnline ? 'text-emerald-800' : 'text-amber-800'}`}>
              {isOnline ? t.status.online : t.status.offline}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50">
            <span className="text-slate-500">{t.settings.pendingOpsLabel}</span>
            <p className="mt-1 font-mono-tabular font-bold text-slate-900">{pendingOps.length}</p>
          </div>
          <div className="p-3 rounded-xl bg-slate-50">
            <span className="text-slate-500">{t.settings.lastSyncedLabel}</span>
            <p className="mt-1 font-mono-tabular font-semibold text-slate-800">
              {lastSyncedAt ? lastSyncedAt.slice(0, 19).replace('T', ' ') : '—'}
            </p>
          </div>
        </div>
      </div>

      {/* PWA Install Card */}
      {!isInstalled && (
        <div className="bg-emerald-50/70 rounded-2xl border border-emerald-200 p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-base font-bold text-emerald-950">{t.settings.installTitle}</h2>
            <p className="text-xs text-emerald-900/80 mt-0.5">{t.settings.installDesc}</p>
          </div>
          {isInstallable ? (
            <button
              type="button"
              onClick={install}
              className="px-4 py-2.5 bg-[#064E3B] hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-2 shrink-0"
            >
              <Download className="w-4 h-4" />
              {t.settings.installButton}
            </button>
          ) : isIOS ? (
            <button
              type="button"
              onClick={() => setShowIOSGuide((v) => !v)}
              className="px-4 py-2.5 bg-white border border-emerald-300 text-emerald-900 text-xs font-semibold rounded-xl shrink-0"
            >
              Install on iPhone / iPad
            </button>
          ) : (
            <span className="text-xs font-medium text-emerald-800">
              Use browser menu → Install ZYNQO
            </span>
          )}
        </div>
      )}

      {showIOSGuide && (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 text-xs text-slate-700">
          Tap the <strong>Share</strong> icon in Safari, then scroll and tap <strong>Add to Home Screen</strong>.
        </div>
      )}

      {/* Owner-Only Store Profile & Team Management */}
      {isOwner && (
        <>
          <form onSubmit={handleSaveStore} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex items-center gap-2.5">
              <Store className="w-5 h-5 text-emerald-700" />
              <h2 className="font-display text-base font-bold text-slate-900">{t.settings.storeTitle}</h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.settings.storeName}</label>
                <input
                  type="text"
                  required
                  value={storeName}
                  onChange={(e) => setStoreName(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.settings.storePhone}</label>
                <input
                  type="text"
                  value={storePhone}
                  onChange={(e) => setStorePhone(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.settings.storeAddress}</label>
                <input
                  type="text"
                  value={storeAddress}
                  onChange={(e) => setStoreAddress(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.settings.gstNumber}</label>
                <input
                  type="text"
                  value={gstNumber}
                  onChange={(e) => setGstNumber(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.settings.expiryReminderDays}</label>
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={reminderDays}
                  onChange={(e) => setReminderDays(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">{t.settings.lowStockThreshold}</label>
                <input
                  type="number"
                  min="1"
                  max="1000"
                  value={lowStockThreshold}
                  onChange={(e) => setLowStockThreshold(e.target.value)}
                  className="w-full h-10 px-3 rounded-xl border border-slate-300 text-sm font-mono-tabular"
                />
              </div>
            </div>

            {storeMsg && (
              <p className="text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                {storeMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={!isOnline}
              className="px-5 py-2.5 bg-[#064E3B] hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl disabled:opacity-50"
            >
              {t.settings.saveStore}
            </button>
          </form>

          {/* Employee Management */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
            <div className="flex items-center gap-2.5">
              <Users className="w-5 h-5 text-emerald-700" />
              <h2 className="font-display text-base font-bold text-slate-900">{t.settings.teamTitle}</h2>
            </div>

            <form onSubmit={handleCreateEmployee} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-emerald-700" />
                {t.settings.addEmployee}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <input
                  type="text"
                  required
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  placeholder={t.settings.employeeName}
                  className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
                />
                <input
                  type="text"
                  required
                  minLength={3}
                  autoCapitalize="none"
                  autoCorrect="off"
                  pattern="[a-zA-Z0-9._@-]{3,80}"
                  title="3–80 characters: letters, numbers, ., _, -, or @ (no spaces)"
                  value={empUsername}
                  onChange={(e) => setEmpUsername(e.target.value)}
                  placeholder={t.settings.employeeEmail}
                  className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={empPassword}
                  onChange={(e) => setEmpPassword(e.target.value)}
                  placeholder={t.settings.employeePassword}
                  className="h-10 px-3 rounded-xl border border-slate-300 bg-white text-sm"
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={empCanBilling}
                    onChange={(e) => setEmpCanBilling(e.target.checked)}
                    className="accent-[#064E3B]"
                  />
                  {t.settings.allowBilling}
                </label>
                <button
                  type="submit"
                  disabled={!isOnline}
                  className="px-4 py-2 bg-[#064E3B] hover:bg-emerald-800 text-white text-xs font-semibold rounded-xl disabled:opacity-50"
                >
                  {t.settings.createEmployeeBtn}
                </button>
              </div>
              {empMsg && <p className="text-xs font-semibold text-emerald-800">{empMsg}</p>}
              {empError && <p className="text-xs font-semibold text-red-700">{empError}</p>}
            </form>

            {employees.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-4">{t.settings.noEmployees}</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {employees.map((emp) => (
                  <div key={emp.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{emp.name}</p>
                      <p className="text-xs text-slate-500">
                        {emp.email} · {emp.is_active === 1 ? t.settings.activeAccount : t.settings.disabledAccount}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!isOnline}
                        onClick={() => toggleEmployeeField(emp, 'can_billing')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                          emp.can_billing === 1
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-slate-100 border-slate-200 text-slate-600'
                        }`}
                      >
                        POS Billing: {emp.can_billing === 1 ? 'Allowed' : 'Blocked'}
                      </button>
                      <button
                        type="button"
                        disabled={!isOnline}
                        onClick={() => toggleEmployeeField(emp, 'is_active')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                          emp.is_active === 1
                            ? 'bg-white border-slate-300 text-slate-700 hover:bg-red-50 hover:text-red-800'
                            : 'bg-red-50 border-red-200 text-red-800'
                        }`}
                      >
                        {emp.is_active === 1 ? 'Disable' : 'Enable'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}

      {/* Current User Profile Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#064E3B] text-white flex items-center justify-center shrink-0">
            <Shield className="w-5 h-5" />
          </div>
          <div>
            <p className="text-sm font-bold text-slate-900">{user.name}</p>
            <p className="text-xs text-slate-500">
              {user.email} · {isOwner ? t.roles.ownerAccess : t.roles.employeeAccess}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
