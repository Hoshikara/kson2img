import * as kson from '../kson-ts/types';
import * as ksonImpl from '../kson-ts/impl';
import { Measure } from './types';

// kson.PULSE_RESOLUTION is a bit too high for 1:1 pixel mapping
export const SCALE_FACTOR = 0.25;

export const COL_HEIGHT = kson.PULSE_RESOLUTION * SCALE_FACTOR * 4;
export const CANVAS_HEIGHT = COL_HEIGHT + 16;

export function generateMeasureData(
	measureData: Measure[],
	chart: ksonImpl.Chart
) {
	const timeSigs = chart.beat.time_sig;
	let timeSig = timeSigs[0];
	let startPulse = 0;
	// For keeping track of the current column height
	let currHeight = 0;
	// Incremented when currHeight exceeds COL_HEIGHT
	let col = 0;
	// Used to calculate the position of a note relative to the start of the column
	let colStartPulse = 0;

	// @ts-ignore
	for (let i = 0; i < chart.impl.endMeasure; i++) {
		// Add 1 here because measure indices are 1-based
		timeSig = timeSigs.find((timeSig) => timeSig[0] === i + 1) ?? timeSig;

		const length: kson.Pulse =
			kson.PULSE_RESOLUTION * (timeSig[1][0] / timeSig[1][1]) * SCALE_FACTOR;

		const bpmInfo = chart.beat.bpm.find(
			([pulse]) => startPulse === 0 || pulse - length === startPulse
		);

		if (currHeight + length > CANVAS_HEIGHT) {
			currHeight = 0;
			col++;
			colStartPulse = startPulse;
		}

		measureData.push({
			startPulse,
			endPulse: startPulse + length,
			col,
			colStartPulse,
			length,
			bpm: bpmInfo && bpmInfo[1],
			n: timeSig[1][0],
			d: timeSig[1][1],
		});

		currHeight += length;
		startPulse += length;
	}
}

export function generateLaneHeights(
	laneHeightsByCol: { [col: number]: number } = {},
	measureData: Measure[]
) {
	measureData.forEach((measure) => {
		const col = measure.col;

		if (laneHeightsByCol[col] === undefined) {
			laneHeightsByCol[col] = 0;
		}

		laneHeightsByCol[col] += measure.length;
	});
}

export function scaleChartPulses(chart: ksonImpl.Chart) {
	chart.beat.bpm.forEach((entry: kson.ByPulse<number>) => {
		entry[0] *= SCALE_FACTOR;
	});

	if (chart.note?.bt) {
		chart.note.bt.forEach((lane) => {
			lane.forEach((note: kson.Pulse | kson.ButtonNote, i) => {
				if (Array.isArray(note)) {
					note[0] *= SCALE_FACTOR;
					note[1] *= SCALE_FACTOR;
				} else {
					lane[i] = note * SCALE_FACTOR;
				}
			});
		});
	}

	if (chart.note?.fx) {
		chart.note.fx.forEach((lane) => {
			lane.forEach((note: kson.Pulse | kson.ButtonNote, i) => {
				if (Array.isArray(note)) {
					note[0] *= SCALE_FACTOR;
					note[1] *= SCALE_FACTOR;
				} else {
					lane[i] = note * SCALE_FACTOR;
				}
			});
		});
	}

	if (chart.note?.laser) {
		chart.note.laser.forEach((side) => {
			side.forEach((section: kson.LaserSection) => {
				section[0] *= SCALE_FACTOR;

				section[1].forEach((segment: kson.GraphSectionPoint) => {
					segment[0] *= SCALE_FACTOR;
				});
			});
		});
	}
}

export function getMostCommonBpm(
	bpmInfo: kson.ByPulse<number>[],
	endMeasure: number
): number {
	const pulseLenPerBpm: { [bpm: number]: number } = {};
	const lastPulse = endMeasure * kson.PULSE_RESOLUTION;

	if (bpmInfo.length === 1) {
		return bpmInfo[0][1];
	}

	bpmInfo.forEach(([pulse, bpm], i) => {
		if (pulseLenPerBpm[bpm] === undefined) {
			pulseLenPerBpm[bpm] = 0;
		}

		pulseLenPerBpm[bpm] += (bpmInfo[i + 1]?.[0] ?? lastPulse) - pulse;
	});

	return Number(
		Object.entries(pulseLenPerBpm).reduce((a, b) => (a[1] > b[1] ? a : b))[0]
	);
}
