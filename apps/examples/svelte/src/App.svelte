<script>
import "@satrain/element";

let note = $state("<h1>A note</h1><p>Written in Svelte.</p>");
let dark = $state(false);
let shown = $state(true);
</script>

<p>
  <button onclick={() => (dark = !dark)}>Theme</button>
  <button onclick={() => (shown = !shown)}>{shown ? "Hide" : "Show"}</button>
  <button onclick={() => (note = "")}>Clear</button>
</p>
{#if shown}
  <satrain-editor
    format="html"
    theme={dark ? "dark" : "light"}
    value={note}
    oninput={(event) => (note = event.currentTarget.value)}
  ></satrain-editor>
{/if}
<pre>{note}</pre>
