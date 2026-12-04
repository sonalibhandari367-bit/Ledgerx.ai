import {
  Check,
  Code2,
  Copy,
  Download,
  Play,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '../lib/api.ts';
import {
  formatCurrencyCents,
  formatShortInDate,
  getFriendlyExceptionCopy,
  type BankAccount,
  type ExceptionCatalogItem,
  type ExceptionLogRow,
  type SerializedException,
} from '../types/ledger.ts';
import { ExceptionAlert } from './ExceptionAlert.tsx';

interface ExceptionLabViewProps {
  accounts: BankAccount[];
  catalog: ExceptionCatalogItem[];
  logs: ExceptionLogRow[];
  onRefresh: () => Promise<void>;
}

function parseDetailsJson(
  detailsJson: string
): Record<string, string | number | boolean | null | undefined> | undefined {
  try {
    const parsed = JSON.parse(detailsJson);
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, string | number | boolean | null | undefined>;
    }
  } catch {
    // ignore malformed json
  }
  return undefined;
}

const SCENARIOS = [
  {
    id: 'insufficient_funds',
    exceptionClass: 'InsufficientFundsError',
    branch: 'Balance & Limits',
    label: 'Not Enough Money',
    summary:
      'Tries to take out more money than you have in the account to verify overdraft protection.',
  },
  {
    id: 'daily_limit',
    exceptionClass: 'DailyLimitExceededError',
    branch: 'Balance & Limits',
    label: 'Daily Limit Reached',
    summary:
      'Tries a payment larger than your daily spending limit to protect your account.',
  },
  {
    id: 'frozen_account',
    exceptionClass: 'AccountFrozenError',
    branch: 'Account Status',
    label: 'Paused Account Protection',
    summary:
      'Checks that money cannot be sent from an account that has been paused.',
  },
  {
    id: 'closed_account',
    exceptionClass: 'AccountClosedError',
    branch: 'Account Status',
    label: 'Closing an Account with Money',
    summary:
      'Makes sure you cannot accidentally close an account while it still has a balance.',
  },
  {
    id: 'account_not_found',
    exceptionClass: 'AccountNotFoundError',
    branch: 'Account Status',
    label: 'Missing Account Number',
    summary:
      'Tests what happens when someone enters an account number that does not exist.',
  },
  {
    id: 'invalid_amount',
    exceptionClass: 'InvalidAmountError',
    branch: 'Input Checks',
    label: 'Amount Must Be Positive',
    summary:
      'Tests submitting a negative amount (-₹250.00) to confirm invalid amounts are stopped.',
  },
  {
    id: 'same_account_transfer',
    exceptionClass: 'SameAccountTransferError',
    branch: 'Input Checks',
    label: 'Sending to the Same Account',
    summary:
      'Stops a transfer when the sender and receiver accounts are the exact same.',
  },
  {
    id: 'currency_mismatch',
    exceptionClass: 'CurrencyMismatchError',
    branch: 'Input Checks',
    label: 'Different Currencies',
    summary:
      'Checks that direct transfers only run between accounts using the same currency.',
  },
  {
    id: 'duplicate_idempotency',
    exceptionClass: 'DuplicateTransactionError',
    branch: 'Payment Security',
    label: 'Duplicate Payment Guard',
    summary:
      'Prevents sending the exact same payment twice if a button is clicked again.',
  },
  {
    id: 'unauthorized_access',
    exceptionClass: 'UnauthorizedAccountAccessError',
    branch: 'Payment Security',
    label: 'Account Ownership Guard',
    summary:
      'Verifies that another person cannot access or move money from your account.',
  },
] as const;

export function ExceptionLabView({
  accounts,
  catalog,
  logs,
  onRefresh,
}: ExceptionLabViewProps) {
  const [subTab, setSubTab] = useState<'simulator' | 'audit' | 'architecture'>(
    'simulator'
  );
  const [selectedAccountId, setSelectedAccountId] = useState<number>(
    accounts[0]?.id || 0
  );
  const [runningScenario, setRunningScenario] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<SerializedException | null>(null);
  const [pythonCode, setPythonCode] = useState<string>('');
  const [openApiJson, setOpenApiJson] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!selectedAccountId && accounts[0]) {
      setSelectedAccountId(accounts[0].id);
    }
  }, [accounts, selectedAccountId]);

  useEffect(() => {
    if (subTab === 'architecture' && !pythonCode) {
      Promise.all([api.get('/python-reference'), api.get('/openapi.json')])
        .then(([pyRes, specRes]) => {
          setPythonCode(pyRes.data.code || '');
          setOpenApiJson(JSON.stringify(specRes.data, null, 2));
        })
        .catch((err) => {
          console.error('Failed to load developer reference:', err);
        });
    }
  }, [subTab, pythonCode]);

  const handleSimulate = async (scenarioId: string) => {
    setRunningScenario(scenarioId);
    try {
      const res = await api.post('/exceptions/simulate', {
        scenario: scenarioId,
        accountId: selectedAccountId || undefined,
      });
      setLastResult(res.data.exception as SerializedException);
      await onRefresh();
    } finally {
      setRunningScenario(null);
    }
  };

  const handleCopyPython = async () => {
    if (!pythonCode) return;
    await navigator.clipboard.writeText(pythonCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadPython = () => {
    const blob = new Blob([pythonCode], { type: 'text/x-python;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ledger_exceptions.py';
    link.click();
    URL.revokeObjectURL(url);
  };

  const branches = [
    'Balance & Limits',
    'Account Status',
    'Input Checks',
    'Payment Security',
  ] as const;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#172033]">
            Safety &amp; Error Lab
          </h1>
          <p className="text-sm text-[#667085]">
            Test how LedgerX protects your money and stops common banking mistakes
            before anything changes.
          </p>
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-white p-1 border border-[#E5E7EB]">
          {(
            [
              { id: 'simulator', label: 'Try Safety Checks' },
              { id: 'audit', label: `Blocked Activity (${logs.length})` },
              { id: 'architecture', label: 'Developer Docs' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                subTab === tab.id
                  ? 'bg-[#2563EB] text-white'
                  : 'text-[#667085] hover:text-[#172033]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {subTab === 'simulator' && (
        <div className="space-y-6">
          <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)] flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#111827] text-[#2563EB]">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-[#172033]">
                  Choose an account to test with
                </p>
                <p className="text-xs text-[#667085]">
                  These tests are safe simulations—they never change your real
                  account balance.
                </p>
              </div>
            </div>

            <select
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(Number(e.target.value))}
              aria-label="Choose account for safety check"
              className="rounded-lg border border-[#E5E7EB] bg-[#F5F7FB] px-3.5 py-2.5 text-sm text-[#172033] focus:border-[#2563EB] focus:bg-white focus:outline-none tabular-nums"
            >
              {accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.title} ({acc.accountNumber}) ·{' '}
                  {formatCurrencyCents(acc.balanceCents)}
                </option>
              ))}
            </select>
          </div>

          {lastResult && (
            <ExceptionAlert
              exception={lastResult}
              onDismiss={() => setLastResult(null)}
              showTechnicalToggle
            />
          )}

          <div className="space-y-6">
            {branches.map((branch) => {
              const items = SCENARIOS.filter((s) => s.branch === branch);
              return (
                <div key={branch} className="space-y-3">
                  <h2 className="text-sm font-semibold text-[#172033]">
                    {branch}
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {items.map((sc) => {
                      const meta = catalog.find(
                        (c) => c.exceptionClass === sc.exceptionClass
                      );
                      const isRunning = runningScenario === sc.id;
                      return (
                        <div
                          key={sc.id}
                          className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)] flex items-start justify-between gap-4 hover:border-slate-300 transition-colors"
                        >
                          <div className="space-y-1.5 min-w-0">
                            <h3 className="text-sm font-semibold text-[#172033]">
                              {sc.label}
                            </h3>
                            <p className="text-xs text-[#667085] leading-relaxed">
                              {sc.summary}
                            </p>
                            <p className="text-[11px] text-[#667085]">
                              Rule: {sc.exceptionClass}
                              {meta ? ` (${meta.errorCode})` : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={isRunning}
                            onClick={() => handleSimulate(sc.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#F5F7FB] px-3.5 py-2 text-xs font-semibold text-[#172033] hover:border-[#2563EB] hover:bg-[#2563EB] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                          >
                            <Play className="h-3 w-3" />
                            <span>{isRunning ? 'Testing...' : 'Try Check'}</span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {subTab === 'audit' && (
        <div className="rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(17,24,39,0.04)] overflow-hidden">
          {logs.length === 0 ? (
            <div className="p-8 text-center text-sm text-[#667085]">
              No blocked payments yet. Try one of the safety checks to see how
              it works.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E5E7EB] bg-[#F5F7FB] text-xs font-medium text-[#667085]">
                    <th className="py-3 px-6">What Happened</th>
                    <th className="py-3 px-4">Account</th>
                    <th className="py-3 px-4">Reason &amp; Next Step</th>
                    <th className="py-3 px-4">Source</th>
                    <th className="py-3 px-6 text-right">When</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] text-sm">
                  {logs.map((row) => {
                    const friendly = getFriendlyExceptionCopy(
                      row.exceptionClass,
                      parseDetailsJson(row.detailsJson)
                    );
                    return (
                      <tr key={row.id} className="hover:bg-[#F5F7FB]">
                        <td className="py-3.5 px-6 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#DC2626]">
                            <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                            <span>{friendly.title}</span>
                          </span>
                          <span className="block text-[11px] text-[#667085]">
                            {row.exceptionClass}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#667085] whitespace-nowrap tabular-nums">
                          {row.accountNumber || '—'}
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#172033] max-w-md space-y-0.5">
                          <p>{friendly.message}</p>
                          <p className="text-[#667085]">
                            <span className="font-semibold text-[#172033]">
                              Next step:
                            </span>{' '}
                            {friendly.tip}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 text-xs text-[#667085] whitespace-nowrap">
                          {row.isSimulation ? 'Safety Check Test' : 'Live Payment'}
                        </td>
                        <td className="py-3.5 px-6 text-right text-xs text-[#667085] whitespace-nowrap tabular-nums">
                          {formatShortInDate(row.createdAt)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {subTab === 'architecture' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(17,24,39,0.04)] overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E5E7EB] px-6 py-4">
              <div className="flex items-center gap-2.5">
                <Code2 className="h-4 w-4 text-[#2563EB]" />
                <div>
                  <h2 className="text-sm font-semibold text-[#172033]">
                    Python Custom Exception &amp; Analytics Reference
                  </h2>
                  <p className="text-xs text-[#667085]">
                    python/ledger_exceptions.py
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyPython}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] px-3 py-1.5 text-xs font-medium text-[#172033] hover:bg-[#F5F7FB] cursor-pointer"
                >
                  {copied ? (
                    <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" />
                  )}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadPython}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#111827] px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download .py</span>
                </button>
              </div>
            </div>
            <pre className="max-h-[540px] overflow-auto bg-[#111827] p-4 text-xs leading-relaxed text-slate-100">
              {pythonCode || 'Loading Python reference module...'}
            </pre>
          </div>

          <div className="lg:col-span-5 rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(17,24,39,0.04)] overflow-hidden">
            <div className="border-b border-[#E5E7EB] px-6 py-4">
              <h2 className="text-sm font-semibold text-[#172033]">
                OpenAPI 3.1 Endpoint Reference
              </h2>
              <p className="text-xs text-[#667085]">
                GET /api/openapi.json
              </p>
            </div>
            <pre className="max-h-[540px] overflow-auto bg-[#111827] p-4 text-xs leading-relaxed text-slate-200">
              {openApiJson || 'Loading API reference...'}
            </pre>
          </div>
        </div>
      )}
    </div>
  );
}
