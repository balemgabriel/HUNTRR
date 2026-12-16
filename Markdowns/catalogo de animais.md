# Catálogo de Animais, Comportamentos e Lendários

## 1. Animais Base (Já Existentes)
- **Lebre (`hare`):** Porte pequeno (`BELT_SMALL`). Muito rápida e arisca; ótima para testar tiros rápidos com arco ou calibre leve e encher o cinto.
- **Coelho (`rabbit`):** Porte pequeno (`BELT_SMALL`). Comportamento semelhante ao da lebre, levemente mais previsível em áreas de pastagem/moitas.
- **Veado (`deer`):** Porte médio (`CARRY_HANDS`). Olfato e audição equilibrados; exige tiro limpo (coração/pulmão/crânio) para manter `3★`.
- **Alce (`moose`):** Porte grande (`CARRY_HANDS` / pesado). Exige calibre maior/penetrante para abate limpo; recompensa alta em carne e pele.

---

## 2. Predadores (Tensão, Ameaça e Risco no Campo)
- **Lobo Cinzento (`wolf`):**
  - **Comportamento:** Atua em matilha (3–5 indivíduos). Fica alerta/agressivo ao farejar sangue/vísceras ou ouvir o jogador esfolando na mata.
  - **Transporte / Loot:** `CARRY_HANDS`. Gera pele, carne e presas/troféu.
- **Urso Pardo / Negro (`bear`):**
  - **Comportamento:** Territorial, resistente e de couro espesso. Tiros fracos no corpo causam pouca penetração e enfurecem o animal; só pode ser esfolado no local.
  - **Transporte / Loot:** Esfolar no local (`STATIONARY_BUTCHER`). Gera pele grande, carne, gordura e garras/troféu.
- **Puma / Suçuarana (`cougar`):**
  - **Comportamento:** Predador de emboscada silencioso; fica oculto próximo a rochas/moitas e ganha destaque no Instinto (`V`) apenas a curta distância.
  - **Transporte / Loot:** `CARRY_HANDS`. Gera pele valiosa, carne e troféu.

---

## 3. Comportamento Específico (Tática e Interação)
- **Javali Selvagem (`boar`):**
  - **Comportamento:** Visão limitada, mas olfato aguçado e audição sensível. Se assustado de perto ou ferido, pode realizar investida (`CHARGE`) antes de fugir; crânio frontal duro exige tiros laterais (coração/pulmão/pescoço).
  - **Transporte / Loot:** `CARRY_HANDS`. Gera pele resistente, carne e presas.
- **Raposa Vermelha (`fox`):**
  - **Comportamento:** Pequena, ágil e cautelosa; possui estado `INVESTIGATING` para cheirar iscas/entranhas deixadas no chão ou odor de presas.
  - **Transporte / Loot:** `BELT_SMALL`. Gera pele de alto valor e carne leve.
- **Guaxinim / Texugo (`badger_raccoon`):**
  - **Comportamento:** Mais ativo ao entardecer/noite (reforçando o descanso na fogueira para avançar o tempo).
  - **Transporte / Loot:** `BELT_SMALL`. Gera pele e carne/gordura.

---

## 4. Aves de Caça (Cinto e Furtividade)
- **Perdiz / Faisão (`partridge`):**
  - **Comportamento:** Abrigam-se perto de moitas/arbustos e levantam voo ruidoso quando o jogador se aproxima demais, alertando outros animais por perto.
  - **Transporte / Loot:** `BELT_SMALL`. Gera carne leve e penas/troféu.
- **Peru Selvagem (`wild_turkey`):**
  - **Comportamento:** Visão periférica forte (percebe movimento em pé ou correndo a média distância), mas olfato fraco; favorece aproximação agachado (`Ctrl`) quando estiver forrageando.
  - **Transporte / Loot:** `BELT_SMALL` (ou `CARRY_HANDS` se maior). Gera carne e penas.

---

## 5. Animais Lendários (Região / 3 Pistas)
Cada lendário só surge após o jogador inspecionar **3 pistas sequenciais** na área e **não perde qualidade de pele** com tiros/erros:
- **O Velho Cicatriz (`legendary_scar_bear`):** Urso gigante marcado por cicatrizes e flechas antigas; mais ativo à noite ou sob névoa densa, com alta agressividade.
- **Cervo Fantasma (`legendary_ghost_stag`):** Cervo albino de galhada imponente; sentidos extremamente apurados e fuga rápida, exigindo rastreamento paciente.
- **Javali Rei de Ferro (`legendary_iron_boar`):** Javali enorme de pelagem escura e presas largas; focado em investidas potentes assim que detecta o caçador.

---

## 6. Diretriz de Configuração (`src/data/animals.json`)
Ao adicionar estas espécies no `animals.json`, inclua ao menos:
- `id`, `name`, `category` (`small` | `medium` | `large` | `predator` | `legendary`)
- `carryType` (`BELT_SMALL` | `CARRY_HANDS` | `STATIONARY_BUTCHER`)
- `idealWeaponClass` (`bow` | `light_rifle` | `heavy_rifle`)
- `baseHp`, `baseHideQuality` (`1` | `2` | `3`), `basePrice`
- `senses`: `{ smellSensitivity, hearingRange, sightRange, sightFov }`
- `behaviorFlags`: `{ packHunter, ambushPredator, chargesOnThreat, nocturnal, attractedByEntrails, immuneToHideDamage }`