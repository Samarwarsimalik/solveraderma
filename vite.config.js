import { defineConfig } from 'vite';
export default defineConfig({ server: { proxy: { '/api':'http://localhost:4000', '/media':'http://localhost:4000', '/skin-studio':'http://localhost:4000' } } });
