<script setup>
import "@satrain/element";
import { ref } from "vue";

const note = ref("<h1>A note</h1><p>Written in Vue.</p>");
const dark = ref(false);
const shown = ref(true);
</script>

<template>
  <p>
    <button @click="dark = !dark">Theme</button>
    <button @click="shown = !shown">{{ shown ? "Hide" : "Show" }}</button>
    <button @click="note = ''">Clear</button>
  </p>
  <satrain-editor v-if="shown" v-model="note" format="html" :theme="dark ? 'dark' : 'light'" />
  <pre>{{ note }}</pre>
</template>
