# Arquitetura Técnica e Convenções

## 1. Stack Tecnológica
- **Linguagem:** TypeScript (Strict Mode)
- **Engine 3D:** Three.js
- **Build Tool:** Vite
- **UI/HUD:** HTML/CSS sobreposto (minimalista, estilo diegético/retrô) ou React leve apenas para menus de inventário/loja.

## 2. Estrutura de Diretórios
```text
/src
├── /core
│   ├── Engine.ts          # Loop principal (requestAnimationFrame), Scene, Renderer, DeltaTime
│   ├── InputManager.ts    # Teclado (WASD, Shift, Ctrl, E, V) e PointerLock (Mouse)
│   └── EventBus.ts        # Comunicação desacoplada entre sistemas (ex: 'ANIMAL_HIT', 'ITEM_SOLD')
├── /systems
│   ├── WindSystem.ts      # Gerencia direção/força do vento e cálculo de cone de odor
│   ├── Ballistics.ts      # Raycasting, detecção de hitbox anatômica e cálculo de estrelas da pele
│   ├── TrackSystem.ts     # Pool de objetos para pegadas, rastros de sangue e shader de Instinto
│   └── EconomySystem.ts   # Inventário do jogador, preços base e multiplicadores por estrela
├── /entities
│   ├── Player.ts          # Controlador 1ª pessoa, posturas (em pé/agachado), balanço da arma
│   ├── Animal.ts          # Máquina de estados (Pastando, Alerta, Fugindo, Sangrando, Morto)
│   └── LegendaryHunt.ts   # Lógica de spawn sequencial das 3 pistas e invocação do boss
├── /data
│   ├── animals.json       # Configurações de espécies (HP, calibre ideal, velocidade, preço base)
│   └── weapons.json       # Calibres, dano, alcance, ruído do disparo
└── /shaders
    └── RetroPostProcess.ts # ShaderPass de Pixelation + Color Quantization + Bayer Dithering

---

### Parte 3: `docs/03_Roadmap_Prompts.md` (Execução Passo a Passo)

```markdown
# Roadmap de Implementação (Sprints)

Execute uma etapa por vez. Valide cada entrega antes de avançar para a próxima.

## Sprint 1: Setup, Terreno, Player e Shader Retro
- Inicializar projeto Vite + TypeScript + Three.js.
- Criar terreno procedural com relevo suave (Perlin/Simplex noise), árvores low-poly simples e neblina (`FogExp2`).
- Implementar `Player.ts` com controle em primeira pessoa (PointerLock), movimentação WASD, corrida (Shift) e agachamento stealth (Ctrl) que reduz a altura da câmera e a velocidade.
- Aplicar `RetroPostProcess.ts` (Bayer Dithering + redução de cor) e texturas bitmap com `NearestFilter`.

## Sprint 2: Sistema de Vento, Sentidos e IA Básica do Animal
- Criar `WindSystem.ts` com vetor de vento dinâmico e partículas visuais no ar indicando a direção do vento.
- Criar `Animal.ts` (ex: Cervo) montado com `THREE.Group` contendo sub-meshes nomeadas (`head`, `heart`, `torso`, `legs`).
- Implementar Máquina de Estados da IA: `IDLE/GRAZING` -> `ALERT` -> `FLEEING`.
- Conectar sensores: o animal entra em `ALERT` ou `FLEEING` se o jogador fizer barulho dentro do raio auditivo ou se o animal entrar no cone de odor do jogador a favor do vento.

## Sprint 3: Balística, Pontos Fracos e Qualidade da Pele
- Criar `weapons.json` (Arco, Rifle Leve, Rifle Pesado) e `animals.json`.
- Implementar disparo em `Ballistics.ts` usando `Raycaster` com detecção de sub-mesh atingida.
- Calcular dano letal imediato para `heart` e `head`, e estado `BLEEDING` (sangramento) para acertos não letais.
- Calcular a integridade final da pele (`1★` a `3★`) ao morrer, exibindo no HUD ao olhar para o corpo.

## Sprint 4: Rastreamento (Instinto) e Economia
- Criar `TrackSystem.ts`: animais deixam pegadas periódicas e gotas de sangue se estiverem em `BLEEDING`.
- Implementar visão de Instinto (tecla `V`) que destaca rastros próximos e mostra a direção do animal.
- Implementar coleta/esfolamento (tecla `E` no animal morto) adicionando pele (com suas estrelas) e carne ao inventário.
- Criar uma área de Acampamento no mapa com UI de venda (tecla `E` na barraca) para vender itens e trocar de arma.

## Sprint 5: Caçada Lendária
- Implementar `LegendaryHunt.ts`: spawnar 3 pistas interativas sequenciais na floresta.
- Ao inspecionar a 3ª pista, spawnar o Animal Lendário com escala maior, textura distinta (ex: pelagem branca/dourada), sentidos apurados e imunidade à degradação de pele.