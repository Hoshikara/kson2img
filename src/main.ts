import { readFileSync, writeFileSync } from 'fs';
import * as kson from '../kson-ts/types';
import * as ksonImpl from '../kson-ts/impl';
import {
	createCanvas,
	Image,
	type Canvas,
	type CanvasRenderingContext2D,
} from 'canvas';

// KSON implementation extensions
interface Chart extends ksonImpl.Chart {
	impl: {
		endMeasure: number;
		laserExtras: [number[][], number[][]];
	};
}

type LaserSection = [y: kson.Pulse, v: GraphSectionPoint[], w: number];

type GraphSectionPoint = [
	ry: kson.Pulse,
	v: kson.GraphValue,
	curve: kson.GraphCurveValue
];

const CANVAS_WIDTH = 117;
const LASER_COLORS = ['rgba(60, 180, 255, 0.5)', 'rgba(255, 80, 180, 0.5)'];
let CANVAS_HEIGHT = 768;
let SCALE_FACTOR = 0.2;

// TODO: Note objects not being drawn in the correct order
enum LayerOrder {
	Lane,
	Measure,
	FXLong,
	BTLong,
	Laser,
	FXShort,
	BTShort,
	MAX,
}

interface Measure {
	start: kson.Pulse;
	length: kson.Pulse;
	bpm: number | undefined;
	timeSigChange: boolean;
	n: number;
	d: number;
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

function getCanvasHeight(measureData: Measure[]) {
	return 38 + measureData.reduce((acc, measure) => acc + measure.length, 0);
}

function generateMeasureData(measureData: Measure[], chart: Chart) {
	const timeSigs = chart.beat.time_sig;
	let timeSig = timeSigs[0];
	let startPulse = 0;

	for (let i = 0; i < chart.impl.endMeasure; i++) {
		// Add 1 here because measure indices are 1-based
		const newTimeSig = timeSigs.find((timeSig) => timeSig[0] === i + 1);

		timeSig = newTimeSig ?? timeSig;

		const length: kson.Pulse =
			kson.PULSE_RESOLUTION * (timeSig[1][0] / timeSig[1][1]) * SCALE_FACTOR;
		const bpmInfo = chart.beat.bpm.find(
			([pulse]) => startPulse === 0 || pulse - length === startPulse
		);

		measureData.push({
			start: startPulse,
			length,
			bpm: bpmInfo && bpmInfo[1],
			timeSigChange: newTimeSig !== undefined || i === 0,
			n: timeSig[1][0],
			d: timeSig[1][1],
		});

		startPulse += length;
	}
}

// Canvas has a maximum height of 32767
// So we need to scale the chart down if it exceeds this height
function setScale(chart: Chart) {
	const chartDeepCopy = JSON.parse(JSON.stringify(chart));
	const measureData: Measure[] = [];

	scaleChartPulses(chartDeepCopy);
	generateMeasureData(measureData, chartDeepCopy);
	let height = getCanvasHeight(measureData);

	if (height >= 32768) {
		while (height >= 32768) {
			CANVAS_HEIGHT *= 0.5;
			SCALE_FACTOR *= 0.5;
			height *= 0.5;
		}
	}
}

class ChartRenderer {
	chart: Chart;
	canvas: Canvas;
	ctx: CanvasRenderingContext2D;
	layers: [canvas: Canvas, ctx: CanvasRenderingContext2D][] = [];
	measureData: Measure[] = [];
	name: string;

	constructor(file: string) {
		this.chart = JSON.parse(readFileSync(file, 'utf-8'));
		this.name = file.split('.')[0];

		setScale(this.chart);
		scaleChartPulses(this.chart);
		generateMeasureData(this.measureData, this.chart);

		this.canvas = createCanvas(CANVAS_WIDTH, getCanvasHeight(this.measureData));
		this.ctx = this.canvas.getContext('2d');

		for (let i = 0; i < LayerOrder.MAX; i++) {
			const canvas = createCanvas(CANVAS_WIDTH, this.canvas.height);
			this.layers.push([canvas, canvas.getContext('2d')]);
		}

		writeFileSync('output.json', JSON.stringify(this.chart, null, 2));
	}

	render() {
		this.ctx.fillStyle = 'black';
		this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
		this.ctx.fill();

		this.drawLane();
		this.drawMeasures();

		for (let i = LayerOrder.FXLong; i <= LayerOrder.BTLong; i++) {
			const layer = this.layers[i];
			const isFx = i === LayerOrder.FXLong;

			if (isFx) {
				this.drawNotes(layer[1], this.chart.note?.fx ?? [], isFx, true, false);
			} else {
				this.drawNotes(layer[1], this.chart.note?.bt ?? [], isFx, true, false);
			}
		}

		for (let i = 0; i < 2; i++) {
			const layer = this.layers[LayerOrder.Laser];

			this.drawLasers(
				layer[1],
				(this.chart.note?.laser?.[i] ?? []) as LaserSection[],
				this.chart.impl.laserExtras[i],
				LASER_COLORS[i]
			);
		}

		for (let i = LayerOrder.FXShort; i <= LayerOrder.BTShort; i++) {
			const layer = this.layers[i];
			const isFx = i === LayerOrder.FXShort;

			if (isFx) {
				this.drawNotes(layer[1], this.chart.note?.fx ?? [], isFx, false, true);
			} else {
				this.drawNotes(layer[1], this.chart.note?.bt ?? [], isFx, false, true);
			}
		}

		this.layers.forEach((layer) => {
			this.ctx.drawImage(layer[0], 0, 0);
		});

		this.generateImages();
	}

	generateImages() {
		writeFileSync(`output/${this.name}_v.png`, this.canvas.toBuffer());

		const numCols = Math.ceil(this.chart.impl.endMeasure / 4);
		const canvas = createCanvas(CANVAS_WIDTH * numCols, CANVAS_HEIGHT);
		const ctx = canvas.getContext('2d');
		const img = new Image();
		img.src = `output/${this.name}_v.png`;
		// For accumulating the height of the current column
		let height = 0;
		let x = 0;
		let y = img.height;

		ctx.fillStyle = 'black';
		ctx.fillRect(0, 0, canvas.width, canvas.height);

		this.measureData.forEach((measure) => {
			if (height + measure.length > CANVAS_HEIGHT) {
				ctx.drawImage(
					img,
					0,
					y - height - 38,
					CANVAS_WIDTH,
					height + 38,
					x * CANVAS_WIDTH,
					CANVAS_HEIGHT - height,
					CANVAS_WIDTH,
					height
				);

				x++;
				y -= height;
				height = 0;
			}

			height += measure.length;
		});

		// Draw the last column
		ctx.drawImage(
			img,
			0,
			y - height - 38,
			CANVAS_WIDTH,
			height + 38,
			x * CANVAS_WIDTH,
			CANVAS_HEIGHT - height,
			CANVAS_WIDTH,
			height
		);

		writeFileSync(`output/${this.name}_h.png`, canvas.toBuffer());
	}

	drawLane() {
		const ctx = this.layers[LayerOrder.Lane][1];

		ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
		ctx.fillStyle = 'rgb(50, 50, 50)';

		for (let i = 0; i < 3; i++) {
			ctx.beginPath();
			ctx.fillRect(48 + i * 10, 0, 1, this.canvas.height);
		}

		this.drawLaserLanes(ctx);
	}

	drawLaserLanes(ctx: CanvasRenderingContext2D) {
		const leftGrad = ctx.createLinearGradient(33, 0, 38, 0);
		const rightGrad = ctx.createLinearGradient(79, 0, 84, 0);
		const h = this.canvas.height;

		leftGrad.addColorStop(0, 'rgb(10, 25, 40');
		leftGrad.addColorStop(0.5, 'rgb(5, 15, 25');
		leftGrad.addColorStop(1, 'rgb(10, 25, 40');

		rightGrad.addColorStop(0, 'rgb(40, 10, 25');
		rightGrad.addColorStop(0.5, 'rgb(25, 5, 15');
		rightGrad.addColorStop(1, 'rgb(40, 10, 25');

		ctx.fillStyle = leftGrad;
		ctx.beginPath();
		ctx.fillRect(33, 0, 5, h);

		ctx.fillStyle = 'rgb(10, 85, 100)';
		ctx.beginPath();
		ctx.rect(32, 0, 1, h);
		ctx.rect(38, 0, 1, h);
		ctx.fill();

		ctx.fillStyle = rightGrad;
		ctx.beginPath();
		ctx.fillRect(79, 0, 5, h);

		ctx.fillStyle = 'rgb(110, 30, 70)';
		ctx.beginPath();
		ctx.rect(78, 0, 1, h);
		ctx.rect(84, 0, 1, h);
		ctx.fill();
	}

	drawMeasures() {
		const ctx = this.layers[LayerOrder.Measure][1];
		let y = this.canvas.height - 14;

		ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
		ctx.font = 'bold 12px monospace';
		ctx.textBaseline = 'bottom';

		this.measureData.forEach((measure, i) => {
			// TODO: Change beat height according to time signature
			let beatHeight = (kson.PULSE_RESOLUTION * SCALE_FACTOR) / 4;

			ctx.fillStyle = 'rgb(150, 150, 150)';
			ctx.beginPath();
			ctx.rect(39, y, 39, 1);
			ctx.fill();

			ctx.fillStyle = 'rgb(50, 50, 50)';

			for (let j = 1; j <= measure.n; j++) {
				ctx.beginPath();
				ctx.rect(39, y - j * beatHeight, 39, 1);
				ctx.fill();
			}

			ctx.textAlign = 'right';
			ctx.fillStyle = 'rgb(255, 255, 255)';
			ctx.fillText((i + 1).toString().padStart(2, '0'), 30, y + 5);

			if (measure.bpm) {
				ctx.textAlign = 'left';
				ctx.fillStyle = 'rgb(0, 255, 0)';
				ctx.fillText(`${measure.bpm}`, 88, y + 5);
			}

			if (measure.timeSigChange) {
				ctx.textAlign = 'left';
				ctx.fillStyle = 'rgb(255, 255, 0)';
				ctx.fillText(
					`${measure.n}/${measure.d}`,
					88,
					measure.bpm ? y - 7 : y + 5
				);
			}

			y -= measure.length;
		});
	}

	drawNotes(
		ctx: CanvasRenderingContext2D,
		notes: (kson.Pulse | kson.ButtonNote)[][],
		isFx?: boolean,
		onlyLongs?: boolean,
		onlyShorts?: boolean
	) {
		ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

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

				const x = 39 + j * (isFx ? 20 : 10);
				const y = this.canvas.height - 14 - pulse - h;

				ctx.beginPath();

				if (isLong) {
					if (!onlyShorts) {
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
							ctx.fillRect(x, y, 19, h);
						} else {
							const grad = ctx.createLinearGradient(x + 1, 0, x + 8, 0);

							grad.addColorStop(0, 'rgb(60, 90, 120)');
							grad.addColorStop(0.2, 'rgb(220, 240, 240)');
							grad.addColorStop(0.5, 'rgb(190, 200, 210)');
							grad.addColorStop(0.8, 'rgb(220, 240, 240)');
							grad.addColorStop(1, 'rgb(60, 90, 120)');

							ctx.fillStyle = grad;
							ctx.fillRect(x + 1, y, 7, h);
						}
					}
				} else if (!onlyLongs) {
					if (isFx) {
						const grad = ctx.createLinearGradient(x + 1, 0, x + 17, 0);

						grad.addColorStop(0, 'rgb(250, 180, 0)');
						grad.addColorStop(0.5, 'rgb(250, 125, 0)');
						grad.addColorStop(1, 'rgb(250, 180, 0)');

						ctx.fillStyle = 'rgb(200, 100, 50)';
						ctx.fillRect(x, y, 19, h);
						ctx.fillStyle = grad;
						ctx.fillRect(x + 1, y + 1, 17, h - 2);
					} else {
						ctx.fillStyle = 'rgb(130, 145, 160)';
						ctx.fillRect(x, y, 9, h);
						ctx.fillStyle = 'rgb(235, 245, 255)';
						ctx.fillRect(x + 1, y + 1, 7, h - 2);
					}
				}
			});
		});
	}

	drawLasers(
		ctx: CanvasRenderingContext2D,
		laserSections: LaserSection[],
		laserExtras: number[][],
		color: string
	) {
		const LASER_WIDTH = 8;
		const HALF_LASER = LASER_WIDTH * 0.5;
		const SLAM_HEIGHT = 6;
		const END_HEIGHT = 4;
		const y = this.canvas.height - 14;

		ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
		ctx.globalCompositeOperation = 'lighten';

		laserSections.forEach(([startPulse, segments, wideVal], sectionNum) => {
			const startX = wideVal === 1 ? 35.5 : 12.5;
			const width = wideVal === 1 ? 46 : 92;

			ctx.save();
			ctx.translate(0, y - startPulse);

			segments.forEach(([currPulse, currPos], i) => {
				const isSlam = currPos[0] !== currPos[1];
				const nextSegment = segments[i + 1];
				let drawNext = true;

				// Laser entry
				if (currPulse === 0) {
					const x = startX + currPos[0] * width;

					ctx.fillStyle = 'rgb(255, 255, 155)';
					ctx.beginPath();
					ctx.fillRect(x - HALF_LASER, 0, LASER_WIDTH, 1.5);
					ctx.strokeStyle = color;
					ctx.lineWidth = 2;
					ctx.beginPath();
					ctx.moveTo(x - HALF_LASER + 0.5, 7);
					ctx.lineTo(x + 0.5, 3);
					ctx.lineTo(x + HALF_LASER + 0.5, 7);
					ctx.stroke();
				}

				ctx.fillStyle = color;
				ctx.beginPath();

				if (isSlam) {
					let x1 = startX + currPos[0] * width;
					let x2 = startX + currPos[1] * width;
					const dir = currPos[0] < currPos[1] ? 1 : -1;

					ctx.fillStyle = color;
					ctx.beginPath();

					// Cringe
					if (
						(nextSegment &&
							segments[i + 2] &&
							laserExtras[sectionNum][i] === 2) ||
						laserExtras[sectionNum][i] === 4
					) {
						const nextPos = nextSegment[1];
						const nextNextPos = segments[i + 2][1];

						if (dir === 1) {
							// Left to right
							if (nextPos[0] > currPos[1]) {
								// Convex
								ctx.moveTo(
									startX + currPos[0] * width - HALF_LASER,
									-currPulse - SLAM_HEIGHT
								);
								ctx.lineTo(
									startX + nextNextPos[0] * width - HALF_LASER + 0.25,
									-currPulse - SLAM_HEIGHT
								);
								ctx.lineTo(
									startX + currPos[1] * width - HALF_LASER + 0.25,
									-currPulse
								);
								ctx.lineTo(
									startX + currPos[0] * width - HALF_LASER,
									-currPulse
								);
							} else {
								// Pointy
								ctx.moveTo(
									startX + currPos[0] * width - HALF_LASER,
									-currPulse - SLAM_HEIGHT
								);
								ctx.lineTo(
									startX + nextNextPos[0] * width - HALF_LASER + 0.25,
									-currPulse - SLAM_HEIGHT
								);
								ctx.lineTo(
									startX + currPos[1] * width - HALF_LASER + 0.25,
									-currPulse
								);
								ctx.lineTo(
									startX + currPos[0] * width - HALF_LASER,
									-currPulse
								);
							}
						} else {
							// Right to left
							if (nextPos[0] < currPos[1]) {
								// Convex
								ctx.moveTo(
									startX + nextNextPos[0] * width + HALF_LASER - 0.25,
									-currPulse - SLAM_HEIGHT
								);
								ctx.lineTo(
									startX + currPos[0] * width + HALF_LASER,
									-currPulse - SLAM_HEIGHT
								);
								ctx.lineTo(
									startX + currPos[0] * width + HALF_LASER,
									-currPulse
								);
								ctx.lineTo(
									startX + currPos[1] * width + HALF_LASER - 0.25,
									-currPulse
								);
							} else {
								// Pointy
								ctx.moveTo(
									startX + nextNextPos[0] * width + HALF_LASER - 0.25,
									-currPulse - SLAM_HEIGHT
								);
								ctx.lineTo(
									startX + currPos[0] * width + HALF_LASER,
									-currPulse - SLAM_HEIGHT
								);
								ctx.lineTo(
									startX + currPos[0] * width + HALF_LASER,
									-currPulse
								);
								ctx.lineTo(
									startX + currPos[1] * width + HALF_LASER - 0.25,
									-currPulse
								);
							}
						}
					} else {
						// Points move clockwise starting from the top-left
						ctx.moveTo(x1 - HALF_LASER * dir, -currPulse - SLAM_HEIGHT);
						ctx.lineTo(x2 + HALF_LASER * dir, -currPulse - SLAM_HEIGHT);
						ctx.lineTo(x2 + HALF_LASER * dir, -currPulse);
						ctx.lineTo(x1 - HALF_LASER * dir, -currPulse);
						currPulse += SLAM_HEIGHT;
					}

					ctx.closePath();
					ctx.fill();
				}

				if (nextSegment && i + 1 !== segments.length) {
					const [nextPulse, nextPos] = nextSegment;
					let x1 = startX + (isSlam ? currPos[1] : currPos[0]) * width;
					let x2 = startX + nextPos[0] * width;

					// Straight segment
					if (currPos[1] === nextPos[0]) {
						x1 = startX + currPos[1] * width;
						x2 = startX + nextPos[0] * width;
					}

					ctx.fillStyle = color;
					ctx.beginPath();
					ctx.moveTo(x2 - HALF_LASER, -nextPulse);
					ctx.lineTo(x2 + HALF_LASER, -nextPulse);
					ctx.lineTo(x1 + HALF_LASER, -currPulse);
					ctx.lineTo(x1 - HALF_LASER, -currPulse);
					ctx.closePath();
					ctx.fill();
				}

				if (isSlam && i === segments.length - 1) {
					// Draw the slam end
					const x = startX + currPos[1] * width;

					ctx.fillStyle = color;
					ctx.beginPath();
					ctx.moveTo(x - HALF_LASER, -currPulse - END_HEIGHT);
					ctx.lineTo(x + HALF_LASER, -currPulse - END_HEIGHT);
					ctx.lineTo(x + HALF_LASER, -currPulse);
					ctx.lineTo(x - HALF_LASER, -currPulse);
					ctx.closePath();
					ctx.fill();
				}
			});

			ctx.restore();
		});
	}
}

const chartRenderer = new ChartRenderer('code0.json');

chartRenderer.render();
