import 'reflect-metadata';
import * as assert from 'assert';
import { GlobalMemmapImportService } from '../src/backend/plugins/global-memmap-import.service';

type Row = Record<string, any>;

function makeFixtures() {
  const profiles: Row[] = [
    // LoRaWAN qualified
    {
      source_id: 'lorawan', version_id: '10', sheet: 'ATH-6', sku: 'WSLRW-ATH-06',
      fw_version: '6', hw_version: '1.0', status: 'Final', validation_status: 'PASS',
      register_count: 2, candidate: true, profile_hash: 'h1', metadata: { origin: 'global', fw_release_date: '2026-11-09', fw_release_date_sheet: '2026-11-09', fw_release_date_list: '2026-11-09', fw_release_date_status: 'PASS', fw_full_version: '6F1109' },
    },
    {
      source_id: 'lorawan', version_id: '10', sheet: 'ATH-6', sku: 'WSLRW-DI',
      fw_version: '3', hw_version: '1.0', status: 'Final', validation_status: 'PASS',
      register_count: 1, candidate: true, profile_hash: 'h2', metadata: { fw_release_date: '2026-11-09', fw_release_date_sheet: '2026-11-09', fw_release_date_list: '2026-11-09', fw_release_date_status: 'PASS', fw_full_version: '3F1109' },
    },
    // Sigfox qualified
    {
      source_id: 'sigfox', version_id: '20', sheet: 'AL-1', sku: 'WSSFC-ATH',
      fw_version: '2', hw_version: '1.0', status: 'Final', validation_status: 'PASS',
      register_count: 1, candidate: true, profile_hash: 'h3', metadata: { fw_release_date: '2026-11-09', fw_release_date_sheet: '2026-11-09', fw_release_date_list: '2026-11-09', fw_release_date_status: 'PASS', fw_full_version: '2F1109' },
    },
    // Excluded: Draft, Checked, warning, candidate=false, zero registers
    {
      source_id: 'lorawan', version_id: '10', sheet: 'DI-3', sku: 'OTHER-1',
      fw_version: '6', hw_version: '1.0', status: 'Draft', validation_status: 'PASS',
      register_count: 1, candidate: true, profile_hash: 'h4', metadata: null,
    },
    {
      source_id: 'lorawan', version_id: '10', sheet: 'ATH-6', sku: 'WSLRW-CHECKED',
      fw_version: '6', hw_version: '1.0', status: 'Checked', validation_status: 'PASS',
      register_count: 1, candidate: true, profile_hash: 'h5', metadata: null,
    },
    {
      source_id: 'lorawan', version_id: '10', sheet: 'ATH-6', sku: 'WSLRW-WARN',
      fw_version: '6', hw_version: '1.0', status: 'Final', validation_status: 'WARNING',
      register_count: 1, candidate: true, profile_hash: 'h6', metadata: null,
    },
    {
      source_id: 'lorawan', version_id: '10', sheet: 'ATH-6', sku: 'WSLRW-NOTCAND',
      fw_version: '6', hw_version: '1.0', status: 'Final', validation_status: 'PASS',
      register_count: 1, candidate: false, profile_hash: 'h7', metadata: null,
    },
    {
      source_id: 'lorawan', version_id: '10', sheet: 'ATH-6', sku: 'WSLRW-ZERO',
      fw_version: '6', hw_version: '1.0', status: 'Final', validation_status: 'PASS',
      register_count: 0, candidate: true, profile_hash: 'h8', metadata: null,
    },
    // Same sheet name ATH-6 under sigfox would be separated by source_id; here DI-3 is a non-qualifying draft check
    {
      source_id: 'lorawan', version_id: '10', sheet: 'DI-3', sku: 'OTHER-1',
      fw_version: '6', hw_version: '1.0', status: 'Draft', validation_status: 'PASS',
      register_count: 1, candidate: true, profile_hash: 'h9', metadata: null,
    },  ];

  const registers: Row[] = [
    // WSLRW-ATH-06 (no fc_write => read, preserves hex/format/range/default/downlink)
    {
      source_id: 'lorawan', version_id: '10', sheet: 'ATH-6', sku: 'WSLRW-ATH-06', fw_version: '6', hw_version: '1.0',
      source_row: 1, address: 303, address_hex: '0x012F', fc_read: '0x03', fc_write: null,
      register_count: '2', parameter: 'Temperature', value_range: '-40..85', default_value: { min: 0 },
      format: 'float32', downlink_flag: 'No', rd1: 'Yes', comment: 'Ambient', engineering: 'Yes',
      end_user: '0', full_template: 'Yes', raw_cells: { 'No.': '1' },
    },
    {
      source_id: 'lorawan', version_id: '10', sheet: 'ATH-6', sku: 'WSLRW-ATH-06', fw_version: '6', hw_version: '1.0',
      source_row: 2, address: 305, address_hex: '0x0131', fc_read: '0x03', fc_write: '0x06',
      register_count: '1', parameter: 'Humidity', value_range: '0..100', default_value: 50,
      format: 'uint16', downlink_flag: 'Yes', rd1: 'Yes', comment: 'RH', engineering: 'Yes',
      end_user: '50', full_template: 'Yes', raw_cells: { 'No.': '2' },
    },
    // WSLRW-DI (short_fw=3 also maps to EXTRA-3 => FW alias collision)
    {
      source_id: 'lorawan', version_id: '10', sheet: 'ATH-6', sku: 'WSLRW-DI', fw_version: '3', hw_version: '1.0',
      source_row: 1, address: 0, address_hex: '0x0000', fc_read: '0x03', fc_write: null,
      register_count: '1', parameter: 'DI Status', value_range: '0..1', default_value: 0,
      format: 'uint16', downlink_flag: 'No', rd1: 'Yes', comment: 'Digital input', engineering: 'Yes',
      end_user: '0', full_template: 'Yes', raw_cells: { 'No.': '1' },
    },
    // WSSFC-ATH (Sigfox, 96 rows have no fc_write)
    {
      source_id: 'sigfox', version_id: '20', sheet: 'AL-1', sku: 'WSSFC-ATH', fw_version: '2', hw_version: '1.0',
      source_row: 1, address: 0, address_hex: '0x0000', fc_read: '0x03', fc_write: null,
      register_count: '1', parameter: 'Sigfox Temp', value_range: '-40..85', default_value: 0,
      format: 'int16', downlink_flag: 'No', rd1: 'Yes', comment: 'Sigfox', engineering: 'Yes',
      end_user: '0', full_template: 'Yes', raw_cells: { 'No.': '1' },
    },
  ];

  const itemCodes: Row[] = [
    { source_id: 'lorawan', version_id: '10', sheet: 'ATH-6', sku: 'WSLRW-ATH-06', fw_version: '6', hw_version: '1.0', item_code: 'ATH-6' },
    { source_id: 'lorawan', version_id: '10', sheet: 'ATH-6', sku: 'WSLRW-ATH-06', fw_version: '6', hw_version: '1.0', item_code: 'WSLRW-ATH-06' },
    { source_id: 'lorawan', version_id: '10', sheet: 'ATH-6', sku: 'WSLRW-DI', fw_version: '3', hw_version: '1.0', item_code: 'DI-3' },
    { source_id: 'sigfox', version_id: '20', sheet: 'AL-1', sku: 'WSSFC-ATH', fw_version: '2', hw_version: '1.0', item_code: 'WSSFC-ATH' },
  ];

  return { profiles, registers, itemCodes };
}

function makeDataSource(fixtures: ReturnType<typeof makeFixtures>) {
  const runtimeProfiles: Row[] = [
    { id: 'manual-1', item_code: 'MANUAL-1', fw_version: '7F0121', short_fw: '7', sku: 'MANUAL-1', source_type: 'manual', global_profile_key: null, source_id: null, version_id: null },
  ];
  const runtimeRegisters: Row[] = [{ id: 'reg-manual', profile_id: 'manual-1' }];
  const calls: string[] = [];

  const dbInfo = {
    current_database: 'itest_platform',
    current_user: 'memmap_importer',
    has_global: true,
    has_runtime: true,
    can_insert_profiles: true,
    can_insert_registers: true,
    can_update_profiles: false,
    can_delete_profiles: false,
  };
  const query = async (sql: string, params?: any[]) => {
    calls.push(sql);
    if (sql.includes('current_database() AS current_database')) return [dbInfo];
    if (sql.trim() === 'SELECT current_user') return [{ current_user: dbInfo.current_user }];
    if (sql.includes('FROM memmap_global.firmware_profiles') && sql.includes('GROUP BY')) {
      const filtered = fixtures.profiles.filter((p) => p.candidate === true && p.status === 'Final' && p.validation_status === 'PASS' && p.register_count > 0);
      const map = new Map<string, { connectivity: string; source_id: string; sheet: string; profiles: number; registers: number; item_codes: number }>();
      for (const p of filtered) {
        const key = `${p.source_id}/${p.sheet}`;
        const current = map.get(key) || {
          connectivity: ['lorawan', 'sigfox'].includes(String(p.source_id).toLowerCase().trim())
            ? (String(p.source_id).toLowerCase().trim() === 'lorawan' ? 'LoRaWAN' : 'Sigfox')
            : 'UNKNOWN',
          source_id: p.source_id,
          sheet: p.sheet,
          profiles: 0,
          registers: 0,
          item_codes: 0,
        };
        current.profiles += 1;
        current.registers += Number(p.register_count || 0);
        map.set(key, current);
      }
      return [...map.values()];
    }
    if (sql.includes('FROM memmap_global.firmware_profiles')) {
      return fixtures.profiles.filter((p) => p.candidate === true && p.status === 'Final' && p.validation_status === 'PASS' && p.register_count > 0);
    }
    if (sql.includes('FROM memmap_global.latest_registers')) return fixtures.registers;
    if (sql.includes('FROM memmap_global.latest_item_codes')) return fixtures.itemCodes;
    if (sql.includes('COUNT(*)::int AS count FROM memmap_global.latest_item_codes')) return [{ count: fixtures.itemCodes.length }];
    if (sql.includes('FROM memmap_manager.memmap_profiles') && sql.includes('SELECT id, item_code')) {
      return runtimeProfiles.map((p) => ({
        id: p.id,
        item_code: p.item_code ?? p.itemCode ?? null,
        fw_version: p.fw_version ?? p.fwVersion ?? null,
        short_fw: p.short_fw ?? p.shortFw ?? null,
        sku: p.sku ?? null,
        source_type: p.source_type ?? p.sourceType ?? null,
        global_profile_key: p.global_profile_key ?? p.globalProfileKey ?? null,
        source_id: p.source_id ?? p.sourceId ?? null,
        version_id: p.version_id ?? p.versionId ?? null,
      }));
    }
    if (sql.includes('SELECT COUNT(*)::int FROM memmap_manager.memmap_profiles')) {
      return [{ profiles: runtimeProfiles.length, registers: runtimeRegisters.length }];
    }
    return [];
  };

  const profileRepo = {
    findOne: async ({ where }: any) => runtimeProfiles.find((p) => p.global_profile_key === where.globalProfileKey) || null,
    create: (dto: any) => ({ id: `glob-${runtimeProfiles.length + 1}`, ...dto }),
    save: async (entity: any) => { runtimeProfiles.push(entity); return entity; },
  };
  const registerRepo = {
    create: (dtos: any[]) => dtos.map((dto) => ({ id: `reg-${Math.random()}`, ...dto })),
    save: async (entities: any[]) => { runtimeRegisters.push(...entities); return entities; },
  };
  const manager = {
    getRepository: (target: any) => {
      if (target?.name === 'MemmapProfileEntity') return profileRepo;
      if (target?.name === 'MemmapRegisterEntity') return registerRepo;
      throw new Error(`Unexpected repository target: ${target?.name}`);
    },
  };
  const source: any = {
    isInitialized: true,
    options: { username: 'memmap_importer' },
    query,
    transaction: async (cb: any) => cb(manager),
  };
  return { source, runtimeProfiles, runtimeRegisters, calls, dbInfo };
}

async function runTests() {
  // Offline real TypeORM metadata build (no DB connection): reproduces the
  // "No metadata for MemmapProfileEntity was found" failure if entities are missing.
  const { DataSource } = require('typeorm');
  const { ConnectionMetadataBuilder } = require('typeorm/connection/ConnectionMetadataBuilder');
  const { EntityMetadataValidator } = require('typeorm/metadata-builder/EntityMetadataValidator');
  const { MemmapProfileEntity } = require('../src/backend/core-models/memmap-profile.entity');
  const { MemmapRegisterEntity } = require('../src/backend/core-models/memmap-register.entity');
  const opts = new GlobalMemmapImportService().buildImporterDataSourceOptions();
  assert.deepStrictEqual(opts.entities, [MemmapProfileEntity, MemmapRegisterEntity]);
  assert.strictEqual(opts.synchronize, false);
  assert.strictEqual(opts.migrationsRun, false);
  const dsMeta: any = new DataSource(opts as any);
  const metadatas = await new ConnectionMetadataBuilder(dsMeta).buildEntityMetadatas(opts.entities);
  new EntityMetadataValidator().validateMany(metadatas, dsMeta.driver);
  Object.assign(dsMeta, {
    entityMetadatas: metadatas,
    entityMetadatasMap: new Map(metadatas.map((m: any) => [m.target, m])),
  });
  assert.strictEqual(dsMeta.getRepository(MemmapProfileEntity).metadata.name, 'MemmapProfileEntity');
  assert.strictEqual(dsMeta.getRepository(MemmapRegisterEntity).metadata.name, 'MemmapRegisterEntity');
  const profileColumns = dsMeta.getRepository(MemmapProfileEntity).metadata.columns.map((c: any) => c.databaseName);
  for (const col of ['source_type', 'source_id', 'version_id', 'source_sheet', 'source_fw_version',
    'source_hw_version', 'source_profile_hash', 'source_connectivity', 'source_metadata',
    'item_code_aliases', 'global_profile_key', 'date_create', 'fw_version', 'short_fw', 'long_fw']) {
    assert.ok(profileColumns.includes(col), `runtime schema column missing from entity metadata: ${col}`);
  }
  console.log('REAL TYPEORM METADATA OK: both entities + relation + runtime columns validated');

  const service = new GlobalMemmapImportService();
  const fixtures = makeFixtures();
  const { source, runtimeProfiles, runtimeRegisters, calls, dbInfo } = makeDataSource(fixtures);
  // Inject mock pool so run()/getEligible() use it without touching a real DB.
  (service as any).importerPool = source;
  const savedEnv = { ...process.env };
  const resetEnv = () => {
    delete process.env.ITEST_GLOBAL_MEMMAP_IMPORT_ENABLED;
    delete process.env.ITEST_GLOBAL_MEMMAP_TARGET_DB;
    delete process.env.ITEST_GLOBAL_MEMMAP_USER;
    delete process.env.ITEST_GLOBAL_MEMMAP_PASSWORD;
    Object.assign(process.env, savedEnv);
  };
  const enableCommit = () => {
    process.env.ITEST_GLOBAL_MEMMAP_IMPORT_ENABLED = 'true';
    process.env.ITEST_GLOBAL_MEMMAP_TARGET_DB = 'itest_platform';
    process.env.ITEST_GLOBAL_MEMMAP_USER = 'memmap_importer';
    process.env.ITEST_GLOBAL_MEMMAP_PASSWORD = 'test-only-no-secret';
  };

  // 1. Snapshot is dynamic, not hardcoded; bySheet keyed by source_id/sheet.
  const snapshot = await service.getEligible();
  console.log('SNAPSHOT:', JSON.stringify(snapshot));
  assert.strictEqual(snapshot.candidateProfiles, 3);
  assert.strictEqual(snapshot.loraProfiles, 2);
  assert.strictEqual(snapshot.sigfoxProfiles, 1);
  assert.strictEqual(snapshot.runtimeProfiles, 1);
  assert.strictEqual(snapshot.bySheet['lorawan/ATH-6'], 2);
  assert.strictEqual(snapshot.bySheet['sigfox/AL-1'], 1);

  // 2. Dry-run never writes, reports "Would insert", and plan count matches candidates.
  const dry = await service.run('dry-run', { username: 'tester' }, { expectedCandidateProfiles: 3 });
  assert.strictEqual(dry.plans.length, dry.snapshot.candidateProfiles);
  assert.ok(dry.message.includes('Would insert'));
  assert.ok(dry.message.includes('0 rows actually written'));
  console.log('DRY PLANS:', dry.plans.map((p) => `${p.itemCode}:${p.status}:${p.reason || ''}`).join(' | '));
  assert.strictEqual(dry.success, true);
  assert.strictEqual(dry.blocked, false);
  assert.strictEqual(dry.transactionCommitted, false);
  assert.strictEqual(dry.counts.eligible, 3);
  assert.strictEqual(dry.counts.inserted, 3);
  assert.strictEqual(dry.counts.insertedRegisters, 4);
  assert.strictEqual(dry.counts.conflict, 0);
  assert.strictEqual(runtimeProfiles.length, 1);
  assert.strictEqual(runtimeRegisters.length, 1);

  // 3. Default is preview-only; commit without server env is blocked.
  const blockedDefault = await service.run('commit', undefined, { expectedCandidateProfiles: 3 });
  assert.strictEqual(blockedDefault.blocked, true);
  assert.ok(blockedDefault.message.includes('preview-only'));
  assert.strictEqual(blockedDefault.transactionCommitted, false);
  assert.strictEqual(runtimeProfiles.length, 1);

  // 4. Commit with server env opt-in + target DB match + insert-only privileges.
  enableCommit();
  const committed = await service.run('commit', { username: 'tester' }, { expectedCandidateProfiles: 3 });
  assert.strictEqual(committed.success, true);
  assert.strictEqual(committed.transactionCommitted, true);
  assert.strictEqual(committed.counts.inserted, 3);
  assert.strictEqual(committed.counts.insertedRegisters, 4);
  assert.strictEqual(runtimeProfiles.length, 4);
  assert.strictEqual(runtimeRegisters.length, 5);

  const inserted = runtimeProfiles.find((p) => p.itemCode === 'WSLRW-ATH-06');
  assert.ok(inserted, 'LoRaWAN profile inserted');
  assert.strictEqual(inserted.sourceType, 'memmap_global');
  assert.deepStrictEqual(inserted.itemCodeAliases, ['ATH-6', 'WSLRW-ATH-06']);
  assert.strictEqual(inserted.sourceHwVersion, '1.0');
  assert.strictEqual(inserted.sourceProfileHash, 'h1');
  assert.strictEqual(inserted.sourceConnectivity, 'LoRaWAN');
  assert.ok(inserted.globalProfileKey);

  const regs = runtimeRegisters.filter((r) => r.profileId === inserted.id);
  assert.strictEqual(regs.length, 2);
  assert.strictEqual(regs[0].address, 303);
  assert.strictEqual(regs[0].modbusRegisterHex, '0x012F');
  assert.strictEqual(regs[0].accessMode, 'read', 'Empty fc_write must not imply write permission');
  assert.strictEqual(regs[0].format, 'float32');
  assert.strictEqual(regs[0].range, '-40..85');
  assert.strictEqual(regs[0].endUserDefault, '0');
  assert.strictEqual(regs[0].downlink5, 'No');
  assert.strictEqual(regs[1].accessMode, 'readwrite', 'Read + write FC => readwrite');
  assert.strictEqual(regs[1].numRegisters, 1);

  const sigfox = runtimeProfiles.find((p) => p.itemCode === 'WSSFC-ATH');
  assert.ok(sigfox);
  assert.strictEqual(sigfox.sourceConnectivity, 'Sigfox');

  // 5. Second commit is idempotent (no duplicates).
  const before = calls.length;
  const repeat = await service.run('commit', { username: 'tester' }, { expectedCandidateProfiles: 3 });
  console.log('REPEAT PLANS:', repeat.plans.map((p) => `${p.itemCode}:${p.status}:${p.reason || ''}`).join(' | '));
  assert.strictEqual(repeat.success, true);
  assert.strictEqual(repeat.counts.inserted, 0);
  assert.strictEqual(repeat.counts.skipped, 3);
  assert.strictEqual(runtimeProfiles.length, 4);
  assert.strictEqual(runtimeRegisters.length, 5);
  assert.ok(calls.length > before, 'Snapshot re-checked on second import');

  // 6. FW alias collision: same (item_code alias, short_fw) maps to multiple candidate profiles => conflict.
  const collisionFixtures = makeFixtures();
  collisionFixtures.profiles.push({
    source_id: 'lorawan', version_id: '10', sheet: 'ATH-6', sku: 'WSLRW-DI',
    fw_version: '6', hw_version: '1.0', status: 'Final', validation_status: 'PASS',
    register_count: 1, candidate: true, profile_hash: 'h10', metadata: { fw_release_date: '2026-11-09', fw_release_date_sheet: '2026-11-09', fw_release_date_list: '2026-11-09', fw_release_date_status: 'PASS', fw_full_version: '6F1109' },
  });
  collisionFixtures.registers.push({
    source_id: 'lorawan', version_id: '10', sheet: 'ATH-6', sku: 'WSLRW-DI', fw_version: '6', hw_version: '1.0',
    source_row: 1, address: 0, address_hex: '0x0000', fc_read: '0x03', fc_write: null,
    register_count: '1', parameter: 'DI Alt', value_range: '0..1', default_value: 0,
    format: 'uint16', downlink_flag: 'No', rd1: 'Yes', comment: 'Alt', engineering: 'Yes',
    end_user: '0', full_template: 'Yes', raw_cells: { 'No.': '1' },
  });
  collisionFixtures.itemCodes.push({
    source_id: 'lorawan', version_id: '10', sheet: 'ATH-6', sku: 'WSLRW-DI', fw_version: '6', hw_version: '1.0', item_code: 'ATH-6',
  });
  const collisionDs = makeDataSource(collisionFixtures);
  (service as any).importerPool = collisionDs.source;
  const conflict = await service.run('dry-run');
  const conflictPlan = conflict.plans.find((p) => p.itemCode === 'WSLRW-ATH-06');
  assert.strictEqual(conflictPlan?.status, 'conflict');
  assert.ok(conflictPlan?.reason?.includes('maps to 2 candidate profiles'));
  assert.strictEqual(conflict.counts.conflict, 2);

  // 7. Existing manual profile with long fw_version (7F0121) + short_fw (7) + alias item_code must conflict
  //    against source profile with fw_version='7' (the real false-negative case).
  const manualFixtures = makeFixtures();
  const manualDs = makeDataSource(manualFixtures);
  (service as any).importerPool = manualDs.source;
  manualDs.runtimeProfiles.push({
    id: 'manual-2', item_code: 'ATH-6', fw_version: '7F0121', short_fw: '7',
    sku: 'WSLRW-ATH-07', source_type: 'manual', global_profile_key: null,
  });
  // Source profile whose short_fw matches the manual short_fw '7'
  manualFixtures.profiles.push({
    source_id: 'lorawan', version_id: '10', sheet: 'ATH-6', sku: 'WSLRW-ATH-07',
    fw_version: '7', hw_version: '1.0', status: 'Final', validation_status: 'PASS',
    register_count: 1, candidate: true, profile_hash: 'h7m', metadata: { fw_release_date: '2026-11-09', fw_release_date_sheet: '2026-11-09', fw_release_date_list: '2026-11-09', fw_release_date_status: 'PASS', fw_full_version: '7F1109' },
  });
  manualFixtures.registers.push({
    source_id: 'lorawan', version_id: '10', sheet: 'ATH-6', sku: 'WSLRW-ATH-07', fw_version: '7', hw_version: '1.0',
    source_row: 1, address: 0, address_hex: '0x0000', fc_read: '0x03', fc_write: null,
    register_count: '1', parameter: 'ATH7', value_range: '0..1', default_value: 0,
    format: 'uint16', downlink_flag: 'No', rd1: 'Yes', comment: 'ATH7', engineering: 'Yes',
    end_user: '0', full_template: 'Yes', raw_cells: { 'No.': '1' },
  });
  manualFixtures.itemCodes.push({
    source_id: 'lorawan', version_id: '10', sheet: 'ATH-6', sku: 'WSLRW-ATH-07', fw_version: '7', hw_version: '1.0', item_code: 'ATH-6',
  });
  const manualConflict = await service.run('dry-run');
  const manualPlan = manualConflict.plans.find((p) => p.itemCode === 'WSLRW-ATH-07');
  assert.strictEqual(manualPlan?.status, 'conflict');
  assert.ok(manualPlan?.reason?.includes('short_fw 7') || manualPlan?.reason?.includes('item_code + short_fw'));
  assert.ok(manualPlan?.reason?.includes('manual data protected'));

  // 7a. Full fw_version mismatch but short_fw match still conflicts.
  const shortOnlyFixtures = makeFixtures();
  const shortOnlyDs = makeDataSource(shortOnlyFixtures);
  (service as any).importerPool = shortOnlyDs.source;
  shortOnlyDs.runtimeProfiles.push({
    id: 'manual-3', item_code: 'ATH-6', fw_version: '6F0121', short_fw: '6',
    sku: 'WSLRW-ATH-06', source_type: 'manual', global_profile_key: null,
  });
  const shortOnly = await service.run('dry-run');
  const shortPlan = shortOnly.plans.find((p) => p.itemCode === 'WSLRW-ATH-06');
  assert.strictEqual(shortPlan?.status, 'conflict');
  assert.ok(shortPlan?.reason?.includes('short_fw') || shortPlan?.reason?.includes('fw_version'));
  assert.ok(shortOnly.plans.find((p) => p.itemCode === 'WSSFC-ATH')?.status === 'insert');

  // 7b. Conflict blocks commit without explicit skip+confirm.
  const manualCommit = await service.run('commit');
  assert.strictEqual(manualCommit.blocked, true);
  assert.strictEqual(manualCommit.transactionCommitted, false);
  assert.strictEqual(manualDs.runtimeProfiles.length, 2);

  // 7c. With skipConflicts + confirmSkipConflicts, only clean profiles are inserted.
  const skipped = await service.run('commit', { username: 'tester' }, {
    skipConflicts: true,
    confirmSkipConflicts: true,
  });
  assert.strictEqual(skipped.success, true);
  assert.strictEqual(skipped.transactionCommitted, true);
  assert.strictEqual(skipped.counts.inserted, 2);
  assert.strictEqual(skipped.counts.conflict, 0);
  assert.strictEqual(skipped.counts.error, 0);
  assert.strictEqual(skipped.counts.skipped, 1);
  assert.strictEqual(manualDs.runtimeProfiles.length, 2);

  // 8. DB guards: current_database mismatch, missing schemas, missing INSERT, UPDATE/DELETE privilege.
  const mismatchDs = makeDataSource(makeFixtures());
  (service as any).importerPool = mismatchDs.source;
  mismatchDs.dbInfo.current_database = 'other_db';
  const mismatch = await service.run('commit');
  assert.strictEqual(mismatch.blocked, true);
  assert.ok(mismatch.message.includes('Target database mismatch'));
  assert.strictEqual(mismatchDs.runtimeProfiles.length, 1);

  const noInsertDs = makeDataSource(makeFixtures());
  (service as any).importerPool = noInsertDs.source;
  noInsertDs.dbInfo.can_insert_profiles = false;
  const noInsert = await service.run('commit');
  assert.strictEqual(noInsert.blocked, true);
  assert.ok(noInsert.message.includes('Missing INSERT privilege'));

  const hasUpdateDs = makeDataSource(makeFixtures());
  (service as any).importerPool = hasUpdateDs.source;
  hasUpdateDs.dbInfo.can_update_profiles = true;
  const hasUpdate = await service.run('commit');
  assert.strictEqual(hasUpdate.blocked, true);
  assert.ok(hasUpdate.message.includes('strictly insert-only role'));

  const noSchemaDs = makeDataSource(makeFixtures());
  (service as any).importerPool = noSchemaDs.source;
  noSchemaDs.dbInfo.has_global = false;
  const noSchema = await service.run('commit');
  assert.strictEqual(noSchema.blocked, true);
  assert.ok(noSchema.message.includes('both exist'));

  // 8b. Client-supplied databaseName / requireDevDatabase cannot override server config.
  const spoofed = await service.run('commit', undefined, {
    configuredDatabaseName: 'itest_dev',
    expectedCandidateProfiles: 3,
  } as any);
  assert.strictEqual(spoofed.blocked, true);

  // 9. Uninitialized runtime schema blocks.
  const emptyDs = makeDataSource(makeFixtures());
  (service as any).importerPool = emptyDs.source;
  emptyDs.runtimeProfiles.length = 0;
  emptyDs.runtimeRegisters.length = 0;
  const empty = await service.run('commit');
  assert.strictEqual(empty.blocked, true);
  assert.ok(empty.message.includes('migration 007'));

  // 9b. Dedicated pool config: no fallback to main DB credentials, safe error when missing.
  const poolService = new GlobalMemmapImportService();
  delete process.env.ITEST_GLOBAL_MEMMAP_IMPORT_ENABLED;
  assert.strictEqual(poolService.getCommitCapability().commitEnabled, false);
  process.env.ITEST_GLOBAL_MEMMAP_IMPORT_ENABLED = 'true';
  assert.strictEqual(poolService.getCommitCapability().commitEnabled, true);
  delete process.env.ITEST_GLOBAL_MEMMAP_USER;
  delete process.env.ITEST_GLOBAL_MEMMAP_PASSWORD;
  process.env.DB_HOST = '127.0.0.1';
  process.env.DB_PORT = '5432';
  process.env.DB_NAME = 'itest_platform';
  process.env.DB_USERNAME = 'itest_system_user';
  process.env.DB_PASSWORD = 'should-never-be-used';
  await assert.rejects(() => poolService.getImporterPool(), /ITEST_GLOBAL_MEMMAP_USER=memmap_importer/);
  process.env.ITEST_GLOBAL_MEMMAP_USER = 'itest_system_user';
  process.env.ITEST_GLOBAL_MEMMAP_PASSWORD = 'should-never-be-used';
  await assert.rejects(() => poolService.getImporterPool(), /ITEST_GLOBAL_MEMMAP_USER=memmap_importer/);
  process.env.ITEST_GLOBAL_MEMMAP_USER = 'memmap_importer';
  delete process.env.ITEST_GLOBAL_MEMMAP_PASSWORD;
  await assert.rejects(() => poolService.getImporterPool(), /ITEST_GLOBAL_MEMMAP_PASSWORD/);

  // 10. Wrong current_user blocks commit.
  const wrongUserDs = makeDataSource(makeFixtures());
  wrongUserDs.dbInfo.current_user = 'itest_system_user';
  (service as any).importerPool = wrongUserDs.source;
  const wrongUser = await service.run('commit');
  assert.strictEqual(wrongUser.blocked, true);
  assert.ok(wrongUser.message.includes('current_user = memmap_importer'));

  // 11. Same sheet name across different source_id stays separated by source_id.
  const crossSourceFixtures = makeFixtures();
  crossSourceFixtures.profiles.push({
    source_id: 'sigfox', version_id: '20', sheet: 'ATH-6', sku: 'WSSFC-AL',
    fw_version: '4', hw_version: '1.0', status: 'Final', validation_status: 'PASS',
    register_count: 1, candidate: true, profile_hash: 'h11', metadata: { fw_release_date: '2026-11-09', fw_release_date_sheet: '2026-11-09', fw_release_date_list: '2026-11-09', fw_release_date_status: 'PASS', fw_full_version: '4F1109' },
  });
  crossSourceFixtures.registers.push({
    source_id: 'sigfox', version_id: '20', sheet: 'ATH-6', sku: 'WSSFC-AL', fw_version: '4', hw_version: '1.0',
    source_row: 1, address: 0, address_hex: '0x0000', fc_read: '0x03', fc_write: null,
    register_count: '1', parameter: 'Sigfox AL', value_range: '0..1', default_value: 0,
    format: 'uint16', downlink_flag: 'No', rd1: 'Yes', comment: 'AL', engineering: 'Yes',
    end_user: '0', full_template: 'Yes', raw_cells: { 'No.': '1' },
  });
  crossSourceFixtures.itemCodes.push({
    source_id: 'sigfox', version_id: '20', sheet: 'ATH-6', sku: 'WSSFC-AL', fw_version: '4', hw_version: '1.0', item_code: 'AL-1',
  });
  const crossDs = makeDataSource(crossSourceFixtures);
  (service as any).importerPool = crossDs.source;
  const cross = await service.run('dry-run');
  assert.strictEqual(cross.snapshot.candidateProfiles, 4);
  assert.strictEqual(cross.snapshot.loraProfiles, 2);
  assert.strictEqual(cross.snapshot.sigfoxProfiles, 2);
  assert.strictEqual(cross.snapshot.bySheet['sigfox/ATH-6'], 1);
  assert.strictEqual(cross.snapshot.bySheet['lorawan/ATH-6'], 2);
  assert.strictEqual(cross.plans.length, 4);
  assert.strictEqual(cross.plans.find((p) => p.itemCode === 'WSSFC-AL')?.connectivity, 'Sigfox');
  assert.strictEqual(cross.plans.find((p) => p.itemCode === 'WSLRW-ATH-06')?.connectivity, 'LoRaWAN');
  assert.strictEqual(cross.counts.inserted, 4);

  // 12. Unknown source_id is reported as error, never treated as Sigfox.
  const unknownFixtures = makeFixtures();
  unknownFixtures.profiles.push({
    source_id: 'UNKNOWN-SRC', version_id: '30', sheet: 'ATH-6', sku: 'MYSTERY-1',
    fw_version: '1', hw_version: '1.0', status: 'Final', validation_status: 'PASS',
    register_count: 1, candidate: true, profile_hash: 'h12', metadata: null,
  });
  const unknownDs = makeDataSource(unknownFixtures);
  (service as any).importerPool = unknownDs.source;
  const unknown = await service.run('dry-run');
  assert.strictEqual(unknown.blocked, true);
  assert.ok(unknown.message.includes('Unknown source_id'));
  assert.strictEqual(unknown.counts.error, 1);
  assert.strictEqual(unknown.plans.length, 0);
  assert.strictEqual(unknownDs.runtimeProfiles.length, 1);

  // 13. Release-date validation: 2F1109, leading zeros, multi-digit short, year preservation.
  const dateFixtures = makeFixtures();
  dateFixtures.profiles[0].fw_version = '2';
  dateFixtures.profiles[0].metadata = {
    fw_release_date: '2026-11-09', fw_release_date_sheet: '2026-11-09',
    fw_release_date_list: '2026-11-09', fw_release_date_status: 'PASS', fw_full_version: '2F1109',
  };
  dateFixtures.profiles[1].fw_version = '002';
  dateFixtures.profiles[1].metadata = {
    fw_release_date: '2026-01-05', fw_release_date_sheet: '2026-01-05',
    fw_release_date_list: '2026-01-05', fw_release_date_status: 'PASS', fw_full_version: '002F0105',
  };
  dateFixtures.profiles[2].fw_version = '12';
  dateFixtures.profiles[2].metadata = {
    fw_release_date: '2026-12-31', fw_release_date_sheet: '2026-12-31',
    fw_release_date_list: '2026-12-31', fw_release_date_status: 'PASS', fw_full_version: '12F1231',
  };
  const dateDs = makeDataSource(dateFixtures);
  (service as any).importerPool = dateDs.source;
  const dateRes = await service.run('dry-run');
  assert.strictEqual(dateRes.blocked, false);
  const p2 = dateRes.plans.find((p) => p.itemCode === 'WSLRW-ATH-06');
  assert.strictEqual(p2?.shortFw, '2');
  assert.strictEqual(p2?.fwVersion, '2F1109');
  assert.strictEqual(p2?.fwReleaseDate, '2026-11-09');
  assert.strictEqual(p2?.fwReleaseDateStatus, 'PASS');
  const pLeading = dateRes.plans.find((p) => p.itemCode === 'WSLRW-DI');
  assert.strictEqual(pLeading?.shortFw, '002');
  assert.strictEqual(pLeading?.fwVersion, '002F0105');
  const pMulti = dateRes.plans.find((p) => p.itemCode === 'WSSFC-ATH');
  assert.strictEqual(pMulti?.shortFw, '12');
  assert.strictEqual(pMulti?.fwVersion, '12F1231');

  // 14. Invalid / leap / mismatch / missing dates are blocked from insert.
  for (const bad of [
    { iso: '2026-02-29', status: 'PASS', full: '2F0229', expect: 'INVALID' },
    { iso: '2026-11-09', status: 'PASS', full: '2F1110', expect: 'MISMATCH' },
    { iso: '2026-11-09', status: 'MISSING', full: null, expect: 'MISSING' },
    { iso: '2026-11-09', status: 'INVALID', full: null, expect: 'INVALID' },
    { iso: '2026-11-09', status: 'MISMATCH', full: null, expect: 'MISMATCH' },
    { iso: '2026-11-09', status: 'INVALID_SHORT_FW', full: null, expect: 'INVALID_SHORT_FW' },
  ]) {
    const f = makeFixtures();
    f.profiles[0].fw_version = '2';
    f.profiles[0].metadata = {
      fw_release_date: bad.iso, fw_release_date_sheet: bad.iso, fw_release_date_list: bad.iso,
      fw_release_date_status: bad.status,
      fw_full_version: bad.full || '2F1109',
    };
    const ds = makeDataSource(f);
    (service as any).importerPool = ds.source;
    const res = await service.run('dry-run');
    const badPlan = res.plans.find((p) => p.itemCode === 'WSLRW-ATH-06');
    assert.strictEqual(badPlan?.status, 'error', `expected error for ${bad.iso}/${bad.status}`);
    assert.strictEqual(badPlan?.fwReleaseDateStatus, bad.expect);
    assert.ok(badPlan?.reason?.includes('blocked from insert'));
    assert.strictEqual(ds.runtimeProfiles.length, 1);
  }

  // 14b. Missing any required metadata field fails closed; sheet/list mismatch fails.
  for (const drop of ['fw_release_date', 'fw_release_date_sheet', 'fw_release_date_list', 'fw_full_version', 'fw_release_date_status']) {
    const f = makeFixtures();
    const meta: Record<string, unknown> = {
      fw_release_date: '2026-11-09', fw_release_date_sheet: '2026-11-09',
      fw_release_date_list: '2026-11-09', fw_release_date_status: 'PASS', fw_full_version: '6F1109',
    };
    delete meta[drop];
    f.profiles[0].metadata = meta;
    const ds = makeDataSource(f);
    (service as any).importerPool = ds.source;
    const res = await service.run('dry-run');
    const plan = res.plans.find((p) => p.itemCode === 'WSLRW-ATH-06');
    assert.strictEqual(plan?.status, 'error', `missing ${drop} must fail closed`);
    assert.strictEqual(plan?.fwReleaseDateStatus, 'MISSING');
  }
  for (const field of ['fw_release_date_sheet', 'fw_release_date_list']) {
    const f = makeFixtures();
    f.profiles[0].metadata = {
      fw_release_date: '2026-11-09', fw_release_date_sheet: '2026-11-09',
      fw_release_date_list: '2026-11-09', fw_release_date_status: 'PASS', fw_full_version: '6F1109',
      [field]: '2026-11-10',
    };
    const ds = makeDataSource(f);
    (service as any).importerPool = ds.source;
    const res = await service.run('dry-run');
    assert.strictEqual(res.plans.find((p) => p.itemCode === 'WSLRW-ATH-06')?.fwReleaseDateStatus, 'MISMATCH');
  }

  // 15. Release-date errors cannot be skipped in actual commit.
  const badCommitFixtures = makeFixtures();
  badCommitFixtures.profiles[0].metadata = { fw_release_date: '2026-02-29', fw_release_date_sheet: '2026-02-29', fw_release_date_list: '2026-02-29', fw_release_date_status: 'PASS', fw_full_version: '6F0229' };
  const badCommitDs = makeDataSource(badCommitFixtures);
  (service as any).importerPool = badCommitDs.source;
  const badCommit = await service.run('commit', { username: 'tester' }, {
    skipConflicts: true, confirmSkipConflicts: true,
  });
  assert.strictEqual(badCommit.blocked, true);
  assert.ok(badCommit.message.includes('failed release-date validation'));
  assert.strictEqual(badCommit.transactionCommitted, false);
  assert.strictEqual(badCommitDs.runtimeProfiles.length, 1);

  // 16. Actual commit inserts only valid profiles, stores full FW + release date, rollback on error, repeat dry-run clean.
  const txFixtures = makeFixtures();
  const txDs = makeDataSource(txFixtures);
  (service as any).importerPool = txDs.source;
  const txCommit = await service.run('commit', { username: 'tester' }, { expectedCandidateProfiles: 3 });
  assert.strictEqual(txCommit.success, true);
  assert.strictEqual(txCommit.transactionCommitted, true);
  assert.strictEqual(txCommit.counts.inserted, 3);
  const txProfile = txDs.runtimeProfiles.find((p) => p.itemCode === 'WSLRW-ATH-06');
  assert.strictEqual(txProfile?.fwVersion, '6F1109');
  assert.strictEqual(txProfile?.shortFw, '6');
  assert.strictEqual(txProfile?.longFw, '6F1109');
  assert.strictEqual(txProfile?.sourceMetadata?.fw_release_date, '2026-11-09');
  assert.strictEqual(txProfile?.sourceMetadata?.fw_full_version, '6F1109');
  const repeatDry = await service.run('dry-run', { username: 'tester' }, { expectedCandidateProfiles: 3 });
  assert.strictEqual(repeatDry.counts.inserted, 0);
  assert.strictEqual(repeatDry.counts.skipped, 3);
  assert.strictEqual(txDs.runtimeProfiles.length, 4);

  // 16b. Transaction rollback on save failure leaves runtime untouched.
  const failDs = makeDataSource(makeFixtures());
  failDs.source.transaction = async (cb: any) => {
    const result = await cb({
      getRepository: (target: any) => {
        if (target?.name === 'MemmapProfileEntity') return {
          findOne: async () => null,
          create: (dto: any) => dto,
          save: async () => { throw new Error('simulated insert failure'); },
        };
        return failDs.source.transaction;
      },
    });
    return result;
  };
  (service as any).importerPool = failDs.source;
  const failed = await service.run('commit', { username: 'tester' }, { expectedCandidateProfiles: 3 });
  assert.strictEqual(failed.transactionCommitted, false);
  assert.strictEqual(failDs.runtimeProfiles.length, 1);

  resetEnv();
  console.log('ALL GLOBAL MEMMAP IMPORT TESTS PASSED');
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
