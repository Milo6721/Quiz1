// Rysunki: palety pór dnia, klocki, ozdoby bałwana i tło.
const SKY = {
  day:   { sky:['#1c78d0','#6fc0f2','#dff5ff'], peakL:'#ffffff', peakS:'#8fbfe8', hill:'#c3e2f8', hill2:'#e4f3fd', pineF:'#5b9fb8', pine:'#1d6a62', L:'#ffffff', S:'#a9cdf0', line:'#86b3e0', front:['#ffffff','#bcd9f3'], back:'#d6eafa', orb:'#fff3b8', glow:0 },
  dusk:  { sky:['#1d4a86','#e4738a','#ffc67d'], peakL:'#ffd2bd', peakS:'#8a5a99', hill:'#c98fb0', hill2:'#eeb9bf', pineF:'#7c5590', pine:'#2b3a6b', L:'#fff1ea', S:'#b79bd0', line:'#9379b8', front:['#ffece6','#b493c9'], back:'#e3bccb', orb:'#ffe0a0', glow:.6 },
  night: { sky:['#061230','#103468','#2b7396'], peakL:'#a6c4ee', peakS:'#34569a', hill:'#33579a', hill2:'#4a70b4', pineF:'#1c3f77', pine:'#0a2348', L:'#e6efff', S:'#7796da', line:'#5674bb', front:['#c9daf9','#6583c6'], back:'#7f9cd9', orb:'#f4f7ff', glow:1 },
};
let P = SKY.day;
const TAU = Math.PI * 2;
const disc = (c, x, y, r, f) => { c.beginPath(); c.arc(x, y, r, 0, TAU); c.fillStyle = f; c.fill(); };
const poly = (c, pts, f) => { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.closePath(); c.fillStyle = f; c.fill(); };
const rr = (c, x, y, w, h, r, f) => { c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = f; c.fill(); };
const line = (c, pts, col, w) => { c.beginPath(); pts.forEach((p, i) => i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])); c.strokeStyle = col; c.lineWidth = w; c.lineCap = c.lineJoin = 'round'; c.stroke(); };
const seeded = s => () => (s = (s * 16807) % 2147483647) / 2147483647;

// --- klocki -------------------------------------------------------------
function snowBox(c, x, y, w, h) {
  rr(c, x, y, w, h, 5, P.S);
  rr(c, x, y, w - 4, h - 5, 5, P.L);
  c.globalAlpha *= .5; rr(c, x + 7, y + h * .55, Math.min(14, w * .3), 3, 2, P.S); rr(c, x + w * .55, y + h * .3, Math.min(10, w * .25), 3, 2, P.S); c.globalAlpha /= .5;
}
function iceBox(c, x, y, w, h) {
  rr(c, x, y, w, h, 4, '#4fb3e6'); rr(c, x + 3, y + 3, w - 6, h - 6, 3, '#8fdcf7');
  poly(c, [[x + w * .15, y + h * .75], [x + w * .6, y + 5], [x + w * .8, y + 5], [x + w * .15, y + h * .95]], '#d2f4ff');
}
function woodBox(c, x, y, w, h) {
  rr(c, x, y, w, h, 3, '#7a4524'); rr(c, x, y, w, h - 4, 3, '#a9673a');
  line(c, [[x + 8, y + h * .4], [x + w * .6, y + h * .4]], '#8a5230', 1.5);
}
function pineTree(c, w, h, col, snow) {
  rr(c, -w * .07, h * .36, w * .14, h * .14, 2, '#6b3d22');
  for (let i = 2; i >= 0; i--) {
    const top = -h / 2 + i * h * .23, b = top + h * .41, hw = w * (.27 + i * .115);
    c.beginPath(); c.moveTo(0, top); c.quadraticCurveTo(hw * .35, b - h * .1, hw, b); c.quadraticCurveTo(0, b + h * .06, -hw, b); c.quadraticCurveTo(-hw * .35, b - h * .1, 0, top); c.fillStyle = col; c.fill();
    c.beginPath(); c.moveTo(0, top); c.quadraticCurveTo(-hw * .3, b - h * .14, -hw * .82, b - h * .03); c.quadraticCurveTo(-hw * .4, b - h * .06, -hw * .2, b - h * .1); c.quadraticCurveTo(hw * .1, b - h * .13, hw * .28, b - h * .19); c.closePath(); c.fillStyle = snow; c.fill();
  }
}
const lit = () => P.glow ? '#ffd873' : '#2d5f9e';
const G = 20;
// w,h rozmiar; hp wytrzymałość; parts = [x,y,w,h] od środka; verts = wielokąt wypukły
const PIECES = {
  brick:  { n:'Cegła', w:60, h:30, hp:2.2, draw:(c, w, h) => snowBox(c, -w/2, -h/2, w, h) },
  half:   { n:'Kostka', w:30, h:30, hp:1.6, draw:(c, w, h) => snowBox(c, -w/2, -h/2, w, h) },
  cube:   { n:'Blok', w:60, h:60, hp:3.2, draw:(c, w, h) => snowBox(c, -w/2, -h/2, w, h) },
  ice:    { n:'Lód', w:60, h:60, hp:6, ice:1, draw:(c, w, h) => iceBox(c, -w/2, -h/2, w, h) },
  pillar: { n:'Kolumna', w:30, h:120, hp:3, ice:1, draw:(c, w, h) => { iceBox(c, -w/2 + 3, -h/2, w - 6, h); snowBox(c, -w/2, -h/2, w, 12); snowBox(c, -w/2, h/2 - 12, w, 12); } },
  window: { n:'Okno', w:60, h:60, hp:3, light:22, draw:(c, w, h) => { snowBox(c, -w/2, -h/2, w, h); rr(c, -17, -20, 34, 38, [17,17,3,3], '#7a4524'); rr(c, -13, -16, 26, 30, [13,13,2,2], lit()); line(c, [[0,-15],[0,13]], '#7a4524', 3); line(c, [[-12,0],[12,0]], '#7a4524', 3); } },
  arch:   { n:'Brama', w:120, h:120, hp:5, parts:[[-45,15,30,90],[45,15,30,90],[0,-45,120,30]], draw:c => {
    c.beginPath(); c.roundRect(-60,-60,120,120,5); c.moveTo(30,60); c.lineTo(30,0); c.arc(0,0,30,0,Math.PI,true); c.lineTo(-30,60); c.closePath(); c.fillStyle = P.L; c.fill('evenodd');
    line(c, [[-31,58],[-31,0]], P.S, 3); c.beginPath(); c.arc(0,0,31,Math.PI,0); c.strokeStyle = P.S; c.lineWidth = 4; c.stroke(); line(c, [[58,-54],[58,56]], P.S, 4);
    for (const a of [-2.5,-2,-1.57,-1.14,-.64]) line(c, [[Math.cos(a)*34,Math.sin(a)*34],[Math.cos(a)*50,Math.sin(a)*50]], P.S, 2.5);
    line(c, [[-57,28],[-34,28]], P.S, 2.5); line(c, [[34,28],[55,28]], P.S, 2.5); } },
  crenel: { n:'Blanki', w:120, h:50, hp:4, parts:[[0,10,120,30],[-45,-15,30,20],[0,-15,30,20],[45,-15,30,20]], draw:c => { snowBox(c,-60,-5,120,30); for (const x of [-60,-15,30]) snowBox(c,x,-25,30,24); rr(c,-56,-6,110,12,3,P.L); } },
  roof:   { n:'Daszek', w:120, h:70, hp:3.5, verts:[[-60,35],[0,-35],[60,35]], draw:c => { poly(c,[[-60,35],[0,-35],[60,35]],'#c22a35'); poly(c,[[0,-35],[60,35],[16,35]],'#96202f'); c.beginPath(); c.moveTo(0,-37); c.lineTo(-34,5); c.quadraticCurveTo(-24,12,-18,1); c.quadraticCurveTo(-8,14,0,-1); c.quadraticCurveTo(10,10,18,0); c.quadraticCurveTo(26,10,33,3); c.closePath(); c.fillStyle = P.L; c.fill(); } },
  gable:  { n:'Duży dach', w:280, h:90, hp:6, verts:[[-140,45],[-20,-45],[20,-45],[140,45]], draw:c => { poly(c,[[-140,45],[-20,-45],[20,-45],[140,45]],'#8a5230'); for (let i = 1; i < 4; i++) line(c,[[-20-i*28,-45+i*22],[20+i*28,-45+i*22]],'#6b3d22',2.5); c.beginPath(); c.moveTo(-112,26); c.lineTo(-20,-47); c.lineTo(20,-47); c.lineTo(112,26); c.quadraticCurveTo(92,30,84,10); c.quadraticCurveTo(60,24,48,-2); c.quadraticCurveTo(20,16,2,-6); c.quadraticCurveTo(-20,18,-44,0); c.quadraticCurveTo(-66,24,-86,10); c.quadraticCurveTo(-96,28,-112,26); c.fillStyle = P.L; c.fill(); } },
  plank:  { n:'Deska', w:180, h:16, hp:7, draw:(c, w, h) => woodBox(c, -w/2, -h/2, w, h) },
  dome:   { n:'Kopuła', w:200, h:110, hp:8, light:0, verts:[...Array(13)].map((_, i) => [-Math.cos(i/12*Math.PI)*100, 55 - Math.sin(i/12*Math.PI)*110]), draw:c => {
    c.save(); c.beginPath(); c.ellipse(0,55,100,110,0,Math.PI,0); c.closePath(); c.fillStyle = P.L; c.fill(); c.clip(); c.beginPath(); c.ellipse(-26,60,104,118,0,0,TAU); c.rect(120,-80,-260,160); c.fillStyle = P.S; c.globalAlpha *= .6; c.fill('evenodd'); c.globalAlpha /= .6;
    for (let i = 1; i < 4; i++) { const y = 55 - i*28; line(c,[[-100,y],[100,y]],P.S,3); }
    for (let i = 0; i < 4; i++) for (let j = -3; j < 4; j++) line(c,[[(j*36+(i%2)*18)*(1-i*.1),55-i*28],[(j*36+(i%2)*18)*(1-i*.13),27-i*28]],P.S,3);
    c.restore(); rr(c,-32,2,64,53,[32,32,0,0],P.S); rr(c,-32,2,58,53,[29,29,0,0],P.L); rr(c,-21,14,42,41,[21,21,0,0],P.glow ? '#e8923a' : '#1e4a86'); } },
  tree:   { n:'Choinka', w:100, h:150, hp:6, verts:[[-46,48],[-12,75],[12,75],[46,48],[0,-75]], draw:(c, w, h) => { pineTree(c, w, h, '#1c7a5c', P.L); [[-14,-16,'#ff4d4d'],[16,4,'#ffd23f'],[-24,30,'#ffd23f'],[6,38,'#ff4d4d'],[30,40,'#5ad1ff'],[-2,8,'#5ad1ff']].forEach(b => disc(c, b[0], b[1], 5, b[2])); star(c, 0, -74, 11, '#ffd23f'); } },
  lamp:   { n:'Latarnia', w:30, h:90, hp:3, light:70, ly:-26, draw:c => { rr(c,-13,37,26,8,3,'#26334f'); rr(c,-3,-8,6,48,2,'#26334f'); rr(c,-12,-38,24,30,4,'#26334f'); rr(c,-8,-34,16,22,2,P.glow ? '#ffe08a' : '#cfe9fb'); poly(c,[[-15,-37],[0,-46],[15,-37]],'#26334f'); } },
  gift:   { n:'Prezent', w:44, h:44, hp:2, draw:c => { rr(c,-22,-22,44,44,4,'#c22a35'); rr(c,8,-22,14,44,4,'#a3212e'); rr(c,-5,-22,10,44,0,'#ffd23f'); rr(c,-22,-5,44,9,0,'#ffd23f'); c.strokeStyle = '#ffd23f'; c.lineWidth = 4; for (const s of [-1,1]) { c.beginPath(); c.ellipse(s*8,-26,8,5,s*.5,0,TAU); c.stroke(); } } },
  flag:   { n:'Flaga', w:40, h:110, hp:2, parts:[[0,49,40,12],[0,-6,6,98]], draw:(c, w, h, t = 0) => { rr(c,-3,-55,6,106,3,'#7a4524'); c.beginPath(); c.moveTo(3,-52); for (let i = 0; i <= 10; i++) c.lineTo(3+i*5,-52+Math.sin(t*5-i*.6)*i*.45); for (let i = 10; i >= 0; i--) c.lineTo(3+i*5,-22+Math.sin(t*5-i*.6)*i*.45); c.closePath(); c.fillStyle = '#ff7a1a'; c.fill(); snowBox(c,-20,43,40,12); } },
};
function star(c, x, y, r, f) { poly(c, [...Array(10)].map((_, i) => { const a = i*Math.PI/5 - Math.PI/2, q = i % 2 ? r*.45 : r; return [x + Math.cos(a)*q, y + Math.sin(a)*q]; }), f); }

// Gotowe budowle: [klocek, x środka, wysokość podstawy]
const rows = (n, f) => [...Array(n)].flatMap((_, i) => f(i));
const SETS = {
  castle:  { n:'Zamek', items:[...[-1,1].flatMap(s => [...rows(3, i => [[i === 1 ? 'window' : 'cube', s*210, i*60], ['cube', s*150, i*60]]), ['roof', s*180, 180], ['cube', s*90, 0], ['cube', s*90, 60], ['flag', s*90, 120]]), ['arch',0,0], ['crenel',0,120]] },
  tower:   { n:'Wieża', items:[...rows(7, i => i % 2 ? [['half',-45,i*30],['brick',0,i*30],['half',45,i*30]] : [['brick',-30,i*30],['brick',30,i*30]]), ['crenel',0,210]] },
  igloo:   { n:'Igloo', items:[['dome',0,0],['lamp',-125,0],['lamp',125,0]] },
  wall:    { n:'Mur', items:[...rows(4, i => i % 2 ? [['half',-135,i*30],...rows(4, j => [['brick',-90+j*60,i*30]]),['half',135,i*30]] : rows(5, j => [['brick',-120+j*60,i*30]])), ['crenel',-60,120], ['crenel',60,120]] },
  pyramid: { n:'Piramida', items:rows(7, i => rows(7 - i, j => [['brick',(j-(6-i)/2)*60,i*30]])) },
  house:   { n:'Chatka', items:[['arch',0,0],...[-1,1].flatMap(s => [['window',s*90,0],['cube',s*90,60]]),['gable',0,120]] },
};

// --- ozdoby bałwana (r = promień kuli) -----------------------------------
const coal = '#1c2740';
const ACC = {
  eyes:    { n:'Oczy', at:[0,-.2], draw:(c, r, o = {}) => { for (const s of [-1,1]) { c.beginPath(); c.ellipse(s*r*.3, 0, r*.11, r*(o.blink ? .02 : .125), 0, 0, TAU); c.fillStyle = coal; c.fill(); if (!o.blink) disc(c, s*r*.3 + r*.035 + (o.lx||0)*r*.03, -r*.045 + (o.ly||0)*r*.03, r*.035, '#fff'); } } },
  nose:    { n:'Marchewka', at:[.04,.05], draw:(c, r) => { c.beginPath(); c.moveTo(0,-r*.13); c.quadraticCurveTo(r*.45,-r*.06,r*.78,r*.14); c.quadraticCurveTo(r*.35,r*.17,0,r*.13); c.arc(0,0,r*.13,Math.PI/2,-Math.PI/2); c.fillStyle = '#ff7a1a'; c.fill(); line(c,[[r*.2,-r*.08],[r*.23,r*.02]],'#d15608',r*.035); line(c,[[r*.42,r*.13],[r*.42,r*.05]],'#d15608',r*.035); } },
  smile:   { n:'Uśmiech', at:[0,.38], draw:(c, r) => { for (let i = -2; i <= 2; i++) disc(c, i*r*.17, r*(.1 - i*i*.045), r*.06, coal); } },
  hat:     { n:'Cylinder', at:[0,-.8], top:1, draw:(c, r) => { rr(c,-r*.52,-r*.98,r*1.04,r*1.0,r*.08,'#1f2b4a'); rr(c,r*.2,-r*.98,r*.32,r*1.0,r*.08,'#141c33'); rr(c,-r*.52,-r*.32,r*1.04,r*.2,0,'#c22a35'); rr(c,-r*.88,-r*.12,r*1.76,r*.17,r*.08,'#1f2b4a'); } },
  beanie:  { n:'Czapka', at:[0,-.62], top:1, draw:(c, r) => { c.beginPath(); c.ellipse(0,0,r*.82,r*.78,0,Math.PI,0); c.fillStyle = '#1f9c8a'; c.fill(); for (const x of [-.4,0,.4]) line(c,[[x*r*1.2,-r*.1],[x*r*.7,-r*.62]],'#17796b',r*.06); rr(c,-r*.9,-r*.16,r*1.8,r*.3,r*.13,'#fff'); disc(c,0,-r*.86,r*.22,'#fff'); } },
  crown:   { n:'Korona', at:[0,-.78], top:1, draw:(c, r) => { poly(c,[[-r*.6,0],[-r*.7,-r*.62],[-r*.33,-r*.3],[0,-r*.75],[r*.33,-r*.3],[r*.7,-r*.62],[r*.6,0]],'#ffc62e'); disc(c,0,-r*.17,r*.1,'#c22a35'); disc(c,-r*.35,-r*.14,r*.07,'#2c86d8'); disc(c,r*.35,-r*.14,r*.07,'#2c86d8'); } },
  scarf:   { n:'Szalik', at:[0,.8], top:1, draw:(c, r) => { rr(c,r*.22,0,r*.36,r*.98,r*.08,'#a3212e'); rr(c,r*.22,r*.62,r*.36,r*.12,0,'#fff'); rr(c,-r*.8,-r*.18,r*1.6,r*.38,r*.18,'#d8323f'); for (const x of [-.5,-.1,.3]) line(c,[[x*r,-r*.14],[x*r+r*.08,r*.16]],'#fff',r*.09); } },
  buttons: { n:'Guziki', at:[0,0], draw:(c, r) => { for (const i of [-1,0,1]) disc(c,0,i*r*.36,r*.085,coal); } },
  arms:    { n:'Ręce', at:[0,-.15], top:1, draw:(c, r) => { for (const s of [-1,1]) { line(c,[[s*r*.82,0],[s*r*1.35,-r*.32],[s*r*1.85,-r*.75]],'#6b3d22',r*.1); line(c,[[s*r*1.5,-r*.45],[s*r*1.9,-r*.4]],'#6b3d22',r*.07); line(c,[[s*r*1.6,-r*.54],[s*r*1.56,-r*.9]],'#6b3d22',r*.07); } } },
  glasses: { n:'Okulary', at:[0,-.18], draw:(c, r) => { for (const s of [-1,1]) { rr(c,s*r*.36-r*.29,-r*.17,r*.58,r*.38,r*.14,'#1f2b4a'); poly(c,[[s*r*.36-r*.16,r*.1],[s*r*.36,-r*.1],[s*r*.36+r*.08,-r*.1],[s*r*.36-r*.06,r*.1]],'#5b86c9'); } line(c,[[-r*.1,-r*.06],[r*.1,-r*.06]],'#1f2b4a',r*.08); } },
  stache:  { n:'Wąsy', at:[0,.24], draw:(c, r) => { for (const s of [-1,1]) { c.beginPath(); c.moveTo(0,-r*.06); c.quadraticCurveTo(s*r*.3,-r*.16,s*r*.6,r*.02); c.quadraticCurveTo(s*r*.7,0,s*r*.7,-r*.12); c.quadraticCurveTo(s*r*.75,r*.2,s*r*.4,r*.17); c.quadraticCurveTo(s*r*.12,r*.15,0,r*.04); c.fillStyle = '#5a3620'; c.fill(); } } },
  broom:   { n:'Miotła', at:[1.25,0], top:1, draw:(c, r) => { line(c,[[0,r*1.2],[0,-r*.7]],'#a9673a',r*.1); poly(c,[[-r*.12,-r*.65],[r*.12,-r*.65],[r*.36,-r*1.45],[-r*.36,-r*1.45]],'#e0a53a'); rr(c,-r*.17,-r*.75,r*.34,r*.13,2,'#c22a35'); line(c,[[-r*.1,-r*.85],[-r*.18,-r*1.35]],'#b57f22',r*.04); line(c,[[r*.08,-r*.85],[r*.14,-r*1.35]],'#b57f22',r*.04); } },
};

function drawBall(c, x, y, r, a) {
  const g = c.createRadialGradient(x - r*.35, y - r*.4, r*.15, x - r*.1, y - r*.1, r*1.12);
  g.addColorStop(0, P.L); g.addColorStop(.6, P.L); g.addColorStop(1, P.S);
  disc(c, x, y, r, g);
  c.save(); c.translate(x, y); c.rotate(a); c.globalAlpha *= .55; c.strokeStyle = P.S; c.lineWidth = Math.max(1.5, r*.05); c.lineCap = 'round';
  for (const [q, s, l] of [[.72,.4,.7],[.45,2.4,.8],[.74,3.5,.55],[.25,5,1]]) { c.beginPath(); c.arc(0, 0, r*q, s, s + l); c.stroke(); }
  c.restore();
}

// --- tło -------------------------------------------------------------------
function paintSky(c, W, H, hor) {
  const g = c.createLinearGradient(0, 0, 0, hor); P.sky.forEach((s, i) => g.addColorStop(i/2, s)); c.fillStyle = g; c.fillRect(0, 0, W, H);
  const rnd = seeded(77);
  if (P === SKY.night) {
    for (let i = 0; i < 130; i++) { c.globalAlpha = .3 + rnd()*.7; disc(c, rnd()*W, rnd()*hor*.75, .6 + rnd()*1.3, '#fff'); }
    c.globalAlpha = 1;
    for (let k = 0; k < 2; k++) for (let x = 0; x < W; x += 5) { // zorza
      const y = hor*(.36 + k*.12) + Math.sin(x/W*7 + k*2)*hor*.07 + Math.sin(x/W*17)*hor*.02, h = hor*(.24 + .07*Math.sin(x/37));
      const q = c.createLinearGradient(0, y - h, 0, y); q.addColorStop(0, 'rgba(80,240,190,0)'); q.addColorStop(1, k ? 'rgba(90,220,230,.2)' : 'rgba(90,255,190,.26)'); c.fillStyle = q; c.fillRect(x, y - h, 5, h);
    }
  }
  const ox = W*(P === SKY.dusk ? .6 : .66), oy = hor*(P === SKY.dusk ? .62 : .24), or = Math.min(W, H)*.055 + 10;
  const halo = c.createRadialGradient(ox, oy, or*.9, ox, oy, or*4.5); halo.addColorStop(0, P.orb + '88'); halo.addColorStop(.35, P.orb + '33'); halo.addColorStop(1, P.orb + '00'); disc(c, ox, oy, or*4.5, halo); disc(c, ox, oy, or, P.orb);
  if (P === SKY.night) { c.globalAlpha = .3; disc(c, ox - or*.3, oy - or*.2, or*.2, '#8fa9d6'); disc(c, ox + or*.3, oy + or*.3, or*.27, '#8fa9d6'); c.globalAlpha = 1; }
  if (P !== SKY.night) for (let i = 0; i < 5; i++) { const x = rnd()*W, y = hor*(.12 + rnd()*.4), s = 16 + rnd()*22; c.globalAlpha = .75; c.fillStyle = P === SKY.day ? '#fff' : '#ffc1b0'; c.beginPath(); c.arc(x, y, s, Math.PI, 0); c.arc(x + s*1.3, y, s*.7, Math.PI, 0); c.arc(x - s*1.2, y, s*.6, Math.PI, 0); c.fill(); c.globalAlpha = 1; }
}
// warstwa n: 0 góry, 1 daleki las, 2 wzgórze z chatkami; b = linia gruntu
function paintLayer(c, n, W, b) {
  const rnd = seeded(11 + n*31);
  if (n === 0) for (let x = -80, i = 0; x < W + 200; x += 130 + rnd()*110, i++) {
    const h = b*(.52 + rnd()*.38), w = h*(.95 + rnd()*.3), y = b - h;
    poly(c, [[x - w, b], [x - w*.42, y + h*.47], [x - w*.3, y + h*.4], [x, y], [x + w*.34, y + h*.36], [x + w*.44, y + h*.52], [x + w, b]], P.peakS);
    poly(c, [[x - w, b], [x - w*.42, y + h*.47], [x - w*.3, y + h*.4], [x, y], [x + w*.05, y + h*.2], [x - w*.08, y + h*.36], [x + w*.02, y + h*.55], [x - w*.2, y + h*.72], [x - w*.15, b]], P.peakL);
  }
  const hill = (base, amp, f, col) => { c.beginPath(); c.moveTo(0, b + 60); const y = x => b - base - Math.sin(x*f + n*2)*amp - Math.sin(x*f*2.3)*amp*.35; for (let x = 0; x <= W + 10; x += 10) c.lineTo(x, y(x)); c.lineTo(W + 10, b + 60); c.fillStyle = col; c.fill(); return y; };
  if (n === 1) { const y = x => b - 78 - Math.sin(x*.005 + 2)*22; for (let x = 0; x < W; x += 15 + rnd()*20) { const h = 46 + rnd()*44; c.save(); c.translate(x, y(x) - h*.32); pineTree(c, h*.62, h, P.pineF, P.hill2); c.restore(); } hill(72, 22, .005, P.hill); }
  if (n === 2) {
    const y = hill(34, 16, .006, P.hill2), smoke = [];
    for (let x = 330; x < W; x += 760) { // chatki
      c.save(); c.translate(x, y(x) - 22); rr(c, -36, -18, 72, 46, 2, '#7a4524'); for (let i = 0; i < 4; i++) line(c, [[-34, -8 + i*10], [34, -8 + i*10]], '#5f3419', 1.5);
      rr(c, 18, -58, 13, 30, 1, '#8f4437'); rr(c, 16, -62, 17, 6, 3, P.L); poly(c, [[-50, -14], [0, -52], [50, -14]], P.S); poly(c, [[-50, -14], [0, -56], [14, -45], [-24, -14]], P.L);
      rr(c, -24, -6, 18, 16, 2, P.glow ? '#ffd873' : '#bfe4fb'); rr(c, 6, -6, 15, 34, 2, '#4a2812'); c.restore(); smoke.push([x + 24, y(x) - 86]);
    }
    for (let x = 20; x < W; x += 48 + rnd()*95) { const h = 76 + rnd()*74; if ((x - 330 + 7600) % 760 < 75 || (x - 330 + 7600) % 760 > 685) continue; c.save(); c.translate(x, y(x) - h*.4 + 6); pineTree(c, h*.64, h, P.pine, P.L); c.restore(); }
    return smoke;
  }
}
