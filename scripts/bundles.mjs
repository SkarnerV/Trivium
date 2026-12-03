import { copyFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const production = process.argv.includes("--production");
export const dist = `${root}dist/`;

export const bundles = {
	childPermissions: {
		entryPoints: [`${root}src/main/child-permissions.ts`],
		outfile: `${dist}child-permissions.mjs`,
		bundle: true,
		platform: "node",
		format: "esm",
		target: "node22",
		external: ["@earendil-works/*"],
	},
	// The pi SDK resolves its own package assets at runtime, so it stays external, as does node-pty, which loads its
	// native binaries from its own package folder.
	main: {
		entryPoints: [`${root}src/main/main.ts`],
		outfile: `${dist}main.mjs`,
		bundle: true,
		platform: "node",
		format: "esm",
		target: "node22",
		external: ["electron", "@earendil-works/*", "node-pty"],
		sourcemap: !production,
	},
	preload: {
		entryPoints: [`${root}src/preload/preload.ts`],
		outfile: `${dist}preload.cjs`,
		bundle: true,
		platform: "node",
		format: "cjs",
		external: ["electron"],
	},
	// Split so a heavy library the renderer imports on demand, such as Mermaid, loads only when needed.
	renderer: {
		entryPoints: { renderer: `${root}src/renderer/main.tsx` },
		outdir: dist,
		chunkNames: "chunks/[name]-[hash]",
		splitting: true,
		bundle: true,
		platform: "browser",
		format: "esm",
		jsx: "automatic",
		loader: { ".svg": "text" },
		sourcemap: !production,
		minify: production,
		define: { "process.env.NODE_ENV": JSON.stringify(production ? "production" : "development") },
	},
};

/** Files copied into dist as they are, keyed by their source path. */
export const statics = [
	"src/renderer/index.html",
	"src/renderer/styles.css",
	"src/assets/trivium-icon.png",
	"src/assets/trivium-icon-research.png",
	"src/assets/trivium-icon-write.png",
	"src/assets/trivium-icon.ico",
	"src/assets/trivium-icon-research.ico",
	"src/assets/trivium-icon-write.ico",
	// The Terminal tab's stylesheet, linked from index.html.
	"node_modules/@xterm/xterm/css/xterm.css",
].map((path) => ({ from: `${root}${path}`, to: `${dist}${path.split("/").pop()}` }));

export const copyStatic = (file) => copyFile(file.from, file.to);
