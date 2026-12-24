# WESTRRN — Contratos dos módulos (Fase Velho Oeste)

Projeto: `D:\HUNTRR` (Three.js + Vite + TypeScript, renomeado de HUNTRR para WESTRRN).
Estética: low/medium poly retrô, `MeshLambertMaterial({ flatShading: true })`, paleta quente de madeira/adobe/ferro, texturas bitmap `NearestFilter`. Ver `src/entities/Camp.ts` e `src/entities/animalModels.ts` como referência de estilo.

## Constantes compartilhadas
- `terrainSize = 260`, jogável em `[-126, 126]`.
- Centro do povoado: `(62, -52)`, platô plano raio `26`, altura `1.2`.
- Acampamento do Caçador: `(-6, 4)` (fogueira em `(-4.5, 4.2)`), bem longe da cidade.
- Callback de terreno: `getGroundHeight: (x: number, z: number) => number`.

## Convenção de raycast
Todo objeto clicável/atirável deve propagar `userData` até a raiz:
- NPCs: `userData.npcId = number` (inteiro único positivo)
- Cavalos: `userData.horseId = number` (inteiro único positivo)
- Animais (já existem): `userData.animalId = number`

## `src/entities/Town.ts`
```ts
export interface Collider { minX: number; maxX: number; minZ: number; maxZ: number }

export interface TownInteractable {
  id: 'bank_teller' | 'bank_vault' | 'store_shop' | 'store_sell' |
      'saloon_bar' | 'saloon_room' | 'sheriff_desk' | 'stable_buy';
  label: string;
  position: THREE.Vector3;
  radius: number;
}

export interface TownMapMarker { label: string; x: number; z: number; color: string }

export interface TownSpawn {
  teller: THREE.Vector3;
  guard: THREE.Vector3;
  sheriff: THREE.Vector3;
  bartender: THREE.Vector3;
  merchant: THREE.Vector3;
  stablehand: THREE.Vector3;
  townsfolk: THREE.Vector3[];
  lawmen: THREE.Vector3[];
  horses: THREE.Vector3[];
}

export class Town {
  readonly group: THREE.Group;
  readonly center: THREE.Vector3;
  readonly colliders: Collider[];
  readonly interactables: TownInteractable[];
  readonly markers: TownMapMarker[];
  readonly spawns: TownSpawn;
  readonly townRadius = 26;
  constructor(getGroundHeight: (x: number, z: number) => number);
  isInTown(x: number, z: number): boolean;
  resolveCollision(pos: THREE.Vector3, radius?: number): void;
  getNearbyInteractable(pos: THREE.Vector3): TownInteractable | null;
}
```
- 5 prédios entráveis com vão de porta na fachada voltada para a rua (colisores apenas nas paredes, NÃO na porta): BANK, SALOON, MERCADO, SHERIFF, ESTABULO.
- Rua principal ao longo de Z (x local 0), calçadas de madeira em x local ±7.5, postes de amarração, bebedouro, lamparinas, letreiros com texto (canvas texture `NearestFilter`).
- Interior do banco: balcão do caixa + cofre (porta de ferro) no fundo; saloon: bar; mercado: prateleiras; sheriff: mesa + cartaz de procurado.
- `resolveCollision` empurra `pos` (XZ) para fora dos AABBs pelo menor eixo de penetração; não altera Y.
- `getNearbyInteractable` retorna o mais próximo dentro do `radius`.

## `src/entities/Horse.ts`
```ts
export type HorseRole = 'wild' | 'town' | 'stable' | 'law' | 'player';

export class Horse {
  readonly id: number;
  readonly group: THREE.Group;
  readonly role: HorseRole;
  owner: 'none' | 'player' | 'town' | 'law';
  stolen: boolean;
  tamed: boolean;
  mounted: boolean;
  health: number;
  dead: boolean;
  buckTimer: number;
  readonly position: THREE.Vector3; // alias para group.position
  constructor(role: HorseRole, position: THREE.Vector3,
              getGroundHeight: (x: number, z: number) => number,
              opts?: { saddle?: boolean; seed?: number });
  mount(): void;
  dismount(): void;
  takeDamage(amount: number): void;
  update(dt: number, time: number, playerPos: THREE.Vector3, followPlayer: boolean): void;
}
```
- Modelo procedural: corpo, pescoço, cabeça/focinho/orelhas, crina, cauda, 4 patas articuladas, sela e rédeas quando `saddle`.
- Animação: respiração/idle, caminhada/trote quando se move, quica da cauda, relincho de cabeça; `buckTimer > 0` = corcoveio (cavalo selvagem recém-montado).
- `owner='player'` e `!mounted` e `followPlayer` → segue o jogador a ~3.5m de distância.
- Morto: tomba de lado suavemente.

## `src/entities/Npc.ts`
```ts
export type NpcRole = 'teller' | 'guard' | 'sheriff' | 'lawman' | 'bartender' | 'merchant' | 'stablehand' | 'townsperson';

export interface NpcContext {
  dt: number;
  playerPos: THREE.Vector3;
  wantedLevel: number;
  alarmActive: boolean;
  canSeePlayer: (pos: THREE.Vector3) => boolean;
  onShootPlayer: (damage: number, from: THREE.Vector3) => void;
  resolveCollision: (pos: THREE.Vector3, radius?: number) => void;
  getGroundHeight: (x: number, z: number) => number;
}

export class Npc {
  readonly id: number;
  readonly group: THREE.Group;
  readonly role: NpcRole;
  readonly name: string;
  readonly position: THREE.Vector3;
  health: number;
  dead: boolean;
  state: 'IDLE' | 'WANDER' | 'FLEE' | 'COMBAT' | 'DEAD';
  hostile: boolean;
  tiedUp: boolean;
  dialogue: string[];
  constructor(role: NpcRole, name: string, position: THREE.Vector3,
              getGroundHeight: (x: number, z: number) => number, seed?: number);
  takeDamage(amount: number): void;
  tieUp(): void;
  alertCrime(): void;
  update(ctx: NpcContext): void;
}
```
- Modelo procedural de vaqueiro/cidadão: botas, pernas, tronco, colete, braços, cabeça, chapéu de aba larga, lenço; revólver para `sheriff`/`lawman`/`guard`.
- `alertCrime()` faz `FLEE` para civis; `lawman`/`sheriff` ficam `hostile` e entram `COMBAT` quando `wantedLevel > 0` ou `alarmActive`.
- `COMBAT`: aproxima até ~24m, mantém distância, atira com cooldown ~2.2s se `canSeePlayer`, dano 8..14 (maior com wanted alto) via `onShootPlayer`.
- `tieUp()` (laço): imobiliza o NPC (`tiedUp = true`, `COMBAT`/`FLEE` interrompidos, pose de joelhos/amaarrado).
- Morto: tomba com animação suave, para de agir.

## `src/systems/DialogueSystem.ts`
```ts
export interface DialogueOption { key: string; label: string; disabled?: boolean; danger?: boolean }
export interface DialogueData {
  title: string;
  body: string;
  options: DialogueOption[];
  onSelect: (index: number) => void;
}
export class DialogueSystem {
  readonly active: boolean;
  constructor(onOpen?: () => void, onClose?: () => void);
  open(data: DialogueData): void;
  close(): void;
  update(dt: number): void; // avança o hold das opções danger
  handleKey(code: string): boolean; // true se consumiu a tecla
  handleKeyUp(code: string): boolean; // cancela hold ao soltar a tecla
  setBody(text: string): void;
}
```
- Renderiza `#dialogue` no DOM (cria o elemento se não existir), com título, texto e botões clicáveis + atalhos `Digit1`..`Digit4` e `Escape`.
- `onOpen`/`onClose` são chamados para bloquear/liberar captura do mouse.
- Opções com `danger: true` (ações ilegais) aparecem como `[SEGURE n]` com barra de progresso em tom avermelhado (`--blood`) e exigem segurar o botão/tecla por `DANGER_HOLD_SECONDS = 0.85`s; soltar antes cancela a ação.

## `src/systems/EconomySystem.ts` (já implementado)
`money`, `bounty`, `wantedLevel` (0..5), `heat`, `commitCrime(type, witnessed, bountyValue)`, `triggerAlarm()`, `payBounty()`, `clearWanted()`, `update(dt, lawSeeingPlayer, playerFarFromTown)`, `render()`.
