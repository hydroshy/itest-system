/**
 * Menu & Granular RBAC Verification Test
 */
import 'reflect-metadata';
import * as assert from 'assert';
import { MenuService, SYSTEM_MENU_ITEMS } from '../src/backend/identity/modules/menu/menu.service';
import { MenuController } from '../src/backend/identity/modules/menu/menu.controller';

class MockDatabaseService {
  public queryLog: any[] = [];
  getDataSourceForTable(table: string) {
    return {
      isInitialized: false,
      query: async (q: string, params?: any[]) => {
        this.queryLog.push({ q, params });
        return [];
      },
    };
  }
}

async function runTests() {
  console.log('=== STARTING MENU & GRANULAR RBAC VERIFICATION ===\n');

  const mockDb = new MockDatabaseService();
  const menuService = new MenuService(mockDb as any);
  const menuController = new MenuController(menuService);

  // [TEST 1] Service Initialization & System Defaults
  console.log('[TEST 1] Verifying System Menu Items & Granular Features...');
  const items = await menuService.getAllMenuItems();
  assert.ok(Array.isArray(items), 'Items should be an array');
  assert.ok(items.length >= 9, 'Should have at least 9 registered menu cards');

  const itemIds = items.map((i) => i.id);

  // [TEST 1b] Role-split testing launcher cards (Operation / Dev)
  console.log('[TEST 1b] Verifying split LoRaWAN Testing launcher cards...');
  const operation = items.find((item) => item.id === 'testing:operation');
  assert.ok(operation, 'Should contain testing:operation');
  assert.strictEqual(operation?.title, 'LoRaWAN Testing — Operation');
  assert.strictEqual(operation?.route, '/plugins/testing?tab=test-batch');
  assert.strictEqual(operation?.permissionKey, 'menu:testing-operation:view');
  const dev = items.find((item) => item.id === 'testing:dev');
  assert.ok(dev, 'Should contain testing:dev');
  assert.strictEqual(dev?.title, 'LoRaWAN Testing — Dev');
  assert.strictEqual(dev?.route, '/plugins/testing?tab=list-preconfig');
  assert.strictEqual(dev?.permissionKey, 'menu:testing-dev:view');
  assert.ok(items.some((item) => item.id === 'device-payload:main'), 'Device Payload must stay independent');

  const legacyTestingIds = [
    'testing:device-payload', 'testing:create-device-testing', 'testing:list-device-testing',
    'testing:create-preconfig', 'testing:list-preconfig', 'testing:list-test-batch',
    'testing:list-flow-simulation', 'testing:list-device-simulation', 'testing:so-test-batch',
    'testing:create-test-batch', 'testing:device-simulation', 'testing:gateway-sessions',
    'testing:simulation-devices', 'testing:device-auto-check', 'testing:packets',
  ];
  for (const legacyId of legacyTestingIds) {
    assert.ok(!itemIds.includes(legacyId), `Legacy testing card ${legacyId} must be hidden from launcher`);
  }

  await menuService.assignRoleMenu('TEST_OPERATION', ['testing:operation']);
  await menuService.assignRoleMenu('TEST_DEV', ['testing:dev']);
  assert.deepStrictEqual((await menuService.getCardsForRoles(['TEST_OPERATION'])).map((i) => i.id), ['testing:operation']);
  assert.deepStrictEqual((await menuService.getCardsForRoles(['TEST_DEV'])).map((i) => i.id), ['testing:dev']);
  assert.deepStrictEqual(
    (await menuService.getCardsForRoles(['TEST_OPERATION', 'TEST_DEV'])).map((i) => i.id).sort(),
    ['testing:dev', 'testing:operation']
  );
  const matrix = await menuService.getRoleAssignments();
  for (const role of ['SUPER_ADMIN', 'SUB_ADMIN', 'ENGINEERING', 'OPERATOR']) {
    assert.ok(matrix[role]?.includes('testing:operation'), `${role} must include testing:operation`);
    assert.ok(matrix[role]?.includes('testing:dev'), `${role} must include testing:dev`);
  }
  assert.ok(matrix['QC']?.includes('testing:operation'), 'QC must include testing:operation');
  assert.ok(!matrix['QC']?.includes('testing:dev'), 'QC must NOT include testing:dev');
  assert.deepStrictEqual(
    (await menuService.getCardsForRoles(['QC'])).map((i) => i.id).sort(),
    ['dashboard', 'testing:operation']
  );
  assert.deepStrictEqual(
    (await menuService.getCardsForRoles(['ENGINEERING'])).map((i) => i.id).sort(),
    ['dashboard', 'decoder:scripts', 'device-payload:main', 'device-traceability:devices', 'device-traceability:so', 'final-config:tool', 'testing:dev', 'testing:operation']
  );
  const adminCards = await menuService.getCardsForRoles(['SUPER_ADMIN']);
  assert.ok(adminCards.some((i) => i.id === 'testing:operation') && adminCards.some((i) => i.id === 'testing:dev'));
  assert.ok(!adminCards.some((i) => legacyTestingIds.includes(i.id)), 'Admin launcher must not show legacy testing cards');

  assert.ok(itemIds.includes('dashboard'), 'Should contain dashboard');
  assert.ok(itemIds.includes('final-config:tool'), 'Should contain final-config:tool');
  assert.ok(itemIds.includes('final-config:manager'), 'Should contain final-config:manager');
  assert.ok(itemIds.includes('final-config:create'), 'Should contain final-config:create');
  assert.ok(itemIds.includes('device-traceability:so'), 'Should contain device-traceability:so');
  assert.ok(itemIds.includes('device-traceability:devices'), 'Should contain device-traceability:devices');
  assert.ok(itemIds.includes('device-traceability:final-config'), 'Should contain device-traceability:final-config');
  assert.ok(itemIds.includes('memmap-payload:manager') || itemIds.includes('memmap-payload:main'), 'Should contain memmap-payload:manager or memmap-payload:main');
  assert.ok(itemIds.includes('lorawan-chirpstack:integration'), 'Should contain lorawan-chirpstack:integration');
  for (const tab of ['tenants', 'gateways', 'devices', 'telemetry']) {
    const card = items.find((item) => item.id === `lorawan-chirpstack:${tab}`);
    assert.strictEqual(card?.route, `/plugins/lorawan-chirpstack?tab=${tab}`);
    assert.strictEqual(card?.tab, tab);
  }
  assert.strictEqual(items.find((item) => item.id === 'lorawan-chirpstack:integration')?.tab, 'overview');
  await menuService.assignRoleMenu('LORA_LEGACY', ['lorawan-chirpstack:integration']);
  assert.deepStrictEqual((await menuService.getCardsForRoles(['LORA_LEGACY'])).map((item) => item.id), ['lorawan-chirpstack:integration']);
  await menuService.assignRoleMenu('LORA_TELEMETRY', ['lorawan-chirpstack:telemetry']);
  assert.deepStrictEqual((await menuService.getCardsForRoles(['LORA_TELEMETRY'])).map((item) => item.id), ['lorawan-chirpstack:telemetry']);
  const persistedService = new MenuService({ getDataSourceForTable: () => ({
    isInitialized: true,
    query: async () => [SYSTEM_MENU_ITEMS.find((item) => item.id === 'lorawan-chirpstack:integration')],
  }) } as any);
  const persistedItems = await persistedService.getAllMenuItems();
  assert.strictEqual(persistedItems.find((item) => item.id === 'testing:operation')?.permissionKey, 'menu:testing-operation:view');
  assert.strictEqual(persistedItems.find((item) => item.id === 'testing:dev')?.permissionKey, 'menu:testing-dev:view');
  assert.strictEqual(persistedItems.filter((item) => item.pluginId === 'lorawan-chirpstack').length, 5);
  assert.strictEqual(new Set(persistedItems.map((item) => item.id)).size, persistedItems.length);

  // DB rows with legacy testing cards must be hidden from launcher; seeds must not re-enable them.
  const legacyDbService = new MenuService({ getDataSourceForTable: () => ({
    isInitialized: true,
    query: async () => [
      { id: 'testing:list-test-batch', title: 'legacy', route: '/plugins/testing?tab=list-test-batch', pluginId: 'testing', order: 1 },
      { id: 'device-payload:main', title: 'Device Payload', route: '/plugins/device-payload', pluginId: 'device-payload', order: 2 },
    ],
  }) } as any);
  const legacyDbItems = await legacyDbService.getAllMenuItems();
  assert.ok(!legacyDbItems.some((i) => i.id === 'testing:list-test-batch'), 'Legacy DB row must be hidden');
  assert.ok(legacyDbItems.some((i) => i.id === 'testing:operation'), 'New seed card appears before migration 037');
  assert.ok(legacyDbItems.some((i) => i.id === 'testing:dev'), 'New seed card appears before migration 037');

  const syncLog: any[] = [];
  const syncService = new MenuService({ getDataSourceForTable: () => ({
    isInitialized: true,
    query: async (q: string, params: any[]) => { syncLog.push({ q, params }); return []; },
  }) } as any);
  await syncService.syncMenuItemsToDatabase();
  const syncedIds = syncLog.filter((e) => e.q.includes('INSERT INTO system_schema.menu_items')).map((e) => e.params[0]);
  assert.ok(syncedIds.includes('testing:operation') && syncedIds.includes('testing:dev'), 'Auto-sync must upsert both new cards');
  assert.ok(!syncedIds.some((id) => legacyTestingIds.includes(id)), 'Auto-sync must not re-enable legacy cards');
  console.log('✓ Granular cards, legacy LoRaWAN permission and persisted catalog verified.\n');

  // [TEST 2] Role Assignment Matrix & Fallbacks
  console.log('[TEST 2] Verifying Role Assignments & Permissions Filtering...');
  const roleAssignments = await menuService.getRoleAssignments();
  assert.ok(roleAssignments['SUPER_ADMIN'].length >= 9, 'SUPER_ADMIN should have full access');
  assert.ok(roleAssignments['END_USER'].includes('final-config:tool'), 'END_USER should have final-config:tool');
  assert.ok(!roleAssignments['END_USER'].includes('final-config:manager'), 'END_USER should NOT have final-config:manager');

  const endUserCards = await menuService.getCardsForRoles(['END_USER']);
  const endUserCardIds = endUserCards.map((c) => c.id);
  assert.ok(endUserCardIds.includes('dashboard'), 'END_USER should see dashboard');
  assert.ok(endUserCardIds.includes('final-config:tool'), 'END_USER should see final-config:tool');
  assert.ok(!endUserCardIds.includes('final-config:manager'), 'END_USER should not see manager');
  assert.ok(!endUserCardIds.includes('final-config:create'), 'END_USER should not see create');
  console.log('✓ Granular permissions correctly restrict cards per role.\n');

  // [TEST 3] Dynamic Role Permission Assignment (POST /api/menu/admin/assign)
  console.log('[TEST 3] Testing Dynamic Role Assignment Mutation...');
  const assignResult = await menuService.assignRoleMenu('OPERATOR', [
    'dashboard',
    'final-config:tool',
    'device-traceability:so',
  ]);
  assert.strictEqual(assignResult, true, 'Assignment should succeed');

  const operatorCards = await menuService.getCardsForRoles(['OPERATOR']);
  const operatorCardIds = operatorCards.map((c) => c.id);
  assert.deepStrictEqual(
    operatorCardIds,
    ['dashboard', 'final-config:tool', 'device-traceability:so'],
    'OPERATOR cards must strictly match assigned set'
  );
  console.log('✓ Dynamic role menu assignment successfully updated and reflected.\n');

  // [TEST 4] Controller REST API Endpoints Contract
  console.log('[TEST 4] Verifying Controller Endpoints & Data Contracts...');

  // Endpoint 1: GET /api/menu/my-cards
  const myCardsRes = await menuController.getMyCards({
    user: {
      userType: 'END_USER',
      roles: ['END_USER'],
    },
  });
  assert.strictEqual(myCardsRes.success, true);
  assert.ok(Array.isArray(myCardsRes.data));
  assert.ok(myCardsRes.data.some((c: any) => c.id === 'final-config:tool'));
  console.log('✓ GET /api/menu/my-cards returns compliant payload.');

  // Endpoint 2: GET /api/menu/admin/items
  const allItemsRes = await menuController.getAllItems();
  assert.strictEqual(allItemsRes.success, true);
  assert.ok(allItemsRes.data.length >= 9);
  console.log('✓ GET /api/menu/admin/items returns all granular items.');

  // Endpoint 3: GET /api/menu/admin/role-assignments
  const roleAssignsRes = await menuController.getRoleAssignments();
  assert.strictEqual(roleAssignsRes.success, true);
  assert.ok(roleAssignsRes.data['SUPER_ADMIN']);
  console.log('✓ GET /api/menu/admin/role-assignments returns assignment matrix.');

  // Endpoint 4: POST /api/menu/admin/assign
  const postAssignRes = await menuController.assignRoleMenu({
    roleCode: 'CUSTOM_QC',
    menuItemIds: ['dashboard', 'device-traceability:devices'],
  });
  assert.strictEqual(postAssignRes.success, true);
  const qcCards = await menuService.getCardsForRoles(['CUSTOM_QC']);
  assert.deepStrictEqual(qcCards.map((c) => c.id), ['dashboard', 'device-traceability:devices']);
  console.log('✓ POST /api/menu/admin/assign successfully assigns new role privileges.');

  console.log('\n=== ALL MENU & GRANULAR RBAC TESTS PASSED SUCCESSFULLY! ===');
}

runTests().catch((err) => {
  console.error('Test failed with error:', err);
  process.exit(1);
});
