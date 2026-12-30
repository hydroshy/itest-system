/**
 * ITEST-CHECKVALUE-PRESSURE-REF-20261229 đợt 2:
 * - flow đổi thời gian (delay cộng dồn)
 * - nhiều DUT, mỗi DUT có PPS_REF riêng trong reference_devices_data
 * - fallback cấu hình cũ khi không có simulation_flow
 * - live getTestBatchStatus trả rulesPassed/rulesFailed != 0/0
 */
import 'reflect-metadata';
import * as assert from 'assert';
import { TestingAdapterController } from '../src/backend/plugins/testing.adapter.controller';

const startedMs = Date.parse('2026-12-29T08:10:00.000Z');
const iso = (sec: number) => new Date(startedMs + sec * 1000).toISOString();
const refA = 'aabbccddeeff0001';
const refB = 'aabbccddeeff0002';
const dutA = '010203040506070a';
const dutB = '010203040506070b';

const criteria = {
  functionRules: [
    { function_name: 'CHECKVALUE', uplink_parameter: 'PRESSURE_REF_1', low_threshold: 0, high_threshold: 100 },
    { function_name: 'CHECKVALUE', uplink_parameter: 'PRESSURE_REF_2', low_threshold: 0, high_threshold: 100 },
    { function_name: 'CHECKVALUE', uplink_parameter: 'PRESSURE_REF_3', low_threshold: 0, high_threshold: 100 },
  ],
};

function makeDb(opts: {
  simulationFlow?: any[];
  items?: any[];
  refPackets?: any[];
  dutPackets?: any[];
  flowDuration?: number;
}) {
  const sessionResultWrites: any[] = [];
  const session = { id: 'sess-1', batch_id: 'batch-1', created_by: 'prod', status: 'RUNNING', started_at: new Date(startedMs), verdict: 'PENDING', result: null };
  const ds: any = {
    transaction: async (work: any) => work(ds),
    query: async (sql: string, params: any[] = []) => {
      const s = sql.trimStart();
      if (/^(SAVEPOINT|RELEASE SAVEPOINT|ROLLBACK TO SAVEPOINT)/.test(s)) return [];
      if (s.startsWith('SELECT * FROM system_schema.device_test_batches WHERE')) {
        return [{ id: 'batch-1', batch_code: 'BATCH-R2', created_by: 'prod', status: 'RUNNING', started_at: new Date(startedMs), flow_duration_seconds: opts.flowDuration ?? 900, auto_check_criteria: criteria, simulation_flow: opts.simulationFlow || [] }];
      }
      if (s.includes('decoded_payload') && s.includes('device_packets')) {
        const eui = String(params[0] || '').toLowerCase();
        if (eui === refA || eui === refB) return (opts.refPackets || []).filter((p) => p.dev_eui === eui);
        return opts.dutPackets || [];
      }
      if (s.startsWith('SELECT * FROM system_schema.device_test_batch_items')) return opts.items || [];
      if (s.includes('system_schema.device_test_batch_sessions')) {
        if (s.startsWith('UPDATE ')) {
          sessionResultWrites.push({ sql, params });
          if (s.includes("status = 'COMPLETED'")) {
            session.status = 'COMPLETED';
            session.result = typeof params[3] === 'string' ? JSON.parse(params[3]) : params[3];
          }
          return [];
        }
        return [session];
      }
      if (s.startsWith('UPDATE system_schema.device_test_batch_items')) return [];
      if (s.startsWith('DELETE FROM system_schema.device_test_batch_items')) return [];
      if (s.startsWith('DELETE FROM system_schema.device_test_registrations')) return [];
      if (s.startsWith('UPDATE system_schema.device_test_batches')) return [];
      if (s.startsWith('SELECT id FROM system_schema.device_test_batch_sessions')) return [];
      if (s.startsWith('SELECT so_number FROM system_schema.so_test_batches')) return [{ so_number: 'SO/2026/01957' }];
      if (s.startsWith('SELECT r.id, r.so_id') && s.includes('device_test_registrations')) return [{ id: 'reg-1', so_id: 'so-1', created_by: 'prod', so_number: 'SO/2026/01957' }];
      if (s.includes('traceability_manager.traceability_device')) return [{ id: 'trace-1' }];
      return [];
    },
  };
  return { ds, session, sessionResultWrites, db: { getDataSourceForTable: () => ds, getRepositoryForTable: () => ({}) } as any };
}

async function run() {
  console.log('=== CHECKVALUE PRESSURE_REF ROUND 2 ===');

  // 1. Flow đổi thời gian: delay cộng dồn -> cửa sổ 20-50, 150-180, 300-330 (không phải 90/330/570).
  const shiftedFlow = [
    { functionType: 'delay', delaySeconds: 20 },
    { functionType: 'start_measurement', windowId: 'PRESSURE_REF_1', targetDevice: 'PPS_REF', metric: 'PRESSURE' },
    { functionType: 'delay', delaySeconds: 30 },
    { functionType: 'stop_measurement', windowId: 'PRESSURE_REF_1' },
    { functionType: 'delay', delaySeconds: 100 },
    { functionType: 'start_measurement', windowId: 'PRESSURE_REF_2', targetDevice: 'PPS_REF', metric: 'PRESSURE' },
    { functionType: 'delay', delaySeconds: 30 },
    { functionType: 'stop_measurement', windowId: 'PRESSURE_REF_2' },
    { functionType: 'delay', delaySeconds: 120 },
    { functionType: 'start_measurement', windowId: 'PRESSURE_REF_3', targetDevice: 'PPS_REF', metric: 'PRESSURE' },
    { functionType: 'delay', delaySeconds: 30 },
    { functionType: 'stop_measurement', windowId: 'PRESSURE_REF_3' },
  ];
  const shiftedRefPackets = [
    ...[11, 12, 13].map((v, i) => ({ dev_eui: refA, decoded_payload: { PRESSURE: v }, created_at: iso(25 + i * 5) })), // avg 12
    ...[21, 22, 23].map((v, i) => ({ dev_eui: refA, decoded_payload: { PRESSURE: v }, created_at: iso(155 + i * 5) })), // avg 22
    ...[31, 32, 33].map((v, i) => ({ dev_eui: refA, decoded_payload: { PRESSURE: v }, created_at: iso(305 + i * 5) })), // avg 32
  ];
  const dutPackets = Array.from({ length: 19 }, (_, i) => ({ dev_eui: dutA, decoded_payload: { PRESSURE: 1 }, f_cnt: 4 + i, created_at: iso(5 + i * 5) }));
  const shifted = makeDb({
    simulationFlow: shiftedFlow,
    refPackets: shiftedRefPackets,
    dutPackets,
    items: [{ id: 'i1', batch_id: 'batch-1', session_id: 'sess-1', serial_number: 'SN-A', dev_eui: dutA, status: 'RUNNING', reference_dev_eui: refA, reference_devices_data: [{ devEui: refA, referenceName: 'PPS_REF_A' }], packets_received: 19, comparison_result: {} }],
  });
  const shiftedCtrl = new TestingAdapterController(shifted.db, { publishPluginLifecycle: () => {} } as any);
  await shiftedCtrl.completeTestBatch('batch-1', { user: { username: 'prod' } }, {});
  const shiftedOut = shifted.sessionResultWrites.map((w) => w.params[3]).filter(Boolean).pop();
  const shiftedRules = (typeof shiftedOut === 'string' ? JSON.parse(shiftedOut) : shiftedOut).items[0].rule_results
    .filter((r: any) => /PRESSURE_REF_[123]/.test(r.parameter));
  assert.deepStrictEqual(shiftedRules.map((r: any) => [r.parameter, r.actual]), [
    ['PRESSURE_REF_1', 12], ['PRESSURE_REF_2', 22], ['PRESSURE_REF_3', 32],
  ], 'Must derive windows from simulation_flow cumulative delays');
  console.log('✓ Shifted simulation_flow delays -> correct 3 window averages');

  // 2. Nhiều DUT, mỗi DUT có PPS_REF riêng trong reference_devices_data.
  const twoDuts = makeDb({
    simulationFlow: shiftedFlow,
    refPackets: [
      ...shiftedRefPackets,
      ...[101, 102, 103].map((v, i) => ({ dev_eui: refB, decoded_payload: { PRESSURE: v }, created_at: iso(25 + i * 5) })), // avg 102
      ...[201, 202, 203].map((v, i) => ({ dev_eui: refB, decoded_payload: { PRESSURE: v }, created_at: iso(155 + i * 5) })), // avg 202
      ...[301, 302, 303].map((v, i) => ({ dev_eui: refB, decoded_payload: { PRESSURE: v }, created_at: iso(305 + i * 5) })), // avg 302
    ],
    dutPackets,
    items: [
      { id: 'i1', batch_id: 'batch-1', session_id: 'sess-1', serial_number: 'SN-A', dev_eui: dutA, status: 'RUNNING', reference_devices_data: [{ devEui: refA, referenceName: 'PPS_REF_A' }], packets_received: 19, comparison_result: {} },
      { id: 'i2', batch_id: 'batch-1', session_id: 'sess-1', serial_number: 'SN-B', dev_eui: dutB, status: 'RUNNING', reference_devices_data: [{ devEui: refB, referenceName: 'PPS_REF_B' }], packets_received: 19, comparison_result: {} },
    ],
  });
  const twoCtrl = new TestingAdapterController(twoDuts.db, { publishPluginLifecycle: () => {} } as any);
  await twoCtrl.completeTestBatch('batch-1', { user: { username: 'prod' } }, {});
  const twoOut = twoDuts.sessionResultWrites.map((w) => w.params[3]).filter(Boolean).pop();
  const twoItems = (typeof twoOut === 'string' ? JSON.parse(twoOut) : twoOut).items;
  const a1 = twoItems.find((i: any) => i.serial_number === 'SN-A').rule_results.filter((r: any) => /PRESSURE_REF/.test(r.parameter)).map((r: any) => r.actual);
  const b1 = twoItems.find((i: any) => i.serial_number === 'SN-B').rule_results.filter((r: any) => /PRESSURE_REF/.test(r.parameter)).map((r: any) => r.actual);
  assert.deepStrictEqual(a1, [12, 22, 32]);
  assert.deepStrictEqual(b1, [102, 202, 302], 'Each DUT must use its own PPS_REF from reference_devices_data');
  console.log('✓ Multiple DUTs use distinct PPS_REF from reference_devices_data');

  // 3. Fallback cấu hình cũ (không simulation_flow): cửa sổ 90-270 / 330-510 / 570-750.
  const legacy = makeDb({
    simulationFlow: [],
    refPackets: [
      ...[41, 42, 43].map((v, i) => ({ dev_eui: refA, decoded_payload: { PRESSURE: v }, created_at: iso(100 + i * 5) })), // avg 42
      ...[51, 52, 53].map((v, i) => ({ dev_eui: refA, decoded_payload: { PRESSURE: v }, created_at: iso(340 + i * 5) })), // avg 52
      ...[61, 62, 63].map((v, i) => ({ dev_eui: refA, decoded_payload: { PRESSURE: v }, created_at: iso(580 + i * 5) })), // avg 62
    ],
    dutPackets,
    items: [{ id: 'i1', batch_id: 'batch-1', session_id: 'sess-1', serial_number: 'SN-A', dev_eui: dutA, status: 'RUNNING', reference_devices_data: [{ devEui: refA, referenceName: 'PPS_REF_A' }], packets_received: 19, comparison_result: {} }],
  });
  const legacyCtrl = new TestingAdapterController(legacy.db, { publishPluginLifecycle: () => {} } as any);
  await legacyCtrl.completeTestBatch('batch-1', { user: { username: 'prod' } }, {});
  const legacyOut = legacy.sessionResultWrites.map((w) => w.params[3]).filter(Boolean).pop();
  const legacyVals = (typeof legacyOut === 'string' ? JSON.parse(legacyOut) : legacyOut).items[0].rule_results
    .filter((r: any) => /PRESSURE_REF/.test(r.parameter)).map((r: any) => r.actual);
  assert.deepStrictEqual(legacyVals, [42, 52, 62], 'Legacy config must keep 90-270/330-510/570-750 fallback');
  console.log('✓ Legacy fallback windows preserved');

  // 4. Live getTestBatchStatus: rulesPassed/rulesFailed không 0/0, dùng PPS_REF đúng item.
  const live = makeDb({
    simulationFlow: shiftedFlow,
    refPackets: [...shiftedRefPackets, ...shiftedRefPackets.map((p) => ({ ...p, dev_eui: refB, decoded_payload: { PRESSURE: p.decoded_payload.PRESSURE + 100 } }))],
    dutPackets,
    items: [
      { id: 'i1', batch_id: 'batch-1', session_id: 'sess-1', serial_number: 'SN-A', dev_eui: dutA, status: 'RUNNING', reference_devices_data: [{ devEui: refA, referenceName: 'PPS_REF_A' }], packets_received: 19, comparison_result: {} },
      { id: 'i2', batch_id: 'batch-1', session_id: 'sess-1', serial_number: 'SN-B', dev_eui: dutB, status: 'RUNNING', reference_devices_data: [{ devEui: refB, referenceName: 'PPS_REF_B' }], packets_received: 19, comparison_result: {} },
    ],
    flowDuration: 900,
  });
  const liveCtrl = new TestingAdapterController(live.db, { publishPluginLifecycle: () => {} } as any);
  const status = await liveCtrl.getTestBatchStatus('batch-1', { user: { username: 'prod' } });
  assert.strictEqual(status.success, true);
  const liveA = status.data.devices.find((d: any) => d.serialNumber === 'SN-A');
  const liveB = status.data.devices.find((d: any) => d.serialNumber === 'SN-B');
  assert.ok(liveA.rulesPassed > 0 && liveA.rulesFailed === 0, 'Live rulesPassed/rulesFailed must not be 0/0');
  assert.deepStrictEqual(liveA.comparisonResult.pressure_ref_values, { PRESSURE_REF_1: 12, PRESSURE_REF_2: 22, PRESSURE_REF_3: 32 });
  assert.deepStrictEqual(liveB.comparisonResult.pressure_ref_values, { PRESSURE_REF_1: 112, PRESSURE_REF_2: 122, PRESSURE_REF_3: 132 });
  console.log('✓ Live status rulesPassed/rulesFailed and per-item PPS_REF values');
}

run().catch((err) => { console.error(err); process.exitCode = 1; });
