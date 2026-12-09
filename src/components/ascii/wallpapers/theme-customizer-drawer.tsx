"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { Check, Palette, Pause, Play, RotateCcw, Search, Star, Trash2, Upload, X } from "@/components/icons";
import { useLanguage } from "@/components/language-provider";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tooltip } from "@/components/ui/tooltip";
import type { TranslationKey } from "@/lib/i18n/types";
import {
	isStylePreference,
	isThemePreference,
	readStylePreference,
	readThemePreference,
	saveStylePreference,
	saveThemePreference,
	STYLE_CHANGED_EVENT,
	THEME_CHANGED_EVENT,
	type StylePreference,
	type ThemePreference,
} from "@/components/theme-utils";
import {
	CUSTOM_MEDIA_CHANGED_EVENT,
	clearCustomWallpaperMedia,
	getCustomMediaRuntime,
	loadCustomWallpaperMedia,
	sampleCustomGrid,
	saveCustomWallpaperFile,
	type CustomMediaRuntime,
} from "./custom-media-store";
import {
	WALLPAPER_CATEGORIES,
	WALLPAPER_GLYPH_MODES,
	WALLPAPER_SCALES,
	WALLPAPER_THEMES,
	type WallpaperCategoryId,
	type WallpaperGlyphMode,
	type WallpaperTheme,
} from "./wallpaper-catalog";
import {
	DEFAULT_WALLPAPER_PREFERENCES,
	readWallpaperPreferences,
	resolveActiveWallpaperTheme,
	toggleWallpaperFavorite,
	updateWallpaperPreferences,
	WALLPAPER_CHANGED_EVENT,
	type WallpaperPreferences,
} from "./wallpaper-preferences";
import type { DrawAsciiSceneFn } from "./wallpaper-scenes-engine";

function subscribeTheme(onChange: () => void) {
	window.addEventListener(THEME_CHANGED_EVENT, onChange);
	return () => window.removeEventListener(THEME_CHANGED_EVENT, onChange);
}

function subscribeStyle(onChange: () => void) {
	window.addEventListener(STYLE_CHANGED_EVENT, onChange);
	return () => window.removeEventListener(STYLE_CHANGED_EVENT, onChange);
}

function subscribeWallpaper(onChange: () => void) {
	window.addEventListener(WALLPAPER_CHANGED_EVENT, onChange);
	window.addEventListener("storage", onChange);
	return () => {
		window.removeEventListener(WALLPAPER_CHANGED_EVENT, onChange);
		window.removeEventListener("storage", onChange);
	};
}

const serverTheme = (): ThemePreference => "system";
const serverStyle = (): StylePreference => "classic";
const serverWallpaper = (): WallpaperPreferences => DEFAULT_WALLPAPER_PREFERENCES;

const CATEGORY_LABEL_KEYS: Record<WallpaperCategoryId, TranslationKey> = {
	scenes: "settings.wallpaper.category.scenes",
	solarsystem: "settings.wallpaper.category.solarsystem",
	sea: "settings.wallpaper.category.sea",
	nature: "settings.wallpaper.category.nature",
	space: "settings.wallpaper.category.space",
	fx: "settings.wallpaper.category.fx",
	minimal: "settings.wallpaper.category.minimal",
};

type ToneFilter = "all" | "favorites" | "dark" | "light";

type TileProps = {
	theme: WallpaperTheme;
	active: boolean;
	favorite: boolean;
	glyphs: WallpaperGlyphMode;
	engine: DrawAsciiSceneFn | null;
	customMedia: CustomMediaRuntime;
	customMode: "ascii" | "picture";
	onSelect: () => void;
	onToggleFavorite: () => void;
	favoriteAriaLabel: string;
};

function ThemePreviewTile({
	theme,
	active,
	favorite,
	glyphs,
	engine,
	customMedia,
	customMode,
	onSelect,
	onToggleFavorite,
	favoriteAriaLabel,
}: TileProps) {
	const tileRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const [visible, setVisible] = useState(() => typeof IntersectionObserver === "undefined");
	const [hovered, setHovered] = useState(false);

	useEffect(() => {
		const el = tileRef.current;
		if (!el || typeof IntersectionObserver === "undefined") return;
		const observer = new IntersectionObserver(
			(entries) => {
				if (entries.some((entry) => entry.isIntersecting)) {
					setVisible(true);
				}
			},
			{ rootMargin: "160px" },
		);
		observer.observe(el);
		return () => observer.disconnect();
	}, []);

	const showPictureThumb = theme.isUpload && customMedia.hasMedia && customMode === "picture" && customMedia.kind === "image";

	useEffect(() => {
		if (!visible || !engine || showPictureThumb) return;
		const canvas = canvasRef.current;
		if (!canvas) return;
		const ctx = canvas.getContext("2d");
		if (!ctx) return;

		const renderFrame = (sec: number) => {
			try {
				if (theme.isUpload) {
					engine.setCustomSampler(sampleCustomGrid);
					if (customMedia.palette.length >= 2) {
						engine.setCustomPalette(customMedia.palette);
					}
				}
				engine(ctx, canvas.width, canvas.height, theme, sec, 1, null, {
					glyphs,
					noMask: true,
				});
			} catch {
				// Ignore transient preview rendering errors.
			}
		};

		if (!hovered) {
			renderFrame(2.4);
			return;
		}

		let rafId = 0;
		let t = 2.4;
		let last = 0;
		const tick = (now: number) => {
			if (!last) last = now;
			const dt = Math.min(0.1, (now - last) / 1000);
			last = now;
			t += dt;
			renderFrame(t);
			rafId = requestAnimationFrame(tick);
		};
		rafId = requestAnimationFrame(tick);
		return () => cancelAnimationFrame(rafId);
	}, [visible, hovered, engine, theme, glyphs, showPictureThumb, customMedia.hasMedia, customMedia.palette]);

	return (
		<div
			ref={tileRef}
			onMouseEnter={() => setHovered(true)}
			onMouseLeave={() => setHovered(false)}
			className={clsx(
				"group relative overflow-hidden rounded-xl border text-left transition-all",
				active
					? "border-blue-600 ring-2 ring-blue-600/35"
					: "border-neutral-200 hover:border-neutral-400",
			)}
		>
			<button
				type="button"
				onClick={onSelect}
				className="block w-full text-left focus-visible:outline-none"
			>
				<div
					className="relative aspect-[16/10] w-full overflow-hidden"
					style={{ backgroundColor: theme.sky }}
				>
					{showPictureThumb ? (
						<img src={customMedia.url} alt="" className="h-full w-full object-cover" />
					) : (
						<canvas
							ref={canvasRef}
							width={176}
							height={110}
							className="block h-full w-full"
						/>
					)}
					{active && (
						<span className="absolute left-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-blue-600 text-white shadow">
							<Check className="h-3 w-3" />
						</span>
					)}
				</div>
				<div className="flex items-center justify-between gap-1 bg-white px-2 py-1.5">
					<span className="truncate text-xs font-medium text-neutral-900">{theme.name}</span>
					<span
						className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/10"
						style={{ backgroundColor: theme.accent }}
						aria-hidden="true"
					/>
				</div>
			</button>
			<button
				type="button"
				onClick={(e) => {
					e.stopPropagation();
					onToggleFavorite();
				}}
				aria-label={favoriteAriaLabel}
				aria-pressed={favorite}
				className={clsx(
					"absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full backdrop-blur-sm transition-opacity",
					favorite
						? "bg-black/55 text-amber-400 opacity-100"
						: "bg-black/40 text-white/80 opacity-0 group-hover:opacity-100 focus-visible:opacity-100",
				)}
			>
				<Star className="h-3.5 w-3.5" fill={favorite ? "currentColor" : "none"} />
			</button>
		</div>
	);
}

export function ThemeCustomizerDrawer({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const { t } = useLanguage();
	const themePref = useSyncExternalStore(subscribeTheme, readThemePreference, serverTheme);
	const stylePref = useSyncExternalStore(subscribeStyle, readStylePreference, serverStyle);
	const prefs = useSyncExternalStore(subscribeWallpaper, readWallpaperPreferences, serverWallpaper);
	const activeTheme = resolveActiveWallpaperTheme(prefs);

	const [search, setSearch] = useState("");
	const [toneFilter, setToneFilter] = useState<ToneFilter>("all");
	const [categoryFilter, setCategoryFilter] = useState<WallpaperCategoryId | "all">("all");
	const [engine, setEngine] = useState<DrawAsciiSceneFn | null>(null);
	const [customMedia, setCustomMedia] = useState<CustomMediaRuntime>(() => getCustomMediaRuntime());
	const [uploadError, setUploadError] = useState<string | null>(null);
	const [uploading, setUploading] = useState(false);
	const fileInputRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		if (!open) return;
		let active = true;
		void import("./wallpaper-scenes-engine")
			.then((mod) => {
				if (active) setEngine(() => mod.drawAsciiScene);
			})
			.catch(() => {});
		void loadCustomWallpaperMedia();
		const syncMedia = () => setCustomMedia(getCustomMediaRuntime());
		window.addEventListener(CUSTOM_MEDIA_CHANGED_EVENT, syncMedia);
		const onKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") onOpenChange(false);
		};
		document.addEventListener("keydown", onKeyDown);
		return () => {
			active = false;
			window.removeEventListener(CUSTOM_MEDIA_CHANGED_EVENT, syncMedia);
			document.removeEventListener("keydown", onKeyDown);
		};
	}, [open, onOpenChange]);

	const filteredThemes = useMemo(() => {
		const q = search.trim().toLowerCase();
		const favSet = new Set(prefs.favorites);
		return WALLPAPER_THEMES.map((item) =>
			item.id === "custom" && prefs.customTheme ? { ...item, ...prefs.customTheme } : item,
		).filter((item) => {
			if (toneFilter === "favorites" && !favSet.has(item.id)) return false;
			if (toneFilter === "dark" && item.light) return false;
			if (toneFilter === "light" && !item.light) return false;
			if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
			if (q) {
				const catLabel = t(CATEGORY_LABEL_KEYS[item.category]).toLowerCase();
				if (!item.name.toLowerCase().includes(q) && !item.id.toLowerCase().includes(q) && !catLabel.includes(q)) {
					return false;
				}
			}
			return true;
		});
	}, [search, toneFilter, categoryFilter, prefs.favorites, prefs.customTheme, t]);

	if (!open || typeof document === "undefined") return null;

	const handleUploadFile = async (file: File | undefined) => {
		if (!file) return;
		setUploadError(null);
		setUploading(true);
		try {
			await saveCustomWallpaperFile(file);
		} catch (error) {
			setUploadError(error instanceof Error ? error.message : "Could not load file.");
		} finally {
			setUploading(false);
		}
	};

	const isClassicSelected = prefs.id === "none" && stylePref === "classic";
	const isVioletSelected = prefs.id === "none" && stylePref === "violet";

	return createPortal(
		<div className="fixed inset-0 z-[120]" role="dialog" aria-modal="true" aria-label={t("settings.wallpaper.drawerTitle")}>
			<div
				className="fixed inset-0 bg-black/15 transition-opacity"
				onClick={() => onOpenChange(false)}
				aria-hidden="true"
			/>
			<aside className="fixed inset-y-0 right-0 flex w-[min(450px,100vw)] flex-col border-l border-neutral-200 bg-white text-neutral-900 shadow-2xl">
				<div className="flex items-start justify-between gap-3 border-b border-neutral-200 px-5 py-4">
					<div>
						<h2 className="text-base font-semibold text-neutral-900">{t("settings.wallpaper.drawerTitle")}</h2>
						<p className="mt-0.5 text-xs text-neutral-500">{t("settings.wallpaper.drawerSubtitle")}</p>
					</div>
					<button
						type="button"
						onClick={() => onOpenChange(false)}
						aria-label={t("navigation.close")}
						className="rounded-full p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
					>
						<X className="h-4 w-4" />
					</button>
				</div>

				<div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
					{/* Base Mode & Built-in Styles */}
					<section className="space-y-3">
						<div className="flex items-center justify-between gap-2">
							<span className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
								{t("settings.wallpaper.appearanceMode")}
							</span>
							<div className="inline-flex rounded-lg border border-neutral-200 bg-neutral-50 p-0.5 text-xs">
								{(["system", "light", "dark"] as const).map((mode) => (
									<button
										key={mode}
										type="button"
										onClick={() => {
											if (isThemePreference(mode)) saveThemePreference(mode);
										}}
										className={clsx(
											"rounded-md px-2.5 py-1 font-medium transition-colors",
											themePref === mode
												? "bg-white text-neutral-900 shadow-xs"
												: "text-neutral-600 hover:text-neutral-900",
										)}
									>
										{t(`settings.theme.${mode}`)}
									</button>
								))}
							</div>
						</div>

						<div>
							<p className="mb-2 text-xs font-semibold uppercase tracking-wide text-neutral-500">
								{t("settings.wallpaper.builtIn")}
							</p>
							<div className="grid grid-cols-2 gap-2.5">
								{(["classic", "violet"] as const).map((styleId) => {
									const selected = styleId === "classic" ? isClassicSelected : isVioletSelected;
									return (
										<button
											key={styleId}
											type="button"
											onClick={() => {
												if (isStylePreference(styleId)) saveStylePreference(styleId);
												updateWallpaperPreferences({ id: "none" });
											}}
											className={clsx(
												"flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all",
												selected
													? "border-blue-600 bg-blue-50/50 ring-2 ring-blue-600/30"
													: "border-neutral-200 hover:border-neutral-400",
											)}
										>
											<span
												className={clsx(
													"h-8 w-8 shrink-0 rounded-lg border border-black/10",
													styleId === "classic"
														? "bg-gradient-to-br from-[#f6f8fc] via-[#e8f0fe] to-[#0b57d0]"
														: "bg-gradient-to-br from-[#1f1a3a] via-[#6d4aff] to-[#f5f4fb]",
												)}
												aria-hidden="true"
											/>
											<span className="min-w-0 flex-1">
												<span className="block truncate text-xs font-semibold text-neutral-900">
													{t(`settings.style.${styleId}`)}
												</span>
												<span className="block truncate text-[11px] text-neutral-500">
													{t("settings.wallpaper.none")}
												</span>
											</span>
											{selected && <Check className="h-4 w-4 shrink-0 text-blue-600" />}
										</button>
									);
								})}
							</div>
						</div>
					</section>

					{/* Active Wallpaper Tuning */}
					{activeTheme && (
						<section className="space-y-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-3.5">
							<div className="flex items-center justify-between gap-2">
								<div className="flex min-w-0 items-center gap-2">
									<span
										className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/15"
										style={{ backgroundColor: activeTheme.accent }}
										aria-hidden="true"
									/>
									<span className="truncate text-sm font-semibold text-neutral-900">{activeTheme.name}</span>
								</div>
								<div className="flex shrink-0 items-center gap-1.5">
									<Button
										type="button"
										variant="outline"
										size="sm"
										onClick={() => updateWallpaperPreferences({ paused: !prefs.paused })}
									>
										{prefs.paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
										{prefs.paused ? t("settings.wallpaper.resume") : t("settings.wallpaper.pause")}
									</Button>
									<Button
										type="button"
										variant="ghost"
										size="sm"
										onClick={() => updateWallpaperPreferences({ id: "none" })}
									>
										<RotateCcw className="h-3.5 w-3.5" />
										{t("settings.wallpaper.turnOff")}
									</Button>
								</div>
							</div>

							<div className="space-y-2.5 text-xs">
								<label className="block">
									<span className="mb-1 flex justify-between font-medium text-neutral-700">
										<span>{t("settings.wallpaper.intensity")}</span>
										<span>{prefs.intensity}%</span>
									</span>
									<input
										type="range"
										min={15}
										max={100}
										value={prefs.intensity}
										onChange={(e) => updateWallpaperPreferences({ intensity: Number(e.target.value) })}
										className="w-full accent-blue-600"
									/>
								</label>

								<label className="block">
									<span className="mb-1 flex justify-between font-medium text-neutral-700">
										<span>{t("settings.wallpaper.glassOpacity")}</span>
										<span>{prefs.glassOpacity}%</span>
									</span>
									<input
										type="range"
										min={45}
										max={98}
										value={prefs.glassOpacity}
										onChange={(e) => updateWallpaperPreferences({ glassOpacity: Number(e.target.value) })}
										className="w-full accent-blue-600"
									/>
								</label>

								<label className="flex items-center justify-between gap-3 pt-0.5">
									<span className="font-medium text-neutral-700">{t("settings.wallpaper.recolor")}</span>
									<Switch
										checked={prefs.recolor}
										onCheckedChange={(checked) => updateWallpaperPreferences({ recolor: checked })}
										aria-label={t("settings.wallpaper.recolor")}
									/>
								</label>

								<div className="flex flex-wrap items-center justify-between gap-2 pt-1">
									<span className="font-medium text-neutral-700">{t("settings.wallpaper.glyphs")}</span>
									<div className="inline-flex rounded-lg border border-neutral-200 bg-white p-0.5">
										{WALLPAPER_GLYPH_MODES.map((g) => (
											<button
												key={g.id}
												type="button"
												onClick={() => updateWallpaperPreferences({ glyphs: g.id })}
												className={clsx(
													"rounded-md px-2 py-0.5 font-medium transition-colors",
													prefs.glyphs === g.id
														? "bg-blue-600 text-white"
														: "text-neutral-600 hover:text-neutral-900",
												)}
											>
												{g.label}
											</button>
										))}
									</div>
								</div>

								<div className="flex flex-wrap items-center justify-between gap-2">
									<span className="font-medium text-neutral-700">{t("settings.wallpaper.scale")}</span>
									<div className="inline-flex rounded-lg border border-neutral-200 bg-white p-0.5">
										{WALLPAPER_SCALES.map((s) => (
											<button
												key={s.id}
												type="button"
												onClick={() => updateWallpaperPreferences({ scale: s.id })}
												className={clsx(
													"rounded-md px-2 py-0.5 font-medium transition-colors",
													prefs.scale === s.id
														? "bg-blue-600 text-white"
														: "text-neutral-600 hover:text-neutral-900",
												)}
											>
												{s.label}
											</button>
										))}
									</div>
								</div>
							</div>
						</section>
					)}

					{/* Custom Upload Controls */}
					<section className="space-y-2.5 rounded-2xl border border-neutral-200 bg-neutral-50 p-3.5">
						<input
							ref={fileInputRef}
							type="file"
							accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
							className="hidden"
							onChange={(e) => {
								void handleUploadFile(e.target.files?.[0]);
								e.target.value = "";
							}}
						/>
						<div className="flex flex-wrap items-center justify-between gap-2">
							<div className="min-w-0 flex-1">
								<p className="truncate text-xs font-semibold text-neutral-900">
									{customMedia.hasMedia ? customMedia.name : t("settings.wallpaper.customUpload")}
								</p>
								{customMedia.hasMedia && (
									<div className="mt-1 flex items-center gap-1">
										{customMedia.palette.slice(0, 6).map((hex, i) => (
											<span
												key={`${hex}-${i}`}
												className="h-3 w-3 rounded-full border border-black/15"
												style={{ backgroundColor: hex }}
												aria-hidden="true"
											/>
										))}
									</div>
								)}
							</div>
							<div className="flex items-center gap-1.5">
								<Button
									type="button"
									variant="outline"
									size="sm"
									disabled={uploading}
									onClick={() => fileInputRef.current?.click()}
								>
									<Upload className="h-3.5 w-3.5" />
									{customMedia.hasMedia
										? t("settings.wallpaper.customReplace")
										: t("settings.wallpaper.customUpload")}
								</Button>
								{customMedia.hasMedia && (
									<Button
										type="button"
										variant="ghost"
										size="sm"
										onClick={() => {
											void clearCustomWallpaperMedia();
										}}
									>
										<Trash2 className="h-3.5 w-3.5" />
										{t("settings.wallpaper.customClear")}
									</Button>
								)}
							</div>
						</div>

						{customMedia.hasMedia && (
							<div className="space-y-2 border-t border-neutral-200 pt-2.5 text-xs">
								<div className="flex items-center justify-between gap-2">
									<div className="inline-flex rounded-lg border border-neutral-200 bg-white p-0.5">
										{(["ascii", "picture"] as const).map((mode) => (
											<button
												key={mode}
												type="button"
												onClick={() => updateWallpaperPreferences({ id: "custom", customMode: mode })}
												className={clsx(
													"rounded-md px-2.5 py-0.5 font-medium transition-colors",
													prefs.customMode === mode
														? "bg-blue-600 text-white"
														: "text-neutral-600 hover:text-neutral-900",
												)}
											>
												{mode === "ascii"
													? t("settings.wallpaper.customModeAscii")
													: t("settings.wallpaper.customModePicture")}
											</button>
										))}
									</div>
									{prefs.id !== "custom" && (
										<Button
											type="button"
											variant="outline"
											size="sm"
											onClick={() => updateWallpaperPreferences({ id: "custom" })}
										>
											{t("settings.wallpaper.customModeAscii")}
										</Button>
									)}
								</div>
								{prefs.customMode === "picture" && (
									<label className="block">
										<span className="mb-1 flex justify-between font-medium text-neutral-700">
											<span>{t("settings.wallpaper.customDim")}</span>
											<span>{prefs.customDim}%</span>
										</span>
										<input
											type="range"
											min={0}
											max={85}
											value={prefs.customDim}
											onChange={(e) => updateWallpaperPreferences({ customDim: Number(e.target.value) })}
											className="w-full accent-blue-600"
										/>
									</label>
								)}
							</div>
						)}

						{uploadError && <p className="text-xs text-red-600">{uploadError}</p>}
					</section>

					{/* Search & Filter 110+ Themes */}
					<section className="space-y-3">
						<div className="relative">
							<Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
							<input
								type="search"
								value={search}
								onChange={(e) => setSearch(e.target.value)}
								placeholder={t("settings.wallpaper.searchPlaceholder")}
								className="h-9 w-full rounded-xl border border-neutral-200 bg-neutral-50 pl-9 pr-3 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-blue-600 focus:bg-white focus:outline-none"
							/>
						</div>

						<div className="flex flex-wrap gap-1.5 text-xs">
							{(
								[
									["all", t("settings.wallpaper.filterAll")],
									["favorites", `★ ${t("settings.wallpaper.filterFavorites")}`],
									["dark", t("settings.wallpaper.filterDark")],
									["light", t("settings.wallpaper.filterLight")],
								] as const
							).map(([id, label]) => (
								<button
									key={id}
									type="button"
									onClick={() => setToneFilter(id)}
									className={clsx(
										"rounded-full px-2.5 py-1 font-medium transition-colors",
										toneFilter === id
											? "bg-neutral-900 text-white"
											: "bg-neutral-100 text-neutral-700 hover:bg-neutral-200",
									)}
								>
									{label}
								</button>
							))}
						</div>

						<div className="flex flex-wrap gap-1.5 text-xs">
							<button
								type="button"
								onClick={() => setCategoryFilter("all")}
								className={clsx(
									"rounded-lg px-2 py-1 font-medium transition-colors",
									categoryFilter === "all"
										? "bg-blue-600 text-white"
										: "bg-neutral-100 text-neutral-700 hover:bg-neutral-200",
								)}
							>
								{t("settings.wallpaper.categoryAll")}
							</button>
							{WALLPAPER_CATEGORIES.map((cat) => (
								<button
									key={cat.id}
									type="button"
									onClick={() => setCategoryFilter(cat.id)}
									className={clsx(
										"rounded-lg px-2 py-1 font-medium transition-colors",
										categoryFilter === cat.id
											? "bg-blue-600 text-white"
											: "bg-neutral-100 text-neutral-700 hover:bg-neutral-200",
									)}
								>
									{t(CATEGORY_LABEL_KEYS[cat.id])}
								</button>
							))}
						</div>

						{filteredThemes.length === 0 ? (
							<p className="py-8 text-center text-sm text-neutral-500">
								{t("settings.wallpaper.emptyResults")}
							</p>
						) : (
							<div className="grid grid-cols-2 gap-2.5 pb-4">
								{filteredThemes.map((item) => (
									<ThemePreviewTile
										key={item.id}
										theme={item}
										active={prefs.id === item.id}
										favorite={prefs.favorites.includes(item.id)}
										glyphs={prefs.glyphs}
										engine={engine}
										customMedia={customMedia}
										customMode={prefs.customMode}
										onSelect={() => updateWallpaperPreferences({ id: item.id })}
										onToggleFavorite={() => toggleWallpaperFavorite(item.id)}
										favoriteAriaLabel={t("settings.wallpaper.favoriteToggle", { name: item.name })}
									/>
								))}
							</div>
						)}
					</section>
				</div>
			</aside>
		</div>,
		document.body,
	);
}

export function ThemeCustomizerButton({ className }: { className?: string }) {
	const { t } = useLanguage();
	const [open, setOpen] = useState(false);
	const prefs = useSyncExternalStore(subscribeWallpaper, readWallpaperPreferences, serverWallpaper);
	const activeTheme = resolveActiveWallpaperTheme(prefs);

	return (
		<>
			<Tooltip label={t("navigation.customizeTheme")}>
				<Button
					type="button"
					variant="ghost"
					size="sm"
					onClick={() => setOpen(true)}
					aria-label={t("navigation.customizeTheme")}
					aria-expanded={open}
					className={clsx("relative h-9 w-9 rounded-full p-0 text-neutral-600 hover:bg-neutral-200", className)}
				>
					<Palette className="h-5 w-5" />
					{activeTheme && (
						<span
							className="absolute bottom-1 right-1 h-2 w-2 rounded-full ring-1 ring-white"
							style={{ backgroundColor: activeTheme.accent }}
							aria-hidden="true"
						/>
					)}
				</Button>
			</Tooltip>
			<ThemeCustomizerDrawer open={open} onOpenChange={setOpen} />
		</>
	);
}
