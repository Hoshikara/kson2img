import { PULSE_RESOLUTION } from "../kson-ts/types";
import { SCALE_FACTOR, CANVAS_HEIGHT } from "./constants";
import { Chart, ChartSection, LaserSection, Measure } from "./types";

// To simplify drawing, convert laser positions which are percetanges [0, 1]
// to pixel positions for the track
export function convertLaserPositions(
	lasers: [LaserSection[], LaserSection[]]
) {
	for (const side of lasers) {
		for (const section of side) {
			const trackWidth = section[2] === 1 ? 46 : 92;

			for (const segment of section[1]) {
				segment[1][0] = segment[1][0] * trackWidth;
				segment[1][1] = segment[1][1] * trackWidth;
			}
		}
	}
}

export function generateMeasureData(chart: Chart) {
	const measureData: Measure[] = [];
	const timeSigs = chart.beat.time_sig;
	let timeSig = timeSigs[0];
	let startPulse = 0;

	for (let i = 0; i < chart.impl.endMeasure; i++) {
		const newTimeSig = timeSigs.find((timeSig) => timeSig[0] === i);

		timeSig = newTimeSig ?? timeSig;

		const beatHeight = (PULSE_RESOLUTION * SCALE_FACTOR) / timeSig[1][1];
		const length = beatHeight * timeSig[1][0];

		measureData.push({
			start: startPulse,
			length,
			bpmInfo: chart.beat.bpm
				.filter(([pulse]) => pulse >= startPulse && pulse < startPulse + length)
				.map(([pulse, bpm]) => [pulse - startPulse, bpm]),
			timeSigChange: newTimeSig !== undefined || i === 0,
			n: timeSig[1][0],
			d: timeSig[1][1],
			stops: chart.impl.stops[i],
		});

		startPulse += length;
	}

	return measureData;
}

export function getChartSections(measureData: Measure[]) {
	const sections: ChartSection[] = [];
	let height = 0;
	let numCols = 0;
	let sectionHeight = 32;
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

				sectionHeight = 32;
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

export function scaleChartPulses(chart: Chart) {
	for (const entry of chart.beat.bpm) {
		entry[0] *= SCALE_FACTOR;
	}

	if (chart.note?.bt) {
		for (const lane of chart.note.bt) {
			lane.forEach((note, i) => {
				if (Array.isArray(note)) {
					note[0] *= SCALE_FACTOR;
					note[1] *= SCALE_FACTOR;
				} else {
					lane[i] = note * SCALE_FACTOR;
				}
			});
		}
	}

	if (chart.note?.fx) {
		for (const lane of chart.note.fx) {
			lane.forEach((note, i) => {
				if (Array.isArray(note)) {
					note[0] *= SCALE_FACTOR;
					note[1] *= SCALE_FACTOR;
				} else {
					lane[i] = note * SCALE_FACTOR;
				}
			});
		}
	}

	if (chart.note?.laser) {
		for (const side of chart.note.laser) {
			for (const section of side) {
				section[0] *= SCALE_FACTOR;

				for (const segment of section[1]) {
					segment[0] *= SCALE_FACTOR;
				}
			}
		}
	}

	return chart;
}
