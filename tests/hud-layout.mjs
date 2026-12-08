// Teste de layout responsivo (3.5.1): abre o jogo local numa matriz de
// viewports PEQUENOS (touch emulado) e detecta programaticamente:
//  - elementos visíveis clicáveis/texto se sobrepondo (interseção > tolerância)
//  - elementos fora da viewport
//  - centro da tela ocupado por botão durante a partida
// Uso: node tests/hud-layout.mjs [--shots]   (playwright-core em
// ~/workspace/.ilha-e2e/node_modules ou NODE_PATH). Sai com código 1 se
// achar qualquer problema.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const GAME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.argv.includes('--shots');
const SHOT_DIR = process.env.HOME + '/workspace/.ilha-e2e/shots';
let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch { ({ chromium } = await import(process.env.HOME + '/workspace/.ilha-e2e/node_modules/playwright-core/lib/server/registry/index.js').catch(() => ({}))); }
if (!chromium) {
  const { createRequire } = await import('node:module');
  const req = createRequire(process.env.HOME + '/workspace/.ilha-e2e/package.json');
  ({ chromium } = req('playwright-core'));
}

const VIEWPORTS = (process.env.LAYOUT_VIEWPORTS
  ? process.env.LAYOUT_VIEWPORTS.split(',').map(v => v.split('x').map(Number))
  : [[844, 390], [844, 330], [740, 360], [736, 414], [667, 375], [667, 320], [568, 320],
     [414, 736], [390, 844], [360, 640], [320, 568]]); // 5.2 + iPhone 8 Plus
const PANELS = ['shop', 'pass', 'missoes', 'natal', 'online'];

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  const f = path.join(GAME, u === '/' ? 'index.html' : u);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'text/plain' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader'] });
const errors = [];

// Coleta caixas de elementos "de interface" visíveis e procura interseções.
// Ancestrais/descendentes não contam (botão dentro do card é normal).
// Elementos dentro de área rolável só contam se estiverem dentro da parte
// visível do contêiner rolável (o resto está cortado, não sobreposto).
const CHECK = () => {
  const SEL = 'button, input, select, a, .tbtn, .currency, #profile-card, #mode-card, #lobby-version, #lobby-title, #alive-box, #zone-box, #present-box, #minimap, #bottom-left, #bottom-right, #joystick, #toast, #drop-box, #boss-bar';
  // 5.2: painel modal aberto (admin/inventário) cobre o fundo de propósito;
  // só os elementos dele contam (o resto está atrás do modal).
  const modal = !document.getElementById('admin-panel')?.classList.contains('hidden')
    ? document.getElementById('admin-panel')
    : !document.getElementById('big-map')?.classList.contains('hidden')
      ? document.getElementById('big-map')
      : !document.getElementById('inventory-panel')?.classList.contains('hidden')
        ? document.getElementById('inventory-panel') : null;
  const els = [...document.querySelectorAll(SEL)].filter(el => {
    if (modal && !modal.contains(el)) return false;
    if (el.closest('.hidden')) return false;
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const cs = getComputedStyle(n);
      if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    }
    const r = el.getBoundingClientRect();
    return r.width >= 8 && r.height >= 8;
  });
  const name = el => el.id ? '#' + el.id
    : (el.dataset?.panel ? `[data-panel=${el.dataset.panel}]`
    : (el.className && typeof el.className === 'string' ? '.' + el.className.split(' ')[0] : el.tagName))
    + (el.textContent?.trim() ? ` "${el.textContent.trim().slice(0, 18)}"` : '');
  // recorta a caixa pela área visível de ancestrais roláveis/com overflow
  const clip = el => {
    let r = el.getBoundingClientRect();
    let box = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (/(auto|scroll|hidden)/.test(cs.overflowY + cs.overflowX)) {
        const pr = p.getBoundingClientRect();
        box = { left: Math.max(box.left, pr.left), top: Math.max(box.top, pr.top),
                right: Math.min(box.right, pr.right), bottom: Math.min(box.bottom, pr.bottom) };
      }
    }
    return box;
  };
  const items = els.map(el => ({ el, n: name(el), b: clip(el), raw: el.getBoundingClientRect() }))
    .filter(i => i.b.right - i.b.left >= 8 && i.b.bottom - i.b.top >= 8);
  const overlaps = [], outside = [];
  for (const i of items) {
    // fora da tela: só para elementos fixos/absolutos de topo (não roláveis)
    const pos = getComputedStyle(i.el).position;
    if ((pos === 'fixed' || pos === 'absolute') &&
        (i.raw.left < -2 || i.raw.top < -2 || i.raw.right > innerWidth + 2 || i.raw.bottom > innerHeight + 2))
      outside.push(`${i.n} [${Math.round(i.raw.left)},${Math.round(i.raw.top)} ${Math.round(i.raw.width)}x${Math.round(i.raw.height)}]`);
  }
  for (let a = 0; a < items.length; a++) for (let b = a + 1; b < items.length; b++) {
    const A = items[a], B = items[b];
    if (A.el.contains(B.el) || B.el.contains(A.el)) continue;
    const w = Math.min(A.b.right, B.b.right) - Math.max(A.b.left, B.b.left);
    const h = Math.min(A.b.bottom, B.b.bottom) - Math.max(A.b.top, B.b.top);
    if (w > 4 && h > 4) overlaps.push(`${A.n} × ${B.n} (${Math.round(w)}x${Math.round(h)}px)`);
  }
  // centro livre na partida: nenhum botão cobrindo o miolo (mira)
  const cx = innerWidth / 2, cy = innerHeight / 2, R = Math.min(innerWidth, innerHeight) * 0.16;
  const center = items.filter(i => i.el.id !== 'btn-drop' && i.el.matches('button,.tbtn') && // PULAR é central de propósito (fase do avião)
    i.b.left < cx + R && i.b.right > cx - R && i.b.top < cy + R && i.b.bottom > cy - R)
    .map(i => i.n);
  return { overlaps, outside, center, count: items.length };
};

let totalProblems = 0;
for (const [w, h] of VIEWPORTS) {
  const tag = `${w}x${h}`;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  page.on('pageerror', e => errors.push(tag + ' ' + e));
  await page.route('**cdn.jsdelivr.net**', r => r.fulfill({ path: process.env.HOME + '/workspace/.ilha-e2e/three.module.js', contentType: 'text/javascript' }));
  await page.goto(`http://127.0.0.1:${srv.address().port}/`, { waitUntil: 'commit', timeout: 30000 }).catch(() => {});
  await page.waitForFunction(() => window.ILHA && window.ILHA.online, null, { timeout: 90000 });
  await page.waitForTimeout(700);
  const report = async (where) => {
    const r = await page.evaluate(CHECK);
    const probs = [...r.overlaps.map(o => 'sobrepõe ' + o), ...r.outside.map(o => 'fora ' + o),
      ...(where === 'hud' ? r.center.map(c => 'centro ' + c) : [])];
    totalProblems += probs.length;
    console.log(`${tag} ${where}: ${probs.length} problema(s)${probs.length ? '\n    ' + probs.join('\n    ') : ''}`);
    return probs.length;
  };
  await report('lobby');
  if (SHOTS) await page.screenshot({ path: `${SHOT_DIR}/layout351-lobby-${tag}.png`, timeout: 60000 });
  for (const p of PANELS) {
    await page.evaluate(k => document.querySelector(`[data-panel="${k}"]`)?.click(), p);
    await page.waitForTimeout(350);
    await report('painel-' + p);
  }
  await page.evaluate(() => document.getElementById('panel-close')?.click());
  await page.evaluate(() => window.ILHA.start());
  await page.waitForFunction(() => window.ILHA.state === 'playing' && window.ILHA.alive === 100, null, { timeout: 90000 });
  await page.waitForTimeout(600);
  await report('hud');
  // 4.2: toast + barra do boss visíveis (sobrepunham botões/presentes no vídeo)
  await page.evaluate(() => {
    window.__avisos = setInterval(() => {
      const t = document.getElementById('toast');
      t.textContent = '👑 TITÃ DA ILHA está perto! Derrote pra pegar a arma de OURO!';
      t.classList.remove('hidden');
      const b = document.getElementById('boss-bar');
      document.getElementById('boss-name').textContent = '👑 TITÃ DA ILHA';
      b.classList.remove('hidden');
    }, 30);
  });
  await page.waitForTimeout(250);
  await report('hud-avisos');
  await page.evaluate(() => clearInterval(window.__avisos));
  if (SHOTS) await page.screenshot({ path: `${SHOT_DIR}/layout351-hud-${tag}.png`, timeout: 60000 });
  // 5.4: 👑 SÓ pro dono — sem login de dono, jogador normal nem vê;
  // 🚪 sair continua visível na partida.
  const inMatchBtns = await page.evaluate(() => {
    const vis = (id) => { const el = document.getElementById(id); if (!el) return false;
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      return cs.display !== 'none' && r.width >= 8 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight; };
    return { admin: vis('admin-btn'), leave: vis('btn-leave-match') };
  });
  if (inMatchBtns.admin || !inMatchBtns.leave) {
    totalProblems++;
    console.log(`${tag} hud-botoes: PROBLEMA adminVisivelSemDono=${inMatchBtns.admin} sair=${inMatchBtns.leave}`);
  } else console.log(`${tag} hud-botoes: 0 problema(s) (👑 escondido sem dono)`);
  // 5.4 dono logado (servidor confirmou isOwner): 👑 aparece na partida.
  const ownerBtn = await page.evaluate(() => {
    window.ILHA.adminPanel.onAuth({ code: 'IL-DONO01', name: 'dono', guest: false }, { isOwner: true, hasOwner: true });
    const el = document.getElementById('admin-btn');
    const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
    return cs.display !== 'none' && r.width >= 8 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight;
  });
  if (!ownerBtn) { totalProblems++; console.log(`${tag} hud-botoes-dono: PROBLEMA 👑 não apareceu pro dono`); }
  else console.log(`${tag} hud-botoes-dono: 0 problema(s)`);
  // 5.3: mapa grande abre tocando no minimapa, fecha no ✕
  await page.evaluate(() => document.getElementById('minimap')?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })));
  await page.waitForTimeout(350);
  await report('mapa-grande');
  if (SHOTS) await page.screenshot({ path: `${SHOT_DIR}/layout53-mapa-${tag}.png`, timeout: 60000 });
  await page.evaluate(() => document.getElementById('big-map-close')?.click());
  await page.waitForTimeout(200);
  // inventário na partida
  await page.evaluate(() => document.getElementById('btn-inventory')?.click());
  await page.waitForTimeout(350);
  await report('inventario');
  // 5.2: painel do dono aberto (rolável) em tela pequena
  await page.evaluate(() => {
    document.getElementById('inventory-close')?.click();
    document.getElementById('admin-btn')?.click();
  });
  await page.waitForTimeout(450);
  await report('admin');
  if (SHOTS) await page.screenshot({ path: `${SHOT_DIR}/layout52-admin-${tag}.png`, timeout: 60000 });
  await ctx.close();
}
await browser.close(); srv.close();
console.log('erros de página:', errors.length ? errors : 'nenhum');
console.log(totalProblems === 0 ? 'LAYOUT OK: 0 problemas' : `LAYOUT COM ${totalProblems} problema(s)`);
process.exit(totalProblems || errors.length ? 1 : 0);
