import { defineConfig } from "tsdown";

export default defineConfig({
  clean: true,
  deps: { neverBundle: true },
  dts: false,
  entry: { cli: "src/cli.ts" },
  fixedExtension: true,
  format: ["esm"],
  outDir: "dist",
  platform: "node",
  sourcemap: true,
  target: "node22",
});
