import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';
// "single" builds one HTML file you can open or send to someone.
export default defineConfig(({ mode }) => ({ base: './', plugins: [react(), ...(mode === 'single' ? [viteSingleFile()] : [])], build: { outDir: mode === 'single' ? 'dist-single' : 'dist' } }));
