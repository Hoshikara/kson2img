export const CANVAS_WIDTH = 133;

export const CANVAS_HEIGHT = 960;

export const LANE_WIDTH = 10;

export const SCALE_FACTOR = 0.2;

export const LASER_COLORS = [
	"rgba(80, 145, 255, 0.24)",
	"rgba(255, 90, 135, 0.24)",
];

export const LASER_COLORS_MIRROR = LASER_COLORS.slice().reverse();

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
