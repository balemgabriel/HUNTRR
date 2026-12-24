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
- **Armas e variantes** (`X` alterna variantes; todas desbloqueadas para teste), com modelos 3D em primeira pessoa para arco, rifle e revólver:
  - Arco de caça / Arco recurvo (mais dano e alcance)
  - Rifle .30 (100 dano) / **Rifle Buffalo .50** (185 dano)
  - Revólver .38 (0,42s entre tiros) / **Revólver de Duelo** (0,16s entre tiros, cilindro de 8)
  - Adaga (silenciosa) e Laço (captura NPCs / monta cavalos)
  - Condição/sujeira da arma, limpeza e reabastecimento na mesa de armas do acampamento
- **HUD minimalista e painéis**: o minimapa fica sempre visível; o ícone da arma e a munição aparecem no canto inferior esquerdo **somente quando a arma está puxada** (`V`, com puxada automática ao atirar, trocar arma ou recarregar). Não há inventário, vento, hora, vida, dinheiro ou procurado fixos na tela, e o aviso de tiros/procurado no topo foi removido. `I` abre/fecha o painel de inventário, que também reúne os detalhes (dinheiro, recompensa, fama/infâmia, procurado, hora, vento, vida e bandana). `Esc` abre o menu de pausa com CONTROLES e OPÇÕES (Som `P`, Sensibilidade do mouse, Inventário `I`, Voltar ao jogo); `Tab` continua apenas liberando/capturando o mouse.
- **Povoado de Red Rock**: banco (caixa e cofre com barra de assalto), saloon, mercado, estábulo e sheriff, com NPCs, lei, cavalos montáveis/roubáveis e colisões.
- **Crime e reputação**: ações ilegais — assaltar caixa/cofre/caravana, arrombar cofre e roubar cavalo de town/law — exigem **segurar** a tecla ou o botão (`[SEGURE n]` por ~0,85s nos diálogos, `[SEGURE E]` por ~0,9s para roubar cavalo, clique esquerdo segurado no assalto a banco) e são marcadas em tom avermelhado (`--blood`) para sinalizar perigo. Bandana (`M`) esconde a identidade de testemunhas (sem recompensa/procurado, mas acumula infâmia); fama e infâmia alteram preços; crimes testemunhados geram recompensa e colocam a lei no seu encalço. Bounty hunters podem capturar/abater o fora-da-lei e cobrar a recompensa no sheriff.
- **Economia flexível**: preços variam por assentamento (Red Rock, Pine Hollow e Fort Mesa), oferta/demanda e reputação; remédio/munição são caros na cidade e peles/ouro valem muito mais em Fort Mesa. Três caravanas físicas circulam entre os povoados levando mercadorias, com preços próprios e opção de assalto.

## Controles

| Tecla | Ação |
| --- | --- |
| `WASD` | Mover / cavalgar |
| `Shift` | Correr / galope |
| `Ctrl` | Agachar |
| `V` | Puxar / embainhar arma (também puxa automaticamente ao atirar, trocar arma ou recarregar) |
| `Clique` / `Tab` | Capturar ou liberar mouse |
| `Esc` | Abrir / fechar menu de pausa (CONTROLES e OPÇÕES) |
| `I` | Abrir / fechar inventário e detalhes (dinheiro, recompensa, fama/infâmia, procurado, hora, vento, vida, bandana) |
| `P` | Ligar / desligar som |
| `E` | Interagir / montar cavalo / falar com NPC (`SEGURE E` para roubar cavalo de town/law) |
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
| `SEGURE [1–4]` / `[SEGURE E]` / clique segurado | Ações ilegais em tom avermelhado (`--blood`): assalto a caixa/cofre/caravana, arrombamento e roubo de cavalo (~0,85s nos diálogos, ~0,9s no roubo de cavalo) |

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
