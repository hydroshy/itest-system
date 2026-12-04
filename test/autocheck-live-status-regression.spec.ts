import 'reflect-metadata';
import * as assert from 'node:assert/strict';
import { TestingAdapterController } from '../src/backend/plugins/testing.adapter.controller';

// QA reproduction: canonical function_rules use parameter_name; live status passes
// a non-transaction DataSource; a failed primary SELECT inside a real transaction
// must not abort that transaction before fallback.
const BN = 'batch-live';
const started = new Date(Date.now() - 60_000).toISOString();
const packet = (at: string, param: number) => ({
  created_at: at, decoded_payload: { x_span_cal: param, RSSI: -60 }, f_cnt: 20, rssi: -60, snr: 8,
});
const primaryPackets = [packet(started, 100), packet(new Date().toISOString(), 101)];
const fallbackPackets = [packet(started, 4), packet(new Date().toISOString(), 5)];
const criteria = {
  dut: {
    function_rules: [{
      function_name: 'CHECKVALUE', parameter_name: 'x_span_cal',
      low_threshold: 95, high_threshold: 105, min_count: 1, max_count: 100,
    }],
  },
};
const item = { dev_eui: 'AA:BB:CC:DD', serial_number: 'SN-LIVE' };
const batch = { id: BN, started_at: started, auto_check_criteria: criteria };

function makeManager(opts: {
  inTx: boolean; primaryFails: boolean; primaryTable?: string; secondaryTable?: string;
}) {
  const log: string[] = [];
  let aborted = false;
  return {
    log,
    get aborted() { return aborted; },
    queryRunner: opts.inTx ? { isTransactionActive: true } : undefined,
    query: async (sql: string, params: any[]) => {
      log.push(sql.replace(/\s+/g, ' ').trim().slice(0, 80));
      if (aborted && !sql.startsWith('ROLLBACK TO SAVEPOINT')) {
        throw new Error('current transaction is aborted');
      }
      if (sql.startsWith('SAVEPOINT')) return [];
      if (sql.startsWith('RELEASE SAVEPOINT')) return [];
      if (sql.startsWith('ROLLBACK TO SAVEPOINT')) { aborted = false; return []; }
      if (sql.includes('FROM devices.device_packets')) {
        if (opts.primaryFails) { aborted = true; throw new Error('relation devices.device_packets does not exist'); }
        return opts.primaryTable === undefined ? primaryPackets : opts.primaryTable === 'primary' ? primaryPackets : [];
      }
      if (sql.includes('FROM system_schema.device_packets')) return fallbackPackets;
      if (sql.includes('device_autocheck_profiles') || sql.includes('simulation_profiles')) return [];
      if (sql.trim() === 'SELECT 1') return [{ ok: 1 }];
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };
}

async function run() {
  const ctl = new TestingAdapterController({ getRepositoryForTable: () => ({}) } as any, null as any);

  // 1. canonical parameter_name rule through normalizeBatchCriteria + eval
  const normalized = ctl['normalizeBatchCriteria'](criteria);
  assert.equal(normalized.functionRules[0].parameter_name, 'x_span_cal');
  const evaluated: any = await ctl['evaluateBatchItem'](item, normalized, primaryPackets, {});
  assert.equal(evaluated.totalRules, 1);
  assert.equal(evaluated.ruleResults[0].parameter, 'x_span_cal');
  assert.equal(evaluated.verdict, 'PASS');

  // 2. non-transaction datasource: no SAVEPOINT at all, real packets loaded
  const plain = makeManager({ inTx: false, primaryFails: false });
  const plainRows = await ctl['loadBatchItemPackets'](plain, item, batch);
  assert.equal(plainRows.length, 2);
  assert.ok(!plain.log.some(q => q.includes('SAVEPOINT')), 'plain DataSource must not use savepoints');

  // 3. active transaction, primary relation missing: savepoint rollback, fallback loaded, tx usable
  const tx = makeManager({ inTx: true, primaryFails: true });
  const txRows = await ctl['loadBatchItemPackets'](tx, item, batch);
  assert.equal(txRows.length, 2, 'fallback table rows loaded');
  assert.equal(tx.aborted, false, 'transaction usable after failed primary SELECT');
  assert.ok(tx.log.some(q => q.startsWith('SAVEPOINT batch_packet_1')));
  assert.ok(tx.log.some(q => q.startsWith('ROLLBACK TO SAVEPOINT batch_packet_1')));
  assert.ok(tx.log.some(q => q.startsWith('SAVEPOINT batch_packet_2')));
  assert.equal((await tx.query('SELECT 1', [])).length, 1, 'subsequent query in transaction works');

  // 4. no primary rows (table exists): fallback still tried, savepoints released not rolled back
  const empty = makeManager({ inTx: true, primaryFails: false, primaryTable: 'secondary' });
  const emptyRows = await ctl['loadBatchItemPackets'](empty, item, batch);
  assert.equal(emptyRows.length, 2);
  assert.equal(empty.aborted, false);
  assert.ok(!empty.log.some(q => q.startsWith('ROLLBACK TO SAVEPOINT')));

  console.log('PASS: canonical parameter_name, plain-ds packet load, and tx savepoint fallback all correct');
}

run().catch(e => { console.error(e); process.exit(1); });
