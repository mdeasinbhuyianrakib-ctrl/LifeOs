import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';

// Local SQLite mirrors the cloud schema (supabase). Every row has:
//  id (client-generated uuid), updated_at, version, deleted_at (soft delete) and
//  dirty=1 while a change is waiting to be synced to the cloud (sync comes in Phase 5).

export type Habit = { id: string; title: string; category: string | null; created_at: string };
export type Completion = { habit_id: string; completed_on: string };
export type Task = {
  id: string; title: string; priority: number; status: 'todo' | 'done';
  completed_at: string | null; created_at: string; remind_at: string | null;
};

const now = () => new Date().toISOString();

export async function migrate(db: SQLiteDatabase) {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const version = row?.user_version ?? 0;
  if (version < 1) {
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS habits (
        id TEXT PRIMARY KEY NOT NULL, user_id TEXT, title TEXT NOT NULL, category TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
        version INTEGER NOT NULL DEFAULT 1, dirty INTEGER NOT NULL DEFAULT 1
      );
      CREATE TABLE IF NOT EXISTS habit_completions (
        id TEXT PRIMARY KEY NOT NULL, user_id TEXT, habit_id TEXT NOT NULL, completed_on TEXT NOT NULL,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
        version INTEGER NOT NULL DEFAULT 1, dirty INTEGER NOT NULL DEFAULT 1
      );
      CREATE UNIQUE INDEX IF NOT EXISTS hc_one_per_day
        ON habit_completions (habit_id, completed_on) WHERE deleted_at IS NULL;
      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY NOT NULL, user_id TEXT, title TEXT NOT NULL,
        priority INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'todo', completed_at TEXT,
        created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
        version INTEGER NOT NULL DEFAULT 1, dirty INTEGER NOT NULL DEFAULT 1
      );
    `);
    await db.execAsync('PRAGMA user_version = 1');
  }
  if (version < 2) {
    await db.execAsync('ALTER TABLE tasks ADD COLUMN remind_at TEXT');
    await db.execAsync('PRAGMA user_version = 2');
  }
  if (version < 3) {
    const C = `created_at TEXT NOT NULL, updated_at TEXT NOT NULL, deleted_at TEXT,
      version INTEGER NOT NULL DEFAULT 1, dirty INTEGER NOT NULL DEFAULT 1`;
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS goals (id TEXT PRIMARY KEY NOT NULL, user_id TEXT, title TEXT NOT NULL,
        period TEXT NOT NULL DEFAULT 'monthly', target_date TEXT, progress INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'active', ${C});
      CREATE TABLE IF NOT EXISTS goal_milestones (id TEXT PRIMARY KEY NOT NULL, user_id TEXT, goal_id TEXT NOT NULL,
        title TEXT NOT NULL, is_done INTEGER NOT NULL DEFAULT 0, ${C});
      CREATE TABLE IF NOT EXISTS calendar_events (id TEXT PRIMARY KEY NOT NULL, user_id TEXT, title TEXT NOT NULL,
        starts_at TEXT NOT NULL, recurrence_rule TEXT, remind INTEGER NOT NULL DEFAULT 0, ${C});
      CREATE TABLE IF NOT EXISTS transactions (id TEXT PRIMARY KEY NOT NULL, user_id TEXT, type TEXT NOT NULL,
        amount_minor INTEGER NOT NULL, currency TEXT NOT NULL, category TEXT, note TEXT, occurred_on TEXT NOT NULL,
        base_currency TEXT, exchange_rate REAL, rate_date TEXT, rate_is_manual INTEGER NOT NULL DEFAULT 0,
        base_amount_minor INTEGER, ${C});
      CREATE TABLE IF NOT EXISTS budgets (id TEXT PRIMARY KEY NOT NULL, user_id TEXT, category TEXT NOT NULL,
        month TEXT NOT NULL, amount_minor INTEGER NOT NULL, currency TEXT NOT NULL, ${C});
      CREATE TABLE IF NOT EXISTS savings_goals (id TEXT PRIMARY KEY NOT NULL, user_id TEXT, title TEXT NOT NULL,
        target_minor INTEGER NOT NULL, saved_minor INTEGER NOT NULL DEFAULT 0, currency TEXT NOT NULL, ${C});
      CREATE TABLE IF NOT EXISTS exchange_rates (id TEXT PRIMARY KEY NOT NULL, user_id TEXT, base_currency TEXT NOT NULL,
        quote_currency TEXT NOT NULL, rate REAL NOT NULL, rate_date TEXT NOT NULL, is_manual INTEGER NOT NULL DEFAULT 1, ${C});
    `);
    await db.execAsync('PRAGMA user_version = 3');
  }
}

// ── Habits ────────────────────────────────────────────────────
export const listHabits = (db: SQLiteDatabase) =>
  db.getAllAsync<Habit>(
    'SELECT id, title, category, created_at FROM habits WHERE deleted_at IS NULL ORDER BY created_at',
  );

export const listCompletions = (db: SQLiteDatabase) =>
  db.getAllAsync<Completion>(
    'SELECT habit_id, completed_on FROM habit_completions WHERE deleted_at IS NULL',
  );

export async function addHabit(db: SQLiteDatabase, title: string) {
  const t = now();
  await db.runAsync(
    'INSERT INTO habits (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)',
    [randomUUID(), title, t, t],
  );
}

export async function deleteHabit(db: SQLiteDatabase, id: string) {
  const t = now();
  await db.runAsync(
    'UPDATE habits SET deleted_at = ?, updated_at = ?, version = version + 1, dirty = 1 WHERE id = ?',
    [t, t, id],
  );
}

export async function toggleCompletion(db: SQLiteDatabase, habitId: string, date: string) {
  const t = now();
  const existing = await db.getFirstAsync<{ id: string }>(
    'SELECT id FROM habit_completions WHERE habit_id = ? AND completed_on = ? AND deleted_at IS NULL',
    [habitId, date],
  );
  if (existing) {
    await db.runAsync(
      'UPDATE habit_completions SET deleted_at = ?, updated_at = ?, version = version + 1, dirty = 1 WHERE id = ?',
      [t, t, existing.id],
    );
  } else {
    await db.runAsync(
      'INSERT INTO habit_completions (id, habit_id, completed_on, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
      [randomUUID(), habitId, date, t, t],
    );
  }
}

// ── Tasks ─────────────────────────────────────────────────────
export const listTasks = (db: SQLiteDatabase) =>
  db.getAllAsync<Task>(
    `SELECT id, title, priority, status, completed_at, created_at, remind_at FROM tasks
     WHERE deleted_at IS NULL ORDER BY priority DESC, created_at`,
  );

export async function addTask(db: SQLiteDatabase, title: string, priority: number, remindAt: string | null) {
  const t = now();
  const id = randomUUID();
  await db.runAsync(
    'INSERT INTO tasks (id, title, priority, remind_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    [id, title, priority, remindAt, t, t],
  );
  return id;
}

export async function toggleTask(db: SQLiteDatabase, id: string) {
  const t = now();
  await db.runAsync(
    `UPDATE tasks SET
       status = CASE status WHEN 'done' THEN 'todo' ELSE 'done' END,
       completed_at = CASE status WHEN 'done' THEN NULL ELSE ? END,
       updated_at = ?, version = version + 1, dirty = 1
     WHERE id = ?`,
    [t, t, id],
  );
}

export async function deleteTask(db: SQLiteDatabase, id: string) {
  const t = now();
  await db.runAsync(
    'UPDATE tasks SET deleted_at = ?, updated_at = ?, version = version + 1, dirty = 1 WHERE id = ?',
    [t, t, id],
  );
}
