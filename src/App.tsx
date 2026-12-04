import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  FileSpreadsheet,
  Home,
  Landmark,
  LogOut,
  Menu,
  Plus,
  Settings,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { AnimatePresence, MotionConfig, motion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import { AccountsView } from './components/AccountsView.tsx';
import { AnalyticsView } from './components/AnalyticsView.tsx';
import { CustomerManagementView } from './components/CustomerManagementView.tsx';
import { DataAnalysisView } from './components/DataAnalysisView.tsx';
import { ExceptionLabView } from './components/ExceptionLabView.tsx';
import { LedgerView } from './components/LedgerView.tsx';
import { OpenAccountModal } from './components/OpenAccountModal.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { SettingsView } from './components/SettingsView.tsx';
import { SignInView } from './components/SignInView.tsx';
import {
  TransactionModal,
  type TransactionMode,
} from './components/TransactionModal.tsx';
import {
  api,
  getStoredSessionToken,
  setStoredSessionToken,
} from './lib/api.ts';
import { auth, googleAuthProvider } from './lib/firebase.ts';
import type {
  AnalyticsPayload,
  BankAccount,
  ExceptionCatalogItem,
  ExceptionLogRow,
  LedgerTransaction,
  LedgerUser,
} from './types/ledger.ts';

type ActiveTab =
  | 'overview'
  | 'accounts'
  | 'ledger'
  | 'analytics'
  | 'settings'
  | 'data_analysis'
  | 'customers'
  | 'exceptions';

const CUSTOMER_NAV: Array<{
  id: ActiveTab;
  label: string;
  Icon: typeof Home;
}> = [
  { id: 'overview', label: 'Home', Icon: Home },
  { id: 'accounts', label: 'My Accounts', Icon: Landmark },
  { id: 'ledger', label: 'Transaction History', Icon: BookOpen },
  { id: 'analytics', label: 'Insights', Icon: BarChart3 },
  { id: 'settings', label: 'Settings', Icon: Settings },
];

const ADMIN_NAV: Array<{
  id: ActiveTab;
  label: string;
  Icon: typeof Home;
}> = [
  { id: 'data_analysis', label: 'Data Analysis', Icon: FileSpreadsheet },
  { id: 'customers', label: 'Customer Management', Icon: Users },
  { id: 'exceptions', label: 'Safety & Error Lab', Icon: ShieldCheck },
];

function BrandMark() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="28" height="28" rx="8" fill="#1F2937" />
      <path
        d="M8.5 8V19.5H19.5"
        stroke="#FFFFFF"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M13 15L19.5 8.5M19.5 8.5H15M19.5 8.5V13"
        stroke="#2563EB"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [dbUser, setDbUser] = useState<LedgerUser | null>(null);
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsPayload | null>(null);
  const [exceptionCatalog, setExceptionCatalog] = useState<
    ExceptionCatalogItem[]
  >([]);
  const [exceptionLogs, setExceptionLogs] = useState<ExceptionLogRow[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('overview');
  const [showAdminTools, setShowAdminTools] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txModalMode, setTxModalMode] = useState<TransactionMode>('deposit');
  const [txModalAccountId, setTxModalAccountId] = useState<number | undefined>(
    undefined
  );
  const [openAccountModal, setOpenAccountModal] = useState(false);

  const refreshWorkspace = useCallback(async () => {
    setDataError(null);
    try {
      const [accRes, txRes, analyticsRes, exRes] = await Promise.all([
        api.get('/accounts'),
        api.get('/transactions'),
        api.get('/analytics'),
        api.get('/exceptions'),
      ]);
      setAccounts(accRes.data.accounts || []);
      setTransactions(txRes.data.transactions || []);
      setAnalytics(analyticsRes.data || null);
      setExceptionCatalog(exRes.data.catalog || []);
      setExceptionLogs(exRes.data.logs || []);
    } catch (err) {
      console.error('Failed to refresh LedgerX workspace:', err);
      setDataError(
        "We couldn't refresh your account information right now. Please try again."
      );
    }
  }, []);

  useEffect(() => {
    let active = true;

    const restoreLocalSession = async () => {
      const token = getStoredSessionToken();
      if (!token) return false;
      setLoadingData(true);
      try {
        const meRes = await api.get('/auth/me');
        if (!active) return true;
        setDbUser(meRes.data.user);
        await refreshWorkspace();
        return true;
      } catch {
        setStoredSessionToken(null);
        return false;
      } finally {
        if (active) setLoadingData(false);
      }
    };

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      setFirebaseUser(user);
      if (user) {
        setStoredSessionToken(null);
        setLoadingData(true);
        try {
          const meRes = await api.get('/auth/me');
          if (!active) return;
          setDbUser(meRes.data.user);
          await refreshWorkspace();
        } catch (err) {
          console.error('Failed to bootstrap authenticated workspace:', err);
          if (active) {
            setDataError(
              "We couldn't load your accounts right now. Please click Try Again."
            );
          }
        } finally {
          if (active) {
            setLoadingData(false);
            setAuthReady(true);
          }
        }
        return;
      }

      const restored = await restoreLocalSession();
      if (!restored && active) {
        setDbUser(null);
        setAccounts([]);
        setTransactions([]);
        setAnalytics(null);
        setExceptionLogs([]);
      }
      if (active) setAuthReady(true);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [refreshWorkspace]);

  const handleEmailSignIn = async (email: string, displayName?: string) => {
    setAuthError(null);
    setLoadingData(true);
    try {
      const res = await api.post('/auth/session', { email, displayName });
      setStoredSessionToken(res.data.token);
      setDbUser(res.data.user);
      await refreshWorkspace();
    } catch (err: unknown) {
      setStoredSessionToken(null);
      const rawError = (
        err as { response?: { data?: { error?: unknown; message?: unknown } } }
      )?.response?.data?.error;
      const fallbackMessage = (
        err as { response?: { data?: { error?: { message?: unknown } } } }
      )?.response?.data?.error?.message;
      const msg =
        typeof rawError === 'string'
          ? rawError
          : typeof fallbackMessage === 'string'
            ? fallbackMessage
            : 'Unable to sign in right now. Please try again.';
      setAuthError(msg);
    } finally {
      setLoadingData(false);
    }
  };

  const handleDemoSignIn = async () => {
    await handleEmailSignIn('demo@ledgerx.app', 'Demo Account Holder');
  };

  const handleGoogleSignIn = async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleAuthProvider);
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : '';
      if (
        raw.includes('unauthorized-domain') ||
        raw.includes('popup-blocked') ||
        raw.includes('popup-closed-by-user')
      ) {
        setAuthError(
          'Google sign-in popup could not complete in this preview window. Please use Sign in with Email or Try Demo Account above.'
        );
      } else {
        setAuthError(
          'Google sign-in could not complete. Please use Sign in with Email or Try Demo Account above.'
        );
      }
    }
  };

  const handleSignOut = async () => {
    setStoredSessionToken(null);
    setDbUser(null);
    setAccounts([]);
    setTransactions([]);
    setAnalytics(null);
    setExceptionLogs([]);
    if (auth.currentUser) {
      await signOut(auth);
    }
  };

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr));
    }, 4500);
  };

  const openTransaction = (mode: TransactionMode, accountId?: number) => {
    setTxModalMode(mode);
    setTxModalAccountId(accountId);
    setTxModalOpen(true);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F5F7FB] flex items-center justify-center">
        <div className="text-center space-y-2">
          <div className="mx-auto flex justify-center">
            <BrandMark />
          </div>
          <p className="text-lg font-bold text-[#172033]">LedgerX</p>
          <p className="text-xs text-[#667085]">Loading your accounts...</p>
        </div>
      </div>
    );
  }

  if (!dbUser && !firebaseUser) {
    return (
      <SignInView
        onEmailSignIn={handleEmailSignIn}
        onDemoSignIn={handleDemoSignIn}
        onGoogleSignIn={handleGoogleSignIn}
        error={authError}
      />
    );
  }

  const fullName =
    dbUser?.displayName || firebaseUser?.displayName || 'Account Holder';
  const userEmail = dbUser?.email || firebaseUser?.email || '';
  const firstName = fullName.split(' ')[0] || 'there';
  const userInitial = (firstName[0] || 'L').toUpperCase();

  const allNav = [...CUSTOMER_NAV, ...ADMIN_NAV];
  const currentTabTitle =
    allNav.find((item) => item.id === activeTab)?.label || 'Home';

  const renderNavSection = (
    label: string,
    items: typeof CUSTOMER_NAV,
    closeMobile?: boolean
  ) => (
    <div className="space-y-0.5">
      <p className="px-2.5 pb-0.5 text-[11px] font-medium leading-tight text-slate-400">
        {label}
      </p>
      {items.map(({ id, label: itemLabel, Icon }) => {
        const active = activeTab === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => {
              setActiveTab(id);
              if (closeMobile) setMobileMenuOpen(false);
            }}
            className={`w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] leading-tight font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              active
                ? 'bg-[#2563EB] text-white'
                : 'text-slate-300 hover:bg-white/[0.06] hover:text-white'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            <span>{itemLabel}</span>
          </button>
        );
      })}
    </div>
  );

  const renderQuickActions = (closeMobile?: boolean) => (
    <div className="space-y-0.5 pt-2 border-t border-white/[0.08]">
      <p className="px-2.5 pb-0.5 text-[11px] font-medium leading-tight text-slate-400">
        Move Money
      </p>
      <button
        type="button"
        disabled={accounts.length === 0}
        onClick={() => {
          openTransaction('deposit');
          if (closeMobile) setMobileMenuOpen(false);
        }}
        className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] leading-tight font-medium text-slate-300 hover:bg-white/[0.06] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
      >
        <ArrowDownLeft className="h-4 w-4 text-[#16A34A] shrink-0" />
        <span>Add Money</span>
      </button>
      <button
        type="button"
        disabled={accounts.length === 0}
        onClick={() => {
          openTransaction('withdrawal');
          if (closeMobile) setMobileMenuOpen(false);
        }}
        className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] leading-tight font-medium text-slate-300 hover:bg-white/[0.06] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
      >
        <ArrowUpRight className="h-4 w-4 text-[#DC2626] shrink-0" />
        <span>Withdraw Money</span>
      </button>
      <button
        type="button"
        disabled={accounts.length === 0}
        onClick={() => {
          openTransaction('transfer');
          if (closeMobile) setMobileMenuOpen(false);
        }}
        className="w-full flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[13px] leading-tight font-medium text-slate-300 hover:bg-white/[0.06] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
      >
        <ArrowLeftRight className="h-4 w-4 text-[#2563EB] shrink-0" />
        <span>Send Money</span>
      </button>
    </div>
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="min-h-screen bg-[#F5F7FB] text-[#172033] flex">
        {/* Desktop Sidebar — Compact layout so all items fit cleanly at laptop height with profile pinned at bottom */}
        <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[#111827] text-white border-r border-white/[0.08]">
          <div className="flex h-16 shrink-0 items-center gap-2.5 px-5 border-b border-white/[0.08]">
            <BrandMark />
            <span className="text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0">
              LedgerX
            </span>
          </div>

          <nav
            aria-label="Primary navigation"
            className="flex-1 px-3 py-2 space-y-2 overflow-y-auto"
          >
            {renderNavSection('Banking', CUSTOMER_NAV)}
            {renderQuickActions()}
            {showAdminTools && (
              <div className="pt-2 border-t border-white/[0.08]">
                {renderNavSection('Administrator Tools', ADMIN_NAV)}
              </div>
            )}
          </nav>

          <div className="shrink-0 border-t border-white/[0.08] px-3 py-2.5 space-y-2 bg-[#111827]">
            <div className="flex items-center gap-2.5 min-w-0 px-1">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#2563EB] text-xs font-semibold text-white">
                {userInitial}
              </div>
              <div className="min-w-0">
                <p className="text-xs font-semibold text-white truncate">
                  {fullName}
                </p>
                <p className="text-[11px] text-slate-400 truncate">
                  {userEmail}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/[0.1] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </aside>

        {/* Mobile Collapsible Drawer */}
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex">
            <div
              className="fixed inset-0 bg-[#111827]/70"
              onClick={() => setMobileMenuOpen(false)}
            />
            <aside className="relative w-64 max-w-xs bg-[#111827] text-white flex flex-col justify-between p-3 overflow-y-auto">
              <div className="space-y-3">
                <div className="flex items-center justify-between pb-3 border-b border-white/[0.08]">
                  <div className="flex items-center gap-2.5">
                    <BrandMark />
                    <span className="text-lg font-bold text-white">
                      LedgerX
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setMobileMenuOpen(false)}
                    aria-label="Close menu"
                    className="rounded-lg p-1.5 text-slate-400 hover:text-white cursor-pointer"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <nav className="space-y-3">
                  {renderNavSection('Banking', CUSTOMER_NAV, true)}
                  {renderQuickActions(true)}
                  {showAdminTools && (
                    <div className="pt-2 border-t border-white/[0.08]">
                      {renderNavSection('Administrator Tools', ADMIN_NAV, true)}
                    </div>
                  )}
                </nav>
              </div>
              <div className="pt-3 border-t border-white/[0.08] space-y-2">
                <div className="px-1 min-w-0">
                  <p className="text-xs font-semibold text-white truncate">
                    {fullName}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">
                    {userEmail}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-xs font-medium text-slate-200 hover:bg-white/[0.08] cursor-pointer"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Sign Out</span>
                </button>
              </div>
            </aside>
          </div>
        )}

        {/* Main Workspace */}
        <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
          {/* Solid opaque sticky header so scrolled cards never show through */}
          <header className="sticky top-0 z-40 h-16 border-b border-[#E5E7EB] bg-white px-4 sm:px-8 flex items-center justify-between gap-8">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open menu"
                className="lg:hidden rounded-lg p-2 text-[#667085] hover:bg-[#F5F7FB] cursor-pointer"
              >
                <Menu className="h-5 w-5" />
              </button>
              <div className="flex items-center gap-2 text-sm truncate">
                <span className="text-[#667085] hidden sm:inline whitespace-nowrap">
                  LedgerX
                </span>
                <span className="text-slate-300 hidden sm:inline">/</span>
                <span className="font-semibold text-[#172033] truncate">
                  {currentTabTitle}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              {activeTab !== 'accounts' && (
                <button
                  type="button"
                  onClick={() => setOpenAccountModal(true)}
                  className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-medium text-[#172033] hover:bg-[#F5F7FB] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5 text-[#667085]" />
                  <span>Open New Account</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => openTransaction('transfer')}
                disabled={accounts.length === 0}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Send Money</span>
              </button>
            </div>
          </header>

          <main className="flex-1 p-4 sm:px-8 sm:py-6 max-w-[1360px] w-full mx-auto space-y-6">
            {toastMessage && (
              <div
                role="status"
                className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950"
              >
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 className="h-4 w-4 text-[#16A34A] shrink-0" />
                  <span>{toastMessage}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setToastMessage(null)}
                  aria-label="Close notice"
                  className="text-[#16A34A] hover:text-emerald-950 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {dataError && (
              <div
                role="alert"
                className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
              >
                <span>{dataError}</span>
                <button
                  type="button"
                  onClick={refreshWorkspace}
                  className="font-medium underline cursor-pointer"
                >
                  Try Again
                </button>
              </div>
            )}

            {loadingData && accounts.length === 0 ? (
              <div className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className="h-28 rounded-xl border border-[#E5E7EB] bg-white p-6 animate-pulse space-y-3"
                    >
                      <div className="h-3 w-24 rounded bg-slate-200" />
                      <div className="h-7 w-36 rounded bg-slate-200" />
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[1, 2].map((i) => (
                    <div
                      key={i}
                      className="h-44 rounded-xl border border-[#E5E7EB] bg-white p-6 animate-pulse space-y-3"
                    >
                      <div className="h-3 w-24 rounded bg-slate-200" />
                      <div className="h-7 w-40 rounded bg-slate-200" />
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeTab}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                >
                  {activeTab === 'overview' && (
                    <OverviewView
                      firstName={firstName}
                      accounts={accounts}
                      transactions={transactions}
                      exceptions={exceptionLogs}
                      analytics={analytics}
                      onOpenTransaction={openTransaction}
                      onOpenNewAccount={() => setOpenAccountModal(true)}
                      onNavigate={setActiveTab}
                    />
                  )}
                  {activeTab === 'accounts' && (
                    <AccountsView
                      accounts={accounts}
                      onOpenNewAccount={() => setOpenAccountModal(true)}
                      onOpenTransaction={openTransaction}
                      onRefresh={refreshWorkspace}
                    />
                  )}
                  {activeTab === 'ledger' && (
                    <LedgerView
                      accounts={accounts}
                      transactions={transactions}
                      onOpenTransaction={openTransaction}
                    />
                  )}
                  {activeTab === 'analytics' && (
                    <AnalyticsView analytics={analytics} />
                  )}
                  {activeTab === 'settings' && (
                    <SettingsView
                      user={dbUser}
                      showAdminTools={showAdminTools}
                      onToggleAdminTools={(next) => setShowAdminTools(next)}
                      onProfileSaved={(updated) => {
                        setDbUser(updated);
                        showToast('Your profile settings are saved!');
                      }}
                    />
                  )}
                  {activeTab === 'data_analysis' && <DataAnalysisView />}
                  {activeTab === 'customers' && (
                    <CustomerManagementView
                      user={dbUser}
                      accounts={accounts}
                      onRefresh={refreshWorkspace}
                      onNotify={showToast}
                    />
                  )}
                  {activeTab === 'exceptions' && (
                    <ExceptionLabView
                      accounts={accounts}
                      catalog={exceptionCatalog}
                      logs={exceptionLogs}
                      onRefresh={refreshWorkspace}
                    />
                  )}
                </motion.div>
              </AnimatePresence>
            )}
          </main>
        </div>

        <TransactionModal
          open={txModalOpen}
          initialMode={txModalMode}
          initialAccountId={txModalAccountId}
          accounts={accounts}
          onClose={() => setTxModalOpen(false)}
          onSuccess={async (msg) => {
            showToast(msg);
            await refreshWorkspace();
          }}
          onExceptionLogged={refreshWorkspace}
        />

        <OpenAccountModal
          open={openAccountModal}
          onClose={() => setOpenAccountModal(false)}
          onCreated={async (msg) => {
            showToast(msg);
            await refreshWorkspace();
          }}
        />
      </div>
    </MotionConfig>
  );
}
