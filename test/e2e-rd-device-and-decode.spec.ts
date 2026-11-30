/**
 * Automated E2E Verification Test Suite
 * Task: t_30465685 - Kiem thu e2e dang ky thiet bi RD va decode uplink
 *
 * Covers:
 * 1. Health & status diagnostics (rd-testing, device-payload, chirpstack integration)
 * 2. AthDecoder validation (script query, resolution, isolated sandbox test, telemetry checks)
 * 3. R&D flexible device registration flow (LoRaWAN & Sigfox without SO/WA)
 * 4. Standard device registration flow (device lifecycle)
 * 5. ChirpStack uplink webhook ingestion & live telemetry decode
 * 6. Query live decoded packets (device-payload & rd-testing troubleshoot uplinks)
 * 7. Negative & edge case tests (401 invalid token, 400 invalid base64, 400 missing name)
 */

import * as assert from 'assert';

const BASE_URL = 'http://127.0.0.1:3000';
const WEBHOOK_TOKEN = 'itest_chirpstack_webhook_secret_2026';

let passed = 0;
let total = 0;

function check(desc: string, condition: boolean) {
  total++;
  if (condition) {
    passed++;
    console.log(`  ✓ PASS: ${desc}`);
  } else {
    console.error(`  ✗ FAIL: ${desc}`);
    throw new Error(`Assertion failed: ${desc}`);
  }
}

async function request(url: string, options: any = {}) {
  const fullUrl = url.startsWith('http') ? url : `${BASE_URL}${url}`;
  const res = await fetch(fullUrl, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let json: any;
  try {
    json = JSON.parse(text);
  } catch {
    json = text;
  }
  return { status: res.status, ok: res.ok, body: json };
}

async function run() {
  console.log('================================================================');
  console.log('STARTING E2E VERIFICATION: RD DEVICE REGISTRATION & UPLINK DECODE');
  console.log('================================================================\n');

  // -------------------------------------------------------------
  // SUITE 1: System Health & Diagnostic Endpoints
  // -------------------------------------------------------------
  console.log('[SUITE 1] Plugin Diagnostics & Integration Status');

  const rdStatus = await request('/api/plugins/rd-testing/status');
  check('RD Testing plugin status is online (HTTP 200)', rdStatus.status === 200 && rdStatus.body?.status === 'online');

  const devPayloadStatus = await request('/api/plugins/device-payload/status');
  check('Device Payload plugin status is online (HTTP 200)', devPayloadStatus.status === 200 && devPayloadStatus.body?.status === 'online');

  const csStatus = await request('/api/plugins/testing/integrations/chirpstack/status');
  check(
    'ChirpStack webhook integration is listening and token configured',
    csStatus.status === 200 && csStatus.body?.success && csStatus.body?.data?.webhookListening && csStatus.body?.data?.tokenConfigured,
  );

  // -------------------------------------------------------------
  // SUITE 2: Decoder Validation & AthDecoder Telemetry Checks
  // -------------------------------------------------------------
  console.log('\n[SUITE 2] Decoder Validation: AthDecoder & Sensor Telemetry');

  // 2a. Query decoder scripts
  const scriptsRes = await request('/api/plugins/decoder/scripts');
  check(
    'Query decoder scripts returns list including ATH decoder',
    scriptsRes.status === 200 && Array.isArray(scriptsRes.body?.data) && scriptsRes.body.data.some((s: any) => s.sku === 'WSLRW-ATH-06'),
  );

  // 2b. Resolution engine matching
  const resolveRes = await request('/api/plugins/decoder/resolve', {
    method: 'POST',
    body: JSON.stringify({ itemCode: 'WSLRW-ATH-06', fwCode: '6F0627' }),
  });
  console.log('DEBUG resolveRes:', resolveRes.status, JSON.stringify(resolveRes.body));
  const resolvedSku = resolveRes.body?.data?.sku || resolveRes.body?.matched?.sku;
  check(
    'Decoder resolution matches WSLRW-ATH-06 / 6F0627',
    (resolveRes.status === 200 || resolveRes.status === 201) && resolveRes.body?.success && resolvedSku === 'WSLRW-ATH-06',
  );

  // 2c. Isolated sandbox test with raw hex payload:
  // 21 30 02 8F 01 1C
  // byte[0]=0x21 (Event 2), byte[1]=0x30 (Power level 3), byte[2..3]=0x028F (Hum 65.5%), byte[4..5]=0x011C (Temp 28.4°C)
  const testDecoderRes = await request('/api/plugins/decoder/test', {
    method: 'POST',
    body: JSON.stringify({
      itemCode: 'WSLRW-ATH-06',
      fwVersion: '6F0627',
      payload: '2130028F011C',
      fPort: 1,
      inputFormat: 'hex',
    }),
  });
  check('AthDecoder test executes successfully (HTTP 200/201)', (testDecoderRes.status === 200 || testDecoderRes.status === 201) && testDecoderRes.body?.success);
  check('AthDecoder decodes TEMPERATURE correctly (28.4 °C)', testDecoderRes.body?.data?.TEMPERATURE === 28.4);
  check('AthDecoder decodes HUMIDITY correctly (65.5 %)', testDecoderRes.body?.data?.HUMIDITY === 65.5);
  check('AthDecoder decodes POWER_LEVEL correctly (3)', testDecoderRes.body?.data?.POWER_LEVEL === 3);
  check('AthDecoder decodes EVENT_ID correctly (2)', testDecoderRes.body?.data?.EVENT_ID === 2);

  // 2d. Direct decoding endpoint
  const directDecodeRes = await request('/api/plugins/decoder/decode', {
    method: 'POST',
    body: JSON.stringify({
      itemCode: 'WSLRW-ATH-06',
      fwCode: '6F0627',
      payload: '2130028F011C',
      fPort: 1,
    }),
  });
  check(
    'Direct decode endpoint returns parsed telemetry',
    (directDecodeRes.status === 200 || directDecodeRes.status === 201) && directDecodeRes.body?.success && directDecodeRes.body?.data?.TEMPERATURE === 28.4,
  );

  // -------------------------------------------------------------
  // SUITE 3: R&D Device Registration Flow
  // -------------------------------------------------------------
  console.log('\n[SUITE 3] R&D Flexible Device Registration Flow');

  const rdDevEui = '0011223344556603';
  const rdSerial = 'RDATH26000003';
  const registerRdRes = await request('/api/plugins/rd-testing/register-device-flow', {
    method: 'POST',
    body: JSON.stringify({
      deviceName: 'RD_ATH_E2E_03',
      connectivity: 'LoRaWAN',
      devEui: rdDevEui,
      appEui: '0102030405060708',
      appKey: '0102030405060708090A0B0C0D0E0F10',
      itemCode: 'WSLRW-ATH-06',
      fwCode: '6F0627',
      fwVersion: '6F0627',
      hwVersion: '01',
      serialNumber: rdSerial,
      regionCode: 'AS923-1',
      deviceClass: 'CLASS_A',
      sensorType: '1',
      registeredBy: 'itest-qa',
    }),
  });
  check(
    'Register RD device responds with success (HTTP 200/201)',
    (registerRdRes.status === 200 || registerRdRes.status === 201) && registerRdRes.body?.success,
  );
  check('Register RD device returns persisted entity ID', Boolean(registerRdRes.body?.device?.id));

  // Query RD devices
  const queryRdRes = await request(`/api/plugins/rd-testing/devices?q=${rdDevEui}`);
  check(
    'Query RD devices retrieves the registered RD device',
    queryRdRes.status === 200 && Array.isArray(queryRdRes.body?.data) && queryRdRes.body.data.some((d: any) => d.devEui === rdDevEui),
  );

  // Also register into devices table for ChirpStack uplink lookup
  const stdDevRes = await request('/api/plugins/device/devices', {
    method: 'POST',
    body: JSON.stringify({
      serialNumber: rdSerial,
      deviceName: 'RD_ATH_E2E_03',
      deviceType: 'lorawan_node',
      networkId: rdDevEui,
      itemCode: 'WSLRW-ATH-06',
      status: 'active',
      metadata: {
        devEui: rdDevEui,
        fwCode: '6F0627',
        fwVersion: '6F0627',
        longFw: '6F0627',
        itemCode: 'WSLRW-ATH-06',
      },
    }),
  }).catch(() => null);
  check('Standard device registration handled gracefully', stdDevRes && [200, 201, 400].includes(stdDevRes.status));

  // -------------------------------------------------------------
  // SUITE 4: E2E ChirpStack Uplink Webhook & Live Telemetry Ingestion
  // -------------------------------------------------------------
  console.log('\n[SUITE 4] ChirpStack Uplink Webhook Ingestion & Automatic Decode');

  // Payload: '2130028F011C' -> base64 'ITACjwEc'
  const base64Data = Buffer.from('2130028F011C', 'hex').toString('base64');
  assert.strictEqual(base64Data, 'ITACjwEc');

  const uplinkRes = await request('/api/v1/lorawan/chirpstack/uplink', {
    method: 'POST',
    headers: {
      'x-testing-webhook-token': WEBHOOK_TOKEN,
    },
    body: JSON.stringify({
      deviceInfo: {
        devEui: rdDevEui,
        deviceName: 'RD_ATH_E2E_03',
      },
      data: base64Data,
      fCnt: 1,
      fPort: 1,
      rxInfo: [
        {
          rssi: -72,
          snr: 8.8,
        },
      ],
      txInfo: {
        frequency: 923200000,
        modulation: {
          lora: { spreadingFactor: 7 },
        },
      },
    }),
  });
  check(
    'ChirpStack webhook accepts uplink payload (HTTP 200/201)',
    (uplinkRes.status === 200 || uplinkRes.status === 201) && uplinkRes.body?.success,
  );
  check('ChirpStack webhook generates packet ID', Boolean(uplinkRes.body?.data?.id));
  check('No decode error reported on uplink webhook', !uplinkRes.body?.data?.decodeError);

  // -------------------------------------------------------------
  // SUITE 5: Query Live Decoded Packets
  // -------------------------------------------------------------
  console.log('\n[SUITE 5] Live Decoded Packets Verification');

  // 5a. Query via device-payload plugin
  const payloadPacketsRes = await request(`/api/plugins/device-payload/packets?devEui=${rdDevEui}`);
  check(
    'device-payload packets endpoint returns records (HTTP 200)',
    payloadPacketsRes.status === 200 && payloadPacketsRes.body?.success && payloadPacketsRes.body?.total > 0,
  );

  const latestPacket = payloadPacketsRes.body?.data?.[0];
  check('Stored raw_payload matches 2130028F011C', latestPacket?.rawPayload === '2130028F011C');
  check('Decoded payload contains TEMPERATURE 28.4', latestPacket?.decodedPayload?.TEMPERATURE === 28.4);
  check('Decoded payload contains HUMIDITY 65.5', latestPacket?.decodedPayload?.HUMIDITY === 65.5);
  check('Decoded payload contains POWER_LEVEL 3', latestPacket?.decodedPayload?.POWER_LEVEL === 3);
  check('RF metadata stores RSSI -72 and SNR 8.8', latestPacket?.rssi === -72 && latestPacket?.snr === 8.8);

  // 5b. Query via rd-testing troubleshoot uplinks
  const rdUplinksRes = await request(`/api/plugins/rd-testing/troubleshoot/uplinks?devEui=${rdDevEui}`);
  check(
    'rd-testing troubleshoot uplinks returns decoded packets',
    rdUplinksRes.status === 200 && rdUplinksRes.body?.success && rdUplinksRes.body?.count > 0,
  );

  // -------------------------------------------------------------
  // SUITE 6: Negative & Edge Case Verification
  // -------------------------------------------------------------
  console.log('\n[SUITE 6] Negative Testing & Security Guards');

  // 6a. Invalid webhook token
  const badTokenRes = await request('/api/v1/lorawan/chirpstack/uplink', {
    method: 'POST',
    headers: { 'x-testing-webhook-token': 'wrong-secret-token' },
    body: JSON.stringify({ deviceInfo: { devEui: rdDevEui }, data: 'ITACjwEc' }),
  });
  check('Invalid webhook token rejected with 401 Unauthorized', badTokenRes.status === 401);

  // 6b. Invalid base64 payload
  const badB64Res = await request('/api/v1/lorawan/chirpstack/uplink', {
    method: 'POST',
    headers: { 'x-testing-webhook-token': WEBHOOK_TOKEN },
    body: JSON.stringify({ deviceInfo: { devEui: rdDevEui }, data: 'NOT_VALID_BASE_64!@#$' }),
  });
  check('Corrupted non-base64 payload rejected with 400 Bad Request', badB64Res.status === 400);

  // 6c. Missing deviceName on RD registration
  const missingNameRes = await request('/api/plugins/rd-testing/register-device-flow', {
    method: 'POST',
    body: JSON.stringify({ devEui: '1122334455667788' }),
  });
  check('Missing deviceName rejected with 400 Bad Request', missingNameRes.status === 400);

  console.log('\n================================================================');
  console.log(`ALL VERIFICATION TESTS COMPLETED: ${passed} / ${total} PASSED (100%)`);
  console.log('================================================================');
}

run().catch((err) => {
  console.error('\nE2E TEST SUITE RUNTIME ERROR:', err);
  process.exit(1);
});
