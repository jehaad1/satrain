import shadow from "@shadow-js/vite";
import type { UserConfig } from "vite";

const config: UserConfig = { plugins: [shadow()] };
export default config;
