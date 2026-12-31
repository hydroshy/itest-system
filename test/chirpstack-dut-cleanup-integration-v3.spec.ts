/**
 * Integration mock v3: getTestBatchStatus auto-complete → confirm lặp → rollback → REF overlap.
 * Khẳng định thứ tự COMMIT → GET → DELETE và số lần gọi. KHÔNG đụng server/DB thật.
 */
import 'reflect-metadata';
import * as assert from 'assert';
import { TestingAdapterController } from '../src/backend/plugins/testing.adapter.controller';
import { makeCleanupMock } from './chirpstack-cleanup-mock';

const DUT = '3633313069357310';
const REF1 = 'aabbccddeeff0001';
const REF2 = 'aabbccddeeff0002';
const APP = 'app-itest-001';
const TOKEN = 'SECRET_TOKEN_MUST_NOT_LEAK';
const BATCH = 'batch-auto-1';
const SESS = 'sess-auto-1';

function ctrl(ds: any) {
  const logger: any = { log: () => {}, warn: (m: string) => { assert.ok(!m.includes(TOKEN), 'token leak'); }, debug: () => {}, error: () => {} };
  return new TestingAdapterController({ getDataSourceForTable: () => ds, getRepositoryForTable: () => ({}) } as any, logger);
}

async function main() {
  console.log('=== INTEGRATION v3: getTestBatchStatus auto-complete + commit ordering ===');
  const regDut = { id: 'reg-dut', dev_eui: DUT, serial_number: 'LRLSV26000362', is_reference: false,
    network_server_id: 'ns-1', network_server_url: 'https://chirpstack.local', application_id: APP,
    reference_devices_data: JSON.stringify([{ name: 'PPS_REF', devEui: REF1 }]) };
  const regRef1 = { id: 'reg-ref1', dev_eui: REF1, serial_number: 'PPS_REF_01', is_reference: true, application_id: APP };
  const regRef2 = { id: 'reg-ref2', dev_eui: REF2, serial_number: 'AUX_REF', is_reference: true, application_id: APP };
  const item = { id: 'item-1', batch_id: BATCH, session_id: SESS, device_test_registration_id: null,
    serial_number: 'LRLSV26000362', dev_eui: DUT, status: 'RUNNING', session_status: 'COMPLETED', reference_dev_eui: REF1 };
  const session = { id: SESS, batch_id: BATCH, created_by: 'user1', status: 'RUNNING', started_at: new Date(Date.now() - 100000) };

  const m = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [{ ...regDut }, { ...regRef1 }, { ...regRef2 }],
    items: [item], sessions: [session], globalRefRegs: [regRef1, regRef2] });
  (global as any).fetch = async (url: string, opts: any) => {
    m.csCalls.push(`${opts.method}:${url}`);
    return opts.method === 'GET'
      ? { status: 200, ok: true, json: async () => ({ applicationId: APP }) }
      : { status: 204, ok: true };
  };
  const c = ctrl(m.ds);
  let csPlanCalls = 0;
  const orig = c['cleanupChirpstackDutDevices'].bind(c);
  c['cleanupChirpstackDutDevices'] = async (_ds: any, plan: any[]) => { csPlanCalls++; return orig(_ds, plan); };

  const res = await c.getTestBatchStatus(BATCH, { user: { username: 'user1' } });
  await new Promise((r) => setTimeout(r, 50));
  assert.strictEqual(res.success, true);
  assert.strictEqual(res.data.status, 'COMPLETED');
  assert.strictEqual(csPlanCalls, 1, 'cleanup invoked exactly once on auto-complete');
  const commitIdx = m.order.indexOf('COMMIT');
  const activeIdx = m.order.indexOf('CS_ACTIVE_SERVER');
  const getIdx = m.csCalls.findIndex(x => x.startsWith('GET:'));
  const delIdx = m.csCalls.findIndex(x => x.startsWith('DELETE:'));
  assert.ok(commitIdx >= 0 && activeIdx > commitIdx && getIdx === 0 && delIdx === 1,
    `order COMMIT -> CS_ACTIVE_SERVER -> GET -> DELETE: ${JSON.stringify({ order: m.order, csCalls: m.csCalls })}`);
  assert.strictEqual(m.csCalls.length, 2, 'exactly 1 GET + 1 DELETE');
  assert.strictEqual(m.csCalls[getIdx], `GET:https://chirpstack.local/api/devices/${DUT}`);
  assert.strictEqual(m.csCalls[delIdx], `DELETE:https://chirpstack.local/api/devices/${DUT}`);
  console.log('✓ AUTO getTestBatchStatus: COMMIT → CS_ACTIVE_SERVER → GET appId → DELETE DUT, đúng 1 GET + 1 DELETE');

  // Confirm lặp: gọi lại getTestBatchStatus → 0 lần gọi ChirpStack
  m.order.length = 0; m.csCalls.length = 0; csPlanCalls = 0;
  await c.getTestBatchStatus(BATCH, { user: { username: 'user1' } });
  await new Promise((r) => setTimeout(r, 50));
  assert.strictEqual(csPlanCalls, 0);
  assert.strictEqual(m.csCalls.length, 0);
  console.log('✓ Confirm lặp (getTestBatchStatus lại): 0 lần gọi ChirpStack');

  // Rollback transaction → 0 lần gọi ChirpStack
  const mR = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [{ ...regDut }, { ...regRef1 }],
    items: [{ ...item }], sessions: [{ ...session }], rollback: true });
  const cR = ctrl(mR.ds);
  let csPlanR = 0;
  const origR = cR['cleanupChirpstackDutDevices'].bind(cR);
  cR['cleanupChirpstackDutDevices'] = async (_ds: any, plan: any[]) => { csPlanR++; return origR(_ds, plan); };
  await cR.completeTestBatch(BATCH, { user: { username: 'user1' } }).catch(() => null);
  await new Promise((r) => setTimeout(r, 50));
  assert.ok(mR.order.includes('ROLLBACK'));
  assert.strictEqual(csPlanR, 0);
  assert.strictEqual(mR.csCalls.length, 0);
  console.log('✓ Transaction rollback → 0 lần gọi ChirpStack');

  // Manual completeTestBatch → ordering + số lần gọi
  const mM = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [{ ...regDut }, { ...regRef1 }],
    items: [{ ...item }], sessions: [{ ...session }] });
  (global as any).fetch = async (url: string, opts: any) => {
    mM.csCalls.push(`${opts.method}:${url}`);
    return opts.method === 'GET'
      ? { status: 200, ok: true, json: async () => ({ applicationId: APP }) }
      : { status: 204, ok: true };
  };
  const cM = ctrl(mM.ds);
  let csPlanM = 0;
  const origM = cM['cleanupChirpstackDutDevices'].bind(cM);
  cM['cleanupChirpstackDutDevices'] = async (_ds: any, plan: any[]) => { csPlanM++; return origM(_ds, plan); };
  const resM = await cM.completeTestBatch(BATCH, { user: { username: 'user1' } });
  await new Promise((r) => setTimeout(r, 50));
  assert.strictEqual(resM.success, true);
  assert.strictEqual(csPlanM, 1);
  assert.ok(mM.order.indexOf('COMMIT') >= 0 && mM.order.indexOf('CS_ACTIVE_SERVER') > mM.order.indexOf('COMMIT'));
  assert.strictEqual(mM.csCalls.length, 2);
  console.log('✓ MANUAL completeTestBatch: COMMIT → GET → DELETE, đúng 1 GET + 1 DELETE');
  console.log('=== ALL INTEGRATION v3 PASSED ===');
}
main().catch((e) => { console.error('FAILED:', e); process.exitCode = 1; });
