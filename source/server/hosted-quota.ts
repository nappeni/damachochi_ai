import { createHash } from 'node:crypto';
import pg from 'pg';

export type QuotaResult = 'allowed' | 'account-day' | 'service-day' | 'service-month';

export function hostedLimits(env: NodeJS.ProcessEnv) {
  function setting(name: string, fallback: number) {
    const value = env[name] === undefined ? fallback : Number(env[name]);
    if (!Number.isSafeInteger(value) || value < 1 || value > 100_000) {
      throw new Error(`${name} must be an integer between 1 and 100000.`);
    }
    return value;
  }
  return {
    accountDay: setting('DALBUKI_AI_ACCOUNT_DAILY_LIMIT', 3),
    serviceDay: setting('DALBUKI_AI_SERVICE_DAILY_LIMIT', 30),
    serviceMonth: setting('DALBUKI_AI_SERVICE_MONTHLY_LIMIT', 300),
  };
}

type Limits = ReturnType<typeof hostedLimits>;

export async function openHostedQuota(connectionString: string, limits: Limits) {
  const pool = new pg.Pool({ connectionString, max: 4, connectionTimeoutMillis: 5000, statement_timeout: 5000 });
  pool.on('error', () => console.error('Dalbuki quota database connection was interrupted.'));
  await pool.query(`
    CREATE TABLE IF NOT EXISTS dalbuki_ai_quota (
      bucket text PRIMARY KEY,
      used integer NOT NULL CHECK (used > 0)
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS dalbuki_journal (
      account text PRIMARY KEY,
      revision integer NOT NULL,
      journal text NOT NULL
    )
  `);

  async function reserve(account: string, day: string): Promise<QuotaResult> {
    const hashedAccount = createHash('sha256').update(account).digest('hex');
    const buckets = [
      ['service-month', 'month:' + day.slice(0, 7), limits.serviceMonth],
      ['service-day', 'day:' + day, limits.serviceDay],
      ['account-day', 'account:' + day + ':' + hashedAccount, limits.accountDay],
    ] as const;
    const client = await pool.connect();
    let discard = false;
    try {
      await client.query('BEGIN');
      for (const [kind, bucket, limit] of buckets) {
        const result = await client.query(`
          INSERT INTO dalbuki_ai_quota (bucket, used) VALUES ($1, 1)
          ON CONFLICT (bucket) DO UPDATE SET used = dalbuki_ai_quota.used + 1
          WHERE dalbuki_ai_quota.used < $2
          RETURNING used
        `, [bucket, limit]);
        if (result.rowCount === 0) {
          await client.query('ROLLBACK');
          return kind;
        }
      }
      await client.query('COMMIT');
      return 'allowed';
    } catch (error) {
      try { await client.query('ROLLBACK'); } catch { discard = true; }
      throw error;
    } finally {
      client.release(discard);
    }
  }

  async function readJournal(account: string) {
    const result = await pool.query<{ revision: number; journal: string }>(
      'SELECT revision, journal FROM dalbuki_journal WHERE account = $1', [account],
    );
    return result.rows[0] ?? null;
  }

  async function writeJournal(account: string, revision: number, journal: string) {
    const result = revision === 0
      ? await pool.query(
        'INSERT INTO dalbuki_journal (account, revision, journal) VALUES ($1, 1, $2) ON CONFLICT (account) DO NOTHING',
        [account, journal],
      )
      : await pool.query(
        'UPDATE dalbuki_journal SET revision = revision + 1, journal = $3 WHERE account = $1 AND revision = $2',
        [account, revision, journal],
      );
    return result.rowCount === 1;
  }

  return { reserve, readJournal, writeJournal };
}
