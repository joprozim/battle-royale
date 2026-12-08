// 5.1: desconexão à prova de Wi-Fi desligado.
// Simula o pior caso: servidor fica MUDO (não responde pong) e o socket
// morto nunca dispara onclose (close() não emite evento). O cliente tem
// que detectar pelo timeout próprio de pong e congelar (connectionLost).
// Também testa o evento 'offline' do navegador.
const listeners = {};
globalThis.document = {
  getElementById: () => null,
  querySelector: () => null,
};
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
globalThis.location = { search: '', protocol: 'https:', origin: 'https://x', pathname: '/' };
globalThis.addEventListener = (ev, fn) => { listeners[ev] = fn; };

class FakeWS {
  constructor(url) { this.url = url; this.readyState = 0; this.sent = []; FakeWS.last = this; }
  send(data) { this.sent.push(JSON.parse(data)); /* servidor mudo: nunca responde */ }
  close() { this.readyState = 3; /* SEM onclose: socket morto sem rede */ }
}
globalThis.WebSocket = FakeWS;

const { OnlineClient } = await import('../src/online.js');
let checks = 0;
const check = (cond, msg) => { checks++; if (!cond) throw new Error('FALHOU: ' + msg); console.log('  ✓ ' + msg); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let lostCalls = 0;
const client = new OnlineClient({
  getSkinId: () => 'laranja',
  onEvent() {}, onMatchStart() {},
  onConnectionLost: () => { lostCalls++; },
  onConnectionDead() {}, onReconnected() {},
});
client.heartbeatMs = 50;
client.pongTimeoutMs = 200;
const connecting = client.connect();
const ws = FakeWS.last;
ws.readyState = 1;
ws.onopen();
await connecting;
check(client.connected === true, 'conectou no servidor fake');
client.inMatch = true; // no meio da partida online
client.lastMsgAt = Date.now();
await sleep(700); // servidor mudo + onclose nunca dispara
check(client.connectionLost === true, 'silêncio do servidor detectado pelo timeout de pong (sem onclose)');
check(lostCalls === 1, 'congelamento avisado 1x (onConnectionLost)');
check(ws.sent.some((m) => m.t === 'ping'), 'cliente mandou ping no heartbeat');
client.connectionLost = false; // encerra o loop de reconexão do teste

// Evento offline do navegador: detecta na hora, sem esperar pong.
let lost2 = 0;
const c2 = new OnlineClient({
  getSkinId: () => 'laranja', onEvent() {}, onMatchStart() {},
  onConnectionLost: () => { lost2++; }, onConnectionDead() {}, onReconnected() {},
});
c2.connected = true; c2.inMatch = true; c2.ws = { readyState: 1, send() {}, close() {} };
listeners.offline();
check(c2.connectionLost === true && lost2 === 1, "evento 'offline' congela na hora");
c2.connectionLost = false;

console.log(`disconnect-sim: ${checks} verificações OK`);
process.exit(0);
