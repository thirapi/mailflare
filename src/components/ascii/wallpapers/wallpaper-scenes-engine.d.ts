export type WallpaperGlyphMode = "ascii" | "braille" | "blocks" | "katakana";
export type WallpaperScale = "fine" | "normal" | "chunky";

export type CustomGridSampleBuffer = {
	cols: number;
	rows: number;
	lum: Float32Array;
	idx: Uint8Array;
};

export type CustomGridSampler = (cols: number, rows: number, cellAspect: number) => CustomGridSampleBuffer | null;

export type DrawAsciiSceneTheme = {
	id: string;
	light: boolean;
	sky: string;
	floor: string;
	beam: string;
	ink?: string;
	glyph: string;
};

export type DrawAsciiSceneCalmBox = {
	l: number;
	r: number;
	t?: number;
} | null;

export type DrawAsciiSceneOptions = {
	energy?: number;
	pulse?: number;
	glyphs?: WallpaperGlyphMode;
	scale?: WallpaperScale;
	noMask?: boolean;
};

export type DrawAsciiSceneFn = ((
	ctx: CanvasRenderingContext2D,
	width: number,
	height: number,
	theme: DrawAsciiSceneTheme,
	seconds: number,
	strength?: number,
	calm?: DrawAsciiSceneCalmBox,
	fx?: DrawAsciiSceneOptions,
) => void) & {
	setCustomPalette: (pal: string[]) => void;
	setCustomSampler: (fn: CustomGridSampler | null) => void;
};

export const drawAsciiScene: DrawAsciiSceneFn;
