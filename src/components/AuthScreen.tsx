import React, { useEffect, useState } from 'react';
import { ArrowLeft, Building2, Lock, ShieldCheck, User as UserIcon, WifiOff } from 'lucide-react';
import { ZynqoLogo } from './ZynqoBrand';
import { api, setAuthToken } from '../lib/api';
import { getOfflineSessionSnapshot, saveOfflineSessionSnapshot } from '../lib/offlineDb';
import type { Language, StoreSettings, User } from '../types';

interface AuthScreenProps {
  initialMode?: 'login' | 'register';
  initialPlanTier?: string;
  isOnline: boolean;
  language: Language;
  onBackToWebsite: () => void;
  onAuthenticated: (user: User, store: StoreSettings, isOfflineRestore?: boolean) => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  initialMode = 'login',
  initialPlanTier = 'growth',
  isOnline,
  language,
  onBackToWebsite,
  onAuthenticated,
}) => {
  const [mode, setMode] = useState<'owner_login' | 'employee_login' | 'register'>(
    initialMode === 'register' ? 'register' : 'owner_login'
  );
  const [hasStore, setHasStore] = useState<boolean | null>(null);
  const [offlineSnapshot, setOfflineSnapshot] = useState<{ user: User; store: StoreSettings } | null>(null);

  // Login state
  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register store state
  const [storeName, setStoreName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [regUsername, setRegUsername] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regAddress, setRegAddress] = useState('');
  const [includeStarterCatalog, setIncludeStarterCatalog] = useState(true);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    getOfflineSessionSnapshot().then((snap) => {
      if (snap) setOfflineSnapshot({ user: snap.user, store: snap.store });
    });

    if (isOnline) {
      api
        .getBootstrapStatus()
        .then((res) => {
          setHasStore(res.hasStore);
          if (!res.hasStore && initialMode !== 'login') {
            setMode('register');
          }
        })
        .catch(() => setHasStore(true));
    }
  }, [isOnline, initialMode]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const expectedRole = mode === 'employee_login' ? 'employee' : 'owner';
      const res = await api.login({ username: loginUsername, password: loginPassword, expectedRole });
      setAuthToken(res.token);
      await saveOfflineSessionSnapshot(res.user, res.store);
      onAuthenticated(res.user, res.store, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await api.registerStore({
        storeName,
        ownerName,
        username: regUsername,
        password: regPassword,
        phone: regPhone,
        address: regAddress,
        planTier: initialPlanTier,
        includeStarterCatalog,
        language,
      });
      setAuthToken(res.token);
      await saveOfflineSessionSnapshot(res.user, res.store);
      onAuthenticated(res.user, res.store, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to register store.');
    } finally {
      setLoading(false);
    }
  };

  const handleOfflineContinue = () => {
    if (!offlineSnapshot) return;
    onAuthenticated(offlineSnapshot.user, offlineSnapshot.store, true);
  };

  return (
    <div className="min-h-screen bg-[#F6F8F7] flex flex-col justify-between p-4 sm:p-6">
      <div className="max-w-5xl w-full mx-auto flex items-center justify-between py-2">
        <button
          type="button"
          onClick={onBackToWebsite}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-emerald-900 min-h-[40px] px-2 rounded-lg"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Website
        </button>
        <ZynqoLogo variant="light" size="sm" />
      </div>

      <div className="max-w-md w-full mx-auto my-8">
        {!isOnline && offlineSnapshot && (
          <div className="mb-4 bg-amber-50 border border-amber-200 rounded-2xl p-4">
            <div className="flex items-start gap-3">
              <WifiOff className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="text-sm font-bold text-amber-950">You are currently offline</p>
                <p className="text-xs text-amber-800 mt-1">
                  Resume offline POS for <strong>{offlineSnapshot.store.name}</strong> as {offlineSnapshot.user.name} ({offlineSnapshot.user.role}).
                </p>
                <button
                  type="button"
                  onClick={handleOfflineContinue}
                  className="mt-3 px-4 py-2 bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold rounded-lg"
                >
                  Open Offline Workspace
                </button>
              </div>
            </div>
          </div>
        )}

        {hasStore === false && mode !== 'register' && (
          <div className="mb-4 bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center justify-between gap-3">
            <p className="text-xs text-emerald-900 font-medium">
              No store configured yet. Create your Store Owner account to launch ZYNQO.
            </p>
            <button
              type="button"
              onClick={() => setMode('register')}
              className="px-3 py-1.5 bg-[#064E3B] text-white text-xs font-semibold rounded-lg whitespace-nowrap shrink-0"
            >
              Setup Store
            </button>
          </div>
        )}

        <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm">
          {/* Mode Tabs */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-xl mb-6">
            <button
              type="button"
              onClick={() => {
                setMode('owner_login');
                setError('');
              }}
              className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors ${
                mode === 'owner_login' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Owner Login
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('employee_login');
                setError('');
              }}
              className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors ${
                mode === 'employee_login' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Employee
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors ${
                mode === 'register' ? 'bg-white text-emerald-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              New Store
            </button>
          </div>

          {mode !== 'register' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  {mode === 'owner_login' ? 'Store Owner Sign In' : 'Employee Sign In'}
                </h1>
                <p className="mt-1 text-xs text-slate-500">
                  {mode === 'owner_login'
                    ? 'Full access to billing, inventory, staff permissions, and profit reports.'
                    : 'Access expiry management, inventory updates, and permitted POS billing.'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Username</label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    required
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    value={loginUsername}
                    onChange={(e) => setLoginUsername(e.target.value)}
                    placeholder={mode === 'owner_login' ? 'e.g. arun_owner' : 'e.g. staff1'}
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !isOnline}
                className="w-full min-h-[46px] bg-[#064E3B] hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl transition-colors disabled:opacity-60"
              >
                {loading ? 'Signing in...' : mode === 'owner_login' ? 'Sign In as Owner' : 'Sign In as Employee'}
              </button>

              <p className="text-center text-xs text-slate-500 pt-2">
                New to ZYNQO?{' '}
                <button
                  type="button"
                  onClick={() => setMode('register')}
                  className="text-emerald-800 font-semibold hover:underline"
                >
                  Create your grocery store
                </button>
              </p>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">Launch Your Store</h1>
                <p className="mt-1 text-xs text-slate-500">
                  Register as Store Owner. You can create Employee accounts inside Settings anytime.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Grocery Store Name</label>
                <div className="relative">
                  <Building2 className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    required
                    value={storeName}
                    onChange={(e) => setStoreName(e.target.value)}
                    placeholder="GreenBasket Fresh Mart"
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Owner Full Name</label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="Arun Kumar"
                    className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    pattern="[a-zA-Z0-9._@-]{3,80}"
                    title="3–80 characters: letters, numbers, ., _, -, or @ (no spaces)"
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value)}
                    placeholder="e.g. arun_owner"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Password (min 6)</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="••••••"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Phone (Optional)</label>
                  <input
                    type="tel"
                    value={regPhone}
                    onChange={(e) => setRegPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">City / Address</label>
                  <input
                    type="text"
                    value={regAddress}
                    onChange={(e) => setRegAddress(e.target.value)}
                    placeholder="Anna Nagar, Chennai"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-600"
                  />
                </div>
              </div>

              <label className="flex items-start gap-2.5 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeStarterCatalog}
                  onChange={(e) => setIncludeStarterCatalog(e.target.checked)}
                  className="mt-0.5 rounded accent-[#064E3B]"
                />
                <span className="text-xs text-emerald-950">
                  <strong>Load starter grocery catalog (14 items)</strong> — includes fresh produce, dairy, grains, and sample expiry dates so you can test billing and expiry alerts immediately.
                </span>
              </label>

              {error && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-red-800">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading || !isOnline}
                className="w-full min-h-[46px] bg-[#064E3B] hover:bg-emerald-800 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                <ShieldCheck className="w-4 h-4" />
                {loading ? 'Creating Store...' : 'Create Store & Open Dashboard'}
              </button>
            </form>
          )}
        </div>
      </div>

      <p className="text-center text-xs text-slate-400 py-2">
        ZYNQO · Smart Grocery Management System
      </p>
    </div>
  );
};
