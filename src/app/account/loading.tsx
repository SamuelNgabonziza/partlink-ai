import { AuthShell } from "../../components/auth-shell";

export default function AccountLoading() {
  return <AuthShell title="Your account" description="Checking your session." workspace>
    <p className="auth-message" role="status">Loading your account…</p>
  </AuthShell>;
}
