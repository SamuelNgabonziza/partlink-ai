import { LoaderCircle } from "lucide-react";

export default function AccountLoading() {
  return <main className="content">
    <p role="status" className="application-loading"><LoaderCircle size={21} aria-hidden /> Loading your account…</p>
  </main>;
}
