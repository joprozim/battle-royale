# 🟧 Ilha Laranja — Battle Royale

Protótipo jogável de battle royale 3D em terceira pessoa, feito do zero para rodar direto no navegador (celular e computador). Você cai numa ilha low-poly contra **19 bots**, pega armas e placas de espuma, foge da zona que encolhe e tenta ser o último de pé.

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
| Clique esquerdo | Atirar |
| Shift | Correr |
| Espaço | Pular |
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

- **20 combatentes** (você + 19 bots) espalhados numa ilha de 360×360 m com vilarejos, farol, árvores, caixas e pedras.
- **Loot** espalhado pelo mapa (pega ao passar perto): armas, munição, cura, placas de espuma e colete.
  - 🟨 amarelo = arma/munição · ⬜ branco = cura · 🟧 laranja = placa · 🟦 azul = colete
- **4 armas genéricas:** pistola, metralhadora leve, rifle automático e escopeta — 2 espaços, recarga e munição reserva.
- **Placa de espuma:** cobertura instantânea laranja que bloqueia tiros, tem vida própria e expira.
- **Zona segura** encolhe em fases; fora dela você perde vida. O minimapa mostra a zona atual e a próxima.
- Bots lootam, correm para a zona, usam cura/placa e atiram em quem virem. Vence o último de pé.

## 🛠️ Tecnologia

- [Three.js](https://threejs.org/) (WebGL) via CDN com import map — sem etapa de build.
- JavaScript em módulos ES (`src/`): `config`, `world` (mapa), `character`, `input`, `hud`, `audio` (sons sintetizados) e `main` (partida/bots/combate).
- HUD em HTML/CSS, minimapa em canvas 2D, colisão própria simples (círculo × caixas).
- Desempenho mobile: pixel ratio limitado, sombras enxutas, objetos instanciados e qualidade adaptativa.

## 🚧 Próximos passos possíveis

- Salto de paraquedas escolhendo o ponto de pouso
- Mais armas, granadas e veículos
- Modelos/animação mais caprichados
- Multiplayer real (exige servidor; hoje é solo contra bots)
