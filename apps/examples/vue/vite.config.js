import vue from "@vitejs/plugin-vue";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [
    // The one line Vue needs: the tag is an element, not a component.
    vue({ template: { compilerOptions: { isCustomElement: (tag) => tag === "satrain-editor" } } }),
  ],
});
