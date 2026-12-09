"use client";

import { useState, useSyncExternalStore } from "react";
import { useLanguage } from "@/components/language-provider";
import type { TranslationKey } from "@/lib/i18n/types";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Palette, RotateCcw } from "@/components/icons";
import { ASCII_ANIMATION_CHANGED_EVENT, readAsciiAnimationEnabled, saveAsciiAnimationEnabled } from "@/components/ascii/ascii-preferences";
import {
	DEFAULT_WALLPAPER_PREFERENCES,
	readWallpaperPreferences,
	resolveActiveWallpaperTheme,
	updateWallpaperPreferences,
	WALLPAPER_CHANGED_EVENT,
	type WallpaperPreferences,
} from "@/components/ascii/wallpapers/wallpaper-preferences";
import { getWallpaperTheme } from "@/components/ascii/wallpapers/wallpaper-catalog";
import { ThemeCustomizerDrawer } from "@/components/ascii/wallpapers/theme-customizer-drawer";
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

const QUICK_WALLPAPER_IDS = ["aurora", "clouds", "sakura", "koi", "tokyonight", "kyotopaper"] as const;

const OPTIONS: { value: ThemePreference; labelKey: TranslationKey }[] = [
	{ value: "system", labelKey: "settings.theme.system" },
	{ value: "light", labelKey: "settings.theme.light" },
	{ value: "dark", labelKey: "settings.theme.dark" },
];

function subscribeThemePreference(onChange: () => void) {
	window.addEventListener(THEME_CHANGED_EVENT, onChange);
	return () => window.removeEventListener(THEME_CHANGED_EVENT, onChange);
}

const serverThemePreference = (): ThemePreference => "system";

const STYLE_OPTIONS: { value: StylePreference; labelKey: TranslationKey }[] = [
	{ value: "classic", labelKey: "settings.style.classic" },
	{ value: "violet", labelKey: "settings.style.violet" },
];

function subscribeStylePreference(onChange: () => void) {
	window.addEventListener(STYLE_CHANGED_EVENT, onChange);
	return () => window.removeEventListener(STYLE_CHANGED_EVENT, onChange);
}

const serverStylePreference = (): StylePreference => "classic";

function subscribeAsciiAnimation(onChange: () => void) {
	window.addEventListener(ASCII_ANIMATION_CHANGED_EVENT, onChange);
	return () => window.removeEventListener(ASCII_ANIMATION_CHANGED_EVENT, onChange);
}

const serverAsciiAnimation = () => true;

function subscribeWallpaperPreference(onChange: () => void) {
	window.addEventListener(WALLPAPER_CHANGED_EVENT, onChange);
	window.addEventListener("storage", onChange);
	return () => {
		window.removeEventListener(WALLPAPER_CHANGED_EVENT, onChange);
		window.removeEventListener("storage", onChange);
	};
}

const serverWallpaperPreference = (): WallpaperPreferences => DEFAULT_WALLPAPER_PREFERENCES;

export function AppearanceSettings() {
	const { t } = useLanguage();
	const preference = useSyncExternalStore(subscribeThemePreference, readThemePreference, serverThemePreference);
	const style = useSyncExternalStore(subscribeStylePreference, readStylePreference, serverStylePreference);
	const asciiAnimation = useSyncExternalStore(subscribeAsciiAnimation, readAsciiAnimationEnabled, serverAsciiAnimation);
	const wallpaperPrefs = useSyncExternalStore(
		subscribeWallpaperPreference,
		readWallpaperPreferences,
		serverWallpaperPreference,
	);
	const activeWallpaper = resolveActiveWallpaperTheme(wallpaperPrefs);
	const [drawerOpen, setDrawerOpen] = useState(false);

	const quickIds = [...new Set([...wallpaperPrefs.favorites, ...QUICK_WALLPAPER_IDS])].slice(0, 6);

	return (
		<div className="space-y-3">
			<label className="flex items-start gap-3 rounded-xl bg-neutral-50 p-4">
				<span className="flex-1">
					<span className="block text-sm font-medium text-neutral-900">{t("settings.theme.label")}</span>
					<span className="mt-1 block text-sm text-neutral-500">
						{t("settings.theme.description")}
					</span>
				</span>
				<Select
					value={preference}
					aria-label={t("settings.theme.label")}
					className="py-1.5 text-sm text-neutral-900"
					onChange={(event) => {
						const next = event.target.value;
						if (!isThemePreference(next)) return;
						saveThemePreference(next);
					}}
				>
					{OPTIONS.map((option) => (
						<option key={option.value} value={option.value}>
							{t(option.labelKey)}
						</option>
					))}
				</Select>
			</label>
			<label className="flex items-start gap-3 rounded-xl bg-neutral-50 p-4">
				<span className="flex-1">
					<span className="block text-sm font-medium text-neutral-900">{t("settings.style.label")}</span>
					<span className="mt-1 block text-sm text-neutral-500">
						{t("settings.style.description")}
					</span>
				</span>
				<Select
					value={style}
					aria-label={t("settings.style.label")}
					className="py-1.5 text-sm text-neutral-900"
					onChange={(event) => {
						const next = event.target.value;
						if (!isStylePreference(next)) return;
						saveStylePreference(next);
					}}
				>
					{STYLE_OPTIONS.map((option) => (
						<option key={option.value} value={option.value}>
							{t(option.labelKey)}
						</option>
					))}
				</Select>
			</label>
			<div className="rounded-xl bg-neutral-50 p-4">
				<div className="flex flex-wrap items-start justify-between gap-3">
					<div className="min-w-0 flex-1">
						<p className="text-sm font-medium text-neutral-900">{t("settings.wallpaper.label")}</p>
						<p className="mt-1 text-sm text-neutral-500">{t("settings.wallpaper.description")}</p>
					</div>
					<div className="flex shrink-0 items-center gap-2">
						{activeWallpaper && (
							<Button
								type="button"
								variant="ghost"
								size="sm"
								onClick={() => updateWallpaperPreferences({ id: "none" })}
							>
								<RotateCcw className="h-3.5 w-3.5" />
								{t("settings.wallpaper.reset")}
							</Button>
						)}
						<Button type="button" variant="outline" size="sm" onClick={() => setDrawerOpen(true)}>
							<Palette className="h-4 w-4" />
							{t("settings.wallpaper.customizeButton")}
						</Button>
					</div>
				</div>
				<div className="mt-3 flex flex-wrap items-center gap-2">
					<button
						type="button"
						onClick={() => updateWallpaperPreferences({ id: "none" })}
						className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
							!activeWallpaper
								? "border-blue-600 bg-blue-50 text-blue-700"
								: "border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400"
						}`}
					>
						{t("settings.wallpaper.none")}
					</button>
					{quickIds.map((id) => {
						const item = getWallpaperTheme(id);
						if (!item) return null;
						const active = wallpaperPrefs.id === item.id;
						return (
							<button
								key={item.id}
								type="button"
								onClick={() => updateWallpaperPreferences({ id: item.id })}
								className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
									active
										? "border-blue-600 bg-blue-50 text-blue-700"
										: "border-neutral-200 bg-white text-neutral-700 hover:border-neutral-400"
								}`}
							>
								<span
									className="h-2.5 w-2.5 rounded-full border border-black/15"
									style={{ backgroundColor: item.accent }}
									aria-hidden="true"
								/>
								{item.name}
							</button>
						);
					})}
					{activeWallpaper && !quickIds.includes(activeWallpaper.id) && (
						<span className="inline-flex items-center gap-1.5 rounded-full border border-blue-600 bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
							<span
								className="h-2.5 w-2.5 rounded-full border border-black/15"
								style={{ backgroundColor: activeWallpaper.accent }}
								aria-hidden="true"
							/>
							{activeWallpaper.name}
						</span>
					)}
				</div>
			</div>
			<label className="flex items-start gap-3 rounded-xl bg-neutral-50 p-4">
				<span className="flex-1">
					<span className="block text-sm font-medium text-neutral-900">{t("settings.asciiAnimation.label")}</span>
					<span className="mt-1 block text-sm text-neutral-500">
						{t("settings.asciiAnimation.description")}
					</span>
				</span>
				<Switch checked={asciiAnimation} onCheckedChange={saveAsciiAnimationEnabled} aria-label={t("settings.asciiAnimation.label")} />
			</label>
			<ThemeCustomizerDrawer open={drawerOpen} onOpenChange={setDrawerOpen} />
		</div>
	);
}
