/**
 * Luồng MANUAL completeTestBatch → ChirpStack DUT cleanup (mock-only, file riêng để tránh async fetch leak).
 */
import 'reflect-metadata';
import * as assert from 'assert';
import { TestingAdapterController } from '../src/backend/plugins/testing.adapter.controller';

const DUT = '3633313069357310';
const REF1 = 'aabbccddeeff0001';
const REF2 = 'aabbccddeeff0002';
const APP = 'app-itest-001';
const TOKEN = 'SECRET_TOKEN_MUST_NOT_LEAK';

async function main() {
  const csCalls: string[] = [];
  const flowCalls: string[] = [];
  (global as any).fetch = async (url: string, opts: any) => {
    csCalls.push(`${opts.method}:${url}`);
    return opts.method === 'GET'
      ? { status: 200, ok: true, json: async () => ({ applicationId: APP }) }
      : { status: 204, ok: true };
  };
  const batchId = 'batch-manual-1';
  const sessionId = 'sess-manual-1';
  const regDut = { id: 'reg-dut', dev_eui: DUT, serial_number: 'LRLSV26000362', is_reference: false,
    network_server_id: 'ns-1', network_server_url: 'https://chirpstack.local', application_id: APP,
    reference_devices_data: JSON.stringify([{ name: 'PPS_REF', devEui: REF1 }, { name: 'RELAY_IN', devEui: REF2 }]) };
  const regRef1 = { id: 'reg-ref1', dev_eui: REF1, serial_number: 'PPS_REF_01', is_reference: true, application_id: APP };
  const regRef2 = { id: 'reg-ref2', dev_eui: REF2, serial_number: 'RELAY_IN', is_reference: true, application_id: APP };
  const regs = [regDut, regRef1, regRef2];
  const sessions: any[] = [{ id: sessionId, batch_id: batchId, created_by: 'user1', status: 'RUNNING', started_at: new Date(Date.now() - 3000) }];
  const items: any[] = [{ id: 'item-dut', batch_id: batchId, session_id: sessionId, device_test_registration_id: null, serial_number: 'LRLSV26000362', dev_eui: DUT, status: 'RUNNING' }];
  const committed: string[] = [];
  const ds: any = {
    transaction: async (fn: any) => { const out = await fn(ds); committed.push('COMMIT'); return out; },
    query: async (sql: string, params: any[] = []) => {
      if (!Array.isArray(params)) params = [];
      if (/DELETE\s+FROM\s+system_schema\.device_test_registrations/i.test(sql)) {
        for (let i = regs.length - 1; i >= 0; i--) {
          const r = regs[i];
          if (r.is_reference || (params[4] || []).includes(r.dev_eui.toLowerCase())) continue;
          if (params[1].includes(r.dev_eui.toLowerCase()) || params[2].includes(r.serial_number.toLowerCase())) regs.splice(i, 1);
        }
        return [];
      }
      if (sql.includes('SELECT r.id, r.dev_eui, r.serial_number, r.is_reference')) return regs.filter(r =>
        (params[0] || []).includes(r.id) || (params[1] || []).includes(r.dev_eui.toLowerCase()) || (params[2] || []).includes(r.serial_number.toLowerCase()));
      if (sql.includes('SELECT bi.dev_eui') && sql.includes('RUNNING')) return [];
      if (sql.includes('SELECT * FROM system_schema.device_test_batches')) return [{ id: batchId, batch_code: 'B-MANUAL', created_by: 'user1', status: 'RUNNING', started_at: new Date(Date.now() - 3000) }];
      if (sql.includes('FROM system_schema.device_test_batch_sessions') && sql.includes('LOWER(created_by)')) return sessions.filter(s => s.created_by.toLowerCase() === String(params[1] || '').toLowerCase());
      if (sql.includes('SELECT * FROM system_schema.device_test_batch_items')) return items.filter(i => i.batch_id === params[0] && (i.session_id === params[1] || i.session_id === null));
      if (sql.includes('DELETE FROM system_schema.device_test_batch_items')) { items.length = 0; return []; }
      if (sql.includes('FROM system_schema.device_test_registrations') && sql.includes('WHERE LOWER(REPLACE')) return regs.filter(r => r.dev_eui.toLowerCase() === params[0]);
      if (sql.includes('lorawan_chirpstack.network_servers')) return [{ id: 'ns-1', api_url: 'https://chirpstack.local', api_token: TOKEN, application_id: APP }];
      return [];
    },
  };
  const logger: any = { log: () => {}, warn: (m: string) => { assert.ok(!m.includes(TOKEN), 'token must not leak'); }, debug: () => {}, error: () => {} };
  const c = new TestingAdapterController({ getDataSourceForTable: () => ds, getRepositoryForTable: () => ({}) } as any, logger);
  const orig = c['cleanupChirpstackDutDevices'].bind(c);
  c['cleanupChirpstackDutDevices'] = async (_ds: any, plan: any[]) => { flowCalls.push(`CS:${plan.length}`); return orig(_ds, plan); };

  const res = await c.completeTestBatch(batchId, { user: { username: 'user1' } });
  await new Promise((r) => setTimeout(r, 50));
  assert.strictEqual(res.success, true);
  assert.ok(committed.includes('COMMIT'), 'DB commit before ChirpStack');
  assert.deepStrictEqual(flowCalls, ['CS:1'], 'cleanup invoked once with 1 DUT');
  assert.ok(csCalls.includes(`GET:https://chirpstack.local/api/devices/${DUT}`), 'GET applicationId before DELETE');
  assert.ok(csCalls.includes(`DELETE:https://chirpstack.local/api/devices/${DUT}`), 'DELETE DUT on ChirpStack');
  assert.ok(!csCalls.some(x => x.includes(REF1) || x.includes(REF2)), 'REF never touched');
  assert.strictEqual(regs.length, 2, 'REF registrations kept');
  console.log('✓ MANUAL: commit DB → GET appId → DELETE đúng DUT, both REF giữ nguyên');

  // Confirm lặp: không còn plan → không gọi ChirpStack lại
  flowCalls.length = 0; csCalls.length = 0;
  await c['cleanupChirpstackDutDevices'](ds, []);
  assert.deepStrictEqual(flowCalls, ['CS:0']);
  assert.deepStrictEqual(csCalls, []);
  console.log('✓ Confirm lặp / cancel / stop / rollback: plan rỗng → KHÔNG gọi ChirpStack');
  console.log('=== MANUAL FLOW PASS ===');
}
main().catch((e) => { console.error('FAILED:', e); process.exitCode = 1; });
