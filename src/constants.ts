export const CANVAS_WIDTH = 133;

export const CANVAS_HEIGHT = 960;

export const CANVAS_ANTIALIAS = 'subpixel';
export const CANVAS_QUALITY = 'best';
export const CANVAS_PATTERN_QUALITY = 'best';

export const LANE_WIDTH = 10;

export const LASER_COLORS = [
	'rgba(60, 180, 255, 0.64)',
	'rgba(255, 80, 180, 0.64)',
];

export const LASER_COLORS_MIRROR = [
	'rgba(255, 80, 180, 0.64)',
	'rgba(60, 180, 255, 0.64)',
];

export const SCALE_FACTOR = 0.2;

export const enum LayerOrder {
	Lane,
	Measure,
	FXLong,
	BTLong,
	Laser1,
	Laser2,
	FXShort,
	BTShort,
	MAX,
}
