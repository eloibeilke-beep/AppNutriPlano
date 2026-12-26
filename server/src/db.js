import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '..');

function resolveDatabasePath() {
  const configured = process.env.DB_PATH;
  if (!configured) {
    fs.mkdirSync(path.join(serverRoot, 'data'), { recursive: true });
    return path.join(serverRoot, 'data', 'nutriplano.db');
  }
  if (configured === ':memory:') return configured;
  const resolved = path.isAbsolute(configured) ? configured : path.resolve(process.cwd(), configured);
  fs.mkdirSync(path.dirname(resolved), { recursive: true });
  return resolved;
}

export const dbPath = resolveDatabasePath();
export const db = new Database(dbPath);

if (dbPath !== ':memory:') {
  db.pragma('journal_mode = WAL');
}
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'nutritionist', 'client')),
    avatar_color TEXT NOT NULL DEFAULT 'emerald',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    nutritionist_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    phone TEXT,
    birth_date TEXT,
    sex TEXT,
    height_cm REAL,
    goal TEXT,
    activity_level TEXT,
    meals_per_day INTEGER NOT NULL DEFAULT 5 CHECK (meals_per_day BETWEEN 4 AND 6),
    restrictions TEXT,
    notes TEXT,
    status TEXT NOT NULL DEFAULT 'onboarding' CHECK (status IN ('active', 'onboarding', 'inactive')),
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS foods (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    category TEXT NOT NULL DEFAULT 'Outros',
    unit TEXT NOT NULL DEFAULT 'g' CHECK (unit IN ('g', 'ml', 'un')),
    unit_weight_g REAL,
    cooking_factor REAL NOT NULL DEFAULT 1,
    correction_factor REAL NOT NULL DEFAULT 1,
    kcal REAL NOT NULL DEFAULT 0,
    protein REAL NOT NULL DEFAULT 0,
    carbs REAL NOT NULL DEFAULT 0,
    fat REAL NOT NULL DEFAULT 0,
    fiber REAL NOT NULL DEFAULT 0,
    price_per_kg REAL NOT NULL DEFAULT 0,
    price_per_unit REAL NOT NULL DEFAULT 0,
    notes TEXT
  );

  CREATE TABLE IF NOT EXISTS plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    nutritionist_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    start_date TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('active', 'draft', 'archived')),
    meals_per_day INTEGER NOT NULL DEFAULT 5 CHECK (meals_per_day BETWEEN 4 AND 6),
    notes TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS plan_meals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_id INTEGER NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
    weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
    slot TEXT NOT NULL,
    title TEXT NOT NULL,
    time TEXT NOT NULL DEFAULT '12:00',
    guidance TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0,
    UNIQUE (plan_id, weekday, slot)
  );

  CREATE TABLE IF NOT EXISTS plan_meal_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    meal_id INTEGER NOT NULL REFERENCES plan_meals(id) ON DELETE CASCADE,
    food_id INTEGER NOT NULL REFERENCES foods(id) ON DELETE RESTRICT,
    amount_g REAL NOT NULL CHECK (amount_g > 0),
    note TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  -- Opções que a nutricionista define por horário de refeição (ex.: café da manhã).
  -- O paciente escolhe uma opção por dia da semana, alternando entre Semana A e B.
  CREATE TABLE IF NOT EXISTS plan_meal_options (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_id INTEGER NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
    slot TEXT NOT NULL,
    title TEXT NOT NULL,
    time TEXT,
    guidance TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS plan_meal_option_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    option_id INTEGER NOT NULL REFERENCES plan_meal_options(id) ON DELETE CASCADE,
    food_id INTEGER NOT NULL REFERENCES foods(id) ON DELETE RESTRICT,
    amount_g REAL NOT NULL CHECK (amount_g > 0),
    note TEXT,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS plan_meal_choices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    plan_id INTEGER NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
    client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    weekday INTEGER NOT NULL CHECK (weekday BETWEEN 0 AND 6),
    slot TEXT NOT NULL,
    week INTEGER NOT NULL DEFAULT 0 CHECK (week IN (0, 1)),
    option_id INTEGER NOT NULL REFERENCES plan_meal_options(id) ON DELETE CASCADE,
    updated_at TEXT NOT NULL,
    UNIQUE (plan_id, weekday, slot, week)
  );

  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL,
    read_at TEXT
  );

  CREATE TABLE IF NOT EXISTS meal_completions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    meal_id INTEGER NOT NULL REFERENCES plan_meals(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    completed_at TEXT NOT NULL,
    UNIQUE (client_id, meal_id, date)
  );

  CREATE TABLE IF NOT EXISTS weight_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
    date TEXT NOT NULL,
    weight_kg REAL NOT NULL CHECK (weight_kg > 0),
    waist_cm REAL,
    notes TEXT,
    created_at TEXT NOT NULL,
    UNIQUE (client_id, date)
  );

  CREATE INDEX IF NOT EXISTS idx_clients_nutritionist ON clients(nutritionist_id);
  CREATE INDEX IF NOT EXISTS idx_plans_client ON plans(client_id);
  CREATE INDEX IF NOT EXISTS idx_plan_meals_plan ON plan_meals(plan_id, weekday);
  CREATE INDEX IF NOT EXISTS idx_plan_items_meal ON plan_meal_items(meal_id);
  CREATE INDEX IF NOT EXISTS idx_plan_options_plan ON plan_meal_options(plan_id, slot);
  CREATE INDEX IF NOT EXISTS idx_plan_option_items_option ON plan_meal_option_items(option_id);
  CREATE INDEX IF NOT EXISTS idx_plan_choices_plan ON plan_meal_choices(plan_id, weekday, slot);
  CREATE INDEX IF NOT EXISTS idx_messages_client ON messages(client_id, created_at);
  CREATE INDEX IF NOT EXISTS idx_completions_client_date ON meal_completions(client_id, date);
  CREATE INDEX IF NOT EXISTS idx_weights_client_date ON weight_logs(client_id, date);
`);

export function nowISO() {
  return new Date().toISOString();
}
