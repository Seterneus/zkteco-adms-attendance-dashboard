PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS companies (
    id TEXT PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE,
    email TEXT, phone TEXT, country TEXT NOT NULL DEFAULT 'Saudi Arabia',
    timezone TEXT NOT NULL DEFAULT 'Asia/Riyadh', status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended','trial','archived')),
    plan TEXT NOT NULL DEFAULT 'trial' CHECK (plan IN ('trial','starter','business','enterprise')),
    trial_ends_at TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), deleted_at TEXT
  );

CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id), name TEXT NOT NULL,
    email TEXT NOT NULL, password_hash TEXT, role TEXT NOT NULL CHECK (role IN ('company_admin','hr','branch_manager','viewer')),
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','invited','disabled')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    deleted_at TEXT, UNIQUE(company_id, email), UNIQUE(id, company_id)
  );

CREATE TABLE IF NOT EXISTS user_invitations (
    id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id), user_id TEXT NOT NULL REFERENCES users(id),
    token_hash TEXT NOT NULL UNIQUE, expires_at TEXT NOT NULL, used_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    FOREIGN KEY (user_id, company_id) REFERENCES users(id, company_id)
  );

CREATE TABLE IF NOT EXISTS branches (
    id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id), name TEXT NOT NULL, code TEXT,
    city TEXT, address TEXT, timezone TEXT, status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    deleted_at TEXT, UNIQUE(company_id, code), UNIQUE(id, company_id)
  );

CREATE TABLE IF NOT EXISTS employees (
    id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id), branch_id TEXT REFERENCES branches(id),
    employee_code TEXT NOT NULL, name TEXT NOT NULL, email TEXT, phone TEXT, pin TEXT, department TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
    hired_at TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), deleted_at TEXT,
    UNIQUE(company_id, employee_code), UNIQUE(id, company_id),
    FOREIGN KEY (branch_id, company_id) REFERENCES branches(id, company_id)
  );

CREATE TABLE IF NOT EXISTS devices (
    id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id), branch_id TEXT REFERENCES branches(id),
    serial_number TEXT NOT NULL, name TEXT, model TEXT, protocol TEXT NOT NULL DEFAULT 'adms',
    last_seen_at TEXT, status TEXT NOT NULL DEFAULT 'offline' CHECK (status IN ('online','offline','disabled')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    deleted_at TEXT, UNIQUE(company_id, serial_number), UNIQUE(id, company_id),
    FOREIGN KEY (branch_id, company_id) REFERENCES branches(id, company_id)
  );

CREATE TABLE IF NOT EXISTS device_api_keys (
    id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id), device_id TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    revoked_at TEXT, FOREIGN KEY (device_id, company_id) REFERENCES devices(id, company_id)
  );

CREATE TABLE IF NOT EXISTS shifts (
    id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id), name TEXT NOT NULL,
    start_time TEXT NOT NULL, end_time TEXT NOT NULL, grace_minutes INTEGER NOT NULL DEFAULT 0,
    workdays TEXT NOT NULL DEFAULT '[0,1,2,3,4]', status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','archived')),
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );

CREATE TABLE IF NOT EXISTS employee_shift_assignments (
    id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id), employee_id TEXT NOT NULL,
    shift_id TEXT NOT NULL, starts_on TEXT NOT NULL, ends_on TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    FOREIGN KEY (employee_id, company_id) REFERENCES employees(id, company_id),
    FOREIGN KEY (shift_id, company_id) REFERENCES shifts(id, company_id),
    UNIQUE(company_id, employee_id, starts_on)
  );

CREATE TABLE IF NOT EXISTS attendance_events (
    id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id), employee_id TEXT REFERENCES employees(id),
    device_id TEXT REFERENCES devices(id), occurred_at TEXT NOT NULL, event_type TEXT NOT NULL DEFAULT 'punch',
    verify_mode TEXT, raw_payload TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    UNIQUE(company_id, device_id, employee_id, occurred_at),
    FOREIGN KEY (employee_id, company_id) REFERENCES employees(id, company_id),
    FOREIGN KEY (device_id, company_id) REFERENCES devices(id, company_id)
  );

CREATE TABLE IF NOT EXISTS leave_requests (
    id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id), employee_id TEXT NOT NULL REFERENCES employees(id),
    leave_type TEXT NOT NULL, starts_on TEXT NOT NULL, ends_on TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected')),
    note TEXT, reviewed_by TEXT REFERENCES users(id), reviewed_at TEXT,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    FOREIGN KEY (employee_id, company_id) REFERENCES employees(id, company_id),
    FOREIGN KEY (reviewed_by, company_id) REFERENCES users(id, company_id)
  );

CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY, company_id TEXT REFERENCES companies(id), actor_user_id TEXT, action TEXT NOT NULL,
    entity_type TEXT, entity_id TEXT, metadata TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
  );

CREATE INDEX IF NOT EXISTS idx_users_company ON users(company_id, status);

CREATE INDEX IF NOT EXISTS idx_invitations_user ON user_invitations(company_id, user_id, expires_at);

CREATE INDEX IF NOT EXISTS idx_branches_company ON branches(company_id, status);

CREATE INDEX IF NOT EXISTS idx_employees_company_branch ON employees(company_id, branch_id, status);

CREATE INDEX IF NOT EXISTS idx_devices_company_branch ON devices(company_id, branch_id, status);

CREATE INDEX IF NOT EXISTS idx_device_keys_device ON device_api_keys(company_id, device_id, revoked_at);

CREATE INDEX IF NOT EXISTS idx_events_company_time ON attendance_events(company_id, occurred_at);

CREATE INDEX IF NOT EXISTS idx_events_employee_time ON attendance_events(company_id, employee_id, occurred_at);

CREATE UNIQUE INDEX IF NOT EXISTS idx_shifts_id_company ON shifts(id, company_id);

CREATE INDEX IF NOT EXISTS idx_shift_assignments_employee_date ON employee_shift_assignments(company_id, employee_id, starts_on, ends_on);

CREATE INDEX IF NOT EXISTS idx_leave_company_status ON leave_requests(company_id, status, starts_on);

CREATE TABLE IF NOT EXISTS branch_manager_assignments (
  user_id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  FOREIGN KEY (user_id, company_id) REFERENCES users(id, company_id),
  FOREIGN KEY (branch_id, company_id) REFERENCES branches(id, company_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_manual_attendance_punch ON attendance_events(company_id, employee_id, occurred_at)
  WHERE device_id IS NULL AND verify_mode='manual';

CREATE TABLE IF NOT EXISTS company_adms_settings (
 company_id TEXT PRIMARY KEY REFERENCES companies(id),
 domain TEXT NOT NULL UNIQUE COLLATE NOCASE,
 port INTEGER NOT NULL CHECK(port BETWEEN 1 AND 65535),
 device_limit INTEGER CHECK(device_limit IS NULL OR device_limit > 0)
);

CREATE TABLE IF NOT EXISTS adms_discoveries (
 company_id TEXT NOT NULL REFERENCES companies(id),
 serial TEXT NOT NULL,
 source_ip TEXT NOT NULL,
 domain TEXT NOT NULL,
 port INTEGER NOT NULL,
 first_seen TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 last_seen TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 device_id TEXT,
 PRIMARY KEY(company_id, serial),
 FOREIGN KEY(device_id, company_id) REFERENCES devices(id, company_id)
);

CREATE TABLE IF NOT EXISTS direct_adms_inbox (
 serial TEXT PRIMARY KEY,
 first_seen TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 last_seen TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS device_user_sync_jobs (
 id TEXT PRIMARY KEY,
 company_id TEXT NOT NULL REFERENCES companies(id),
 device_id TEXT NOT NULL,
 direction TEXT NOT NULL CHECK(direction IN ('pull','push')),
 state TEXT NOT NULL DEFAULT 'queued' CHECK(state IN ('queued','dispatched','completed','failed','cancelled')),
 employee_code TEXT,
 employee_name TEXT,
 created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 FOREIGN KEY(device_id,company_id) REFERENCES devices(id,company_id)
);
CREATE INDEX IF NOT EXISTS idx_sync_jobs_device ON device_user_sync_jobs(company_id,device_id,state,created_at);
CREATE TABLE IF NOT EXISTS device_user_candidates (
 company_id TEXT NOT NULL REFERENCES companies(id),
 device_id TEXT NOT NULL,
 employee_code TEXT NOT NULL,
 employee_name TEXT NOT NULL,
 received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 PRIMARY KEY(company_id,device_id,employee_code),
 FOREIGN KEY(device_id,company_id) REFERENCES devices(id,company_id)
);

CREATE TABLE IF NOT EXISTS company_branding (
 company_id TEXT PRIMARY KEY REFERENCES companies(id),
 logo_base64 TEXT NOT NULL,
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE IF NOT EXISTS device_auto_sync (
 company_id TEXT NOT NULL,
 device_id TEXT NOT NULL,
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 last_requested_at TEXT,
 last_received_at TEXT,
 PRIMARY KEY(company_id,device_id),
 FOREIGN KEY(device_id,company_id) REFERENCES devices(id,company_id)
);

CREATE TABLE IF NOT EXISTS device_sync_delivery (
 command_id INTEGER PRIMARY KEY AUTOINCREMENT,
 job_id TEXT NOT NULL UNIQUE REFERENCES device_user_sync_jobs(id),
 attempts INTEGER NOT NULL DEFAULT 0,
 last_attempt_at TEXT,
 acknowledged_at TEXT,
 return_code INTEGER
);

CREATE TABLE IF NOT EXISTS departments (
 id TEXT PRIMARY KEY, company_id TEXT NOT NULL REFERENCES companies(id),
 name TEXT NOT NULL COLLATE NOCASE, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 UNIQUE(company_id,name), UNIQUE(id,company_id)
);
CREATE TABLE IF NOT EXISTS employee_device_policy (
 company_id TEXT NOT NULL, employee_id TEXT NOT NULL,
 verify_mode TEXT NOT NULL DEFAULT 'device_default' CHECK(verify_mode IN ('device_default','fingerprint','face','password','card','fingerprint_and_password','face_and_password')),
 device_privilege TEXT NOT NULL DEFAULT 'employee' CHECK(device_privilege IN ('employee','registrar','administrator','super_admin')),
 updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 PRIMARY KEY(company_id,employee_id),
 FOREIGN KEY(employee_id,company_id) REFERENCES employees(id,company_id)
);

CREATE TABLE IF NOT EXISTS device_employee_profiles (
 company_id TEXT NOT NULL, device_id TEXT NOT NULL, employee_code TEXT NOT NULL,
 reported_name TEXT, terminal_uid TEXT, reported_privilege TEXT, reported_verify_mode TEXT,
 card_present INTEGER, password_present INTEGER, group_code TEXT,
 received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
 PRIMARY KEY(company_id,device_id,employee_code),
 FOREIGN KEY(device_id,company_id) REFERENCES devices(id,company_id)
);
CREATE TABLE IF NOT EXISTS device_sync_receipts (
 job_id TEXT PRIMARY KEY REFERENCES device_user_sync_jobs(id),
 last_payload_at TEXT NOT NULL, batches INTEGER NOT NULL DEFAULT 1
);
