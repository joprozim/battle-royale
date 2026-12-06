# 🟧 Ilha Laranja — Battle Royale

Battle royale 3D em terceira pessoa, feito do zero para rodar direto no navegador (celular e computador). **Versão 2.0 (melhoria gigante):** **100 jogadores** (você + 99 bots) num mapa **muito maior, 1080×1080 m**, com 18 bairros e **casas que dá pra entrar** (porta, janelas, móveis e loot dentro). **Mira com zoom (ADS)** em todas as armas — luneta na sniper —, **novos veículos** (moto rápida e picape, além do buggy), granada de fumaça, mais skins e **passe de batalha de 100 níveis** por 800.000 moedas do jogo (sem dinheiro real), com skins exclusivas, emotes, títulos e cores de paraquedas/placa. Personagens de 1,90 m, armas automáticas, loja de skins e lobby 3D.

> Identidade, nome, mapa e visual próprios. Inspirado apenas nas mecânicas genéricas do gênero battle royale.

## ▶️ Jogar

- **Online:** https://joprozim.github.io/battle-royale/
- **Local:** sirva esta pasta com qualquer servidor estático e abra o `index.html`, por exemplo:
  ```bash
  python3 -m http.server 8000
  # abra http://localhost:8000
  ```
  (Abrir o arquivo direto do disco não funciona por causa dos módulos ES.)

## 🎮 Controles

**Computador**
| Tecla | Ação |
|---|---|
| WASD | Mover |
| Mouse | Mirar (clique em JOGAR captura o mouse; Esc libera) |
| Clique esquerdo (segurar) | Atirar sem parar — todas as armas são automáticas |
| Botão direito (segurar) | Mira com zoom (ADS); sniper tem luneta |
| G | Granada de fumaça |
| Shift | Correr |
| Espaço | Pular do avião / pular |
| R | Recarregar |
| Q ou 1/2 | Trocar de arma |
| F | Colocar placa de espuma (cobertura) |
| H | Usar cura |

**Celular** (paisagem recomendado; retrato também funciona)
- Joystick esquerdo: mover (empurrar até a borda corre) — funciona ao mesmo tempo que atira/mira
- **Botão 🔥 direito: segure para atirar sem parar e arraste o mesmo dedo para mirar atirando** (inclusive arrastando para fora do botão e para cima, para acompanhar o inimigo)
- Botão 🔥 **lateral esquerdo** (acima do joystick): mesmo comportamento, opcional para jogar com 3 dedos
- Arrastar a tela com outro dedo também ajusta a mira, sem cancelar o tiro nem o movimento
- Assistência de mira suave enquanto atira no celular; sensibilidade ajustável no menu inicial
- Botões ⬆️ pular · ↻ recarregar · ⇄ trocar arma · 🟧 placa · ✚ curar · 🎯 mira com zoom (segurar) · 💨 fumaça

## 🏝️ Como funciona a partida

- **Avião e paraquedas:** a partida começa num avião cruzando a ilha em rota aleatória (linha tracejada no minimapa). Pule quando quiser (botão 🪂 / Espaço), controle a queda livre com WASD/joystick e o paraquedas abre sozinho na altura segura. Os bots também saltam espalhados pela rota.
- **100 combatentes** (você + 99 bots com nomes, skins e aparências variadas) numa ilha de **1080×1080 m** com 18 bairros coloridos, **casas enteráveis** com loot dentro, Praça da Fonte, Mercado Laranja, píer na praia, farol, torre de observação e estradas com postes.
- **Loot** espalhado pelo mapa (pega ao passar perto): armas, munição, cura, placas de espuma e colete.
  - 🟨 amarelo = arma/munição · ⬜ branco = cura · 🟧 laranja = placa · 🟦 azul = colete
- **9 armas, todas automáticas** (segure o botão/clique para atirar sem parar): pistola, metralhadora leve, submetralhadora, rifle automático, escopeta, sniper (rara), Fuzil Pesado, Besta Silenciosa (não aparece no minimapa) e Lança-Granadas (dano em área, rara) — 2 espaços, recarga e munição reserva.
- **Loja de skins no lobby:** 10 skins compráveis com moedas ganhas nas partidas (saldo inicial 60.000; vitória paga ~120.000+), salvas no aparelho.
- **Passe de batalha:** 100 níveis por **800.000 moedas do jogo**. XP por eliminações/posição/sobrevivência; recompensas incluem 4 skins exclusivas, moedas, emotes do lobby, títulos e cores de paraquedas/placa.
- **Veículos:** buggy, moto (~112 km/h) e picape dirigíveis nas estradas.
- **Airdrop:** caixa de suprimentos cai de paraquedas 3 vezes por partida (marcada no minimapa) com arma forte, curas, placas e colete.
- **Combate:** kill feed, hitmarker, números de dano (dourado no headshot) e nomes sobre os bots próximos.
- **Placa de espuma:** cobertura instantânea laranja que bloqueia tiros, tem vida própria e expira.
- **Zona segura** encolhe em fases; fora dela você perde vida. O minimapa mostra a zona atual e a próxima.
- Bots lootam, correm para a zona, usam cura/placa e atiram em quem virem. Vence o último de pé.

## 🛠️ Tecnologia

- [Three.js](https://threejs.org/) (WebGL) via CDN com import map — sem etapa de build.
- JavaScript em módulos ES (`src/`): `config`, `world` (mapa), `character`, `shop` (loja/skins), `pass` (passe de batalha), `lobby`, `vehicles`, `input`, `hud`, `audio` (sons sintetizados) e `main` (partida/bots/combate).
- HUD em HTML/CSS, minimapa em canvas 2D, colisão própria simples (círculo × caixas).
- Desempenho mobile: grade espacial de colisores/loot, personagens e loot distantes fora do desenho, sombra só de perto, HUD/minimapa em ritmo menor, pixel ratio e sombras adaptativos conforme o FPS (contador opcional com `?fps=1` na URL), objetos instanciados e bots distantes atualizados em ritmo menor.

## 🚧 Próximos passos possíveis

- Mais armas, granadas e veículos
- Modelos/animação mais caprichados
- Multiplayer real (exige servidor; hoje é solo contra bots)
