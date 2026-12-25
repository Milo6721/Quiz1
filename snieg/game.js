{
const { Engine, Bodies, Body, Composite, Constraint, Query, Events, Sleeping, Vertices } = Matter;
const $ = id => document.getElementById(id), cv = $('yard'), c = cv.getContext('2d');
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rand = (a, b) => a + Math.random()*(b - a);
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const WW = 2800, COL = 6, N = Math.ceil(WW/COL) + 1, KEY = 'sniegowe-podworko-1', MAXB = 240;

// ---- stan ----
let W = 0, H = 0, D = 1, gy = 0, T = 0;
const cam = { x: WW/2, z: 1 };
const dark = document.documentElement.dataset.theme ? document.documentElement.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches;
const opt = { snow: calm ? 0 : 45, wind: 15, sky: dark ? 'night' : 'day', revenge: true, sound: true };
let snowH = new Float32Array(N);
const engine = Engine.create({ enableSleeping: false, constraintIterations: 6, positionIterations: 10, velocityIterations: 8 });
const world = engine.world;
Composite.add(world, [
  Bodies.rectangle(WW/2, 200, WW + 2000, 400, { isStatic: true, friction: .9 }),
  Bodies.rectangle(-100, -2000, 200, 6000, { isStatic: true }), Bodies.rectangle(WW + 100, -2000, 200, 6000, { isStatic: true })]);
let objs = [];               // wszystkie ruchome przedmioty
let welds = [];              // {lo, up, con}
let puffs = [], shots = [], flies = [], splats = [];
let tool = 'roll', undoStack = [];
const pick = { build: 'brick', dress: 'set', throw: 'ball', drop: 'soft' };
let rot = 0;

// ---- dźwięk ----
let AC = null;
function thud(vol, f, len = .13) {
  if (!opt.sound || !AC) return;
  const n = AC.sampleRate*len | 0, b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random()*2 - 1)*(1 - i/n)**2.5;
  const s = AC.createBufferSource(), q = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = b; q.type = 'lowpass'; q.frequency.value = f; g.gain.value = Math.min(.6, vol); s.connect(q).connect(g).connect(AC.destination); s.start();
}
const wakeAudio = () => { try { AC ??= new (window.AudioContext || window.webkitAudioContext)(); AC.state === 'suspended' && AC.resume(); } catch {} };

let toastT = 0;
function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.remove('on'), 1700); }

// ---- tworzenie przedmiotów ----
function add(b) { Composite.add(world, b); objs.push(b); return b; }
function remove(b) {
  for (const w of welds.filter(w => w.lo === b || w.up === b)) unweld(w);
  Composite.remove(world, b); objs = objs.filter(o => o !== b);
}
function makePiece(kind, x, y, a = 0) {
  const p = PIECES[kind], o = { friction: p.ice ? .35 : .9, frictionStatic: p.ice ? 1 : 3, density: p.ice ? .0014 : .001, restitution: 0, slop: .03 };
  let b, off = { x: 0, y: 0 };
  if (p.parts) { b = Body.create({ parts: p.parts.map(q => Bodies.rectangle(q[0], q[1], q[2], q[3], o)), ...o }); off = { x: b.position.x, y: b.position.y }; }
  else if (p.verts) { const v = p.verts.map(q => ({ x: q[0], y: q[1] })), m = Vertices.centre(v); off = { x: m.x, y: m.y }; b = Bodies.fromVertices(m.x, m.y, [v], o); }
  else b = Bodies.rectangle(0, 0, p.w, p.h, o);
  const s = Math.sin(a), k = Math.cos(a);
  Body.setAngle(b, a); Body.setPosition(b, { x: x + off.x*k - off.y*s, y: y + off.x*s + off.y*k });
  b.g = { t: 'piece', kind, off, hp: p.hp, cap: 0, marks: [], a };
  return b;
}
function makeBall(x, y, r, a = 0, decor = []) {
  const b = Bodies.circle(x, y, r, { friction: .9, frictionStatic: 2, frictionAir: .008, density: .0011, restitution: .05 }, 28);
  Body.setAngle(b, a); b.g = { t: 'ball', r, hp: 1.5 + r/16, decor, marks: [], fresh: T, I: b.inertia, nextBlink: rand(1, 4) };
  return b;
}
function makeAcc(kind, x, y, r) {
  const b = Bodies.rectangle(x, y, r*1.1, r*.7, { friction: .8, density: .0004 });
  b.g = { t: 'acc', kind, r, hp: 99, marks: [] }; return b;
}
function makeLump(x, y, r) {
  const b = Bodies.polygon(x, y, 7, r, { friction: .8, density: .0008 }); b.g = { t: 'lump', r, life: rand(260, 480), hp: .4, marks: [] }; return b;
}

// ---- sklejanie kul ----
const lowOf = b => welds.find(w => w.up === b), upOf = b => welds.find(w => w.lo === b);
const cluster = b => { let q = b, w; while (w = lowOf(q)) q = w.lo; const l = [q]; while (w = upOf(q)) l.push(q = w.up); return l; };
function regroup(b) { const l = cluster(b), g = l.length > 1 ? -Math.abs(l[0].id) : 0; for (const o of l) { o.collisionFilter.group = g; for (const p of o.parts) p.collisionFilter.group = g; Body.setInertia(o, g ? Infinity : o.g.I); if (g) Body.setAngularVelocity(o, 0); } }
// prostuje kulę i pilnuje, żeby zaczep kuli nad nią nie obrócił się razem z nią
function upright(b) { Body.setAngle(b, 0); Body.setAngularVelocity(b, 0); const w = upOf(b); if (w) { w.con.pointA.x = w.ox; w.con.pointA.y = w.oy; w.con.angleA = 0; } }
function weldSpot(x, y, r, not) {
  let best = null, bd = 1e9;
  for (const b of objs) if (b.g.t === 'ball' && b !== not && !upOf(b) && !(not && cluster(not).includes(b))) {
    const dx = x - b.position.x, dy = b.position.y - y, R = r + b.g.r, d = Math.hypot(dx, dy);
    if (dy > 0 && Math.abs(dx) < R*.62 && d < R*1.35 && d < bd) { bd = d; best = b; }
  }
  if (!best) return null;
  const R = (r + best.g.r)*.84, ox = clamp((x - best.position.x)*.3, -best.g.r*.22, best.g.r*.22);
  return { b: best, ox, oy: -Math.sqrt(R*R - ox*ox) };
}
function weld(up, s) {
  const lo = s.b;
  if (lo.g.decor.length) upright(lo);
  if (up.g.decor.length) upright(up);
  const l = cluster(up), dx = lo.position.x + s.ox - up.position.x, dy = lo.position.y + s.oy - up.position.y;
  for (const o of l) { Body.translate(o, { x: dx, y: dy }); Body.setVelocity(o, lo.velocity); }
  welds.push({ lo, up, con: pin(lo, up, s.ox, s.oy), ox: s.ox, oy: s.oy });
  regroup(lo); thud(.35, 500); puff(up.position.x, up.position.y + up.g.r*.8, 6, 2);
}
function pin(lo, up, ox, oy) { const k = Constraint.create({ bodyA: lo, bodyB: up, pointA: { x: ox, y: oy }, pointB: { x: 0, y: 0 }, length: 0, stiffness: .95, damping: .1 }); Composite.add(world, k); return k; }
function unweld(w) { Composite.remove(world, w.con); welds = welds.filter(q => q !== w); regroup(w.lo); regroup(w.up); }

// ---- ozdoby ----
function attach(b, kind, lx, ly) {
  const a = ACC[kind]; if (a.top || lx === undefined) [lx, ly] = a.at; else { const d = Math.hypot(lx, ly); if (d > .7) { lx *= .7/d; ly *= .7/d; } }
  if (kind === 'broom' && b.g.decor.some(d => d.k === 'arms')) [lx, ly] = [1.6, -.2];
  const heads = a.top && ['hat', 'beanie', 'crown'];
  b.g.decor = b.g.decor.filter(d => d.k !== kind && !(heads && heads.includes(kind) && heads.includes(d.k)));
  if (lowOf(b) || upOf(b)) upright(b);
  b.g.decor.push({ k: kind, x: lx, y: ly });
}
function dressAll(b) {
  const l = cluster(b), head = l.at(-1); l.forEach(upright);
  ['eyes', 'nose', 'smile'].forEach(k => attach(head, k)); attach(head, ['hat', 'beanie', 'crown'][Math.random()*3 | 0]);
  if (l.length > 1) { attach(l.at(-2), 'arms'); attach(l.at(-2), 'buttons'); attach(head, 'scarf'); if (l.length > 2 && Math.random() < .6) attach(l.at(-2), 'broom'); }
}
function popDecor(b, i, vx, vy) {
  const d = b.g.decor.splice(i, 1)[0], r = b.g.r, k = Math.cos(b.angle), s = Math.sin(b.angle);
  const a = add(makeAcc(d.k, b.position.x + (d.x*k - d.y*s)*r, b.position.y + (d.x*s + d.y*k)*r, r));
  Body.setVelocity(a, { x: vx*.6 + rand(-2, 2), y: Math.min(-3, vy*.4) - rand(2, 5) }); Body.setAngularVelocity(a, rand(-.25, .25));
}

// ---- śnieg na ziemi i cząstki ----
const col = x => clamp(Math.round(x/COL), 0, N - 1);
const depth = x => snowH[col(x)];
function pile(x, v) { const i = col(x); for (let k = -2; k <= 2; k++) if (i + k >= 0 && i + k < N) snowH[i + k] = Math.min(190, snowH[i + k] + v*(3 - Math.abs(k))/9); }
function relax() {
  for (let i = 1; i < N; i++) { const d = snowH[i] - snowH[i - 1], m = 4.2; if (d > m) { const q = (d - m)*.3; snowH[i] -= q; snowH[i - 1] += q; } else if (d < -m) { const q = (-d - m)*.3; snowH[i] += q; snowH[i - 1] -= q; } }
}
function puff(x, y, n, v, r = 4) { for (let i = 0; i < n && puffs.length < 700; i++) { const a = rand(0, TAU), s = rand(.2, 1)*v; puffs.push({ x: x + rand(-4, 4), y: y + rand(-4, 4), vx: Math.cos(a)*s, vy: Math.sin(a)*s - v*.4, r: rand(.4, 1)*r, l: rand(40, 90) }); } }

// ---- trafienia ----
function local(b, x, y) { const dx = x - b.position.x, dy = y - b.position.y, k = Math.cos(-b.angle), s = Math.sin(-b.angle); return [dx*k - dy*s, dx*s + dy*k]; }
function hit(b, x, y, vx, vy, pow) {
  if (!objs.includes(b)) return;
  const g = b.g, len = Math.hypot(vx, vy) || 1, k = clamp(pow*11/(b.mass + 1), .3, 13), l = g.t === 'ball' ? cluster(b) : [b];
  puff(x, y, 8 + pow*6, 2.5 + pow, 4.5); thud(.2 + pow*.12, g.kind === 'ice' ? 2600 : 700 - pow*60);
  const [mx, my] = local(b, x, y); if (g.t !== 'acc' && g.t !== 'lump') { g.marks.push([mx, my, 5 + pow*2.5]); if (g.marks.length > 7) g.marks.shift(); }
  if (g.cap) { puff(b.position.x, b.bounds.min.y, 6, 2); g.cap = 0; }
  g.hp -= pow;
  if (g.t === 'ball') {
    for (let i = g.decor.length - 1; i >= 0; i--) if (Math.random() < pow*.24) popDecor(b, i, vx, vy);
    g.stick = (g.stick ?? 3.2) - pow;
    if (g.stick <= 0 && l.length > 1) { const w = lowOf(b) || upOf(b); unweld(w); g.stick = 2.4; for (const o of cluster(w.up)) Body.setVelocity(o, { x: vx/len*k*.8, y: -2 }); }
    else if (l.length === 1) g.stick = 3.2;
    if (g.hp > 0 && opt.revenge) avenge(l);
  }
  if (g.hp <= 0) return shatter(b, vx, vy);
  Body.setVelocity(b, { x: b.velocity.x + vx/len*k, y: b.velocity.y + vy/len*k*.6 });
  if (b.inertia !== Infinity) Body.setAngularVelocity(b, clamp(b.angularVelocity + (-(y - b.position.y)*vx + (x - b.position.x)*vy)/len*k*.0012, -.3, .3));
}
function shatter(b, vx = 0, vy = 0) {
  const g = b.g, { x, y } = b.position, w = b.bounds.max.x - b.bounds.min.x, h = b.bounds.max.y - b.bounds.min.y;
  if (g.decor) while (g.decor.length) popDecor(b, 0, vx, vy);
  remove(b); thud(.5, 420, .3);
  if (g.kind === 'dome') { for (const [dx, dy] of [[-70,40],[-10,40],[50,40],[-55,8],[5,8],[-25,-24],[35,-24]]) { const q = add(makePiece('brick', x + dx, y + dy - 8)); Body.setVelocity(q, { x: vx*.15 + dx*.04, y: -rand(1, 4) }); } }
  puff(x, y, 26, 5, 7);
  const n = clamp(Math.round(w*h/900), 1, 6), wood = ['gable', 'plank', 'roof', 'gift', 'lamp', 'flag'].includes(g.kind);
  if (!wood && g.kind !== 'dome') for (let i = 0; i < n; i++) { const q = add(makeLump(x + rand(-w, w)*.3, y + rand(-h, h)*.3, rand(6, 12))); Body.setVelocity(q, { x: clamp(vx, -12, 12)*.3 + rand(-3, 3), y: -rand(1, 6) }); }
  if (wood || g.kind === 'tree') for (let i = 0; i < 14; i++) puffs.push({ x: x + rand(-w, w)*.4, y: y + rand(-h, h)*.4, vx: rand(-4, 4), vy: rand(-7, -1), r: rand(3, 7), l: 90, col: { roof: '#c22a35', gift: '#ffd23f', tree: '#1c7a5c', lamp: '#26334f' }[g.kind] || '#8a5230' });
}
let lastRevenge = -9;
function avenge(l) {
  const head = l.at(-1); if (!head.g.decor.some(d => d.k === 'eyes') || T - lastRevenge < 1.1) return; lastRevenge = T;
  setTimeout(() => { if (objs.includes(head) && head.g.decor.some(d => d.k === 'eyes')) flies.push({ back: 1, x: head.position.x, y: head.position.y, tx: rand(.2, .8)*W, ty: rand(.25, .65)*H, t: 0, d: .55 }); }, 420);
}
Events.on(engine, 'collisionStart', e => {
  for (const p of e.pairs) {
    const a = p.bodyA.parent, b = p.bodyB.parent;
    for (const [s, o] of [[a, b], [b, a]]) if (s.shot && !s.dead) { s.dead = 1; s.vel = { ...s.pv }; s.into = o; }
    if (!a.g && !b.g) continue;
    const rel = Math.hypot((a.pv?.x || 0) - (b.pv?.x || 0), (a.pv?.y || 0) - (b.pv?.y || 0));
    if (rel > 5 && !a.shot && !b.shot) { const q = p.collision.supports[0]; if (q) { puff(q.x, q.y, Math.min(10, rel), 2); thud(Math.min(.4, rel*.025), 380); } if (rel > 13) { if (a.g) a.crash = rel; if (b.g) b.crash = rel; } }
  }
});
Events.on(engine, 'beforeUpdate', () => { for (const b of objs) b.pv = { x: b.velocity.x, y: b.velocity.y }; for (const s of shots) s.pv = { x: s.velocity.x, y: s.velocity.y }; });

// ---- rzucanie ----
const AMMO = { ball: { n: 'Śnieżka', r: 9, p: 1 }, big: { n: 'Wielka kula', r: 17, p: 2.3 }, iceb: { n: 'Lodowa', r: 11, p: 3.4, ice: 1 }, burst: { n: 'Seria', r: 7, p: .7, n3: 5 } };
function shoot(x, y, vx, vy) {
  const m = AMMO[pick.throw];
  for (let i = 0; i < (m.n3 || 1); i++) { const q = i ? .12 : 0, s = Bodies.circle(x, y, m.r, { frictionAir: 0, density: .0006, isSensor: true }); s.shot = m; Body.setVelocity(s, { x: vx*(1 + rand(-q, q)), y: vy*(1 + rand(-q, q)) }); s.pv = { ...s.velocity }; Composite.add(world, s); shots.push(s); }
  thud(.25, 1300, .09);
}
function lob(sx, sy) { const m = AMMO[pick.throw]; for (let i = 0; i < (m.n3 || 1); i++) { const p = toW(sx + (i ? rand(-38, 38) : 0), sy + (i ? rand(-38, 38) : 0)); flies.push({ m, x: p.x, y: p.y, t: -i*.07, d: .36, ox: W/2 + rand(-60, 60) }); } thud(.2, 1300, .09); }
function land(f) {
  const b = Query.point(objs, f).at(-1);
  if (b) { const w = Math.max(20, (b.bounds.max.x - b.bounds.min.x)/2); hit(b, f.x, f.y, clamp((b.position.x - f.x)/w, -1, 1) + rand(-.25, .25), -.55, f.m.p); }
  else if (f.y > -depth(f.x) - 14) { puff(f.x, f.y, 14, 3.5, 5); pile(f.x, f.m.r*2); thud(.25, 500); }
  else puff(f.x, f.y, 5, 1.2, 2.5);
}

// ---- zapis ----
function dump() {
  const ids = new Map(objs.map((b, i) => [b, i])), n1 = v => Math.round(v*100)/100;
  return { v: 1, cam: { x: cam.x, z: cam.z }, opt: { ...opt }, snow: Array.from(snowH, Math.round),
    objs: objs.map(b => { const g = b.g; return { t: g.t, k: g.kind, x: n1(b.position.x), y: n1(b.position.y), a: Math.round(b.angle*1e4)/1e4, r: g.r && n1(g.r), hp: n1(g.hp), cap: n1(g.cap || 0), d: g.decor && g.decor.map(d => ({ ...d })), m: g.marks.map(m => m.map(Math.round)) }; }),
    welds: welds.map(w => [ids.get(w.lo), ids.get(w.up), w.ox, w.oy]) };
}
function load(s) {
  for (const w of welds) Composite.remove(world, w.con); for (const b of [...objs, ...shots]) Composite.remove(world, b);
  welds = []; objs = []; shots = []; flies = []; act = null; ghost = null;
  snowH = Float32Array.from({ length: N }, (_, i) => s.snow[i] ?? 24);
  for (const o of s.objs) {
    const b = o.t === 'piece' ? (PIECES[o.k] && makePiece(o.k, 0, 0)) : o.t === 'ball' ? makeBall(0, 0, o.r, 0, (o.d || []).filter(d => ACC[d.k]).map(d => ({ ...d }))) : o.t === 'acc' ? (ACC[o.k] && makeAcc(o.k, 0, 0, o.r)) : makeLump(0, 0, o.r);
    if (!b) { objs.push(null); continue; }
    Body.setAngle(b, o.a); Body.setPosition(b, { x: o.x, y: o.y }); b.g.hp = o.hp; b.g.marks = o.m || []; b.g.a = Math.round(o.a/(Math.PI/2))*Math.PI/2; if (b.g.cap !== undefined) b.g.cap = o.cap; b.g.fresh = -99; add(b);
  }
  for (const [l, u, ox, oy] of s.welds) { const lo = objs[l], up = objs[u]; if (lo && up) { welds.push({ lo, up, ox, oy, con: pin(lo, up, ox, oy) }); } }
  objs = objs.filter(Boolean); for (const w of welds) regroup(w.lo);
}
function mark() { undoStack.push(dump()); if (undoStack.length > 40) undoStack.shift(); $('undo').disabled = false; }
function undo() { if (act || !undoStack.length) return; const s = undoStack.pop(); load(s); $('undo').disabled = !undoStack.length; }
const persist = () => { if (!act) try { localStorage.setItem(KEY, JSON.stringify(dump())); } catch {} };

function placeSet(kind, x) { return SETS[kind].items.map(([k, dx, base]) => makePiece(k, x + dx, -base - PIECES[k].h/2)); }
function snowman(x, rs) { let lo = null, y = 0; for (const r of rs) { const b = add(makeBall(x, lo ? 0 : -r, r)); b.g.fresh = -99; if (lo) { const R = (r + lo.g.r)*.84; weld(b, { b: lo, ox: 0, oy: -R }); } lo = b; } return lo; }
function starter() {
  for (let i = 0; i < N; i++) snowH[i] = 27 + Math.sin(i*.05)*5 + Math.sin(i*.017)*7;
  const m = WW/2, head = snowman(m - 150, [58, 42, 31]), body = cluster(head)[1];
  ['eyes', 'nose', 'smile', 'hat', 'scarf'].forEach(k => attach(head, k)); attach(body, 'arms'); attach(body, 'buttons');
  add(makeBall(m - 15, -26, 26, 1)).g.fresh = -99; add(makeBall(m - 262, -18, 18, 2)).g.fresh = -99;
  placeSet('castle', m + 270).forEach(add); add(makePiece('tree', m - 400, -75)); add(makePiece('lamp', m - 300, -45)); add(makePiece('gift', m - 350, -22));
}

// ---- wskaźnik i narzędzia ----
const toW = (sx, sy) => ({ x: (sx - W/2)/cam.z + cam.x, y: (sy - gy)/cam.z });
const limitCam = () => { const h = W/2/cam.z; cam.x = h*2 >= WW ? WW/2 : clamp(cam.x, h, WW - h); };
function zoomAt(f, sx) { const p = toW(sx, 0).x; cam.z = clamp(cam.z*f, .4, 1.7); cam.x = p - (sx - W/2)/cam.z; limitCam(); }
let act = null, ghost = null, ptr = { x: 0, y: 0 };
const touches = new Map(); let pinch = null;
const topAt = (p, pad = 0) => Query.point(objs, p).at(-1) || (pad && objs.filter(b => Math.hypot(b.position.x - p.x, b.position.y - p.y) < (b.g.r || 20) + pad).at(-1)) || null;

function buildGhost(p) {
  const x = Math.round(p.x/10)*10, y = Math.min(0, Math.round(p.y/10)*10), key = pick.build + x + '/' + y + '/' + rot;
  if (ghost && ghost.key === key) return;
  if (SETS[pick.build]) { // szukaj najbliższego wolnego miejsca
    const bs = placeSet(pick.build, x), bad = () => bs.some(b => b.bounds.min.x < 0 || b.bounds.max.x > WW) || bs.some(b => clash(b, objs)); let at = 0, i = 0, no = bad();
    while (no && ++i <= 70) { const d = (i % 2 ? 1 : -1)*Math.ceil(i/2)*20; bs.forEach(b => Body.translate(b, { x: d - at, y: 0 })); at = d; no = bad(); }
    ghost = { key, bs, bad: no }; return;
  }
  const b = makePiece(pick.build, x, 0, rot*Math.PI/2), near = objs.filter(o => o.bounds.max.x > b.bounds.min.x - 2 && o.bounds.min.x < b.bounds.max.x + 2);
  const mv = d => Body.translate(b, { x: 0, y: d }), free = () => b.bounds.max.y <= .6 && !clash(b, near);
  mv(y - b.bounds.max.y);
  let g = 0; if (!free()) while (!free() && g++ < 160) mv(-10); 
  g = 0; while (free() && g++ < 300) mv(10); mv(-10); g = 0; while (free() && g++ < 11) mv(1); mv(-1);
  ghost = { key, bs: [b], bad: b.bounds.min.x < 0 || b.bounds.max.x > WW };
}
const clash = (b, l) => Query.collides(b, l).some(q => q.depth > .8);

function press(e) {
  const p = toW(ptr.x, ptr.y), at = topAt(p, 0); wakeAudio();
  const canRoll = at && at.g.t === 'ball' && !upOf(at);
  if (tool === 'roll' && (!at || canRoll)) {
    if (!canRoll && p.y > 40 + 60/cam.z && !at) p.y = 0;
    if (!canRoll && objs.length >= MAXB) return toast('Podwórko jest pełne. Usuń coś najpierw.');
    mark();
    if (canRoll) { const { r, decor, hp } = at.g; act = { t: 'roll', r, x: at.position.x, y: at.position.y, a: at.angle, decor, hp, vx: 0, vy: 0, ox: at.position.x - p.x, oy: at.position.y - p.y, held: 1 }; remove(at); }
    else act = { t: 'roll', r: 14, x: p.x, y: Math.min(-14, p.y), a: 0, decor: [], vx: 0, vy: 0, ox: 0, oy: 0 };
    return;
  }
  if (tool === 'hand' || tool === 'roll') {
    const b = at || topAt(p, 14/cam.z); if (!b) { act = { t: 'pan', x: ptr.x, cx: cam.x }; return; }
    mark(); const w = lowOf(b); if (w) unweld(w);
    const [lx, ly] = local(b, p.x, p.y), k = Math.cos(b.angle), s = Math.sin(b.angle); b.g.cap = b.g.cap && 0; b.g.fresh = -99;
    act = { t: 'drag', b, con: Constraint.create({ pointA: { ...p }, bodyB: b, pointB: b.g.t === 'ball' ? { x: 0, y: 0 } : { x: lx*k - ly*s, y: lx*s + ly*k }, length: 0, stiffness: .16, damping: .12 }) };
    Composite.add(world, act.con); return;
  }
  if (tool === 'throw') { act = { t: 'aim', x: ptr.x, y: ptr.y, wx: p.x, wy: Math.min(-8, p.y) }; return; }
  if (tool === 'build') { ghost = null; buildGhost(p); act = { t: 'build' }; return; }
  if (tool === 'dress') { act = { t: 'dress' }; return; }
  if (tool === 'drop') { mark(); act = { t: 'drop' }; return; }
  if (tool === 'erase') { mark(); act = { t: 'erase' }; eraseAt(p); }
}
function eraseAt(p) { const b = topAt(p, 8/cam.z); if (!b) return; puff(b.position.x, b.position.y, 16, 3, 5); thud(.25, 600); remove(b); }
function release() {
  const a = act, p = toW(ptr.x, ptr.y); act = null; if (!a) return;
  if (a.t === 'roll') {
    const b = add(makeBall(a.x, a.y, a.r, a.a, a.decor)); if (a.hp) b.g.hp = Math.max(a.hp, b.g.hp);
    const s = weldSpot(a.x, a.y, a.r, b); if (s) weld(b, s); else Body.setVelocity(b, { x: clamp(a.vx, -7, 7), y: clamp(a.vy, -9, 4) });
  } else if (a.t === 'drag') {
    Composite.remove(world, a.con); const b = a.b; if (!objs.includes(b)) return;
    const v = b.velocity, sp = Math.hypot(v.x, v.y); if (sp > 20) Body.setVelocity(b, { x: v.x*20/sp, y: v.y*20/sp });
    b.g.fresh = T;
    if (b.g.t === 'ball' && !lowOf(b)) { const s = sp < 12 && weldSpot(b.position.x, b.position.y, b.g.r, b); if (s) weld(b, s); }
    if (b.g.t === 'acc') { const t = objs.filter(o => o.g.t === 'ball' && Math.hypot(o.position.x - b.position.x, o.position.y - b.position.y) < o.g.r*1.5).at(-1); if (t) { const [x, y] = local(t, b.position.x, b.position.y); attach(t, b.g.kind, x/t.g.r, y/t.g.r); remove(b); thud(.2, 900); } }
    if (b.g.t === 'piece' && sp < 5) { const q = Math.round(b.angle/(Math.PI/2))*Math.PI/2; if (Math.abs(b.angle - q) < .3) { Body.setAngle(b, q); Body.setAngularVelocity(b, 0); } }
  } else if (a.t === 'aim') {
    const dx = a.x - ptr.x, dy = a.y - ptr.y, l = Math.hypot(dx, dy); mark();
    if (l < 14) lob(a.x, a.y); else { const v = Math.min(32, l*.16); shoot(a.wx, a.wy, dx/l*v, dy/l*v); }
  } else if (a.t === 'build' && ghost) {
    if (objs.length + ghost.bs.length > MAXB) toast('Podwórko jest pełne. Usuń coś najpierw.');
    else if (ghost.bad) toast('Tu jest za ciasno. Przesuń się dalej albo coś usuń.');
    else { const bs = ghost.bs; ghost = null; mark(); bs.forEach(b => { add(b); puff((b.bounds.min.x + b.bounds.max.x)/2, b.bounds.max.y, 5, 2); }); thud(.4, 450); }
    ghost = null;
  } else if (a.t === 'dress') {
    const b = topAt(p, 16/cam.z), k = pick.dress;
    if (b && b.g.t === 'ball') { mark(); if (k === 'set') dressAll(b); else { const [x, y] = local(b, p.x, p.y); attach(b, k, x/b.g.r, y/b.g.r); } thud(.25, 900); }
    else if (k === 'set') toast('Stuknij w bałwana, żeby go ubrać.');
    else { mark(); add(makeAcc(k, clamp(p.x, 20, WW - 20), Math.min(-20, p.y), 32)); }
  }
}
function cancel() { if (!act) return; if (act.t === 'drag') Composite.remove(world, act.con); if (act.t === 'roll') add(makeBall(act.x, act.y, act.r, act.a, act.decor)); act = null; ghost = null; }

const setPtr = e => { ptr = { x: e.clientX, y: e.clientY, type: e.pointerType }; };
cv.addEventListener('pointerdown', e => {
  try { cv.setPointerCapture(e.pointerId); } catch {} $('panel').hidden = true; $('weather').setAttribute('aria-expanded', false);
  touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (touches.size === 2) { cancel(); const [a, b] = [...touches.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), m: (a.x + b.x)/2 }; return; }
  if (touches.size > 2) return;
  setPtr(e); if (e.button === 1 || e.button === 2) { act = { t: 'pan', x: ptr.x, cx: cam.x }; return; } press(e);
});
cv.addEventListener('pointermove', e => {
  if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch) { if (touches.size < 2) return; const [a, b] = [...touches.values()], d = Math.hypot(a.x - b.x, a.y - b.y), m = (a.x + b.x)/2; zoomAt(d/(pinch.d || 1), m); cam.x -= (m - pinch.m)/cam.z; limitCam(); pinch = { d, m }; return; }
  setPtr(e); if (act?.t === 'pan') { cam.x = act.cx - (ptr.x - act.x)/cam.z; limitCam(); }
  if (act?.t === 'erase') eraseAt(toW(ptr.x, ptr.y));
});
const up = e => { touches.delete(e.pointerId); if (pinch) { if (!touches.size) pinch = null; return; } if (e.type === 'pointercancel') cancel(); else { setPtr(e); release(); } if (e.pointerType !== 'mouse') ptr.x = -999; };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('pointerleave', () => { if (!act) ptr.x = -999; });
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => { e.preventDefault(); if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.shiftKey) { cam.x += (e.deltaX || e.deltaY)/cam.z; limitCam(); } else zoomAt(Math.exp(-clamp(e.deltaY, -120, 120)*.0016), e.clientX); }, { passive: false });
const keys = new Set();
addEventListener('keydown', e => {
  if (e.target.matches?.('input')) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return undo(); }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (+e.key >= 1 && +e.key <= TOOLS.length) setTool(TOOLS[e.key - 1].id);
  else if (e.key.toLowerCase() === 'r') turn();
  else if (e.key === '+' || e.key === '=') zoomAt(1.15, W/2); else if (e.key === '-') zoomAt(1/1.15, W/2);
  else if (e.key.startsWith('Arrow') && !e.target.closest?.('#tray,#tools')) keys.add(e.key);
  else if (e.key === 'Escape') { $('panel').hidden = true; $('weather').setAttribute('aria-expanded', false); }
});
addEventListener('keyup', e => keys.delete(e.key)); addEventListener('blur', () => keys.clear());
function turn() { if (act?.t === 'drag' && act.b.g.t === 'piece') act.b.g.a += Math.PI/2; else rot = (rot + 1) % 4; ghost = null; }

// ---- krok symulacji ----
function edge() { if (act && act.t !== 'pan' && act.t !== 'aim' && act.t !== 'erase') { const m = Math.min(60, W*.12); if (ptr.x < m) cam.x -= 6/cam.z; else if (ptr.x > W - m) cam.x += 6/cam.z; limitCam(); } }
function step() {
  T += 1/60; edge();
  if (keys.has('ArrowLeft')) { cam.x -= 9/cam.z; limitCam(); } if (keys.has('ArrowRight')) { cam.x += 9/cam.z; limitCam(); }
  const p = toW(ptr.x, ptr.y);
  if (act?.t === 'roll') {
    const a = act, tx = p.x + a.ox, ty = p.y + a.oy, floor = -a.r; a.ox *= .94; a.oy *= .94;
    const lifted = ty < floor - a.r*.9 - 26, dx = clamp((tx - a.x)*.3, -13, 13), nx = clamp(a.x + dx, a.r, WW - a.r), ny = a.y + clamp(((lifted ? ty : floor) - a.y)*.25, -22, 22);
    a.vx = nx - a.x; a.vy = ny - a.y; a.x = nx; a.y = Math.min(ny, floor);
    if (!lifted && a.y > floor - 3) {
      a.a += a.vx/a.r; const m = Math.abs(a.vx);
      if (m > .2) {
        const i0 = col(a.x - m/2 - COL), i1 = col(a.x + m/2 + COL); let v = 0;
        for (let i = i0; i <= i1; i++) { const q = Math.max(0, snowH[i] - 5)*Math.min(.5, m*.05); snowH[i] -= q; v += q*COL; }
        a.r = Math.min(92, Math.sqrt(a.r**2 + (v*.95 + m*.6)/Math.PI)); a.y = Math.min(a.y, -a.r);
        if (Math.random() < .4) puff(a.x - Math.sign(a.vx)*a.r*.4, -8, 1, 1.6, 4); if (Math.random() < .07) thud(.07, 900, .08);
      }
    }
    act.spot = lifted ? weldSpot(a.x, a.y, a.r) : null;
  }
  if (act?.t === 'drag') {
    const b = act.b; if (!objs.includes(b)) { Composite.remove(world, act.con); act = null; }
    else { act.con.pointA.x = p.x; act.con.pointA.y = Math.min(p.y, 0); if (b.g.t === 'piece') Body.setAngularVelocity(b, clamp((b.g.a - b.angle)*.2, -.2, .2)); else if (b.g.t === 'ball' && b.g.decor.length) Body.setAngularVelocity(b, clamp((Math.round(b.angle/TAU)*TAU - b.angle)*.2, -.2, .2)); act.spot = b.g.t === 'ball' ? weldSpot(b.position.x, b.position.y, b.g.r, b) : null; }
  }
  if (act?.t === 'drop') { const n = pick.drop === 'soft' ? 3 : 9; for (let i = 0; i < n && puffs.length < 700; i++) puffs.push({ x: p.x + rand(-38, 38), y: p.y + rand(-12, 12), vx: rand(-.4, .4), vy: rand(1, 4), r: rand(2.5, 5.5), l: 400, fall: 1 }); }
  if (tool === 'build' && ptr.x > 0) buildGhost(p); else if (tool !== 'build') ghost = null;

  Engine.update(engine, 1000/60);

  for (const s of [...shots]) {
    if (!s.dead && T % .05 < .017) puffs.push({ x: s.position.x, y: s.position.y, vx: 0, vy: 0, r: 2.5, l: 18 });
    if (s.dead) { Composite.remove(world, s); shots = shots.filter(q => q !== s); const v = s.vel, sp = Math.hypot(v.x, v.y); if (s.into.g) hit(s.into, s.position.x, s.position.y, v.x, v.y, s.shot.p*clamp(sp/15, .4, 1.8)); else { puff(s.position.x, s.position.y - 6, 14, 3.5, 5); pile(s.position.x, s.shot.r*2); thud(.25, 500); } }
    else if (s.position.y > 60 || Math.abs(s.position.x - WW/2) > WW) { Composite.remove(world, s); shots = shots.filter(q => q !== s); }
  }
  for (const b of [...objs]) {
    const g = b.g;
    if (b.crash) { const v = b.crash; b.crash = 0; if (g.t !== 'acc' && !(act?.b === b)) { g.hp -= (v - 11)*.16; if (g.hp <= 0) { shatter(b, b.velocity.x, b.velocity.y); continue; } } }
    if (g.t === 'lump') { g.life--; if (g.life < 0) { puff(b.position.x, b.position.y, 4, 1); pile(b.position.x, g.r*1.5); remove(b); } continue; }
    if (g.t === 'ball') {
      if (b.speed < 5 && b.inertia !== Infinity) { Body.setAngularVelocity(b, b.angularVelocity*.965); Body.setVelocity(b, { x: b.velocity.x*.985, y: b.velocity.y }); }
      if (T - g.fresh < 1.5 && !lowOf(b) && act?.b !== b) { const s = weldSpot(b.position.x, b.position.y, g.r, b); if (s && Math.hypot(b.position.x - s.b.position.x, b.position.y - s.b.position.y) < (g.r + s.b.g.r)*1.04) weld(b, s); }
    }
    if (g.cap && Math.abs(Math.sin(b.angle)) > .35) { puff(b.position.x, b.bounds.min.y, 5, 1.5); g.cap = 0; }
    if (b.position.y > 300 || b.position.y < -6000) remove(b);
  }
  for (const f of [...flies]) { f.t += 1/60; if (f.t >= f.d) { flies = flies.filter(q => q !== f); if (f.back) { splats.push({ x: f.tx, y: f.ty, r: Math.min(W, H)*rand(.09, .14), t: 0, s: Math.random()*99 | 0 }); thud(.5, 520, .2); } else land(f); } }
  splats = splats.filter(s => (s.t += 1/60) < 2.6);
  puffs = puffs.filter(q => {
    q.vy += q.fall ? .06 : .16; q.x += q.vx; q.y += q.vy; q.l--;
    if (q.y > -depth(q.x)*.6 && q.vy > 0) { if (!q.col) pile(q.x, q.fall ? 1.5 : .35); return false; }
    if (q.fall) for (const b of objs) if (q.x > b.bounds.min.x && q.x < b.bounds.max.x && q.y > b.bounds.min.y && q.y < b.bounds.max.y && Query.point([b], q).length) { if (b.g.cap !== undefined) b.g.cap = Math.min(15, b.g.cap + 18/(b.bounds.max.x - b.bounds.min.x)); return Math.random() < .4 ? (q.vx = rand(-2, 2), q.vy = -1, q.fall = 0, true) : false; }
    return q.l > 0;
  });
  snowfall(); relax();
}

// ---- padający śnieg ----
let flakes = [], ledges = [];
function snowfall() {
  const want = Math.round(opt.snow*clamp(W/1000, .45, 1.6)*4.2);
  while (flakes.length < want) flakes.push({ x: rand(-.1, 1.1)*W, y: rand(-1, 0)*H*.9 - 10, z: Math.random()*3 | 0, p: rand(0, TAU) });
  if (flakes.length > want) flakes.length = Math.max(want, flakes.length - 6);
  const w = opt.wind*.045, sp = 1 + opt.snow*.008;
  for (const f of flakes) {
    f.y += (.8 + f.z*.6)*sp; f.x += w*(.6 + f.z*.35) + Math.sin(T*1.3 + f.p)*.4;
    if (f.x < -.15*W) f.x += W*1.3; else if (f.x > 1.15*W) f.x -= W*1.3;
    let gone = f.y > gy + (f.z === 2 ? 0 : f.z*8);
    if (f.z === 2) {
      for (const l of ledges) if (f.x > l.x && f.x < l.x + l.w && f.y > l.y - 2 && f.y < l.y + 8) { const i = (f.x - l.x)/4 | 0; for (let k = -2; k <= 2; k++) if (l.h[i + k] !== undefined && l.h[i + k] < 15) l.h[i + k] += .5 - Math.abs(k)*.14; gone = true; }
      if (!gone) { const p = toW(f.x, f.y); for (const b of objs) if (b.g.t === 'piece' && p.x > b.bounds.min.x && p.x < b.bounds.max.x && p.y > b.bounds.min.y && p.y < b.bounds.min.y + 14) { if (Math.random() < .5) { b.g.cap = Math.min(9, b.g.cap + 5/(b.bounds.max.x - b.bounds.min.x)); gone = true; } } }
      if (gone && f.y > gy - 40) pile(toW(f.x, 0).x, 1.1);
    }
    if (gone) { f.y = rand(-60, -5); f.x = rand(-.15, 1.15)*W; }
  }
  // cała okolica powoli się zasypuje, wysokie zaspy osiadają
  const g = opt.snow*.00022; for (let i = 0; i < N; i++) snowH[i] += snowH[i] < 34 ? g : snowH[i] > 60 ? -.003 : 0;
}

// ---- rysowanie ----
let layers = [], skyC = null, smoke = [];
function repaint() {
  P = SKY[opt.sky]; const q = Math.min(D, 1.5);
  const mk = (w, h) => { const k = document.createElement('canvas'); k.width = Math.max(1, w*q); k.height = Math.max(1, h*q); const x = k.getContext('2d'); x.scale(q, q); return [k, x]; };
  const [k, x] = mk(W, gy + 10); paintSky(x, W, gy + 10, gy); skyC = k;
  layers = [.05, .12, .24].map((f, n) => { const w = W + WW*f, h = Math.max(200, gy*.62), [a, d] = mk(w, h + 10), s = paintLayer(d, n, w, h); if (s) smoke = s; return { k: a, w, h: h + 10, f }; });
}
function drawObj(b) {
  const g = b.g, { x, y } = b.position; c.save(); c.translate(x, y);
  if (g.t === 'ball') { drawBall(c, 0, 0, g.r, b.angle); marks(b); }
  else if (g.t === 'lump') { const r = g.r*Math.min(1, g.life/60 + .2); disc(c, 0, 0, r, P.S); disc(c, -r*.15, -r*.18, r*.78, P.L); }
  else if (g.t === 'acc') { c.rotate(b.angle); const o = { hat: .45, beanie: .4, crown: .3, broom: 0, scarf: -.3 }[g.kind] || 0; c.translate(g.kind === 'nose' ? -g.r*.35 : 0, o*g.r); ACC[g.kind].draw(c, g.r); }
  else {
    const q = PIECES[g.kind]; c.rotate(b.angle); c.translate(-g.off.x, -g.off.y); q.draw(c, q.w, q.h, T + x);
    if (g.hp < q.hp*.62) { const s = Math.min(q.w, q.h)*.4; line(c, [[-s*.2, -s], [s*.15, -s*.35], [-s*.25, s*.1], [s*.2, s*.8]], P.line, 2.5); if (g.hp < q.hp*.34) { line(c, [[s*.15, -s*.35], [s*.8, -s*.1]], P.line, 2.5); line(c, [[-s*.25, s*.1], [-s*.9, s*.45]], P.line, 2.5); } }
    c.translate(g.off.x, g.off.y); marks(b, 1);
    if (g.cap > .6 && Math.abs(Math.sin(b.angle)) < .35 && !q.verts && g.kind !== 'lamp' && g.kind !== 'flag') { c.rotate(-b.angle); const w = (b.bounds.max.x - b.bounds.min.x)/2 - 1, t = b.bounds.min.y - y, cx = (b.bounds.max.x + b.bounds.min.x)/2 - x; c.beginPath(); c.moveTo(cx - w, t + 3); c.quadraticCurveTo(cx - w, t - g.cap, cx - w*.5, t - g.cap); c.quadraticCurveTo(cx, t - g.cap*1.25, cx + w*.5, t - g.cap); c.quadraticCurveTo(cx + w, t - g.cap, cx + w, t + 3); c.fillStyle = P.L; c.fill(); }
  }
  c.restore();
}
function marks(b, un) { if (!b.g.marks.length) return; c.save(); if (!un) c.rotate(b.angle); for (const [x, y, r] of b.g.marks) { disc(c, x, y, r, P.S); disc(c, x - r*.12, y - r*.15, r*.8, P.L); disc(c, x + r, y + r*.4, r*.22, P.L); disc(c, x - r*.7, y + r*.9, r*.26, P.L); } c.restore(); }
function drawDecor(x, y, r, a, decor, g) {
  if (!decor.length) return; const m = toW(ptr.x, ptr.y), look = ptr.x > 0 ? Math.atan2(m.y - y, m.x - x) : 0;
  if (g && T > g.nextBlink) g.nextBlink = T + rand(2, 5); const o = { blink: g && g.nextBlink - T < .13, lx: ptr.x > 0 ? Math.cos(look) : 0, ly: ptr.x > 0 ? Math.sin(look) : 0 };
  const ord = ['arms', 'broom', 'buttons', 'scarf']; c.save(); c.translate(x, y); c.rotate(a);
  for (const d of [...decor].sort((p, q) => (ord.indexOf(p.k) + 1 || 9) - (ord.indexOf(q.k) + 1 || 9))) { c.save(); c.translate(d.x*r, d.y*r); ACC[d.k].draw(c, r, o); c.restore(); }
  c.restore();
}
function ground(f, fill, extra) { const a = col(toW(-20, 0).x), z = col(toW(W + 20, 0).x) + 1; c.beginPath(); c.moveTo(a*COL, 900); for (let i = a; i <= Math.min(z, N - 1); i++) c.lineTo(i*COL, -snowH[i]*f + extra); c.lineTo(z*COL, 900); c.fillStyle = fill; c.fill(); }
function draw() {
  c.setTransform(D, 0, 0, D, 0, 0); c.drawImage(skyC, 0, 0, W, gy + 10);
  layers.forEach((l, i) => { const x = -cam.x*l.f; c.drawImage(l.k, x, gy - l.h + 10, l.w, l.h); if (i === 2) for (const [sx, sy] of smoke) for (let k = 0; k < 5; k++) { const u = (T*.13 + k/5) % 1; c.globalAlpha = .4*(1 - u); disc(c, x + sx + Math.sin(u*5)*5 + opt.wind*u*.5, gy - l.h + 10 + sy - u*66, 4 + u*11, '#fff'); } c.globalAlpha = 1; });
  for (const z of [0, 1]) flakesAt(z);
  const cx = () => c.setTransform(D*cam.z, 0, 0, D*cam.z, D*(W/2 - cam.x*cam.z), D*gy); cx();
  ground(1, P.back, 0);
  // cienie
  c.globalAlpha = .35; for (const b of objs) if (b.bounds.max.y > -60) { c.beginPath(); c.ellipse(b.position.x + 8, -3, (b.bounds.max.x - b.bounds.min.x)*.56, 7, 0, 0, TAU); c.fillStyle = P.S; c.fill(); } c.globalAlpha = 1;
  if (P.glow) for (const b of objs) if (b.g.t === 'piece' && PIECES[b.g.kind].light) { const q = PIECES[b.g.kind], r = q.light*2.4, y = b.position.y + (q.ly || 0)*Math.cos(b.angle), g = c.createRadialGradient(b.position.x, y, 4, b.position.x, y, r); g.addColorStop(0, `rgba(255,205,100,${.55*P.glow})`); g.addColorStop(1, 'rgba(255,205,100,0)'); disc(c, b.position.x, y, r, g); }
  for (const t of ['piece', 'ball', 'lump', 'acc']) for (const b of objs) if (b.g.t === t) drawObj(b);
  for (const b of objs) if (b.g.t === 'ball') drawDecor(b.position.x, b.position.y, b.g.r, b.angle, b.g.decor, b.g);
  const spot = act?.spot; if (spot) { const r = act.t === 'roll' ? act.r : act.b.g.r; c.setLineDash([7, 7]); c.beginPath(); c.arc(spot.b.position.x + spot.ox, spot.b.position.y + spot.oy, r, 0, TAU); c.strokeStyle = '#ff7a1a'; c.lineWidth = 3; c.stroke(); c.setLineDash([]); }
  if (act?.t === 'roll') { drawBall(c, act.x, act.y, act.r, act.a); drawDecor(act.x, act.y, act.r, act.a, act.decor); }
  if (ghost) { c.globalAlpha = ghost.bad ? .3 : .68; for (const b of ghost.bs) drawObj(b); c.globalAlpha = 1; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const { bounds: q } of ghost.bs) { x0 = Math.min(x0, q.min.x); y0 = Math.min(y0, q.min.y); x1 = Math.max(x1, q.max.x); y1 = Math.max(y1, q.max.y); } c.setLineDash([8, 6]); c.lineWidth = 2.5; c.strokeStyle = ghost.bad ? '#d8323f' : '#ff7a1a'; c.strokeRect(x0 - 3, y0 - 3, x1 - x0 + 6, y1 - y0 + 6); c.setLineDash([]); }
  for (const q of puffs) disc(c, q.x, q.y, q.r*Math.min(1, q.l/16), q.col || P.L);
  for (const s of shots) shotBall(s.position.x, s.position.y, s.shot.r, s.shot.ice);
  const g = c.createLinearGradient(0, -20, 0, 150/cam.z); g.addColorStop(0, P.front[0]); g.addColorStop(1, P.front[1]); ground(.36, g, 2);
  if (tool === 'dress' && pick.dress !== 'set' && ptr.x > 0) { const p = toW(ptr.x, ptr.y), b = topAt(p, 16/cam.z); c.globalAlpha = .7; if (b?.g.t === 'ball') { const a = ACC[pick.dress], r = b.g.r, q = a.top ? { x: b.position.x + a.at[0]*r, y: b.position.y + a.at[1]*r } : p; c.save(); c.translate(q.x, q.y); a.draw(c, r); c.restore(); } else { c.save(); c.translate(p.x, p.y); ACC[pick.dress].draw(c, 30); c.restore(); } c.globalAlpha = 1; }
  if (act?.t === 'aim') { const dx = act.x - ptr.x, dy = act.y - ptr.y, l = Math.hypot(dx, dy); if (l > 14) { const v = Math.min(32, l*.16); let x = act.wx, y = act.wy, vx = dx/l*v, vy = dy/l*v; for (let i = 0; i < 70 && y < 0; i++) { x += vx; vy += .278; y += vy; if (i % 3 === 0) disc(c, x, y, (5 - i*.045)/Math.sqrt(cam.z), '#ff7a1a'); } } shotBall(act.wx, act.wy, AMMO[pick.throw].r, AMMO[pick.throw].ice); }
  c.setTransform(D, 0, 0, D, 0, 0); flakesAt(2);
  for (const f of flies) if (f.t > 0) {
    const u = f.t/f.d;
    if (f.back) { const x = (f.x - cam.x)*cam.z + W/2, y = f.y*cam.z + gy; shotBall(x + (f.tx - x)*u, y + (f.ty - y)*u - Math.sin(u*Math.PI)*50, 8 + u*u*Math.min(W, H)*.1); }
    else { const x = (f.x - cam.x)*cam.z + W/2, y = f.y*cam.z + gy, r = f.m.r*cam.z*(1 + (1 - u)*3.4); shotBall(f.ox + (x - f.ox)*u, H*.86 + (y - H*.86)*u - Math.sin(u*Math.PI)*70, r, f.m.ice); }
  }
  for (const l of ledges) { c.beginPath(); c.moveTo(l.x + 1, l.y + 7); l.h.forEach((h, i) => c.lineTo(l.x + 1 + i*4, l.y - h + 1)); c.lineTo(l.x + l.w - 1, l.y + 7); c.fillStyle = P.L; c.fill(); }
  for (const s of splats) { const r = seeded(s.s + 5), q = s.r*Math.min(1, s.t*14); c.globalAlpha = clamp((2.6 - s.t)/.8, 0, 1); const y = s.y + s.t*s.t*14; for (const [k, f] of [[1.05, P.S], [1, P.L]]) { disc(c, s.x, y, q*k, f); const w = seeded(s.s + 5); for (let i = 0; i < 11; i++) { const a = i/11*TAU + w(), d = q*(.85 + w()*.75); disc(c, s.x + Math.cos(a)*d, y + Math.sin(a)*d, q*(.12 + w()*.24)*k, f); } } c.globalAlpha = 1; }
}
function flakesAt(z) { c.fillStyle = '#fff'; c.globalAlpha = .5 + z*.24; c.beginPath(); for (const f of flakes) if (f.z === z) { const r = 1.1 + z*.95; c.moveTo(f.x + r, f.y); c.arc(f.x, f.y, r, 0, TAU); } c.fill(); c.globalAlpha = 1; }
function shotBall(x, y, r, ice) { disc(c, x, y, r, ice ? '#4fb3e6' : P.S); disc(c, x - r*.14, y - r*.16, r*.82, ice ? '#aee9ff' : P.L); }

// ---- interfejs ----
const TOOLS = [
  { id: 'roll', n: 'Kulka', hint: 'Przeciągnij po śniegu, a kula urośnie. Unieś ją i postaw na innej.', ic: k => { disc(k, 24, 21, 15, '#a9cdf0'); disc(k, 22, 19, 13, '#fff'); disc(k, 42, 29, 7, '#a9cdf0'); disc(k, 41, 28, 6, '#fff'); } },
  { id: 'hand', n: 'Ręka', hint: 'Łap, przenoś i ciskaj, czym chcesz. Pustym miejscem przesuwasz widok.', ic: k => { rr(k, 17, 25, 22, 12, 4, '#fff'); k.beginPath(); k.roundRect(15, 4, 21, 25, 10); k.fillStyle = '#ff7a1a'; k.fill(); k.beginPath(); k.ellipse(39, 18, 5, 9, .5, 0, TAU); k.fill(); disc(k, 25, 15, 3.5, '#fff'); } },
  { id: 'throw', n: 'Rzuć', hint: 'Stuknij w cel albo naciągnij jak procę i puść.', ic: k => { for (let i = 0; i < 4; i++) disc(k, 8 + i*8, 32 - i*6 + i*i*.8, 1.6 + i*.4, '#ff7a1a'); disc(k, 39, 14, 10, '#a9cdf0'); disc(k, 38, 13, 8.5, '#fff'); } },
  { id: 'build', n: 'Buduj', hint: 'Wybierz klocek lub całą budowlę i postaw. Z klocków ułożysz własną.', ic: k => { for (const [x, y, w] of [[8,25,17],[27,25,17],[17,13,18]]) { rr(k, x, y, w, 10, 2, '#8fbfe8'); rr(k, x, y, w - 2, 8, 2, '#fff'); } poly(k, [[13,12],[26,1],[39,12]], '#e0444f'); } },
  { id: 'dress', n: 'Ubierz', hint: 'Stuknij w kulę, żeby założyć ozdobę. Komplet ubierze całego bałwana.', ic: k => { k.save(); k.translate(27, 34); ACC.hat.draw(k, 27); k.restore(); k.strokeStyle = '#fff'; k.lineWidth = 1.5; k.beginPath(); k.roundRect(13, 8, 28, 22, 3); k.stroke(); rr(k, 3.5, 30, 47, 5, 2, '#fff'); } },
  { id: 'drop', n: 'Sypnij', hint: 'Przytrzymaj, a w tym miejscu usypie się zaspa.', ic: k => { for (const [x, y, r] of [[17,14,8],[27,11,10],[37,15,7]]) disc(k, x, y, r, '#fff'); rr(k, 10, 14, 34, 8, 4, '#fff'); for (const [x, y] of [[16,28],[27,31],[38,28],[21,36],[33,36]]) disc(k, x, y, 2.2, '#8fc6f7'); } },
  { id: 'erase', n: 'Usuń', hint: 'Stuknij lub przeciągnij po tym, co ma zniknąć.', ic: k => { k.save(); k.translate(27, 20); k.rotate(-.6); rr(k, -17, -8, 34, 17, 4, '#ff9fae'); rr(k, -17, -8, 13, 17, 4, '#fff'); k.restore(); } },
];
function icon(w, h, fn) { const k = document.createElement('canvas'); k.width = w*2; k.height = h*2; const x = k.getContext('2d'); x.scale(2, 2); fn(x); return k; }
function fit(k, w, h, bw, bh, fn) { const s = Math.min(1.1, (w - 4)/bw, (h - 4)/bh); k.save(); k.translate(w/2, h/2); k.scale(s, s); fn(k); k.restore(); }
function btn(label, ic, on, fn) { const b = document.createElement('button'); b.append(ic, label); b.setAttribute('aria-pressed', !!on); b.onclick = fn; return b; }
function tray() {
  const t = $('tray'), sc = t.scrollLeft; t.replaceChildren(); let list = [], keep = P; P = SKY.day;
  const opts = (o, ic) => Object.keys(o).map(k => btn(o[k].n, ic(k), pick[tool] === k, () => { pick[tool] = k; ghost = null; tray(); }));
  if (tool === 'build') {
    const turnB = btn('Obróć', icon(46, 40, k => { k.strokeStyle = '#17386e'; k.lineWidth = 4; k.lineCap = 'round'; k.beginPath(); k.arc(23, 21, 11, -2.2, 2.6); k.stroke(); poly(k, [[8, 9], [23, 8], [14, 20]], '#17386e'); }), false, () => { turn(); toast(['Klocek prosto', 'Obrót o 90°', 'Obrót o 180°', 'Obrót o 270°'][rot]); }); turnB.removeAttribute('aria-pressed');
    list = [turnB, document.createElement('hr'), ...opts(SETS, id => icon(46, 40, k => { const it = SETS[id].items; let x0 = 0, x1 = 0, y1 = 0; for (const [n, x, y] of it) { x0 = Math.min(x0, x - PIECES[n].w/2); x1 = Math.max(x1, x + PIECES[n].w/2); y1 = Math.max(y1, y + PIECES[n].h); } fit(k, 46, 40, x1 - x0, y1, q => { q.translate(0, y1/2); for (const [n, x, y] of it) { const p = PIECES[n]; q.save(); q.translate(x, -y - p.h/2); p.draw(q, p.w, p.h); q.restore(); } }); })), document.createElement('hr'),
      ...opts(PIECES, id => icon(46, 40, k => { const p = PIECES[id]; fit(k, 46, 40, p.w, p.h + 8, x => p.draw(x, p.w, p.h)); }))];
  } else if (tool === 'dress') list = opts({ set: { n: 'Komplet' }, ...ACC }, id => icon(46, 40, k => { if (id === 'set') { drawBall(k, 23, 24, 13, 0); for (const d of ['eyes', 'nose', 'smile', 'hat']) { k.save(); k.translate(23 + ACC[d].at[0]*13, 24 + ACC[d].at[1]*13); ACC[d].draw(k, 13); k.restore(); } return; } const [r, x, y] = { eyes: [34,23,20], nose: [34,10,19], smile: [38,23,20], hat: [22,23,29], beanie: [21,23,28], crown: [25,23,28], scarf: [23,23,11], buttons: [30,23,20], arms: [12,23,25], glasses: [27,23,19], stache: [27,23,19], broom: [14,23,21] }[id]; k.translate(x, y); ACC[id].draw(k, r); }));
  else if (tool === 'throw') list = opts(AMMO, id => icon(46, 40, k => { const b = (x, y, r, i) => { disc(k, x, y, r, i ? '#4fb3e6' : '#9cc4ec'); disc(k, x - r*.14, y - r*.16, r*.8, i ? '#c4f0ff' : '#fff'); }; if (id === 'burst') for (const [x, y] of [[12,27],[22,15],[24,30],[35,21]]) b(x, y, 6); else b(23, 20, { ball: 9, big: 17, iceb: 11 }[id], id === 'iceb'); }));
  else if (tool === 'drop') list = opts({ soft: { n: 'Prószy' }, hard: { n: 'Sypie' } }, id => icon(46, 40, k => { const r = seeded(9); for (let i = 0; i < (id === 'soft' ? 7 : 22); i++) disc(k, 5 + r()*36, 5 + r()*30, 2 + r()*1.6, '#7fb2e6'); }));
  P = keep; t.append(...list); t.hidden = !list.length; t.scrollLeft = sc;
}
function setTool(id) { cancel(); tool = id; ghost = null; $('hint').textContent = TOOLS.find(t => t.id === id).hint; [...$('tools').children].forEach((b, i) => b.setAttribute('aria-pressed', TOOLS[i].id === id)); $('tray').scrollLeft = 0; tray(); findLedges(); }
for (const t of TOOLS) $('tools').append(btn(t.n, icon(54, 42, t.ic), false, () => setTool(t.id)));
$('undo').onclick = undo;
$('clear').onclick = () => { if (!objs.length) return; mark(); for (const b of [...objs]) { puff(b.position.x, b.position.y, 5, 3, 5); remove(b); } toast('Podwórko puste. Cofnij przywróci wszystko.'); };
$('weather').onclick = () => { const o = $('panel').hidden; $('panel').hidden = !o; $('weather').setAttribute('aria-expanded', o); };
$('zin').onclick = () => zoomAt(1.2, W/2); $('zout').onclick = () => zoomAt(1/1.2, W/2);
$('snow').oninput = e => opt.snow = +e.target.value; $('wind').oninput = e => opt.wind = +e.target.value;
$('revenge').onchange = e => opt.revenge = e.target.checked; $('sound').onchange = e => { opt.sound = e.target.checked; wakeAudio(); };
$('sky').onclick = e => { const s = e.target.dataset.s; if (s) { opt.sky = s; syncUI(); repaint(); } };
function syncUI() { for (const k of ['snow', 'wind']) $(k).value = opt[k]; for (const k of ['revenge', 'sound']) $(k).checked = opt[k]; document.querySelectorAll('#sky button').forEach(b => b.setAttribute('aria-pressed', b.dataset.s === opt.sky)); }

function findLedges() { ledges = [...document.querySelectorAll('.ledge')].map((e, i) => { const r = e.getBoundingClientRect(), n = Math.floor((r.width - 2)/4) + 1, o = ledges[i]; return { x: r.left, y: r.top, w: r.width, h: Array.from({ length: n }, (_, j) => o ? o.h[Math.min(o.h.length - 1, Math.round(j/(n - 1)*(o.h.length - 1)))] : 4 + Math.sin(j*.21)*2 + Math.sin(j*.07)*1.5) }; }); for (const l of ledges) { const n = l.h.length; for (let k = 0; k < 4; k++) { l.h[k] = Math.min(l.h[k], k*1.6); l.h[n - 1 - k] = Math.min(l.h[n - 1 - k], k*1.6); } } }
function resize() { W = innerWidth; H = innerHeight; D = Math.min(2, devicePixelRatio || 1); cv.width = W*D; cv.height = H*D; gy = Math.round(H - (H < 520 ? 150 : 188)); limitCam(); findLedges(); repaint(); }

function start(saved) {
  let s = saved && saved.v === 1 ? saved : null; if (!s) try { s = JSON.parse(localStorage.getItem(KEY)); } catch {}
  W = innerWidth; cam.z = clamp(W/1150, .6, 1.15); cam.x = WW/2 + (W < 640 ? -150 : 40);
  try { if (s?.v === 1) { load(s); for (const k in opt) if (s.opt && k in s.opt) opt[k] = s.opt[k]; if (!SKY[opt.sky]) opt.sky = 'day'; Object.assign(cam, s.cam); } else starter(); } catch { for (const b of [...objs]) remove(b); starter(); }
  syncUI(); setTool(tool); resize(); addEventListener('resize', resize); document.fonts?.ready.then(findLedges);
  let last = performance.now(), acc = 0;
  const loop = now => { acc = Math.min(acc + now - last, 50); last = now; while (acc >= 16.6) { step(); acc -= 16.667; } draw(); requestAnimationFrame(loop); };
  requestAnimationFrame(loop); setInterval(persist, 4000); addEventListener('pagehide', persist); document.addEventListener('visibilitychange', () => document.hidden && persist());
  window.claude?.hot?.snapshot(() => dump());
}
window.yard = { get s() { return { objs, welds, cam, tool, puffs, flies, shots, splats }; }, toS: (x, y) => [(x - cam.x)*cam.z + W/2, y*cam.z + gy], snowAt: depth };
if (window.claude?.hot?.ready) window.claude.hot.ready(start); else start(window.claude?.hot?.data);
}
