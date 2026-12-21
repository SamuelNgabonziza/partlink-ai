import type { ReactNode } from "react";
import { ApplicationFrame } from "../../components/application-frame";

export default function AccountLayout({ children }: { children: ReactNode }) {
  return <ApplicationFrame>{children}</ApplicationFrame>;
}
