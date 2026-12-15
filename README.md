# HUNTRR

Protótipo de jogo de caça em primeira pessoa (Three.js + Vite + TypeScript), com estética low-poly/bitmap e atmosfera retrô.

## Funcionalidades atuais

- Mundo em floresta com terreno procedural, neblina, árvores variadas, arbustos e plantas coletáveis
- Acampamento (hub) com:
  - Tenda (dormir/passar tempo)
  - Mesa de processamento (esfolar/entranhas)
  - Mesa de armas (trocar arco/rifle e limpar arma)
  - Fogueira interativa com luz dinâmica (acender/apagar/descansar)
  - Pilha de lenha
- Armas:
  - **Arco**: segurar para puxar, soltar para disparar (tensão/fadiga)
  - **Rifle**: disparo direto
  - Condição/sujeira da arma (limpeza no acampamento)
- Animais iniciais: coelho, lebre, cervo e alce
- Loop básico de caça: abater, coletar carcaça, processar no acampamento

## Controles

- `WASD` mover
- `Shift` correr
- `Ctrl` agachar
- `Mouse` olhar (quando capturado)
- `Clique` / `Tab` capturar ou liberar mouse
- `Esc` liberar mouse
- `E` interagir
- `F` acender/apagar fogueira (perto da fogueira)
- `1` arco
- `2` rifle
- `R` limpar arma (na mesa de armas)
- Clique esquerdo: atirar (rifle) / puxar e soltar (arco)

## Desenvolvimento local

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
npm run preview
```

## Deploy na Vercel

1. Suba este projeto para um repositório no GitHub.
2. Na Vercel, clique em **Add New Project** e importe o repositório.
3. Configure:
   - **Framework Preset:** Vite
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
4. Deploy.

Também funciona com as configurações padrão da Vercel para projetos Vite.

## Estrutura (resumo)

- `src/core` - engine, input, eventos, noise
- `src/entities` - jogador, animais, acampamento, fogueira
- `src/systems` - inventário e armas
- `src/shaders` - pós-processamento retrô
- `Markdowns` - GDD e notas de design
