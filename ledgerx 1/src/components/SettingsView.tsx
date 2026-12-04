import { AlertCircle, Check, Settings } from 'lucide-react';
import { useState } from 'react';
import { api } from '../lib/api.ts';
import type { LedgerUser } from '../types/ledger.ts';

interface SettingsViewProps {
  user: LedgerUser | null;
  showAdminTools: boolean;
  onToggleAdminTools: (next: boolean) => void;
  onProfileSaved: (updatedUser: LedgerUser) => void;
}

export function SettingsView({
  user,
  showAdminTools,
  onToggleAdminTools,
  onProfileSaved,
}: SettingsViewProps) {
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setNameError('Please enter your display name.');
      return;
    }
    setNameError(null);
    setSaving(true);
    setSavedBanner(false);
    try {
      const res = await api.patch('/user/profile', {
        displayName: displayName.trim(),
      });
      if (res.data?.user) {
        onProfileSaved(res.data.user);
      }
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 2500);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[#172033]">
          Settings
        </h1>
        <p className="text-sm text-[#667085]">
          Update your display name and choose which workspace tools appear in
          your menu.
        </p>
      </div>

      {/* Profile Settings */}
      <form
        onSubmit={handleSaveProfile}
        noValidate
        className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)] space-y-5"
      >
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#F5F7FB] text-[#2563EB]">
            <Settings className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-[#172033]">
              Your Profile
            </h2>
            <p className="text-xs text-[#667085]">
              How your name appears on your dashboard and account summaries
            </p>
          </div>
        </div>

        <div className="space-y-4">
          <div>
            <label
              htmlFor="settings-name"
              className="block text-xs font-medium text-[#172033] mb-1.5"
            >
              Your Name
            </label>
            <input
              id="settings-name"
              type="text"
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                setNameError(null);
              }}
              aria-invalid={Boolean(nameError)}
              aria-describedby={nameError ? 'settings-name-error' : undefined}
              className={`w-full rounded-lg border px-3.5 py-2.5 text-sm text-[#172033] focus:outline-none ${
                nameError
                  ? 'border-[#DC2626] focus:border-[#DC2626]'
                  : 'border-[#E5E7EB] focus:border-[#2563EB]'
              }`}
              required
            />
            {nameError && (
              <p
                id="settings-name-error"
                className="mt-1.5 flex items-start gap-1.5 text-xs text-[#DC2626]"
              >
                <AlertCircle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                <span>{nameError}</span>
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#172033] mb-1.5">
              Email Address
            </label>
            <input
              type="text"
              value={user?.email || ''}
              disabled
              className="w-full rounded-lg border border-[#E5E7EB] bg-[#F5F7FB] px-3.5 py-2.5 text-sm text-[#667085]"
            />
          </div>
        </div>

        <div className="flex items-center justify-between pt-2">
          {savedBanner ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#16A34A]">
              <Check className="h-3.5 w-3.5" />
              <span>Your profile has been updated!</span>
            </span>
          ) : (
            <span />
          )}
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-[#2563EB] px-5 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>

      {/* Administrator & Evaluator Tools Visibility */}
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-6 shadow-[0_1px_2px_rgba(17,24,39,0.04)] flex items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[#172033]">
            Administrator &amp; Evaluator Tools
          </h2>
          <p className="text-xs text-[#667085] mt-0.5">
            Show Data Analysis, Customer Management, and the Safety &amp; Error Lab
            in the navigation menu.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={showAdminTools}
          onClick={() => onToggleAdminTools(!showAdminTools)}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
            showAdminTools ? 'bg-[#2563EB]' : 'bg-slate-200'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
              showAdminTools ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>
    </div>
  );
}
