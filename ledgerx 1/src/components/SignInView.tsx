import { ArrowRight, BarChart3, Landmark, ShieldCheck } from 'lucide-react';
import { useState } from 'react';

interface SignInViewProps {
  onSignIn: () => Promise<void>;
  error: string | null;
}

export function SignInView({ onSignIn, error }: SignInViewProps) {
  const [submitting, setSubmitting] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const handleClick = async () => {
    setSubmitting(true);
    try {
      await onSignIn();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F7FB] text-[#172033] grid lg:grid-cols-12">
      <div className="lg:col-span-6 flex flex-col justify-between bg-white px-6 py-10 sm:px-14 lg:px-20 border-r border-[#E5E7EB]">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <svg
              width="32"
              height="32"
              viewBox="0 0 28 28"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect width="28" height="28" rx="8" fill="#111827" />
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
            <span className="text-lg font-bold tracking-tight text-[#172033] whitespace-nowrap shrink-0">
              LedgerX
            </span>
          </div>
          <span className="text-xs text-[#667085] whitespace-nowrap">
            Personal &amp; Business Banking
          </span>
        </div>

        <div className="my-auto py-12 max-w-lg space-y-8">
          <div className="space-y-4">
            <p className="text-sm font-semibold text-[#2563EB]">
              Welcome to LedgerX
            </p>
            <h1 className="text-3xl sm:text-[40px] font-bold tracking-tight text-[#172033] [text-wrap:balance] leading-[1.15]">
              Simple, dependable INR banking for your everyday money.
            </h1>
            <p className="text-[15px] text-[#667085] leading-relaxed">
              Manage Current and Savings accounts, record deposits and
              withdrawals, send transfers safely, and understand where your
              money goes with clear insights.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#DC2626]"
            >
              We couldn&apos;t sign you in right now. Please try again.
            </div>
          )}

          <div className="space-y-4">
            <button
              type="button"
              onClick={handleClick}
              disabled={submitting}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-3 rounded-xl bg-[#2563EB] px-7 py-3.5 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(17,24,39,0.08)] hover:bg-blue-700 transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{submitting ? 'Signing you in...' : 'Sign in with Google'}</span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <p className="text-xs text-[#667085]">
              Private &amp; secure sign-in · Your accounts are saved automatically
            </p>
          </div>

          <div className="grid sm:grid-cols-3 gap-6 border-t border-[#E5E7EB] pt-7">
            <div className="space-y-1.5">
              <Landmark className="h-4 w-4 text-[#2563EB]" />
              <p className="text-sm font-semibold text-[#172033]">
                Safe Transfers
              </p>
              <p className="text-xs text-[#667085] leading-relaxed">
                Move money between your accounts with instant INR balance updates.
              </p>
            </div>
            <div className="space-y-1.5">
              <ShieldCheck className="h-4 w-4 text-[#16A34A]" />
              <p className="text-sm font-semibold text-[#172033]">
                Mistake Protection
              </p>
              <p className="text-xs text-[#667085] leading-relaxed">
                Stops overdrafts, paused-account edits, and duplicate payments.
              </p>
            </div>
            <div className="space-y-1.5">
              <BarChart3 className="h-4 w-4 text-[#2563EB]" />
              <p className="text-sm font-semibold text-[#172033]">
                Clear Insights
              </p>
              <p className="text-xs text-[#667085] leading-relaxed">
                See what comes in, what goes out, and spot unusual spending.
              </p>
            </div>
          </div>
        </div>

        <p className="text-xs text-[#667085]">
          LedgerX Banking · Simple, trustworthy money management
        </p>
      </div>

      <div className="lg:col-span-6 relative min-h-[360px] lg:min-h-screen bg-[#111827] overflow-hidden">
        {!imgFailed ? (
          <img
            src="/src/assets/images/ledgerx_vault_architecture_1796286449483.jpg"
            alt="LedgerX modern banking headquarters"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover opacity-90"
          />
        ) : (
          <div className="h-full w-full flex flex-col items-center justify-center bg-gradient-to-br from-[#111827] via-slate-900 to-blue-950 p-12 text-slate-200">
            <Landmark className="h-14 w-14 text-[#2563EB] mb-4" />
            <p className="text-lg font-semibold">LedgerX Banking</p>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#111827] via-[#111827]/45 to-transparent flex flex-col justify-end p-8 sm:p-14">
          <div className="max-w-md space-y-3 text-white">
            <p className="text-xs font-medium text-blue-300">
              Built-in Account Safety
            </p>
            <p className="text-xl font-semibold leading-snug text-white">
              Your balances stay protected with clear error explanations whenever
              a payment cannot go through.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
