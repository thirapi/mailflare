"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
	ASCII_ANIMATION_CHANGED_EVENT,
	readAsciiAnimationEnabled,
} from "@/components/ascii/ascii-preferences";
import {
	CUSTOM_MEDIA_CHANGED_EVENT,
	getCustomMediaRuntime,
	loadCustomWallpaperMedia,
	sampleCustomGrid,
	type CustomMediaRuntime,
} from "./custom-media-store";
import {
	DEFAULT_WALLPAPER_PREFERENCES,
	readWallpaperPreferences,
	resolveActiveWallpaperTheme,
	WALLPAPER_CHANGED_EVENT,
	type WallpaperPreferences,
} from "./wallpaper-preferences";
import type { DrawAsciiSceneFn } from "./wallpaper-scenes-engine";

const FPS_INTERVAL_MS = 1000 / 24;
const STILL_SECONDS = 2.4;

function subscribeWallpaperPrefs(onChange: () => void) {
	window.addEventListener(WALLPAPER_CHANGED_EVENT, onChange);
	window.addEventListener("storage", onChange);
	return () => {
		window.removeEventListener(WALLPAPER_CHANGED_EVENT, onChange);
		window.removeEventListener("storage", onChange);
	};
}

const serverWallpaperPrefs = (): WallpaperPreferences => DEFAULT_WALLPAPER_PREFERENCES;

function subscribeAsciiMotion(onChange: () => void) {
	window.addEventListener(ASCII_ANIMATION_CHANGED_EVENT, onChange);
	return () => window.removeEventListener(ASCII_ANIMATION_CHANGED_EVENT, onChange);
}

const serverAsciiMotion = () => true;

export function AsciiWallpaperLayer() {
	const prefs = useSyncExternalStore(subscribeWallpaperPrefs, readWallpaperPreferences, serverWallpaperPrefs);
	const globalAsciiMotion = useSyncExternalStore(subscribeAsciiMotion, readAsciiAnimationEnabled, serverAsciiMotion);
	const theme = resolveActiveWallpaperTheme(prefs);

	const containerRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const videoRef = useRef<HTMLVideoElement>(null);
	const engineRef = useRef<DrawAsciiSceneFn | null>(null);

	const [customMedia, setCustomMedia] = useState<CustomMediaRuntime>(() => getCustomMediaRuntime());

	useEffect(() => {
		const syncMedia = () => setCustomMedia(getCustomMediaRuntime());
		window.addEventListener(CUSTOM_MEDIA_CHANGED_EVENT, syncMedia);
		if (prefs.id === "custom") {
			void loadCustomWallpaperMedia();
		}
		return () => window.removeEventListener(CUSTOM_MEDIA_CHANGED_EVENT, syncMedia);
	}, [prefs.id]);

	const isPictureMode = Boolean(
		theme && theme.id === "custom" && prefs.customMode === "picture" && customMedia.hasMedia && customMedia.url,
	);

	// Control video playback in picture mode.
	useEffect(() => {
		if (!isPictureMode || customMedia.kind !== "video") return;
		const videoEl = videoRef.current;
		if (!videoEl) return;

		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
		const syncPlay = () => {
			const shouldPlay = !document.hidden && !prefs.paused && globalAsciiMotion && !reduced.matches;
			try {
				if (shouldPlay) {
					if (videoEl.paused) void videoEl.play().catch(() => {});
				} else if (!videoEl.paused) {
					videoEl.pause();
				}
			} catch {
				// Ignore autoplay restrictions.
			}
		};

		syncPlay();
		document.addEventListener("visibilitychange", syncPlay);
		reduced.addEventListener("change", syncPlay);
		return () => {
			document.removeEventListener("visibilitychange", syncPlay);
			reduced.removeEventListener("change", syncPlay);
		};
	}, [isPictureMode, customMedia.kind, customMedia.url, prefs.paused, globalAsciiMotion]);

	// Render animated ASCII canvas when an ASCII wallpaper theme is active (not picture mode).
	useEffect(() => {
		if (!theme || isPictureMode) return;
		const container = containerRef.current;
		const canvas = canvasRef.current;
		if (!container || !canvas) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		let disposed = false;
		let rafId: number | null = null;
		let width = 0;
		let height = 0;
		let elapsed = 0;
		let lastTick = 0;
		let lastDraw = -Infinity;
		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

		const resize = () => {
			const rect = container.getBoundingClientRect();
			const nextW = Math.max(1, Math.round(rect.width));
			const nextH = Math.max(1, Math.round(rect.height));
			if (nextW === width && nextH === height) return;
			width = nextW;
			height = nextH;
			const dpr = Math.min(window.devicePixelRatio || 1, 2);
			canvas.style.width = `${width}px`;
			canvas.style.height = `${height}px`;
			canvas.width = Math.max(1, Math.round(width * dpr));
			canvas.height = Math.max(1, Math.round(height * dpr));
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		};

		const drawFrame = (seconds: number) => {
			const draw = engineRef.current;
			if (!draw || width <= 0 || height <= 0) return;
			try {
				if (theme.id === "custom") {
					draw.setCustomSampler(sampleCustomGrid);
					if (prefs.customTheme?.pal?.length) {
						draw.setCustomPalette(prefs.customTheme.pal);
					}
				}
				const strength = 0.35 + (0.65 * prefs.intensity) / 100;
				draw(ctx, width, height, theme, seconds, strength, null, {
					glyphs: prefs.glyphs,
					scale: prefs.scale,
					noMask: true,
				});
			} catch {
				// Ignore transient canvas rendering errors.
			}
		};

		const shouldAnimate = () => !document.hidden && !prefs.paused && globalAsciiMotion && !reduced.matches;

		const stopLoop = () => {
			if (rafId !== null) {
				cancelAnimationFrame(rafId);
				rafId = null;
			}
		};

		const step = (now: number) => {
			if (disposed) return;
			if (!shouldAnimate()) {
				rafId = null;
				return;
			}
			if (!lastTick) lastTick = now;
			const dt = Math.min(0.1, (now - lastTick) / 1000);
			lastTick = now;
			elapsed += dt;
			if (now - lastDraw >= FPS_INTERVAL_MS) {
				lastDraw = now;
				drawFrame(elapsed);
			}
			rafId = requestAnimationFrame(step);
		};

		const startOrPause = () => {
			stopLoop();
			if (shouldAnimate()) {
				lastTick = 0;
				lastDraw = -Infinity;
				rafId = requestAnimationFrame(step);
			} else {
				drawFrame(elapsed > 0 ? elapsed : STILL_SECONDS);
			}
		};

		resize();

		const resizeObserver =
			typeof ResizeObserver !== "undefined"
				? new ResizeObserver(() => {
						resize();
						if (!shouldAnimate()) {
							drawFrame(elapsed > 0 ? elapsed : STILL_SECONDS);
						} else {
							lastDraw = -Infinity;
						}
					})
				: null;
		resizeObserver?.observe(container);

		const onVisibilityOrMotion = () => startOrPause();
		document.addEventListener("visibilitychange", onVisibilityOrMotion);
		reduced.addEventListener("change", onVisibilityOrMotion);

		const init = async () => {
			try {
				if (!engineRef.current) {
					const mod = await import("./wallpaper-scenes-engine");
					if (disposed) return;
					engineRef.current = mod.drawAsciiScene;
				}
				startOrPause();
			} catch {
				// Ignore dynamic import failures so the workspace stays usable.
			}
		};
		void init();

		return () => {
			disposed = true;
			stopLoop();
			resizeObserver?.disconnect();
			document.removeEventListener("visibilitychange", onVisibilityOrMotion);
			reduced.removeEventListener("change", onVisibilityOrMotion);
		};
	}, [
		theme,
		isPictureMode,
		prefs.intensity,
		prefs.paused,
		prefs.glyphs,
		prefs.scale,
		prefs.customTheme,
		globalAsciiMotion,
		customMedia.hasMedia,
		customMedia.url,
	]);

	if (!theme) return null;

	if (isPictureMode) {
		return (
			<div
				ref={containerRef}
				aria-hidden="true"
				data-wallpaper-layer
				className="pointer-events-none fixed inset-0 z-0 select-none overflow-hidden"
			>
				{customMedia.kind === "video" ? (
					<video
						ref={videoRef}
						src={customMedia.url}
						muted
						loop
						playsInline
						autoPlay
						className="h-full w-full object-cover"
					/>
				) : (
					<img src={customMedia.url} alt="" className="h-full w-full object-cover" />
				)}
				<div
					className="absolute inset-0 bg-black"
					style={{ opacity: Math.max(0, Math.min(0.85, prefs.customDim / 100)) }}
				/>
			</div>
		);
	}

	return (
		<div
			ref={containerRef}
			aria-hidden="true"
			data-wallpaper-layer
			className="pointer-events-none fixed inset-0 z-0 select-none overflow-hidden"
			style={{ backgroundColor: theme.sky }}
		>
			<canvas ref={canvasRef} className="block h-full w-full" />
		</div>
	);
}
