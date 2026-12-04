import { ArrowRight, BarChart3, Landmark, Mail, ShieldCheck, Sparkles, User } from 'lucide-react';
import { useState } from 'react';

interface SignInViewProps {
  onEmailSignIn: (email: string, displayName?: string) => Promise<void>;
  onDemoSignIn: () => Promise<void>;
  onGoogleSignIn: () => Promise<void>;
  error: string | null;
}

export function SignInView({
  onEmailSignIn,
  onDemoSignIn,
  onGoogleSignIn,
  error,
}: SignInViewProps) {
  const [email, setEmail] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const [submittingMode, setSubmittingMode] = useState<'email' | 'demo' | 'google' | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    const trimmedName = displayName.trim();
    if (trimmedName && trimmedName.length < 2) {
      setLocalError('Name must be at least 2 characters.');
      return;
    }

    setLocalError(null);
    setSubmittingMode('email');
    try {
      await onEmailSignIn(trimmedEmail, trimmedName || undefined);
    } finally {
      setSubmittingMode(null);
    }
  };

  const handleDemoClick = async () => {
    setLocalError(null);
    setSubmittingMode('demo');
    try {
      await onDemoSignIn();
    } finally {
      setSubmittingMode(null);
    }
  };

  const handleGoogleClick = async () => {
    setLocalError(null);
    setSubmittingMode('google');
    try {
      await onGoogleSignIn();
    } finally {
      setSubmittingMode(null);
    }
  };

  const displayError = localError || error;
  const busy = submittingMode !== null;

  return (
    <div className="min-h-screen bg-[#F5F7FB] text-[#172033] grid lg:grid-cols-12">
      <div className="lg:col-span-6 flex flex-col justify-between bg-white px-6 py-8 sm:px-14 lg:px-20 border-r border-[#E5E7EB]">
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

        <div className="my-auto py-8 max-w-lg space-y-6">
          <div className="space-y-3">
            <p className="text-sm font-semibold text-[#2563EB]">
              Welcome to LedgerX
            </p>
            <h1 className="text-3xl sm:text-[36px] font-bold tracking-tight text-[#172033] [text-wrap:balance] leading-[1.15]">
              Simple, dependable INR banking for your everyday money.
            </h1>
            <p className="text-sm text-[#667085] leading-relaxed">
              Sign in with your email or open the instant demo workspace to
              manage Current and Savings accounts, record transactions, and test
              account safety checks.
            </p>
          </div>

          {displayError && (
            <div
              role="alert"
              className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-[#DC2626]"
            >
              {displayError}
            </div>
          )}

          <form onSubmit={handleEmailSubmit} noValidate className="space-y-3.5">
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="signin-email"
                  className="block text-xs font-medium text-[#172033] mb-1.5"
                >
                  Email address
                </label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#667085]" />
                  <input
                    id="signin-email"
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setLocalError(null);
                    }}
                    disabled={busy}
                    className="w-full rounded-xl border border-[#E5E7EB] bg-[#F5F7FB] pl-9 pr-3.5 py-2.5 text-sm text-[#172033] placeholder:text-[#667085]/70 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="signin-name"
                  className="block text-xs font-medium text-[#172033] mb-1.5"
                >
                  Full name <span className="text-[#667085] font-normal">(optional)</span>
                </label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#667085]" />
                  <input
                    id="signin-name"
                    type="text"
                    autoComplete="name"
                    placeholder="Aarav Sharma"
                    value={displayName}
                    onChange={(e) => {
                      setDisplayName(e.target.value);
                      setLocalError(null);
                    }}
                    disabled={busy}
                    className="w-full rounded-xl border border-[#E5E7EB] bg-[#F5F7FB] pl-9 pr-3.5 py-2.5 text-sm text-[#172033] placeholder:text-[#667085]/70 focus:border-[#2563EB] focus:bg-white focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <button
                type="submit"
                disabled={busy}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-5 py-3 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(17,24,39,0.08)] hover:bg-blue-700 transition-colors disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <span>
                  {submittingMode === 'email' ? 'Signing you in...' : 'Sign in with Email'}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={handleDemoClick}
                disabled={busy}
                className="inline-flex items-center justify-center gap-2 rounded-xl border border-[#E5E7EB] bg-[#F5F7FB] px-5 py-3 text-sm font-semibold text-[#172033] hover:bg-slate-100 transition-colors disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                <Sparkles className="h-4 w-4 text-[#2563EB]" />
                <span>
                  {submittingMode === 'demo' ? 'Opening demo...' : 'Try Demo Account'}
                </span>
              </button>
            </div>
          </form>

          <div className="space-y-3">
            <div className="relative flex items-center">
              <div className="flex-grow border-t border-[#E5E7EB]" />
              <span className="mx-3 shrink text-xs text-[#667085]">or</span>
              <div className="flex-grow border-t border-[#E5E7EB]" />
            </div>

            <button
              type="button"
              onClick={handleGoogleClick}
              disabled={busy}
              className="w-full inline-flex items-center justify-center gap-2.5 rounded-xl border border-[#E5E7EB] bg-white px-5 py-2.5 text-sm font-medium text-[#172033] hover:bg-[#F5F7FB] transition-colors disabled:opacity-60 cursor-pointer"
            >
              <span>
                {submittingMode === 'google'
                  ? 'Connecting to Google...'
                  : 'Continue with Google'}
              </span>
            </button>

            <p className="text-xs text-[#667085]">
              Private workspace · Starter INR Current and Savings accounts are
              created automatically
            </p>
          </div>

          <div className="grid sm:grid-cols-3 gap-5 border-t border-[#E5E7EB] pt-6">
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
