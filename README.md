# 🟧 Ilha Laranja — Battle Royale

Battle royale 3D em terceira pessoa, feito do zero para rodar direto no navegador (celular e computador). **Versão 1.4:** loja de skins no lobby (moedas ganhas jogando, sem dinheiro real), todas as armas automáticas (segure para atirar) com 3 armas novas — Fuzil Pesado, Besta Silenciosa e Lança-Granadas — personagens detalhados (rosto, mochila, colete, animação de correr) e mapa melhorado (bairros coloridos, Praça da Fonte, Mercado Laranja, píer, postes e placas). Personagens de 1,90 m. Antes: lobby 3D com seu personagem na plataforma da praia, buggy dirigível nas estradas e você pula de paraquedas de um avião sobre uma ilha low-poly gigante contra **49 bots (50 jogadores)**, pega armas e placas de espuma, disputa o airdrop, foge da zona que encolhe e tenta ser o último de pé.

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
- Botões ⬆️ pular · ↻ recarregar · ⇄ trocar arma · 🟧 placa de espuma · ✚ curar

## 🏝️ Como funciona a partida

- **Avião e paraquedas:** a partida começa num avião cruzando a ilha em rota aleatória (linha tracejada no minimapa). Pule quando quiser (botão 🪂 / Espaço), controle a queda livre com WASD/joystick e o paraquedas abre sozinho na altura segura. Os bots também saltam espalhados pela rota.
- **50 combatentes** (você + 49 bots com nomes e aparências variadas) numa ilha de 640×640 m com 12 bairros coloridos, Praça da Fonte, Mercado Laranja, píer na praia, farol, torre de observação, estradas com postes, árvores, caixas e pedras.
- **Loot** espalhado pelo mapa (pega ao passar perto): armas, munição, cura, placas de espuma e colete.
  - 🟨 amarelo = arma/munição · ⬜ branco = cura · 🟧 laranja = placa · 🟦 azul = colete
- **9 armas, todas automáticas** (segure o botão/clique para atirar sem parar): pistola, metralhadora leve, submetralhadora, rifle automático, escopeta, sniper (rara), Fuzil Pesado, Besta Silenciosa (não aparece no minimapa) e Lança-Granadas (dano em área, rara) — 2 espaços, recarga e munição reserva.
- **Loja de skins no lobby:** 7 skins (Laranja Clássico, Praia Tropical, Camuflado, Neon Cyber, Robô de Aço, Galáxia e Ouro Lendário) compradas com moedas ganhas nas partidas (eliminações + posição final), salvas no aparelho. A skin equipada aparece no lobby e na partida, inclusive na arma.
- **Airdrop:** caixa de suprimentos cai de paraquedas 2 vezes por partida (marcada no minimapa) com arma forte, curas, placas e colete.
- **Combate:** kill feed, hitmarker, números de dano (dourado no headshot) e nomes sobre os bots próximos.
- **Placa de espuma:** cobertura instantânea laranja que bloqueia tiros, tem vida própria e expira.
- **Zona segura** encolhe em fases; fora dela você perde vida. O minimapa mostra a zona atual e a próxima.
- Bots lootam, correm para a zona, usam cura/placa e atiram em quem virem. Vence o último de pé.

## 🛠️ Tecnologia

- [Three.js](https://threejs.org/) (WebGL) via CDN com import map — sem etapa de build.
- JavaScript em módulos ES (`src/`): `config`, `world` (mapa), `character`, `shop` (loja/skins), `lobby`, `vehicles`, `input`, `hud`, `audio` (sons sintetizados) e `main` (partida/bots/combate).
- HUD em HTML/CSS, minimapa em canvas 2D, colisão própria simples (círculo × caixas).
- Desempenho mobile: grade espacial de colisores/loot, personagens e loot distantes fora do desenho, sombra só de perto, HUD/minimapa em ritmo menor, pixel ratio e sombras adaptativos conforme o FPS (contador opcional com `?fps=1` na URL), objetos instanciados e bots distantes atualizados em ritmo menor.

## 🚧 Próximos passos possíveis

- Mais armas, granadas e veículos
- Modelos/animação mais caprichados
- Multiplayer real (exige servidor; hoje é solo contra bots)
