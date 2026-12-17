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
  } finally {
    await first`delete from auth.users where id in (${buyer},${seller})`;
  }
}
