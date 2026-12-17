import { defineConfig } from "vite";

// Relative addresses, so the build also works from a subfolder such as an itch.io page.
export default defineConfig({ base: "./", build: { chunkSizeWarningLimit: 3000 } });
