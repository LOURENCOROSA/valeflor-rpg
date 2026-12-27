# Valeflor: Crônicas da Ilha

RPG 3D para navegador construído com **TypeScript**, **Vite**, **Three.js**, **postprocessing** e **Web Workers** para áudio e geração procedural de texturas.

## Destaques técnicos

- **Renderização 3D e pós-processamento:** cena construída com Three.js e pipeline `postprocessing`.
- **Processamento fora da main thread:** Web Workers dedicados para geração de texturas (`texWorker.ts`) e áudio (`audioWorker.ts`).
- **Mundo e interiores modulares:** terreno, arquitetura, interiores de construções e mina organizados em módulos independentes.
- **Gameplay estruturado:** controle de personagem, combate, NPCs e sistema de quests.

## Estrutura do projeto

```text
src/
├── engine/      # renderer, environment, assets, audio, textures, foliageTextures
├── gameplay/    # player, characterMesh, combat, npcs, quests
├── world/       # worldBuilder, terrain, nature, architecture, interiors
├── ui/          # hud, modals, styles.css
├── workers/     # audioWorker.ts, texWorker.ts
└── main.ts
```

## Como executar localmente

```bash
# Instalar dependências
npm install

# Rodar servidor de desenvolvimento
npm run dev

# Checar tipos e gerar build de produção
npm run build

# Visualizar build
npm run preview
```

## Autor

Lourenço Scopel Rosa (`@LOURENCOROSA`)
