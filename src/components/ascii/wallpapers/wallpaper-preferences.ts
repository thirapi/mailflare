import {
	getWallpaperTheme,
	isWallpaperThemeId,
	type WallpaperGlyphMode,
	type WallpaperScale,
	type WallpaperTheme,
} from "./wallpaper-catalog";

export const WALLPAPER_STORAGE_KEY = "mailflare-wallpaper";
export const WALLPAPER_CHANGED_EVENT = "mailflare:wallpaper-changed";

export type CustomWallpaperThemeOverride = Partial<
	Pick<
		WallpaperTheme,
		"light" | "sky" | "floor" | "beam" | "chrome" | "panel" | "card" | "fg" | "muted" | "border" | "accent" | "ink" | "glyph"
	>
> & {
	pal?: string[];
};

export type WallpaperSnapshot = {
	id: string;
	light: boolean;
	sky: string;
	floor: string;
	beam: string;
	chrome: string;
	panel: string;
	card: string;
	fg: string;
	muted: string;
	border: string;
	accent: string;
	ink: string;
	glyph: string;
};

export type WallpaperPreferences = {
	id: "none" | string;
	intensity: number;
	glassOpacity: number;
	paused: boolean;
	recolor: boolean;
	glyphs: WallpaperGlyphMode;
	scale: WallpaperScale;
	favorites: string[];
	customMode: "ascii" | "picture";
	customDim: number;
	customTheme: CustomWallpaperThemeOverride | null;
	snapshot?: WallpaperSnapshot | null;
};

export const DEFAULT_WALLPAPER_PREFERENCES: WallpaperPreferences = {
	id: "none",
	intensity: 90,
	glassOpacity: 86,
	paused: false,
	recolor: true,
	glyphs: "ascii",
	scale: "normal",
	favorites: [],
	customMode: "ascii",
	customDim: 25,
	customTheme: null,
};

let cachedRaw: string | null = null;
let cachedPreferences: WallpaperPreferences = DEFAULT_WALLPAPER_PREFERENCES;
let memoryPreferences: WallpaperPreferences | null = null;
const resolvedThemeCache = new WeakMap<WallpaperPreferences, WallpaperTheme | null>();

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
	if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
	return Math.min(max, Math.max(min, Math.round(value)));
}

function isGlyphMode(value: unknown): value is WallpaperGlyphMode {
	return value === "ascii" || value === "braille" || value === "blocks" || value === "katakana";
}

function isScaleMode(value: unknown): value is WallpaperScale {
	return value === "fine" || value === "normal" || value === "chunky";
}

const HEX_COLOR_KEYS = [
	"sky",
	"floor",
	"beam",
	"chrome",
	"panel",
	"card",
	"fg",
	"muted",
	"border",
	"accent",
	"ink",
	"glyph",
] as const;

function sanitizeCustomTheme(raw: unknown): CustomWallpaperThemeOverride | null {
	if (!raw || typeof raw !== "object") return null;
	const obj = raw as Record<string, unknown>;
	const out: CustomWallpaperThemeOverride = {};
	if (typeof obj.light === "boolean") out.light = obj.light;
	for (const key of HEX_COLOR_KEYS) {
		const value = obj[key];
		if (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)) {
			out[key] = value;
		}
	}
	if (Array.isArray(obj.pal)) {
		const pal = obj.pal.filter((c): c is string => typeof c === "string" && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 8);
		if (pal.length >= 2) out.pal = pal;
	}
	return Object.keys(out).length > 0 ? out : null;
}

export function validateWallpaperPreferences(raw: unknown): WallpaperPreferences {
	const input = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
	const rawId = input.id;
	const id = rawId === "none" ? "none" : isWallpaperThemeId(rawId) ? rawId : "none";
	const rawFavorites = Array.isArray(input.favorites) ? input.favorites : [];
	const favorites = [...new Set(rawFavorites.filter((item): item is string => isWallpaperThemeId(item)))];

	return {
		id,
		intensity: clampNumber(input.intensity, 15, 100, DEFAULT_WALLPAPER_PREFERENCES.intensity),
		glassOpacity: clampNumber(input.glassOpacity, 45, 98, DEFAULT_WALLPAPER_PREFERENCES.glassOpacity),
		paused: typeof input.paused === "boolean" ? input.paused : DEFAULT_WALLPAPER_PREFERENCES.paused,
		recolor: typeof input.recolor === "boolean" ? input.recolor : DEFAULT_WALLPAPER_PREFERENCES.recolor,
		glyphs: isGlyphMode(input.glyphs) ? input.glyphs : DEFAULT_WALLPAPER_PREFERENCES.glyphs,
		scale: isScaleMode(input.scale) ? input.scale : DEFAULT_WALLPAPER_PREFERENCES.scale,
		favorites,
		customMode: input.customMode === "picture" ? "picture" : "ascii",
		customDim: clampNumber(input.customDim, 0, 85, DEFAULT_WALLPAPER_PREFERENCES.customDim),
		customTheme: sanitizeCustomTheme(input.customTheme),
	};
}

export function resolveActiveWallpaperTheme(prefs: WallpaperPreferences): WallpaperTheme | null {
	if (resolvedThemeCache.has(prefs)) {
		return resolvedThemeCache.get(prefs) ?? null;
	}
	let resolved: WallpaperTheme | null = null;
	if (prefs.id !== "none") {
		const base = getWallpaperTheme(prefs.id);
		if (base) {
			resolved =
				base.id === "custom" && prefs.customTheme
					? {
							...base,
							...prefs.customTheme,
							id: base.id,
							name: base.name,
							category: base.category,
							isUpload: base.isUpload,
						}
					: base;
		}
	}
	resolvedThemeCache.set(prefs, resolved);
	return resolved;
}

function toSnapshot(theme: WallpaperTheme | null): WallpaperSnapshot | null {
	if (!theme) return null;
	return {
		id: theme.id,
		light: theme.light,
		sky: theme.sky,
		floor: theme.floor,
		beam: theme.beam,
		chrome: theme.chrome,
		panel: theme.panel,
		card: theme.card,
		fg: theme.fg,
		muted: theme.muted,
		border: theme.border,
		accent: theme.accent,
		ink: theme.ink,
		glyph: theme.glyph,
	};
}

const WP_CSS_VARS = [
	"--wp-sky",
	"--wp-floor",
	"--wp-beam",
	"--wp-chrome",
	"--wp-panel",
	"--wp-card",
	"--wp-fg",
	"--wp-muted",
	"--wp-border",
	"--wp-accent",
	"--wp-ink",
	"--wp-glyph",
	"--wp-glass",
] as const;

export function applyWallpaperAttributes(prefs: WallpaperPreferences): void {
	if (typeof document === "undefined") return;
	const root = document.documentElement;
	const theme = resolveActiveWallpaperTheme(prefs);
	if (!theme) {
		delete root.dataset.wallpaper;
		delete root.dataset.wallpaperTone;
		delete root.dataset.wallpaperRecolor;
		for (const cssVar of WP_CSS_VARS) {
			root.style.removeProperty(cssVar);
		}
		return;
	}

	root.dataset.wallpaper = theme.id;
	root.dataset.wallpaperTone = theme.light ? "light" : "dark";
	root.dataset.wallpaperRecolor = prefs.recolor ? "on" : "off";
	root.style.setProperty("--wp-sky", theme.sky);
	root.style.setProperty("--wp-floor", theme.floor);
	root.style.setProperty("--wp-beam", theme.beam);
	root.style.setProperty("--wp-chrome", theme.chrome);
	root.style.setProperty("--wp-panel", theme.panel);
	root.style.setProperty("--wp-card", theme.card);
	root.style.setProperty("--wp-fg", theme.fg);
	root.style.setProperty("--wp-muted", theme.muted);
	root.style.setProperty("--wp-border", theme.border);
	root.style.setProperty("--wp-accent", theme.accent);
	root.style.setProperty("--wp-ink", theme.ink);
	root.style.setProperty("--wp-glyph", theme.glyph);
	root.style.setProperty("--wp-glass", `${prefs.glassOpacity}%`);
}

export function readWallpaperPreferences(): WallpaperPreferences {
	if (typeof window === "undefined") return DEFAULT_WALLPAPER_PREFERENCES;
	try {
		const raw = localStorage.getItem(WALLPAPER_STORAGE_KEY);
		if (raw === null) {
			if (memoryPreferences !== null) return memoryPreferences;
			cachedRaw = null;
			cachedPreferences = DEFAULT_WALLPAPER_PREFERENCES;
			return cachedPreferences;
		}
		if (raw === cachedRaw) {
			return cachedPreferences;
		}
		const parsed = validateWallpaperPreferences(JSON.parse(raw));
		cachedRaw = raw;
		cachedPreferences = parsed;
		memoryPreferences = null;
		return cachedPreferences;
	} catch {
		return memoryPreferences ?? cachedPreferences;
	}
}

export function saveWallpaperPreferences(next: WallpaperPreferences): WallpaperPreferences {
	const validated = validateWallpaperPreferences(next);
	const isDefault =
		validated.id === "none" &&
		validated.favorites.length === 0 &&
		!validated.customTheme &&
		validated.intensity === DEFAULT_WALLPAPER_PREFERENCES.intensity &&
		validated.glassOpacity === DEFAULT_WALLPAPER_PREFERENCES.glassOpacity &&
		validated.recolor === DEFAULT_WALLPAPER_PREFERENCES.recolor &&
		validated.glyphs === DEFAULT_WALLPAPER_PREFERENCES.glyphs &&
		validated.scale === DEFAULT_WALLPAPER_PREFERENCES.scale &&
		validated.paused === DEFAULT_WALLPAPER_PREFERENCES.paused &&
		validated.customMode === DEFAULT_WALLPAPER_PREFERENCES.customMode &&
		validated.customDim === DEFAULT_WALLPAPER_PREFERENCES.customDim;
	const result = isDefault ? DEFAULT_WALLPAPER_PREFERENCES : validated;
	const theme = resolveActiveWallpaperTheme(result);
	const persisted: WallpaperPreferences = {
		...result,
		snapshot: toSnapshot(theme),
	};
	try {
		if (isDefault) {
			localStorage.removeItem(WALLPAPER_STORAGE_KEY);
			cachedRaw = null;
			cachedPreferences = DEFAULT_WALLPAPER_PREFERENCES;
			memoryPreferences = null;
		} else {
			const serialized = JSON.stringify(persisted);
			localStorage.setItem(WALLPAPER_STORAGE_KEY, serialized);
			cachedRaw = serialized;
			cachedPreferences = result;
			memoryPreferences = null;
		}
	} catch {
		// Private browsing or quota errors still apply in-memory for the current tab.
		cachedRaw = null;
		memoryPreferences = result;
		cachedPreferences = result;
	}
	applyWallpaperAttributes(result);
	if (typeof window !== "undefined") {
		window.dispatchEvent(new CustomEvent(WALLPAPER_CHANGED_EVENT, { detail: result }));
	}
	return result;
}

export function updateWallpaperPreferences(patch: Partial<WallpaperPreferences>): WallpaperPreferences {
	const current = readWallpaperPreferences();
	return saveWallpaperPreferences({ ...current, ...patch });
}

export function toggleWallpaperFavorite(id: string): WallpaperPreferences {
	const current = readWallpaperPreferences();
	if (!isWallpaperThemeId(id)) return current;
	const exists = current.favorites.includes(id);
	const favorites = exists
		? current.favorites.filter((item) => item !== id)
		: [...current.favorites, id];
	return saveWallpaperPreferences({ ...current, favorites });
}

// Runs in <head> before paint using the cached palette snapshot so workspace shells never flash.
export const wallpaperBootstrapScript = `(() => {
	try {
		const raw = localStorage.getItem("mailflare-wallpaper");
		if (!raw) return;
		const p = JSON.parse(raw);
		if (!p || !p.id || p.id === "none" || !p.snapshot) return;
		const r = document.documentElement;
		const s = p.snapshot;
		r.dataset.wallpaper = String(p.id);
		r.dataset.wallpaperTone = s.light ? "light" : "dark";
		r.dataset.wallpaperRecolor = p.recolor === false ? "off" : "on";
		const glass = Number.isFinite(p.glassOpacity) ? Math.min(98, Math.max(45, Math.round(p.glassOpacity))) : 86;
		r.style.setProperty("--wp-glass", glass + "%");
		for (const k of ["sky","floor","beam","chrome","panel","card","fg","muted","border","accent","ink","glyph"]) {
			if (typeof s[k] === "string") r.style.setProperty("--wp-" + k, s[k]);
		}
	} catch {}
})();`;
