export const LANE_W = 10;
export const LASER_LANE_W = 7;

export const TRACK_X = 44;
export const TRACK_W = LANE_W * 4 + LASER_LANE_W * 2 - 1;
// Amount that leads into/out of a column
export const TRACK_ROLLOVER = 16;

export const CANVAS_W = TRACK_X + TRACK_W + TRACK_X;
// 4 measures @ 4/4
export const CANVAS_H = 4 * 192;
// Empty space at the top and bottom of renders
export const CANVAS_PADDING = 8;

export const SCALE_FACTOR = 0.2;

export const LASER_COLORS = ["rgba(80, 145, 255, 0.24)", "rgba(255, 90, 135, 0.24)"];

export const LASER_COLORS_MIRROR = LASER_COLORS.slice().reverse();

export const enum LAYER_ORDER {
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
