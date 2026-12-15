

## 2. Fogueira Central Interativa e Iluminação Atmosférica

### Estrutura e Estados da Fogueira (`Campfire.ts`)
- **Visual Low/Medium Poly + Bitmap:**
  - Círculo de pedras facetadas ao redor de toras cruzadas com textura bitmap (`NearestFilter`).
  - Chamas estilizadas (cones/planos cruzados ou partículas low-poly em `InstancedMesh` subindo e oscilando em escala/rotação).
- **Estados:** `UNLIT` (apagada / cinzas frias) e `LIT` (acesa).
- **Interação (`E` próximo à fogueira):**
  - Se `UNLIT`: acender fogueira (consome 1 graveto/lenha ou acende livremente no MVP caso não tenha lenha, exibindo feedback claro na tela).
  - Se `LIT`: opção de apagar ou **descansar/passar o tempo** (ex: avançar horário do dia/noite, restaurar estamina/foco ou preparar carne crua do inventário).

### Iluminação Dinâmica (Sem Derrubar FPS)
- Usar **uma `PointLight`** principal na fogueira com `decay = 2` e alcance moderado (`distance` ~14–18m), combinada com uma `PointLight` secundária fraca ou variação suave no loop:
  - **Flicker orgânico:** modular `intensity` e levemente a posição `(x, y, z)` com soma de ondas senoidais/ruído suave + `deltaTime` (evitar flicker agressivo que cause desconforto visual).
  - **Contraste Dia/Noite:** durante o dia, a luz quente (`#ff8c3b`) cria um ponto focal acolhedor; ao anoitecer ou sob névoa densa, vira o principal ponto de referência visual no mapa.
  - **Cuidado com sombras:** manter sombras em `PCFSoftShadowMap` ou desativadas em luzes secundárias para preservar performance com o pós-processamento retro.

---

## 3. Cenário Mais Interessante: Acampamento e Mata Interativa

### 3.1. O Acampamento (Base Viva e Funcional)
Transformar o acampamento de um ponto vazio em um espaço com narrativa ambiental e pontos de interação claros:
- **Fogueira central:** no centro da clareira, com pedras, toras e área de descanso.
- **Barraca / Abrigo:** estrutura low-poly com lona texturizada em bitmap, saco de dormir/caixa de suprimentos e lanterna pendurada.
- **Mesa de Caçador / Bancada:** onde fica o mercador/balança de peles (`E` para vender peles por estrelas, carne e troféus, e comprar munição/iscas/lenha).
- **Varal ou Pilha de Lenha / Caixas:** elementos visuais que dão densidade à cena e podem fornecer lenha (`E`) para manter a fogueira acesa.

### 3.2. Mata e Terreno com Mais Leitura Visual e Interação
Evitar floresta monótona ou "paredes de árvores iguais":
- **Clareiras, Trilhas e Marcos Naturais:**
  - Uma trilha de terra batida ligando o acampamento a áreas de caça.
  - Marcos visuais (pedra grande musgosa, árvore morta/retorcida, pequena poça/riacho low-poly) para o jogador se orientar sem depender só de UI.
- **Variação Orgânica:**
  - Variar escala, rotação Y e leve inclinação em árvores, arbustos e rochas; alternar 2–3 variações de copa/tronco em vez de um único modelo clonado.
- **Elementos Interativos no Ambiente:**
  - **Arbustos/Moitas:** reduzem visibilidade quando agachado (`Ctrl`) e farfalham/emitem partículas ao atravessar ou ao um animal passar por perto.
  - **Coletáveis de Chão:** gravetos/lenha e ervas/iscas espalhados perto de trilhas e árvores, destacáveis com prompt `[E]` quando o jogador olha para perto.
  - **Carcaças / Áreas de Rastro:** pontos onde o jogador pode encontrar pistas iniciais mesmo antes de atirar.

### 3.3. Prompt / Feedback Diegético no Mundo
- Exibir um indicador discreto no centro/inferior da tela apenas quando o jogador estiver dentro do alcance e mirando/próximo de um objeto interativo (`[E] Acender fogueira`, `[E] Coletar lenha`, `[E] Comerciante`, `[E] Esfolar cervo`).