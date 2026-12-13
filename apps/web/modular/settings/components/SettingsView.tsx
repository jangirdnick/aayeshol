'use client';

import * as React from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { z } from 'zod';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  FileText,
  KeyRound,
  Laptop,
  LogOut,
  Monitor,
  Moon,
  Share2,
  Shield,
  SlidersHorizontal,
  Sun,
  Trash2,
} from 'lucide-react';
import { useTheme } from '@/components/theme-provider';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { useAuthStore, useLogoutMutation } from '@/modular/account';
import { SIDEBAR_COLLAPSE_STORAGE_KEY } from '@/modular/dashboard/constants/navigation.constants';
import { useSocialAccountsQuery } from '@/modular/integrations';
import { PlatformBrandIcon } from '@/modular/integrations/components/PlatformBrandIcon';
import type { SupportedPlatformId } from '@/modular/integrations/types';
import { cn } from '@/lib/utils';
import { getErrorMessage } from '@/lib/errors';
import {
  useDeleteAccountMutation,
  useSessionsQuery,
  useUpdateProfileMutation,
} from '../hooks/use-settings';
import {
  getWorkspacePreferences,
  saveWorkspacePreferences,
  type WorkspacePreferences,
} from '../utils/preferences.util';

const profileSchema = z.object({
  name: z.string().trim().min(2, 'First name must be at least 2 characters.').max(60),
  lastName: z.string().trim().max(60).optional(),
});

const TIMEZONE_OPTIONS = [
  'Asia/Calcutta',
  'UTC',
  'America/New_York',
  'America/Los_Angeles',
  'Europe/London',
  'Asia/Dubai',
  'Asia/Tokyo',
];

const LANGUAGE_OPTIONS = [
  { value: 'english', label: 'English' },
  { value: 'hindi', label: 'Hindi' },
  { value: 'hinglish', label: 'Hinglish' },
] as const;

function summarizeUserAgent(ua: string | null): string {
  if (!ua || ua === 'unknown') return 'Unknown device';
  const browser = ua.includes('Chrome')
    ? 'Chrome'
    : ua.includes('Safari')
      ? 'Safari'
      : ua.includes('Firefox')
        ? 'Firefox'
        : 'Browser';
  const os = ua.includes('Mac OS')
    ? 'macOS'
    : ua.includes('Windows')
      ? 'Windows'
      : ua.includes('Linux')
        ? 'Linux'
        : 'Device';
  return `${browser} on ${os}`;
}

export function SettingsView() {
  const user = useAuthStore((state) => state.user);
  const { theme, setTheme } = useTheme();
  const logoutMutation = useLogoutMutation();
  const router = useRouter();

  // Account Profile form state
  const [name, setName] = React.useState(user?.name ?? '');
  const [lastName, setLastName] = React.useState(user?.lastName ?? '');
  const [profileError, setProfileError] = React.useState<string | null>(null);
  const [profileSaved, setProfileSaved] = React.useState(false);

  React.useEffect(() => {
    if (user) {
      setName(user.name ?? '');
      setLastName(user.lastName ?? '');
    }
  }, [user]);

  const updateProfileMutation = useUpdateProfileMutation();

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileSaved(false);

    const parsed = profileSchema.safeParse({ name, lastName });
    if (!parsed.success) {
      setProfileError(parsed.error.issues[0]?.message ?? 'Invalid profile details.');
      return;
    }

    updateProfileMutation.mutate(parsed.data, {
      onSuccess: () => {
        setProfileSaved(true);
        setTimeout(() => setProfileSaved(false), 2500);
      },
      onError: (err) => {
        setProfileError(getErrorMessage(err, 'Failed to update profile.'));
      },
    });
  };

  // Workspace preferences (synced with AI Studio, Calendar, Dashboard, and Sidebar)
  const [prefs, setPrefs] = React.useState<WorkspacePreferences>(() =>
    getWorkspacePreferences(user?.id),
  );
  const [sidebarCompact, setSidebarCompact] = React.useState(false);
  const [prefsSaved, setPrefsSaved] = React.useState(false);

  React.useEffect(() => {
    setPrefs(getWorkspacePreferences(user?.id));
    if (typeof window !== 'undefined') {
      try {
        setSidebarCompact(window.localStorage.getItem(SIDEBAR_COLLAPSE_STORAGE_KEY) === 'true');
      } catch {
        // Ignore storage errors
      }
    }
  }, [user?.id]);

  const updatePrefs = (patch: Partial<WorkspacePreferences>) => {
    const next = saveWorkspacePreferences(user?.id, patch);
    setPrefs(next);
    setPrefsSaved(true);
    setTimeout(() => setPrefsSaved(false), 2000);
  };

  const handleToggleSidebarCompact = (checked: boolean) => {
    setSidebarCompact(checked);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSE_STORAGE_KEY, String(checked));
        window.dispatchEvent(
          new CustomEvent('aayeshol:sidebar-collapse-change', { detail: checked }),
        );
      } catch {
        // Ignore storage errors
      }
    }
  };

  const { data: socialAccounts = [] } = useSocialAccountsQuery();

  // Security: current session & dialogs
  const [resetDialogOpen, setResetDialogOpen] = React.useState(false);
  const [logoutDialogOpen, setLogoutDialogOpen] = React.useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false);
  const [deletePassword, setDeletePassword] = React.useState('');
  const [deleteConfirmation, setDeleteConfirmation] = React.useState('');
  const [deleteError, setDeleteError] = React.useState<string | null>(null);
  const {
    data: sessions = [],
    isLoading: isLoadingSessions,
    isError: isSessionsError,
    error: sessionsError,
  } = useSessionsQuery(true);
  const deleteAccountMutation = useDeleteAccountMutation();

  const currentSession = React.useMemo(
    () => sessions.find((session) => session.isCurrent) ?? null,
    [sessions],
  );

  const resetDeleteDialog = React.useCallback(() => {
    setDeletePassword('');
    setDeleteConfirmation('');
    setDeleteError(null);
  }, []);

  const handleDeleteDialogOpenChange = (open: boolean) => {
    setDeleteDialogOpen(open);
    if (!open) resetDeleteDialog();
  };

  const handleDeleteAccount = (event: React.FormEvent) => {
    event.preventDefault();
    setDeleteError(null);

    if (!deletePassword) {
      setDeleteError('Enter your password to continue.');
      return;
    }
    if (deleteConfirmation !== 'DELETE') {
      setDeleteError('Type DELETE exactly to confirm.');
      return;
    }

    deleteAccountMutation.mutate(
      { password: deletePassword, confirmation: 'DELETE' },
      {
        onSuccess: () => {
          setDeleteDialogOpen(false);
          resetDeleteDialog();
          router.replace('/account/login?accountDeleted=1');
        },
        onError: (error) => {
          setDeleteError(getErrorMessage(error, 'Failed to delete your account.'));
        },
      },
    );
  };

  const initials = React.useMemo(() => {
    const first = user?.name?.trim()[0] ?? 'A';
    const last = user?.lastName?.trim()[0] ?? '';
    return `${first}${last}`.toUpperCase();
  }, [user?.name, user?.lastName]);

  return (
    <div className="flex flex-col min-h-full w-full">
      {/* Full-bleed Top Header Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 bg-background/95 px-4 md:px-6 py-3 shrink-0">
        <div className="flex items-center gap-3">
          <h1 className="font-heading text-lg font-semibold tracking-tight text-foreground">
            Settings
          </h1>
          <Badge
            variant="outline"
            className="gap-1.5 rounded-full border-border/80 bg-muted/40 px-2.5 py-0.5 text-xs font-medium text-foreground shrink-0"
          >
            <span className="size-1.5 rounded-full bg-emerald-500" />
            <span className="truncate max-w-[180px]">{user?.email ?? 'Account'}</span>
          </Badge>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setLogoutDialogOpen(true)}
          className="h-8 gap-1.5 text-xs border-border/70 text-muted-foreground hover:text-destructive hover:border-destructive/40 cursor-pointer"
        >
          <LogOut className="size-3.5" />
          <span>Sign Out</span>
        </Button>
      </header>

      {/* Single-Page Multi-Card Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 md:p-6">
        {/* Card 1: Profile Identity */}
        <form onSubmit={handleSaveProfile} className="lg:col-span-6 flex">
          <Card className="flex flex-col justify-between w-full rounded-xl border-border/80 bg-card overflow-hidden">
            <div>
              <CardHeader className="flex flex-row items-center justify-between border-b border-border/60 pb-3.5">
                <div className="flex items-center gap-2.5">
                  <Avatar className="size-8 border border-border/70">
                    {user?.avatar && <AvatarImage src={user.avatar} alt={user.name} />}
                    <AvatarFallback className="text-[11px] font-semibold">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <CardTitle className="text-sm font-semibold">Profile Identity</CardTitle>
                </div>

                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="rounded-full text-[10px]">
                    {user?.role ?? 'USER'}
                  </Badge>
                  {user?.emailVerified && (
                    <Badge
                      variant="outline"
                      className="rounded-full text-[10px] border-emerald-600/30 dark:border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400"
                    >
                      Verified
                    </Badge>
                  )}
                </div>
              </CardHeader>

              <CardContent className="flex flex-col gap-3.5 pt-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="settings-first-name" className="text-xs font-medium">
                      First Name
                    </label>
                    <Input
                      id="settings-first-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="First name"
                      className="h-9 text-xs"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="settings-last-name" className="text-xs font-medium">
                      Last Name
                    </label>
                    <Input
                      id="settings-last-name"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Last name"
                      className="h-9 text-xs"
                    />
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="settings-email" className="text-xs font-medium">
                    Email Address
                  </label>
                  <Input
                    id="settings-email"
                    value={user?.email ?? ''}
                    disabled
                    className="h-9 text-xs opacity-70"
                  />
                </div>

                {profileError && (
                  <p className="text-xs text-destructive" role="alert">
                    {profileError}
                  </p>
                )}
              </CardContent>
            </div>

            <CardFooter className="flex items-center justify-between border-t border-border/60 bg-muted/20 px-6 py-3 mt-4">
              <div className="text-xs" role="status" aria-live="polite">
                {profileSaved && (
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium">
                    <Check className="size-3.5" />
                    <span>Saved</span>
                  </span>
                )}
              </div>
              <Button
                type="submit"
                size="sm"
                disabled={updateProfileMutation.isPending}
                className="h-8 px-4 text-xs font-medium cursor-pointer"
              >
                {updateProfileMutation.isPending ? 'Saving...' : 'Save Profile'}
              </Button>
            </CardFooter>
          </Card>
        </form>

        {/* Card 2: Workspace & Personalization (All live & synced) */}
        <Card className="lg:col-span-6 rounded-xl border-border/80 bg-card overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between border-b border-border/60 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-lg bg-background text-foreground border border-border">
                <SlidersHorizontal className="size-4" />
              </div>
              <CardTitle className="text-sm font-semibold">Workspace &amp; Defaults</CardTitle>
            </div>
            {prefsSaved && (
              <span
                role="status"
                aria-live="polite"
                className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400 font-medium"
              >
                <Check className="size-3.5" />
                <span>Applied</span>
              </span>
            )}
          </CardHeader>

          <CardContent className="flex flex-col divide-y divide-border/50 pt-1">
            {/* Theme */}
            <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
              <span className="text-xs font-medium text-foreground">Theme</span>
              <div className="inline-flex items-center rounded-lg border border-border/70 bg-muted/30 p-0.5">
                {[
                  { id: 'dark', label: 'Dark', icon: Moon },
                  { id: 'light', label: 'Light', icon: Sun },
                  { id: 'system', label: 'System', icon: Monitor },
                ].map((item) => {
                  const Icon = item.icon;
                  const active = theme === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setTheme(item.id as 'dark' | 'light' | 'system')}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                        active
                          ? 'bg-background text-foreground shadow-2xs'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <Icon className="size-3" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Compact Sidebar */}
            <div className="flex items-center justify-between gap-3 py-3.5">
              <span className="text-xs font-medium text-foreground">Compact Sidebar</span>
              <Switch
                checked={sidebarCompact}
                onCheckedChange={handleToggleSidebarCompact}
                aria-label="Toggle compact sidebar"
              />
            </div>

            {/* Default Timezone (used by AI Studio, Calendar & Dashboard) */}
            <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
              <span className="text-xs font-medium text-foreground">Default Timezone</span>
              <select
                value={prefs.defaultTimezone}
                onChange={(e) => updatePrefs({ defaultTimezone: e.target.value })}
                aria-label="Default timezone"
                className="h-8 rounded-md border border-border/70 bg-background px-2.5 text-xs text-foreground outline-none"
              >
                {TIMEZONE_OPTIONS.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>

            {/* Default AI Output Language (used by AI Studio) */}
            <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
              <span className="text-xs font-medium text-foreground">AI Output Language</span>
              <div className="inline-flex items-center rounded-lg border border-border/70 bg-muted/30 p-0.5">
                {LANGUAGE_OPTIONS.map((lang) => (
                  <button
                    key={lang.value}
                    type="button"
                    aria-pressed={prefs.defaultLanguage === lang.value}
                    onClick={() => updatePrefs({ defaultLanguage: lang.value })}
                    className={cn(
                      'rounded-md px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                      prefs.defaultLanguage === lang.value
                        ? 'bg-background text-foreground shadow-2xs'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {lang.label}
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Card 3: Connected Channels */}
        <Card className="lg:col-span-5 rounded-xl border-border/80 bg-card overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between border-b border-border/60 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-lg bg-background text-foreground border border-border">
                <Share2 className="size-4" />
              </div>
              <CardTitle className="text-sm font-semibold">Connected Channels</CardTitle>
            </div>
            <Link href="/dashboard/integrations">
              <Button variant="outline" size="sm" className="h-8 gap-1 text-xs cursor-pointer">
                <span>Manage</span>
                <ArrowUpRight className="size-3.5" />
              </Button>
            </Link>
          </CardHeader>

          <CardContent className="p-0">
            {socialAccounts.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2.5 py-10 text-center">
                <span className="text-xs text-muted-foreground">No active OAuth channels</span>
                <Link href="/dashboard/integrations">
                  <Button size="sm" className="h-8 text-xs cursor-pointer">
                    Connect Channel
                  </Button>
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-border/50">
                {socialAccounts.map((acc) => {
                  const isExpired =
                    acc.tokenExpiresAt && new Date(acc.tokenExpiresAt).getTime() <= Date.now();
                  return (
                    <div key={acc.id} className="flex items-center justify-between gap-3 px-5 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <PlatformBrandIcon
                          platform={acc.provider as SupportedPlatformId}
                          className="size-7 rounded-md shrink-0"
                        />
                        <div className="flex flex-col min-w-0">
                          <span className="text-xs font-semibold text-foreground truncate">
                            {acc.name || acc.provider}
                          </span>
                          <span className="text-[11px] text-muted-foreground truncate">
                            {acc.email || acc.provider}
                          </span>
                        </div>
                      </div>

                      <Badge
                        variant="outline"
                        className={cn(
                          'rounded-full text-[10px] gap-1.5 shrink-0',
                          isExpired
                            ? 'border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400'
                            : 'border-emerald-600/30 dark:border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
                        )}
                      >
                        <span
                          className={cn(
                            'size-1.5 rounded-full',
                            isExpired ? 'bg-red-500' : 'bg-emerald-500',
                          )}
                        />
                        <span>{isExpired ? 'Expired' : 'Authorized'}</span>
                      </Badge>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Card 4: Security & Current Session */}
        <Card className="lg:col-span-7 rounded-xl border-border/80 bg-card overflow-hidden">
          <CardHeader className="flex flex-row items-center justify-between border-b border-border/60 pb-3.5">
            <div className="flex items-center gap-2.5">
              <div className="flex size-8 items-center justify-center rounded-lg bg-background text-foreground border border-border">
                <Shield className="size-4" />
              </div>
              <CardTitle className="text-sm font-semibold">
                Security &amp; Current Session
              </CardTitle>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setResetDialogOpen(true)}
              className="h-8 gap-1.5 text-xs cursor-pointer"
            >
              <KeyRound className="size-3.5" />
              <span>Reset Password</span>
            </Button>
          </CardHeader>

          <CardContent className="p-0">
            {isSessionsError && (
              <div
                role="alert"
                className="mx-4 mt-4 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[11px] text-destructive"
              >
                {getErrorMessage(sessionsError, 'Unable to load your current session.')}
              </div>
            )}
            {isLoadingSessions ? (
              <div className="p-4">
                <div className="h-20 animate-pulse rounded-lg bg-muted/30" />
              </div>
            ) : currentSession ? (
              <div className="flex items-start gap-3 px-5 py-4">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background">
                  <Laptop className="size-4 text-muted-foreground" />
                </div>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-medium text-foreground">
                      {summarizeUserAgent(currentSession.userAgent)}
                    </span>
                    <Badge
                      variant="outline"
                      className="gap-1.5 rounded-full border-emerald-600/30 bg-emerald-500/10 text-[10px] text-emerald-700 dark:border-emerald-500/30 dark:text-emerald-400"
                    >
                      <span className="size-1.5 rounded-full bg-emerald-500" />
                      Current session
                    </Badge>
                  </div>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    {currentSession.ipAddress || 'Unknown IP'} • Signed in{' '}
                    {new Date(currentSession.createdAt).toLocaleString()}
                  </span>
                  <span className="text-[11px] text-muted-foreground tabular-nums">
                    Expires {new Date(currentSession.expiresAt).toLocaleString()}
                  </span>
                </div>
              </div>
            ) : (
              <div className="py-10 text-center text-xs text-muted-foreground">
                Current session details are unavailable.
              </div>
            )}

            <div className="border-t border-border/60 p-3">
              <div className="grid grid-cols-1 gap-2">
                <Link
                  href="/privacy-policy"
                  className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-background/50 px-3.5 py-2 text-xs hover:border-border hover:bg-muted/30 transition-colors"
                >
                  <span className="inline-flex items-center gap-2 font-medium text-foreground">
                    <Shield className="size-3.5 text-muted-foreground" />
                    <span>Privacy Policy</span>
                  </span>
                  <ArrowUpRight className="size-3.5 text-muted-foreground" />
                </Link>
                <Link
                  href="/terms"
                  className="flex items-center justify-between gap-3 rounded-lg border border-border/60 bg-background/50 px-3.5 py-2 text-xs hover:border-border hover:bg-muted/30 transition-colors"
                >
                  <span className="inline-flex items-center gap-2 font-medium text-foreground">
                    <FileText className="size-3.5 text-muted-foreground" />
                    <span>Terms of Service</span>
                  </span>
                  <ArrowUpRight className="size-3.5 text-muted-foreground" />
                </Link>
              </div>
            </div>

            <div className="border-t border-border/60 p-3">
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3.5">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-foreground">Delete account</p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      Permanently delete your profile, connected accounts, posts, and scheduled
                      content. This cannot be undone.
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="destructive"
                  size="sm"
                  onClick={() => setDeleteDialogOpen(true)}
                  className="mt-3 h-8 w-full gap-1.5 text-xs cursor-pointer sm:w-auto"
                >
                  <Trash2 className="size-3.5" />
                  Delete Account
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Password Reset Dialog */}
      <Dialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base">Reset Password</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            Verify your email via OTP on the password recovery page to set a new password.
          </p>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setResetDialogOpen(false)}
              className="text-xs cursor-pointer"
            >
              Cancel
            </Button>
            <Link href="/account/forgot-password">
              <Button type="button" size="sm" className="text-xs cursor-pointer">
                Continue
              </Button>
            </Link>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Account Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={handleDeleteDialogOpenChange}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base">Delete Account Permanently</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleDeleteAccount} className="space-y-3">
            <p className="text-xs text-muted-foreground">
              This permanently removes your account, connected social profiles, posts, and scheduled
              content. This action cannot be undone.
            </p>

            <div className="space-y-1.5">
              <label
                htmlFor="delete-account-password"
                className="text-[11px] font-medium text-foreground"
              >
                Password
              </label>
              <Input
                id="delete-account-password"
                type="password"
                autoComplete="current-password"
                value={deletePassword}
                onChange={(event) => setDeletePassword(event.target.value)}
                placeholder="Enter your current password"
                disabled={deleteAccountMutation.isPending}
                className="h-9 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="delete-account-confirmation"
                className="text-[11px] font-medium text-foreground"
              >
                Type <span className="font-mono font-semibold">DELETE</span> to confirm
              </label>
              <Input
                id="delete-account-confirmation"
                value={deleteConfirmation}
                onChange={(event) => setDeleteConfirmation(event.target.value)}
                placeholder="DELETE"
                autoComplete="off"
                disabled={deleteAccountMutation.isPending}
                className="h-9 font-mono text-xs"
              />
            </div>

            {deleteError && (
              <div
                role="alert"
                aria-live="polite"
                className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-[11px] text-destructive"
              >
                {deleteError}
              </div>
            )}

            <DialogFooter className="gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleDeleteDialogOpenChange(false)}
                disabled={deleteAccountMutation.isPending}
                className="text-xs cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="destructive"
                size="sm"
                disabled={
                  deleteAccountMutation.isPending ||
                  !deletePassword ||
                  deleteConfirmation !== 'DELETE'
                }
                className="text-xs cursor-pointer"
              >
                {deleteAccountMutation.isPending ? 'Deleting...' : 'Delete Account'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Sign Out Dialog */}
      <Dialog open={logoutDialogOpen} onOpenChange={setLogoutDialogOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-base">Sign Out</DialogTitle>
          </DialogHeader>
          <p className="text-xs text-muted-foreground">
            Sign out of your current Aayeshol session on this device?
          </p>
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setLogoutDialogOpen(false)}
              className="text-xs cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={logoutMutation.isPending}
              onClick={() => logoutMutation.mutate()}
              className="text-xs cursor-pointer"
            >
              {logoutMutation.isPending ? 'Signing out...' : 'Sign Out'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
