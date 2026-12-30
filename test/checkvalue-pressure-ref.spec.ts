/**
 * ITEST-CHECKVALUE-PRESSURE-REF-20261229
 * Invariant từ DB thật: PRESSURE_REF_1/2/3 = average PRESSURE thật của 3 gói PPS_REF
 * trong 3 cửa sổ (90-270s, 330-510s, 570-750s từ session.started_at), windowId
 * PRESSURE_REF_1/2/3. Không dùng outputVar mô phỏng, không đổi đơn vị/ngưỡng.
 */
import 'reflect-metadata';
import * as assert from 'assert';
import { TestingAdapterController } from '../src/backend/plugins/testing.adapter.controller';

const dutSerial = 'LRLSV26000362';
const dutEui = '3633313069357310';
const refEui = 'aabbccddeeff0099';
const startedAt = Date.parse('2026-12-29T08:10:00.000Z');
const iso = (sec: number) => new Date(startedAt + sec * 1000).toISOString();

// 13 gói PPS_REF: 3 gói/cửa sổ, trung bình 53.965455 / 0.063303 / 50.293905
const refValues = [
  [53.965455, 53.965455, 53.965455],
  [0.063303, 0.063303, 0.063303],
  [50.293905, 50.293905, 50.293905],
];
const refPackets = [
  ...refValues[0].map((v, i) => ({ dev_eui: refEui, decoded_payload: { PRESSURE: v }, created_at: iso(100 + i * 10), f_cnt: 1 + i })),
  ...refValues[1].map((v, i) => ({ dev_eui: refEui, decoded_payload: { PRESSURE: v }, created_at: iso(340 + i * 10), f_cnt: 4 + i })),
  ...refValues[2].map((v, i) => ({ dev_eui: refEui, decoded_payload: { PRESSURE: v }, created_at: iso(580 + i * 10), f_cnt: 7 + i })),
  ...[1, 2, 3, 4].map((i) => ({ dev_eui: refEui, decoded_payload: { PRESSURE: 99 }, created_at: iso(800 + i * 10), f_cnt: 10 + i })),
];

const dutPackets = Array.from({ length: 19 }, (_, i) => ({
  dev_eui: dutEui, raw_payload: '01020304',
  decoded_payload: { PRESSURE: 10 + i, temperature: 25 + i },
  f_cnt: 4 + i, f_port: 1, rssi: -65, snr: 8, created_at: iso(10 + i * 5),
}));

// Ngưỡng giữ nguyên số gốc, cho kỳ vọng FAIL / PASS / FAIL theo giá trị DB thật
const criteria = {
  functionRules: [
    { function_name: 'CHECKVALUE', uplink_parameter: 'PRESSURE_REF_1', low_threshold: 50, high_threshold: 53 },
    { function_name: 'CHECKVALUE', uplink_parameter: 'PRESSURE_REF_2', low_threshold: 0, high_threshold: 0.1 },
    { function_name: 'CHECKVALUE', uplink_parameter: 'PRESSURE_REF_3', low_threshold: 45, high_threshold: 50 },
    { function_name: 'CHECKVALUE', uplink_parameter: 'PRESSURE', low_threshold: 5, high_threshold: 40 },
  ],
  measurement_windows: [
    { windowId: 'PRESSURE_REF_1', targetDevice: 'PPS_REF', metric: 'PRESSURE', start_seconds: 90, duration_seconds: 180 },
    { windowId: 'PRESSURE_REF_2', targetDevice: 'PPS_REF', metric: 'PRESSURE', start_seconds: 330, duration_seconds: 180 },
    { windowId: 'PRESSURE_REF_3', targetDevice: 'PPS_REF', metric: 'PRESSURE', start_seconds: 570, duration_seconds: 180 },
  ],
};

function makeDb(opts: { includeRefPackets?: boolean; sessionResult?: any; sessionStatus?: string } = {}) {
  const sessionResultWrites: string[] = [];
  const traceabilityWrites: any[] = [];
  const sessionRows = [{
    id: 'sess-1', batch_id: 'batch-1', created_by: 'prod', status: opts.sessionStatus || 'RUNNING',
    started_at: new Date(startedAt), verdict: 'PENDING', result: opts.sessionResult || null,
  }];
  const ds: any = {
    transaction: async (work: any) => work(ds),
    query: async (sql: string, params: any[] = []) => {
      const s = sql.trimStart();
      if (/^(SAVEPOINT|RELEASE SAVEPOINT|ROLLBACK TO SAVEPOINT)/.test(s)) return [];
      if (s.startsWith('SELECT * FROM system_schema.device_test_batches WHERE')) {
        return [{ id: 'batch-1', batch_code: 'BATCH-MY8E6CAR-3I20', created_by: 'prod', status: 'RUNNING', started_at: new Date(startedAt), auto_check_criteria: criteria }];
      }
      if (s.includes('decoded_payload') && s.includes('device_packets')) {
        const targetEui = String(params[0] || '').toLowerCase();
        return targetEui === refEui.toLowerCase()
          ? (opts.includeRefPackets === false ? [] : refPackets)
          : dutPackets;
      }
      if (s.startsWith('SELECT * FROM system_schema.device_test_batch_items')) {
        return [{ id: 'item-1', batch_id: 'batch-1', session_id: 'sess-1', serial_number: dutSerial, dev_eui: dutEui, reference_dev_eui: refEui, status: 'COMPLETED', verdict: 'FAIL', packets_received: 19, simulation_vars: {}, comparison_result: { rule_results: [], dut_packets: dutPackets } }];
      }
      if (s.includes('system_schema.device_test_batch_sessions')) {
        if (s.startsWith('UPDATE ')) {
          sessionResultWrites.push(JSON.stringify({ sql, params }));
          sessionRows.forEach((sess) => {
            if (sess.id === params[0] && s.includes("status = 'COMPLETED'")) {
              sess.status = 'COMPLETED';
              sess.result = typeof params[3] === 'string' ? JSON.parse(params[3]) : params[3];
            }
          });
          return [];
        }
        return sessionRows.filter((sess) => {
          if (s.includes("status = 'RUNNING'") && sess.status !== 'RUNNING') return false;
          return true;
        });
      }
      if (s.startsWith('UPDATE system_schema.device_test_batch_items')) return [];
      if (s.startsWith('DELETE FROM system_schema.device_test_batch_items')) return [];
      if (s.startsWith('DELETE FROM system_schema.device_test_registrations')) return [];
      if (s.startsWith('UPDATE system_schema.device_test_batches')) return [];
      if (s.startsWith('SELECT id FROM system_schema.device_test_batch_sessions')) return [];
      if (s.startsWith('SELECT so_number FROM system_schema.so_test_batches')) return [{ so_number: 'SO/2026/01957' }];
      if (s.startsWith('SELECT r.id, r.so_id') && s.includes('device_test_registrations')) return [{ id: 'reg-1', so_id: 'so-1', created_by: 'prod', so_number: 'SO/2026/01957' }];
      if (s.includes('traceability_manager.traceability_device')) {
        traceabilityWrites.push({ sql, params });
        return [{ id: 'trace-1' }];
      }
      return [];
    },
  };
  return { ds, sessionRows, sessionResultWrites, traceabilityWrites, db: { getDataSourceForTable: () => ds, getRepositoryForTable: () => ({}) } as any };
}

async function run() {
  console.log('=== CHECKVALUE PRESSURE_REF 1/2/3 (PPS_REF WINDOWS) ===');

  // 1. Manual complete: FAIL / PASS / FAIL từ 13 gói PPS_REF, 19 gói DUT giữ nguyên.
  const mock = makeDb();
  const controller = new TestingAdapterController(mock.db, { publishPluginLifecycle: () => {} } as any);
  const res = await controller.completeTestBatch('batch-1', { user: { username: 'prod' } }, {});
  assert.strictEqual(res.success, true);
  const resultWrite = mock.sessionResultWrites.map((w) => JSON.parse(w).params[3]).filter(Boolean).pop();
  const saved = typeof resultWrite === 'string' ? JSON.parse(resultWrite) : resultWrite;
  const refRules = (saved.items[0].rule_results || []).filter((r: any) => /PRESSURE_REF_[123]/.test(r.parameter || ''));
  assert.strictEqual(refRules.length, 3, 'Must have 3 PRESSURE_REF CHECKVALUE rules');
  assert.deepStrictEqual(refRules.map((r: any) => [r.parameter, r.actual, r.passed]), [
    ['PRESSURE_REF_1', 53.965455, false],
    ['PRESSURE_REF_2', 0.063303, true],
    ['PRESSURE_REF_3', 50.293905, false],
  ], 'Must use 3 PPS_REF window averages with original thresholds (FAIL/PASS/FAIL)');
  const traceRaw = mock.traceabilityWrites.find((w) => w.sql.includes('test_raw_data'))?.params.find((p: any) => typeof p === 'string' && p.includes('batchCode'));
  assert.ok(traceRaw, 'Traceability test_raw_data must be written');
  const traceData = JSON.parse(traceRaw);
  assert.strictEqual(traceData.dutPackets.length, 19, 'All 19 DUT packets must be preserved');
  assert.deepStrictEqual(traceData.dutPackets.map((p: any) => p.f_cnt), Array.from({ length: 19 }, (_, i) => 4 + i));
  assert.strictEqual(traceData.passed, 0);
  assert.strictEqual(traceData.failed, 1);
  assert.deepStrictEqual(traceData.pressureRefValues, { PRESSURE_REF_1: 53.965455, PRESSURE_REF_2: 0.063303, PRESSURE_REF_3: 50.293905 });
  console.log('✓ 3 PPS_REF window averages -> FAIL/PASS/FAIL, 19 DUT packets intact');

  // 2. Thiếu cửa sổ PPS_REF -> báo thiếu, không suy diễn từ outputVar / simulation_vars.
  const missing = makeDb({ includeRefPackets: false });
  const missingCtrl = new TestingAdapterController(missing.db, { publishPluginLifecycle: () => {} } as any);
  const missRes = await missingCtrl.completeTestBatch('batch-1', { user: { username: 'prod' } }, {});
  assert.strictEqual(missRes.success, true);
  const missWrite = missing.sessionResultWrites.map((w) => JSON.parse(w).params[3]).filter(Boolean).pop();
  const missSaved = typeof missWrite === 'string' ? JSON.parse(missWrite) : missWrite;
  const missRules = (missSaved.items[0].rule_results || []).filter((r: any) => /PRESSURE_REF_[123]/.test(r.parameter || ''));
  assert.strictEqual(missRules.length, 3);
  assert.ok(missRules.every((r: any) => r.passed === false && String(r.actual).startsWith('MISSING')));
  console.log('✓ Missing PPS_REF windows reported as MISSING (no inference)');

  // 3. Auto rồi confirm: không ghi đè session.result.items = [].
  const savedResult = { items: [{ id: 'item-1', serial_number: dutSerial, verdict: 'FAIL', status: 'FAIL', rule_results: refRules, comparison_result: { rule_results: refRules, dut_packets: dutPackets } }], summary: { totalDevices: 1, passedDevices: 0, failedDevices: 1 } };
  const reload = makeDb({ sessionStatus: 'COMPLETED', sessionResult: savedResult });
  const reloadCtrl = new TestingAdapterController(reload.db, { publishPluginLifecycle: () => {} } as any);
  const confirm = await reloadCtrl.completeTestBatch('batch-1', { user: { username: 'prod' } }, {});
  assert.strictEqual(confirm.success, true);
  const last = reload.sessionResultWrites.map((w) => JSON.parse(w).params[3]).filter(Boolean).pop();
  const parsed = typeof last === 'string' ? JSON.parse(last) : last;
  assert.ok(parsed?.items?.length === 1 && parsed.items[0].verdict === 'FAIL', 'Confirm after auto must not overwrite session.result.items');
  assert.ok(reload.traceabilityWrites.length > 0);
  console.log('✓ Auto then confirm preserves completed history');
}

run().catch((err) => { console.error(err); process.exitCode = 1; });
