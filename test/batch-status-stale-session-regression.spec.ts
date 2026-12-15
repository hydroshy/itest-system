import 'reflect-metadata';
import * as assert from 'assert';
import { TestingAdapterController } from '../src/backend/plugins/testing.adapter.controller';

async function run() {
  const owner = { user: { username: 'alice' } };
  const now = Date.now();
  const oldStart = new Date(now - 600000);
  const sessions: any[] = [
    { id: 'old-stopped', batch_id: 'b1', created_by: 'ALICE', status: 'STOPPED', verdict: 'STOPPED', started_at: oldStart, finished_at: oldStart },
  ];
  const queries: string[] = [];
  const ds: any = {
    transaction: async (cb: any) => cb(ds),
    query: async (sql: string, params: any[] = []) => {
      queries.push(sql);
      if (/^(SAVEPOINT|RELEASE SAVEPOINT|ROLLBACK TO SAVEPOINT)/.test(sql)) return [];
      if (sql.includes('device_test_batch_sessions') && sql.includes('INSERT INTO')) {
        const s = { id: 'new-running', batch_id: params[0], status: 'RUNNING', verdict: 'PENDING', started_at: new Date(params[1] ?? Date.now()), created_by: params[2] ?? '', finished_at: null };
        sessions.push(s);
        return [s];
      }
      if (sql.includes('device_test_batch_sessions') && sql.includes('SET status') && sql.includes('WHERE batch_id')) {
        
        for (const s of sessions) {
          if (s.batch_id === params[0] && String(s.created_by).toLowerCase() === String(params?.[1] ?? '').toLowerCase() && s.status === 'RUNNING') s.status = 'STOPPED';
        }
        return [];
      }
      if (sql.includes('device_test_batch_sessions') && sql.includes("status = 'RUNNING' ORDER BY started_at DESC")) return [];
      if (sql.includes('device_test_batch_sessions') && sql.includes('ORDER BY started_at DESC')) {
        const username = String(params?.[1] ?? '').toLowerCase();
        return sessions.filter((s: any) => String(s.created_by).toLowerCase() === username)
          .sort((a: any, b: any) => new Date(b.started_at).getTime() - new Date(a.started_at).getTime())
          .slice(0, 1);
      }
      if (sql.includes('FROM system_schema.device_test_batches')) return [{ id: 'b1', batch_code: 'B1', created_by: 'alice', status: 'RUNNING', started_at: new Date(), flow_duration_seconds: 960 }];
      if (sql.includes('device_test_batch_items')) return [];
      return [];
    },
  };
  const controller = new TestingAdapterController({ getDataSourceForTable: () => ds } as any, {} as any);
  const started = await controller.startTestBatch('b1', { devices: [{ serialNumber: 'DUT-1', devEui: 'aabbccddeeff0011' }] }, owner);
  assert.strictEqual(started.success, true);
  assert.strictEqual(started.data.status, 'RUNNING');
  assert.strictEqual(started.data.sessionId, 'new-running');

  const status = await controller.getTestBatchStatus('b1', owner);
  assert.strictEqual(status.data.status, 'RUNNING', 'new start must report RUNNING, not stale STOPPED');
  assert.strictEqual(status.data.verdict, 'PENDING');
  assert.strictEqual(status.data.sessionId, 'new-running');

  let bobDenied = false;
  try { await controller.getTestBatchStatus('b1', { user: { username: 'bob' } }); }
  catch (e: any) { bobDenied = e.status === 404; }
  assert.ok(bobDenied, 'other user must not see alice session');
  assert.ok(queries.some((q: string) => q.includes("SET status = 'STOPPED'") && q.includes("status = 'RUNNING'")), 'prior RUNNING session must be closed');
  console.log('PASS: fresh RUNNING session; status/verdict RUNNING/PENDING; other user isolated');
}

run().catch(e => { console.error(e); process.exit(1); });
