import { Editor } from "@satrain/shadow";
import { render } from "@shadow-js/web";

const root = document.getElementById("root");
if (root) render(() => Editor({ preset: "blocks" }), root);
