# Servidor do Ilha Laranja no Render (grátis)

Este guia coloca o servidor online na internet sem precisar deixar o celular
ligado no Termux. O jogo continua no GitHub Pages; o Render roda só o servidor
que fica na pasta `server/`.

## Passo a passo

1. Entre em [render.com](https://render.com) e crie uma conta gratuita.
   Se der, entre com a mesma conta do GitHub.
2. No painel do Render, clique em **New +** e depois em **Blueprint**.
3. Conecte o GitHub, se o Render pedir, e selecione o repositório
   **`joprozim/battle-royale`**.
4. Confira se o serviço aparece como **`ilha-laranja-server`**, plano
   **Free**, e clique em **Apply** / **Deploy Blueprint**.
5. Espere o deploy terminar e ficar verde (**Live**). Pode demorar alguns
   minutos na primeira vez.
6. Abra o serviço e copie o endereço que o Render mostrar, parecido com:

   ```text
   https://ilha-laranja-server.onrender.com
   ```

   O nome pode mudar se esse endereço já estiver ocupado; use exatamente o
   endereço mostrado na sua conta.
7. Abra o Ilha Laranja, toque em **ONLINE** e cole o endereço no campo
   **Endereço do servidor**. Pode colar do jeito que o Render mostra
   (`https://...onrender.com`) ou trocar o começo para `wss://`:

   ```text
   wss://ilha-laranja-server.onrender.com
   ```

8. Toque em **Conectar**. Depois de conectar uma vez, o jogo guarda o
   endereço naquele aparelho. Para convidar amigos, use o link/código da sala
   dentro do jogo.

## Avisos honestos do plano grátis

- **Ele dorme:** depois de cerca de **15 minutos sem uso**, o servidor
  gratuito desliga para economizar. Na próxima conexão ele acorda sozinho,
  mas pode demorar **cerca de 1 minuto**. O jogo espera mais tempo para
  endereços do Render; se mesmo assim falhar, espere um pouco e toque em
  **Conectar** de novo.
- **750 horas grátis por mês:** é o limite mensal do plano gratuito. Para
  jogar com amigos, normalmente sobra. Se o limite acabar, o serviço pausa
  até o mês seguinte.
- **Save seguro (5.1):** o save principal (moedas, skins, passe, missões,
  estatísticas, Natal) fica **no celular do jogador**, como antes. O
  servidor guarda só uma **cópia/backup** e valida compras/recompensas
  quando está conectado (anti-abuso leve, com tetos). Ao entrar, os dois
  saves são **mesclados pegando o maior/melhor de cada um — nada é
  apagado nem reduzido**. Se o disco temporário do Render resetar e a
  conta sumir, **crie/entre na conta de novo com o mesmo nome**: o save
  do aparelho restaura tudo no servidor automaticamente. Sem servidor,
  compra e recompensa valem no aparelho do mesmo jeito.
- **Atualização automática:** quando uma nova versão do servidor for enviada
  para a branch `main` do GitHub, o Render tenta atualizar sozinho. Durante
  a atualização, quem estiver online pode cair da sala.

## Se der problema

| Problema | O que fazer |
|---|---|
| Primeira conexão demora ou falha | É o servidor acordando. Espere ~1 minuto e conecte de novo. |
| Render mostra erro no deploy | Abra **Logs** no serviço e veja a última mensagem vermelha. Confira se o repositório escolhido é `battle-royale` e se o plano é **Free**. |
| Jogo diz endereço inválido | Cole só o endereço, sem espaços. Exemplo: `wss://ilha-laranja-server.onrender.com` |
| Conta/amigo sumiu | Pode ter sido o disco temporário resetando. Crie/entre na conta de novo e adicione o amigo pelo código. |
| Quer voltar ao Termux | Ainda funciona: veja `README-TERMUX.md` nesta mesma pasta. |

## Menu do dono (5.2) e código do dono

- Cada conta tem um **ID único `IL-XXXXXX`** (aparece no lobby e no painel
  Online). Amigo dá pra adicionar **pelo ID ou pelo nome** do personagem.
- O **menu do dono** é o quadradinho 👑 (lobby e partida). Ele só funciona
  com o **código do dono**, que o dono define na primeira vez: entrar numa
  conta (não convidado) → tocar no 👑 → inventar um código forte →
  **Definir código (1ª vez)**. Nas próximas vezes é **Entrar como dono**.
- O servidor guarda só o **hash** do código (nunca o texto puro, nunca no
  código do jogo) e recusa qualquer comando admin sem ele.
- **Atenção:** quem definir o código primeiro vira o dono. Defina logo
  depois de publicar — e de novo se o disco temporário do Render resetar
  (nesse caso contas e dono somem; o save do celular restaura o progresso
  ao recriar a conta com o mesmo nome, e o código do dono é redefinido).
- Limites honestos: convidado banido pode voltar com outro código de
  convidado (banimento forte é em conta); online, quem simula bots/zona é
  o host, então comandos de partida do dono valem pra todos quando ele é
  o host (solo sempre vale).
