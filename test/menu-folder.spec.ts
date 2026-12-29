/**
 * Launcher shared menu folders (Phương án A): seed + REST API.
 */
import 'reflect-metadata';
import * as assert from 'assert';
import { MenuService, DEFAULT_DEVICE_FOLDER_ID, DEFAULT_DEVICE_FOLDER_CARDS } from '../src/backend/identity/modules/menu/menu.service';
import { MenuFolderController } from '../src/backend/identity/modules/menu/menu-folder.controller';

function createMockDb() {
  const folders: any[] = [];
  const folderCards: any[] = [];
  const permissions: any[] = [];
  const rolePermissions: any[] = [];
  const queries: string[] = [];

  const ds = {
    isInitialized: true,
    query: async (sql: string, params: any[] = []) => {
      queries.push(sql);
      if (sql.includes('INSERT INTO system_schema.menu_folders')) {
        if (!folders.some((f) => f.id === params[0])) folders.push({ id: params[0], name: params[1], view_permission: params[2] });
        return [];
      }
      if (sql.includes('INSERT INTO system_schema.menu_folder_cards')) {
        if (!folderCards.some((c) => c.folder_id === params[0] && c.card_id === params[1])) folderCards.push({ folder_id: params[0], card_id: params[1] });
        return [];
      }
      if (sql.includes('DELETE FROM system_schema.menu_folder_cards')) {
        for (let i = folderCards.length - 1; i >= 0; i--) {
          if (folderCards[i].folder_id === params[0]) folderCards.splice(i, 1);
        }
        return [];
      }
      if (sql.includes('DELETE FROM system_schema.menu_folders')) {
        for (let i = folders.length - 1; i >= 0; i--) if (folders[i].id === params[0]) folders.splice(i, 1);
        return [];
      }
      if (sql.includes('UPDATE system_schema.menu_folders')) {
        const f = folders.find((x) => x.id === params[1]);
        if (f) { f.name = params[0]; f.view_permission = params[2]; }
        return [];
      }
      if (sql.includes('SELECT') && sql.includes('system_schema.menu_folders')) {
        return folders.map((f) => ({ id: f.id, name: f.name, viewPermission: f.view_permission, cardIds: folderCards.filter((c) => c.folder_id === f.id).map((c) => c.card_id) }));
      }
      if (sql.includes('INSERT INTO system_schema.permission')) {
        if (!permissions.some((p) => p.name === params[0])) permissions.push({ name: params[0] });
        return [];
      }
      if (sql.includes('INSERT INTO system_schema.role_permissions')) {
        if (!rolePermissions.some((rp) => rp.role === params[0] && rp.permission === params[1])) rolePermissions.push({ role: params[0], permission: params[1] });
        return [];
      }
      if (sql.includes('SELECT') && sql.includes('system_schema.role_permissions')) {
        const roles = (params[0] || []).map((r: string) => r.toUpperCase());
        return rolePermissions.filter((rp) => roles.includes(String(rp.role).toUpperCase())).map((rp) => ({ name: rp.permission }));
      }
      return [];
    },
  };
  return { ds, folders, folderCards, permissions, rolePermissions, queries };
}

async function run() {
  console.log('=== LAUNCHER MENU FOLDERS SEED + API ===');
  const mock = createMockDb();
  const service = new MenuService({ getDataSourceForTable: () => mock.ds } as any);
  const controller = new MenuFolderController(service);

  await service.syncMenuFoldersToDatabase();
  await service.syncMenuFoldersToDatabase();
  assert.strictEqual(mock.folders.length, 1, 'Seed must be idempotent');
  assert.strictEqual(mock.folders[0].id, DEFAULT_DEVICE_FOLDER_ID);
  assert.strictEqual(mock.folders[0].view_permission, 'menu:folder:devices:view');
  assert.deepStrictEqual(mock.folderCards.map((c) => c.card_id).sort(), [...DEFAULT_DEVICE_FOLDER_CARDS].sort());
  assert.ok(mock.permissions.some((p) => p.name === 'menu:folder:devices:view'));
  for (const role of ['SUPER_ADMIN', 'ADMIN', 'SUB_ADMIN', 'ENGINEERING', 'OPERATOR']) {
    assert.ok(mock.rolePermissions.some((rp) => rp.role === role && rp.permission === 'menu:folder:devices:view'), `${role} must get folder permission`);
  }
  console.log('✓ Seed idempotent, 6 device cards, 5 roles granted');

  const adminReq = { user: { username: 'admin', roles: ['SUPER_ADMIN'], isActive: true } };
  const engReq = { user: { username: 'eng', roles: ['ENGINEERING'], isActive: true } };
  const viewerReq = { user: { username: 'viewer', roles: ['END_USER'], isActive: true } };

  // Admin sees all; ENGINEERING sees Devices folder; END_USER sees none.
  assert.strictEqual((await controller.getFolders(adminReq)).data.length, 1);
  assert.strictEqual((await controller.getFolders(engReq)).data.length, 1);
  assert.strictEqual((await controller.getFolders(viewerReq)).data.length, 0);
  console.log('✓ Folder visibility by viewPermission + admin override');

  // Admin write; non-admin forbidden.
  const created = await controller.createFolder({ name: 'QA', viewPermission: 'menu:folder:qa:view', cardIds: ['device:manage'] }, adminReq);
  assert.strictEqual(created.success, true);
  assert.strictEqual((await controller.getFolders(adminReq)).data.length, 2);
  await assert.rejects(() => controller.createFolder({ name: 'Nope' }, engReq), /Forbidden|admin/i);
  await assert.rejects(() => controller.updateFolder(DEFAULT_DEVICE_FOLDER_ID, { name: 'Hacked' }, engReq), /Forbidden|admin/i);
  await assert.rejects(() => controller.deleteFolder(DEFAULT_DEVICE_FOLDER_ID, engReq), /Forbidden|admin/i);

  await controller.setFolderCards(DEFAULT_DEVICE_FOLDER_ID, { cardIds: ['device:manage'] }, adminReq);
  const engFolders = await controller.getFolders(engReq);
  assert.deepStrictEqual(engFolders.data.find((f: any) => f.id === DEFAULT_DEVICE_FOLDER_ID).cardIds, ['device:manage']);
  await controller.deleteFolder(created.data.id, adminReq);
  assert.strictEqual((await controller.getFolders(adminReq)).data.length, 1);
  console.log('✓ Admin CRUD + card assignment, non-admin blocked');

  console.log('=== ALL MENU FOLDER TESTS PASSED ===');
}

run().catch((err) => { console.error(err); process.exitCode = 1; });
