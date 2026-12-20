import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AuthForm, VerifiedSessionNotice, type AuthField } from "../../../components/auth-form";
import { AuthShell } from "../../../components/auth-shell";
import {
  confirmEmail, forgotPassword, resend, resetPassword, signIn, signInWithGoogle, signUp,
} from "../../../auth/actions";
import { googleSignInEnabled } from "../../../auth/config";
import { confirmationType, linkToken } from "../../../auth/input";
import { founderPreview } from "../../../auth/founder-preview.mjs";
import { applicationDestination } from "../../../auth/destination";
import { currentAccount, requireAccount, signedInDestination } from "../../../auth/server";
import { experienceField } from "../../../auth/profile-fields";

const screenTitles: Record<string, string> = {
  "sign-in": "Sign in",
  "sign-up": "Create an account",
  verify: "Check your email",
  forgot: "Request a password reset",
  confirm: "Confirm your link",
  reset: "Choose a new password",
};

export async function generateMetadata({ params }: { params: Promise<{ screen: string }> }): Promise<Metadata> {
  const { screen } = await params;
  const title = Object.hasOwn(screenTitles, screen) ? screenTitles[screen] : "Account access";
  return { title: title + " | PartLink AI" };
}

type Query = Record<string, string | string[] | undefined>;
const email: AuthField = {
  name: "email", label: "Email address", type: "email", autoComplete: "username", maxLength: 254,
};
const password: AuthField = {
  name: "password", label: "Password", type: "password", autoComplete: "current-password", maxLength: 72,
};
const newPassword: AuthField = {
  ...password, label: "New password", autoComplete: "new-password", minLength: 8,
  help: "Use at least 8 characters. A longer, unique password is better.",
};

const signInMessages: Record<string, string> = {
  expired: "Your session has expired. Sign in again to continue.",
  required: "Sign in to access your account.",
  unavailable: "Account service is temporarily unavailable. You can still use the local workspace.",
  "google-incomplete": "Google Sign-In did not finish. Try again, sign in with email, or continue to the workspace.",
  "signed-out": "You’re signed out.",
};

export default async function AuthPage({ params, searchParams }: {
  params: Promise<{ screen: string }>; searchParams: Promise<Query>;
}) {
  const [{ screen }, query] = await Promise.all([params, searchParams]);
  const next = applicationDestination(query.next);
  if (screen === "sign-in" || screen === "sign-up") {
    const session = await currentAccount();
    if (session) redirect(await signedInDestination(session.auth.client, session.user, next));
  }
  switch (screen) {
    case "sign-in": {
      const state = typeof query.state === "string" && Object.hasOwn(signInMessages, query.state)
        ? signInMessages[query.state] : undefined;
      return <AuthShell title="Sign in" description="Access your PartLink AI account. Your device-local work stays on this device.">
        {state && <p role="status" className="auth-message">{state}</p>}
        {googleSignInEnabled() && <AuthForm sessionChange action={signInWithGoogle} hidden={{ next }} submit="Sign in with Google" pending="Opening Google…"
          submitArtwork={<Image src="/brand/google-sign-in.png" alt="" width={180} height={40} unoptimized />} />}
        <AuthForm sessionChange action={signIn} hidden={{ next }} fields={[email, password]} submit="Sign in" pending="Signing in…" />
        {!founderPreview(process.env) && <div className="auth-links">
          <Link href="/auth/forgot">Forgot password?</Link>
          <Link href="/auth/sign-up">Create an account</Link>
        </div>}
      </AuthShell>;
    }
    case "sign-up":
      return <AuthShell title="Create an account" description="Choose the workspace experience that fits how you use PartLink AI.">
        <AuthForm action={signUp} fields={[email, { ...newPassword, label: "Password" }, experienceField()]}
          submit="Create account" pending="Creating account…" />
        <p className="auth-links">Already have an account? <Link href="/auth/sign-in">Sign in</Link></p>
      </AuthShell>;
    case "verify": {
      const recovery = query.kind === "recovery";
      return <AuthShell title={recovery ? "Check for a reset link" : "Verify your email"}
        description={recovery
          ? "If that address can receive a reset link, check your inbox and spam folder."
          : "If your address is eligible for confirmation, check your inbox and spam folder for the link."}>
        {query.state === "invalid-link" && <p className="auth-message" role="status">
          This link could not be opened. Use the browser where you requested it or ask for a new email.
        </p>}
        {query.sent === "1" && <p className="auth-message" role="status">If confirmation is needed, another email will be sent.</p>}
        {!recovery && <AuthForm action={resend} fields={[email]} submit="Resend confirmation" pending="Requesting email…" />}
        <p className="auth-links">
          <Link href={recovery ? "/auth/forgot" : "/auth/sign-in"}>{recovery ? "Request another link" : "Back to sign in"}</Link>
        </p>
      </AuthShell>;
    }
    case "forgot":
      return <AuthShell title="Reset your password" description="Enter your account email to request a password reset link.">
        <AuthForm action={forgotPassword} fields={[email]} submit="Send reset link" pending="Requesting link…" />
        <p className="auth-links"><Link href="/auth/sign-in">Back to sign in</Link></p>
      </AuthShell>;
    case "confirm": {
      const type = confirmationType(query.type);
      const token = query.token_hash;
      if (!type || !linkToken(token)) redirect("/auth/verify?state=invalid-link");
      const recovery = type === "recovery";
      return <AuthShell title={recovery ? "Continue password reset" : "Confirm your email"}
        description="Continue to use this one-time link.">
        <AuthForm sessionChange action={confirmEmail} hidden={{ token, type }}
          submit={recovery ? "Continue to reset" : "Confirm email"} pending="Checking link…" />
        <p className="auth-links"><Link href={recovery ? "/auth/forgot" : "/auth/verify"}>Request a new link</Link></p>
      </AuthShell>;
    }
    case "reset": {
      const { auth, user } = await requireAccount();
      if (!await auth.hasRecovery()) redirect("/auth/forgot");
      return <AuthShell title="Choose a new password" description="Use a password you do not use for other services.">
        <VerifiedSessionNotice owner={user.id} />
        <AuthForm action={resetPassword} fields={[newPassword, { ...password, name: "confirmation", label: "Confirm password", autoComplete: "new-password", minLength: 8 }]}
          submit="Update password" pending="Updating password…" />
      </AuthShell>;
    }
    default:
      notFound();
  }
}
