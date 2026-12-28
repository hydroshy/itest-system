/**
 * Auto-decode by ITEM_CODE + FW_VERSION:
 *  - LoRaWAN Testing ChirpStack uplink ingestion (device_test_registrations empty -> fallback devices)
 *  - RD Testing decode-on-read (rd_testing_devices)
 */
import 'reflect-metadata';
import * as assert from 'assert';
import { TestingAdapterController } from '../src/backend/plugins/testing.adapter.controller';
import { RdTestingAdapterController } from '../src/backend/plugins/rd-testing.adapter.controller';

const activeScript = {
  id: 'dec-1',
  item_code: 'LR-SENSOR-TEMP-V1',
  sku: 'SKU-TEMP-V1',
  fw_code: 'ATH',
  fw_version: 'v6.0101',
  long_fw: '5F1234',
  is_active: true,
  input_format: 'hex',
  script: `function decodeUplink({ bytes }) { return { data: { temperature: 25, battery: 90 } }; }`,
};

function createMockDb(options: { registrations?: any[]; device?: any; rdDevice?: any; savedPackets?: any[] }) {
  const resolvedParams: any[] = [];
  const savedPackets = options.savedPackets || [];

  const decoderRepo = {
    createQueryBuilder: () => {
      const clauses: Array<{ clause: string; params: any }> = [];
      const qb: any = {
        where: (clause: string, params: any) => { clauses.push({ clause, params }); return qb; },
        andWhere: (clause: string, params: any) => { clauses.push({ clause, params }); return qb; },
        orderBy: () => qb,
        getMany: async () => [],
        getOne: async () => {
          const merged = Object.assign({}, ...clauses.map((c) => c.params || {}));
          resolvedParams.push(merged);
          const item = String(merged.itemCode || merged.sku || '').toLowerCase();
          const fw = String(merged.fwVersion || merged.fwCode || merged.longFw || '').toLowerCase();
          const longFw = String(merged.longFw || '').toLowerCase();
          const fwCode = String(merged.fwCode || '').toLowerCase();
          const itemMatch = item === activeScript.item_code.toLowerCase() || item === activeScript.sku.toLowerCase();
          // Tier 0: (item_code|sku, fw_version|long_fw)
          const tier0 = clauses.some((c) => c.clause.includes('tier0') || c.clause.includes('COALESCE(d.fw_version'));
          if (tier0 && itemMatch && (fw === activeScript.fw_version.toLowerCase() || fw === activeScript.long_fw.toLowerCase())) {
            return activeScript;
          }
          // Tier 1/2/3/4/4b need long_fw or fw_code match
          if (itemMatch && longFw === activeScript.long_fw.toLowerCase() && (!fwCode || fwCode === activeScript.fw_code.toLowerCase())) {
            return activeScript;
          }
          if (itemMatch && fwCode === activeScript.fw_code.toLowerCase() && !longFw) return activeScript;
          return null;
        },
      };
      return qb;
    },
  };

  const deviceRepo = {
    createQueryBuilder: () => ({
      where: () => ({ getOne: async () => options.device || null }),
    }),
  };
  const packetRepo = {
    create: (v: any) => v,
    save: async (v: any) => { savedPackets.push(v); return { ...v, id: 'pkt-1' }; },
  };

  const ds = {
    query: async (sql: string, params: any[] = []) => {
      if (sql.includes('device_test_registrations')) return options.registrations || [];
      if (sql.includes('rd_testing_devices')) return options.rdDevice ? [options.rdDevice] : [];
      if (sql.includes('SELECT COUNT(*)')) return [{ total: 1 }];
      if (sql.includes('SELECT id, f_port as "fPort"')) {
        return [{ id: 'pkt-1', fPort: 1, fCnt: 1, rawPayload: '010203', decodedPayload: {}, rssi: -65, snr: 8 }];
      }
      if (sql.startsWith('UPDATE devices.device_packets')) {
        savedPackets.push({ update: params });
        return [];
      }
      return [];
    },
  };

  return {
    resolvedParams,
    savedPackets,
    db: {
      getRepositoryForTable: (table: string) => {
        if (table === 'decoder_scripts') return decoderRepo;
        if (table === 'devices') return deviceRepo;
        if (table === 'device_packets') return packetRepo;
        return { createQueryBuilder: () => ({ where: () => ({ getOne: async () => null }) }) };
      },
      getDataSourceForTable: () => ds,
    } as any,
  };
}

async function run() {
  console.log('=== AUTO-DECODE BY ITEM_CODE + FW_VERSION ===');

  // 1. LoRaWAN Testing: device_test_registrations empty, device carries ITEM_CODE + FW_VERSION in metadata.
  const testing = createMockDb({
    registrations: [],
    device: {
      id: 'dev-1', network_id: '0102030405060708', item_code: 'LR-SENSOR-TEMP-V1',
      metadata: { fwVersion: 'v6.0101' },
    },
  });
  const testingController = new TestingAdapterController(testing.db, { publishPluginLifecycle: () => {} } as any);
  process.env.TESTING_CHIRPSTACK_WEBHOOK_TOKEN = 'test-token';
  const uplink = await testingController.ingestChirpstackUplink({
    deviceInfo: { devEui: '0102030405060708' }, data: 'AQID', fCnt: 1, fPort: 1,
    rxInfo: [{ rssi: -65, snr: 8 }],
  }, 'test-token');
  assert.strictEqual(uplink.success, true);
  assert.strictEqual(JSON.stringify(testing.savedPackets[0].decoded_payload), JSON.stringify({ temperature: 25, battery: 90 }),
    'Testing webhook must auto-decode from device ITEM_CODE + FW_VERSION when registrations are empty');
  assert.strictEqual(testing.savedPackets[0].rf_info.decodeError, null);
  console.log('✓ LoRaWAN Testing ingestion auto-decoded (registrations empty)');

  // 1b. Registration row exists with fw_version only (no long_fw): Tier 0 must match fw_version.
  const testingReg = createMockDb({
    registrations: [{ item_code: 'LR-SENSOR-TEMP-V1', fw_code: 'ATH', fw_version: 'v6.0101', long_fw: null }],
    device: null,
  });
  const testingRegController = new TestingAdapterController(testingReg.db, { publishPluginLifecycle: () => {} } as any);
  await testingRegController.ingestChirpstackUplink({
    deviceInfo: { devEui: '0102030405060708' }, data: 'AQID', fCnt: 1, fPort: 1,
  }, 'test-token');
  assert.strictEqual(JSON.stringify(testingReg.savedPackets[0].decoded_payload), JSON.stringify({ temperature: 25, battery: 90 }),
    'Testing webhook must auto-decode from registration ITEM_CODE + FW_VERSION');
  console.log('✓ LoRaWAN Testing ingestion auto-decoded (registration fw_version)');

  // 2. RD Testing: rd_testing_devices has ITEM_CODE + FW_VERSION, decode-on-read.
  const rd = createMockDb({
    rdDevice: { itemCode: 'LR-SENSOR-TEMP-V1', fwCode: 'ATH', fwVersion: 'v6.0101' },
  });
  const rdController = new RdTestingAdapterController(rd.db);
  const rdRes = await rdController.getTroubleshootUplinks('0102030405060708');
  assert.strictEqual(rdRes.success, true);
  assert.ok(rd.savedPackets.some((p) => p.update && JSON.stringify(p.update).includes('temperature')),
    'RD Testing decode-on-read must write decoded_payload from active decoder');
  console.log('✓ RD Testing decode-on-read auto-decoded');

  console.log('=== ALL AUTO-DECODE ITEM/FW TESTS PASSED ===');
}

run().catch((err) => { console.error(err); process.exitCode = 1; });
