import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

// Both clients connect to the same disposable database, each with one connection.
export async function testConcurrentWorkspaceEdits(first, second) {
  const owner = crypto.randomUUID();
  const winningOperation = crypto.randomUUID();
  const claims = JSON.stringify({ sub: owner, is_anonymous: false });

  function asOwner(client, action) {
    return client.begin(async tx => {
      await tx`set local role authenticated`;
      await tx`set local statement_timeout = '15s'`;
      await tx`select set_config('request.jwt.claims', ${claims}, true)`;
      return action(tx);
    });
  }

  async function save(tx, base, operation, edit) {
    const [row] = await tx`select public.sync_workspace_record(
      ${owner}, 'repair', 'race', ${base}, ${operation}, ${tx.json({ version: 1, edit })}
    ) as result`;
    return row.result;
  }

  const visibleRow = tx => tx`select pg_backend_pid() as pid, revision, payload, last_operation
    from public.workspace_records where kind = 'repair' and record_id = 'race'`;

  await first.begin(async tx => {
    await tx`insert into auth.users (id) values (${owner})`;
    await tx`insert into public.profiles (user_id, display_name) values (${owner}, 'Synthetic concurrency test')`;
  });
  try {
    assert.equal((await asOwner(first, tx => save(tx, 0, crypto.randomUUID(), "original"))).status, "saved");
    await asOwner(second, async contender => {
      const [original] = await visibleRow(contender);
      assert.equal(original.revision, 1);
      let pendingEdit;
      const accepted = await asOwner(first, async writer => {
        const [current] = await visibleRow(writer);
        assert.notEqual(current.pid, original.pid);
        assert.equal(current.revision, original.revision);
        const result = await save(writer, current.revision, winningOperation, "first");
        assert.equal(result.status, "saved");
        assert.equal(result.record.revision, 2);

        // Hold the winning change uncommitted until PostgreSQL reports that
        // the second backend is blocked on this exact transaction.
        pendingEdit = save(contender, original.revision, crypto.randomUUID(), "second");
        const finished = pendingEdit.then(() => true, () => true);
        const deadline = performance.now() + 5000;
        do {
          const [state] = await writer`select pg_backend_pid() = any(pg_blocking_pids(${original.pid})) as blocked`;
          if (state.blocked) return result;
          if (await Promise.race([finished, delay(10, false)])) {
            await pendingEdit;
            throw new Error("Second edit completed before commit");
          }
        } while (performance.now() < deadline);
        throw new Error("Second session did not block on the writer");
      });
      assert.deepEqual(await pendingEdit, { status: "conflict", record: accepted.record });
      const [stored] = await visibleRow(contender);
      assert.equal(stored.revision, 2);
      assert.equal(stored.last_operation, winningOperation);
      assert.deepEqual(stored.payload, { version: 1, edit: "first" });
    });
  } finally {
    await first`delete from auth.users where id = ${owner}`;
  }
}
