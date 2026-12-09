// Teste de toque (5.5): iPhone 8 Plus (736x414) e tela menor (568x320),
// touch emulado de verdade via CDP (Input.dispatchTouchEvent):
//  - painel do lobby rola arrastando o dedo e o toque não atravessa
//    pros botões atrás (backdrop bloqueia);
//  - digitar num input foca, escreve e não ativa nada atrás;
//  - menu do dono rola até o fim arrastando;
//  - arrastar a tela gira a câmera (camYaw muda de forma mensurável),
//    inclusive começando sobre a HUD decorativa;
//  - joystick + câmera ao mesmo tempo (dois dedos) funcionam juntos.
// Uso: node tests/touch-sim.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const GAME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const req = createRequire(process.env.HOME + '/workspace/.ilha-e2e/package.json');
const { chromium } = req('playwright-core');

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((req2, res) => {
  const u = decodeURIComponent(req2.url.split('?')[0]);
  const f = path.join(GAME, u === '/' ? 'index.html' : u);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'text/plain' });
  fs.createReadStream(f).pipe(res);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const exe = process.env.HOME + '/.cache/ms-playwright/chromium-1200/chrome-linux64/chrome';
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--use-gl=swiftshader'] });

let fails = 0;
const ok = (cond, label, extra = '') => {
  console.log(`${cond ? '✅' : '❌'} ${label}${extra ? ' — ' + extra : ''}`);
  if (!cond) fails++;
};

const VIEWPORTS = process.env.TOUCH_VIEWPORTS
  ? process.env.TOUCH_VIEWPORTS.split(',').map(v => v.split('x').map(Number))
  : [[736,414],[568,320]];
for (const [w, h] of VIEWPORTS) {
  const tag = `${w}x${h}`;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  // Headless swiftshader renderizando a 60fps come a CPU e atrasa o
  // próprio teste minutos; limita o RAF a ~11fps (o jogo usa dt).
  await page.addInitScript(() => {
    const st = document.createElement('style');
    st.textContent = '*{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}';
    document.addEventListener('DOMContentLoaded', () => document.head.appendChild(st));
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => setTimeout(() => raf(cb), 90);
  });
  await page.route('**cdn.jsdelivr.net**', r => r.fulfill({ path: process.env.HOME + '/workspace/.ilha-e2e/three.module.js', contentType: 'text/javascript' }));
  await page.route('**onrender.com**', r => r.abort()); // sem servidor no teste
  await page.goto(`http://127.0.0.1:${srv.address().port}/`, { waitUntil: 'commit', timeout: 30000 }).catch(() => {});
  await page.waitForFunction(() => window.ILHA && window.ILHA.online, null, { timeout: 90000 });
  await page.evaluate(() => window.ILHA.renderer?.setPixelRatio(0.2)); // swiftshader leve
  await page.waitForTimeout(600);
  const cdp = await ctx.newCDPSession(page);
  const touch = async (type, points) => {
    await cdp.send('Input.dispatchTouchEvent', {
      type, touchPoints: points.map((p, i) => ({ x: p[0], y: p[1], id: p[2] ?? i })),
    });
  };
  const swipe = async (x, y0, y1, steps = 12) => {
    await touch('touchStart', [[x, y0, 1]]);
    for (let i = 1; i <= steps; i++) {
      await touch('touchMove', [[x, y0 + (y1 - y0) * i / steps, 1]]);
      await page.waitForTimeout(16);
    }
    await touch('touchEnd', []);
    await page.waitForTimeout(250);
  };
  const center = (sel) => page.evaluate((s) => {
    const r = document.querySelector(s).getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }, sel);

  // --- painel Online: abre, backdrop bloqueia atrás, rola e digita ---
  await page.evaluate(() => document.querySelector('[data-panel="online"]')?.click());
  await page.waitForTimeout(400);
  const panelInfo = await page.evaluate(() => {
    const p = document.getElementById('lobby-panel');
    const play = document.getElementById('btn-play').getBoundingClientRect();
    const behind = document.elementFromPoint(play.left + play.width / 2, play.top + play.height / 2);
    return {
      open: p.classList.contains('open'),
      touchAction: getComputedStyle(p).touchAction,
      bodyTouchAction: getComputedStyle(document.body).touchAction,
      behindId: behind?.closest?.('#lobby-panel') ? 'lobby-panel' : (behind?.id || behind?.tagName),
      scrollable: p.scrollHeight > p.clientHeight + 20,
    };
  });
  ok(panelInfo.open && panelInfo.touchAction === 'pan-y' && panelInfo.bodyTouchAction !== 'none',
    `${tag} painel pan-y sem body travando`, JSON.stringify(panelInfo));
  ok(panelInfo.behindId === 'panel-backdrop' || panelInfo.behindId === 'lobby-panel',
    `${tag} toque atrás do painel bloqueado`, 'elementFromPoint=' + panelInfo.behindId);

  const [px, py] = await center('#lobby-panel');
  await swipe(px, Math.min(py + 80, h - 30), Math.max(py - 110, 30));
  const scrolled = await page.evaluate(() => document.getElementById('lobby-panel').scrollTop);
  ok(!panelInfo.scrollable || scrolled > 10, `${tag} painel do lobby rola com o dedo`, 'scrollTop=' + Math.round(scrolled));
  await page.evaluate(() => { document.getElementById('lobby-panel').scrollTop = 0; });
  await page.waitForTimeout(150);

  // digitar: toca no input, escreve, nada atrás ativa
  await page.evaluate(() => document.getElementById('online-name')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(250);
  const [ix, iy] = await center('#online-name');
  await touch('touchStart', [[ix, iy, 1]]); await page.waitForTimeout(80); await touch('touchEnd', []);
  await page.waitForTimeout(250);
  await page.keyboard.type('gamerzim teste');
  const typed = await page.evaluate(() => ({
    value: document.getElementById('online-name').value,
    focused: document.activeElement?.id,
    font: parseFloat(getComputedStyle(document.getElementById('online-name')).fontSize),
    state: window.ILHA.state,
    panelOpen: document.getElementById('lobby-panel').classList.contains('open'),
  }));
  ok(typed.value === 'gamerzim teste' && typed.focused === 'online-name' && typed.font >= 16
    && typed.state === 'menu' && typed.panelOpen,
    `${tag} digitar foca/escreve sem clicar atrás`, JSON.stringify(typed));
  await page.evaluate(() => document.getElementById('panel-close')?.click());
  await page.waitForTimeout(250);

  // --- menu do dono: rola até o fim arrastando ---
  await page.evaluate(() => {
    window.ILHA.adminPanel.onAuth({ code: 'IL-DONO01', name: 'dono', guest: false }, { isOwner: true, hasOwner: true });
    window.ILHA.adminPanel.isAdmin = true;
    document.getElementById('admin-btn')?.click();
    window.ILHA.adminPanel.refresh();
  });
  await page.waitForTimeout(500);
  const admin0 = await page.evaluate(() => {
    const p = document.getElementById('admin-panel');
    return { open: !p.classList.contains('hidden'), max: p.scrollHeight - p.clientHeight, ta: getComputedStyle(p).touchAction };
  });
  ok(admin0.open && admin0.ta === 'pan-y' && admin0.max > 100, `${tag} admin aberto rolável`, JSON.stringify(admin0));
  const [ax, ay] = await page.evaluate(() => {
    const r = document.getElementById('admin-panel').getBoundingClientRect();
    return [r.left + 7, r.top + r.height / 2]; // margem do painel, sem botão
  });
  for (let i = 0; i < 8; i++) {
    await swipe(ax, h - 14, 14, 5);
    const done = await page.evaluate(() => {
      const p = document.getElementById('admin-panel');
      return p.scrollTop > (p.scrollHeight - p.clientHeight) * 0.9;
    });
    console.log('  admin swipe', i, await page.evaluate(() => Math.round(document.getElementById('admin-panel').scrollTop)));
    if (done) break;
  }
  const adminScroll = await page.evaluate(() => {
    const p = document.getElementById('admin-panel');
    return { top: p.scrollTop, max: p.scrollHeight - p.clientHeight };
  });
  ok(adminScroll.top > adminScroll.max * 0.85, `${tag} admin rola até o fim`,
    `scrollTop=${Math.round(adminScroll.top)}/${Math.round(adminScroll.max)}`);
  // toque fora fecha (backdrop), sem clicar atrás
  await touch('touchStart', [[14, h / 2, 1]]); await page.waitForTimeout(80); await touch('touchEnd', []);
  await page.waitForTimeout(300);
  const adminClosed = await page.evaluate(() => document.getElementById('admin-panel').classList.contains('hidden')
    && window.ILHA.state === 'menu');
  ok(adminClosed, `${tag} tocar fora fecha o admin sem ativar atrás`);

  // --- partida: câmera arrastando + joystick simultâneo ---
  await page.evaluate(() => window.ILHA.start());
  await page.waitForFunction(() => window.ILHA.state === 'playing', null, { timeout: 90000 });
  await page.evaluate(() => {
    const p = window.ILHA.player;
    p.dropState = 'landed'; p.pos.set(0, 0, 0); p.hp = 100; p.alive = true;
    document.getElementById('btn-drop')?.classList.add('hidden'); // como após pular
  });
  await page.waitForTimeout(500);
  const yaw0 = await page.evaluate(() => window.ILHA.camYaw);
  // arrasto começando sobre a HUD decorativa (canto da vida) também gira
  await touch('touchStart', [[w * 0.5, h * 0.45, 1]]);
  for (let i = 1; i <= 10; i++) {
    await touch('touchMove', [[w * 0.5 + i * 14, h * 0.45, 1]]);
    await page.waitForTimeout(16);
  }
  await touch('touchEnd', []);
  await page.waitForTimeout(400);
  const yaw1 = await page.evaluate(() => window.ILHA.camYaw);
  ok(Math.abs(yaw1 - yaw0) > 0.35, `${tag} arrastar gira a câmera`, `Δyaw=${(yaw1 - yaw0).toFixed(2)}`);

  // dois dedos: joystick pra frente + câmera girando ao mesmo tempo
  const [jx, jy] = await center('#joystick');
  const yaw2 = await page.evaluate(() => window.ILHA.camYaw);
  await touch('touchStart', [[jx, jy, 1], [w * 0.55, h * 0.4, 2]]);
  for (let i = 1; i <= 10; i++) {
    await touch('touchMove', [[jx, jy - i * 4, 1], [w * 0.55 + i * 12, h * 0.4, 2]]);
    await page.waitForTimeout(20);
  }
  const multi = await page.evaluate(() => ({
    joyY: window.ILHA.input.joyY, yaw: window.ILHA.camYaw,
    roles: [...window.ILHA.input.pointers.values()].map(p => p.role).sort(),
  }));
  await touch('touchEnd', []);
  await page.waitForTimeout(250);
  ok(multi.joyY > 0.3 && Math.abs(multi.yaw - yaw2) > 0.25 && multi.roles.includes('joystick') && multi.roles.includes('look'),
    `${tag} joystick + câmera simultâneos`, JSON.stringify({ joyY: +multi.joyY.toFixed(2), dyaw: +(multi.yaw - yaw2).toFixed(2), roles: multi.roles }));

  // segurar atirar e arrastar continua mirando (não pode quebrar)
  const [fx, fy] = await center('#btn-fire');
  const yaw3 = await page.evaluate(() => window.ILHA.camYaw);
  await touch('touchStart', [[fx, fy, 1]]);
  for (let i = 1; i <= 8; i++) {
    await touch('touchMove', [[fx - i * 10, fy, 1]]);
    await page.waitForTimeout(20);
  }
  const fire = await page.evaluate(() => ({ firing: window.ILHA.firing, yaw: window.ILHA.camYaw }));
  await touch('touchEnd', []);
  ok(fire.firing && Math.abs(fire.yaw - yaw3) > 0.15,
    `${tag} segurar atirar + arrastar mira`, JSON.stringify({ firing: fire.firing, dyaw: +(fire.yaw - yaw3).toFixed(2) }));

  ok(errors.length === 0, `${tag} sem erros de página`, errors.join(' | '));
  await ctx.close();
}
await browser.close(); srv.close();
console.log(fails === 0 ? 'TOUCH OK: tudo passou' : `TOUCH COM ${fails} falha(s)`);
process.exit(fails ? 1 : 0);
