import * as assert from 'node:assert/strict';
import { TestingAdapterController } from '../src/backend/plugins/testing.adapter.controller';

// Real device_autocheck_profiles shape: dut.rules with funcName/field/lowThreshold/highThreshold.
const profileCriteria = {
  dut: {
    item_code: 'WSLRW-ATH-06',
    fw_version: '6F0627',
    rules: [{
      name: 'CHECKVALUE_TEMPERATURE',
      field: 'TEMPERATURE',
      funcName: 'CHECKVALUE',
      func_name: 'CHECKVALUE',
      parameter: 'TEMPERATURE',
      lowThreshold: 20,
      highThreshold: 30,
      low_threshold: 20,
      high_threshold: 30,
    }],
  },
};

async function run() {
  const controller = new TestingAdapterController({ getRepositoryForTable: () => ({}) } as any, null as any);
  for (const [temperature, verdict] of [[25, 'PASS'], [30, 'PASS'], [35, 'FAIL']] as const) {
    const result: any = await controller.evaluateAutoCheck({
      criteria: profileCriteria as any,
      target: {
        packets: [{
          created_at: new Date().toISOString(),
          decoded_payload: { TEMPERATURE: temperature },
          f_cnt: 1,
          rssi: -60,
          snr: 8,
        }],
      },
    } as any);
    const rule = result.data.ruleResults[0];
    assert.equal(rule.rule, 'CHECKVALUE_TEMPERATURE');
    assert.equal(result.data.verdict, verdict, `TEMPERATURE=${temperature}`);
    assert.equal(rule.passed, verdict === 'PASS');
    assert.equal(result.data.ruleResults.length, 1, 'rule evaluated once');
  }
  console.log('PASS: dut.rules CHECKVALUE uses real profile thresholds (25/30 PASS, 35 FAIL), no duplicate rules');
}

run().catch(error => { console.error(error); process.exit(1); });
