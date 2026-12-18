// C.9R RC-07: portfolio maintenance at synthetic portfolio sizes. Gated (MAINT_BENCH=1) because it seeds thousands of
// rows and measures time; it prints "MAINT-BENCH" lines used in the C.9R report. Synthetic data only; the numbers are
// local measurements, not cloud performance guarantees.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

const RUN = process.env.MAINT_BENCH === '1';
const SIZES = (process.env.MAINT_BENCH_SIZES ?? '10,100,500,1000').split(',').map(Number);
const PER_SITE = Number(process.env.MAINT_BENCH_WO ?? 20);
let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { if (RUN) h = await harness(); });
afterAll(async () => { if (RUN) await h.close(); });
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);

describe.runIf(RUN)('RC-07 · portfolio maintenance at synthetic scale', () => {
  it('measures latency, heap growth and correctness of totals as the portfolio grows', async () => {
    let have = 0;
    await sys(`INSERT INTO portfolios (id, tenant_id, name) VALUES ('pf_c9r_bench','ten_harbour','C9R bench') ON CONFLICT DO NOTHING`);
    for (const n of SIZES) {
      // Grow the synthetic portfolio to n facilities, PER_SITE work orders each (one third active, a quarter older than 180 days).
      await sys(`INSERT INTO energy_sites SELECT (jsonb_populate_record(NULL::energy_sites, to_jsonb(e) || jsonb_build_object('id', 'esite_b'||g, 'portfolio_id', 'pf_c9r_bench',
          'name', 'SYNTHETIC bench '||g, 'record_kind', 'synthetic'))).* FROM energy_sites e, generate_series($1::int, $2::int) g WHERE e.id = 'esite_harbour_cold'`, [have + 1, n]);
      await sys(`INSERT INTO work_orders (id, tenant_id, energy_site_id, kind, title, state, due_on, created_by, created_at, completed_at, updated_at)
        SELECT 'wo_b'||g||'_'||k, 'ten_harbour', 'esite_b'||g, CASE WHEN k % 3 = 0 THEN 'corrective' ELSE 'preventive' END, 'SYNTHETIC bench', 
          CASE WHEN k % 3 = 0 THEN 'open' ELSE 'done' END, (now() - (k * 9 || ' days')::interval)::date + 5, 'usr_energymgr',
          now() - (k * 9 || ' days')::interval, CASE WHEN k % 3 = 0 THEN NULL ELSE now() - (k * 9 - 3 || ' days')::interval END, now()
        FROM generate_series($1::int, $2::int) g, generate_series(1, $3::int) k`, [have + 1, n, PER_SITE]);
      have = n;
      const times: number[] = []; let body: any;
      const heap0 = process.memoryUsage().heapUsed;
      for (let i = 0; i < 5; i++) {
        const t0 = performance.now();
        const r = await h.req('GET', '/v1/energy/maintenance/portfolio?portfolio=C9R%20bench&pageSize=50', { as: U.energyMgr });
        times.push(performance.now() - t0); body = r.json;
        expect(r.status).toBe(200);
      }
      const heapMb = (process.memoryUsage().heapUsed - heap0) / 1048576;
      times.sort((a, b) => a - b);
      // Correctness at scale: active totals match the database; the page holds 50 rows; sorting is stable by due date.
      const [{ c }] = await sys(`SELECT count(*)::int AS c FROM work_orders WHERE energy_site_id LIKE 'esite_b%' AND state NOT IN ('done','cancelled')`);
      expect(body.summary.open).toBe(c);
      expect(body.workOrders.length).toBe(50);
      const dues = body.workOrders.map((w: any) => w.dueOn ?? '9999');
      expect([...dues].sort()).toEqual(dues);
      console.log(`MAINT-BENCH db=${h.deps.db.kind} sites=${n} workOrders=${n * PER_SITE} median_ms=${times[2]!.toFixed(0)} max_ms=${times[4]!.toFixed(0)} heap_delta_mb=${heapMb.toFixed(1)} total_rows=${body.total} active=${c}`);
    }
    // A single facility out of the large portfolio: what an index on work_orders(energy_site_id) would change.
    const one: number[] = [];
    for (let i = 0; i < 5; i++) { const t0 = performance.now(); expect((await h.req('GET', '/v1/energy/maintenance/portfolio?siteId=esite_b7', { as: U.energyMgr })).status).toBe(200); one.push(performance.now() - t0); }
    one.sort((a, b) => a - b);
    console.log(`MAINT-BENCH db=${h.deps.db.kind} single_site_of=${have} median_ms=${one[2]!.toFixed(0)}`);
    if (h.deps.db.kind === 'pg') {
      const p1 = await h.deps.db.tx({ tenantIds: ['ten_harbour'], userId: 'usr_energymgr' }, (q) => q.query<any>(`EXPLAIN (ANALYZE, FORMAT TEXT) SELECT w.* FROM work_orders w WHERE w.energy_site_id = ANY(ARRAY['esite_b7'])`));
      console.log('MAINT-BENCH-PLAN-SINGLE\n' + p1.rows.map((r: any) => r['QUERY PLAN']).join('\n'));
    }
    if (h.deps.db.kind === 'pg') {
      const plan = await h.deps.db.tx({ tenantIds: ['ten_harbour'], userId: 'usr_energymgr' }, (q) => q.query<any>(`EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT) SELECT w.* FROM work_orders w
        WHERE w.energy_site_id = ANY(ARRAY(SELECT id FROM energy_sites WHERE portfolio_id='pf_c9r_bench')) AND (w.state NOT IN ('done','cancelled') OR w.created_at >= now() - interval '180 days' OR w.completed_at >= now() - interval '180 days')`));
      console.log('MAINT-BENCH-PLAN\n' + plan.rows.map((r: any) => r['QUERY PLAN']).join('\n'));
    }
  }, 600_000);
});
