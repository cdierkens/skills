import { defineConfig } from "tsdown";

export default defineConfig({
  entry: { cli: "src/cli.ts" },
  outDir: "dist",
  format: ["esm"],
  platform: "node",
  target: "node22",
  fixedExtension: true,
  clean: true,
  dts: false,
  sourcemap: true,
  deps: { neverBundle: true },
});
