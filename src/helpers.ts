import { Pulse, PULSE_RESOLUTION } from "../kson-ts/types";
import { CANVAS_H, SCALE_FACTOR } from "./constants";
import { Chart, ChartSection, LaserSection, Measure } from "./types";

// To simplify drawing, convert laser positions which are percentages [0, 1]
// to pixel positions for the track
export function convertLaserPositions(lasers: [LaserSection[], LaserSection[]]) {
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

export function generateMeasureData(chart: Chart, scale: number) {
	const measureData: Measure[] = [];
	const timeSigs = chart.beat.time_sig;
	let timeSig = timeSigs.filter(([measureIdx]) => measureIdx === 0).pop() ?? timeSigs[0];
	let startPulse = 0;

	for (let i = 0; i < chart.impl.endMeasure; i++) {
		const newTimeSig = timeSigs.filter((timeSig) => timeSig[0] === i).pop();

		timeSig = newTimeSig ?? timeSig;

		const beatHeight = (PULSE_RESOLUTION * scale) / timeSig[1][1];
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
		if (height + measure.length > CANVAS_H) {
			height = 0;
			numCols++;

			if (numCols * CANVAS_H > 30000) {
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

function getLastPulse(chart: Chart) {
	const timeSigs = chart.beat.time_sig;
	let timeSig = timeSigs.filter(([measureIdx]) => measureIdx === 0).pop() ?? timeSigs[0];
	let pulse = 0;

	for (let i = 0; i < chart.impl.endMeasure; i++) {
		const newTimeSig = timeSigs.filter((timeSig) => timeSig[0] === i).pop();

		timeSig = newTimeSig ?? timeSig;

		const beatHeight = PULSE_RESOLUTION / timeSig[1][1];
		const length = beatHeight * timeSig[1][0];

		pulse += length;
	}

	return pulse;
}

function getModeBPM(chart: Chart) {
	const bpmToPulseDuration: Record<string, Pulse> = {};
	const lastPulse = getLastPulse(chart);
	let modeBPM = chart.beat.bpm[0][1] ?? 0;
	let mostPulses = -1;

	chart.beat.bpm.forEach(([pulse, bpm], i, self) => {
		if (bpm) {
			const bpmStr = bpm.toString();
			const nextPulse = self[i + 1]?.[0] ?? lastPulse;
			const duration = nextPulse - pulse;

			if (!bpmToPulseDuration[bpmStr]) {
				bpmToPulseDuration[bpmStr] = duration;
			} else {
				bpmToPulseDuration[bpmStr] += duration;
			}
		}
	});

	for (const [bpm, pulses] of Object.entries(bpmToPulseDuration)) {
		if (pulses > mostPulses) {
			modeBPM = Number(bpm);
			mostPulses = pulses;
		}
	}

	return modeBPM;
}

export function getScale(chart: Chart) {
	const modeBPM = getModeBPM(chart);

	if (modeBPM < 32) {
		return SCALE_FACTOR * 8;
	} else if (modeBPM < 64) {
		return SCALE_FACTOR * 4;
	} else if (modeBPM < 128) {
		return SCALE_FACTOR * 2;
	} else if (modeBPM >= 512) {
		return SCALE_FACTOR * 0.5;
	}

	return SCALE_FACTOR;
}

export function scaleChartPulses(chart: Chart, scale: number) {
	for (const entry of chart.beat.bpm) {
		entry[0] *= scale;
	}

	if (chart.note?.bt) {
		for (const lane of chart.note.bt) {
			lane.forEach((note, i) => {
				if (Array.isArray(note)) {
					note[0] *= scale;
					note[1] *= scale;
				} else {
					lane[i] = note * scale;
				}
			});
		}
	}

	if (chart.note?.fx) {
		for (const lane of chart.note.fx) {
			lane.forEach((note, i) => {
				if (Array.isArray(note)) {
					note[0] *= scale;
					note[1] *= scale;
				} else {
					lane[i] = note * scale;
				}
			});
		}
	}

	if (chart.note?.laser) {
		for (const side of chart.note.laser) {
			for (const section of side) {
				section[0] *= scale;

				for (const segment of section[1]) {
					segment[0] *= scale;
				}
			}
		}
	}

	return chart;
}
