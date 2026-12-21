import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { createRequire } from "node:module";

// Use the isolated loopback PostgreSQL instance from the repository's SQL verification harness.
// The HTTP fixture only adapts the Supabase transport. Authorization executes in real PostgreSQL.
export async function startSourcingDatabase(users, roles, suppliers) {
  const root = new URL("../../", import.meta.url);
  const runtime = new URL("artifacts/phase5b/runtime/", root);
  const postgres = createRequire(runtime)("postgres");
  const environment = { host: "127.0.0.1", port: 55432, user: "postgres", max: 2,
    password: (await readFile(new URL("pg-test-password", runtime), "utf8")).trim(), onnotice: () => {} };
  const admin = postgres({ ...environment, database: "postgres" });
  const name = "partlink_sourcing_browser_" + randomUUID().replaceAll("-", "");
  await admin`create database ${admin(name)}`;
  const db = postgres({ ...environment, database: name });
  async function close() {
    await db.end();
    try { await admin`drop database ${admin(name)}`; } finally { await admin.end(); }
  }
  try {
    await db.unsafe(`create schema auth; create table auth.users(id uuid primary key);
      grant usage on schema auth to anon, authenticated, service_role;
      create function auth.uid() returns uuid language sql as $$ select (nullif(current_setting('request.jwt.claims',true),'')::jsonb->>'sub')::uuid $$;
      create function auth.jwt() returns jsonb language sql as $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;`).simple();
    await db.unsafe(await readFile(new URL("tests/fixtures/storage-bootstrap.sql", root), "utf8")).simple();
    const migrations = new URL("supabase/migrations/", root);
    for (const migration of (await readdir(migrations)).filter(file => file.endsWith(".sql")).sort()) {
      await db.unsafe(await readFile(new URL(migration, migrations), "utf8")).simple();
    }
    for (const user of users) {
      await db`insert into auth.users (id) values (${user.id})`;
      await db`insert into public.profiles (user_id, display_name) values (${user.id}, 'Synthetic browser fixture')`;
      for (const role of roles.get(user.id) ?? []) await db`insert into public.account_roles (user_id, role) values (${user.id}, ${role})`;
      if (suppliers.has(user.id)) await db`insert into public.supplier_profiles (user_id, trading_name) values (${user.id}, ${suppliers.get(user.id)})`;
    }
    if (process.env.PARTLINK_MARKETPLACE_DB_TEST === "1") {
      const owner = users.find(user => user.email === "supplier-marketplace@example.invalid");
      await db`insert into public.supplier_business_profiles
        (user_id,business_name,business_email,country_code,locality,service_areas,device_categories,part_categories)
        values (${owner.id},'Synthetic Marketplace Business','marketplace-private@example.invalid','UG','Kampala',
          '{Private service area}','{laptop}','{keyboard}')`;
      await db`update public.supplier_business_profiles set verification_status='verified' where user_id=${owner.id}`;
    }
  } catch (error) { await close(); throw error; }

  const businessFields = ["business_name", "business_email", "business_phone", "country_code", "locality",
    "service_areas", "device_categories", "part_categories"];
  const paths = ["rpc/read_market_orders", "rpc/place_market_order", "rpc/advance_market_order", "rpc/read_inventory_reservations", "rpc/read_marketplace_quotes", "rpc/manage_marketplace_quote", "rpc/marketplace_quote_enabled", "supplier_inventory", "rpc/find_marketplace_offers", "rpc/get_marketplace_offer", "rpc/get_marketplace_supplier", "rpc/save_supplier_marketplace_inventory", "supplier_inventory_rows", "rpc/list_supplier_inventory", "rpc/save_supplier_inventory", "rpc/list_public_supplier_offers", "supplier_business_profiles", "catalogue_imports", "sourcing_requests", "sourcing_participants", "supplier_offers", "rpc/manage_sourcing"];
  return { close, accepts: path => paths.includes(path), async serve(path, user, method, body, query) {
    if (path === "rpc/marketplace_quote_enabled" && method === "POST") {
      const [row] = await db.begin(async tx => {
        await tx`set local role anon`;
        return tx`select public.marketplace_quote_enabled(${body.p_listing}::uuid) as result`;
      });
      return { status: 200, body: row.result };
    }
    if (path === "rpc/list_public_supplier_offers" && method === "POST") {
      const rows = await db.begin(async tx => {
        await tx`set local role anon`;
        return tx`select * from public.list_public_supplier_offers(${body.p_after ?? null}::uuid)`;
      });
      return { status: 200, body: rows.map(row => ({ ...row, price_minor: Number(row.price_minor) })) };
    }
    if (method === "POST" && ["rpc/find_marketplace_offers", "rpc/get_marketplace_offer", "rpc/get_marketplace_supplier"].includes(path)) {
      const result = await db.begin(async tx => {
        await tx`set local role anon`;
        const [row] = path === "rpc/find_marketplace_offers"
          ? await tx`select public.find_marketplace_offers(${tx.json(body.p_filters)}) as result`
          : path === "rpc/get_marketplace_offer" ? await tx`select public.get_marketplace_offer(${body.p_listing}::uuid) as result`
            : await tx`select public.get_marketplace_supplier(${body.p_supplier}::uuid) as result`;
        return row.result;
      });
      return { status: 200, body: result };
    }
    if (!user) return { status: 401, body: { code: "42501", message: "An account is required" } };
    try {
      return await db.begin(async tx => {
        await tx`set local role authenticated`;
        await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user.id, is_anonymous: false })}, true)`;
        if (path === "rpc/read_market_orders" && method === "POST") {
          const [row] = await tx`select public.read_market_orders(${body.p_order ?? null}::uuid,${body.p_request ?? null}::uuid) as result`;
          return { status: 200, body: row.result };
        }
        if (path === "rpc/place_market_order" && method === "POST") {
          const [row] = await tx`select public.place_market_order(${body.p_request}::uuid,${body.p_quote_version}::integer,
            ${body.p_operation}::uuid,${body.p_confirm}) as result`;
          return { status: 200, body: row.result };
        }
        if (path === "rpc/advance_market_order" && method === "POST") {
          const [row] = await tx`select public.advance_market_order(${body.p_order}::uuid,${body.p_version}::integer,
            ${body.p_operation}::uuid,${body.p_action},${body.p_confirm},${body.p_note ?? null}) as result`;
          return { status: 200, body: row.result };
        }
        if (path === "rpc/read_inventory_reservations" && method === "POST") {
          const [row] = await tx`select public.read_inventory_reservations(${body.p_stock}::uuid[]) as result`;
          return { status: 200, body: row.result };
        }
        if (path === "rpc/read_marketplace_quotes" && method === "POST") {
          const [row] = await tx`select public.read_marketplace_quotes(${body.p_request ?? null}::uuid) as result`;
          return { status: 200, body: row.result };
        }
        if (path === "rpc/manage_marketplace_quote" && method === "POST") {
          const [row] = await tx`select public.manage_marketplace_quote(${tx.json(body.command)}) as result`;
          return { status: 200, body: row.result };
        }
        if (path === "supplier_business_profiles" && method === "PATCH") {
          const rows = await tx`update public.supplier_business_profiles set accepts_marketplace_quotes=${body.accepts_marketplace_quotes}
            where user_id=${query.get("user_id")?.slice(3)}::uuid and verification_status='verified' returning user_id`;
          return { status: 200, body: rows[0] ?? null };
        }
        if (path === "rpc/list_supplier_inventory" && method === "POST") {
          const [row] = await tx`select public.list_supplier_inventory(${body.p_search}, ${body.p_filter}, ${body.p_page}::integer) as result`;
          return { status: 200, body: row.result };
        }
        if (path === "rpc/save_supplier_marketplace_inventory" && method === "POST") {
          const [row] = await tx`select public.save_supplier_marketplace_inventory(${body.p_id}::uuid, ${body.p_revision}::integer,
            ${tx.json(body.p_part)}, ${body.p_quantity}::integer, ${body.p_condition}, ${body.p_availability},
            ${body.p_currency}, ${body.p_price_minor}::bigint, ${body.p_reviewed}, ${body.p_publish}, ${body.p_publish_authorized},
            ${body.p_name}, ${body.p_supplier_declares_fit}, ${body.p_publish_details}) as result`;
          return { status: 200, body: row.result };
        }
        if (path === "rpc/save_supplier_inventory" && method === "POST") {
          const [row] = await tx`select public.save_supplier_inventory(${body.p_id}::uuid, ${body.p_revision}::integer,
            ${tx.json(body.p_part)}, ${body.p_quantity}::integer, ${body.p_condition}, ${body.p_availability},
            ${body.p_currency}, ${body.p_price_minor}::bigint, ${body.p_reviewed}, ${body.p_publish}, ${body.p_publish_authorized}) as result`;
          return { status: 200, body: row.result };
        }
        if (path === "rpc/manage_sourcing" && method === "POST") {
          const [row] = await tx`select public.manage_sourcing(${tx.json(body.command)}) as result`;
          return { status: 200, body: row.result };
        }
        if (path === "catalogue_imports" && method === "POST" && Array.isArray(body)) {
          for (const row of body) await tx`insert into public.catalogue_imports
            (manufacturer,model,part_number,category,attributes,price,currency,availability,source_reference,source_label,rights,original_row)
            values (${row.manufacturer},${row.model},${row.part_number},${row.category},${tx.json(row.attributes)},${row.price},${row.currency},
              ${row.availability},${row.source_reference},${row.source_label},${row.rights},${tx.json(row.original_row)})`;
          return { status: 201, body: {} };
        }
        if (path === "supplier_business_profiles" && method === "POST") {
          if (!body || Array.isArray(body) || Object.keys(body).length !== businessFields.length ||
              businessFields.some(field => !Object.hasOwn(body, field)) || query.get("on_conflict") !== "user_id") {
            return { status: 400, body: { code: "invalid_body", message: "Invalid supplier profile fixture request" } };
          }
          await tx`insert into public.supplier_business_profiles
            (business_name, business_email, business_phone, country_code, locality, service_areas, device_categories, part_categories)
            values (${body.business_name}, ${body.business_email}, ${body.business_phone}, ${body.country_code}, ${body.locality},
              ${body.service_areas}::text[], ${body.device_categories}::text[], ${body.part_categories}::text[])
            on conflict (user_id) do update set business_name = excluded.business_name,
              business_email = excluded.business_email, business_phone = excluded.business_phone,
              country_code = excluded.country_code, locality = excluded.locality, service_areas = excluded.service_areas,
              device_categories = excluded.device_categories, part_categories = excluded.part_categories`;
          return { status: 201, body: {} };
        }
        if (method !== "GET" || path.startsWith("rpc/")) return { status: 405, body: { code: "42501", message: "Method unavailable" } };
        const exact = (field) => query.get(field)?.startsWith("eq.") ? query.get(field).slice(3) : null;
        let rows;
        if (path === "supplier_inventory") rows = await tx`select marketplace from public.supplier_inventory
          where catalogue_id = ${exact("catalogue_id")}::uuid`;
        if (path === "supplier_inventory_rows") rows = await tx`select * from public.supplier_inventory_rows
          where id = ${exact("id")}::uuid and owner_id = ${exact("owner_id")}::uuid`;
        if (path === "supplier_business_profiles") rows = await tx`select * from public.supplier_business_profiles
          where (${exact("user_id")}::uuid is null or user_id = ${exact("user_id")}::uuid)`;
        if (path === "sourcing_requests") {
          const ids = query.get("id")?.match(/^in\.\(([a-f0-9,-]+)\)$/i)?.[1]?.split(",") ?? null;
          rows = await tx`select * from public.sourcing_requests where collaboration
            and (${exact("id")}::uuid is null or id = ${exact("id")}::uuid)
            and (${ids === null} or id = any(${ids ?? []}::uuid[]))
            and (${exact("owner_id")}::uuid is null or owner_id = ${exact("owner_id")}::uuid)
            and (${exact("status")}::text is null or status = ${exact("status")}::text) order by updated_at desc limit 60`;
        }
        if (path === "sourcing_participants") rows = await tx`select supplier_id from public.sourcing_participants where request_id = ${exact("request_id")}::uuid`;
        if (path === "supplier_offers") rows = await tx`select *, updated_at::text as wire_version from public.supplier_offers
          where (${exact("request_id")}::uuid is null or request_id = ${exact("request_id")}::uuid)
            and (${exact("owner_id")}::uuid is null or owner_id = ${exact("owner_id")}::uuid)
            and (${exact("response")}::text is null or response = ${exact("response")}::text)
          order by updated_at desc limit 60`;
        if (path === "catalogue_imports") {
          const after = query.get("id")?.startsWith("gt.") ? query.get("id").slice(3) : null;
          rows = await tx`select * from public.catalogue_imports where owner_id = ${exact("owner_id")}::uuid
            and (${exact("id")}::uuid is null or id = ${exact("id")}::uuid) and (${after}::uuid is null or id > ${after}::uuid) order by id limit 101`;
        }
        const selection = (query.get("select") || "*").split(",");
        return { status: 200, body: rows.map(row => {
          if (path === "sourcing_requests" && row.budget_minor !== null) row.budget_minor = Number(row.budget_minor);
          if (path === "supplier_inventory_rows" && row.price_minor !== null) row.price_minor = Number(row.price_minor);
          if (path === "supplier_offers") {
            row.updated_at = row.wire_version;
            delete row.wire_version;
            row.unit_price_minor = Number(row.unit_price_minor);
            row.transport_minor = Number(row.transport_minor);
          }
          return selection.includes("*") ? { ...row } : Object.fromEntries(selection.map(field => [field, row[field]]));
        }) };
      });
    } catch (error) {
      return { status: error.code === "42501" ? 403 : error.code === "23505" ? 409 : error.code ? 400 : 500,
        body: { code: error.code || "fixture_error", message: "Controlled sourcing database response" } };
    }
  } };
}
