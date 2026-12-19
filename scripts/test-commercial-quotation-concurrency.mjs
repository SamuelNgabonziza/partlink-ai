import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function testConcurrentCommercialAcceptance(first, second) {
  const buyer = randomUUID();
  const seller = randomUUID();
  const part = randomUUID();
  const listing = randomUUID();
  const requestId = randomUUID();

  await first.begin(async tx => {
    await tx`insert into auth.users (id) values (${buyer}),(${seller})`;
    await tx`insert into public.profiles (user_id, display_name) values (${buyer},'Synthetic buyer'),(${seller},'Synthetic seller')`;
    await tx`insert into public.account_roles (user_id, role) values (${seller},'supplier')`;
    await tx`insert into public.supplier_profiles (user_id,trading_name) values (${seller},'Synthetic trading name')`;
    await tx`insert into public.supplier_business_profiles (user_id,business_name,business_email,country_code,locality,
      service_areas,device_categories,part_categories,accepts_marketplace_quotes) values
      (${seller},'Synthetic supplier','quote@example.invalid','UG','Kampala','{Kampala}','{laptop}','{keyboard}',true)`;
    await tx`update public.supplier_business_profiles set verification_status='verified' where user_id=${seller}`;
    await tx`insert into public.catalogue_imports (id,owner_id,manufacturer,model,part_number,category,attributes,rights,source_label,original_row)
      values (${part},${seller},'Synthetic maker','Bench Q25','RACE-12D','keyboard','{}','original','Concurrent SQL fixture',
        '{"line":1,"headings":["part"],"cells":["RACE-12D"]}')`;
    await tx`insert into public.supplier_inventory(catalogue_id,listing_id,quantity,condition,availability,currency,price_minor,
      published_at,published_verified_at,published_role_at,marketplace)
      select ${part},${listing},8,'new','in-stock','UGX',80000,now(),b.verified_at,r.assigned_at,
      '{"name":"Synthetic keyboard","declares_fit":false,"specifications":{}}' from public.supplier_business_profiles b
      join public.account_roles r on r.user_id=b.user_id where b.user_id=${seller}`;
  });

  function command(action, version, details = {}) {
    return { action, version, requestId, operationId: randomUUID(), confirmed: true, ...details };
  }
  function act(client, actor, input) {
    return client.begin(async tx => {
      await tx`set local role authenticated`;
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: actor, is_anonymous: false })},true)`;
      return tx`select public.manage_marketplace_quote(${tx.json(input)}) as id`;
    });
  }

  try {
    const draft = command("draft", 0, { listingId: listing, quantity: 2, fulfillment: "delivery" });
    const duplicate = await Promise.all([act(first, buyer, draft), act(second, buyer, draft)]);
    assert.equal(duplicate[0][0].id, duplicate[1][0].id);
    await act(first, buyer, command("send", 1));
    await act(first, seller, command("quote", 2, { quantity: 2, currency: "UGX", unitMinor: 85000,
      deliveryMinor: 5000, fulfillment: "delivery", availability: "in-stock", validDays: 2, note: "Synthetic localized delivery" }));
    const results = await Promise.allSettled([act(first, buyer, command("accept", 3)), act(second, buyer, command("accept", 3))]);
    assert.equal(results.filter(result => result.status === "fulfilled").length, 1);
    assert.equal(results.find(result => result.status === "rejected")?.reason.code, "23514");
    const [row] = await first`select (select count(*)::int from public.sourcing_quote_events
      where request_id=${requestId} and action='accept') accepted,
      (select count(*)::int from public.sourcing_quote_events where request_id=${requestId} and action='draft') drafts,
      (select quantity from public.supplier_inventory where catalogue_id=${part}) quantity,
      (select terms->>'totalMinor' from public.sourcing_quote_events where request_id=${requestId} and action='accept') total`;
    assert.deepEqual(row, { accepted: 1, drafts: 1, quantity: 8, total: "175000" });
    await first`update public.supplier_inventory set quantity=3 where catalogue_id=${part}`;
    async function acceptAnotherQuote(fulfillment = "delivery") {
      const id = randomUUID();
      await act(first, buyer, command("draft", 0, { requestId: id, listingId: listing, quantity: 2, fulfillment }));
      await act(first, buyer, command("send", 1, { requestId: id }));
      await act(first, seller, command("quote", 2, { requestId: id, quantity: 2, currency: "UGX", unitMinor: 85000,
        deliveryMinor: fulfillment === "delivery" ? 5000 : 0, fulfillment, availability: "in-stock", validDays: 2, note: "Synthetic fulfilment arrangements" }));
      await act(first, buyer, command("accept", 3, { requestId: id }));
      return id;
    }
    const secondRequest = await acceptAnotherQuote();
    const thirdRequest = await acceptAnotherQuote();
    const fourthRequest = await acceptAnotherQuote("collection");
    const staleRequest = await acceptAnotherQuote();
    const as = (client, actor, run) => client.begin(async tx => {
      await tx`set local role authenticated`;
      await tx`select set_config('request.jwt.claims',${JSON.stringify({ sub: actor, is_anonymous: false })},true)`;
      return run(tx);
    });
    const place = (client, actor, request, version = 3) => as(client, actor, async tx => {
      const [placed] = await tx`select public.place_market_order(${request},${version},${randomUUID()},true) id`;
      return placed.id;
    });
    const advance = (actor, order, version, action, operation = randomUUID()) => as(first, actor, tx =>
      tx`select public.advance_market_order(${order},${version},${operation},${action},true)`);
    await assert.rejects(place(first, buyer, requestId, 2), { code: "23514" });
    const race = await Promise.allSettled([place(first, buyer, requestId), place(second, buyer, secondRequest)]);
    assert.equal(race.filter(result => result.status === "fulfilled").length, 1);
    assert.equal(race.find(result => result.status === "rejected")?.reason.code, "23514");
    const winner = race[0].status === "fulfilled" ? 0 : 1;
    const requests = [requestId, secondRequest];
    const firstOrder = race[winner].value;
    assert.equal(await place(first, buyer, requests[winner]), firstOrder);
    await assert.rejects(place(first, seller, requests[1 - winner]), { code: "42501" });
    await assert.rejects(advance(buyer, firstOrder, 1, "confirm"), { code: "23514" });
    const [inventoryTotals] = await as(first, seller, tx =>
      tx`select public.read_inventory_reservations(array[${part}]::uuid[]) result`);
    assert.deepEqual(inventoryTotals.result[part], { reserved: 2, available: 1, fulfilled: 0 });
    const [hiddenInventory] = await as(first, buyer, tx =>
      tx`select public.read_inventory_reservations(array[${part}]::uuid[]) result`);
    assert.deepEqual(hiddenInventory.result, {});
    await assert.rejects(first`update public.supplier_inventory set quantity=1 where catalogue_id=${part}`, { code: "23514" });
    await first`update public.supplier_inventory set quantity=2 where catalogue_id=${part}`;
    const [publicStock] = await first`select public.get_marketplace_offer(${listing}) as listing`;
    assert.equal(publicStock.listing.availability, "out-of-stock");
    assert.equal(publicStock.listing.quantity, undefined);
    await first`update public.supplier_inventory set quantity=3 where catalogue_id=${part}`;
    const cancellation = randomUUID();
    await advance(buyer, firstOrder, 1, "cancel", cancellation);
    await advance(buyer, firstOrder, 1, "cancel", cancellation);
    const expiring = await place(first, buyer, requests[1 - winner]);
    await first`update public.market_orders set created_at=now()-interval '2 days', expires_at=now()-interval '1 day'
      where id=${expiring}`;
    await assert.rejects(advance(seller, expiring, 1, "confirm"), { code: "23514" });
    const [expired] = await as(first, buyer, tx =>
      tx`select public.read_market_orders(${expiring}) result`);
    assert.equal(expired.result[0].state, "expired");
    const rejected = await place(first, buyer, thirdRequest);
    await advance(seller, rejected, 1, "reject");
    const delivered = await place(first, buyer, fourthRequest);
    await advance(seller, delivered, 1, "confirm");
    await advance(seller, delivered, 2, "prepare");
    await assert.rejects(advance(seller, delivered, 3, "dispatch"), { code: "23514" });
    await advance(seller, delivered, 3, "ready");
    const handover = randomUUID();
    await advance(seller, delivered, 4, "collect", handover);
    await advance(seller, delivered, 4, "collect", handover);
    await assert.rejects(advance(seller, delivered, 5, "collect"), { code: "23514" });
    await assert.rejects(advance(seller, delivered, 5, "receive"), { code: "23514" });
    await advance(buyer, delivered, 5, "receive");
    await advance(buyer, delivered, 6, "complete");
    const [finalStock] = await first`select quantity, marketplace is not null published from public.supplier_inventory
      where catalogue_id=${part}`;
    assert.deepEqual(finalStock, { quantity: 1, published: true });
    await first`update public.supplier_business_profiles set verification_status='changes_requested' where user_id=${seller}`;
    await assert.rejects(place(first, buyer, staleRequest), { code: "23514", message: "The selected supplier is no longer eligible" });
  } finally {
    await first`delete from auth.users where id in (${buyer},${seller})`;
  }
}
