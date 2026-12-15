import { MonitorSmartphoneIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { PageHeader } from "@/components/shared/page-header";
import { PageSkeleton } from "@/components/shared/skeletons";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/db";
import { DeleteAccountForm } from "@/features/account/components/delete-account-form";
import { PasswordForm } from "@/features/account/components/password-form";
import { PreferencesForm } from "@/features/account/components/preferences-form";
import { ProfileForm } from "@/features/account/components/profile-form";
import { SignOutOthersButton } from "@/features/account/components/sign-out-others-button";
import { accountDeletionBlocker } from "@/features/account/deletion";
import { describeDevice, getAccountSettings } from "@/features/account/queries";
import { formatDate, formatTime } from "@/lib/dates";
import { getCurrentSessionId, requireArea } from "@/server/session";

export const metadata: Metadata = { title: "Settings" };

// Account times are shown in Nigerian time, like the rest of the site.
const TIME_ZONE = "Africa/Lagos";
const when = (date: Date) => `${formatDate(date, TIME_ZONE)}, ${formatTime(date, TIME_ZONE)}`;

export default function SettingsPage() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Settings />
    </Suspense>
  );
}

async function Settings() {
  const user = await requireArea("account");
  const db = getDb();
  const now = new Date();
  const [settings, currentSessionId, deletionBlocker] = await Promise.all([
    getAccountSettings(db, user.id, now),
    getCurrentSessionId(),
    accountDeletionBlocker(db, user.id, now),
  ]);
  const otherDevices = settings.devices.filter((device) => device.id !== currentSessionId).length;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader title="Settings" description="Your profile, sign-in, notifications and devices." className="mb-2" />

      <Card>
        <CardHeader>
          <CardTitle>Profile</CardTitle>
          <CardDescription>
            Signed in as <span className="break-all text-foreground">{settings.email}</span>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProfileForm name={settings.name} phone={settings.phone} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Password</CardTitle>
        </CardHeader>
        <CardContent>
          {settings.hasPassword ? (
            <PasswordForm />
          ) : (
            <p className="text-sm text-muted-foreground">
              You sign in with Google. To also sign in with your email and a password,{" "}
              <Link href="/forgot-password" className="font-medium text-foreground underline underline-offset-4">
                set a password
              </Link>
              .
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Notifications</CardTitle>
        </CardHeader>
        <CardContent>
          <PreferencesForm prefs={settings.notificationPrefs} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Where you&apos;re signed in</CardTitle>
          <CardDescription>If you don&apos;t recognise a device, sign it out and change your password.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <ul className="flex flex-col divide-y">
            {settings.devices.map((device) => (
              <li key={device.id} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                <MonitorSmartphoneIcon className="mt-0.5 size-5 shrink-0 text-muted-foreground" aria-hidden />
                <div className="flex min-w-0 flex-col gap-0.5 text-sm">
                  <p className="font-medium">
                    {describeDevice(device.userAgent)}
                    {device.id === currentSessionId && (
                      <StatusBadge tone="primary" className="ml-2">
                        This device
                      </StatusBadge>
                    )}
                  </p>
                  <p className="text-muted-foreground">
                    Last active {when(device.lastSeenAt)} · signed in {when(device.createdAt)}
                    {device.ipAddress && <span className="break-all"> · {device.ipAddress}</span>}
                  </p>
                </div>
              </li>
            ))}
          </ul>
          {otherDevices > 0 && <SignOutOthersButton />}
        </CardContent>
      </Card>

      <Card className="border-destructive/30">
        <CardHeader>
          <CardTitle className="text-destructive">Delete account</CardTitle>
          <CardDescription>Permanently delete your CronTicket account.</CardDescription>
        </CardHeader>
        <CardContent>
          <DeleteAccountForm hasPassword={settings.hasPassword} blocker={deletionBlocker} />
        </CardContent>
      </Card>
    </div>
  );
}
