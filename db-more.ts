import { randomUUID } from 'expo-crypto';
import type { SQLiteDatabase } from 'expo-sqlite';
import { todayStr } from './dates';
import { toBaseMinor } from './money';

const now = () => new Date().toISOString();
type Table = 'goals' | 'goal_milestones' | 'calendar_events' | 'transactions' | 'budgets' | 'savings_goals';
const softDelete = (db: SQLiteDatabase, table: Table, id: string) => {
  const t = now();
  return db.runAsync(`UPDATE ${table} SET deleted_at = ?, updated_at = ?, version = version + 1, dirty = 1 WHERE id = ?`, [t, t, id]);
};
const touch = 'updated_at = ?, version = version + 1, dirty = 1';

// ── Goals ─────────────────────────────────────────────────────
export type Goal = { id: string; title: string; period: string; target_date: string | null; progress: number; status: string };
export type Milestone = { id: string; goal_id: string; title: string; is_done: number };

export const listGoals = (db: SQLiteDatabase) =>
  db.getAllAsync<Goal>('SELECT id, title, period, target_date, progress, status FROM goals WHERE deleted_at IS NULL ORDER BY created_at DESC');
export const listMilestones = (db: SQLiteDatabase) =>
  db.getAllAsync<Milestone>('SELECT id, goal_id, title, is_done FROM goal_milestones WHERE deleted_at IS NULL ORDER BY created_at');

export async function addGoal(db: SQLiteDatabase, title: string, period: string, targetDate: string | null) {
  const t = now();
  await db.runAsync('INSERT INTO goals (id, title, period, target_date, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    [randomUUID(), title, period, targetDate, t, t]);
}
export const deleteGoal = (db: SQLiteDatabase, id: string) => softDelete(db, 'goals', id);

export async function setGoalProgress(db: SQLiteDatabase, id: string, progress: number) {
  const p = Math.max(0, Math.min(100, Math.round(progress)));
  await db.runAsync(`UPDATE goals SET progress = ?, status = ?, ${touch} WHERE id = ?`, [p, p >= 100 ? 'completed' : 'active', now(), id]);
}

async function recalc(db: SQLiteDatabase, goalId: string) {
  const r = await db.getFirstAsync<{ total: number; done: number }>(
    'SELECT COUNT(*) AS total, COALESCE(SUM(is_done), 0) AS done FROM goal_milestones WHERE goal_id = ? AND deleted_at IS NULL', [goalId]);
  if (r && r.total > 0) await setGoalProgress(db, goalId, (r.done / r.total) * 100);
}
export async function addMilestone(db: SQLiteDatabase, goalId: string, title: string) {
  const t = now();
  await db.runAsync('INSERT INTO goal_milestones (id, goal_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)', [randomUUID(), goalId, title, t, t]);
  await recalc(db, goalId);
}
export async function toggleMilestone(db: SQLiteDatabase, m: Milestone) {
  await db.runAsync(`UPDATE goal_milestones SET is_done = ?, ${touch} WHERE id = ?`, [m.is_done ? 0 : 1, now(), m.id]);
  await recalc(db, m.goal_id);
}
export async function deleteMilestone(db: SQLiteDatabase, m: Milestone) {
  await softDelete(db, 'goal_milestones', m.id);
  await recalc(db, m.goal_id);
}

// ── Calendar ──────────────────────────────────────────────────
export type EventRow = { id: string; title: string; starts_at: string; recurrence_rule: string | null; remind: number };
export const listEvents = (db: SQLiteDatabase) =>
  db.getAllAsync<EventRow>('SELECT id, title, starts_at, recurrence_rule, remind FROM calendar_events WHERE deleted_at IS NULL ORDER BY starts_at');
export async function addEvent(db: SQLiteDatabase, title: string, startsAt: string, rule: string | null, remind: boolean) {
  const t = now();
  const id = randomUUID();
  await db.runAsync('INSERT INTO calendar_events (id, title, starts_at, recurrence_rule, remind, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [id, title, startsAt, rule, remind ? 1 : 0, t, t]);
  return id;
}
export const deleteEvent = (db: SQLiteDatabase, id: string) => softDelete(db, 'calendar_events', id);

// ── Finance ───────────────────────────────────────────────────
export type Tx = {
  id: string; type: 'income' | 'expense'; amount_minor: number; currency: string; category: string | null; note: string | null;
  occurred_on: string; base_currency: string | null; exchange_rate: number | null; rate_date: string | null; base_amount_minor: number | null;
};
export type Budget = { id: string; category: string; month: string; amount_minor: number; currency: string };
export type Saving = { id: string; title: string; target_minor: number; saved_minor: number; currency: string };

export const listTransactions = (db: SQLiteDatabase) =>
  db.getAllAsync<Tx>(`SELECT id, type, amount_minor, currency, category, note, occurred_on, base_currency, exchange_rate, rate_date, base_amount_minor
    FROM transactions WHERE deleted_at IS NULL ORDER BY occurred_on DESC, created_at DESC`);

export async function lastRate(db: SQLiteDatabase, from: string, to: string) {
  return db.getFirstAsync<{ rate: number; rate_date: string }>(
    `SELECT rate, rate_date FROM exchange_rates WHERE base_currency = ? AND quote_currency = ? AND deleted_at IS NULL
     ORDER BY rate_date DESC, created_at DESC LIMIT 1`, [from, to]);
}

export type NewTx = { type: 'income' | 'expense'; amountMinor: number; currency: string; category: string; note: string; baseCurrency: string; rate: number | null };

/** The original amount + currency are always kept; the converted amount, rate and date are stored as a snapshot. */
export async function addTransaction(db: SQLiteDatabase, p: NewTx) {
  const t = now();
  const day = todayStr();
  const same = p.currency === p.baseCurrency;
  const rate = same ? null : p.rate;
  const base = same ? p.amountMinor : toBaseMinor(p.amountMinor, p.currency, p.baseCurrency, rate as number);
  await db.runAsync(
    `INSERT INTO transactions (id, type, amount_minor, currency, category, note, occurred_on, base_currency, exchange_rate, rate_date,
       rate_is_manual, base_amount_minor, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [randomUUID(), p.type, p.amountMinor, p.currency, p.category, p.note || null, day, p.baseCurrency, rate, same ? null : day, same ? 0 : 1, base, t, t]);
  if (!same && rate) {
    const prev = await lastRate(db, p.currency, p.baseCurrency);
    if (!prev || prev.rate !== rate) {
      await db.runAsync(
        'INSERT INTO exchange_rates (id, base_currency, quote_currency, rate, rate_date, is_manual, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?)',
        [randomUUID(), p.currency, p.baseCurrency, rate, day, t, t]);
    }
  }
}
export const deleteTransaction = (db: SQLiteDatabase, id: string) => softDelete(db, 'transactions', id);

export const listBudgets = (db: SQLiteDatabase) =>
  db.getAllAsync<Budget>('SELECT id, category, month, amount_minor, currency FROM budgets WHERE deleted_at IS NULL');
export async function setBudget(db: SQLiteDatabase, category: string, month: string, amountMinor: number, currency: string) {
  const t = now();
  const ex = await db.getFirstAsync<{ id: string }>('SELECT id FROM budgets WHERE category = ? AND month = ? AND deleted_at IS NULL', [category, month]);
  if (ex) await db.runAsync(`UPDATE budgets SET amount_minor = ?, currency = ?, ${touch} WHERE id = ?`, [amountMinor, currency, t, ex.id]);
  else await db.runAsync('INSERT INTO budgets (id, category, month, amount_minor, currency, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [randomUUID(), category, month, amountMinor, currency, t, t]);
}
export const deleteBudget = (db: SQLiteDatabase, id: string) => softDelete(db, 'budgets', id);

export const listSavings = (db: SQLiteDatabase) =>
  db.getAllAsync<Saving>('SELECT id, title, target_minor, saved_minor, currency FROM savings_goals WHERE deleted_at IS NULL ORDER BY created_at DESC');
export async function addSaving(db: SQLiteDatabase, title: string, targetMinor: number, currency: string) {
  const t = now();
  await db.runAsync('INSERT INTO savings_goals (id, title, target_minor, currency, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    [randomUUID(), title, targetMinor, currency, t, t]);
}
export const addToSaving = (db: SQLiteDatabase, id: string, delta: number) =>
  db.runAsync(`UPDATE savings_goals SET saved_minor = MAX(0, saved_minor + ?), ${touch} WHERE id = ?`, [delta, now(), id]);
export const deleteSaving = (db: SQLiteDatabase, id: string) => softDelete(db, 'savings_goals', id);
