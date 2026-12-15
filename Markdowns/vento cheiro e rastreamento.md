# Sistema de Vento, Cheiro e Sensores (Stealth & Rastreamento)

## 1. WindSystem.ts (Vento Global Dinâmico)
Em vez de um vento aleatório que muda toda hora, use uma interpolação suave de ângulo e força:

- **Estado do Vento:**
  - `angle` (radianos, 0 a 2π): direção para onde o vento está soprando (`windDir = new THREE.Vector2(Math.cos(angle), Math.sin(angle))`).
  - `targetAngle`: próximo ângulo alvo, sorteado a cada `15s–30s` com variação limitada (ex: `±45°` a `±90°`) para a mudança parecer natural.
  - `strength` (`0.2` a `1.0`): intensidade atual, interpolada suavemente com `lerp`.
- **Feedback Visual para o Jogador:**
  - **Partículas no ar (folhas/poeira):** `InstancedMesh` com ~80–150 partículas ao redor do jogador que se movem na direção de `windDir * strength` e reciclam quando saem do raio.
  - **Indicador sutil na HUD / Bússola:** seta ou faixa mostrando *para onde* o vento sopra (regra de ouro: se o vento sopra de **Norte para Sul**, o cheiro do jogador vai para o **Sul**; para se aproximar sem ser farejado, o jogador deve ir para o **Norte**, ou seja, *contra o vento*).

---

## 2. Sistema de Cheiro (Cone de Odor + Zonas de Sangue/Isca)

### 2.1. Cone de Odor do Jogador
O jogador emite um cone de cheiro **a favor do vento** (`+windDir` no plano XZ):
- **Parâmetros:**
  - `range`: alcance base (ex: `35m` a `50m`, escalado por `strength` do vento e se o jogador estiver suado/correndo ou usando neutralizador de odor).
  - `halfAngle`: metade da abertura do cone em radianos (ex: `22°` a `30°`, mais estreito quando o vento é forte e mais difuso quando o vento é fraco).
- **Teste de Detecção (Matemática Simples em 2D XZ):**
  1. Vetor do jogador até o animal: `toAnimal = (animal.x - player.x, animal.z - player.z)`.
  2. Distância: `dist = toAnimal.length()`. Se `dist > range` ou `dist < 0.001`, não detecta.
  3. Direção normalizada: `dirToAnimal = toAnimal.clone().normalize()`.
  4. Alinhamento com o vento: `dot = windDir.dot(dirToAnimal)`.
  5. Ângulo entre o vento e o animal: `angleDiff = Math.acos(THREE.MathUtils.clamp(dot, -1, 1))`.
  6. **Detectado se:** `angleDiff <= halfAngle` (com leve suavização/ruído para não ficar mecânico demais).

### 2.2. Zonas de Cheiro no Mundo (Sangue, Entranhas e Iscas)
Além do cheiro do jogador, crie **Fontes de Odor Estáticas/Temporárias** (`OdorSource`):
- **Sangue / Animal Ferido ou Morto:** emite odor num raio menor (`12m–20m`), levando vento para o lado em que o vento sopra. Atrai predadores (lobos, ursos) e ajuda no rastreamento.
- **Entranhas / Isca (deixadas no chão):** criam uma zona de atração (`20m–30m`) por um tempo limitado. Animais carnívoros/oportunistas (raposas, lobos, javalis) podem mudar de estado para `INVESTIGATING` e caminhar até a isca — ótimo para emboscadas com o arco.

---

## 3. Integração com a IA do Animal (`Animal.ts`)

Cada espécie tem multiplicadores sensoriais em `animals.json`:
- `smellRadius` / `smellSensitivity` (ex: `1.5` para veado/javali, `0.6` para peru).
- `hearingRange` (ex: `15m` andando, `40m` correndo, `3m` agachado).
- `sightRange` e `sightFov` (cone de visão frontal + linha de visão simples).

**Prioridade de Reação da IA:**
1. Se leva tiro ou vê predador muito perto -> `FLEEING` (ou `ATTACKING` se for predador agressivo como urso/lobo/javali encurralado).
2. Se sente o cheiro do jogador a favor do vento -> `ALERT` (para, levanta a cabeça, olha na direção do cheiro por `1.5s–3s`) e, se o jogador continuar se movendo ou chegando perto, `FLEEING`.
3. Se ouve passos acima do limite -> `ALERT` olhando para a origem do som.
4. Se fareja `OdorSource` de isca/entranha (e não está assustado) -> `INVESTIGATING` até a isca.