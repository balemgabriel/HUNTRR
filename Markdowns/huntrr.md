# GDD: Simulador de Caça Sistêmico

## 1. Visão Geral
Jogo de caça em primeira pessoa focado em imersão, paciência, leitura de ambiente e balística realista, inspirado nas mecânicas de *Red Dead Redemption 2*, mas com estética retrô low/medium poly e texturas bitmap crocantes.

## 2. Estética e Atmosfera
- **Geometria:** Low-to-medium poly (500 a 2.500 triângulos por animal; árvores e rochas facetadas).
- **Texturas:** Bitmaps de baixa resolução (128x128 ou 256x256) com filtro `NearestFilter` (sem suavização/blur).
- **Pós-processamento:** Shader de tela cheia com redução de paleta de cores (Color Quantization) e Ordered Dithering (Bayer Matrix 4x4).
- **Iluminação:** Neblina atmosférica (Fog) com distância média para criar mistério e profundidade na floresta.

## 3. Sistemas Core de Caça

### 3.1. Anatomia e Qualidade da Pele (1★ a 3★)
Cada animal possui hitboxes distintas ligadas a multiplicadores de dano:
- **Crânio / Cérebro:** Dano crítico alto (morte instantânea com calibre adequado).
- **Coração / Pulmões:** Dano letal limpo (sangramento rápido, morte em poucos segundos, 0 penalidade na pele).
- **Pescoço:** Dano alto (sangramento moderado).
- **Tronco / Membros:** Dano baixo (animal foge ferido, deixa rastro de sangue intenso, penaliza a pele).

**Regra de Integridade da Pele:**
- Todo animal nasce com qualidade base (`1★ Ruim`, `2★ Boa` ou `3★ Perfeita`).
- Cada espécie exige uma **Classe de Arma Ideal** (ex: Arco/Rifle Leve para cervos; Rifle Pesado para ursos).
- **Degradação:**
  - Usar arma mais pesada que o ideal: `-1★`
  - Cada tiro adicional além do primeiro: `-1★`
  - Acertar membro/tronco em vez de ponto vital: `-1★`
  - *Nota:* A qualidade nunca cai abaixo de `1★`.

### 3.2. Stealth, Audição e Olfato (Vento)
- **Vento Global:** Um vetor 2D `(x, z)` que muda suavemente de direção ao longo do tempo, visível ao jogador por partículas de poeira/folhas no ar.
- **Cone de Odor:** O jogador projeta um cone de cheiro na direção do vento (alcance ~40m). Se um animal entrar nesse cone, muda imediatamente para o estado `Alerta` ou `Fuga`.
- **Ruído:** Baseado na postura e velocidade do jogador:
  - `Agachado (Ctrl)`: Raio de ruído 3m.
  - `Andando (WASD)`: Raio de ruído 15m.
  - `Correndo (Shift)`: Raio de ruído 40m.

### 3.3. Rastreamento (Instinto de Caçador)
- Animais em movimento geram nós invisíveis de `Rastro` a cada 2 metros com metadados: `{ tipo: 'pegada' | 'sangue', direcao: Vector3, timestamp: number, animalId: string }`.
- Ao segurar a tecla de **Instinto (V)**:
  - A tela ganha vinheta dessaturada.
  - Pegadas e manchas de sangue dentro de 25m brilham e exibem uma linha guia de partículas indicando a direção do próximo nó.

### 3.4. Animais Lendários
- Existe 1 animal lendário por bioma/região (ex: *Cervo Albino Gigante*).
- **Spawn:** Não existe no mapa inicialmente. O jogador precisa encontrar e interagir com **3 Pistas Únicas** (galhos quebrados, pelos raros, pegada gigante) geradas sequencialmente na área. Ao inspecionar a 3ª pista, o Lendário spawna a ~80m de distância.
- **Regras Especiais:** Possui 3x mais vida, sentidos mais aguçados, mas **sua pele nunca perde qualidade** independentemente de quantos tiros ou qual calibre seja usado.

## 4. Loop de Economia
- Ao abater um animal, o jogador interage para esfolar/coletar:
  - `Pele [Espécie] (1★/2★/3★)`
  - `Carne Crua`
  - `Troféu / Chifre` (apenas em machos alfa ou lendários)
- **Acampamento / Mercador:** Área segura onde o jogador abre o menu de venda para converter itens em dinheiro (`$`) e comprar munição, iscas (neutralizador de odor) ou upgrades de armas.