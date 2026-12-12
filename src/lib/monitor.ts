// The monitor, as one bounded run: the same stages the VPS worker ran on timers, now called once a
// minute by Supabase's scheduler (pg_cron → pg_net → /api/cron/monitor). Each stage is independent,
// so a Bitcoin API outage never stops quantum retries or launch confirmations.
import { q } from "./db";
import { fillQuantum, heartbeat, syncFromProvider } from "./generations";
import { advanceLaunch } from "./launches";
import { stampSealed, upgradePending } from "./timestamps";

export type MonitorReport = {
  tip: number | null;
  opened: number[];
  reorged: number[];
  quantumFilled: number[];
  quantumPending: number[];
  launches: Array<{ id: string; status: string }>;
  stamped: number[];
  confirmed: number[];
  errors: string[];
};

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

export async function runMonitor(opts: { timestamps: boolean }): Promise<MonitorReport> {
  const r: MonitorReport = { tip: null, opened: [], reorged: [], quantumFilled: [], quantumPending: [], launches: [], stamped: [], confirmed: [], errors: [] };

  let synced = false;
  try {
    const s = await syncFromProvider({ bootstrap: 1 });
    r.tip = s.tip ?? null;
    r.opened = s.opened;
    r.reorged = s.reorged;
    synced = true;
  } catch (e) {
    r.errors.push(`bitcoin: ${msg(e)}`);
  }

  try {
    const qf = await fillQuantum(3);
    r.quantumFilled = qf.filled;
    r.quantumPending = qf.failed;
  } catch (e) {
    r.errors.push(`quantum: ${msg(e)}`);
  }

  // Only a successful Bitcoin sync counts as a heartbeat, so page-load catch-up still covers outages.
  if (synced) await heartbeat("supabase-cron", r.tip, "scheduled run").catch((e) => r.errors.push(`heartbeat: ${msg(e)}`));

  try {
    const rows = await q<{ id: string }>(
      `select id from entangled.launch_transactions
        where status = 'submitted' and updated_at < now() - interval '10 seconds'
        order by updated_at asc limit 10`,
    );
    for (const row of rows) {
      try {
        const s = await advanceLaunch(row.id);
        if (s) r.launches.push({ id: row.id, status: s.status });
      } catch (e) {
        r.errors.push(`launch ${row.id}: ${msg(e)}`);
      }
    }
    await q("update entangled.launch_transactions set status = 'expired', updated_at = now() where status = 'prepared' and created_at < now() - interval '1 day'");
  } catch (e) {
    r.errors.push(`launches: ${msg(e)}`);
  }

  if (opts.timestamps) {
    try {
      r.stamped = await stampSealed(3);
      r.confirmed = await upgradePending(10);
    } catch (e) {
      r.errors.push(`timestamps: ${msg(e)}`);
    }
  }
  return r;
}
