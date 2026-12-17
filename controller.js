// zhinian1210 Armor controller v1 (Season 3)
// Own design, not a starter copy: BFS distance fields per objective (precomputed in hello),
// role assignment (scouts take flanks, APC double-captures the heavy point, MBTs support),
// focus fire on the weakest visible contact, target leading, halt-to-shoot for MBT dispersion,
// friendly-fire lane check, artillery-incoming dodge, kiting bands per kind.
const FP = 65536;
const FULL = 4096;
let rules, map, side, W, H, fields = [], objectives0 = [], spawn = [0, 0], enemySpawn = [0, 0];
let lastSeen = {}; // contact id -> {x,y,tick,kind}

function dist(ax, ay, bx, by) { return Math.hypot(bx - ax, by - ay); }
function angleTo(ax, ay, bx, by) { return Math.round((Math.atan2(by - ay, bx - ax) / (2 * Math.PI)) * FULL) & (FULL - 1); }
function angDiff(a, b) { let d = (b - a) & (FULL - 1); return d > FULL / 2 ? d - FULL : d; }
function tilePassable(tx, ty) {
  if (tx < 0 || ty < 0 || tx >= W || ty >= H) return false;
  return (rules.terrainSpeed[map.terrain[ty * W + tx]] ?? 0) > 0;
}
function passableXY(x, y) { return tilePassable(Math.floor(x / FP), Math.floor(y / FP)); }

// BFS distance field (in tiles) from a goal tile over passable ground.
function bfs(gx, gy) {
  const d = new Int32Array(W * H).fill(-1);
  // if goal tile itself is impassable, seed from nearest passable ring
  let seeds = [];
  if (tilePassable(gx, gy)) seeds = [[gx, gy]];
  else {
    for (let r = 1; r <= 4 && !seeds.length; r++)
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++)
        if (tilePassable(gx + dx, gy + dy)) seeds.push([gx + dx, gy + dy]);
  }
  const q = new Int32Array(W * H);
  let qh = 0, qt = 0;
  for (const [x, y] of seeds) { const i = y * W + x; if (d[i] < 0) { d[i] = 0; q[qt++] = i; } }
  const terr = map.terrain, ts = rules.terrainSpeed;
  while (qh < qt) {
    const i = q[qh++], cd = d[i] + 1, x = i % W, y = (i / W) | 0;
    if (x + 1 < W && d[i + 1] < 0 && (ts[terr[i + 1]] ?? 0) > 0) { d[i + 1] = cd; q[qt++] = i + 1; }
    if (x > 0 && d[i - 1] < 0 && (ts[terr[i - 1]] ?? 0) > 0) { d[i - 1] = cd; q[qt++] = i - 1; }
    if (y + 1 < H && d[i + W] < 0 && (ts[terr[i + W]] ?? 0) > 0) { d[i + W] = cd; q[qt++] = i + W; }
    if (y > 0 && d[i - W] < 0 && (ts[terr[i - W]] ?? 0) > 0) { d[i - W] = cd; q[qt++] = i - W; }
  }
  return d;
}
// Next waypoint: descend the distance field a few tiles ahead for smooth steering.
function waypoint(field, x, y) {
  let tx = Math.floor(x / FP), ty = Math.floor(y / FP);
  if (tx < 0) tx = 0; if (ty < 0) ty = 0; if (tx >= W) tx = W - 1; if (ty >= H) ty = H - 1;
  let cur = field[ty * W + tx];
  if (cur < 0) {
    // off-field (impassable pocket): find nearby passable tile with a value
    let best = null, bd = 1e9;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      const nx = tx + dx, ny = ty + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      const v = field[ny * W + nx];
      if (v >= 0 && v < bd) { bd = v; best = [nx, ny]; }
    }
    if (!best) return null;
    tx = best[0]; ty = best[1]; cur = bd;
  }
  if (cur === 0) return null; // arrived
  // walk downhill up to 4 steps
  let cx = tx, cy = ty;
  for (let step = 0; step < 4; step++) {
    const cd = field[cy * W + cx];
    if (cd <= 0) break;
    let moved = false;
    const nb = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
    let bestV = cd, bx = cx, by = cy;
    for (const [dx, dy] of nb) {
      const nx = cx + dx, ny = cy + dy;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
      if (!tilePassable(nx, ny)) continue;
      if (dx !== 0 && dy !== 0 && (!tilePassable(cx + dx, cy) || !tilePassable(cx, cy + dy))) continue;
      const v = field[ny * W + nx];
      if (v >= 0 && v < bestV) { bestV = v; bx = nx; by = ny; }
    }
    if (bx !== cx || by !== cy) { cx = bx; cy = by; moved = true; }
    if (!moved) break;
  }
  return [cx * FP + FP / 2, cy * FP + FP / 2];
}

globalThis.controller = {
  draft(h) {
    const d = h.draft;
    if (!d) return undefined;
    const pick = ["mbt", "mbt", "scout", "scout"]; // 4+4+2+2=12, locally best of 5 drafts tested (80% vs house bots)
    const cost = pick.reduce((c, k) => c + (d.costs[k] ?? 99), 0);
    return cost <= d.budget && pick.every(k => d.roster.includes(k)) ? pick : undefined;
  },
  hello(h) {
    rules = h.rules; map = h.map; side = h.side;
    W = map.width; H = map.height;
    objectives0 = h.objectives || [];
    fields = objectives0.map(o => bfs(Math.floor(o.x / FP), Math.floor(o.y / FP)));
    const sp = map.spawns || [[0, 0], [W - 1, H - 1]];
    spawn = [sp[side][0] * FP + FP / 2, sp[side][1] * FP + FP / 2];
    enemySpawn = [sp[1 - side][0] * FP + FP / 2, sp[1 - side][1] * FP + FP / 2];
    lastSeen = {};
  },
  tick(o) {
    const units = [];
    const alive = o.units.filter(u => u.alive);
    for (const c of o.contacts) lastSeen[c.id] = { x: c.x, y: c.y, tick: o.tick, kind: c.kind, hpFrac: c.hpFrac };
    // objective assignment: sort objectives by weight desc; heaviest gets APC+MBT, flanks get scouts
    const objs = o.objectives || objectives0;
    const order = objs.map((ob, i) => i).sort((a, b) => (objs[b].weight - objs[a].weight));
    const heavy = order[0];
    const flanks = order.slice(1);
    // which flank is closer to us (by field distance of our spawn side units)
    let scoutIdx = 0;
    const myScore = o.score ? o.score[side] : 0;
    const foeScore = o.score ? o.score[1 - side] : 0;
    const late = o.tick > 3600;
    const leading = myScore > foeScore + 400;

    for (const u of alive) {
      const spec = rules.units[u.kind];
      const ord = { id: u.id };
      // --- target selection: weakest contact we can plausibly hit, prefer in-range ---
      let target = null, targetD = Infinity, targetScore = Infinity;
      for (const c of o.contacts) {
        if (c.kind === "drone" && spec.gun && spec.gun.antiAir === false) continue; // MBT shells pass under drones
        const d = dist(u.x, u.y, c.x, c.y);
        const inRange = spec.gun && d <= spec.gun.maxRange * 1.15;
        const s = (c.hpFrac / FP) * 40 + d / FP + (inRange ? 0 : 60);
        if (s < targetScore) { targetScore = s; target = c; targetD = d; }
      }
      // --- decide goal objective ---
      let goalIdx = heavy;
      if (u.kind === "scout") {
        if (flanks.length) { goalIdx = flanks[scoutIdx % flanks.length]; scoutIdx++; }
        else goalIdx = heavy;
        // scout already holding its flank and no enemy near: stay / push heavy late
        if (late && !leading) goalIdx = heavy;
      }
      if (u.kind === "mbt" && flanks.length && alive.filter(a => a.kind === "scout").length === 0) goalIdx = flanks[0];
      const goal = objs[goalIdx];
      const goalD = goal ? dist(u.x, u.y, goal.x, goal.y) : Infinity;
      const insideGoal = goal && goalD <= (goal.radius || 4 * FP);
      const holding = insideGoal && goal.owner === side && goal.state === "held";

      // --- movement ---
      let moveTo = null;
      const hpFrac = u.hp / Math.max(1, u.maxHp);
      // dodge incoming artillery
      let dodge = null;
      for (const inc of o.incoming || []) {
        if (dist(u.x, u.y, inc.x, inc.y) < 4.5 * FP) { dodge = inc; break; }
      }
      if (dodge) {
        const a = angleTo(dodge.x, dodge.y, u.x, u.y);
        const rad = (a / FULL) * 2 * Math.PI;
        moveTo = [u.x + Math.cos(rad) * 6 * FP, u.y + Math.sin(rad) * 6 * FP];
      } else if (target && targetD < (spec.gun ? spec.gun.maxRange : 0)) {
        // combat positioning bands (tiles)
        const band = u.kind === "scout" ? [11, 16] : u.kind === "apc" ? [7, 12] : [13, 24];
        const td = targetD / FP;
        if (td < band[0] && !(insideGoal && u.kind !== "scout")) {
          // back away from target, biased toward goal
          moveTo = [u.x * 2 - target.x, u.y * 2 - target.y];
        } else if (td > band[1] && !holding) {
          moveTo = [target.x, target.y];
        } else {
          moveTo = null; // in band: halt for accuracy (MBT move dispersion), hold ground
        }
        if (hpFrac < 0.3 && u.kind === "scout") moveTo = [u.x * 2 - target.x, u.y * 2 - target.y];
      } else if (goal && !holding) {
        // centre opens at tick ~500 in S3; still pre-position, flanks score from 0.
        // If goal is heavy centre and tick<350 and a flank is unheld, scouts already on flanks; APC/MBT go centre anyway.
        moveTo = waypoint(fields[goalIdx], u.x, u.y) || (insideGoal ? null : [goal.x, goal.y]);
        if (insideGoal && goal.state !== "held") moveTo = null; // contesting: stay in radius
      } else if (holding && target) {
        moveTo = null;
      } else if (holding && late && leading) {
        moveTo = null;
      } else if (goal && holding && !target) {
        // held and quiet: MBT pushes toward enemy spawn side objective / next unheld
        const next = order.find(i => objs[i].owner !== side);
        if (next !== undefined && u.kind === "mbt" && o.tick > 1500) {
          moveTo = waypoint(fields[next], u.x, u.y);
        }
      }
      // separation: don't stack on a friendly (blocked ticks + friendly splash)
      if (!moveTo && o.canMove) {
        for (const f of alive) {
          if (f.id === u.id) continue;
          if (dist(u.x, u.y, f.x, f.y) < 2.2 * FP) { moveTo = [u.x * 2 - f.x, u.y * 2 - f.y]; break; }
        }
      }
      if (moveTo && o.canMove) {
        let want = angleTo(u.x, u.y, moveTo[0], moveTo[1]);
        if (!passableXY(u.x + Math.cos((want / FULL) * 2 * Math.PI) * FP * 1.6, u.y + Math.sin((want / FULL) * 2 * Math.PI) * FP * 1.6)) {
          const offsets = [256, -256, 512, -512, 768, -768, 1024, -1024];
          for (const off of offsets) {
            const a = (want + off) & (FULL - 1);
            const rad = (a / FULL) * 2 * Math.PI;
            if (passableXY(u.x + Math.cos(rad) * FP * 1.6, u.y + Math.sin(rad) * FP * 1.6)) { want = a; break; }
          }
        }
        const dAng = angDiff(u.heading, want);
        ord.steer = Math.max(-FP, Math.min(FP, Math.round((dAng / Math.max(1, spec.turnRate)) * FP)));
        ord.throttle = Math.abs(dAng) > 640 ? Math.round(FP * 0.25) : Math.abs(dAng) > 320 ? Math.round(FP * 0.6) : FP;
        if (u.blocked) { ord.throttle = -Math.round(FP * 0.7); ord.steer = FP; }
      }
      // --- weapons ---
      if (target && spec.gun && spec.gun.mode === "direct") {
        // lead the target: shell speed tiles/tick, target velocity from heading+speed
        const shell = spec.gun.shellSpeed || FP * 2;
        const flightTicks = targetD / Math.max(1, shell);
        const trad = (target.heading / FULL) * 2 * Math.PI;
        const tvx = Math.cos(trad) * (target.speed || 0);
        const tvy = Math.sin(trad) * (target.speed || 0);
        const aimX = Math.round(target.x + tvx * flightTicks * 0.85);
        const aimY = Math.round(target.y + tvy * flightTicks * 0.85);
        ord.aimAt = [aimX, aimY];
        const aimed = Math.abs(angDiff(u.turret, angleTo(u.x, u.y, aimX, aimY))) <= (spec.gun.aimTolerance || 100);
        // friendly-fire lane check (S3): friendly ground hull near the shot segment
        let laneClear = true;
        for (const f of alive) {
          if (f.id === u.id || f.kind === "drone") continue;
          const vx = target.x - u.x, vy = target.y - u.y;
          const len2 = vx * vx + vy * vy;
          if (!len2) continue;
          let t = ((f.x - u.x) * vx + (f.y - u.y) * vy) / len2;
          if (t < 0.08 || t > 0.92) continue;
          const px = u.x + vx * t, py = u.y + vy * t;
          if (dist(f.x, f.y, px, py) < 1.35 * FP) { laneClear = false; break; }
        }
        const maxFire = u.kind === "mbt" ? spec.gun.maxRange * 0.92 : spec.gun.maxRange;
        if (u.reload === 0 && aimed && targetD <= maxFire && laneClear) ord.fire = true;
      } else if (target && spec.gun && spec.gun.mode === "indirect") {
        if (u.reload === 0 && targetD >= spec.gun.minRange && targetD <= spec.gun.maxRange) ord.fire = [target.x, target.y];
      } else if (target && spec.secondary && u.reload2 === 0 && targetD <= spec.secondary.maxRange) {
        ord.fire = true;
      }
      units.push(ord);
    }
    return { units };
  },
};
