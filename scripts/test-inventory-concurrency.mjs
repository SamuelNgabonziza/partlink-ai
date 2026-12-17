import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

export async function testConcurrentInventoryEdits(first, second) {
  const owner = randomUUID();
  const id = randomUUID();
  await first`insert into auth.users (id) values (${owner})`;
  try {
    await first`insert into public.profiles (user_id,display_name) values (${owner},'Synthetic inventory test')`;
    await first`insert into public.supplier_business_profiles (user_id,business_name,business_email,country_code,locality,
      service_areas,device_categories,part_categories) values
      (${owner},'Synthetic inventory test','inventory@example.invalid','UG','Kampala',array['Kampala'],array['laptop'],array['keyboard'])`;
    await first`insert into public.catalogue_imports (id,owner_id,manufacturer,model,part_number,category,attributes,
      rights,source_label,original_row) values
      (${id},${owner},'Synthetic maker','Synthetic model','STOCK-1','keyboard','{}','synthetic','Local SQL test',
        '{"line":1,"headings":["id"],"cells":["STOCK-1"]}')`;

    const claims = JSON.stringify({ sub: owner, is_anonymous: false });
    const update = (client, quantity) => client.begin(async tx => {
      await tx`set local role authenticated`;
      await tx`select set_config('request.jwt.claims',${claims},true)`;
      return tx`select public.save_supplier_inventory(${id},0,
        '{"manufacturer":"Synthetic maker","model":"Synthetic model","partNumber":"STOCK-1","category":"keyboard","attributes":{}}',
        ${quantity},'new','in-stock','UGX',5000,true,false,false) as revision`;
    });
    const results = await Promise.allSettled([update(first, 7), update(second, 8)]);
    const valid = results.filter(r => r.status === "fulfilled");
    const rejected = results.filter(r => r.status === "rejected");
    assert.equal(valid.length, 1);
    assert.equal(valid[0].value[0].revision, 1);
    assert.equal(rejected.length, 1);
    assert.equal(rejected[0].reason.code, "40001");
    const [row] = await first`select revision,quantity from public.supplier_inventory where catalogue_id=${id}`;
    assert.equal(row.revision, 1);
    assert.equal(row.quantity, results[0].status === "fulfilled" ? 7 : 8);
  } finally {
    await first`delete from auth.users where id=${owner}`;
  }
}
