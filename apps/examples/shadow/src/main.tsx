import "@satrain/styles/satrain.css";
import type { SatrainEditor } from "@satrain/core";
import { Editor, useEditorState } from "@satrain/shadow";
import { useSignal } from "@shadow-js/core";
import { render } from "@shadow-js/web";

function Note() {
  const [editor, receive] = useSignal<SatrainEditor | null>(null);
  const [arabic, setArabic] = useSignal(false);
  const [locked, setLocked] = useSignal(false);
  const words = useEditorState(editor, (e) => e.stats().words);
  const locale = () => (arabic() ? "ar" : "en");
  return (
    <main lang={locale()} dir={arabic() ? "rtl" : "ltr"}>
      <h1>{arabic() ? "ملاحظة" : "Note"}</h1>
      <button type="button" onClick={() => setArabic(!arabic())}>
        {arabic() ? "English" : "العربية"}
      </button>
      <label>
        <input type="checkbox" checked={locked()} onChange={() => setLocked(!locked())} />
        {arabic() ? "للقراءة فقط" : "Read only"}
      </label>
      <Editor
        editor={receive}
        locale={locale}
        mode={locked() ? "readOnly" : "edit"}
        content="Welcome! أهلا بك"
        contentType="text"
        toolbar
        styles={false}
      />
      <output>
        {arabic() ? "عدد الكلمات" : "Words"} {words() ?? 0}
      </output>
    </main>
  );
}

const host = document.getElementById("app");
if (host) render(() => <Note />, host);
