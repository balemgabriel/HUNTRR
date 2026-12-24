# WESTRRN

Protótipo jogável de Velho Oeste em primeira pessoa (Three.js + Vite + TypeScript), com estética low-poly/bitmap e atmosfera retrô: caça, povoado, cavalos, assaltos, crime/disguise, fama/infâmia e economia regional com caravanas.

## Vocações

Ao iniciar, escolha uma vocação — ela define **apenas** o ponto de spawn e o kit inicial:

| Vocação | Spawn | Kit inicial |
| --- | --- | --- |
| **Bounty Hunter** | Perto de Red Rock | Laço, adaga, revólver .38, cavalo, $45 e um fora-da-lei marcado nos arredores |
| **Caçador** | Acampamento isolado na floresta | Arco de caça, rifle .30, carruagem, $30 |
| **Trader** | Perto da cidade | Carruagem, cavalo selado, revólver .38, $180 |

## Funcionalidades

- **Mundo e caça**: terreno procedural, vento/cheiro, rastreamento, animais (coelho, lebre, cervo, alce), carcaças, carruagem (até 5 carcaças), mini-mapa e minigame de esfolar com corte/interpolação orgânica na mesa de açougue.
- **Armas e variantes** (`X` alterna variantes; todas desbloqueadas para teste):
  - Arco de caça / Arco recurvo (mais dano e alcance)
  - Rifle .30 (100 dano) / **Rifle Buffalo .50** (185 dano)
  - Revólver .38 (0,42s entre tiros) / **Revólver de Duelo** (0,16s entre tiros, cilindro de 8)
  - Adaga (silenciosa) e Laço (captura NPCs / monta cavalos)
  - Condição/sujeira da arma, limpeza e reabastecimento na mesa de armas do acampamento
- **Povoado de Red Rock**: banco (caixa e cofre com barra de assalto), saloon, mercado, estábulo e sheriff, com NPCs, lei, cavalos montáveis/roubáveis e colisões.
- **Crime e reputação**: bandana (`M`) esconde a identidade de testemunhas (sem recompensa/procurado, mas acumula infâmia); fama e infâmia alteram preços; crimes testemunhados geram recompensa e colocam a lei no seu encalço. Bounty hunters podem capturar/abater o fora-da-lei e cobrar a recompensa no sheriff.
- **Economia flexível**: preços variam por assentamento (Red Rock, Pine Hollow e Fort Mesa), oferta/demanda e reputação; remédio/munição são caros na cidade e peles/ouro valem muito mais em Fort Mesa. Três caravanas físicas circulam entre os povoados levando mercadorias, com preços próprios e opção de assalto.

## Controles

| Tecla | Ação |
| --- | --- |
| `WASD` | Mover / cavalgar |
| `Shift` | Correr / galope |
| `Ctrl` | Agachar |
| `V` | Instinto (visão de rastros) |
| `Clique` / `Tab` | Capturar ou liberar mouse |
| `Esc` | Liberar mouse |
| `E` | Interagir / montar cavalo / falar com NPC |
| `G` | Desmontar / soltar animal carregado |
| `H` | Puxar/soltar carruagem |
| `F` | Fogueira / vender peles em Fort Mesa |
| `B` | Soltar isca |
| `1`–`5` | Arco, rifle, revólver, adaga, laço |
| `X` | Alternar variante da arma equipada |
| `Q` | Trocar munição |
| `R` | Recarregar |
| `C` | Limpar/reabastecer na mesa de armas |
| `T` | Usar remédio |
| `M` | Colocar/tirar bandana |
| `Clique esquerdo` | Atirar / puxar e soltar arco / segurar para assaltar |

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

- `src/core` - engine, input, eventos, ruído
- `src/entities` - jogador, animais, acampamento, fogueira, povoado, cavalos, NPCs
- `src/systems` - inventário, armas, economia, diálogos, menu de vocações, comércio/economia regional
- `src/shaders` - pós-processamento retrô
- `Markdowns` - GDD, contratos e notas de design
