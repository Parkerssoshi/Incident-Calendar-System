-- 0002_seed_systems.sql: Seed initial systems

INSERT OR IGNORE INTO systems (id, name, color, description, is_active, created_at)
VALUES
  ('sys_iloan', 'I-Loan', '#2563EB', 'ระบบสินเชื่อ I-Loan', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('sys_core_api', 'Core API', '#7C3AED', 'บริการ Core API หลักขององค์กร', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('sys_mobile_app', 'Mobile App', '#059669', 'แอปพลิเคชันมือถือสำหรับลูกค้า', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  ('sys_web_portal', 'Web Portal', '#D97706', 'เว็บพอร์ทัลและหน้าบริการออนไลน์', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'));
