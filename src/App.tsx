import { useCallback, useEffect, useMemo, useState } from 'react';
import { LandingPage } from './components/LandingPage';
import { SplashScreen } from './components/SplashScreen';
import { AuthScreen } from './components/AuthScreen';
import { AppShell } from './components/app/AppShell';
import { DashboardView } from './components/app/DashboardView';
import { BillingView } from './components/app/BillingView';
import { ProductsView } from './components/app/ProductsView';
import { InventoryView } from './components/app/InventoryView';
import { ExpiryView } from './components/app/ExpiryView';
import { ForecastView } from './components/app/ForecastView';
import { AlertsView } from './components/app/AlertsView';
import { ReportsView } from './components/app/ReportsView';
import { SettingsView } from './components/app/SettingsView';
import { api, getAuthToken, runOfflineSync, setAuthToken } from './lib/api';
import {
  cacheBillsOffline,
  cacheProductsOffline,
  getLastSyncedTimestamp,
  getOfflineBills,
  getOfflineProducts,
  getPendingOps,
  saveOfflineSessionSnapshot,
  setLastSyncedTimestamp,
} from './lib/offlineDb';
import { getExpiryStatus } from './lib/expiryUtils';
import type {
  AppScreen,
  Bill,
  ExpiryLog,
  InventoryLog,
  Language,
  PendingOp,
  Product,
  SalesReport,
  StoreSettings,
  User,
} from './types';

type TopView = 'landing' | 'splash' | 'auth' | 'app';

export default function App() {
  const [view, setView] = useState<TopView>('landing');
  const [authInitialMode, setAuthInitialMode] = useState<'login' | 'register'>('login');
  const [selectedPlanTier, setSelectedPlanTier] = useState<string>('growth');

  const [user, setUser] = useState<User | null>(null);
  const [store, setStore] = useState<StoreSettings | null>(null);
  const [activeScreen, setActiveScreen] = useState<AppScreen>('dashboard');
  const [language, setLanguage] = useState<Language>('en');

  // Network & Offline Sync state
  const [browserOnline, setBrowserOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [simulatedOffline, setSimulatedOffline] = useState<boolean>(false);
  const isOnline = browserOnline && !simulatedOffline;

  const [products, setProducts] = useState<Product[]>([]);
  const [bills, setBills] = useState<Bill[]>([]);
  const [inventoryLogs, setInventoryLogs] = useState<InventoryLog[]>([]);
  const [expiryLogs, setExpiryLogs] = useState<ExpiryLog[]>([]);
  const [report, setReport] = useState<SalesReport | null>(null);
  const [pendingOps, setPendingOps] = useState<PendingOp[]>([]);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [syncNotice, setSyncNotice] = useState<string>('');

  useEffect(() => {
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    if (!user || !store) return;

    const ops = await getPendingOps(store.id);
    setPendingOps(ops);
    const lastTs = await getLastSyncedTimestamp();
    setLastSyncedAt(lastTs);

    if (isOnline && getAuthToken()) {
      try {
        const canBill = user.role === 'owner' || user.can_billing === 1;
        const [prodRes, invLogRes, expLogRes, billRes, repRes] = await Promise.all([
          api.getProducts(),
          api.getInventoryLogs().catch(() => ({ logs: [] })),
          api.getExpiryLogs().catch(() => ({ logs: [] })),
          canBill ? api.getBills().catch(() => ({ bills: [] })) : Promise.resolve({ bills: [] }),
          user.role === 'owner' ? api.getSalesReport().catch(() => null) : Promise.resolve(null),
        ]);

        await cacheProductsOffline(store.id, prodRes.products);
        if (canBill) {
          await cacheBillsOffline(store.id, billRes.bills);
        }

        // Merge any pending offline bills cleanly for immediate UI display
        const mergedBills = canBill ? await getOfflineBills(store.id) : [];
        const mergedProds = await getOfflineProducts(store.id);

        setProducts(mergedProds);
        setBills(mergedBills);
        setInventoryLogs(invLogRes.logs);
        setExpiryLogs(expLogRes.logs);
        setReport(repRes);

        const nowTs = new Date().toISOString();
        await setLastSyncedTimestamp(nowTs);
        setLastSyncedAt(nowTs);
        return;
      } catch {
        // Fall back seamlessly to IndexedDB offline cache if server unreachable
      }
    }

    const [offlineProds, offlineBills] = await Promise.all([
      getOfflineProducts(store.id),
      getOfflineBills(store.id),
    ]);
    setProducts(offlineProds);
    setBills(offlineBills);
  }, [user, store, isOnline]);

  const handleTriggerSync = useCallback(async () => {
    if (!user || !store || !isOnline || !getAuthToken()) return;
    setSyncing(true);
    setSyncNotice('');
    try {
      const result = await runOfflineSync(store.id);
      await loadWorkspaceData();
      if (result.syncedCount > 0 && result.errorCount === 0) {
        setSyncNotice(`Synced ${result.syncedCount} offline operation(s) safely.`);
      } else if (result.errorCount > 0) {
        setSyncNotice(`Synced ${result.syncedCount}, ${result.errorCount} failed: ${result.errors[0]}`);
      }
    } catch (err) {
      setSyncNotice(err instanceof Error ? err.message : 'Sync failed.');
    } finally {
      setSyncing(false);
    }
  }, [user, store, isOnline, loadWorkspaceData]);

  // Load data on workspace open
  useEffect(() => {
    if (view === 'app' && user && store) {
      loadWorkspaceData();
    }
  }, [view, user, store, loadWorkspaceData]);

  // Auto-sync when connectivity returns
  useEffect(() => {
    if (view === 'app' && user && store && isOnline && pendingOps.length > 0 && getAuthToken()) {
      handleTriggerSync();
    }
  }, [view, user, store, isOnline, pendingOps.length, handleTriggerSync]);

  const alertCount = useMemo(() => {
    if (!store) return 0;
    const remDays = store.expiry_reminder_days || 15;
    return products.filter((p) => {
      const exp = getExpiryStatus(p.expiry_date, remDays).status;
      const low = p.quantity <= (p.low_stock_limit || store.low_stock_threshold || 10);
      return exp === 'expired' || exp === 'expiring_soon' || low;
    }).length;
  }, [products, store]);

  const handleLanguageChange = async (lang: Language) => {
    setLanguage(lang);
    if (user && store) {
      const updatedUser = { ...user, language: lang };
      setUser(updatedUser);
      await saveOfflineSessionSnapshot(updatedUser, store);
      if (isOnline && getAuthToken()) {
        api.updateLanguage(lang).catch(() => {});
      }
    }
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    setStore(null);
    setProducts([]);
    setBills([]);
    setReport(null);
    setActiveScreen('dashboard');
    setView('auth');
  };

  if (view === 'landing') {
    return (
      <LandingPage
        language={language}
        onLanguageChange={handleLanguageChange}
        onLoginClick={() => {
          setAuthInitialMode('login');
          setView('splash');
        }}
        onGetStartedClick={(planTier = 'growth') => {
          setSelectedPlanTier(planTier);
          setAuthInitialMode('register');
          setView('splash');
        }}
      />
    );
  }

  if (view === 'splash') {
    return (
      <SplashScreen
        language={language}
        onFinish={() => {
          setView(user && store ? 'app' : 'auth');
        }}
      />
    );
  }

  if (view === 'auth' || !user || !store) {
    return (
      <AuthScreen
        initialMode={authInitialMode}
        initialPlanTier={selectedPlanTier}
        isOnline={isOnline}
        language={language}
        onBackToWebsite={() => setView('landing')}
        onAuthenticated={(authUser, authStore) => {
          setUser(authUser);
          setStore(authStore);
          setLanguage(authUser.language || 'en');
          setActiveScreen('dashboard');
          setView('app');
        }}
      />
    );
  }

  return (
    <AppShell
      user={user}
      store={store}
      activeScreen={activeScreen}
      language={language}
      isOnline={isOnline}
      pendingSyncCount={pendingOps.length}
      alertCount={alertCount}
      syncing={syncing}
      onNavigate={(screen) => {
        if (screen === 'reports' && user.role !== 'owner') {
          setActiveScreen('dashboard');
          return;
        }
        setActiveScreen(screen);
      }}
      onSyncNow={handleTriggerSync}
      onLogout={handleLogout}
      onBackToWebsite={() => setView('landing')}
    >
      {syncNotice && (
        <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-950 flex items-center justify-between gap-2">
          <span>{syncNotice}</span>
          <button type="button" onClick={() => setSyncNotice('')} className="text-emerald-700 hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {activeScreen === 'dashboard' && (
        <DashboardView
          user={user}
          store={store}
          products={products}
          bills={bills}
          report={report}
          language={language}
          onNavigate={setActiveScreen}
        />
      )}

      {activeScreen === 'billing' && (
        <BillingView
          user={user}
          store={store}
          products={products}
          bills={bills}
          isOnline={isOnline}
          language={language}
          onDataChanged={loadWorkspaceData}
        />
      )}

      {activeScreen === 'products' && (
        <ProductsView
          user={user}
          store={store}
          products={products}
          isOnline={isOnline}
          language={language}
          onDataChanged={loadWorkspaceData}
        />
      )}

      {activeScreen === 'inventory' && (
        <InventoryView
          store={store}
          products={products}
          logs={inventoryLogs}
          isOnline={isOnline}
          language={language}
          onDataChanged={loadWorkspaceData}
        />
      )}

      {activeScreen === 'expiry' && (
        <ExpiryView
          user={user}
          store={store}
          products={products}
          expiryLogs={expiryLogs}
          isOnline={isOnline}
          language={language}
          onDataChanged={loadWorkspaceData}
          onUpdateReminderDays={async (days) => {
            if (user.role === 'owner' && isOnline) {
              const res = await api.updateStoreSettings({ expiry_reminder_days: days });
              setStore(res.store);
            }
          }}
        />
      )}

      {activeScreen === 'forecast' && (
        <ForecastView
          user={user}
          store={store}
          products={products}
          bills={bills}
          isOnline={isOnline}
          language={language}
          onDataChanged={loadWorkspaceData}
          onNavigate={setActiveScreen}
        />
      )}

      {activeScreen === 'alerts' && (
        <AlertsView
          store={store}
          products={products}
          language={language}
          onNavigate={setActiveScreen}
        />
      )}

      {activeScreen === 'reports' && (
        <ReportsView
          user={user}
          store={store}
          report={report}
          language={language}
        />
      )}

      {activeScreen === 'settings' && (
        <SettingsView
          user={user}
          store={store}
          language={language}
          isOnline={isOnline}
          simulatedOffline={simulatedOffline}
          pendingOps={pendingOps}
          lastSyncedAt={lastSyncedAt}
          syncing={syncing}
          onLanguageChange={handleLanguageChange}
          onToggleSimulatedOffline={setSimulatedOffline}
          onTriggerSync={handleTriggerSync}
          onStoreUpdated={async (updatedStore) => {
            setStore(updatedStore);
            await saveOfflineSessionSnapshot(user, updatedStore);
          }}
        />
      )}
    </AppShell>
  );
}
