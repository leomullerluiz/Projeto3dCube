# 3D Cube — algoritmo do protótipo

Protótipo para validar a mecânica (inspirada em Zoocube) antes de portar para a Unity.

## Como rodar

ES modules não abrem via `file://`, então sirva a pasta:

```bash
python3 -m http.server 8000 --bind 0.0.0.0
```

- No computador: http://localhost:8000
- No celular (mesma rede Wi-Fi): `http://<IP-do-computador>:8000`. Descubra o IP com `ipconfig getifaddr en0`.

## Arquivos

| Arquivo | Papel | Na Unity vira… |
|---|---|---|
| `js/config.js` | todos os números de design | `ScriptableObject` de configuração |
| `js/logic.js` | **regras do jogo, sem gráfico nenhum** | classe C# pura (`CubeGame`) |
| `js/renderer.js` | desenha o estado e reage aos eventos | `MonoBehaviour` + prefabs + partículas |
| `js/input.js` | swipe/teclado → rotação | `Input System` / touch |
| `js/main.js` | loop, HUD, telas, painel de debug | `GameManager` + UI |

A separação é o ponto principal: **`logic.js` é o que precisa ser portado**. O resto é só visualização.

---

## 1. Modelo de dados

```
Núcleo cinza na origem (0,0,0)

6 trilhos (lanes) FIXOS no mundo:
  0:+X  1:-X  2:+Y  3:-Y  4:+Z  5:-Z

stacks[6]   -> uma pilha por lado. stacks[lane][k] = { id, color }
               k = 0 é o cubo encostado no núcleo.
               posição do cubo k = lane.dir * (k + 1)

incoming[]  -> cubos voando: { id, color, lane, dist, speed }
               posição = lane.dir * dist
```

O "cubo grudado" é só uma pilha ao longo do eixo. Não existe grade 3D completa: cada lado é uma coluna. Isso deixa tudo O(1) e fácil de raciocinar.

## 2. Loop (a cada frame, `update(dt)`)

```
se status != jogando: retorna

spawnTimer -= dt
se spawnTimer <= 0:
    nasce um cubo num trilho livre (máx. 1 por trilho)
    spawnTimer = intervalo(nível) * (1 ± jitter)

para cada cubo p em incoming:
    p.dist -= p.speed * dt
    contato = altura(stacks[p.lane]) + 1
    se p.dist <= contato:
        aterrissar(p)
```

## 3. Aterrissagem (regra central)

```
aterrissar(p):
  pilha = stacks[p.lane]

  se p é CINZA:
      se pilha vazia  -> VITÓRIA (tocou o núcleo)
      senão           -> o cinza se perde (ou gruda como bloco morto, configurável)
      retorna

  run = quantos cubos da MESMA cor de p estão em sequência no topo da pilha
  se run + 1 >= matchSize:          # matchSize = 2 na regra inicial
      remove os `run` do topo (+ p)  -> EXPLOSÃO
      pontos = 10 * cubos * nível * (1 + 0.5 * combo)
      combo++
  senão:
      empilha p
      combo = 0
      se altura(pilha) >= maxStack -> DERROTA
```

Com `matchSize = 2`, uma pilha nunca tem duas cores iguais vizinhas (elas explodiriam), então ela é sempre uma sequência de cores **diferentes**. Isso bate com o "perde se acumular muitos cubos diferentes num lado". Mudar para `matchSize = 3` é uma variação já suportada.

## 4. Rotação = permutação das pilhas

O jogador gira o núcleo 90° em X, Y ou Z. Os trilhos ficam parados no mundo. As **pilhas trocam de lado**:

```
rotateVec(v, eixo, s):            # s = +1 / -1, regra da mão direita
  x: (x, -s*z,  s*y)
  y: (s*z,  y, -s*x)
  z: (-s*y, s*x,  z)

perm[i] = índice do trilho de rotateVec(lane[i].dir)
novasPilhas[perm[i]] = pilhas[i]
```

Toda a habilidade do jogo está aqui: **girar para que o lado com a cor certa no topo fique de frente para o cubo que está chegando** (ou deixar um lado vazio de frente para o cinza).

Se a rotação colocar uma pilha alta num trilho onde já vem um cubo, o cubo encosta no topo dela no próximo frame.

### Rotação visual sem "pulo"

A lógica gira na hora. O visual compensa e anima:

```
grupo.rotação = grupo.rotação * inverso(R)   # volta visualmente
reposiciona os cubos pela posição lógica nova
a cada frame: grupo.rotação = slerp(grupo.rotação, identidade, ...)
```

Assim, giros rápidos em sequência se acumulam sem conflito. Na Unity: `cluster.localRotation = cluster.localRotation * Quaternion.Inverse(R)` e depois `Quaternion.Slerp` até `identity`.

## 5. Input (swipe → eixo)

- Swipe **horizontal**: gira no eixo Y (vertical da tela).
- Swipe **vertical** começando **à direita** do núcleo: rola a face da direita (eixo Z, na câmera atual).
- Swipe **vertical** começando **à esquerda**: rola a face da esquerda (eixo X).
- O **sentido** é calculado: o movimento de tela de um ponto da face sob rotação `+` é `eixo × ponto`, projetado nos vetores direita/cima da câmera. Se aponta para o mesmo lado do dedo, `s = +1`; senão, `-1`. Funciona com qualquer posição de câmera.

## 6. Nascimento e dificuldade

- O trilho é sorteado entre os livres.
- A cor é sorteada entre `colorCount(nível)` cores. Com chance `helpfulColorChance`, ela é a cor do topo de alguma pilha. É uma "mão invisível" para o jogo não ficar impossível.
- **Cinza**: só aparece após `grayUnlockMatches` explosões. Depois tem chance por nascimento, mais uma garantia (`grayPity`) para nunca demorar demais. Ele vem mais devagar (`graySpeedFactor`).
- O nível sobe a cada `matchesPerLevel` explosões. Isso aumenta a velocidade, diminui o intervalo e libera cores novas.

## 7. Balanceamento inicial (simulação, 200 partidas por perfil)

| Perfil do jogador | Vitórias | Duração média |
|---|---|---|
| Bot que sempre gira certo (1 giro) | 100% | ~64 s |
| Não gira nunca | ~15% | ~71 s |
| Gira aleatoriamente 1,5x/s | ~3% | ~53 s |

Ou seja, a habilidade importa. Mas quem não faz nada ainda vence às vezes, porque o cinza pode cair num lado vazio por sorte. Para endurecer: suba `grayUnlockMatches`, baixe `grayChance` ou mude `helpfulColorChance`. Tudo isso pode ser ajustado ao vivo no botão **Lógica / ajustes** do jogo.

## 8. Ideias para iterar depois

- Combos em cadeia (explosão que faz outra explosão).
- Cubos especiais (bomba de linha, coringa de cor).
- Trilhos com deslocamento lateral (grade 3D de verdade, em vez de só 6 colunas).
- Prévia do próximo cubo por trilho.
