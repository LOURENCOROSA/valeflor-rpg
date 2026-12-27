import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks: {
          three: ['three'],
          postprocessing: ['postprocessing'],
          world: [
            './src/world/terrain.ts',
            './src/world/architecture.ts',
            './src/world/nature.ts',
            './src/world/mineInterior.ts',
            './src/world/buildingInteriors.ts',
            './src/world/worldBuilder.ts',
          ],
          gameplay: [
            './src/gameplay/characterMesh.ts',
            './src/gameplay/player.ts',
            './src/gameplay/npcs.ts',
            './src/gameplay/combat.ts',
            './src/gameplay/quests.ts',
          ],
          ui: ['./src/ui/hud.ts', './src/ui/modals.ts'],
        },
      },
    },
  },
});
