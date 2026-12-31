/**
 * ChirpStack DUT cleanup guards v3 (mock-only, fail-closed, EUI-only, session-based).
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
const BATCH = 'batch-g';
const SESS = 'sess-g';

function newController(ds: any) {
  const logger: any = { log: () => {}, warn: (m: string) => { assert.ok(!m.includes(TOKEN), 'token leak'); }, debug: () => {}, error: () => {} };
  return new TestingAdapterController({ getDataSourceForTable: () => ds, getRepositoryForTable: () => ({}) } as any, logger);
}

async function main() {
  console.log('=== CHIRPSTACK DUT CLEANUP GUARDS v3 ===');
  const regDut = { id: 'reg-dut', dev_eui: DUT, serial_number: 'LRLSV26000362', is_reference: false,
    network_server_id: 'ns-1', network_server_url: 'https://chirpstack.local', application_id: APP };
  const regRef1 = { id: 'reg-ref1', dev_eui: REF1, serial_number: 'PPS_REF_01', is_reference: true, application_id: APP };
  const regRef2 = { id: 'reg-ref2', dev_eui: REF2, serial_number: 'AUX_REF', is_reference: true, application_id: APP };
  const item = { id: 'item-1', batch_id: BATCH, session_id: SESS, device_test_registration_id: null,
    dev_eui: DUT, serial_number: 'LRLSV26000362', status: 'RUNNING', session_status: 'COMPLETED' };

  // 1. registration_id=NULL → JOIN DevEUI duy nhất; REF giữ nguyên local SQL
  {
    const m = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [{ ...regDut }, { ...regRef1 }, { ...regRef2 }], items: [item] });
    const plan = await newController(m.ds)['cleanupCompletedDeviceRegistrations'](m.ds, BATCH, { id: BATCH }, [item], 'user1');
    assert.strictEqual(plan.length, 1);
    assert.strictEqual(plan[0].devEui, DUT);
    assert.strictEqual(plan[0].applicationId, APP);
    assert.strictEqual(m.order.includes('LOCAL_DELETE'), true);
    console.log('✓ registration_id=NULL → JOIN DevEUI duy nhất, lấy network/application, REF giữ nguyên');
  }

  // 2. Fail-closed: lỗi query guard → KHÔNG xóa local, plan=[]
  for (const frag of ['SELECT r.id, r.dev_eui', 'reference_devices_data\n        FROM system_schema.device_test_batch_items', 'SELECT reference_devices FROM system_schema.device_test_batches', "s.status = 'RUNNING'", 'DELETE FROM system_schema.device_test_registrations']) {
    const m = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [{ ...regDut }, { ...regRef1 }], items: [item], failOn: [frag] });
    const plan = await newController(m.ds)['cleanupCompletedDeviceRegistrations'](m.ds, BATCH, { id: BATCH }, [item], 'user1');
    assert.deepStrictEqual(plan, [], `fail-closed on ${frag}`);
    assert.strictEqual(m.order.includes('LOCAL_DELETE'), false, `no local delete on ${frag}`);
  }
  console.log('✓ Fail-closed: mọi query guard lỗi → plan=[] + KHÔNG xóa local');

  // 3. Session RUNNING CÙNG batch (s.id <> $1) → chặn cả local lẫn remote
  {
    const sameBatchSessionItem = { ...item, id: 'item-other-sess', session_id: 'sess-other-running', session_status: 'RUNNING' };
    const m = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [{ ...regDut }, { ...regRef1 }], items: [item, sameBatchSessionItem] });
    const plan = await newController(m.ds)['cleanupCompletedDeviceRegistrations'](m.ds, BATCH, { id: BATCH }, [item], 'user1');
    assert.deepStrictEqual(plan, [], 'session RUNNING cùng batch phải chặn');
    assert.strictEqual(m.order.includes('LOCAL_DELETE'), false);
    console.log('✓ Session RUNNING cùng batch → chặn cả local lẫn remote (không dựa b.status)');
  }

  // 4. EUI DUT trùng REF phụ của session khác / REF trong batch.reference_devices → chặn
  {
    const m = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [{ ...regDut }, { ...regRef1 }], items: [item],
      globalRefRows: [{ reference_dev_eui: DUT, reference_devices_data: null }] });
    const plan = await newController(m.ds)['cleanupCompletedDeviceRegistrations'](m.ds, BATCH, { id: BATCH }, [item], 'user1');
    assert.deepStrictEqual(plan, [], 'DUT là REF phụ của item khác → chặn');
    assert.strictEqual(m.order.includes('LOCAL_DELETE'), false);
    console.log('✓ EUI DUT trùng REF phụ item khác → chặn cả local lẫn remote');
  }
  {
    const m = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [{ ...regDut }, { ...regRef1 }], items: [item],
      globalRefBatchRows: [{ reference_devices: [{ devEui: DUT }, { devEui: REF1 }] }] });
    const plan = await newController(m.ds)['cleanupCompletedDeviceRegistrations'](m.ds, BATCH, { id: BATCH }, [item], 'user1');
    assert.deepStrictEqual(plan, [], 'DUT nằm trong batch.reference_devices → chặn');
    assert.strictEqual(m.order.includes('LOCAL_DELETE'), false);
    const ownItem = { ...item, reference_dev_eui: DUT };
    const own = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [{ ...regDut }, { ...regRef1 }], items: [ownItem] });
    const planOwn = await newController(own.ds)['cleanupCompletedDeviceRegistrations'](own.ds, BATCH, { id: BATCH }, [ownItem], 'user1');
    assert.deepStrictEqual(planOwn, [], 'REF của chính session này → chặn');
    console.log('✓ REF từ device_test_batches.reference_devices và từ chính session → chặn');
  }

  // 5. Registration trùng EUI / chỉ khớp serial khác EUI → KHÔNG xóa
  {
    const dup = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [{ ...regDut }, { ...regDut, id: 'reg-dut-2' }, { ...regRef1 }], items: [item] });
    const p1 = await newController(dup.ds)['cleanupCompletedDeviceRegistrations'](dup.ds, BATCH, { id: BATCH }, [item], 'user1');
    assert.deepStrictEqual(p1, [], 'duplicate EUI registration → skip');
    assert.strictEqual(dup.order.includes('LOCAL_DELETE'), false);
    const wrong = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [{ ...regDut, dev_eui: '1111222233334444' }, { ...regRef1 }], items: [item] });
    const p2 = await newController(wrong.ds)['cleanupCompletedDeviceRegistrations'](wrong.ds, BATCH, { id: BATCH }, [item], 'user1');
    assert.deepStrictEqual(p2, [], 'serial-only match with different EUI → skip');
    assert.strictEqual(wrong.order.includes('LOCAL_DELETE'), false);
    console.log('✓ Registration trùng EUI / serial khớp nhưng EUI khác → KHÔNG xóa');
  }

  // 6. Remote guards
  const plan = [{ devEui: DUT, registrationId: 'reg-dut', networkServerId: 'ns-1', networkServerUrl: 'https://chirpstack.local', applicationId: APP, referenceDevEuis: [REF1, REF2] }];
  const origFetch = (global as any).fetch;
  const c = newController(null);
  {
    const calls: string[] = [];
    (global as any).fetch = async (u: string, o: any) => { calls.push(`${o.method}:${u}`); return o.method === 'GET' ? { status: 200, ok: true, json: async () => ({ applicationId: APP }) } : { status: 204, ok: true }; };
    const m = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [regDut, regRef1, regRef2], items: [item] });
    await c['cleanupChirpstackDutDevices'](m.ds, plan);
    assert.strictEqual(calls.filter(x => x.startsWith('GET:')).length, 1);
    assert.strictEqual(calls.filter(x => x.startsWith('DELETE:')).length, 1);
    assert.ok(!calls.some(x => x.includes(REF1) || x.includes(REF2)));
    console.log('✓ GET applicationId khớp rồi DELETE đúng DUT (1 GET + 1 DELETE), REF không bị đụng');

    calls.length = 0;
    (global as any).fetch = async () => ({ status: 404, ok: false });
    await c['cleanupChirpstackDutDevices'](m.ds, plan);
    assert.strictEqual(calls.length, 0);
    console.log('✓ 404 idempotent');

    calls.length = 0;
    (global as any).fetch = async (u: string, o: any) => o.method === 'GET' ? { status: 200, ok: true, json: async () => ({ applicationId: 'app-OTHER' }) } : { status: 204, ok: true };
    await c['cleanupChirpstackDutDevices'](m.ds, plan);
    assert.strictEqual(calls.filter(x => x.startsWith('DELETE:')).length, 0);
    console.log('✓ applicationId mismatch → KHÔNG DELETE');

    calls.length = 0;
    const amb = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [regDut, regRef1], items: [item],
      activeServers: [{ api_url: 'https://a', api_token: TOKEN }, { api_url: 'https://b', api_token: TOKEN }] });
    await c['cleanupChirpstackDutDevices'](amb.ds, plan);
    assert.strictEqual(calls.length, 0);
    console.log('✓ Server mơ hồ → KHÔNG gọi ChirpStack');

    calls.length = 0;
    (global as any).fetch = async () => { throw new Error(`403 Forbidden ${TOKEN}`); };
    await c['cleanupChirpstackDutDevices'](m.ds, plan);
    console.log('✓ Lỗi mạng/403 → warn không lộ token');

    calls.length = 0;
    const nestedOk = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [regDut, regRef1], items: [item] });
    (global as any).fetch = async (u: string, o: any) => {
      calls.push(`${o.method}:${u}`);
      return o.method === 'GET'
        ? { status: 200, ok: true, json: async () => ({ device: { devEui: DUT, applicationId: APP }, createdAt: '2026-12-31T00:00:00Z' }) }
        : { status: 204, ok: true };
    };
    await c['cleanupChirpstackDutDevices'](nestedOk.ds, plan);
    assert.strictEqual(calls.filter(x => x.startsWith('GET:')).length, 1);
    assert.strictEqual(calls.filter(x => x.startsWith('DELETE:')).length, 1);
    console.log('✓ GET nested {device:{devEui,applicationId},createdAt} đúng → 1 GET + 1 DELETE');

    calls.length = 0;
    const nestedBadApp = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [regDut, regRef1], items: [item] });
    (global as any).fetch = async (u: string, o: any) => {
      calls.push(`${o.method}:${u}`);
      return o.method === 'GET'
        ? { status: 200, ok: true, json: async () => ({ device: { devEui: DUT, applicationId: 'app-OTHER' } }) }
        : { status: 204, ok: true };
    };
    await c['cleanupChirpstackDutDevices'](nestedBadApp.ds, plan);
    assert.strictEqual(calls.filter(x => x.startsWith('DELETE:')).length, 0);
    console.log('✓ GET nested sai applicationId → KHÔNG DELETE');

    calls.length = 0;
    const nestedBadEui = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [regDut, regRef1], items: [item] });
    (global as any).fetch = async (u: string, o: any) => {
      calls.push(`${o.method}:${u}`);
      return o.method === 'GET'
        ? { status: 200, ok: true, json: async () => ({ device: { devEui: '1111222233334444', applicationId: APP } }) }
        : { status: 204, ok: true };
    };
    await c['cleanupChirpstackDutDevices'](nestedBadEui.ds, plan);
    assert.strictEqual(calls.filter(x => x.startsWith('DELETE:')).length, 0);
    console.log('✓ GET nested sai devEui → KHÔNG DELETE');

    calls.length = 0;
    const nestedNoApp = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [regDut, regRef1], items: [item] });
    (global as any).fetch = async (u: string, o: any) => {
      calls.push(`${o.method}:${u}`);
      return o.method === 'GET'
        ? { status: 200, ok: true, json: async () => ({ device: { devEui: DUT }, createdAt: '2026-12-31T00:00:00Z' }) }
        : { status: 204, ok: true };
    };
    await c['cleanupChirpstackDutDevices'](nestedNoApp.ds, plan);
    assert.strictEqual(calls.filter(x => x.startsWith('DELETE:')).length, 0);
    console.log('✓ GET nested thiếu applicationId → KHÔNG DELETE');

    calls.length = 0;
    const wrongServer = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [regDut, regRef1], items: [item],
      activeServers: [{ id: 'ns-OTHER', api_url: 'https://chirpstack.local', api_token: TOKEN, application_id: APP }] });
    await c['cleanupChirpstackDutDevices'](wrongServer.ds, plan);
    assert.strictEqual(calls.length, 0, 'server.id != network_server_id → skip');
    console.log('✓ server.id không khớp network_server_id → KHÔNG GET/DELETE');

    calls.length = 0;
    const regAfter = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [regDut, regRef1], items: [item],
      postCommitRegistration: [{ id: 'reg-new', is_reference: false }] });
    await c['cleanupChirpstackDutDevices'](regAfter.ds, plan);
    assert.strictEqual(calls.length, 0, 'registration còn/tạo mới sau commit → skip');
    console.log('✓ Sau commit vẫn còn / có registration mới → KHÔNG GET/DELETE');

    calls.length = 0;
    const newSess = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [regDut, regRef1],
      items: [{ ...item, session_status: 'RUNNING' }] });
    (global as any).fetch = async (u: string, o: any) => { calls.push(`${o.method}:${u}`); return { status: 200, ok: true, json: async () => ({ applicationId: APP }) }; };
    await c['cleanupChirpstackDutDevices'](newSess.ds, plan);
    assert.strictEqual(calls.length, 0, 'session RUNNING mới sau commit → skip');
    console.log('✓ Sau commit có session RUNNING mới dùng DUT → KHÔNG GET/DELETE');

    const failCheck = makeCleanupMock({ batchId: BATCH, sessionId: SESS, registrations: [regDut, regRef1], items: [item], failOn: ['SELECT id, is_reference FROM system_schema.device_test_registrations'] });
    calls.length = 0;
    await c['cleanupChirpstackDutDevices'](failCheck.ds, plan);
    assert.strictEqual(calls.length, 0, 'lỗi check sau commit → skip');
    console.log('✓ Lỗi DB khi check lại sau commit → KHÔNG GET/DELETE');
  }
  (global as any).fetch = origFetch;
  console.log('=== ALL CHIRPSTACK DUT CLEANUP GUARDS v3 PASSED ===');
}
main().catch((e) => { console.error('FAILED:', e); process.exitCode = 1; });
