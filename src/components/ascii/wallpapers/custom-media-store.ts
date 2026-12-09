"use client";

import type { CustomGridSampleBuffer } from "./wallpaper-scenes-engine";
import {
	readWallpaperPreferences,
	updateWallpaperPreferences,
	type CustomWallpaperThemeOverride,
} from "./wallpaper-preferences";

export const CUSTOM_MEDIA_CHANGED_EVENT = "mailflare:custom-media-changed";

const DB_NAME = "mailflare-ascii-wallpapers";
const DB_VERSION = 1;
const STORE_NAME = "media";
const RECORD_KEY = "current";

export const CUSTOM_MEDIA_TYPES: Record<string, "image" | "video"> = {
	"image/png": "image",
	"image/jpeg": "image",
	"image/webp": "image",
	"image/gif": "image",
	"video/mp4": "video",
	"video/webm": "video",
};

export const CUSTOM_MEDIA_LIMIT_BYTES: Record<"image" | "video", number> = {
	image: 20 * 1024 * 1024,
	video: 100 * 1024 * 1024,
};

const DEFAULT_PALETTE = ["#262b36", "#3d4659", "#61708c", "#8d9cb8", "#c3cee2", "#eef2f9"];

const DEFAULT_EXTRACTED_THEME: Required<Omit<CustomWallpaperThemeOverride, "pal">> & { pal: string[] } = {
	light: false,
	sky: "#0b0f16",
	floor: "#05070b",
	beam: "#61708c",
	chrome: "#0d111a",
	panel: "#111622",
	card: "#1a2233",
	fg: "#eef2f9",
	muted: "#94a3b8",
	border: "#2d3952",
	accent: "#8d9cb8",
	ink: "#eef2f9",
	glyph: "#262b36",
	pal: DEFAULT_PALETTE,
};

type StoredMediaRecord = {
	blob: Blob;
	type: string;
	kind: "image" | "video";
	name: string;
	size: number;
	savedAt: number;
};

export type CustomMediaRuntime = {
	hasMedia: boolean;
	loading: boolean;
	url: string;
	el: HTMLImageElement | HTMLVideoElement | null;
	kind: "image" | "video" | null;
	name: string;
	palette: string[];
};

const runtimeState: {
	loaded: boolean;
	loading: boolean;
	url: string;
	el: HTMLImageElement | HTMLVideoElement | null;
	kind: "image" | "video" | null;
	name: string;
	palette: string[];
	palRgb: [number, number, number][];
	gen: number;
} = {
	loaded: false,
	loading: false,
	url: "",
	el: null,
	kind: null,
	name: "",
	palette: [...DEFAULT_PALETTE],
	palRgb: DEFAULT_PALETTE.map(hexRgb),
	gen: 0,
};

let sampleCanvas: HTMLCanvasElement | null = null;
let sampleCtx: CanvasRenderingContext2D | null = null;
let sampleCacheKey = "";
let sampleCacheBuf: CustomGridSampleBuffer | null = null;
let loadPromise: Promise<void> | null = null;

function clamp01(value: number): number {
	return Math.max(0, Math.min(1, value));
}

function rgbHex(r: number, g: number, b: number): string {
	return (
		"#" +
		[r, g, b]
			.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
			.join("")
	);
}

function hexRgb(hex: string): [number, number, number] {
	const match = String(hex || "").match(/^#?([0-9a-f]{6})$/i);
	if (!match) return [128, 128, 128];
	const n = parseInt(match[1], 16);
	return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHsl(r: number, g: number, b: number): [number, number, number] {
	r /= 255;
	g /= 255;
	b /= 255;
	const mx = Math.max(r, g, b);
	const mn = Math.min(r, g, b);
	const l = (mx + mn) / 2;
	if (mx === mn) return [0, 0, l];
	const d = mx - mn;
	const s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
	const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
	return [h / 6, s, l];
}

function hslToRgb(h: number, s: number, l: number): [number, number, number] {
	if (s === 0) {
		const v = l * 255;
		return [v, v, v];
	}
	const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
	const p = 2 * l - q;
	const f = (t: number) => {
		t = (t + 1) % 1;
		if (t < 1 / 6) return p + (q - p) * 6 * t;
		if (t < 0.5) return q;
		if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
		return p;
	};
	return [f(h + 1 / 3) * 255, f(h) * 255, f(h - 1 / 3) * 255];
}

function hslHex(h: number, s: number, l: number): string {
	const [r, g, b] = hslToRgb(((h % 1) + 1) % 1, clamp01(s), clamp01(l));
	return rgbHex(r, g, b);
}

export function extractThemeFromMedia(source: HTMLImageElement | HTMLVideoElement): CustomWallpaperThemeOverride & { pal: string[] } {
	const w = 64;
	const h = 40;
	const canvas = document.createElement("canvas");
	canvas.width = w;
	canvas.height = h;
	const ctx = canvas.getContext("2d", { willReadFrequently: true });
	if (!ctx) return { ...DEFAULT_EXTRACTED_THEME };
	try {
		ctx.drawImage(source, 0, 0, w, h);
	} catch {
		return { ...DEFAULT_EXTRACTED_THEME };
	}
	let data: Uint8ClampedArray;
	try {
		data = ctx.getImageData(0, 0, w, h).data;
	} catch {
		return { ...DEFAULT_EXTRACTED_THEME };
	}

	const bins = new Map<number, { r: number; g: number; b: number; n: number }>();
	let lumSum = 0;
	let count = 0;
	let bestScore = -1;
	let bestRgb: [number, number, number] = [141, 156, 184];

	for (let i = 0; i < data.length; i += 4) {
		if (data[i + 3] < 128) continue;
		const r = data[i];
		const gr = data[i + 1];
		const b = data[i + 2];
		const lum = (0.2126 * r + 0.7152 * gr + 0.0722 * b) / 255;
		lumSum += lum;
		count++;
		const [, s, l] = rgbToHsl(r, gr, b);
		const score = s * (1 - Math.abs(l - 0.52) * 1.6);
		if (score > bestScore) {
			bestScore = score;
			bestRgb = [r, gr, b];
		}
		const key = ((r >> 5) << 6) | ((gr >> 5) << 3) | (b >> 5);
		let entry = bins.get(key);
		if (!entry) {
			entry = { r: 0, g: 0, b: 0, n: 0 };
			bins.set(key, entry);
		}
		entry.r += r;
		entry.g += gr;
		entry.b += b;
		entry.n++;
	}

	if (!count) return { ...DEFAULT_EXTRACTED_THEME };
	const avgLum = lumSum / count;
	const light = avgLum > 0.58;
	const clusters = [...bins.values()]
		.map((e) => ({ r: e.r / e.n, g: e.g / e.n, b: e.b / e.n, n: e.n }))
		.sort((a, b) => b.n - a.n);

	const picked: { r: number; g: number; b: number; n: number }[] = [];
	for (const cl of clusters) {
		if (picked.length >= 6) break;
		const far = picked.every((p) => Math.hypot(p.r - cl.r, p.g - cl.g, p.b - cl.b) > 38);
		if (far) picked.push(cl);
	}
	for (const cl of clusters) {
		if (picked.length >= 6) break;
		if (!picked.includes(cl)) picked.push(cl);
	}
	while (picked.length < 6) {
		picked.push(picked[picked.length - 1] ?? { r: 120, g: 130, b: 150, n: 1 });
	}
	picked.sort((a, b) => 0.2126 * a.r + 0.7152 * a.g + 0.0722 * a.b - (0.2126 * b.r + 0.7152 * b.g + 0.0722 * b.b));

	const pal = picked.map((p) => rgbHex(p.r, p.g, p.b));
	const dom = clusters[0] ?? { r: bestRgb[0], g: bestRgb[1], b: bestRgb[2] };
	const [dh, ds] = rgbToHsl(dom.r, dom.g, dom.b);
	const [ah, as] = rgbToHsl(bestRgb[0], bestRgb[1], bestRgb[2]);
	const baseS = Math.min(0.45, Math.max(0.08, ds * 0.65));
	const accS = Math.min(0.85, Math.max(0.32, as * 0.95));
	const accH = bestScore > 0.08 ? ah : dh;

	if (light) {
		return {
			light: true,
			sky: hslHex(dh, baseS, 0.88),
			floor: hslHex(dh, baseS * 0.85, 0.93),
			beam: hslHex(accH, accS * 0.7, 0.72),
			chrome: hslHex(dh, baseS, 0.9),
			panel: hslHex(dh, baseS * 0.7, 0.97),
			card: hslHex(dh, baseS * 0.75, 0.94),
			fg: hslHex(dh, Math.min(0.35, baseS), 0.15),
			muted: hslHex(dh, Math.min(0.28, baseS), 0.36),
			border: hslHex(dh, baseS * 0.8, 0.78),
			accent: hslHex(accH, accS, 0.4),
			ink: "#ffffff",
			glyph: hslHex(dh, baseS * 0.7, 0.48),
			pal,
		};
	}

	return {
		light: false,
		sky: hslHex(dh, baseS, 0.08),
		floor: hslHex(dh, baseS, 0.13),
		beam: hslHex(accH, accS * 0.8, 0.45),
		chrome: hslHex(dh, baseS, 0.09),
		panel: hslHex(dh, baseS, 0.11),
		card: hslHex(dh, baseS * 0.9, 0.17),
		fg: hslHex(dh, Math.min(0.22, baseS), 0.94),
		muted: hslHex(dh, Math.min(0.24, baseS), 0.68),
		border: hslHex(dh, baseS * 0.85, 0.28),
		accent: hslHex(accH, accS, 0.68),
		ink: hslHex(accH, accS * 0.85, 0.76),
		glyph: hslHex(dh, baseS * 0.8, 0.22),
		pal,
	};
}

export function sampleCustomGrid(cols: number, rows: number, cellAspect: number): CustomGridSampleBuffer | null {
	const el = runtimeState.el;
	if (!el || !runtimeState.url || cols <= 0 || rows <= 0) return null;
	const isVideo = runtimeState.kind === "video";
	const sw = isVideo ? (el as HTMLVideoElement).videoWidth : (el as HTMLImageElement).naturalWidth;
	const sh = isVideo ? (el as HTMLVideoElement).videoHeight : (el as HTMLImageElement).naturalHeight;
	if (!sw || !sh) return null;
	if (isVideo && (el as HTMLVideoElement).readyState < 2) {
		return sampleCacheBuf && sampleCacheBuf.cols === cols && sampleCacheBuf.rows === rows ? sampleCacheBuf : null;
	}
	const key = `${cols}|${rows}|${runtimeState.gen}`;
	if (!isVideo && sampleCacheKey === key && sampleCacheBuf) return sampleCacheBuf;

	if (!sampleCanvas) {
		sampleCanvas = document.createElement("canvas");
		sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });
	}
	if (!sampleCtx) return null;
	if (sampleCanvas.width !== cols || sampleCanvas.height !== rows) {
		sampleCanvas.width = cols;
		sampleCanvas.height = rows;
	}

	const targetAspect = (cols * (cellAspect || 0.66)) / rows;
	const srcAspect = sw / sh;
	let sx = 0;
	let sy = 0;
	let cw = sw;
	let ch = sh;
	if (srcAspect > targetAspect) {
		cw = sh * targetAspect;
		sx = (sw - cw) / 2;
	} else {
		ch = sw / targetAspect;
		sy = (sh - ch) / 2;
	}

	try {
		sampleCtx.drawImage(el, sx, sy, cw, ch, 0, 0, cols, rows);
	} catch {
		return null;
	}
	let px: Uint8ClampedArray;
	try {
		px = sampleCtx.getImageData(0, 0, cols, rows).data;
	} catch {
		return null;
	}

	const n = cols * rows;
	if (!sampleCacheBuf || sampleCacheBuf.cols !== cols || sampleCacheBuf.rows !== rows) {
		sampleCacheBuf = { cols, rows, lum: new Float32Array(n), idx: new Uint8Array(n) };
	}
	const { lum, idx } = sampleCacheBuf;
	const pal = runtimeState.palRgb;
	const pn = pal.length;

	for (let p = 0, o = 0; p < n; p++, o += 4) {
		const r = px[o];
		const g = px[o + 1];
		const b = px[o + 2];
		const lv = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
		lum[p] = Math.min(1, Math.max(0.08, lv * 1.12));
		let best = 0;
		let bd = 1e9;
		for (let k = 0; k < pn; k++) {
			const dr = r - pal[k][0];
			const dg = g - pal[k][1];
			const db = b - pal[k][2];
			const d = dr * dr + dg * dg + db * db;
			if (d < bd) {
				bd = d;
				best = k;
			}
		}
		idx[p] = best;
	}

	if (!isVideo) sampleCacheKey = key;
	return sampleCacheBuf;
}

function openDatabase(): Promise<IDBDatabase> {
	return new Promise((resolve, reject) => {
		if (typeof indexedDB === "undefined") {
			reject(new Error("IndexedDB unavailable"));
			return;
		}
		const req = indexedDB.open(DB_NAME, DB_VERSION);
		req.onupgradeneeded = () => {
			const db = req.result;
			if (!db.objectStoreNames.contains(STORE_NAME)) {
				db.createObjectStore(STORE_NAME);
			}
		};
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error ?? new Error("Could not open IndexedDB"));
	});
}

async function idbGet(): Promise<StoredMediaRecord | null> {
	const db = await openDatabase();
	return new Promise((resolve, reject) => {
		const tx = db.transaction(STORE_NAME, "readonly");
		const req = tx.objectStore(STORE_NAME).get(RECORD_KEY);
		req.onsuccess = () => resolve((req.result as StoredMediaRecord | undefined) ?? null);
		req.onerror = () => reject(req.error ?? new Error("IndexedDB read failed"));
	});
}

async function idbPut(record: StoredMediaRecord): Promise<void> {
	const db = await openDatabase();
	return new Promise((resolve, reject) => {
		const tx = db.transaction(STORE_NAME, "readwrite");
		const req = tx.objectStore(STORE_NAME).put(record, RECORD_KEY);
		req.onsuccess = () => resolve();
		req.onerror = () => reject(req.error ?? new Error("IndexedDB write failed"));
	});
}

async function idbDelete(): Promise<void> {
	const db = await openDatabase();
	return new Promise((resolve, reject) => {
		const tx = db.transaction(STORE_NAME, "readwrite");
		const req = tx.objectStore(STORE_NAME).delete(RECORD_KEY);
		req.onsuccess = () => resolve();
		req.onerror = () => reject(req.error ?? new Error("IndexedDB delete failed"));
	});
}

function loadMediaElement(url: string, kind: "image" | "video"): Promise<HTMLImageElement | HTMLVideoElement> {
	return new Promise((resolve, reject) => {
		if (kind === "video") {
			const video = document.createElement("video");
			video.muted = true;
			video.loop = true;
			video.playsInline = true;
			video.autoplay = true;
			video.preload = "auto";
			video.onloadeddata = () => {
				video.onloadeddata = null;
				video.onerror = null;
				resolve(video);
			};
			video.onerror = () => {
				video.onloadeddata = null;
				video.onerror = null;
				reject(new Error("Could not load video"));
			};
			video.src = url;
			video.load();
			return;
		}

		const img = new Image();
		img.onload = () => {
			img.onload = null;
			img.onerror = null;
			resolve(img);
		};
		img.onerror = () => {
			img.onload = null;
			img.onerror = null;
			reject(new Error("Could not load image"));
		};
		img.src = url;
	});
}

function notifyMediaChanged(): void {
	if (typeof window !== "undefined") {
		window.dispatchEvent(new Event(CUSTOM_MEDIA_CHANGED_EVENT));
	}
}

function disposeRuntimeMedia(): void {
	if (runtimeState.el && runtimeState.kind === "video") {
		try {
			(runtimeState.el as HTMLVideoElement).pause();
		} catch {
			// Ignore video pause errors during disposal.
		}
	}
	if (runtimeState.url) {
		try {
			URL.revokeObjectURL(runtimeState.url);
		} catch {
			// Ignore revoke errors.
		}
	}
	runtimeState.url = "";
	runtimeState.el = null;
	runtimeState.kind = null;
	runtimeState.name = "";
	runtimeState.palette = [...DEFAULT_PALETTE];
	runtimeState.palRgb = DEFAULT_PALETTE.map(hexRgb);
	runtimeState.gen++;
	sampleCacheKey = "";
	sampleCacheBuf = null;
}

function setPaletteFromTheme(pal?: string[]): void {
	const next = Array.isArray(pal) && pal.length >= 2 ? pal.slice(0, 8) : [...DEFAULT_PALETTE];
	runtimeState.palette = next;
	runtimeState.palRgb = next.map(hexRgb);
	runtimeState.gen++;
	sampleCacheKey = "";
}

export function getCustomMediaRuntime(): CustomMediaRuntime {
	return {
		hasMedia: Boolean(runtimeState.url && runtimeState.el),
		loading: runtimeState.loading,
		url: runtimeState.url,
		el: runtimeState.el,
		kind: runtimeState.kind,
		name: runtimeState.name,
		palette: [...runtimeState.palette],
	};
}

export async function loadCustomWallpaperMedia(force = false): Promise<void> {
	if (typeof window === "undefined") return;
	if (runtimeState.loaded && !force) return;
	if (loadPromise && !force) return loadPromise;

	loadPromise = (async () => {
		runtimeState.loading = true;
		notifyMediaChanged();
		try {
			const record = await idbGet();
			if (!record?.blob) {
				runtimeState.loaded = true;
				return;
			}
			const url = URL.createObjectURL(record.blob);
			const el = await loadMediaElement(url, record.kind);
			disposeRuntimeMedia();
			runtimeState.url = url;
			runtimeState.el = el;
			runtimeState.kind = record.kind;
			runtimeState.name = record.name;
			const prefs = readWallpaperPreferences();
			const theme = prefs.customTheme ?? extractThemeFromMedia(el);
			setPaletteFromTheme(theme.pal);
			if (!prefs.customTheme) {
				updateWallpaperPreferences({ customTheme: theme });
			}
			runtimeState.loaded = true;
		} catch {
			runtimeState.loaded = true;
		} finally {
			runtimeState.loading = false;
			notifyMediaChanged();
		}
	})();

	return loadPromise;
}

export async function saveCustomWallpaperFile(file: File): Promise<CustomMediaRuntime> {
	const type = String(file.type || "");
	const kind = CUSTOM_MEDIA_TYPES[type];
	if (!kind) {
		throw new Error("Use a PNG, JPEG, WebP or GIF image, or an MP4 or WebM video.");
	}
	const limit = CUSTOM_MEDIA_LIMIT_BYTES[kind];
	if (file.size > limit) {
		throw new Error(`${kind === "video" ? "Videos" : "Images"} must be under ${Math.round(limit / 1048576)} MB.`);
	}

	const url = URL.createObjectURL(file);
	let el: HTMLImageElement | HTMLVideoElement;
	try {
		el = await loadMediaElement(url, kind);
	} catch (err) {
		URL.revokeObjectURL(url);
		throw err;
	}

	const extracted = extractThemeFromMedia(el);
	await idbPut({
		blob: file,
		type,
		kind,
		name: file.name || "custom",
		size: file.size,
		savedAt: Date.now(),
	});

	disposeRuntimeMedia();
	runtimeState.loaded = true;
	runtimeState.url = url;
	runtimeState.el = el;
	runtimeState.kind = kind;
	runtimeState.name = file.name || "custom";
	setPaletteFromTheme(extracted.pal);

	updateWallpaperPreferences({
		id: "custom",
		customTheme: extracted,
	});
	notifyMediaChanged();
	return getCustomMediaRuntime();
}

export async function clearCustomWallpaperMedia(): Promise<void> {
	try {
		await idbDelete();
	} catch {
		// Ignore storage deletion errors.
	}
	disposeRuntimeMedia();
	runtimeState.loaded = true;
	updateWallpaperPreferences({
		customTheme: null,
	});
	notifyMediaChanged();
}
