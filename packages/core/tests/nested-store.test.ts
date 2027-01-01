import { memoryNestedStore, nestedStoreContract } from "@satrain/testing";

nestedStoreContract("memoryNestedStore (EC-NST-37)", () => memoryNestedStore());
