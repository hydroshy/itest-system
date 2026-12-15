import 'reflect-metadata';
import * as assert from 'assert';
import { TestingAdapterController } from '../src/backend/plugins/testing.adapter.controller';

async function run() {
  const logs: string[] = [];
  const controller: any = new TestingAdapterController(null as any, null as any);
  controller.logger = { log: (m: string) => logs.push(m), warn: () => undefined, error: () => undefined } as any;

  const sessions: Record<string, any> = {
    's-alice': { status: 'RUNNING', started_at: '2026-12-15T01:00:00.000Z', created_by: 'alice' },
    's-done': { status: 'COMPLETED', started_at: '2026-12-15T01:00:00.000Z', created_by: 'alice' },
  };
  const executed: string[] = [];
  const ds = {
    query: async (sql: string, params: any[] = []) => {
      if (sql.includes('device_test_batch_sessions')) {
        const row = sessions[String(params[0])];
        if (row && String(row.created_by).toLowerCase() !== String(params[2]).toLowerCase()) return [];
        return row ? [row] : [];
      }
      if (sql.includes('UPDATE system_schema.device_test_batch_items')) {
        executed.push(String(params[2]));
        return [];
      }
      return [];
    },
  };
  controller.databaseService = {
    getDataSourceForTable: () => ds,
    getRepositoryForTable: () => ({ findOne: async () => null }),
  };

  const blocks = [{ functionType: 'convert_to_hex', sourceVar: '1234', outputVar: 'x', dataType: 'uint16_be' }];
  const devices = [{ devEui: 'AABBCCDDEEFF0011', serialNumber: 'DUT-1' }];

  await controller.executeSimulationFlow('b1', blocks, devices, 's-alice', 'alice', '2026-12-15T01:00:00.000Z');
  assert.strictEqual(executed.length, 1, 'running session for owner must execute flow');
  assert.ok(executed[0].includes('"x"'), 'flow command must write output var');

  executed.length = 0;
  await controller.executeSimulationFlow('b1', blocks, devices, 's-done', 'alice', '2026-12-15T01:00:00.000Z');
  assert.strictEqual(executed.length, 0, 'completed session must stop flow');

  executed.length = 0;
  await controller.executeSimulationFlow('b1', blocks, devices, 's-alice', 'bob', '2026-12-15T01:00:00.000Z');
  assert.strictEqual(executed.length, 0, 'session must belong to runner');

  executed.length = 0;
  await controller.executeSimulationFlow('b1', blocks, devices, 's-alice', 'alice', '2026-12-15T02:00:00.000Z');
  assert.strictEqual(executed.length, 0, 'stale run must stop flow');

  console.log('PASS: simulation flow validates per-user session, not batch status');
}

run().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
