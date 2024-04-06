import { readFileSync, writeFileSync } from 'fs';
import * as kson from '../kson-ts/types';
import * as ksonImpl from '../kson-ts/impl';
import { Measure } from './types';
import {
	CANVAS_HEIGHT,
	COL_HEIGHT,
	SCALE_FACTOR,
	generateMeasureData,
	generateLaneHeights,
	scaleChartPulses,
} from './utils';
import {
	createCanvas,
	type Canvas,
	type CanvasRenderingContext2D,
} from 'canvas';

// TODO: Note objects not being drawn in the correct order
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

const COL_WIDTH = 97;
let CANVAS_WIDTH = COL_WIDTH;

const layers: [canvas: Canvas, ctx: CanvasRenderingContext2D][] = [];
const measureData: Measure[] = [];
const laneHeightsByCol: { [col: number]: number } = {};

function drawLaserLanes(ctx: CanvasRenderingContext2D, h: number) {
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
	ctx.fillRect(23, 0, 5, h);

	ctx.fillStyle = 'rgb(10, 85, 100)';
	ctx.beginPath();
	ctx.rect(22, 0, 1, h);
	ctx.rect(28, 0, 1, h);
	ctx.fill();

	ctx.fillStyle = rightGrad;
	ctx.beginPath();
	ctx.fillRect(69, 0, 5, h);

	ctx.fillStyle = 'rgb(110, 30, 70)';
	ctx.beginPath();
	ctx.rect(68, 0, 1, h);
	ctx.rect(74, 0, 1, h);
	ctx.fill();
}

function drawLanes(numColumns: number) {
	const ctx = layers[LayerOrder.Lane][1];

	ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

	for (let i = 0; i < numColumns; i++) {
		const h = (laneHeightsByCol[i] ?? CANVAS_HEIGHT) + 8 + 8;

		ctx.save();
		ctx.translate(i * COL_WIDTH, CANVAS_HEIGHT - h);

		drawLaserLanes(ctx, h);

		ctx.fillStyle = 'rgb(50, 50, 50)';

		for (let i = 0; i < 3; i++) {
			ctx.beginPath();
			ctx.rect(38 + i * 10, 0, 1, h);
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

		if (measureData[i + 1] && measureData[i + 1].col !== measure.col) {
			ctx.fillStyle = 'rgb(150, 150, 150)';
			ctx.beginPath();
			ctx.rect(x + 29, y - beatHeight * measure.n, 39, 1);
			ctx.fill();
		}

		ctx.textAlign = 'right';
		ctx.fillStyle = 'rgb(255, 255, 255)';
		ctx.fillText((i + 1).toString().padStart(2, '0'), x + 22, y + 5);

		if (measure.bpm) {
			ctx.textAlign = 'left';
			ctx.fillStyle = 'rgb(0, 255, 0)';
			ctx.fillText(`${measure.bpm}`, x + 76, y + 5);
		}

		// TODO: Draw time signature changes

		y -= measure.length;
	}
}

function drawNotes(
	ctx: CanvasRenderingContext2D,
	notes: (kson.Pulse | kson.ButtonNote)[][],
	isFx?: boolean
) {
	const y = COL_HEIGHT + 8;

	ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

	notes.forEach((lane, j) => {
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
			const relPulse = pulse - measure.colStartPulse;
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

function drawLasers(
	ctx: CanvasRenderingContext2D,
	laserSections: kson.LaserSection[],
	color: string
) {
	const LASER_WIDTH = 9;
	const SEGMENT_HEIGHT = 4;
	const SLAM_HEIGHT = 6;
	const END_HEIGHT = 6;
	const TRACK_WIDTH = 46;
	const y = COL_HEIGHT + 8;

	ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
	ctx.globalCompositeOperation = 'screen';

	laserSections.forEach(([startPulse, segments, wideVal]) => {
		const measure = getMeasureForPulse(startPulse);
		const relPulse = startPulse - measure.colStartPulse;
		const isWide = wideVal === 2;
		let isHead = true;

		ctx.save();
		ctx.translate(measure.col * COL_WIDTH, y - relPulse);

		segments.forEach(([pulse, pos, curve]) => {
			if (Array.isArray(pos)) {
				const isSlam = pos[0] !== pos[1];
				const pos0 = 22 + pos[0] * TRACK_WIDTH;
				const pos1 = 22 + pos[0] * TRACK_WIDTH;
				const sx = pos1;
				let sy = -pulse;

				if (isHead) {
					ctx.beginPath();
					ctx.fillStyle = color;
					ctx.fillRect(pos0 - 1, -6, LASER_WIDTH, 6);
					ctx.fillStyle = 'rgb(0, 255, 0)';
					ctx.fillRect(pos0 - 1, 0, LASER_WIDTH - 2, 2);
				}

				ctx.beginPath();
				ctx.fillStyle = color;

				if (isSlam) {
					sy -= SLAM_HEIGHT;

					// Either left to right or right to left
					if (pos[0] < pos[1]) {
						ctx.moveTo(sx + LASER_WIDTH, sy);
						ctx.lineTo(pos1 + LASER_WIDTH, 0);
						ctx.lineTo(pos0, 0);
						ctx.lineTo(pos0, sy);
					} else {
						ctx.moveTo(sx + LASER_WIDTH, sy);
						ctx.lineTo(pos0 + LASER_WIDTH, sy);
						ctx.lineTo(pos0 + LASER_WIDTH, 0);
						ctx.lineTo(pos1 + LASER_WIDTH, 0);
					}
				}

				ctx.lineTo(sx, sy);
				const ex = pos1;
				const ey = sy - SEGMENT_HEIGHT;

				if (sx === ex) {
					ctx.lineTo(ex, ey);
					ctx.lineTo(ex + LASER_WIDTH, ey);
					ctx.lineTo(sx + LASER_WIDTH, sy);
				}

				ctx.closePath();
				ctx.fill();

				isHead = false;
			}
		});

		ctx.restore();
	});
}

function getMeasureForPulse(pulse: kson.Pulse): Measure {
	for (let i = 0; i < measureData.length; i++) {
		if (pulse < measureData[i].endPulse) {
			return measureData[i];
		}
	}

	return measureData[0];
}

function main() {
	const chart: ksonImpl.Chart = JSON.parse(readFileSync('chart.json', 'utf-8'));
	// @ts-ignore
	const numColumns = Math.ceil((chart.impl?.endMeasure ?? 4) / 4) - 1;

	CANVAS_WIDTH *= numColumns;

	const canvas: Canvas = createCanvas(CANVAS_WIDTH, CANVAS_HEIGHT);
	const ctx: CanvasRenderingContext2D = canvas.getContext('2d');

	scaleChartPulses(chart);
	generateMeasureData(measureData, chart);
	generateLaneHeights(laneHeightsByCol, measureData);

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

	const LASER_COLORS = ['rgb(100,155,255)', 'rgb(255,100,100)'];

	for (let i = 0; i < 2; i++) {
		const layer = layers[i + 3];
		drawLasers(layer[1], chart.note?.laser?.[i] ?? [], LASER_COLORS[i]);
		ctx.drawImage(layer[0], 0, 0);
	}

	writeFileSync('output.json', JSON.stringify(chart, null, 2));
	writeFileSync('output.png', canvas.toBuffer());
}

main();
