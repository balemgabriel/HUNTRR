# Aprofundamento: Arco com Tensão, Transporte Físico e Processamento Imersivo

## 1. Arco e Flecha com Tensão, Mira e Fadiga (Sem Disparo Instantâneo)

### Estados do Arco (`BowController.ts`)
Substituir o clique-para-atirar imediato por uma máquina de estados controlada por segurar/soltar o botão esquerdo do mouse (`MouseDown` / `MouseUp`) e botão direito (`MouseRight` para zoom/foco opcional):
1. **`IDLE` (Baixado):** Arco em posição de repouso/porte, sem flecha puxada.
2. **`DRAWING` (Puxando):** Ao segurar o clique esquerdo, a corda e a flecha recuam progressivamente ao longo de `drawTime` (ex: `0.75s` a `1.1s`), aumentando `drawTension` de `0.0` a `1.0`.
3. **`FULL_DRAW / HOLDING` (Tensão Máxima e Fadiga):**
   - Ao atingir `1.0` de tensão, o arco fica pronto para o disparo máximo (velocidade, alcance e penetração).
   - Se o jogador continuar segurando além de `holdStaminaWindow` (ex: `2.5s` a `3.5s`), entra em **fadiga muscular**:
     - A estamina/foco cai gradualmente.
     - Surge **tremor progressivo** na câmera e na posição/rotação do arco (ruído suave senoidal + jitter de fadiga que aumenta com o tempo segurando).
     - Se a estamina zerar, a flecha pode soltar sozinha ou forçar o relaxamento do arco.
4. **`RELEASE` (Disparo):** Soltar o clique esquerdo lança a flecha com velocidade e dano proporcionais a `drawTension` (se soltar cedo com `drawTension < 0.25`, a flecha cai fraca e curta, sem penetração real).

### Feedback Visual e Sonoro do Arco
- **Animação em 1ª Pessoa:**
  - Posição do arco avança/recua e inclina conforme `drawTension`.
  - Corda do arco (`Line` ou malha dinâmica conectando as pontas do arco à mão/nock da flecha) acompanha o puxar da flecha.
  - Flecha visível na mão durante `DRAWING` e `HOLDING`, desaparecendo do arco ao soltar e surgindo como projétil/raycast no mundo.
- **Sinal de Tensão:** Indicador discreto (ex: arco/barra sutil ou fechamento de mira) mostrando quando atingiu tensão plena (`100%`) e o aviso de tremor por cansaço.

---

## 2. Transporte Físico do Abate: Carregar na Mão vs. Cinto de Caça

### Regra de Porte por Espécie (definida em `animals.json`)
Cada espécie terá uma categoria de transporte (`carryType`):
- **`BELT_SMALL` (Animais pequenos — ex: coelho, lebre, perdiz):**
  - Podem ser pendurados no **cinto de caça** até um limite máximo (`maxBeltCapacity`, ex: `3` ou `4` animais pequenos).
  - Visualmente, criar modelos low-poly pendurados na cintura/lado do corpo ou no modelo/HUD do cinto (`BeltSlot` 1..N) para o jogador ver quantos já carrega.
  - Se o cinto estiver cheio, o jogador pode carregar 1 extra na mão ou processar/guardar no acampamento.
- **`CARRY_HANDS` (Animais médios/grandes — ex: cervo, javali, lobo, urso):**
  - Não cabem no cinto. Ao interagir (`E`) no animal abatido, o jogador **carrega o corpo na mão/ombro**.
  - **Impacto físico no Player:**
    - Velocidade de movimento reduzida (ex: `-25%` a `-45%` conforme o peso do animal).
    - Corrida (`Shift`) limitada ou desabilitada / consome mais estamina.
    - Arma principal guardada (ou restrita) enquanto carrega o corpo; o jogador pode **soltar/largar o corpo no chão** a qualquer momento (`G` ou botão dedicado) para atirar, lutar ou descansar, e pegar novamente com `E`.

---

## 3. Processamento Imersivo por Etapas e Minigame de Precisão

Em vez de "apertar E e ganhar tudo pronto", abater/processar um animal vira um ritual em etapas: **1) Carregar até local seguro/acampamento ou processar no campo**, **2) Tirar a pele com cuidado (Minigame)**, **3) Remover entranhas/vísceras e cortar partes**.

### Etapa 1: Iniciar Processamento
- Pode ocorrer no campo (com risco maior de atrair predadores pelo cheiro de sangue/carne) ou no acampamento/bancada.
- Abre a estação/overlay de processamento do animal abatido, mostrando a **qualidade atual da pele** (herdada do combate: `1★` a `3★`).

### Etapa 2: Minigame de Esfolamento (Preservação da Pele)
- O jogador precisa "cortar/puxar a pele" seguindo um traçado ou ritmo controlado sem rasgar:
  - **Mecânica sugerida (simples, responsiva e tensa):** Uma linha/guia de corte com um cursor móvel ou alvo de precisão onde o jogador avança segurando o clique/tecla e mantendo o alinhamento/ritmo dentro da zona segura.
  - **Erros no minigame (rasgar/cortar fora da zona):**
    - Aplica penalidade de corte (`-1★` na qualidade da pele, sem cair abaixo de `1★`) e gera feedback visual/sonoro de rasgo.
    - Completar com boa precisão mantém a qualidade intacta (ou dá bônus de limpeza dentro do teto de `3★`).

### Etapa 3: Evisceração e Coleta de Partes (Entranhas, Carne, Troféu)
- Após tirar a pele, o jogador executa a etapa de **remover entranhas/órgãos** e separar os recursos:
  - **Entranhas / Vísceras (`Entrails`):** item próprio que pode ser guardado no inventário/acampamento (útil para iscas/atração, receitas/trocas ou venda específica).
  - **Pele (`Hide`):** salva com sua qualidade final (`1★`, `2★` ou `3★`) e espécie.
  - **Carne (`Meat`):** cortes utilizáveis/vendáveis.
  - **Troféu (`Trophy` — chifre, presa, crânio, pele lendária):** quando aplicável.
- Respeitar limites de carga/espaço do inventário ou transferir diretamente para o estoque do acampamento quando estiver lá.

---

## 4. Integração com Sistemas Existentes
- **Cheiro/Sangue:** Deixar um corpo abatido ou processar no campo aumenta o odor/atração na área por um tempo.
- **UI/Controles Claros:** Exibir atalhos contextuais na tela durante cada fase (ex: `[Segurar Mouse Esq] Puxar Arco`, `[E] Pegar / Pendurar no Cinto`, `[G] Soltar Animal`, e instruções do minigame de esfolamento).