// One scheduling decision per captured frame. All times are monotonic milliseconds.
export class Scheduler {
  constructor() {
    this.routes = {edge: {}, server: {}};
    this.preferred = 'edge';
    this.heat = 'unknown';
    this.hot = false;
    this.fresh = 0;
    this.switched = -Infinity;
  }
  observe(value, timestamp, now) {
    if (!Number.isFinite(value) || !Number.isFinite(timestamp) || timestamp > now ||
        now - timestamp > 5000 || value < -20 || value > 130) {
      this.fresh = 0;
      return this.heat = 'unknown';
    }
    if (value >= 78) {
      this.fresh = 0;
      this.lastReading = timestamp;
      this.hot = true;
      return this.heat = 'hot';
    }
    if (timestamp !== this.lastReading) {
      this.lastReading = timestamp;
      this.fresh = value <= 72 ? this.fresh + 1 : 0;
    }
    if (this.fresh >= 2) this.hot = false;
    return this.heat = this.hot ? 'hot' : 'normal';
  }
  available(now, mode = 'auto') {
    return ['edge','server'].filter(k =>
      (mode === 'auto' || mode === k) && (this.routes[k].retryAt ?? 0) <= now &&
      !(this.hot && k === 'edge'));
  }
  order(now, mode = 'auto') {
    const available = this.available(now, mode);
    const pick = (route, reason) => ({
      routes: route ? [route,...available.filter(k => k !== route)] : [], reason
    });
    if (available.length < 2) return pick(available[0], this.hot ? 'thermal hold' :
      mode !== 'auto' ? 'fixed route' : 'failure cooldown');
    const unknown = available.find(k => this.routes[k].ema == null);
    if (unknown) return pick(unknown,'initial sample');
    const oldest = available.reduce((a,b) => this.routes[a].at < this.routes[b].at ? a : b);
    if (now - this.routes[oldest].at >= 15000) return pick(oldest,'refresh estimate');
    const alt = this.preferred === 'edge' ? 'server' : 'edge';
    if (this.routes[alt].ema < .90 * this.routes[this.preferred].ema && now - this.switched >= 2500) {
      this.preferred = alt;
      this.switched = now;
    }
    return pick(this.preferred, this.heat === 'unknown' ? 'latency only' : 'latency and temperature');
  }
  report(k, ms, ok, now) {
    const r = this.routes[k];
    if (!ok) {
      r.failures = (r.failures || 0) + 1;
      r.retryAt = now + Math.min(30000, 1000 * 2 ** Math.min(r.failures - 1,5));
      r.ema = null;
      return;
    }
    r.ema = r.ema == null ? ms : .8*r.ema + .2*ms;
    r.at = now;
    r.failures = r.retryAt = 0;
  }
}

export function validDetections(rows) {
  return Array.isArray(rows) && rows.every(d => d && typeof d.label === 'string' &&
    d.label.trim() && Number.isFinite(d.score) && d.score >= 0 && d.score <= 1 &&
    Array.isArray(d.box) && d.box.length === 4 &&
    d.box.every(n => Number.isFinite(n) && n >= 0 && n <= 1) &&
    d.box[0] < d.box[2] && d.box[1] < d.box[3]);
}

export async function dispatch(policy, mode, execute, clock = () => performance.now(), signal) {
  const start = clock(), {routes, reason} = policy.order(start, mode);
  const attempts = [];
  for (const route of routes) {
    signal?.throwIfAborted();
    const t = clock();
    try {
      const result = await execute(route);
      signal?.throwIfAborted();
      if (!validDetections(result?.detections) || result.mode !== route) throw Error('Invalid detector response');
      const now = clock();
      policy.report(route,now-t,true,now);
      attempts.push({route,ms:now-t,ok:true});
      return {...result,chosenMode:routes[0],reason,attempts,latencyMs:now-start,ok:true};
    } catch (e) {
      signal?.throwIfAborted();
      const now = clock();
      policy.report(route,now-t,false,now);
      attempts.push({route,ms:now-t,ok:false,error:e.name === 'TimeoutError'?'timeout':e.message});
    }
  }
  return {chosenMode:routes[0] ?? 'hold', mode:'unavailable', reason,attempts,ok:false,
    detections:[], latencyMs:clock()-start};
}

export function summarize(rows) {
  const ok = rows.filter(s => s.ok).map(s => s.latencyMs).sort((a,b)=>a-b);
  const temps = rows.map(s => s.tempC).filter(Number.isFinite);
  const elapsed = rows.length ? rows.at(-1).endMs - rows[0].startMs : 0;
  return {
    frames: rows.length, failed: rows.length-ok.length,
    fallbacks: rows.filter(s => s.ok && s.attempts.length>1).length,
    avg_latency_ms: ok.length ? ok.reduce((a,b)=>a+b,0)/ok.length : null,
    p95_latency_ms: ok.length ? ok[Math.ceil(.95*ok.length)-1] : null,
    tmax_c: temps.length ? Math.max(...temps) : null,
    deadline_success_pct: rows.length ? 100*rows.filter(s=>s.ok && s.latencyMs<=s.deadlineMs).length / rows.length : null,
    bandwidth_mb_s: elapsed>0 ? rows.reduce((n,s)=>n+s.uploadBytes,0)/elapsed/1000 : null,
  };
}
