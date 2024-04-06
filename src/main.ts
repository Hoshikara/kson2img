import { readFileSync, writeFileSync } from 'fs';
import * as kson from '../kson-ts/types';
import * as ksonImpl from '../kson-ts/impl';

import {
	createCanvas,
	type Canvas,
	type CanvasRenderingContext2D,
} from 'canvas';

// TODO: Note objects not being drawn correctly
enum LayerOrder {
	BTShort,
	FXLong,
	BTLong,
	FXShort,
	Laser,
	Measure,
	Lane,
	MAX,
}

interface Measure {
	start: kson.Pulse;
	end: kson.Pulse;
	col: number;
	colStart: number;
	length: kson.Pulse;
	// bpm: number;
	n: number;
	d: number;
}

// kson.PULSE_RESOLUTION is a bit too high for 1:1 pixel mapping
const SCALE_FACTOR = 0.25;

const COL_WIDTH = 97;
let CANVAS_WIDTH = COL_WIDTH;
const COL_HEIGHT = kson.PULSE_RESOLUTION * SCALE_FACTOR * 4;
const CANVAS_HEIGHT = COL_HEIGHT + 16;
const layers: [canvas: Canvas, ctx: CanvasRenderingContext2D][] = [];
const measureData: Measure[] = [];

function drawLaserLanes(ctx: CanvasRenderingContext2D) {
	const leftGrad = ctx.createLinearGradient(23, 0, 28, 0);
	const rightGrad = ctx.createLinearGradient(69, 0, 74, 0);

	leftGrad.addColorStop(0, 'rgb(10, 25, 40');
	leftGrad.addColorStop(0.5, 'rgb(5, 15, 25');
	leftGrad.addColorStop(1, 'rgb(10, 25, 40');

	rightGrad.addColorStop(0, 'rgb(40, 10, 25');
	rightGrad.addColorStop(0.5, 'rgb(25, 5, 15');
	rightGrad.addColorStop(1, 'rgb(40, 10, 25');

	ctx.fillStyle = leftGrad;
	ctx.beginPath();
	ctx.fillRect(23, 0, 5, CANVAS_HEIGHT);

	ctx.fillStyle = 'rgb(30, 105, 120)';
	ctx.beginPath();
	ctx.rect(22, 0, 1, CANVAS_HEIGHT);
	ctx.rect(28, 0, 1, CANVAS_HEIGHT);
	ctx.fill();

	ctx.fillStyle = rightGrad;
	ctx.beginPath();
	ctx.fillRect(69, 0, 5, CANVAS_HEIGHT);

	ctx.fillStyle = 'rgb(130, 50, 90)';
	ctx.beginPath();
	ctx.rect(68, 0, 1, CANVAS_HEIGHT);
	ctx.rect(74, 0, 1, CANVAS_HEIGHT);
	ctx.fill();
}

function drawLanes(numColumns: number) {
	const ctx = layers[LayerOrder.Lane][1];

	ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

	for (let i = 0; i < numColumns; i++) {
		ctx.save();
		ctx.translate(i * COL_WIDTH, 0);

		drawLaserLanes(ctx);

		ctx.fillStyle = 'rgb(50, 50, 50)';

		for (let i = 0; i < 3; i++) {
			ctx.beginPath();
			ctx.rect(38 + i * 10, 0, 1, CANVAS_HEIGHT + 16);
			ctx.fill();
		}

		ctx.restore();
	}
}

function drawMeasures() {
	const ctx = layers[LayerOrder.Measure][1];
	let x = 0;
	let y = COL_HEIGHT + 8;

	ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

	ctx.font = 'bold 12px monospace';
	ctx.textAlign = 'right';
	ctx.textBaseline = 'bottom';

	for (let i = 0; i < measureData.length; i++) {
		const measure = measureData[i];

		if (y - measure.length < 0) {
			x += COL_WIDTH;
			y = COL_HEIGHT + 8;
		}

		// TODO: Change beat height according to time signature
		let beatHeight = (kson.PULSE_RESOLUTION * SCALE_FACTOR) / 4;

		ctx.fillStyle = 'rgb(150, 150, 150)';
		ctx.beginPath();
		ctx.rect(x + 29, y, 39, 1);
		ctx.fill();

		ctx.fillStyle = 'rgb(50, 50, 50)';

		for (let j = 1; j < measure.n + 1; j++) {
			ctx.beginPath();
			ctx.rect(x + 29, y - j * beatHeight, 39, 1);
			ctx.fill();
		}

		ctx.fillStyle = 'rgb(255, 255, 255)';
		ctx.fillText((i + 1).toString().padStart(2, '0'), x + 22, y + 5);

		y -= measure.length;
	}
}

function drawNotes(
	ctx: CanvasRenderingContext2D,
	notes: (kson.Pulse | kson.ButtonNote)[][],
	isFx?: boolean
) {
	ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

	notes.forEach((lane, j) => {
		// Pulse accumulator to determine when to move to the next column
		let y = COL_HEIGHT + 8;

		lane.forEach((note: kson.Pulse | kson.ButtonNote) => {
			const isLong = Array.isArray(note);
			let h = 3;
			let pulse = 0;

			if (isLong) {
				pulse = note[0];
				h = note[1];
			} else {
				pulse = note;
			}

			const measure = getMeasureForPulse(pulse);
			const relPulse = pulse - measure.colStart;
			// if (j === 0) {
			// 	console.log(pulse, relPulse, measure.col);
			// }
			const ry = y - relPulse - h;
			const x = COL_WIDTH * measure.col + 29 + j * (isFx ? 20 : 10);

			ctx.beginPath();

			if (isLong) {
				if (isFx) {
					const grad = ctx.createLinearGradient(x, 0, x + 19, 0);

					grad.addColorStop(0, 'rgb(240, 140, 80)');
					grad.addColorStop(0.3, 'rgb(120, 65, 30)');
					grad.addColorStop(0.45, 'rgb(120, 65, 30)');
					grad.addColorStop(0.5, 'rgb(120, 80, 40)');
					grad.addColorStop(0.55, 'rgb(120, 65, 30)');
					grad.addColorStop(0.7, 'rgb(120, 65, 30)');
					grad.addColorStop(1, 'rgb(240, 140, 80)');

					ctx.fillStyle = grad;
					ctx.fillRect(x, ry, 19, h);
				} else {
					const grad = ctx.createLinearGradient(x + 1, 0, x + 8, 0);

					grad.addColorStop(0, 'rgb(60, 90, 120)');
					grad.addColorStop(0.2, 'rgb(220, 240, 240)');
					grad.addColorStop(0.5, 'rgb(190, 200, 210)');
					grad.addColorStop(0.8, 'rgb(220, 240, 240)');
					grad.addColorStop(1, 'rgb(60, 90, 120)');

					ctx.fillStyle = grad;
					ctx.fillRect(x + 1, ry, 7, h);
				}
			} else {
				if (isFx) {
					const grad = ctx.createLinearGradient(x + 1, 0, x + 17, 0);

					grad.addColorStop(0, 'rgb(250, 180, 0)');
					grad.addColorStop(0.5, 'rgb(250, 125, 0)');
					grad.addColorStop(1, 'rgb(250, 180, 0)');

					ctx.fillStyle = 'rgb(200, 100, 50)';
					ctx.fillRect(x, ry, 19, h);
					ctx.fillStyle = grad;
					ctx.fillRect(x + 1, ry + 1, 17, h - 2);
				} else {
					ctx.fillStyle = 'rgb(130, 145, 160)';
					ctx.fillRect(x, ry, 9, h);
					ctx.fillStyle = 'rgb(235, 245, 255)';
					ctx.fillRect(x + 1, ry + 1, 7, h - 2);
				}
			}
		});
	});
}

function getMeasureForPulse(pulse: kson.Pulse): Measure {
	for (let i = 0; i < measureData.length; i++) {
		if (pulse < measureData[i].end) {
			return measureData[i];
		}
	}

	return measureData[0];
}

function generateMeasureData(chart: ksonImpl.Chart) {
	const timeSigs = chart.beat.time_sig;
	let timeSig = timeSigs[0];
	let start = 0;
	let col = 0;
	// Col start is the starting pulse of the first measure
	// of the current column
	let colStart = 0;
	// For keeping track of the current column height
	let accumulator = 0;

	// @ts-ignore
	for (let i = 0; i < chart.impl.endMeasure; i++) {
		// Add 1 here because measure indices are 1-based
		timeSig = timeSigs.find((timeSig) => timeSig[0] === i + 1) ?? timeSig;

		const length =
			kson.PULSE_RESOLUTION * (timeSig[1][0] / timeSig[1][1]) * SCALE_FACTOR;

		if (accumulator + length > CANVAS_HEIGHT) {
			accumulator = 0;
			col++;
			// We moved columns so we need to update the column start
			colStart = start;
		}

		measureData.push({
			start,
			end: start + length,
			col,
			colStart,
			length: length,
			n: timeSig[1][0],
			d: timeSig[1][1],
		});

		accumulator += length;
		start += length;
	}
}

function scaleChartPulses(chart: ksonImpl.Chart) {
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

function getMostCommonBpm(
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

function main() {
	const chart: ksonImpl.Chart = JSON.parse(readFileSync('chart.json', 'utf-8'));
	// @ts-ignore
	const numColumns = Math.ceil((chart.impl?.endMeasure ?? 4) / 4);

	CANVAS_WIDTH *= numColumns;

	const canvas: Canvas = createCanvas(CANVAS_WIDTH, CANVAS_HEIGHT);
	const ctx: CanvasRenderingContext2D = canvas.getContext('2d');

	scaleChartPulses(chart);
	generateMeasureData(chart);
	console.log(measureData);

	for (let i: LayerOrder = 0; i < LayerOrder.MAX; i++) {
		const canvas = createCanvas(CANVAS_WIDTH, CANVAS_HEIGHT);
		layers.push([canvas, canvas.getContext('2d')]);
	}

	ctx.fillStyle = 'black';
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	ctx.fill();

	drawLanes(numColumns);
	drawMeasures();

	ctx.drawImage(layers[LayerOrder.Lane][0], 0, 0);
	ctx.drawImage(layers[LayerOrder.Measure][0], 0, 0);

	for (let i = 0; i < 3; i++) {
		const layer = layers[i];
		const isFx = i === LayerOrder.FXLong || i === LayerOrder.FXShort;

		if (isFx) {
			drawNotes(layer[1], chart.note?.fx ?? [], isFx);
		} else {
			drawNotes(layer[1], chart.note?.bt ?? [], isFx);
		}

		ctx.drawImage(layer[0], 0, 0);
	}

	writeFileSync('output.json', JSON.stringify(chart, null, 2));
	writeFileSync('output.png', canvas.toBuffer());
}

main();
