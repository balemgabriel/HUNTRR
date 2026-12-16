# Minigame Imersivo de Esfolamento e Processamento com Faca

## 1. Conceito e Experiência
Em vez de *quick-time events* (clicar no timing), o processamento acontece com a carcaça do animal estendida no chão (ou sobre uma mesa/bancada no acampamento), com câmera próxima em ângulo tático/de trabalho.
O jogador usa o mouse (ou toque/arrasto) como uma **lâmina de caça** para realizar cortes contínuos, levantar o couro sem rasgar e extrair entranhas/partes com cuidado.

---

## 2. Etapas do Processo (`ButcheringSystem.ts`)

### Etapa 1: Incisão Inicial (Abrir o Couro)
- A carcaça aparece deitada de lado/barriga, com uma **linha tracejada de corte** ao longo da região abdominal/peitoral (guiada pela anatomia do animal).
- O jogador segura o **botão esquerdo do mouse** e **arrasta a faca** seguindo a linha de incisão do início ao fim.
- **Tensão e Precisão:**
  - A faca tem uma "folga" (margem de segurança) ao redor da linha de corte.
  - Se o jogador arrastar **rápido demais**, a lâmina ganha vibração/instabilidade e pode escapar da linha.
  - Se sair da margem segura, a pele sofre um **rasgo/dano** (`-1★` na qualidade da pele, limitado ao mínimo de `1★`) e exibe um rastro vermelho/falha naquele ponto.
  - A linha vai se abrindo visualmente conforme o traço avança (`0%` -> `100%`).

### Etapa 2: Separar e Puxar o Couro (Esfolamento)
- Após abrir a incisão, surgem **abas/bordas do couro** que precisam ser separadas da carne/musculatura.
- O jogador arrasta para os lados/para fora a partir da linha aberta, trabalhando por seções (ex: lado esquerdo, lado direito, pescoço/patas).
- **Mecânica de Cuidado:**
  - Movimentos bruscos ou puxões muito longos sem pausa podem tensionar o couro; se a tensão estourar o limite, o couro rasga (`-1★` na pele) e o jogador precisa retomar o puxão com calma.
  - Ao concluir as seções, o couro é **recolhido/descolado** e vai para os itens coletados mantendo sua qualidade (`1★` a `3★`).

### Etapa 3: Evisceração e Retirada de Partes (Entranhas, Carne, Troféu)
- Com o animal aberto e esfolado, ficam visíveis as cavidades/partes internas (representadas por blocos/nós interativos low-poly).
- O jogador **clica e arrasta/remove** cada parte separadamente:
  1. **Entranhas / Vísceras:** arrastar para fora e guardar no slot de `Entranhas` (pode servir de isca ou item de troca/venda).
  2. **Cortes de Carne:** destacar/coletar as porções de carne disponíveis conforme o porte do animal.
  3. **Troféu (se houver):** chifre, presa ou parte especial do animal.
- **Risco Ambiental:** Se estiver processando na mata (fora do acampamento), o tempo gasto e o cheiro de sangue/vísceras podem aumentar a chance de predadores se aproximarem.

---

## 3. Implementação Técnica (Three.js + Overlay Interativo)

### Abordagem Recomendada (Rápida e Responsiva no OpenCode)
Para não travar com física complexa de tecidos em tempo real, combine **a carcaça 3D na cena** com um **canvas/SVG interativo sobreposto** (ou projeção 2D/3D das guias de corte sobre a carcaça):
1. **Câmera de Processamento:** Transição suave da câmera para um enquadramento próximo da carcaça (travando o movimento de andar do player enquanto processa, com opção de `[ESC]` ou botão `Cancelar/Sair` para interromper e soltar a faca).
2. **Traçado por Pontos (Spline / Polyline):**
   - Cada etapa define uma sequência de pontos/curva `P0 -> P1 -> ... -> Pn` sobre a carcaça.
   - O progresso (`0` a `1`) avança apenas quando o cursor está próximo da curva ativa e se move na direção do trajeto.
   - Calcular a distância perpendicular do cursor até o segmento atual da curva: se `dist > maxDeviation`, aplica penalidade de corte (`hideQuality = Math.max(1, hideQuality - 1)`), toca som/efeito visual de erro e reseta o trecho/exige recompor.
3. **Feedback Visual da Faca:**
   - Cursor customizado em formato de faca inclinada conforme a direção do movimento.
   - Linha de corte se preenchendo em cor clara/quente ao acertar, e faísca/marca vermelha ao errar.
   - Ao concluir todas as etapas, adiciona os itens (`Pele [X★]`, `Carne`, `Entranhas`, `Troféu`) ao inventário/acampamento e retorna ao gameplay normal.

---

## 4. Regras de Qualidade e Estado
- A qualidade inicial da pele vem do combate (`Ballistics.ts` / `1★` a `3★`).
- Erros graves de corte durante a incisão ou separação do couro reduzem a qualidade da pele (`-1★` por erro crítico, com cooldown curto entre penalidades para não punir 10 vezes no mesmo frame).
- Se o jogador sair no meio do processo, manter o estado parcial do animal no mundo (ex: já aberto ou já esfolado) para não perder o progresso feito.