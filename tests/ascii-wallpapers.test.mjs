import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { after } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = mkdtempSync(join(tmpdir(), "mailflare-wallpapers-"));
after(() => rmSync(outDir, { recursive: true, force: true }));

await build({
	entryPoints: [
		join(root, "src/components/ascii/wallpapers/wallpaper-catalog.ts"),
		join(root, "src/components/ascii/wallpapers/wallpaper-preferences.ts"),
	],
	outdir: outDir,
	bundle: true,
	platform: "node",
	format: "esm",
	outExtension: { ".js": ".mjs" },
	logLevel: "silent",
});

const catalog = await import(pathToFileURL(join(outDir, "wallpaper-catalog.mjs")).href);
const prefs = await import(pathToFileURL(join(outDir, "wallpaper-preferences.mjs")).href);
const engineSource = readFileSync(join(root, "src/components/ascii/wallpapers/wallpaper-scenes-engine.js"), "utf8");

test("wallpaper catalog contains all 110 themes with valid hex palettes and categories", () => {
	assert.equal(catalog.WALLPAPER_THEMES.length, 110);
	const categoryIds = new Set(catalog.WALLPAPER_CATEGORIES.map((c) => c.id));
	const hexColorKeys = ["sky", "floor", "beam", "chrome", "panel", "card", "fg", "muted", "border", "accent", "ink", "glyph"];

	for (const theme of catalog.WALLPAPER_THEMES) {
		assert.ok(categoryIds.has(theme.category), `invalid category ${theme.category} on ${theme.id}`);
		for (const key of hexColorKeys) {
			assert.match(theme[key], /^#[0-9a-f]{6}$/i, `${theme.id}.${key} is not valid 6-digit hex: ${theme[key]}`);
		}
		assert.ok(
			new RegExp(`\\b${theme.id}\\s*:\\s*\\{`).test(engineSource),
			`scene renderer missing for theme ${theme.id}`,
		);
	}
});

test("validateWallpaperPreferences clamps ranges, deduplicates favorites, and rejects invalid values", () => {
	const cleaned = prefs.validateWallpaperPreferences({
		id: "not-a-theme",
		intensity: 999,
		glassOpacity: 5,
		customDim: 200,
		glyphs: "invalid",
		scale: "giant",
		recolor: false,
		paused: true,
		favorites: ["aurora", "aurora", "clouds", "invalid-id"],
	});

	assert.equal(cleaned.id, "none");
	assert.equal(cleaned.intensity, 100);
	assert.equal(cleaned.glassOpacity, 45);
	assert.equal(cleaned.customDim, 85);
	assert.equal(cleaned.glyphs, "ascii");
	assert.equal(cleaned.scale, "normal");
	assert.equal(cleaned.recolor, false);
	assert.equal(cleaned.paused, true);
	assert.deepEqual(cleaned.favorites, ["aurora", "clouds"]);
});

test("wallpaperBootstrapScript parses cleanly as JavaScript", () => {
	assert.doesNotThrow(() => new Function(prefs.wallpaperBootstrapScript));
});

test("wallpaper shell is mounted only on workspace layouts and excluded from admin, auth, and landing", () => {
	const included = [
		"src/app/(dashboard)/layout.tsx",
		"src/app/(calendar)/layout.tsx",
		"src/app/(drive)/layout.tsx",
		"src/app/(settings)/layout.tsx",
	];
	const excluded = [
		"src/app/(admin)/layout.tsx",
		"src/app/(auth)/login/page.tsx",
		"src/app/page.tsx",
	];

	for (const rel of included) {
		const content = readFileSync(join(root, rel), "utf8");
		assert.ok(content.includes("data-wallpaper-shell"), `${rel} missing data-wallpaper-shell`);
		assert.ok(content.includes("AsciiWallpaperLayer"), `${rel} missing AsciiWallpaperLayer`);
		assert.ok(content.includes("ThemeCustomizerButton"), `${rel} missing ThemeCustomizerButton`);
	}

	for (const rel of excluded) {
		const content = readFileSync(join(root, rel), "utf8");
		assert.ok(!content.includes("data-wallpaper-shell"), `${rel} should not mount wallpaper shell`);
		assert.ok(!content.includes("AsciiWallpaperLayer"), `${rel} should not mount AsciiWallpaperLayer`);
	}
});

test("readWallpaperPreferences and resolveActiveWallpaperTheme return referentially stable snapshots for useSyncExternalStore", () => {
	const store = new Map();
	const prevWindow = globalThis.window;
	const prevStorage = globalThis.localStorage;
	const prevCustomEvent = globalThis.CustomEvent;

	globalThis.window = { dispatchEvent() {} };
	globalThis.CustomEvent = class MockCustomEvent {
		constructor(type, init) {
			this.type = type;
			this.detail = init?.detail;
		}
	};
	globalThis.localStorage = {
		getItem: (key) => (store.has(key) ? store.get(key) : null),
		setItem: (key, val) => store.set(key, String(val)),
		removeItem: (key) => store.delete(key),
	};

	try {
		// Default empty storage
		const d1 = prefs.readWallpaperPreferences();
		const d2 = prefs.readWallpaperPreferences();
		assert.strictEqual(d1, d2);

		// Saved theme via saveWallpaperPreferences
		prefs.saveWallpaperPreferences({ ...prefs.DEFAULT_WALLPAPER_PREFERENCES, id: "aurora", intensity: 80 });
		const a1 = prefs.readWallpaperPreferences();
		const a2 = prefs.readWallpaperPreferences();
		assert.strictEqual(a1, a2);
		assert.equal(a1.id, "aurora");
		assert.strictEqual(prefs.resolveActiveWallpaperTheme(a1), prefs.resolveActiveWallpaperTheme(a2));

		// Custom theme override stability
		prefs.saveWallpaperPreferences({
			...a1,
			id: "custom",
			customTheme: { light: true, sky: "#ffffff", accent: "#123456" },
		});
		const c1 = prefs.readWallpaperPreferences();
		const c2 = prefs.readWallpaperPreferences();
		assert.strictEqual(c1, c2);
		assert.strictEqual(prefs.resolveActiveWallpaperTheme(c1), prefs.resolveActiveWallpaperTheme(c2));

		// External storage update (another tab) refreshes cache cleanly and stays stable
		store.set(prefs.WALLPAPER_STORAGE_KEY, JSON.stringify({ id: "clouds", intensity: 55 }));
		const ext1 = prefs.readWallpaperPreferences();
		const ext2 = prefs.readWallpaperPreferences();
		assert.strictEqual(ext1, ext2);
		assert.equal(ext1.id, "clouds");
		assert.notStrictEqual(ext1, c1);

		// Reset back to default
		prefs.saveWallpaperPreferences(prefs.DEFAULT_WALLPAPER_PREFERENCES);
		const r1 = prefs.readWallpaperPreferences();
		const r2 = prefs.readWallpaperPreferences();
		assert.strictEqual(r1, r2);
		assert.equal(r1.id, "none");
	} finally {
		globalThis.window = prevWindow;
		globalThis.localStorage = prevStorage;
		globalThis.CustomEvent = prevCustomEvent;
	}
});
