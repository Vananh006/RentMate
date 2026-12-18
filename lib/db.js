import pg from 'pg';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL || process.env.POSTGRES_URL, max: 3 });

export const q = async (text, params) => (await pool.query(text, params)).rows;

// Chạy fn trong một transaction; lỗi thì rollback toàn bộ
export async function tx(fn) {
  const c = await pool.connect();
  try {
    await c.query('BEGIN');
    const r = await fn(async (text, params) => (await c.query(text, params)).rows);
    await c.query('COMMIT');
    return r;
  } catch (e) {
    await c.query('ROLLBACK');
    throw e;
  } finally {
    c.release();
  }
}
