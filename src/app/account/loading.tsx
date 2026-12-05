import { AuthShell } from "../../components/auth-shell";

export default function AccountLoading() {
  return <AuthShell title="Your account" description="Checking your session." identity={null} showWorkspaceLink={false}>
    <p className="auth-message" role="status">Loading your account…</p>
  </AuthShell>;
}
