import "@satrain/styles/satrain.css";
import { build, type JSONObject } from "@satrain/core";
import { Button, LazyEditor } from "@satrain/react";
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { useLook } from "./look-control.tsx";
import { Page, Readout } from "./page.tsx";
import { say } from "./words.ts";

/** 300 rows, one editor at a time: each row is static `<Content>` until the user shows intent. */
const ROWS = 300;
const GUESTS = [
  say("Stayed two nights, slept like a stone.", "بقينا ليلتين ونمنا بعمق."),
  say("The bread in the morning, please never change it.", "خبز الصباح، رجاء لا تغيروه أبدا."),
  say("Our daughter named the cat. It is Captain now.", "ابنتنا سمت القطة، واسمها الآن قبطان."),
  say("Rain for three days and we did not mind.", "أمطرت ثلاثة أيام ولم ننزعج."),
  say("We come back in spring, same room.", "نعود في الربيع، في الغرفة نفسها."),
  say("Thank you for the maps and the soup.", "شكرا على الخرائط والشوربة."),
];
const seed = (i: number): JSONObject =>
  build.doc(build.p(build.text(GUESTS[i % GUESTS.length] ?? "")));

function App(): React.JSX.Element {
  const [rows, setRows] = useState<readonly JSONObject[]>(() =>
    Array.from({ length: ROWS }, (_, i) => seed(i)),
  );
  const look = useLook();
  const [commits, setCommits] = useState(0);
  return (
    <Page title={say("Guest book", "دفتر الضيوف")} look={look} parts>
      <ul className="pg-list pg-rows">
        {rows.map((row, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: fixed list of rows
          <li key={i}>
            <LazyEditor
              label={`Row ${i}`}
              content={row}
              locale={look.locale}
              theme={look.theme}
              onCommit={(json) => {
                setCommits((c) => c + 1);
                setRows((r) => r.map((x, j) => (j === i ? json : x)));
              }}
            />
          </li>
        ))}
      </ul>
      <Button variant="outline">{say("Sign the book", "اكتب في الدفتر")}</Button>
      <Readout label="Commits">{commits}</Readout>
    </Page>
  );
}

const root = document.getElementById("root");
if (root)
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
