/**
 * Regression: Device Test Batch completion cleanup with mismatched created_by / SO,
 * and simulated uplink recording during batch flow for completion summary.
 */
import 'reflect-metadata';
import * as assert from 'assert';
import { TestingAdapterController } from '../src/backend/plugins/testing.adapter.controller';

async function testCleanupMismatch() {
  const batchId = 'batch-mismatch-01';
  const sessionId = 'sess-mismatch-01';
  const registrations = [
    { id: 'reg-1', dev_eui: 'AABBCCDDEEFF0011', serial_number: 'SN-DUT-1', created_by: 'other_user', so_number: 'SO/OTHER',
      network_server_id: 'ns-1', network_server_url: 'https://chirpstack.local', application_id: 'app-itest-001', is_reference: false },
    { id: 'reg-keep', dev_eui: 'AABBCCDDEEFF0099', serial_number: 'SN-KEEP', created_by: 'bob', so_number: 'SO/KEEP' },
  ];
  const sessions = [{ id: sessionId, batch_id: batchId, created_by: 'alice', status: 'RUNNING', started_at: new Date(Date.now() - 1000) }];
  const items = [
    { id: 'item-1', batch_id: batchId, session_id: sessionId, device_test_registration_id: 'reg-1', serial_number: 'SN-DUT-1', dev_eui: 'AABBCCDDEEFF0011', status: 'RUNNING' },
  ];
  const deletes: string[] = [];
  const ds: any = {
    transaction: async (work: any) => work(ds),
    query: async (sql: string, params: any[] = []) => {
      if (/DELETE\s+FROM\s+system_schema\.device_test_registrations/i.test(sql)) {
        deletes.push(sql);
        const match = (r: any) =>
          (Array.isArray(params[0]) && params[0].includes(r.id)) ||
          (Array.isArray(params[1]) && params[1].includes(String(r.dev_eui || '').toLowerCase().replace(/:/g, '').toLowerCase()));
        for (let i = registrations.length - 1; i >= 0; i--) if (match(registrations[i])) registrations.splice(i, 1);
        return [];
      }
      if (sql.includes('DELETE FROM system_schema.device_test_batch_items')) return [];
      if (sql.includes('SELECT r.id, r.dev_eui, r.serial_number, r.is_reference')) {
        return registrations.filter(r => (params[0] || []).includes(String(r.dev_eui || '').toLowerCase().replace(/:/g, '')));
      }
      if (sql.includes('SELECT dev_eui FROM system_schema.device_test_registrations WHERE is_reference = true')) return [];
      if (sql.includes('FROM system_schema.device_test_batch_items') && sql.includes('reference_devices_data') && !sql.includes('JOIN')) return [];
      if (sql.includes('SELECT reference_devices FROM system_schema.device_test_batches')) return [];
      if (sql.includes("s.status = 'RUNNING'") && sql.includes('s.id <> $1')) return [];
      if (sql.includes('device_test_batch_sessions') && !sql.includes('NOT EXISTS')) {
        if (sql.includes('UPDATE ')) return [];
        return sessions;
      }
      if (sql.includes('device_test_batch_items')) return items;
      if (sql.includes('SELECT * FROM system_schema.device_test_batches')) {
        return [{ id: batchId, batch_code: 'BATCH-MISMATCH', created_by: 'alice', status: 'RUNNING', started_at: new Date(Date.now() - 1000) }];
      }
      if (sql.includes('SELECT r.id, r.so_id') && sql.includes('device_test_registrations')) return [{ id: 'reg-1', created_by: 'other_user' }];
      if (sql.includes('UPDATE traceability_manager.traceability_device')) return [{ id: 'trace-1' }];
      if (sql.includes('so_test_batches')) return [{ so_number: 'SO/BATCH' }];
      return [];
    },
  };
  const controller = new TestingAdapterController({ getDataSourceForTable: () => ds } as any, {} as any);
  const res = await controller.completeTestBatch(batchId, { user: { username: 'alice' } });
  assert.strictEqual(res.success, true);
  assert.ok(deletes.some((q) => q.includes("LOWER(REPLACE(COALESCE(r.dev_eui")), 'Delete must match by dev_eui');
  assert.ok(!deletes.some((q) => q.includes('serial_number')), 'Delete must NOT use serial_number alone');
  assert.ok(!registrations.some((r) => r.id === 'reg-1'), 'Mismatched owner/SO registration of completed DUT must be deleted');
  assert.ok(registrations.some((r) => r.id === 'reg-keep'), 'Unrelated registration must remain');
  console.log('✓ Cleanup removes completed DUT despite created_by/SO mismatch');
}

async function testSimulatedUplinkRecording() {
  const batchId = 'batch-sim-01';
  const sessionId = 'sess-sim-01';
  const eui = '0102030405060708';
  const packets: any[] = [];
  const itemUpdates: any[] = [];
  const sessionRows: any[] = [];
  const ds: any = {
    transaction: async (work: any) => work(ds),
    query: async (sql: string, params: any[] = []) => {
      if (sql.includes('INSERT INTO system_schema.device_test_batch_sessions')) {
        sessionRows.push({ id: sessionId, batch_id: batchId, created_by: 'alice', status: 'RUNNING', started_at: new Date().toISOString() });
        return [sessionRows[0]];
      }
      if (sql.includes('UPDATE system_schema.device_test_batch_sessions')) return [];
      if (sql.includes('SELECT * FROM system_schema.device_test_batches') || sql.includes('FROM system_schema.device_test_batches WHERE id = $1 FOR UPDATE')) {
        return [{ id: batchId, batch_code: 'BATCH-SIM', created_by: 'alice', status: 'DRAFT', item_code: 'ITEM-SIM', flow_duration_seconds: 60, auto_check_criteria: {}, simulation_flow: [{ functionType: 'delay', delaySeconds: 0 }] }];
      }
      if (sql.includes('UPDATE system_schema.device_test_batches')) return [];
      if (sql.includes('DELETE FROM system_schema.device_test_batch_items')) return [];
      if (sql.includes('INSERT INTO system_schema.device_test_batch_items')) return [];
      if (sql.includes('SELECT bi.serial_number, b.batch_code')) return [];
      if (sql.includes('device_test_batch_sessions')) {
        if (sql.includes('UPDATE ')) return [];
        return sessionRows;
      }
      if (sql.includes('SELECT raw_payload, decoded_payload') && sql.includes('device_packets')) return packets;
      if (sql.includes('UPDATE system_schema.device_test_batch_items')) {
        itemUpdates.push({ sql, params });
        return [];
      }
      if (sql.includes('SELECT reference_devices, simulation_devices')) return [{ reference_devices: [], simulation_devices: [] }];
      return [];
    },
  };
  const packetRepo = {
    create: (v: any) => v,
    save: async (v: any) => { packets.push(v); return { ...v, id: 'pkt-sim-1' }; },
  };
  const db: any = {
    getRepositoryForTable: (table: string) => {
      if (table === 'device_packets') return packetRepo;
      if (table === 'network_servers') return { findOne: async () => null };
      return { createQueryBuilder: () => ({ where: () => ({ getOne: async () => null }) }) };
    },
    getDataSourceForTable: () => ds,
  };
  const controller = new TestingAdapterController(db, { publishPluginLifecycle: () => {} } as any);
  await controller.startTestBatch(batchId, {
    simulated: true,
    simulationFlow: [{ functionType: 'delay', delaySeconds: 0 }],
    devices: [{ devEui: eui, serialNumber: 'SN-SIM-1', itemCode: 'ITEM-SIM', fwVersion: 'v1.0', payloadHex: '01020304' }],
  }, { user: { username: 'alice' } });
  // Flow runs asynchronously; wait briefly for ingest + item update.
  for (let i = 0; i < 300 && itemUpdates.length === 0; i++) await new Promise((r) => setTimeout(r, 20));
  assert.ok(packets.length > 0, 'Simulated batch flow must ingest an uplink packet');
  assert.strictEqual(packets[0].dev_eui, eui.toLowerCase());
  assert.strictEqual(packets[0].raw_payload, '01020304');
  assert.ok(itemUpdates.some((u) => u.sql.includes('packets_received')), 'Batch item must record packets_received / dut_packets');
  console.log('✓ Simulated batch uplink ingested into device_packets and recorded on batch item');
}

async function run() {
  console.log('=== BATCH CLEANUP + SIMULATED UPLINK REGRESSION ===');
  await testCleanupMismatch();
  await testSimulatedUplinkRecording();
  console.log('=== ALL PASSED ===');
}
run().catch((err) => { console.error(err); process.exitCode = 1; });
