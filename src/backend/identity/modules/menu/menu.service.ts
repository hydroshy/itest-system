import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { DynamicDatabaseService } from '../../../database/dynamic-database.service';
import { MenuItemDto } from './dto/menu.dto';

export const LEGACY_TESTING_MENU_IDS = new Set([
  'testing:device-payload',
  'testing:create-device-testing',
  'testing:list-device-testing',
  'testing:create-preconfig',
  'testing:list-preconfig',
  'testing:list-test-batch',
  'testing:list-flow-simulation',
  'testing:list-device-simulation',
  'testing:so-test-batch',
  'testing:create-test-batch',
  'testing:device-simulation',
  'testing:gateway-sessions',
  'testing:simulation-devices',
  'testing:device-auto-check',
  'testing:packets',
  'testing:test-batch',
  'testing:gateway',
  'so-test-batch:main',
]);

export const DEFAULT_DEVICE_FOLDER_ID = 'devices';
export const DEFAULT_DEVICE_FOLDER_CARDS = [
  'device:manage',
  'device:devices',
  'device-traceability:devices',
  'rd-testing:devices',
  'lorawan-chirpstack:devices',
  'device-payload:main',
];
export const DEFAULT_DEVICE_FOLDER_PERMISSION = 'menu:folder:devices:view';
export const DEFAULT_FOLDER_ROLES = ['SUPER_ADMIN', 'ADMIN', 'SUB_ADMIN', 'ENGINEERING', 'OPERATOR'];

export const SYSTEM_MENU_ITEMS: MenuItemDto[] = [
  {
    id: 'dashboard',
    title: 'Bảng điều khiển',
    description: 'Tổng quan hệ thống, trạng thái dịch vụ và phân quyền quản trị menu',
    icon: 'Odometer',
    route: '/dashboard',
    category: 'system',
    order: 1,
  },
  {
    id: 'final-config:tool',
    title: 'Final Config Tool',
    description: 'Nạp cấu hình thiết bị tự động qua Web Serial và kiểm thử 4 công đoạn',
    icon: 'Cpu',
    route: '/plugins/final-config?tab=tool',
    pluginId: 'final-config',
    tab: 'tool',
    category: 'plugin',
    order: 2,
  },
  {
    id: 'final-config:manager',
    title: 'Final Config Manager',
    description: 'Quản lý, tìm kiếm và tra cứu danh sách profile Final Config',
    icon: 'Document',
    route: '/plugins/final-config?tab=manager',
    pluginId: 'final-config',
    tab: 'manager',
    category: 'plugin',
    order: 3,
  },
  {
    id: 'final-config:create',
    title: 'Tạo Final Config',
    description: 'Tạo mới cấu hình thiết bị từ Memmap Payload template',
    icon: 'CirclePlus',
    route: '/plugins/final-config?tab=create',
    pluginId: 'final-config',
    tab: 'create',
    category: 'plugin',
    order: 4,
  },
  {
    id: 'device:manage',
    title: 'Thiết Bị (Devices)',
    description: 'Quản lý danh sách thiết bị IoT, liên kết dữ liệu Traceability (SO/WA/Item Code) và trạng thái hoạt động độc lập',
    icon: 'Cpu',
    route: '/plugins/device',
    pluginId: 'device',
    category: 'plugin',
    order: 5,
  },
  {
    id: 'device-traceability:so',
    title: 'Sales Orders & Work Authorizations',
    description: 'Quản lý cây đơn hàng SO, chỉ thị xuất kho WA và danh sách thiết bị',
    icon: 'List',
    route: '/plugins/device-traceability?tab=so',
    pluginId: 'device-traceability',
    tab: 'so',
    category: 'plugin',
    order: 5,
  },
  {
    id: 'device-traceability:devices',
    title: 'Device Traceability List',
    description: 'Tra cứu dòng đời thiết bị, lịch sử test và trạng thái hoàn thành',
    icon: 'Search',
    route: '/plugins/device-traceability?tab=devices',
    pluginId: 'device-traceability',
    tab: 'devices',
    category: 'plugin',
    order: 6,
  },
  {
    id: 'device-traceability:final-config',
    title: 'Final Config Devices List',
    description: 'Tra cứu danh sách thiết bị đã cấu hình final config và audit log',
    icon: 'Checked',
    route: '/plugins/device-traceability?tab=final-config',
    pluginId: 'device-traceability',
    tab: 'final-config',
    category: 'plugin',
    order: 7,
  },
  {
    id: 'memmap-payload:main',
    title: 'Memmap Payload',
    description: 'Quản lý bản đồ bộ nhớ (Memmap) và tải lên bảng thanh ghi thiết bị',
    icon: 'Layers',
    route: '/plugins/memmap-payload',
    pluginId: 'memmap-manager',
    category: 'plugin',
    order: 8,
  },
  {
    id: 'dis-manager:main',
    title: 'DIS Odoo Integration',
    description: 'Quản trị kết nối DIS API (Odoo), kiểm thử API Sandbox và đồng bộ Sales Orders vào iTest',
    icon: 'Connection',
    route: '/plugins/dis-manager',
    pluginId: 'dis-manager',
    category: 'plugin',
    order: 11,
  },
  {
    id: 'decoder:scripts',
    title: 'Decoder',
    description: 'Quản lý kịch bản giải mã Uplink payload thiết bị IoT, liên kết Item Code và FW Code',
    icon: 'Document',
    route: '/plugins/decoder?tab=list',
    pluginId: 'decoder',
    tab: 'list',
    category: 'plugin',
    order: 12,
  },
  {
    id: 'lorawan-chirpstack:integration',
    title: 'ChirpStack',
    description: 'Đồng bộ Gateways, Applications và Live Frames từ Network Server ChirpStack',
    icon: 'Connection',
    route: '/plugins/lorawan-chirpstack?tab=overview',
    pluginId: 'lorawan-chirpstack',
    tab: 'overview',
    category: 'plugin',
    order: 10,
  },
  ...[
    { tab: 'tenants', title: 'LoRaWAN Tenants', icon: 'User', description: 'Quản lý tenant ChirpStack' },
    { tab: 'gateways', title: 'LoRaWAN Gateways', icon: 'Connection', description: 'Quản lý gateway LoRaWAN' },
    { tab: 'devices', title: 'LoRaWAN Devices', icon: 'Cpu', description: 'Quản lý thiết bị LoRaWAN' },
    { tab: 'telemetry', title: 'LoRaWAN Telemetry', icon: 'DataLine', description: 'Theo dõi uplink telemetry LoRaWAN' },
  ].map((view, index): MenuItemDto => ({
    ...view,
    id: `lorawan-chirpstack:${view.tab}`,
    route: `/plugins/lorawan-chirpstack?tab=${view.tab}`,
    pluginId: 'lorawan-chirpstack',
    category: 'plugin',
    order: 11 + index,
  })),
  {
    id: 'device:manage',
    title: 'Thiết Bị (Devices)',
    description: 'Quản lý danh sách thiết bị IoT, liên kết dữ liệu Traceability (SO/WA/Item Code)',
    icon: 'Cpu',
    route: '/plugins/device',
    pluginId: 'device',
    category: 'plugin',
    order: 14,
  },
  {
    id: 'decoder:scripts',
    title: 'DECODER',
    description: 'Quản lý các script giải mã LoRaWAN theo SKU và LONG_FW',
    icon: 'Document',
    route: '/plugins/decoder?tab=list',
    pluginId: 'decoder',
    tab: 'list',
    category: 'plugin',
    order: 15,
  },
  {
    id: 'rd-testing:register',
    title: 'RD Create Device',
    description: 'Đăng ký thiết bị R&D',
    icon: 'CirclePlus',
    route: '/plugins/rd-testing?tab=register',
    pluginId: 'rd-testing',
    tab: 'register',
    category: 'plugin',
    order: 17,
  },
  {
    id: 'rd-testing:devices',
    title: 'RD List Device',
    description: 'Danh sách thiết bị R&D đã đăng ký',
    icon: 'List',
    route: '/plugins/rd-testing?tab=devices',
    pluginId: 'rd-testing',
    tab: 'devices',
    category: 'plugin',
    order: 18,
  },
  {
    id: 'rd-testing:troubleshoot',
    title: 'RD Decode Uplink',
    description: 'Decode uplink của thiết bị R&D',
    icon: 'Activity',
    route: '/plugins/rd-testing?tab=troubleshoot',
    pluginId: 'rd-testing',
    tab: 'troubleshoot',
    category: 'plugin',
    order: 19,
  },
  {
    id: 'device-payload:main',
    title: 'Device Payload',
    description: 'Giám sát trực tiếp dữ liệu thô hex và payload đã giải mã từ trạm testing (phân hệ độc lập)',
    icon: 'Monitor',
    route: '/plugins/device-payload',
    pluginId: 'device-payload',
    tab: 'live',
    category: 'plugin',
    order: 18,
  },
  {
    id: 'testing:operation',
    title: 'LoRaWAN Testing — Operation',
    description: 'Chạy test sản phẩm và vận hành lô đo kiểm: Device Test Batch, test batch, SO test batch và packets',
    icon: 'Operation',
    route: '/plugins/testing?tab=test-batch',
    pluginId: 'testing',
    tab: 'test-batch',
    category: 'plugin',
    permissionKey: 'menu:testing-operation:view',
    order: 19,
  },
  {
    id: 'testing:dev',
    title: 'LoRaWAN Testing — Dev',
    description: 'Cấu hình và mô phỏng: Preconfig, Flow Simulation, Device Simulation và Auto Check',
    icon: 'Tools',
    route: '/plugins/testing?tab=list-preconfig',
    pluginId: 'testing',
    tab: 'list-preconfig',
    category: 'plugin',
    permissionKey: 'menu:testing-dev:view',
    order: 20,
  },
];

@Injectable()
export class MenuService implements OnModuleInit {
  private readonly logger = new Logger(MenuService.name);

  // In-memory fallback role assignments map. Mirrors migration 037 role grants:
  // admin-like/OPERATOR/ENGINEERING see both split cards; QC sees Operation only.
  private readonly splitTestingRoleIds = ['testing:operation', 'testing:dev'];
  private readonly baselineRoleIds = ['dashboard', 'final-config:tool', 'decoder:scripts', 'device-traceability:so', 'device-traceability:devices', 'device-payload:main'];
  private roleAssignmentsCache: Record<string, string[]> = {
    ADMIN: SYSTEM_MENU_ITEMS.map((item) => item.id),
    SUPER_ADMIN: SYSTEM_MENU_ITEMS.map((item) => item.id),
    ADMINISTRATOR: SYSTEM_MENU_ITEMS.map((item) => item.id),
    SUB_ADMIN: [...this.baselineRoleIds, ...this.splitTestingRoleIds],
    ENGINEERING: [...this.baselineRoleIds, ...this.splitTestingRoleIds],
    QC: ['dashboard', 'testing:operation'],
    USER: ['dashboard', 'final-config:tool'],
    END_USER: ['dashboard', 'final-config:tool'],
    OPERATOR: [...this.baselineRoleIds, ...this.splitTestingRoleIds],
  };

  constructor(private readonly dbService: DynamicDatabaseService) {}

  async onModuleInit() {
    await this.syncMenuItemsToDatabase();
    await this.syncMenuFoldersToDatabase();
  }

  /**
   * Đảm bảo mọi menu item trong SYSTEM_MENU_ITEMS đều có mặt trong bảng system_schema.menu_items
   */
  async syncMenuItemsToDatabase(itemsToSync: MenuItemDto[] = SYSTEM_MENU_ITEMS): Promise<void> {
    try {
      const ds = this.dbService.getDataSourceForTable('system_menu_items');
      if (!ds || !ds.isInitialized) return;

      for (const item of itemsToSync) {
        if (!item.id) continue;
        await ds.query(
          `INSERT INTO system_schema.menu_items 
             ("id", "title", "description", "route", "icon", "category", "pluginId", "tab", "order", "display_order", "isActive", "is_active")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9, true, true)
           ON CONFLICT ("id") DO UPDATE SET
             "title" = EXCLUDED."title",
             "description" = EXCLUDED."description",
             "route" = EXCLUDED."route",
             "icon" = EXCLUDED."icon",
             "category" = EXCLUDED."category",
             "pluginId" = EXCLUDED."pluginId",
             "tab" = EXCLUDED."tab",
             "order" = EXCLUDED."order",
             "display_order" = EXCLUDED."display_order"`,
          [
            item.id,
            item.title || item.id,
            item.description || '',
            item.route || '/dashboard',
            item.icon || 'Menu',
            item.category || 'plugin',
            item.pluginId || null,
            item.tab || null,
            item.order || 99,
          ],
        );
      }
      this.logger.log(`Synced ${itemsToSync.length} system_menu_items to database successfully.`);
    } catch (err: any) {
      this.logger.warn(`Could not sync menu_items to database: ${err.message}`);
    }
  }

  /**
   * Bảo đảm một ID menu cụ thể tồn tại trong database trước khi gán quyền
   */
  async ensureMenuItemExists(menuItemId: string): Promise<void> {
    const cleanId = (menuItemId || '').trim();
    if (!cleanId) return;

    try {
      const ds = this.dbService.getDataSourceForTable('system_menu_items');
      if (!ds || !ds.isInitialized) return;

      const found = SYSTEM_MENU_ITEMS.find((m) => m.id === cleanId);
      const title = found?.title || cleanId;
      const description = found?.description || `Auto-provisioned menu item for ${cleanId}`;
      const route = found?.route || `/plugins/${cleanId.split(':')[0] || 'system'}`;
      const icon = found?.icon || 'Menu';
      const category = found?.category || 'plugin';
      const pluginId = found?.pluginId || cleanId.split(':')[0] || null;
      const tab = found?.tab || cleanId.split(':')[1] || null;

      await ds.query(
        `INSERT INTO system_schema.menu_items 
           ("id", "title", "description", "route", "icon", "category", "pluginId", "tab", "order", "display_order", "isActive", "is_active")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 99, 99, true, true)
         ON CONFLICT ("id") DO NOTHING`,
        [cleanId, title, description, route, icon, category, pluginId, tab],
      );
    } catch (err: any) {
      this.logger.warn(`ensureMenuItemExists warning for [${cleanId}]: ${err.message}`);
    }
  }

  /**
   * Lấy toàn bộ danh mục menu/card items
   */
  async getAllMenuItems(): Promise<MenuItemDto[]> {
    try {
      const ds = this.dbService.getDataSourceForTable('system_menu_items');
      if (ds && ds.isInitialized) {
        const rows = await ds.query(
          `SELECT id, title, description, icon, route, category, plugin_id as "pluginId", tab, display_order as "order" 
           FROM system_menu_items ORDER BY display_order ASC`
        );
        if (Array.isArray(rows) && rows.length > 0) {
          const normalizedRows: MenuItemDto[] = rows
            .filter((r: any) => !LEGACY_TESTING_MENU_IDS.has(r.id)
              && r.id !== 'memmap-payload:upload' && r.id !== 'memmap-manager:upload' && r.id !== 'testing:create-device-testing')
            .map((r: any) => {
              if (
                r.id === 'memmap-payload:manager' ||
                r.id === 'memmap-payload:main' ||
                (!r.route || r.route.includes('/memmap-payload') || r.route.includes('tab=memmap'))
              ) {
                return {
                  ...r,
                  title: 'MEMMAP PAYLOAD',
                  icon: 'Files',
                  route: '/plugins/memmap-manager?tab=manager',
                  pluginId: 'memmap-manager',
                  tab: 'manager',
                };
              }
              return r;
            });
          // Keep existing IDs/permissions; expose newly introduced view cards even on older databases.
          for (const item of SYSTEM_MENU_ITEMS.filter(
            (item) => item.pluginId === 'lorawan-chirpstack' || item.pluginId === 'testing' || item.pluginId === 'rd-testing',
          )) {
            if (!normalizedRows.some((row) => row.id === item.id)) normalizedRows.push({ ...item });
          }
          normalizedRows.sort((a, b) => (a.order || 0) - (b.order || 0));
          const seen = new Set<string>();
          const deduplicated: MenuItemDto[] = [];
          for (const item of normalizedRows) {
            const key = (item.route || item.id || '').trim().toLowerCase();
            if (!seen.has(key)) {
              seen.add(key);
              deduplicated.push({
                ...item,
                permissionKey: item.permissionKey || SYSTEM_MENU_ITEMS.find((seed) => seed.id === item.id)?.permissionKey,
              });
            }
          }
          return deduplicated;
        }
      }
    } catch (err: any) {
      this.logger.warn(`Could not fetch system_menu_items from DB: ${err.message}. Using default list.`);
    }

    const seen = new Set<string>();
    const deduplicated: MenuItemDto[] = [];
    for (const item of SYSTEM_MENU_ITEMS) {
      const key = (item.route || item.id || '').trim().toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        deduplicated.push(item);
      }
    }
    return deduplicated;
  }

  /**
   * Lấy ma trận phân quyền theo role
   */
  async getRoleAssignments(): Promise<Record<string, string[]>> {
    try {
      const ds = this.dbService.getDataSourceForTable('role_menu_permissions');
      if (ds && ds.isInitialized) {
        const rows = await ds.query(
          `SELECT role_code as "roleCode", menu_item_id as "menuItemId" FROM role_menu_permissions`
        );
        if (Array.isArray(rows) && rows.length > 0) {
          const result: Record<string, string[]> = {};
          for (const row of rows) {
            const role = (row.roleCode || '').toUpperCase();
            if (!result[role]) {
              result[role] = [];
            }
            if (row.menuItemId && !result[role].includes(row.menuItemId)) {
              result[role].push(row.menuItemId);
            }
          }
          // Merge with cache for any unassigned roles
          return { ...this.roleAssignmentsCache, ...result };
        }
      }
    } catch (err: any) {
      this.logger.warn(`Could not fetch role_menu_permissions from DB: ${err.message}. Using cache.`);
    }

    return this.roleAssignmentsCache;
  }

  /**
   * Gán quyền menu cho một Role cụ thể
   */
  async assignRoleMenu(roleCode: string, menuItemIds: string[]): Promise<boolean> {
    const normalizedRole = (roleCode || '').trim().toUpperCase();
    if (!normalizedRole) {
      return false;
    }

    // Cập nhật in-memory cache trước
    this.roleAssignmentsCache[normalizedRole] = Array.isArray(menuItemIds) ? [...menuItemIds] : [];

    // Cập nhật persistent DB nếu bảng tồn tại
    try {
      const ds = this.dbService.getDataSourceForTable('role_menu_permissions');
      if (ds && ds.isInitialized) {
        // Đảm bảo các menu item tồn tại trong system_schema.menu_items trước khi insert FK
        for (const itemId of menuItemIds) {
          await this.ensureMenuItemExists(itemId);
        }

        await ds.query(`DELETE FROM role_menu_permissions WHERE UPPER(role_code) = $1`, [normalizedRole]);
        for (const itemId of menuItemIds) {
          await ds.query(
            `INSERT INTO role_menu_permissions (role_code, menu_item_id)
             SELECT $1, id FROM system_schema.menu_items WHERE id = $2
             ON CONFLICT DO NOTHING`,
            [normalizedRole, itemId]
          );
        }
      }
    } catch (err: any) {
      this.logger.warn(`Failed persisting role_menu_permissions to DB: ${err.message}. Saved in memory.`);
    }

    return true;
  }

  /**
   * Lấy danh sách Cards cho người dùng hiện tại theo vai trò (Roles)
   */
  async getCardsForRoles(roles: string[]): Promise<MenuItemDto[]> {
    const allItems = await this.getAllMenuItems();
    const roleMatrix = await this.getRoleAssignments();

    const normalizedRoles = (roles || []).map((r) => (r || '').trim().toUpperCase());

    const isSuperAdmin =
      normalizedRoles.includes('ADMIN') ||
      normalizedRoles.includes('SUPER_ADMIN') ||
      normalizedRoles.includes('ADMINISTRATOR');

    if (isSuperAdmin) {
      const adminAssignments = roleMatrix['ADMIN'] || roleMatrix['SUPER_ADMIN'];
      if (Array.isArray(adminAssignments) && adminAssignments.length > 0) {
        const allowedIds = new Set(adminAssignments);
        const filtered = allItems.filter((item) => allowedIds.has(item.id));
        if (filtered.length > 0) return filtered;
      }
      return allItems;
    }

    // Nếu không có role nào được truyền hoặc token không xác định role -> Trả về danh sách mặc định/toàn bộ
    if (normalizedRoles.length === 0) {
      return allItems;
    }

    const allowedIds = new Set<string>();
    for (const r of normalizedRoles) {
      const list = roleMatrix[r] || [];
      list.forEach((id) => allowedIds.add(id));
    }

    if (allowedIds.size === 0) {
      return allItems;
    }

    if (allowedIds.has('memmap-payload:manager') || allowedIds.has('memmap-manager:list')) {
      allowedIds.add('memmap-payload:manager');
      allowedIds.add('memmap-payload:upload');
      allowedIds.add('memmap-manager:list');
      allowedIds.add('memmap-manager:upload');
    }

    return allItems.filter((item) => allowedIds.has(item.id));
  }

  private getFolderDataSource() {
    return this.dbService.getDataSourceForTable('system_menu_items');
  }

  /** Seed idempotent: folder "Devices" + 6 list-device cards + view permission grants. */
  async syncMenuFoldersToDatabase(): Promise<void> {
    try {
      const ds = this.getFolderDataSource();
      if (!ds || !ds.isInitialized) return;
      await ds.query(
        `INSERT INTO system_schema.menu_folders (id, name, view_permission, created_at, updated_at)
         VALUES ($1, $2, $3, NOW(), NOW()) ON CONFLICT (id) DO NOTHING`,
        [DEFAULT_DEVICE_FOLDER_ID, 'Devices', DEFAULT_DEVICE_FOLDER_PERMISSION],
      );
      for (const cardId of DEFAULT_DEVICE_FOLDER_CARDS) {
        await ds.query(
          `INSERT INTO system_schema.menu_folder_cards (folder_id, card_id)
           VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [DEFAULT_DEVICE_FOLDER_ID, cardId],
        );
      }
      await ds.query(
        `INSERT INTO system_schema.permission ("name", "description", "module", "action")
         VALUES ($1, 'Xem folder Devices trên launcher', 'menu', 'read') ON CONFLICT ("name") DO NOTHING`,
        [DEFAULT_DEVICE_FOLDER_PERMISSION],
      );
      for (const role of DEFAULT_FOLDER_ROLES) {
        await ds.query(
          `INSERT INTO system_schema.role_permissions (role_id, permission_id)
           SELECT r."id", p."id" FROM system_schema."roles" r, system_schema."permission" p
           WHERE UPPER(r."code") = UPPER($1) AND p."name" = $2
           ON CONFLICT DO NOTHING`,
          [role, DEFAULT_DEVICE_FOLDER_PERMISSION],
        );
      }
    } catch (err: any) {
      this.logger.warn(`Could not seed menu_folders: ${err.message}`);
    }
  }

  async getMenuFolders(roles: string[] = []) {
    const normalized = (roles || []).filter(Boolean).map((r) => String(r).toUpperCase());
    const isAdmin = normalized.some((r) => ['SUPER_ADMIN', 'ADMIN', 'ADMINISTRATOR', 'SUB_ADMIN'].includes(r));
    const ds = this.getFolderDataSource();
    if (!ds || !ds.isInitialized) return [];
    const rows: any[] = await ds.query(
      `SELECT f.id, f.name, f.view_permission as "viewPermission",
              COALESCE(ARRAY_AGG(c.card_id) FILTER (WHERE c.card_id IS NOT NULL), '{}') as "cardIds"
       FROM system_schema.menu_folders f
       LEFT JOIN system_schema.menu_folder_cards c ON c.folder_id = f.id
       GROUP BY f.id, f.name, f.view_permission
       ORDER BY f.id`,
    );
    if (isAdmin) return rows;
    const permRows: any[] = await ds.query(
      `SELECT p."name" FROM system_schema.role_permissions rp
       JOIN system_schema."roles" r ON r."id" = rp."role_id"
       JOIN system_schema."permission" p ON p."id" = rp."permission_id"
       WHERE UPPER(r."code") = ANY($1)`,
      [normalized],
    ).catch(() => []);
    const granted = new Set((permRows || []).map((p: any) => String(p.name).toUpperCase()));
    return rows.filter((f) => !f.viewPermission || granted.has(String(f.viewPermission).toUpperCase()));
  }

  async createMenuFolder(body: any): Promise<string> {
    const ds = this.getFolderDataSource();
    const id = String(body?.id || `folder-${Date.now().toString(36)}`).trim();
    await ds.query(
      `INSERT INTO system_schema.menu_folders (id, name, view_permission, created_at, updated_at)
       VALUES ($1, $2, $3, NOW(), NOW()) ON CONFLICT (id) DO NOTHING`,
      [id, String(body?.name || id).trim(), body?.viewPermission || null],
    );
    if (Array.isArray(body?.cardIds)) await this.setMenuFolderCards(id, body.cardIds);
    return id;
  }

  async updateMenuFolder(id: string, body: any): Promise<void> {
    const ds = this.getFolderDataSource();
    await ds.query(
      `UPDATE system_schema.menu_folders SET name = $1, view_permission = $2, updated_at = NOW() WHERE id = $3`,
      [body?.name, body?.viewPermission ?? null, id],
    );
    if (Array.isArray(body?.cardIds)) await this.setMenuFolderCards(id, body.cardIds);
  }

  async deleteMenuFolder(id: string): Promise<void> {
    const ds = this.getFolderDataSource();
    await ds.query(`DELETE FROM system_schema.menu_folder_cards WHERE folder_id = $1`, [id]);
    await ds.query(`DELETE FROM system_schema.menu_folders WHERE id = $1`, [id]);
  }

  async setMenuFolderCards(id: string, cardIds: string[]): Promise<void> {
    const ds = this.getFolderDataSource();
    await ds.query(`DELETE FROM system_schema.menu_folder_cards WHERE folder_id = $1`, [id]);
    for (const cardId of cardIds || []) {
      if (!cardId) continue;
      await ds.query(
        `INSERT INTO system_schema.menu_folder_cards (folder_id, card_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
        [id, String(cardId)],
      );
    }
  }
}