-- ==============================================================================
-- MIGRATION: 038_launcher_menu_folders.sql (DRAFT - apply via itest-database)
-- Module: identity / menu
-- Schema: system_schema
-- Description: Shared launcher folders (Phương án A):
--   system_schema.menu_folders + system_schema.menu_folder_cards,
--   seed default "Devices" folder with 6 list-device cards and
--   menu:folder:devices:view permission for admin/sub_admin/engineering/operator.
-- Idempotent, forward-only, no delete/update of existing data.
-- ==============================================================================

SET search_path TO system_schema, public;

CREATE TABLE IF NOT EXISTS system_schema."menu_folders" (
  "id" TEXT PRIMARY KEY,
  "name" TEXT NOT NULL,
  "view_permission" TEXT,
  "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS system_schema."menu_folder_cards" (
  "folder_id" TEXT NOT NULL REFERENCES system_schema."menu_folders"("id") ON DELETE CASCADE,
  "card_id" TEXT NOT NULL,
  PRIMARY KEY ("folder_id", "card_id")
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'itest_system_user') THEN
    GRANT ALL PRIVILEGES ON TABLE system_schema."menu_folders" TO itest_system_user;
    GRANT ALL PRIVILEGES ON TABLE system_schema."menu_folder_cards" TO itest_system_user;
  END IF;
END $$;

-- Seed folder (idempotent)
INSERT INTO system_schema."menu_folders" ("id", "name", "view_permission")
VALUES ('devices', 'Devices', 'menu:folder:devices:view')
ON CONFLICT ("id") DO NOTHING;

INSERT INTO system_schema."menu_folder_cards" ("folder_id", "card_id")
VALUES
  ('devices', 'device:manage'),
  ('devices', 'device:devices'),
  ('devices', 'device-traceability:devices'),
  ('devices', 'rd-testing:devices'),
  ('devices', 'lorawan-chirpstack:devices'),
  ('devices', 'device-payload:main')
ON CONFLICT ("folder_id", "card_id") DO NOTHING;

INSERT INTO system_schema."permission" ("name", "description", "module", "action")
VALUES ('menu:folder:devices:view', 'Xem folder Devices trên launcher', 'menu', 'read')
ON CONFLICT ("name") DO NOTHING;

INSERT INTO system_schema."role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM system_schema."roles" r
CROSS JOIN system_schema."permission" p
WHERE UPPER(r."code") IN ('SUPER_ADMIN', 'ADMIN', 'SUB_ADMIN', 'ENGINEERING', 'OPERATOR')
  AND p."name" = 'menu:folder:devices:view'
ON CONFLICT DO NOTHING;
