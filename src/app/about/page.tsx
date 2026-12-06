import Link from "next/link";
import { ArrowRight, CheckCircle2, ClipboardCheck, Focus, Radar, Scale, Wrench } from "lucide-react";
import { currentWorkspaceIdentity } from "../../auth/server";
import { AppearanceToggle } from "../../components/appearance";
import { Brand } from "../../components/brand";
import { ProfileMenu } from "../../components/profile-menu";
import { publicMetadata } from "../seo";
import "./landing.css";

export const metadata = publicMetadata(
  "/about", "About PartLink AI | Device Identification and Repair",
  "See how PartLink AI uses browser-local label recognition, evidence-based compatibility checks and repair quotations in a demo with synthetic catalogue records.",
);

const workflow = [
  { Icon: Focus, title: "Identify", description: "Search by model or part number, or read a device label in your browser. Confirm the match yourself." },
  { Icon: ClipboardCheck, title: "Verify", description: "Check fit, see the supporting evidence and find out what configuration details are missing." },
  { Icon: Radar, title: "Source", description: "Prepare a supplier enquiry, share it yourself and compare the replies you enter." },
  { Icon: Wrench, title: "Repair", description: "Turn your costs and labour into a repair estimate and review your expected margin." },
];

export default async function About() {
  const identity = await currentWorkspaceIdentity();
  const workspace = identity ? "/account/workspace" : "/guest";
  return <div className="product-site">
    <a className="skip-link" href="#product-main">Skip to content</a>
    <header className="product-header">
      <Link className="product-brand" href="/about" aria-label="PartLink AI product home"><Brand /></Link>
      <nav aria-label="Product navigation">
        <a href="#workflow">How it works</a><Link href="/assistant" prefetch={false}>Assistant</Link>
        {identity ? <ProfileMenu identity={identity} /> : <Link href="/auth/sign-in" prefetch={false}>Sign in</Link>}
        <AppearanceToggle />
      </nav>
    </header>
    <main id="product-main" tabIndex={-1} className="product-main">
      <section className="product-hero premium-hero">
        <div className="stack">
          <h1>Find the right part.<br />Quote the repair.</h1>
          <p>Identify electronics, check component fit and turn supplier replies into clear repair quotations.</p>
          <div className="actions"><Link className="button primary" href="/assistant" prefetch={false}>Ask the repair assistant <ArrowRight size={17} aria-hidden /></Link>
            <Link className="button secondary" href={workspace} prefetch={false}>{identity ? "Open account workspace" : "Try the workspace as a guest"}</Link></div>
          <p className="hint">This prototype uses a synthetic training catalogue.</p>
        </div>
        <div className="hero-guide product-evidence">
          <ClipboardCheck size={26} aria-hidden />
          <h2>Know what you can verify</h2>
          <p>Match the printed identifier and check the device configuration before choosing a replacement.</p>
          <ul className="product-benefits">
            <li><CheckCircle2 size={18} aria-hidden />Review the evidence behind a documented fit</li>
            <li><Focus size={18} aria-hidden />See which details still need checking</li>
            <li><Scale size={18} aria-hidden />Separate compatibility from supplier price</li>
          </ul>
        </div>
      </section>
      <section className="product-split">
        <div className="stack"><h2>A part number can make or break a repair</h2>
          <p>Similar-looking parts can use different connectors or assemblies. Technicians often have to check model details, catalogue notes, supplier messages and job costs in separate places.</p></div>
        <div className="panel stack"><h3>What the workspace helps you do</h3>
          <ul className="product-benefits">
            {["Ask suppliers for the exact part and configuration.", "See which details still need a fit check.", "Compare costs before quoting your customer."].map(value =>
              <li key={value}><CheckCircle2 size={18} aria-hidden />{value}</li>)}
          </ul></div>
      </section>
      <section id="workflow" className="stack"><h2>From device label to repair quotation</h2>
        <ol className="product-workflow">{workflow.map(({ Icon, title, description }) =>
          <li className="panel stack" key={title}><span className="panel-icon"><Icon size={20} aria-hidden /></span><h3>{title}</h3><p>{description}</p></li>)}</ol></section>
    </main>
    <footer className="product-footer"><Brand /><p>Identify. Verify. Source. Repair.</p></footer>
  </div>;
}
