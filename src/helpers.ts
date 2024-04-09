import * as kson from '../kson-ts/types';
import * as ksonImpl from '../kson-ts/impl';
import { Chart, ChartSection, LaserSection, Measure } from './types';

export const CANVAS_HEIGHT = 960;
export const CANVAS_WIDTH = 117;
export const LASER_COLORS = [
	'rgba(60, 180, 255, 0.6)',
	'rgba(255, 80, 180, 0.6)',
];
export const LASER_COLORS_MIRROR = [
	'rgba(255, 80, 180, 0.6)',
	'rgba(60, 180, 255, 0.6)',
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

// To simplify drawing, convert laser positions which are percetanges [0, 1]
// to pixel positions for the track
export function convertLaserPositions(
	lasers: [LaserSection[], LaserSection[]]
) {
	lasers.forEach((side) => {
		side.forEach(([_, segments, wideVal]) => {
			const TRACK_WIDTH = wideVal === 1 ? 46 : 92;

			segments.forEach((segment) => {
				segment[1][0] = segment[1][0] * TRACK_WIDTH;
				segment[1][1] = segment[1][1] * TRACK_WIDTH;
			});
		});
	});
}

export function generateMeasureData(measureData: Measure[], chart: Chart) {
	const timeSigs = chart.beat.time_sig;
	let timeSig = timeSigs[0];
	let startPulse = 0;
	let prevBpm = -1;

	for (let i = 0; i < chart.impl.endMeasure; i++) {
		const newTimeSig = timeSigs.find((timeSig) => timeSig[0] === i);

		timeSig = newTimeSig ?? timeSig;

		const beatHeight = (kson.PULSE_RESOLUTION * SCALE_FACTOR) / timeSig[1][1];
		const length = beatHeight * timeSig[1][0];
		const bpmInfo = chart.beat.bpm.find(
			([pulse]) => startPulse === 0 || pulse === startPulse
		);
		let bpmChanged = false;

		if (bpmInfo && bpmInfo[1] !== prevBpm) {
			bpmChanged = true;
			prevBpm = bpmInfo[1];
		}

		measureData.push({
			start: startPulse,
			length,
			bpm: bpmChanged && bpmInfo && bpmInfo[1],
			timeSigChange: newTimeSig !== undefined || i === 0,
			n: timeSig[1][0],
			d: timeSig[1][1],
		});

		startPulse += length;
	}
}

export function getCanvasHeight(measureData: Measure[]) {
	return 38 + measureData.reduce((acc, measure) => acc + measure.length, 0);
}

export function getNumImageCols(measureData: Measure[]) {
	let numCols = 1;
	let height = 0;

	measureData.forEach((measure) => {
		if (height + measure.length > CANVAS_HEIGHT) {
			numCols++;
			height = 0;
		}

		height += measure.length;
	});

	return numCols;
}

export function getChartSections(measureData: Measure[]): ChartSection[] {
	const sections: ChartSection[] = [];
	let height = 0;
	let numCols = 0;
	let sectionHeight = 38;
	let startIdx = 0;
	let startPulse = 0;

	measureData.forEach((measure, i) => {
		if (height + measure.length > CANVAS_HEIGHT) {
			height = 0;
			numCols++;

			if (numCols * CANVAS_HEIGHT > 30000) {
				sections.push({
					height: sectionHeight,
					numCols,
					startIdx,
					startPulse,
					endIdx: i,
				});

				sectionHeight = 38;
				startIdx = i;
				startPulse = measure.start;
				numCols = 0;
			}
		}

		height += measure.length;
		sectionHeight += measure.length;
	});

	sections.push({
		height: sectionHeight,
		numCols: numCols + 1,
		startIdx,
		startPulse,
		endIdx: measureData.length - 1,
	});

	return sections;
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
