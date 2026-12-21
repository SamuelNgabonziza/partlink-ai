import { evaluationNotice, frontierEvaluation } from "../../../auth/frontier-evaluation";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Package } from "lucide-react";
import { accountProfile, currentWorkspaceIdentity, requireAccount } from "../../../auth/server";
import { AuthShell } from "../../../components/auth-shell";
import { MarketOrderForm } from "../../../components/market-order-form";
import { PrintQuotationButton, QuotationPrintDocument } from "../../../components/quotation-print-document";
import { Empty, Feedback, Panel } from "../../../components/ui";
import { uuid } from "../../../sync/contracts";
import { quotationPath } from "../../../workflow/commercial-quotation";
import { availableOrderActions, orderActions, orderPath, orderStates, type MarketOrder } from "../../../workflow/market-order";
import { formatMoney } from "../../../workflow/quotation";

export const metadata = { title: "Marketplace orders | PartLink AI", robots: { index: false, follow: false },
  referrer: "no-referrer" as const };
const time = (stamp: string) => new Intl.DateTimeFormat("en-UG", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Kampala",
}).format(new Date(stamp));

export default async function Orders({ searchParams }: { searchParams: Promise<{ order?: string }> }) {
  const { auth, user } = await requireAccount();
  const [{ order }, identity, profile] = await Promise.all([searchParams, currentWorkspaceIdentity(), accountProfile(auth.client, user)]);
  if (order !== undefined && !uuid(order)) notFound();
  const result = await auth.client.rpc("read_market_orders", order ? { p_order: order } : {});
  const rows = Array.isArray(result.data) ? result.data as MarketOrder[] : null;
  if (order && rows && !rows.length) notFound();
  const selected = order ? rows?.[0] : undefined;
  return <AuthShell wide title="Marketplace orders" description="Track reservations, fulfilment and receipt." identity={identity}>
    <div className="stack" data-quotation-workspace={selected ? "" : undefined} style={{ minWidth: 0, overflowWrap: "anywhere" }}>
      {frontierEvaluation() && <Feedback>{evaluationNotice}</Feedback>}
      <nav className="actions" aria-label="Order navigation">
        {selected && <Link href={orderPath} prefetch={false}>All orders</Link>}
        <Link href={quotationPath} prefetch={false}>Marketplace quotations</Link>
      </nav>
      {!rows ? <Feedback error>Orders could not be loaded. Refresh to try again.</Feedback> :
        selected ? <OrderDetail order={selected} actor={user.id} /> : <>
          <OrderQueue title="Your orders" orders={rows.filter(item => item.buyer)} />
          {(profile?.roles.includes("supplier") || rows.some(row => !row.buyer)) && <OrderQueue title="Supplier orders" orders={rows.filter(item => !item.buyer)} />}
        </>}
    </div>
  </AuthShell>;
}

function OrderQueue({ title, orders }: { title: string; orders: MarketOrder[] }) {
  return <Panel title={title} icon={Package}>
    {orders.length ? <ul className="item-list">{orders.map(order => <li key={order.id} style={{ flexWrap: "wrap" }}>
      <span><strong>{order.terms.partNumber}</strong><small>{order.terms.supplierName}</small><span className="state-pill">{orderStates[order.state]}</span></span>
      <Link href={orderPath + "?order=" + order.id} prefetch={false}>Open order <span className="sr-only">{order.terms.partNumber}</span></Link>
    </li>)}</ul> : <Empty>No orders yet. Orders appear once a marketplace quotation is accepted and an order is placed.</Empty>}
  </Panel>;
}

function OrderFacts({ order }: { order: MarketOrder }) {
  const { terms } = order;
  return <dl className="workstation-facts">
    <div><dt>Order reference</dt><dd translate="no">{order.id}</dd></div>
    <div><dt>Supplier</dt><dd>{terms.supplierName}</dd></div>
    <div><dt>Part</dt><dd>{terms.manufacturer} · {terms.model} · <span translate="no">{terms.partNumber}</span></dd></div>
    <div><dt>Order status</dt><dd>{orderStates[order.state]}</dd></div>
    <div><dt>Quantity</dt><dd>{order.quantity}</dd></div>
    <div><dt>Unit price</dt><dd>{formatMoney(terms.unitMinor, terms.currency)}</dd></div>
    <div><dt>Delivery cost</dt><dd>{formatMoney(terms.deliveryMinor, terms.currency)}</dd></div>
    <div><dt>Agreed total</dt><dd>{formatMoney(terms.totalMinor, terms.currency)}</dd></div>
    <div><dt>Fulfilment</dt><dd>{terms.fulfillment === "delivery" ? "Delivery" : "Collection"}</dd></div>
    <div><dt>Accepted quotation revision</dt><dd>{terms.quoteVersion}</dd></div>
  </dl>;
}

function OrderDetail({ order, actor }: { order: MarketOrder; actor: string }) {
  return <>
    <Panel title={order.terms.partNumber} icon={Package}>
      <OrderFacts order={order} />
      <p role="status">{order.reserved} units reserved · {order.fulfilledAt ? order.quantity : 0} units handed over</p>
      {order.state === "pending" && <p>Supplier confirmation due {time(order.expiresAt)}.</p>}
      <p>Payment is outside PartLink.</p>
      <p>{order.terms.deliveryTerms}</p>
      <PrintQuotationButton label="Print or save order summary as PDF" />
      <QuotationPrintDocument title="PartLink AI order summary"><OrderFacts order={order} /></QuotationPrintDocument>
    </Panel>
    {!frontierEvaluation() && availableOrderActions(order).length > 0 && <Panel title="Order actions">
      {availableOrderActions(order).map(action => <details className="disclosure" key={order.version + "-" + action}>
        <summary>{orderActions[action]}</summary>
        <MarketOrderForm actor={actor} id={order.id} operation={randomUUID()} version={order.version} action={action}
          confirmation={action === "receive" ? "I have received the parts." : "I confirm this order update."}
          label={orderActions[action]} />
      </details>)}
    </Panel>}
    <Panel title="Order timeline">
      <ol className="order-timeline">{order.events?.map(event => <li key={event.version}>
        <strong>{event.action === "place" ? "Order placed and stock reserved" : orderActions[event.action]}</strong>
        {" · "}{event.side === "buyer" ? "Buyer" : "Supplier"} · <time dateTime={event.at}>{time(event.at)}</time>
        {event.note && <p>{event.note}</p>}
      </li>)}
      {order.state === "expired" && <li>Pending reservation expired · <time dateTime={order.expiresAt}>{time(order.expiresAt)}</time></li>}
      </ol>
    </Panel>
  </>;
}
