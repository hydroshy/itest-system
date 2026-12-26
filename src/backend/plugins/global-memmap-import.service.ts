import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { MemmapProfileEntity } from '../core-models/memmap-profile.entity';
import { MemmapRegisterEntity } from '../core-models/memmap-register.entity';

export type GlobalImportMode = 'dry-run' | 'commit';
export type GlobalConnectivity = 'LoRaWAN' | 'Sigfox';

export interface GlobalSnapshot {
  candidateProfiles: number;
  loraProfiles: number;
  sigfoxProfiles: number;
  bySheet: Record<string, number>;
  registerRows: number;
  itemCodeRows: number;
  runtimeProfiles: number;
  runtimeRegisters: number;
}

export interface GlobalImportCounts {
  eligible: number;
  inserted: number;
  insertedRegisters: number;
  skipped: number;
  conflict: number;
  error: number;
}

export interface GlobalProfilePlan {
  key: string;
  status: 'insert' | 'skip-duplicate' | 'skipped-conflict' | 'conflict' | 'error';
  connectivity: GlobalConnectivity;
  itemCode: string;
  itemCodeAliases: string[];
  profileName: string;
  fwVersion: string | null;
  shortFw: string | null;
  hwVersion: string | null;
  sourceId: string;
  versionId: string;
  sheet: string;
  sku: string;
  profileHash: string | null;
  registerCount: number;
  fwReleaseDate: string | null;
  fwReleaseDateStatus: string | null;
  reason?: string;
}

export interface GlobalImportResult {
  success: boolean;
  blocked: boolean;
  mode: GlobalImportMode;
  transactionCommitted: boolean;
  message: string;
  snapshot: GlobalSnapshot;
  counts: GlobalImportCounts;
  plans: GlobalProfilePlan[];
}

export interface GlobalImportOptions {
  expectedCandidateProfiles?: number;
  /** Server-side explicit opt-in for commit; default preview-only. */
  allowGlobalImport?: boolean;
  /** Configured target DB name from server env, matched against current_database(). */
  configuredDatabaseName?: string;
  /** Skip conflict/error profiles and insert only clean profiles (requires explicit user confirmation). */
  skipConflicts?: boolean;
  /** User confirmation for skipping conflicts; required when skipConflicts is true. */
  confirmSkipConflicts?: boolean;
  connectivity?: GlobalConnectivity;
  sourceId?: string;
  limit?: number;
}

interface SourceProfileRow {
  source_id: string;
  version_id: string;
  sheet: string;
  sku: string;
  fw_version: string | null;
  hw_version: string | null;
  status: string;
  validation_status: string;
  register_count: number | string;
  candidate: boolean;
  profile_hash: string | null;
  metadata: Record<string, unknown> | null;
  connectivity: GlobalConnectivity;
}

interface SourceRegisterRow {
  source_id: string;
  version_id: string;
  sheet: string;
  sku: string;
  fw_version: string | null;
  hw_version: string | null;
  source_row: number | null;
  address: number | null;
  address_hex: string | null;
  fc_read: string | null;
  fc_write: string | null;
  register_count: string | null;
  parameter: string | null;
  value_range: string | null;
  default_value: unknown;
  format: string | null;
  downlink_flag: string | null;
  rd1: string | null;
  comment: string | null;
  engineering: string | null;
  end_user: string | null;
  full_template: string | null;
  raw_cells: Record<string, unknown> | null;
}

interface SourceItemCodeRow {
  source_id: string;
  version_id: string;
  sheet: string;
  sku: string;
  fw_version: string | null;
  hw_version: string | null;
  item_code: string;
}

const DATA_TYPES = new Set([
  'int16', 'uint16', 'int32', 'uint32', 'float32', 'float64', 'boolean', 'string', 'hex',
]);

const CONNECTIVITY_SOURCES: Record<GlobalConnectivity, string[]> = {
  LoRaWAN: ['lorawan'],
  Sigfox: ['sigfox'],
};

function text(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  const s = String(value).trim();
  return s || null;
}

function upperKey(value: unknown): string {
  return text(value)?.toUpperCase() || '';
}

const MONTH_ABBR = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function normalizeLegacyDate(value: string): string | null {
  const m = /^(\d{2})\/([A-Z]{3})\/(\d{4})$/.exec(value.toUpperCase());
  if (!m) return null;
  const month = MONTH_ABBR.indexOf(m[2]) + 1;
  if (month < 1) return null;
  return `${m[3]}-${String(month).padStart(2, '0')}-${m[1]}`;
}

/** Independent validation of ISO YYYY-MM-DD and short_fw against source metadata. */
function validateReleaseDate(metadata: Record<string, unknown> | null, shortFw: string | null): {
  date: string | null;
  status: string;
  fullFw: string | null;
} {
  const iso = text(metadata?.fw_release_date);
  const sheetDate = text(metadata?.fw_release_date_sheet);
  const listDate = text(metadata?.fw_release_date_list);
  const metaFullFw = text(metadata?.fw_full_version)?.toUpperCase() || null;
  const sourceStatus = text(metadata?.fw_release_date_status)?.toUpperCase() || null;
  if (!iso || !sheetDate || !listDate || !metaFullFw || !sourceStatus) {
    return { date: iso, status: 'MISSING', fullFw: metaFullFw };
  }
  if (sourceStatus !== 'PASS') return { date: iso, status: sourceStatus, fullFw: metaFullFw };

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return { date: iso, status: 'INVALID', fullFw: metaFullFw };
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return { date: iso, status: 'INVALID', fullFw: metaFullFw };
  const check = new Date(Date.UTC(year, month - 1, day));
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
    return { date: iso, status: 'INVALID', fullFw: metaFullFw };
  }
  if (!shortFw || !/^\d+$/.test(shortFw)) return { date: iso, status: 'INVALID_SHORT_FW', fullFw: metaFullFw };

  // fw_full_version = <short raw digits>F<MMDD> (e.g. short 2, 2026-11-09 -> 2F1109);
  // full 4-digit year is preserved separately in source_metadata / fw_release_date.
  const expectedFull = `${shortFw}F${String(month).padStart(2, '0')}${String(day).padStart(2, '0')}`;
  const isoFields = [sheetDate, listDate].map((v) => (v === iso ? iso : normalizeLegacyDate(v)));
  if (isoFields.some((v) => v !== iso)) return { date: iso, status: 'MISMATCH', fullFw: metaFullFw };
  if (metaFullFw !== expectedFull) return { date: iso, status: 'MISMATCH', fullFw: metaFullFw };
  return { date: iso, status: 'PASS', fullFw: expectedFull };
}

function normalizeDataType(value: unknown): string | null {
  const s = text(value)?.toLowerCase();
  if (!s) return null;
  if (DATA_TYPES.has(s)) return s;
  if (/^(u?int)(8|16|32|64)$/.test(s)) return s;
  return null;
}

function accessModeFromFc(fcRead: string | null, fcWrite: string | null): string {
  const read = Boolean(fcRead && !/^(none|n\/a|-)$/i.test(fcRead));
  const write = Boolean(fcWrite && !/^(none|n\/a|-)$/i.test(fcWrite));
  if (read && write) return 'readwrite';
  if (write) return 'write';
  return 'read';
}

function defaultText(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value === 'object') return JSON.stringify(value);
  const s = String(value).trim();
  return s || null;
}

function crc32(input: string): string {
  let crc = 0xffffffff;
  for (let i = 0; i < input.length; i += 1) {
    crc ^= input.charCodeAt(i);
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return ((crc ^ 0xffffffff) >>> 0).toString(16).padStart(8, '0');
}

/**
 * Insert-only migration of qualified profiles from PostgreSQL `memmap_global`
 * (firmware_profiles, latest_registers, latest_item_codes) into
 * `memmap_manager.memmap_profiles` / `memmap_manager.memmap_registers`.
 *
 * The source is strictly SELECT-only. Runtime tables are never updated or deleted.
 */
@Injectable()
export class GlobalMemmapImportService implements OnModuleDestroy {
  private readonly logger = new Logger(GlobalMemmapImportService.name);
  private importerPool?: DataSource;
  private importerPoolInit?: Promise<DataSource>;
  private importerConfigError?: string;

  async onModuleDestroy(): Promise<void> {
    if (this.importerPool?.isInitialized) {
      await this.importerPool.destroy().catch((err) => {
        this.logger.warn(`Failed to close memmap_importer pool: ${err?.message}`);
      });
    }
    this.importerPool = undefined;
    this.importerPoolInit = undefined;
  }

  /** Dedicated pool for Global Memmap preview/import only; never uses main app credentials. */
  async getImporterPool(): Promise<DataSource> {
    if (this.importerPool?.isInitialized) return this.importerPool;

    const user = text(process.env.ITEST_GLOBAL_MEMMAP_USER);
    const password = process.env.ITEST_GLOBAL_MEMMAP_PASSWORD;
    if (user !== 'memmap_importer' || !password) {
      const message = 'Global Memmap pool not configured: set ITEST_GLOBAL_MEMMAP_USER=memmap_importer and ITEST_GLOBAL_MEMMAP_PASSWORD';
      this.importerConfigError = message;
      throw new Error(message);
    }
    const host = text(process.env.DB_HOST);
    const port = Number.parseInt(text(process.env.DB_PORT) || '', 10);
    const database = text(process.env.DB_NAME);
    if (!host || !Number.isFinite(port) || !database) {
      const message = 'Global Memmap pool not configured: DB_HOST, DB_PORT and DB_NAME must be set';
      this.importerConfigError = message;
      throw new Error(message);
    }
    const ssl = process.env.DB_SSL !== undefined ? process.env.DB_SSL === 'true' : false;

    if (!this.importerPoolInit) {
      this.importerPoolInit = (async () => {
        const pool = new DataSource({
          ...(this.buildImporterDataSourceOptions() as any),
          host,
          port,
          username: user,
          password,
          database,
          ssl,
          extra: { max: 2 },
        });
        await pool.initialize();
        this.importerPool = pool;
        this.logger.log(`Global Memmap dedicated pool initialized for user ${user}`);
        return pool;
      })().catch((err) => {
        this.importerPoolInit = undefined;
        this.importerConfigError = `Global Memmap pool unavailable: ${err?.message || 'unknown error'}`;
        throw new Error(this.importerConfigError);
      });
    }
    return this.importerPoolInit;
  }

  /** Server-side commit capability only; no credentials or secrets returned. */
  getCommitCapability(): { commitEnabled: boolean; targetDbConfigured: boolean; importerUserConfigured: boolean } {
    return {
      commitEnabled: process.env.ITEST_GLOBAL_MEMMAP_IMPORT_ENABLED === 'true',
      targetDbConfigured: Boolean(text(process.env.ITEST_GLOBAL_MEMMAP_TARGET_DB)),
      importerUserConfigured:
        text(process.env.ITEST_GLOBAL_MEMMAP_USER) === 'memmap_importer'
        && Boolean(process.env.ITEST_GLOBAL_MEMMAP_PASSWORD),
    };
  }

  /** Build the exact DataSource options used by the dedicated importer pool. */
  buildImporterDataSourceOptions(): Record<string, unknown> {
    return {
      type: 'postgres',
      entities: [MemmapProfileEntity, MemmapRegisterEntity],
      synchronize: false,
      migrationsRun: false,
    };
  }

  async getEligible(user?: any, options: GlobalImportOptions = {}): Promise<GlobalSnapshot> {
    const source = await this.getImporterPool();
    const guard = await this.assertRuntimeGuard(source, options);
    if (guard) return guard.snapshot;
    return this.readSnapshot(source);
  }

  async run(
    mode: GlobalImportMode,
    user?: any,
    options: GlobalImportOptions = {},
  ): Promise<GlobalImportResult> {
    let source: DataSource;
    try {
      source = await this.getImporterPool();
    } catch (err: any) {
      const empty: GlobalSnapshot = {
        candidateProfiles: 0, loraProfiles: 0, sigfoxProfiles: 0, bySheet: {},
        registerRows: 0, itemCodeRows: 0, runtimeProfiles: 0, runtimeRegisters: 0,
      };
      return this.blockedResult(mode, empty, err?.message || 'Global Memmap pool not configured');
    }
    const guard = await this.assertRuntimeGuard(source, options);
    if (guard) {
      return {
        success: false,
        blocked: true,
        mode,
        transactionCommitted: false,
        message: guard.message,
        snapshot: guard.snapshot,
        counts: { eligible: 0, inserted: 0, insertedRegisters: 0, skipped: 0, conflict: 0, error: 0 },
        plans: [],
      };
    }

    const snapshot: GlobalSnapshot = await this.readSnapshot(source);
    if (options.expectedCandidateProfiles !== undefined && snapshot.candidateProfiles !== options.expectedCandidateProfiles) {
      return this.blockedResult(mode, snapshot, `Snapshot changed: expected ${options.expectedCandidateProfiles} candidate profiles, found ${snapshot.candidateProfiles}`);
    }
    if (mode === 'commit') {
      const envGuard = this.assertCommitAllowed(options);
      if (envGuard) return this.blockedResult(mode, snapshot, envGuard);
      const dbGuard = await this.assertDatabaseAndPrivileges(source, options);
      if (dbGuard) return this.blockedResult(mode, snapshot, dbGuard);
      const userGuard = await this.assertImporterIdentity(source);
      if (userGuard) return this.blockedResult(mode, snapshot, userGuard);
      if (options.expectedCandidateProfiles !== undefined && options.expectedCandidateProfiles !== snapshot.candidateProfiles) {
        return this.blockedResult(mode, snapshot, `Snapshot changed: expected ${options.expectedCandidateProfiles} candidate profiles, found ${snapshot.candidateProfiles}`);
      }
      if (snapshot.candidateProfiles === 0 || snapshot.runtimeProfiles === 0) {
        return this.blockedResult(mode, snapshot, 'Empty source or runtime snapshot; commit blocked');
      }
    }

    const profiles = await source.query<SourceProfileRow[]>(`
      SELECT
        source_id::text AS source_id,
        version_id::text AS version_id,
        sheet,
        sku,
        fw_version,
        hw_version,
        status,
        validation_status,
        register_count,
        candidate,
        profile_hash,
        metadata
      FROM memmap_global.firmware_profiles
      WHERE candidate IS TRUE
        AND status = 'Final'
        AND validation_status = 'PASS'
        AND register_count > 0
      ORDER BY source_id, version_id, sheet, sku, fw_version
    `);

    const unknownSource = profiles.filter((p) => this.connectivityOf(p.source_id) === undefined);
    if (unknownSource.length > 0) {
      const sample = unknownSource.slice(0, 5).map((p) => `${p.source_id}/${p.sheet}`).join(', ');
      return {
        success: false,
        blocked: true,
        mode,
        transactionCommitted: false,
        message: `Unknown source_id in candidate profiles (${unknownSource.length}): ${sample}; expected lorawan or sigfox`,
        snapshot,
        counts: { eligible: 0, inserted: 0, insertedRegisters: 0, skipped: 0, conflict: 0, error: unknownSource.length },
        plans: [],
      };
    }
    const qualified = profiles.filter((p) => this.connectivityOf(p.source_id) !== undefined);
    if (qualified.length !== snapshot.candidateProfiles) {
      return this.blockedResult(mode, snapshot, `Candidate count mismatch: snapshot ${snapshot.candidateProfiles}, qualified ${qualified.length}`);
    }
    const [registerRows, itemCodeRows, existingProfiles] = await Promise.all([
      source.query<SourceRegisterRow[]>(`
        SELECT
          source_id::text AS source_id,
          version_id::text AS version_id,
          sheet,
          sku,
          fw_version,
          hw_version,
          source_row,
          address,
          address_hex,
          fc_read,
          fc_write,
          register_count,
          parameter,
          value_range,
          default_value,
          format,
          downlink_flag,
          rd1,
          comment,
          engineering,
          end_user,
          full_template,
          raw_cells
        FROM memmap_global.latest_registers
        ORDER BY source_id, version_id, sheet, sku, fw_version, source_row
      `),
      source.query<SourceItemCodeRow[]>(`
        SELECT
          source_id::text AS source_id,
          version_id::text AS version_id,
          sheet,
          sku,
          fw_version,
          hw_version,
          item_code
        FROM memmap_global.latest_item_codes
        ORDER BY source_id, version_id, sheet, sku, fw_version
      `),
      source.query<Array<{
        id: string;
        item_code: string | null;
        fw_version: string | null;
        short_fw: string | null;
        sku: string | null;
        source_type: string | null;
        global_profile_key: string | null;
        source_id: string | null;
        version_id: string | null;
      }>>(`
        SELECT id, item_code, fw_version, short_fw, sku, source_type,
               global_profile_key, source_id::text AS source_id, version_id::text AS version_id
        FROM memmap_manager.memmap_profiles
      `),
    ]);

    const registersByKey = new Map<string, SourceRegisterRow[]>();
    for (const row of registerRows) {
      const key = this.lineageKey(row.source_id, row.version_id, row.sheet, row.sku, row.fw_version);
      const list = registersByKey.get(key) || [];
      list.push(row);
      registersByKey.set(key, list);
    }

    const aliasesByKey = new Map<string, string[]>();
    for (const row of itemCodeRows) {
      const code = text(row.item_code);
      if (!code) continue;
      const key = this.lineageKey(row.source_id, row.version_id, row.sheet, row.sku, row.fw_version);
      const list = aliasesByKey.get(key) || [];
      if (!list.some((v) => v.toUpperCase() === code.toUpperCase())) list.push(code);
      aliasesByKey.set(key, list);
    }

    const existingKeys = new Set(
      existingProfiles.map((p) => p.global_profile_key).filter((v): v is string => Boolean(v)),
    );
    // Index full fw_version separately from short_fw: runtime memmap_profiles stores
    // long fw_version (e.g. 7F0121) while short_fw (e.g. 7) matches source fw_version.
    const existingByIdentity = new Map<string, typeof existingProfiles[number]>();
    const existingByShortIdentity = new Map<string, typeof existingProfiles[number]>();
    for (const p of existingProfiles) {
      const fw = upperKey(p.fw_version);
      const shortFw = upperKey(p.short_fw);
      for (const rawCode of [p.item_code, p.sku]) {
        const code = upperKey(rawCode);
        if (!code) continue;
        if (fw) existingByIdentity.set(`${code}|${fw}`, p);
        if (shortFw) existingByShortIdentity.set(`${code}|${shortFw}`, p);
      }
    }

    const plans: GlobalProfilePlan[] = [];
    const seenKeys = new Set<string>();
    const fwAliasConflicts = this.detectFwAliasConflicts(qualified, itemCodeRows);

    for (const profile of qualified) {
      const key = this.lineageKey(profile.source_id, profile.version_id, profile.sheet, profile.sku, profile.fw_version);
      const connectivity = this.connectivityOf(profile.source_id)!;
      const aliases = aliasesByKey.get(key) || [];
      const itemCode = text(profile.sku) || aliases[0] || '';
      const rawRegs = registersByKey.get(key) || [];
      const shortFw = text(profile.fw_version);
      const release = validateReleaseDate(profile.metadata, shortFw);
      const fullFw = release.status === 'PASS' ? release.fullFw : this.resolveFullFw(profile, aliases, itemCodeRows, shortFw);
      const allAliases = [...new Set([itemCode, ...aliases].filter((v): v is string => Boolean(v)))];

      const plan: GlobalProfilePlan = {
        key,
        status: 'insert',
        connectivity,
        itemCode,
        itemCodeAliases: aliases,
        profileName: `${itemCode}_${shortFw || 'NA'}`,
        fwVersion: fullFw,
        shortFw,
        hwVersion: text(profile.hw_version),
        sourceId: profile.source_id,
        versionId: profile.version_id,
        sheet: profile.sheet,
        sku: profile.sku,
        profileHash: text(profile.profile_hash),
        registerCount: rawRegs.length,
        fwReleaseDate: release.date,
        fwReleaseDateStatus: release.status,
      };

      if (seenKeys.has(key) || existingKeys.has(key)) {
        plan.status = 'skip-duplicate';
        plan.reason = 'Already imported (global_profile_key)';
      } else if (release.status !== 'PASS') {
        plan.status = 'error';
        plan.reason = `Release date validation ${release.status}${release.date ? ` (${release.date})` : ''}; blocked from insert`;
      } else if (!itemCode || rawRegs.length === 0) {
        plan.status = 'error';
        plan.reason = !itemCode ? 'Missing item_code' : 'No registers in latest_registers';
      } else if (fwAliasConflicts.has(key)) {
        plan.status = 'conflict';
        plan.reason = `FW alias collision: ${fwAliasConflicts.get(key)}`;
      } else if (existingByShortIdentity.has(`${itemCode.toUpperCase()}|${shortFw || ''}`)) {
        plan.status = 'conflict';
        plan.reason = 'Existing runtime profile matches item_code + short_fw; manual data protected';
      } else if (existingByIdentity.has(`${itemCode.toUpperCase()}|${fullFw || ''}`)) {
        plan.status = 'conflict';
        plan.reason = 'Existing runtime profile matches item_code + fw_version; manual data protected';
      } else {
        let manualCollision = '';
        for (const alias of allAliases) {
          const collision = existingByIdentity.get(`${alias.toUpperCase()}|${fullFw || ''}`);
          if (collision) {
            manualCollision = `Existing runtime profile matches alias ${alias} + ${fullFw}; manual data protected`;
            break;
          }
          if (shortFw) {
            const shortFwCollision = existingByShortIdentity.get(`${alias.toUpperCase()}|${shortFw.toUpperCase()}`);
            if (shortFwCollision) {
              manualCollision = `Existing runtime profile matches alias ${alias} + short_fw ${shortFw} (existing short_fw=${shortFwCollision.short_fw}, fw_version=${shortFwCollision.fw_version}); manual data protected`;
              break;
            }
          }
        }
        if (manualCollision) {
          plan.status = 'conflict';
          plan.reason = manualCollision;
        }
      }

      seenKeys.add(key);
      plans.push(plan);
    }

    const counts: GlobalImportCounts = {
      eligible: qualified.length,
      inserted: 0,
      insertedRegisters: 0,
      skipped: plans.filter((p) => p.status === 'skip-duplicate').length,
      conflict: plans.filter((p) => p.status === 'conflict').length,
      error: plans.filter((p) => p.status === 'error').length,
    };
    const toInsert = plans.filter((p) => p.status === 'insert');
    counts.inserted = toInsert.length;
    counts.insertedRegisters = toInsert.reduce((sum, p) => sum + p.registerCount, 0);

    if (mode === 'commit' && (counts.conflict > 0 || counts.error > 0)) {
      if (!options.skipConflicts || !options.confirmSkipConflicts) {
        return {
          success: false,
          blocked: true,
          mode,
          transactionCommitted: false,
          message: 'Conflict or error detected; confirm skipConflicts to insert only clean profiles',
          snapshot,
          counts,
          plans,
        };
      }
      // Release-date errors are never skipped: they are validation failures, not identity conflicts.
      const dateErrors = plans.filter((p) => p.status === 'error' && p.fwReleaseDateStatus && p.fwReleaseDateStatus !== 'PASS');
      if (dateErrors.length > 0) {
        return {
          success: false,
          blocked: true,
          mode,
          transactionCommitted: false,
          message: `${dateErrors.length} profiles failed release-date validation; commit blocked`,
          snapshot,
          counts,
          plans,
        };
      }
      for (const plan of plans) {
        if (plan.status === 'conflict' || plan.status === 'error') plan.status = 'skipped-conflict';
      }
      counts.skipped += counts.conflict + counts.error;
      counts.conflict = 0;
      counts.error = 0;
    }

    if (plans.length !== qualified.length) {
      return this.blockedResult(mode, snapshot, `Plan count mismatch: ${plans.length} plans for ${qualified.length} qualified profiles`);
    }

    if (mode === 'dry-run') {
      return {
        success: true,
        blocked: false,
        mode,
        transactionCommitted: false,
        message: `Preview only (dry-run): Would insert ${counts.inserted} profiles / ${counts.insertedRegisters} registers; 0 rows actually written. Skipped ${counts.skipped}, conflict ${counts.conflict}, error ${counts.error}.`,
        snapshot,
        counts,
        plans,
      };
    }

    const actor = this.resolveActor(user);
    let committed = false;
    try {
      await source.transaction(async (manager) => {
        const profileRepo = manager.getRepository(MemmapProfileEntity);
        const registerRepo = manager.getRepository(MemmapRegisterEntity);
        for (const plan of toInsert) {
          const existing = await profileRepo.findOne({ where: { globalProfileKey: plan.key } });
          if (existing) {
            plan.status = 'skip-duplicate';
            plan.reason = 'Concurrent insert detected';
            counts.inserted -= 1;
            counts.insertedRegisters -= plan.registerCount;
            counts.skipped += 1;
            continue;
          }
          const regs = registersByKey.get(plan.key) || [];
          const entity = profileRepo.create({
            name: plan.profileName,
            description: `Imported from memmap_global (${plan.sheet} / ${plan.sourceId} / v${plan.versionId})`,
            sourceFormat: 'json',
            itemCode: plan.itemCode,
            fwVersion: plan.fwVersion,
            sku: plan.sku,
            longFw: plan.fwVersion,
            dateCreate: plan.fwReleaseDate ? new Date(`${plan.fwReleaseDate}T00:00:00Z`) : null,
            shortFw: plan.shortFw,
            decCheck: true,
            hexCheck: true,
            createdBy: actor,
            sourceType: 'memmap_global',
            sourceId: plan.sourceId,
            versionId: plan.versionId,
            sourceSheet: plan.sheet,
            sourceFwVersion: plan.shortFw,
            sourceHwVersion: plan.hwVersion,
            sourceProfileHash: plan.profileHash,
            sourceConnectivity: plan.connectivity,
            sourceMetadata: this.resolveMetadata(qualified, plan),
            itemCodeAliases: plan.itemCodeAliases,
            globalProfileKey: plan.key,
          });
          const saved = await profileRepo.save(entity);
          const registerEntities = registerRepo.create(
            regs.map((r) => this.toRegisterEntity(saved.id, r)),
          );
          await registerRepo.save(registerEntities);
        }
      });
      committed = true;
      return {
        success: true,
        blocked: false,
        mode,
        transactionCommitted: true,
        message: `Imported ${counts.inserted} profiles / ${counts.insertedRegisters} registers`,
        snapshot,
        counts,
        plans,
      };
    } catch (err: any) {
      this.logger.error(`Global memmap import failed: ${err?.message}`, err?.stack);
      return {
        success: false,
        blocked: false,
        mode,
        transactionCommitted: committed,
        message: `Import transaction rolled back: ${err?.message || 'unknown error'}`,
        snapshot,
        counts: { ...counts, error: counts.error + 1 },
        plans,
      };
    }
  }

  /** Server-side opt-in + target DB verification; client payload cannot override. */
  private assertCommitAllowed(options: GlobalImportOptions): string | null {
    if (process.env.ITEST_GLOBAL_MEMMAP_IMPORT_ENABLED !== 'true') {
      return 'Global memmap import is preview-only; set ITEST_GLOBAL_MEMMAP_IMPORT_ENABLED=true on the server to enable commit';
    }
    const configured = text(process.env.ITEST_GLOBAL_MEMMAP_TARGET_DB) || text(process.env.DB_NAME);
    if (!configured) {
      return 'Server target database is not configured (ITEST_GLOBAL_MEMMAP_TARGET_DB or DB_NAME)';
    }
    if (options.configuredDatabaseName && options.configuredDatabaseName !== configured) {
      return 'Configured database name does not match server target database';
    }
    if (!text(process.env.ITEST_GLOBAL_MEMMAP_TARGET_DB)) {
      return 'Set ITEST_GLOBAL_MEMMAP_TARGET_DB explicitly on the server to authorize the target database';
    }
    return null;
  }

  /** Verify current_user is memmap_importer and has INSERT-only on memmap_manager tables. */
  private async assertImporterIdentity(source: DataSource): Promise<string | null> {
    const rows = await source.query<Array<{ current_user: string }>>('SELECT current_user');
    if (rows?.[0]?.current_user !== 'memmap_importer') {
      return 'Global Memmap import must run as current_user = memmap_importer';
    }
    return null;
  }

  /** Verify current_database(), both schemas, and real INSERT privilege on target tables. */
  private async assertDatabaseAndPrivileges(source: DataSource, options: GlobalImportOptions): Promise<string | null> {
    const configured = text(process.env.ITEST_GLOBAL_MEMMAP_TARGET_DB)!;
    const rows = await source.query<Array<{
      current_database: string;
      current_user: string;
      has_global: boolean;
      has_runtime: boolean;
      can_insert_profiles: boolean;
      can_insert_registers: boolean;
      can_update_profiles: boolean;
      can_delete_profiles: boolean;
    }>>(`
      SELECT
        current_database() AS current_database,
        current_user AS current_user,
        EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = 'memmap_global') AS has_global,
        EXISTS (SELECT 1 FROM information_schema.schemata WHERE schema_name = 'memmap_manager') AS has_runtime,
        has_table_privilege(current_user, 'memmap_manager.memmap_profiles', 'INSERT') AS can_insert_profiles,
        has_table_privilege(current_user, 'memmap_manager.memmap_registers', 'INSERT') AS can_insert_registers,
        has_table_privilege(current_user, 'memmap_manager.memmap_profiles', 'UPDATE') AS can_update_profiles,
        has_table_privilege(current_user, 'memmap_manager.memmap_profiles', 'DELETE') AS can_delete_profiles
    `);
    const info = rows?.[0];
    if (!info || info.current_database !== configured) {
      return `Target database mismatch: current_database() is not the configured server target`;
    }
    if (info.current_user !== 'memmap_importer') {
      return 'Global Memmap import must run as current_user = memmap_importer';
    }
    if (options.configuredDatabaseName && options.configuredDatabaseName !== info.current_database) {
      return 'Configured database name does not match current_database()';
    }
    if (!info.has_global || !info.has_runtime) {
      return 'Required schemas memmap_global and memmap_manager must both exist';
    }
    if (!info.can_insert_profiles || !info.can_insert_registers) {
      return 'Missing INSERT privilege on memmap_manager.memmap_profiles / memmap_registers';
    }
    // Import is insert-only; never rely on UPDATE/DELETE privilege.
    if (info.can_update_profiles || info.can_delete_profiles) {
      return 'Runtime role has UPDATE/DELETE on memmap_profiles; use a strictly insert-only role for global memmap import';
    }
    return null;
  }

  private async assertRuntimeGuard(
    source: DataSource,
    options: GlobalImportOptions,
  ): Promise<{ message: string; snapshot: GlobalSnapshot } | null> {
    const snapshot = await this.readSnapshot(source);
    if (snapshot.runtimeProfiles === 0 && snapshot.runtimeRegisters === 0) {
      return {
        message: 'Runtime memmap_manager tables are not initialized; apply migration 007 before importing',
        snapshot,
      };
    }
    return null;
  }

  private async readSnapshot(source: DataSource): Promise<GlobalSnapshot> {
    const rows = await source.query<Array<{
      connectivity: GlobalConnectivity;
      source_id: string;
      sheet: string;
      profiles: number;
      registers: number;
      item_codes: number;
    }>>(`
      SELECT
        CASE
          WHEN LOWER(TRIM(source_id::text)) = 'lorawan' THEN 'LoRaWAN'
          WHEN LOWER(TRIM(source_id::text)) = 'sigfox' THEN 'Sigfox'
          ELSE 'UNKNOWN'
        END AS connectivity,
        source_id::text AS source_id,
        sheet,
        COUNT(*)::int AS profiles,
        SUM(register_count)::int AS registers,
        0::int AS item_codes
      FROM memmap_global.firmware_profiles
      WHERE candidate IS TRUE
        AND status = 'Final'
        AND validation_status = 'PASS'
        AND register_count > 0
      GROUP BY source_id, sheet
      ORDER BY source_id, sheet
    `);
    let itemCodeRows = 0;
    try {
      const res = await source.query<{ count: number }>('SELECT COUNT(*)::int AS count FROM memmap_global.latest_item_codes');
      itemCodeRows = Number(res?.[0]?.count || 0);
    } catch {
      itemCodeRows = 0;
    }
    let runtimeProfiles = 0;
    let runtimeRegisters = 0;
    try {
      const res = await source.query<{ profiles: number; registers: number }>(`
        SELECT
          (SELECT COUNT(*)::int FROM memmap_manager.memmap_profiles) AS profiles,
          (SELECT COUNT(*)::int FROM memmap_manager.memmap_registers) AS registers
      `);
      runtimeProfiles = Number(res?.[0]?.profiles || 0);
      runtimeRegisters = Number(res?.[0]?.registers || 0);
    } catch {
      // Runtime schema may not be initialized yet.
    }
    const bySheet: Record<string, number> = {};
    let loraProfiles = 0;
    let sigfoxProfiles = 0;
    let unknownProfiles = 0;
    for (const r of rows) {
      const key = `${r.source_id}/${r.sheet}`;
      bySheet[key] = Number(r.profiles || 0);
      if (r.connectivity === 'LoRaWAN') loraProfiles += Number(r.profiles || 0);
      else if (r.connectivity === 'Sigfox') sigfoxProfiles += Number(r.profiles || 0);
      else unknownProfiles += Number(r.profiles || 0);
    }
    return {
      candidateProfiles: loraProfiles + sigfoxProfiles + unknownProfiles,
      loraProfiles,
      sigfoxProfiles,
      bySheet,
      registerRows: rows.reduce((sum, r) => sum + Number(r.registers || 0), 0),
      itemCodeRows,
      runtimeProfiles,
      runtimeRegisters,
    };
  }

  private detectFwAliasConflicts(
    profiles: SourceProfileRow[],
    itemCodes: SourceItemCodeRow[],
  ): Map<string, string> {
    const aliasesByKey = new Map<string, Set<string>>();
    for (const row of itemCodes) {
      const code = upperKey(row.item_code);
      if (!code) continue;
      const key = this.lineageKey(row.source_id, row.version_id, row.sheet, row.sku, row.fw_version);
      const set = aliasesByKey.get(key) || new Set<string>();
      set.add(code);
      aliasesByKey.set(key, set);
    }

    // A collision occurs when the same (item_code alias, short_fw) resolves to
    // more than one distinct source profile (e.g. ATH-6 + short_fw=6 has 10
    // candidate LoRaWAN profiles with different full FW/hash).
    const byAliasAndFw = new Map<string, Map<string, string>>();
    for (const p of profiles) {
      const key = this.lineageKey(p.source_id, p.version_id, p.sheet, p.sku, p.fw_version);
      const shortFw = upperKey(p.fw_version);
      const aliases = aliasesByKey.get(key) || new Set<string>([upperKey(p.sku)]);
      for (const alias of aliases) {
        if (!alias || !shortFw) continue;
        const bucketKey = `${alias}|${shortFw}`;
        const bucket = byAliasAndFw.get(bucketKey) || new Map<string, string>();
        bucket.set(key, `${alias} (short_fw=${shortFw})`);
        byAliasAndFw.set(bucketKey, bucket);
      }
    }

    const conflicts = new Map<string, string>();
    for (const [bucketKey, bucket] of byAliasAndFw.entries()) {
      if (bucket.size > 1) {
        const description = `${bucketKey} maps to ${bucket.size} candidate profiles`;
        for (const key of bucket.keys()) conflicts.set(key, description);
      }
    }
    return conflicts;
  }

  private resolveFullFw(
    profile: SourceProfileRow,
    aliases: string[],
    itemCodes: SourceItemCodeRow[],
    shortFw: string | null,
  ): string | null {
    if (!shortFw) return null;
    if (/^[0-9]+F[0-9]+$/i.test(shortFw)) return shortFw.toUpperCase();
    const matched = itemCodes.find((r) =>
      r.source_id === profile.source_id
      && r.version_id === profile.version_id
      && r.sheet === profile.sheet
      && r.fw_version === profile.fw_version
      && /\d+F\d+/i.test(text(r.item_code) || ''),
    );
    const fromCode = matched ? text(matched.item_code)?.match(/\d+F\d+/i)?.[0] : undefined;
    if (fromCode) return fromCode.toUpperCase();
    const fromAlias = aliases.find((a) => /\d+F\d+/i.test(a))?.match(/\d+F\d+/i)?.[0];
    if (fromAlias) return fromAlias.toUpperCase();
    return null;
  }

  private resolveMetadata(profiles: SourceProfileRow[], plan: GlobalProfilePlan): Record<string, unknown> {
    const found = profiles.find((p) =>
      this.lineageKey(p.source_id, p.version_id, p.sheet, p.sku, p.fw_version) === plan.key,
    );
    return {
      ...(found?.metadata || {}),
      status: found?.status,
      validation_status: found?.validation_status,
      register_count: found?.register_count,
      connectivity: plan.connectivity,
    };
  }

  private toRegisterEntity(profileId: string, r: SourceRegisterRow): Record<string, unknown> {
    const fcRead = text(r.fc_read);
    const fcWrite = text(r.fc_write);
    const format = text(r.format);
    const dataType = normalizeDataType(format) || 'uint16';
    const address = r.address;
    const decimal = address !== undefined && address !== null ? Number(address) : null;
    const hex = text(r.address_hex);
    const regCount = Number.parseInt(String(r.register_count ?? ''), 10);
    const defaultValue = defaultText(r.default_value);
    return {
      profileId,
      name: text(r.parameter) || `Register ${address ?? hex ?? ''}`,
      description: text(r.comment) || text(r.parameter),
      address: decimal ?? 0,
      dataType,
      scale: 1,
      offset: 0,
      unit: null,
      defaultValue,
      accessMode: accessModeFromFc(fcRead, fcWrite),
      rawRegister: r.raw_cells || {},
      no: r.source_row !== undefined && r.source_row !== null ? Number(r.source_row) : null,
      modbusRegisterDec: decimal,
      modbusRegisterHex: hex,
      fcRead,
      fcWrite,
      numRegisters: Number.isFinite(regCount) ? regCount : 1,
      range: text(r.value_range),
      endUserDefault: text(r.end_user) || defaultValue,
      format,
      downlink5: text(r.downlink_flag),
      inRd1Template: text(r.rd1),
      comment: text(r.comment),
      inEngineeringTemplate: text(r.engineering),
      inEndUserTemplate: text(r.end_user),
      inFullTemplate: text(r.full_template),
      valDecOk: true,
      valHexOk: true,
    };
  }

  private connectivityOf(sourceId: string | null | undefined): GlobalConnectivity | undefined {
    const s = text(sourceId)?.toLowerCase().trim();
    if (!s) return undefined;
    if (CONNECTIVITY_SOURCES.LoRaWAN.includes(s)) return 'LoRaWAN';
    if (CONNECTIVITY_SOURCES.Sigfox.includes(s)) return 'Sigfox';
    return undefined;
  }

  private lineageKey(sourceId: string, versionId: string, sheet: string, sku: string, fw: string | null): string {
    return crc32([sourceId, versionId, sheet, sku, fw || ''].join('|'));
  }

  private resolveActor(user?: any): string {
    return text(user?.username) || text(user?.email) || 'memmap-global-import';
  }

  private blockedResult(mode: GlobalImportMode, snapshot: GlobalSnapshot, message: string): GlobalImportResult {
    return {
      success: false,
      blocked: true,
      mode,
      transactionCommitted: false,
      message,
      snapshot,
      counts: { eligible: 0, inserted: 0, insertedRegisters: 0, skipped: 0, conflict: 0, error: 0 },
      plans: [],
    };
  }
}
