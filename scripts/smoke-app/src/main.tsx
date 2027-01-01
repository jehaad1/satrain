import "@satrain/styles/satrain.css";
import { scriptedProvider } from "@satrain/ai";
import { yjsSync } from "@satrain/collab";
import { build, createEditor } from "@satrain/core";
import { memoryDatabaseAdapter } from "@satrain/database";
import { checkDomProps } from "@satrain/expo";
import { DomEditor } from "@satrain/expo/dom";
import { fromDocx, tableToCsv, toDocx } from "@satrain/export";
import { Editor } from "@satrain/react";
import { Content } from "@satrain/react/ssr";
import { createRoot } from "react-dom/client";

const doc = build.doc(
  build.h(1, build.text("Smoke")),
  build.p(build.text("Installed from tarballs.")),
);
const out = toDocx(doc);
void fromDocx(out.bytes);
void tableToCsv;
void memoryDatabaseAdapter;
void scriptedProvider;
void yjsSync;
void checkDomProps;
void DomEditor;
void createEditor;

createRoot(document.getElementById("root") as HTMLElement).render(
  <>
    <Editor preset="blocks" content={doc} />
    <Content content={doc} />
  </>,
);
