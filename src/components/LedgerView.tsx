import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Check,
  Copy,
  Download,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  formatCurrencyCents,
  formatShortInDate,
  getDemoIfscCode,
  getFriendlyTxTypeLabel,
  splitCurrencyCents,
  type BankAccount,
  type LedgerTransaction,
} from '../types/ledger.ts';
import type { TransactionMode } from './TransactionModal.tsx';

interface LedgerViewProps {
  accounts: BankAccount[];
  transactions: LedgerTransaction[];
  onOpenTransaction: (mode: TransactionMode) => void;
}

export function LedgerView({
  accounts,
  transactions,
  onOpenTransaction,
}: LedgerViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<
    'all' | 'deposit' | 'withdrawal' | 'transfer'
  >('all');
  const [accountFilter, setAccountFilter] = useState<string>('all');
  const [selectedTx, setSelectedTx] = useState<LedgerTransaction | null>(null);
  const [copiedRef, setCopiedRef] = useState(false);

  const accountLookup = useMemo(() => {
    const map = new Map<number, BankAccount>();
    for (const acc of accounts) {
      map.set(acc.id, acc);
    }
    return map;
  }, [accounts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((tx) => {
      if (accountFilter !== 'all' && tx.accountId !== Number(accountFilter)) {
        return false;
      }
      if (typeFilter === 'deposit' && tx.txType !== 'deposit') return false;
      if (typeFilter === 'withdrawal' && tx.txType !== 'withdrawal') return false;
      if (
        typeFilter === 'transfer' &&
        tx.txType !== 'transfer_in' &&
        tx.txType !== 'transfer_out'
      ) {
        return false;
      }
      if (!q) return true;
      return (
        tx.referenceId.toLowerCase().includes(q) ||
        tx.description.toLowerCase().includes(q) ||
        tx.category.toLowerCase().includes(q) ||
        (tx.counterpartyAccountNumber?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [transactions, search, typeFilter, accountFilter]);

  const filteredSummary = useMemo(() => {
    let inflowCents = 0;
    let outflowCents = 0;
    for (const tx of filtered) {
      if (tx.txType === 'deposit' || tx.txType === 'transfer_in') {
        inflowCents += Number(tx.amountCents);
      } else {
        outflowCents += Number(tx.amountCents);
      }
    }
    return {
      count: filtered.length,
      inflowCents,
      outflowCents,
      netCents: inflowCents - outflowCents,
    };
  }, [filtered]);

  const handleExportCsv = () => {
    const headers = [
      'Reference Number',
      'Date',
      'Account',
      'Type',
      'Category',
      'Note',
      'Amount (INR)',
      'Balance After (INR)',
    ];
    const rows = filtered.map((tx) => {
      const acc = accountLookup.get(tx.accountId);
      const isCredit = tx.txType === 'deposit' || tx.txType === 'transfer_in';
      const signed = ((isCredit ? 1 : -1) * tx.amountCents) / 100;
      return [
        tx.referenceId,
        new Date(tx.createdAt).toISOString(),
        acc ? `${acc.title} (${acc.accountNumber})` : String(tx.accountId),
        getFriendlyTxTypeLabel(tx.txType),
        tx.category,
        `"${tx.description.replace(/"/g, '""')}"`,
        signed.toFixed(2),
        (tx.balanceAfterCents / 100).toFixed(2),
      ].join(',');
    });
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ledgerx-statement-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyRef = async (ref: string) => {
    await navigator.clipboard.writeText(ref);
    setCopiedRef(true);
    setTimeout(() => setCopiedRef(false), 1500);
  };

  const clearFilters = () => {
    setSearch('');
    setTypeFilter('all');
    setAccountFilter('all');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#172033]">
            Transaction History
          </h1>
          <p className="text-sm text-[#667085]">
            Search your transaction history, click any row for full details, or
            download a statement.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-2 rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-medium text-[#172033] hover:bg-[#F5F7FB] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Download Statement</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenTransaction('transfer')}
            className="rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Send Money
          </button>
        </div>
      </div>

      {/* Live Filtered Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
          <p className="text-xs font-medium text-[#667085]">Matching Records</p>
          <p className="mt-2 text-xl font-bold tabular-nums text-[#172033]">
            {filteredSummary.count}
          </p>
        </div>
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
          <p className="text-xs font-medium text-[#667085]">Total Money In</p>
          <p className="mt-2 text-xl font-bold tabular-nums text-[#16A34A]">
            +{formatCurrencyCents(filteredSummary.inflowCents)}
          </p>
        </div>
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
          <p className="text-xs font-medium text-[#667085]">Total Money Out</p>
          <p className="mt-2 text-xl font-bold tabular-nums text-[#DC2626]">
            -{formatCurrencyCents(filteredSummary.outflowCents)}
          </p>
        </div>
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
          <p className="text-xs font-medium text-[#667085]">Net Filtered Flow</p>
          <p
            className={`mt-2 text-xl font-bold tabular-nums ${
              filteredSummary.netCents >= 0 ? 'text-[#16A34A]' : 'text-[#DC2626]'
            }`}
          >
            {filteredSummary.netCents >= 0 ? '+' : ''}
            {formatCurrencyCents(filteredSummary.netCents)}
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E5E7EB] bg-white p-4 shadow-[0_1px_2px_rgba(17,24,39,0.04)]">
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#667085]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes, categories, or ref..."
              className="w-full rounded-lg border border-[#E5E7EB] bg-[#F5F7FB] pl-9 pr-3 py-2 text-sm text-[#172033] placeholder:text-[#667085] focus:border-[#2563EB] focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={accountFilter}
            onChange={(e) => setAccountFilter(e.target.value)}
            aria-label="Filter by account"
            className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-sm text-[#172033] focus:border-[#2563EB] focus:outline-none"
          >
            <option value="all">All Accounts</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.title} ({acc.accountNumber})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1 rounded-xl bg-[#F5F7FB] p-1 border border-[#E5E7EB]">
          {(
            [
              { id: 'all', label: 'All' },
              { id: 'deposit', label: 'Money In' },
              { id: 'withdrawal', label: 'Money Out' },
              { id: 'transfer', label: 'Transfers' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTypeFilter(tab.id)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                typeFilter === tab.id
                  ? 'bg-white text-[#172033] shadow-xs'
                  : 'text-[#667085] hover:text-[#172033]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Money Records Table */}
      <div className="rounded-xl border border-[#E5E7EB] bg-white shadow-[0_1px_2px_rgba(17,24,39,0.04)] overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-8 text-center space-y-3">
            {transactions.length === 0 ? (
              <>
                <p className="text-sm text-[#667085]">
                  You haven&apos;t made any transactions yet.
                </p>
                <button
                  type="button"
                  onClick={() => onOpenTransaction('deposit')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-700 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Money</span>
                </button>
              </>
            ) : (
              <>
                <p className="text-sm text-[#667085]">
                  We couldn&apos;t find anything matching your search.
                </p>
                <button
                  type="button"
                  onClick={clearFilters}
                  className="rounded-lg border border-[#E5E7EB] bg-white px-4 py-2 text-xs font-medium text-[#172033] hover:bg-[#F5F7FB] cursor-pointer"
                >
                  Show All Activity
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F5F7FB] text-xs font-medium text-[#667085]">
                  <th className="py-3 px-6">Date</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4">Account</th>
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  <th className="py-3 px-6 text-right">Balance After</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] text-sm">
                {filtered.map((tx) => {
                  const acc = accountLookup.get(tx.accountId);
                  const isCredit =
                    tx.txType === 'deposit' || tx.txType === 'transfer_in';
                  const isTransfer =
                    tx.txType === 'transfer_in' || tx.txType === 'transfer_out';
                  const splitAmt = splitCurrencyCents(tx.amountCents);
                  const isSelected = selectedTx?.id === tx.id;
                  return (
                    <tr
                      key={tx.id}
                      onClick={() => setSelectedTx(tx)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-blue-50/60' : 'hover:bg-[#F5F7FB]'
                      }`}
                    >
                      <td className="py-3.5 px-6 text-xs text-[#667085] whitespace-nowrap tabular-nums">
                        {formatShortInDate(tx.createdAt)}
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-3">
                          <div
                            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                              isTransfer
                                ? 'bg-blue-50 text-[#2563EB]'
                                : isCredit
                                  ? 'bg-emerald-50 text-[#16A34A]'
                                  : 'bg-red-50 text-[#DC2626]'
                            }`}
                          >
                            {isTransfer ? (
                              <ArrowLeftRight className="h-3.5 w-3.5" />
                            ) : isCredit ? (
                              <ArrowDownLeft className="h-3.5 w-3.5" />
                            ) : (
                              <ArrowUpRight className="h-3.5 w-3.5" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#172033] max-w-xs truncate">
                              {tx.description}
                            </p>
                            <p className="text-xs text-[#667085]">
                              {getFriendlyTxTypeLabel(tx.txType)} · {tx.category}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span className="text-xs font-medium text-[#172033]">
                          {acc?.title || `Account #${tx.accountId}`}
                        </span>
                        <span className="block text-xs text-[#667085] tabular-nums">
                          {acc?.accountNumber}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-xs text-[#667085] whitespace-nowrap tabular-nums">
                        {tx.referenceId}
                      </td>
                      <td
                        className={`py-3.5 px-4 text-right text-xs font-semibold tabular-nums whitespace-nowrap ${
                          isCredit ? 'text-[#16A34A]' : 'text-[#DC2626]'
                        }`}
                      >
                        {isCredit ? '+' : '-'}
                        {splitAmt.sign}
                        {splitAmt.whole}
                        <span className="font-normal opacity-80">
                          {splitAmt.fraction}
                        </span>
                      </td>
                      <td className="py-3.5 px-6 text-right text-xs tabular-nums text-[#667085] whitespace-nowrap">
                        {formatCurrencyCents(tx.balanceAfterCents)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Friendly Payment Details Drawer */}
      {selectedTx && (
        <div className="fixed inset-0 z-50 flex justify-end bg-[#111827]/45 backdrop-blur-xs">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Payment details"
            className="w-full max-w-md bg-white h-full border-l border-[#E5E7EB] shadow-2xl flex flex-col justify-between overflow-y-auto"
          >
            <div>
              <div className="flex items-center justify-between border-b border-[#E5E7EB] px-6 py-4">
                <div>
                  <p className="text-xs text-[#667085]">Payment Receipt</p>
                  <h2 className="text-lg font-semibold text-[#172033] tabular-nums">
                    {selectedTx.referenceId}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTx(null)}
                  aria-label="Close payment receipt"
                  className="rounded-lg p-1.5 text-[#667085] hover:bg-[#F5F7FB] hover:text-[#172033] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="p-6 space-y-6">
                <div className="rounded-xl border border-[#E5E7EB] bg-[#F5F7FB] p-4">
                  <p className="text-xs text-[#667085]">
                    {getFriendlyTxTypeLabel(selectedTx.txType)} · Completed
                  </p>
                  <p
                    className={`mt-1.5 text-3xl font-bold tabular-nums ${
                      selectedTx.txType === 'deposit' ||
                      selectedTx.txType === 'transfer_in'
                        ? 'text-[#16A34A]'
                        : 'text-[#DC2626]'
                    }`}
                  >
                    {selectedTx.txType === 'deposit' ||
                    selectedTx.txType === 'transfer_in'
                      ? '+'
                      : '-'}
                    {formatCurrencyCents(selectedTx.amountCents)}
                  </p>
                  <p className="mt-2 text-sm text-[#172033]">
                    {selectedTx.description}
                  </p>
                </div>

                <dl className="divide-y divide-[#E5E7EB] text-sm">
                  <div className="py-3 flex items-center justify-between gap-4">
                    <dt className="text-[#667085]">Reference Number</dt>
                    <dd className="flex items-center gap-1.5 text-xs text-[#172033] tabular-nums">
                      <span>{selectedTx.referenceId}</span>
                      <button
                        type="button"
                        onClick={() => handleCopyRef(selectedTx.referenceId)}
                        aria-label="Copy reference number"
                        className="p-1 text-[#667085] hover:text-[#172033] cursor-pointer"
                      >
                        {copiedRef ? (
                          <Check className="h-3.5 w-3.5 text-[#16A34A]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </dd>
                  </div>
                  <div className="py-3 flex items-center justify-between gap-4">
                    <dt className="text-[#667085]">
                      {selectedTx.txType === 'transfer_out'
                        ? 'From Account'
                        : 'Account'}
                    </dt>
                    <dd className="text-xs text-[#172033] text-right tabular-nums">
                      <span>
                        {accountLookup.get(selectedTx.accountId)?.title} (
                        {accountLookup.get(selectedTx.accountId)?.accountNumber})
                      </span>
                      {accountLookup.get(selectedTx.accountId)?.accountNumber && (
                        <span className="block text-[11px] text-[#667085]">
                          Demo IFSC:{' '}
                          {getDemoIfscCode(
                            accountLookup.get(selectedTx.accountId)!.accountNumber
                          )}
                        </span>
                      )}
                    </dd>
                  </div>
                  {selectedTx.counterpartyAccountNumber && (
                    <div className="py-3 flex items-center justify-between gap-4">
                      <dt className="text-[#667085]">
                        {selectedTx.txType === 'transfer_out'
                          ? 'To Account'
                          : 'From Account'}
                      </dt>
                      <dd className="text-xs text-[#2563EB] text-right tabular-nums">
                        <span>{selectedTx.counterpartyAccountNumber}</span>
                        <span className="block text-[11px] text-[#667085]">
                          Demo IFSC:{' '}
                          {getDemoIfscCode(selectedTx.counterpartyAccountNumber)}
                        </span>
                      </dd>
                    </div>
                  )}
                  <div className="py-3 flex items-center justify-between gap-4">
                    <dt className="text-[#667085]">Category</dt>
                    <dd className="text-[#172033] font-medium">
                      {selectedTx.category}
                    </dd>
                  </div>
                  <div className="py-3 flex items-center justify-between gap-4">
                    <dt className="text-[#667085]">Balance After Payment</dt>
                    <dd className="text-xs font-semibold tabular-nums text-[#172033]">
                      {formatCurrencyCents(selectedTx.balanceAfterCents)}
                    </dd>
                  </div>
                  <div className="py-3 flex items-center justify-between gap-4">
                    <dt className="text-[#667085]">Date &amp; Time</dt>
                    <dd className="text-xs text-[#667085] tabular-nums">
                      {new Date(selectedTx.createdAt).toLocaleString('en-IN')}
                    </dd>
                  </div>
                </dl>
              </div>
            </div>

            <div className="border-t border-[#E5E7EB] p-6">
              <button
                type="button"
                onClick={() => setSelectedTx(null)}
                className="w-full rounded-lg border border-[#E5E7EB] bg-white py-2.5 text-sm font-medium text-[#172033] hover:bg-[#F5F7FB] cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
