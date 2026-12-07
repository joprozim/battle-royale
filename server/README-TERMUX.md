# 🏝️ Ilha Laranja 3.0 — servidor no celular (Termux)

Este é o servidor multiplayer do Ilha Laranja: um programa Node.js com
WebSocket que roda **no seu celular**, pelo Termux. Ele cuida das contas,
amigos, salas, matchmaking com bots e do relay da partida (posição, tiros,
dano, mortes, loot...). A única dependência é o pacote `ws`.

- Porta padrão: **8080** (dá pra trocar com `PORT=9090 npm start`)
- Contas, amigos e estatísticas ficam em `server/data.json` (neste aparelho)
- PIN é guardado só como hash (scrypt + salt) e o token de sessão só como
  hash — mesmo se alguém pegar o `data.json`, não vê PIN nem token. Mesmo
  assim, **não compartilhe o `data.json`**.

## 1. Instalar e rodar (primeira vez)

Abra o Termux e rode, um comando de cada vez:

```bash
pkg update
pkg install nodejs git
git clone https://github.com/joprozim/battle-royale
cd battle-royale/server
npm install
npm start
```

O `npm install` demora um pouco na primeira vez (baixa o pacote `ws`).
Quando subir, o servidor mostra os endereços, mais ou menos assim:

```
🏝️  Ilha Laranja 3.0 — servidor no ar!
   Neste aparelho:  ws://localhost:8080
   Na mesma Wi-Fi:  ws://192.168.1.50:8080
   Teste no navegador: http://localhost:8080/
```

Para **parar** o servidor: `Ctrl+C` no Termux.

Para rodar de novo depois (sem reinstalar):

```bash
cd battle-royale/server
npm start
```

Para **atualizar** quando sair versão nova:

```bash
cd battle-royale
git pull
cd server
npm install
npm start
```

## 2. Jogar na mesma Wi-Fi (em casa)

1. Deixe o servidor rodando no Termux (celular conectado na Wi-Fi de casa).
2. No jogo, o endereço do servidor é o que aparece em **"Na mesma Wi-Fi"**,
   por exemplo `ws://192.168.1.50:8080` (o número muda conforme a sua rede;
   use o que o servidor mostrar ao subir).
3. Todo mundo precisa estar **na mesma Wi-Fi**. Se o IP mudar (roteador
   reiniciou, celular reconectou), confira o endereço novo no log do servidor
   ao reiniciar — ou rode `ip addr show wlan0` em outra sessão do Termux e
   procure o endereço `inet 192.168...`.

Teste rápido: abra `http://192.168.1.50:8080/` (com o seu IP) no navegador de
outro aparelho da mesma Wi-Fi. Se responder um JSON tipo
`{"ok":true,"game":"ilha-laranja","rooms":0,"players":0}`, o servidor está
acessível.

## 3. Jogar pela internet (amigos fora de casa) — túnel cloudflared

Para amigos em outra rede entrarem, use um túnel gratuito do Cloudflare, que
expõe o servidor com endereço seguro (`https`/`wss`) sem abrir porta no
roteador:

1. Com o servidor já rodando, abra **outra sessão** do Termux (arraste da
   esquerda ou use o botão de nova sessão) e instale o cloudflared, se ainda
   não tiver:

   ```bash
   pkg install cloudflared
   ```

2. Rode o túnel apontando pro servidor local:

   ```bash
   cloudflared tunnel --url http://localhost:8080
   ```

3. O cloudflared mostra um endereço tipo
   `https://alguma-coisa-aleatoria.trycloudflare.com`.
   No jogo, o endereço do servidor é esse mesmo endereço trocando `https`
   por **`wss`** (sem porta no final):

   ```
   wss://alguma-coisa-aleatoria.trycloudflare.com
   ```

Observações do túnel:

- O endereço **muda toda vez** que o túnel reinicia — mande o endereço novo
  pros amigos quando isso acontecer.
- Quem tiver o endereço consegue tentar conectar no seu servidor. É um
  servidor de brincadeira entre amigos; use PIN na sua conta mesmo assim.
- O túnel só funciona enquanto o cloudflared **e** o servidor estiverem
  rodando no Termux.

> ⚠️ **GitHub Pages + `ws://` não funciona.** O jogo publicado no GitHub
> Pages abre em `https://`, e o navegador **bloqueia** conexão `ws://`
> comum (sem o "s") a partir de página segura — é a regra de "conteúdo
> misto". Por isso, jogando pelo site do GitHub Pages, o endereço do
> servidor precisa ser **`wss://...`** (o do túnel cloudflared). O endereço
> `ws://192.168...:8080` da Wi-Fi local só funciona se o jogo também estiver
> aberto por `http://` (por exemplo, servido na rede local).

## 4. Manter o servidor vivo no celular

- **Não feche o Termux** nem deslize o app pra fora dos recentes enquanto
  estiver jogando — o Android pode matar o processo.
- **Desative a otimização de bateria** do Termux (Configurações → Apps →
  Termux → Bateria → Sem restrições), senão o Android pode pausar o servidor
  com a tela apagada.
- Deixe o celular **carregando** e com a **Wi-Fi ligada** durante a partida.
  Servidor + túnel consomem bateria e dados se cair pro 4G/5G.
- Se o Android matar o Termux mesmo assim, é só abrir de novo e rodar
  `cd battle-royale/server && npm start` (as contas continuam no
  `data.json`). Quem estava na partida reconecta com o token se voltar em
  até 60 segundos com o servidor de volta.

## 5. Problemas comuns

| Problema | O que conferir |
| --- | --- |
| Amigo não conecta no `ws://192.168...` | Mesma Wi-Fi? IP certo (o do log do servidor)? Alguns roteadores têm "isolamento de clientes/AP isolation" ligado, que bloqueia aparelho falar com aparelho na mesma Wi-Fi. |
| Jogo no GitHub Pages não conecta | É o bloqueio de `ws://` em página `https://`. Use o túnel e o endereço `wss://...`. |
| Túnel caiu / endereço parou | Rode `cloudflared tunnel --url http://localhost:8080` de novo e mande o endereço novo. |
| `npm install` falhou | Rode `pkg update` e tente de novo; confira a internet do celular. |
| Porta ocupada (`EADDRINUSE`) | Já tem um servidor rodando (outra sessão do Termux) ou troque a porta: `PORT=9090 npm start` (e ajuste o túnel/cliente). |
| Esqueceu o PIN da conta | Não tem recuperação: crie outra conta com outro nome. O PIN não fica guardado em texto, então nem o servidor sabe qual era. |

## 6. Teste de integração (opcional)

Pra conferir se o servidor está saudável depois de atualizar:

```bash
cd battle-royale/server
npm test
```

Ele sobe o servidor numa porta temporária com um `data.json` descartável,
simula 3 clientes (registrar, login, amigo, fila, partida, relays,
reconexão) e mostra quantas verificações passaram. Não mexe nas suas contas
de verdade.
