# 🟧 Ilha Laranja — Battle Royale

Battle royale 3D em terceira pessoa, feito do zero para rodar direto no navegador (celular e computador). **Versão 3.5:** **evento de Natal 🎄** (mapa decorado com luzinhas/neve/pinheirinhos/trenó, **🎁 100 presentes** coletáveis = skin **Papai Noel Lendário**, resgate só a partir de **20/12**; Papai Noel 🎅 na Praça a partir de 20/12 dando itens natalinos, com **30% de chance de vir o Papai Noel do Mal 👹** — boss de 2.400 HP que dropa **7 kits médicos + Maldição de Natal**), **armas novas** (sino de Natal 🔔, rifle de gelo ❄️, carabina tática 🎖️), **skins novas distintas** (elfo 🧝 95k, boneco de neve ⛄ 160k, rena 🦌 240k, Noel do Mal 👹 380k), **passe melhor** (7 skins de marco, baús nas dezenas) e **nível mais difícil** (curva de XP progressiva, nível atual preservado na migração). Base 3.4: **Nova Laranja 🏙️, a cidade gigante** (avenidas, torres com fachadas/letreiros, 6 prédios enteráveis com mezanino, praça da laranja gigante, estacionamento, loot melhor = hot drop), **missões diárias/semanais 🎯 + estatísticas de perfil**, **economia nova** (partida paga pouco, missões são a fonte principal, preços em escada por raridade, passe 300.000 — saldo/skins antigos mantidos), **personagens novos distintos** (exploradora 🧭, ninja 🥷, cavaleiro 🛡️, mech 🦾, fênix 🔥), **carros novos** (esportivo neon 🏎️, caminhão 🚚, quadriciclo 🛞, com som/handling/atropelo próprios), **armas novas** (escopeta cano duplo 🌋, DMR tática 🛰️), **itens novos** (trampolim 🌀, célula de escudo 🔋) e áudios novos (missão, compra, lendário, ambiente da cidade). Base 3.3: raridade de loot com feixe épico/lendário, acessórios, mochila Nv.1–3, inventário/drop, ping contextual e chat rápido. Base 3.2: sensação de combate (hitmarker por tipo, arco de dano, banner de kill, tela de morte com quem matou/arma/precisão, juice de arma), áudio espacial + ícones de som, slide/vault/lean, granadas frag/flash/incendiária, placa destrutível com HP visível, texturas procedurais mais ricas e otimização medida (LOD, sombra seletiva, qualidade com histerese). Base 3.1: bots pros que lootam/lutam, TTK justo, zona revisada e lobby novo. Base 3.0: modo **ONLINE** com matchmaking, ilha de espera, contas/perfil, amigos e convite por link (servidor Node em `server/`, roda no celular via Termux), bots mais inteligentes/estratégicos com ritmo de partida de 8–12 min e gráficos/texturas/personagens refinados. Base 2.5: mapa maior (**1700×1700 m**, 30 bairros), casas/prédios profissionais com varanda/molduras/interiores, **skin Papai Noel 🎅** na loja, árvore de Natal gigante na praça e guirlandas nas casas, avião/lobby refinados, otimizações e correções de bugs. Base 2.4.1: correção da HUD — botões ancorados em container único no canto inferior direito. Base 2.4: HUD **organizada por resolução/orientação** — botões uniformes em grade (ação, atirar maior, itens iguais), vida fina, inventário em uma linha, minimapa/arma compactos e centro livre. Base 2.3: personagem **maior na tela** (câmera perto e baixa atrás do ombro, FOV menor, escala +10% = 2,10 m), casas/prédios/portas/árvores/veículos proporcionais maiores, sombra de contato e tufos de grama. Base 2.2: **3 bosses** 👑 (robôs gigantes marcados no minimapa) que dropam **armas de OURO ultra mega raras** (Fuzil e Sniper de Ouro), **agachar** (tecla C / botão 🧎), **câmera livre no avião** (arrastar orbita), avião/queda/paraquedas melhores e mais rápidos, **buffs** em armas/curas/colete/placa, personagens e mapa **texturizados**, cercas nos bairros e mira que atira sozinha corrigida (qualquer parte do corpo do inimigo). Base 2.1: mapa **1400×1400 m**, 24 bairros, **185 casas + 13 prédios de 2 andares que dá pra entrar** (escada interna e loot nos dois andares), **texturas novas** procedurais (grama, areia, estrada, tijolo, telha, madeira, concreto), **11 armas** (novas: Giratória 🌀 e Rifle de Plasma ⚡), itens novos (kit médico grande 🩺, energético ⚡, caixa de munição grande 🧰), **muito mais munição e loot**, otimizações de FPS e **mira que atira sozinha**: mirando (ADS) com a mira no inimigo, a arma dispara automaticamente (dá pra desligar nos Ajustes). Continua com **100 jogadores**, mira com zoom, veículos (buggy, moto, picape), passe de batalha de 100 níveis, loja de skins e lobby 3D.

> Identidade, nome, mapa e visual próprios. Inspirado apenas nas mecânicas genéricas do gênero battle royale.

## ▶️ Jogar

- **Online:** https://joprozim.github.io/battle-royale/
- **Local:** sirva esta pasta com qualquer servidor estático e abra o `index.html`, por exemplo:
  ```bash
  python3 -m http.server 8000
  # abra http://localhost:8000
  ```
  (Abrir o arquivo direto do disco não funciona por causa dos módulos ES.)

## 🌐 Modo Online (3.0)

- No lobby, botão **🌐 ONLINE**: crie conta (nome + PIN opcional) ou entre como convidado, adicione amigos pelo código `IL-XXXXXX`, clique em **Procurar partida** e caia na **ilha de espera** — players e bots vão entrando até completar 100 (humano substitui bot). O host pode começar antes.
- **Convite:** copie o link da ilha de espera e mande pro amigo; ele clica e entra direto na mesma sala (até no meio da partida, substituindo um bot).
- **Servidor:** o jogo publicado é só a página; quem hospeda as partidas é o servidor em [`server/`](server/) rodando no celular do dono pelo **Termux** — passo a passo em [`server/README-TERMUX.md`](server/README-TERMUX.md). Na mesma Wi-Fi usa o IP local; pela internet, um túnel (cloudflared) gera o endereço `wss://` para colar na tela Online. Sem servidor ligado, o modo **SOLO** funciona normal.
- Sincronização: mapa/loot/avião/bosses gerados pela mesma seed em todos; o host simula os bots e manda o estado deles; cada jogador manda a própria posição/tiros. É um online leve (relay), feito para jogar com amigos — não é anti-cheat profissional.

## 🎮 Controles

**Computador**
| Tecla | Ação |
|---|---|
| WASD | Mover |
| Mouse | Mirar (clique em JOGAR captura o mouse; Esc libera) |
| Clique esquerdo (segurar) | Atirar sem parar — todas as armas são automáticas |
| Botão direito (segurar) | Mira com zoom (ADS); sniper tem luneta; **mirando no inimigo, atira sozinho** 🎯 (desligável nos Ajustes) |
| T | Energético (corre rápido por 12s) |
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
- **100 combatentes** (você + 99 bots com nomes, skins e aparências variadas) numa ilha de **1700×1700 m** com 30 bairros coloridos, **256 casas profissionais + 16 prédios de 2 andares enteráveis** (1.342 pontos de loot) com loot dentro (inclusive no 2º andar), Praça da Fonte com árvore de Natal gigante, Mercado Laranja, píer na praia, farol, torre de observação, montanhas ao fundo e estradas com calçadas/postes.
- **Loot** espalhado pelo mapa (pega ao passar perto): armas, **muita munição** (+ caixa grande que abastece tudo), cura, **kit médico grande** (cura tudo), **energético** (velocidade), placas de espuma, fumaça e colete.
  - 🟨 amarelo = arma/munição · ⬜ branco = cura · 🟧 laranja = placa · 🟦 azul = colete
- **11 armas, todas automáticas** (segure o botão/clique para atirar sem parar): pistola, metralhadora leve, submetralhadora, rifle automático, escopeta, sniper (rara), Fuzil Pesado, Besta Silenciosa (não aparece no minimapa), Lança-Granadas (dano em área, rara), **Giratória** (cadência absurda, pente de 80) e **Rifle de Plasma** — 2 espaços, recarga e munição reserva. **Mirando com zoom no inimigo, a arma atira sozinha** (opção nos Ajustes, ligada por padrão).
- **Loja de skins no lobby:** 11 skins compráveis (incluindo **Papai Noel 🎅** por 55.000 moedas) com moedas ganhas nas partidas (saldo inicial 60.000; vitória paga ~120.000+), salvas no aparelho.
- **Passe de batalha:** 100 níveis por **800.000 moedas do jogo**. XP por eliminações/posição/sobrevivência; recompensas incluem 4 skins exclusivas, moedas, emotes do lobby, títulos e cores de paraquedas/placa.
- **Veículos:** buggy, moto (~112 km/h) e picape dirigíveis nas estradas.
- **Airdrop:** caixa de suprimentos cai de paraquedas 3 vezes por partida (marcada no minimapa) com arma forte, curas, placas e colete.
- **Combate:** kill feed, hitmarker, números de dano (dourado no headshot) e nomes sobre os bots próximos.
- **Placa de espuma:** cobertura instantânea laranja que bloqueia tiros, tem vida própria e expira.
- **Zona segura** encolhe em fases; fora dela você perde vida. O minimapa mostra a zona atual e a próxima.
- Bots lootam antes de brigar, escolhem alvo por distância/vida/visão, usam cobertura/placa/fumaça, curam, recuam de briga perdida e rotacionam pela borda da zona; longe de você, as brigas entre eles são lentas para a partida durar **8–12 min**. Vence o último de pé.

## 🛠️ Tecnologia

- [Three.js](https://threejs.org/) (WebGL) via CDN com import map — sem etapa de build.
- JavaScript em módulos ES (`src/`): `config`, `world` (mapa), `character`, `shop` (loja/skins), `pass` (passe de batalha), `lobby`, `vehicles`, `input`, `hud`, `audio` (sons sintetizados) e `main` (partida/bots/combate).
- HUD em HTML/CSS, minimapa em canvas 2D, colisão própria simples (círculo × caixas).
- Desempenho mobile: grade espacial de colisores/loot, personagens e loot distantes fora do desenho, sombra só de perto, HUD/minimapa em ritmo menor, pixel ratio e sombras adaptativos conforme o FPS (contador opcional com `?fps=1` na URL), objetos instanciados e bots distantes atualizados em ritmo menor.

## 📱 IPA para iPhone (gerado pelo GitHub)

O workflow [`.github/workflows/ios-ipa.yml`](.github/workflows/ios-ipa.yml) empacota o jogo num app iOS (Capacitor + WKWebView, com o Three.js embutido para funcionar offline) e gera um **IPA sem assinatura**:

- **Automático:** roda a cada push na `main` que muda o jogo.
- **Manual:** aba **Actions → "Gerar IPA (iPhone)" → Run workflow**.
- **Baixar:** abra a execução concluída e baixe o artefato **IlhaLaranja-IPA-sem-assinatura** (contém `IlhaLaranja-unsigned.ipa`).

> ⚠️ **IPA sem assinatura não instala direto no iPhone.** A Apple exige assinatura: é preciso assinar com uma conta Apple usando sideload (ex.: AltStore ou Sideloadly no computador, com o iPhone conectado) ou uma conta de desenvolvedor. Sem isso, o iOS recusa a instalação.

## 🚧 Próximos passos possíveis

- Mais armas, granadas e veículos
- Modelos/animação mais caprichados
- Multiplayer real (exige servidor; hoje é solo contra bots)

## Créditos de assets (mapa Deserto Laranja, 5.9/5.9.1)

- **KayKit: City Builder Bits** — Kay Lousberg (kaylousberg.com), licença CC0.
- **Low Poly City Kit** — github.com/kayquer/kit-cidade-lowpoly, licença CC0.
- **Shuriken World Kits** (Wild West + Desert Ruins) — Shuriken Studio (shuriken.studio), licença gratuita própria: uso em jogos permitido (inclusive comercial, sem crédito obrigatório), sem redistribuir os arquivos dos modelos soltos; peças mescladas/decimadas no asset do jogo (Vila Western e Ruínas do Deserto Laranja, 5.9.1).
- Personagem detalhado: gerado via Triverse (CC BY) + animações Mixamo.

## Créditos de assets (mapa Cidade Neon, 7.0)

- **GameShipKit Neon City Kit (free sample)** — gameshipkit.com/cyber-city-pack, licença própria: uso comercial liberado, crédito bem-vindo (não exigido), proibido revender/compartilhar os arquivos como pack; peças mescladas no asset do jogo.
- **Kenney City Kit (Industrial), City Kit (Roads), Train Kit e Modular Space Kit** — Kenney (kenney.nl), licença CC0.
