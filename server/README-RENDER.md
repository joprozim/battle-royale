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
- **Contas e save podem resetar:** o disco gratuito é temporário. Desde a
  5.0 o save da conta (moedas, skins, passe, missões, estatísticas, Natal)
  fica **no servidor** e é validado lá (anti-hack) — mas ele mora num
  arquivo (`data.json`) que pode ser apagado quando o serviço reiniciar,
  dormir por muito tempo ou receber uma atualização. Mitigação: o jogo
  guarda uma cópia local; se a conta sumir, **crie a conta de novo com o
  mesmo nome** e o save do aparelho migra de volta pro servidor (com
  tetos anti-abuso). Convidado continua salvando só no aparelho.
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
