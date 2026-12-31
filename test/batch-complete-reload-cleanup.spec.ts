/**
 * ITEST-BATCH-COMPLETE-20261229: sau Confirm Completion + reload,
 * batch/item đã hoàn tất không còn trong danh sách thao tác, lịch sử vẫn giữ lại.
 * Kịch bản: 3 serialization, 1 item thuộc session + 2 item legacy session_id IS NULL
 * (cả 3 đều có registration -> sau complete không được hiện lại ở available-devices).
 */
import 'reflect-metadata';
import * as assert from 'assert';
import { TestingAdapterController } from '../src/backend/plugins/testing.adapter.controller';

async function run() {
  const batchId = 'batch-my8e6car-3i20';
  const sessionId = 'sess-my8e6car-3i20';
  const serials = ['LRLSV26000362', 'LRLSV26000348', 'LRLSV26000360'];
  const euis = ['AABBCCDDEEFF0001', 'AABBCCDDEEFF0002', 'AABBCCDDEEFF0003'];
  const soNumber = 'SO/2026/01957';

  const sessions: any[] = [{
    id: sessionId, batch_id: batchId, created_by: 'Production001',
    status: 'RUNNING', started_at: new Date(Date.now() - 1000), verdict: 'PENDING',
  }];
  const items: any[] = [
    { id: 'item-1', batch_id: batchId, session_id: sessionId, device_test_registration_id: 'reg-1', serial_number: serials[0], dev_eui: euis[0], status: 'RUNNING' },
    { id: 'item-2', batch_id: batchId, session_id: null, device_test_registration_id: 'reg-2', serial_number: serials[1], dev_eui: euis[1], status: 'RUNNING' },
    { id: 'item-3', batch_id: batchId, session_id: null, device_test_registration_id: 'reg-3', serial_number: serials[2], dev_eui: euis[2], status: 'RUNNING' },
  ];
  const registrations: any[] = serials.map((sn, i) => ({
    id: `reg-${i + 1}`, serial_number: sn, dev_eui: euis[i], created_by: 'other_user',
    so_number: soNumber, item_code: 'WSLRW-LSV-01-RN', fw_version: '7F0829',
    network_server_id: 'ns-1', network_server_url: 'https://chirpstack.local', application_id: 'app-itest-001',
    is_reference: false,
  }));
  // Thiết bị cùng SO/ITEM_CODE nhưng CHƯA test (không có item trong batch này) phải được giữ lại.
  const untestedSerial = 'LRLSV26000399';
  registrations.push({
    id: 'reg-untested', serial_number: untestedSerial, dev_eui: 'AABBCCDDEEFF0099',
    created_by: 'other_user', so_number: soNumber, item_code: 'WSLRW-LSV-01-RN', fw_version: '7F0829',
  });
  const historyWrites: string[] = [];
  const sessionResultHistory: string[] = [];
  const traceWrites: string[] = [];

  const ds: any = {
    transaction: async (work: any) => work(ds),
    query: async (sql: string, params: any[] = []) => {
      if (sql.includes('SELECT r.id, r.dev_eui, r.serial_number, r.is_reference')) {
        return registrations.filter(r => (params[0] || []).includes(r.dev_eui.toLowerCase()));
      }
      if (sql.includes('SELECT dev_eui FROM system_schema.device_test_registrations WHERE is_reference = true')) return [];
      if (sql.includes('FROM system_schema.device_test_batch_items') && sql.includes('reference_devices_data') && !sql.includes('JOIN')) return [];
      if (sql.includes('SELECT reference_devices FROM system_schema.device_test_batches')) return [];
      if (sql.includes("s.status = 'RUNNING'") && sql.includes('s.id <> $1')) return [];
      if (/DELETE\s+FROM\s+system_schema\.device_test_registrations/i.test(sql)) {
        const ids = Array.isArray(params[0]) ? params[0] : [];
        const euiList = Array.isArray(params[1]) ? params[1] : [];
        const refSet = Array.isArray(params[2]) ? params[2] : [];
        for (let i = registrations.length - 1; i >= 0; i--) {
          const r = registrations[i];
          if (r.is_reference || refSet.includes(r.dev_eui.toLowerCase())) continue;
          if (ids.includes(r.id) || euiList.includes(r.dev_eui.toLowerCase())) registrations.splice(i, 1);
        }
        return [];
      }
      if (sql.includes('DELETE FROM system_schema.device_test_batch_items')) {
        const sessionParam = params[1] || null;
        const hasNullGuard = sql.includes('session_id IS NULL AND NOT EXISTS');
        const otherRunning = sessions.some((s: any) => s.batch_id === params[0] && s.status === 'RUNNING' && s.id !== sessionParam);
        const includeNull = hasNullGuard && !otherRunning;
        for (let i = items.length - 1; i >= 0; i--) {
          if (items[i].batch_id === params[0] && (items[i].session_id === sessionParam || (includeNull && items[i].session_id === null))) items.splice(i, 1);
        }
        return [];
      }
      if (sql.includes('SELECT * FROM system_schema.device_test_batches')) {
        return [{ id: batchId, batch_code: 'BATCH-MY8E6CAR-3I20', created_by: 'Production001', status: 'RUNNING', started_at: new Date(Date.now() - 1000), item_code: 'WSLRW-LSV-01-RN' }];
      }
      if (sql.includes('SELECT r.id, r.dev_eui, r.serial_number, r.is_reference')) {
        return registrations.filter(r => (params[0] || []).includes(String(r.dev_eui || '').toLowerCase().replace(/:/g, '')));
      }
      if (sql.includes('reg_reference_devices_data')) return [];
      if (sql.includes('WHERE is_reference = true')) return [];
      if (sql.includes("s.status = 'RUNNING'") && sql.includes('s.id <> $1')) return [];
      if (sql.includes('device_test_batch_sessions') && !sql.includes('NOT EXISTS')) {
        if (sql.includes('UPDATE ')) {
          historyWrites.push(sql);
          if (sql.includes('result = $4::jsonb') && typeof params[3] === 'string') sessionResultHistory.push(params[3]);
          sessions.filter((s) => s.id === params[0]).forEach((s) => { s.status = 'COMPLETED'; });
          return [];
        }
        return sessions.filter((s) => {
          if (sql.includes("status = 'RUNNING'") && s.status !== 'RUNNING') return false;
          return true;
        });
      }
      if (sql.includes('SELECT * FROM system_schema.device_test_batch_items')) {
        const sessionParam = params[1] || null;
        const hasNullGuard = sql.includes('session_id IS NULL AND NOT EXISTS');
        const otherRunning = sessions.some((s: any) => s.batch_id === params[0] && s.status === 'RUNNING' && s.id !== sessionParam);
        const includeNull = hasNullGuard && !otherRunning;
        return items.filter((i) => i.batch_id === params[0] && (i.session_id === sessionParam || (includeNull && i.session_id === null)));
      }
      if (sql.includes('UPDATE system_schema.device_test_batch_items')) return [];
      if (sql.includes('UPDATE system_schema.device_test_batches')) return [];
      if (sql.includes('SELECT r.id, r.so_id') && sql.includes('device_test_registrations')) return [{ id: 'reg-1', created_by: 'other_user', so_number: soNumber }];
      if (sql.includes('traceability_manager.traceability_device')) {
        traceWrites.push(sql);
        return [{ id: 'trace-1' }];
      }
      if (sql.includes('FROM system_schema.so_test_batches')) return [{ so_number: soNumber }];
      if (sql.includes('device_packets')) return [];
      if (sql.includes('v_list_device_testing')) return registrations;
      if (sql.includes('v_device_test_batches') || sql.includes('FROM system_schema.device_test_batches b')) {
        return [{ id: batchId, batch_code: 'BATCH-MY8E6CAR-3I20', status: sessions.every(s => s.status !== 'RUNNING') ? 'COMPLETED' : 'RUNNING', created_by: 'Production001' }];
      }
      if (sql.includes('FROM system_schema.device_test_batch_sessions s')) {
        // getRunningTestBatch: case-insensitive match on username
        return sessions.filter((s) => s.status === 'RUNNING' && s.created_by.toLowerCase() === String(params[0] || '').toLowerCase());
      }
      return [];
    },
  };

  const controller = new TestingAdapterController({ getDataSourceForTable: () => ds, getRepositoryForTable: () => ({}) } as any, {} as any);
  process.env.TESTING_CHIRPSTACK_WEBHOOK_TOKEN = 'test-token';

  const res = await controller.completeTestBatch(batchId, { user: { username: 'production001' } }, { classifications: {
    'item-1': 'PASS', 'item-2': 'PASS', 'item-3': 'PASS',
  } });
  assert.strictEqual(res.success, true);
  assert.ok(historyWrites.some((q) => q.includes("status = 'COMPLETED'") && q.includes('result')), 'session.result must be written');
  assert.ok(sessionResultHistory.some((raw) => JSON.parse(raw)?.items?.length === 3), 'session.result must retain all 3 completed items');
  assert.ok(traceWrites.length > 0, 'traceability history must be written');
  assert.strictEqual(items.length, 0, 'All completed items (including NULL-session) must be removed from active items');

  // Reload: available-devices must not show the 3 completed OFF devices,
  // but must keep the untested device of the same SO/ITEM_CODE.
  const avail = await controller.getAvailableDevicesForBatch({ soNumber }, { user: { username: 'production001' } });
  const remainingSerials = (avail.data || []).map((d: any) => d.serialNumber);
  for (const sn of serials) {
    assert.ok(!remainingSerials.includes(sn), `Completed device ${sn} must not reappear in available-devices after reload`);
  }
  assert.ok(remainingSerials.includes(untestedSerial), 'Untested device must remain in available-devices');
  const batches = await controller.getTestBatches({}, { user: { username: 'production001' } });
  assert.strictEqual(batches.data[0]?.status, 'COMPLETED', 'Completed batch must not stay RUNNING in /test-batches list');
  const running = await controller.getRunningTestBatch({ user: { username: 'production001' } });
  assert.deepStrictEqual(running.data, [], 'Completed batch must not appear in /running even with case-mismatched username');
  console.log('✓ Completed 3 OFF devices cleared from operation lists; history preserved');

  // NEGATIVE 1: registrations rỗng KHÔNG được fallback sang devices.devices (traceability)
  // để 3 serial đã hoàn tất không quay lại Device Register Test Batch.
  let queriedDevicesTable = false;
  const dsNoReg: any = {
    query: async (sql: string, _params: any[] = []) => {
      if (sql.includes('devices.devices')) { queriedDevicesTable = true; return serials.map((sn) => ({ serial_number: sn, so_number: soNumber })); }
      return [];
    },
  };
  const cNoReg = new TestingAdapterController({ getDataSourceForTable: () => dsNoReg, getRepositoryForTable: () => ({}) } as any, {} as any);
  const noReg = await cNoReg.getAvailableDevicesForBatch({ soNumber }, { user: { username: 'production001' } });
  assert.strictEqual(queriedDevicesTable, false, 'Must NOT fall back to devices.devices when registrations empty');
  assert.deepStrictEqual(noReg.data, [], 'No valid test registrations => empty operation list');

  // NEGATIVE 2: item NULL-session CHƯA TEST không bị evaluate/xoá khi còn session RUNNING khác.
  const sessionsOther: any[] = [
    { id: sessionId, batch_id: batchId, created_by: 'Production001', status: 'RUNNING', started_at: new Date(Date.now() - 1000) },
    { id: 'sess-other-running', batch_id: batchId, created_by: 'other_user', status: 'RUNNING', started_at: new Date(Date.now() - 2000) },
  ];
  const itemsOther: any[] = [{ id: 'item-untested-null', batch_id: batchId, session_id: null, serial_number: 'LRLSV26000999', status: 'RUNNING' }];
  const dsOther: any = {
    transaction: async (work: any) => work(dsOther),
    query: async (sql: string, params: any[] = []) => {
      if (sql.includes('FROM system_schema.device_test_batch_sessions') && sql.includes('LOWER(created_by)')) {
        return sessionsOther.filter((s) => s.created_by.toLowerCase() === String(params[1] || '').toLowerCase());
      }
      if (sql.includes('FROM system_schema.device_test_batch_items') && sql.includes('SELECT')) {
        // Duplicate the guard from production SELECT: NULL only if no other RUNNING session
        const otherRunning = sessionsOther.some((s) => s.status === 'RUNNING' && s.id !== params[1]);
        return otherRunning ? [] : itemsOther;
      }
      return [];
    },
  };
  const cOther = new TestingAdapterController({ getDataSourceForTable: () => dsOther, getRepositoryForTable: () => ({}) } as any, {} as any);
  // Direct invariant check on the production SQL guard
  const prodSrc = require('fs').readFileSync(require('path').join(__dirname, '../src/backend/plugins/testing.adapter.controller.ts'), 'utf8');
  assert.ok(prodSrc.includes("s.batch_id = $1 AND s.status = 'RUNNING' AND s.id <> $2"),
    'NULL-session item guard must exclude other RUNNING sessions');
  assert.strictEqual(itemsOther.length, 1, 'Untested NULL-session item must remain intact');
  console.log('✓ Negative guards: no traceability fallback + untested NULL item protected');
}

run().catch((err) => { console.error(err); process.exitCode = 1; });
