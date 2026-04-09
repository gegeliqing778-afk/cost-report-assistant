import { getDb, saveDb } from './index';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  location TEXT,
  color TEXT DEFAULT '#2ECC8A',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  role TEXT DEFAULT 'user',
  project_ids TEXT,
  last_login DATETIME
);

CREATE TABLE IF NOT EXISTS cost_data (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  project_id INTEGER NOT NULL,
  month TEXT NOT NULL,
  field_name TEXT NOT NULL,
  value REAL NOT NULL,
  unit TEXT DEFAULT '万元',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id) REFERENCES projects(id)
);

CREATE TABLE IF NOT EXISTS change_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cost_data_id INTEGER NOT NULL,
  field_name TEXT NOT NULL,
  old_value REAL,
  new_value REAL,
  operator TEXT,
  changed_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (cost_data_id) REFERENCES cost_data(id)
);

CREATE TABLE IF NOT EXISTS synonym_groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  standard_name TEXT NOT NULL UNIQUE,
  aliases TEXT NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  department TEXT NOT NULL,
  name TEXT NOT NULL,
  file_path TEXT NOT NULL,
  version TEXT,
  uploaded_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
`;

const SEED_SYNONYMS = [
  { standard_name: '项目名称',         aliases: ['工程名称', '项目', '标段名称', '工程项目'] },
  { standard_name: '本月完成产值',     aliases: ['完成产值', '本月产值', '当月完成', '月度完成产值'] },
  { standard_name: '业主批复产值',     aliases: ['批复产值', '业主批复', '甲方批复产值'] },
  { standard_name: '业主应付金额',     aliases: ['应付金额', '甲方应付', '业主应付'] },
  { standard_name: '本月收款金额',     aliases: ['本月收款', '当月收款', '月度收款', '收款金额'] },
  { standard_name: '累计收款金额',     aliases: ['累计收款', '累积回款', '合计收款'] },
  { standard_name: '本月支付下游',     aliases: ['本月支付', '支付分包', '支付劳务', '支付下游金额', '下游支付'] },
  { standard_name: '累计支付下游',     aliases: ['累计支付', '累积支付', '合计支付下游'] },
  { standard_name: '累计支付下游占比', aliases: ['支付占比', '下游占比', '支付比例', '累计支付比例', '累计支付占比'] },
];

const SEED_PROJECTS = [
  { name: '滨江综合体 A 区', location: '浙江省杭州市', color: '#2ECC8A' },
];

const SEED_USERS = [
  { name: '管理员', role: 'admin' },
];

const SEED_SETTINGS = [
  { key: 'ollama_url', value: 'http://localhost:11434' },
  { key: 'ollama_model', value: 'qwen3:8b' },
  { key: 'backup_path', value: './storage/uploads' },
  { key: 'retain_months', value: '12' },
];

/**
 * Migration: fix synonym standard_names that don't match CORE_FIELDS.label,
 * and insert any missing entries. Safe to run on every startup.
 */
function migrateSynonyms(db: any): void {
  // Rename old wrong standard_names to the correct CORE_FIELDS.label values
  const renames: Array<{ from: string; to: string; aliases: string }> = [
    {
      from: '完成产值',
      to: '本月完成产值',
      aliases: JSON.stringify(['完成产值', '本月产值', '当月完成', '月度完成产值']),
    },
    {
      from: '支付下游金额',
      to: '本月支付下游',
      aliases: JSON.stringify(['本月支付', '支付分包', '支付劳务', '支付下游金额', '下游支付']),
    },
    {
      from: '累计支付占比',
      to: '累计支付下游占比',
      aliases: JSON.stringify(['支付占比', '下游占比', '支付比例', '累计支付比例', '累计支付占比']),
    },
  ];
  for (const r of renames) {
    db.run(
      `UPDATE synonym_groups SET standard_name = ?, aliases = ? WHERE standard_name = ?`,
      [r.to, r.aliases, r.from]
    );
  }

  // Insert any entries missing from the DB (won't touch existing correct rows)
  const stmtSyn = db.prepare('INSERT OR IGNORE INTO synonym_groups (standard_name, aliases) VALUES (?, ?)');
  for (const s of SEED_SYNONYMS) {
    stmtSyn.run([s.standard_name, JSON.stringify(s.aliases)]);
  }
  stmtSyn.free();
}

export async function initDatabase(): Promise<void> {
  const db = await getDb();

  // Create tables
  db.run(SCHEMA_SQL);

  // Always run synonym migration so existing DBs get corrected standard_names
  migrateSynonyms(db);

  // Check if already seeded
  const projectCount = db.exec('SELECT COUNT(*) as count FROM projects');
  if (projectCount.length > 0 && projectCount[0].values[0][0] === 0) {
    // Seed projects
    const stmtProj = db.prepare('INSERT INTO projects (name, location, color) VALUES (?, ?, ?)');
    for (const p of SEED_PROJECTS) {
      stmtProj.run([p.name, p.location, p.color]);
    }
    stmtProj.free();

    // Seed users
    const stmtUser = db.prepare('INSERT INTO users (name, role) VALUES (?, ?)');
    for (const u of SEED_USERS) {
      stmtUser.run([u.name, u.role]);
    }
    stmtUser.free();

    // Seed settings
    const stmtSet = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
    for (const s of SEED_SETTINGS) {
      stmtSet.run([s.key, s.value]);
    }
    stmtSet.free();

    saveDb();
    console.log('Database seeded successfully.');
  }

  saveDb();
  console.log('Database initialized.');
}
