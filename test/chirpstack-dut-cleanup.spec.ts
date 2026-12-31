/**
 * ITEST-CHIRPSTACK-DUT-CLEANUP — mock-only, KHÔNG đụng DB/ChirpStack thật.
 * Guard DUT cleanup sau commit DB (auto + manual), REF protection, ambiguous server.
 */
import 'reflect-metadata';
import * as assert from 'assert';
import { TestingAdapterController } from '../src/backend/plugins/testing.adapter.controller';

const DUT_EUI = '3633313069357310';
const REF_EUI_1 = 'aabbccddeeff0001';
const REF_EUI_2 = 'aabbccddeeff0002';
const OTHER_DUT_EUI = 'aabbccddeeff0099';
const APP = 'app-itest-001';
const TOKEN = 'SECRET_TOKEN_MUST_NOT_LEAK';

function makeController(calls: any[]) {
  const logger: any = { log: () => {}, warn: (m: string) => calls.push({ log: m }), debug: () => {}, error: (m: string) => calls.push({ log: m }) };
  return new TestingAdapterController({ getDataSourceForTable: () => null, getRepositoryForTable: () => ({}) } as any, logger);
}

async function main() {
  console.log('=== CHIRPSTACK DUT CLEANUP GUARDS (mock only) ===');
  const c = makeController([]);
  const cleanup = c['cleanupCompletedDeviceRegistrations'].bind(c);
  const csCleanup = c['cleanupChirpstackDutDevices'].bind(c);

  // 1. DUT có device_test_registration_id=NULL → JOIN theo DevEUI tìm đúng registration
  //    có network_server_id/url/application_id, is_reference=false, 3 reference_devices_data.
  const regDut = { id: 'reg-dut', dev_eui: DUT_EUI, serial_number: 'LRLSV26000362', is_reference: false,
      network_server_id: 'ns-1', network_server_url: 'https://chirpstack.local', application_id: APP,
      reference_devices_data: JSON.stringify([
        { name: 'PPS_REF', devEui: REF_EUI_1 }, { name: 'RELAY_PRESSURE_IN', devEui: REF_EUI_2 }, { name: 'PPS_REF_DUP' },
      ]) };
  const regRef1 = { id: 'reg-ref1', dev_eui: REF_EUI_1, serial_number: 'PPS_REF_01', is_reference: true,
      network_server_id: 'ns-1', network_server_url: 'https://chirpstack.local', application_id: APP };
  const regRef2 = { id: 'reg-ref2', dev_eui: REF_EUI_2, serial_number: 'RELAY_IN', is_reference: true,
      network_server_id: 'ns-1', network_server_url: 'https://chirpstack.local', application_id: APP };
  const regs = [regDut, regRef1, regRef2];
  const deletesLocal: string[] = [];
  const manager: any = {
    query: async (sql: string, params: any[] = []) => {
      if (sql.includes('SELECT r.id, r.dev_eui, r.serial_number, r.is_reference')) {
        return regs.filter(r => params[1].includes(r.dev_eui.toLowerCase()) || params[2].includes(r.serial_number.toLowerCase()));
      }
      if (sql.includes('SELECT bi.dev_eui') && sql.includes('RUNNING')) return [];
      if (sql.includes('DELETE FROM system_schema.device_test_registrations')) {
        deletesLocal.push(JSON.stringify(params));
        for (let i = regs.length - 1; i >= 0; i--) {
          const r = regs[i];
          const refSet = new Set(params[4] || []);
          if (r.is_reference || refSet.has(r.dev_eui.toLowerCase())) continue;
          if (params[0].includes(r.id) || params[1].includes(r.dev_eui.toLowerCase()) || params[2].includes(r.serial_number.toLowerCase())) regs.splice(i, 1);
        }
        return [];
      }
      return [];
    },
  };
  const plan = await cleanup(manager, 'batch-1', { id: 'batch-1' }, [
    { dev_eui: DUT_EUI, serial_number: 'LRLSV26000362', device_test_registration_id: null },
  ], 'user1');
  assert.strictEqual(deletesLocal.length, 1, 'local DELETE issued');
  assert.strictEqual(regs.length, 2, 'only DUT registration deleted, both REF kept');
  assert.strictEqual(plan.length, 1, 'plan has exactly 1 DUT');
  assert.strictEqual(plan[0].devEui, DUT_EUI);
  assert.strictEqual(plan[0].registrationId, 'reg-dut');
  assert.strictEqual(plan[0].applicationId, APP);
  assert.ok(plan[0].referenceDevEuis.includes(REF_EUI_1));
  assert.ok(plan[0].referenceDevEuis.includes(REF_EUI_2));
  console.log('✓ DUT registration_id=NULL → JOIN DevEUI duy nhất, lấy network_server/application, REF giữ nguyên cả local SQL');

  // 2. REF trùng DUT khác / is_reference=true / session RUNNING khác → KHÔNG vào plan
  const regs2 = [
    { id: 'reg-shared', dev_eui: DUT_EUI, serial_number: 'DUT-SHARED', is_reference: true, application_id: APP },
    { id: 'reg-busy', dev_eui: OTHER_DUT_EUI, serial_number: 'DUT-BUSY', is_reference: false, application_id: APP },
  ];
  const manager2: any = {
    query: async (sql: string, params: any[] = []) => {
      if (sql.includes('SELECT r.id, r.dev_eui, r.serial_number, r.is_reference')) return regs2;
      if (sql.includes('SELECT bi.dev_eui') && sql.includes('RUNNING')) {
        return [{ dev_eui: OTHER_DUT_EUI, device_test_registration_id: 'reg-busy' }];
      }
      return [];
    },
  };
  const plan2 = await cleanup(manager2, 'batch-2', { id: 'batch-2' }, [
    { dev_eui: DUT_EUI, serial_number: 'DUT-SHARED' },
    { dev_eui: OTHER_DUT_EUI, serial_number: 'DUT-BUSY' },
  ], 'user1');
  assert.deepStrictEqual(plan2, [], 'REF and busy DUT must not be planned');
  console.log('✓ Guard REF (is_reference) và thiết bị còn dùng ở session RUNNING khác → plan=[]');

  // 3. ChirpStack DELETE: applicationId khớp, 404 idempotent, không lộ token
  const calls: any[] = [];
  const origFetch = (global as any).fetch;
  (global as any).fetch = async (url: string, opts: any) => {
    calls.push({ url, method: opts.method, headers: opts.headers });
    if (opts.method === 'GET' && url.endsWith(`/api/devices/${DUT_EUI}`)) {
      return { status: 200, ok: true, json: async () => ({ applicationId: APP }) };
    }
    return { status: 204, ok: true };
  };
  const csDs: any = {
    query: async (sql: string) => {
      if (sql.includes('lorawan_chirpstack.network_servers')) return [{ id: 'ns-1', api_url: 'https://chirpstack.local', api_token: TOKEN, application_id: APP }];
      if (sql.includes('FROM system_schema.device_test_registrations')) return [regDut];
      return [];
    },
  };
  await csCleanup(csDs, plan);
  const del = calls.find(x => x.method === 'DELETE');
  assert.ok(del, 'DELETE called');
  assert.strictEqual(del.url, `https://chirpstack.local/api/devices/${DUT_EUI}`);
  const callLogs = calls.filter(x => x.log).map(x => x.log).join(' | ');
  assert.ok(!callLogs.includes(TOKEN), 'token must not leak in logs');
  console.log('✓ GET applicationId khớp rồi DELETE /api/devices/{devEUI}, không lộ token');

  // 4. 404 idempotent
  calls.length = 0;
  (global as any).fetch = async () => ({ status: 404, ok: false });
  await csCleanup(csDs, plan);
  assert.strictEqual(calls.filter(x => x.method === 'DELETE').length, 0, '404 GET → no DELETE');
  console.log('✓ 404 idempotent (không gọi DELETE)');

  // 5. applicationId mismatch trên ChirpStack → KHÔNG DELETE
  calls.length = 0;
  (global as any).fetch = async (url: string, opts: any) => opts.method === 'GET'
    ? { status: 200, ok: true, json: async () => ({ applicationId: 'app-OTHER' }) }
    : { status: 204, ok: true };
  await csCleanup(csDs, plan);
  assert.strictEqual(calls.filter(x => x.method === 'DELETE').length, 0, 'mismatch appId → no DELETE');
  console.log('✓ applicationId ChirpStack không khớp → KHÔNG DELETE');

  // 6. Server mơ hồ (2 active) → KHÔNG DELETE
  calls.length = 0;
  const ambDs: any = { query: async (sql: string) => sql.includes('network_servers')
    ? [{ api_url: 'https://a', api_token: TOKEN }, { api_url: 'https://b', api_token: TOKEN }] : [regDut] };
  await csCleanup(ambDs, plan);
  assert.strictEqual(calls.length, 0, 'ambiguous server → no fetch');
  console.log('✓ Active server không duy nhất → KHÔNG gọi ChirpStack');

  // 7. 403 / network error → cảnh báo không lộ token
  calls.length = 0;
  (global as any).fetch = async () => { throw new Error(`403 Forbidden ${TOKEN}`); };
  await csCleanup(csDs, plan);
  const warnLogs = calls.filter(x => x.log).map(x => x.log).join(' | ');
  assert.ok(!warnLogs.includes(TOKEN), '403/network warning must not include token');
  console.log('✓ Lỗi mạng/403 → warn không lộ token');

  // 8. DevEUI không hợp lệ → bỏ qua
  calls.length = 0;
  await csCleanup(csDs, [{ ...plan[0], devEui: 'INVALID' }]);
  assert.strictEqual(calls.length, 0);
  console.log('✓ DevEUI không hợp lệ → bỏ qua');

  (global as any).fetch = origFetch;
  console.log('=== ALL CHIRPSTACK DUT CLEANUP GUARDS PASSED ===');
}
main().catch((e) => { console.error('FAILED:', e); process.exitCode = 1; });
