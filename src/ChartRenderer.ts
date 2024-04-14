import { readFileSync, rmSync, writeFileSync } from 'fs';
import * as kson from '../kson-ts/types';
import { Chart, ChartSection, LaserSection, Measure } from './types';
import {
	CANVAS_HEIGHT,
	CANVAS_WIDTH,
	LASER_COLORS,
	LASER_COLORS_MIRROR,
	LayerOrder,
	SCALE_FACTOR,
} from './constants';
import {
	convertLaserPositions,
	generateMeasureData,
	getChartSections,
	scaleChartPulses,
} from './helpers';
import {
	createCanvas,
	Image,
	type Canvas,
	type CanvasRenderingContext2D,
} from 'canvas';
import { CanvasSection } from './CanvasSection';

export class ChartRenderer {
	chart: Chart;
	measureData: Measure[] = [];
	// Canvas has a dimension limitation of 32,768px
	// So we need to split the chart into multiple sections if needed
	canvasSections: CanvasSection[] = [];
	chartSections: ChartSection[] = [];
	name: string;
	mirror: boolean;

	constructor(file: string = '', mirror: boolean = false) {
		this.chart = JSON.parse(readFileSync(file, 'utf-8'));
		this.name = 'r_' + file.split('\\')?.pop()?.split('.')[0];
		this.mirror = mirror;

		scaleChartPulses(this.chart);
		generateMeasureData(this.measureData, this.chart);
		convertLaserPositions(
			(this.chart.note?.laser ?? [[], []]) as [LaserSection[], LaserSection[]]
		);

		this.chartSections = getChartSections(this.measureData);

		this.chartSections.forEach((section) => {
			this.canvasSections.push(new CanvasSection(section, mirror));
		});
	}

	render(outputPath: string) {
		this.canvasSections.forEach((section, i) => {
			const { canvas, ctx, layers, chartSection } = section;
			const startPulse = chartSection.startPulse;

			ctx.fillStyle = 'black';
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			ctx.fill();

			this.drawLane(canvas, layers[LayerOrder.Lane][1]);
			this.drawMeasures(canvas, layers[LayerOrder.Measure][1], chartSection);

			for (let i = LayerOrder.FXLong; i <= LayerOrder.BTLong; i++) {
				const layer = layers[i];
				const isFx = i === LayerOrder.FXLong;
				const notes = (isFx ? this.chart.note?.fx : this.chart.note?.bt) ?? [];

				this.drawNotes(
					canvas,
					layer[1],
					startPulse,
					notes,
					isFx,
					undefined,
					true,
					false
				);
			}

			for (let i = LayerOrder.Laser1; i < LayerOrder.FXShort; i++) {
				const layer = layers[i];
				const j = i - LayerOrder.Laser1;
				const lasers = (this.chart.note?.laser?.[j] ?? []) as LaserSection[];
				const curveTypes = this.chart.impl.laserCurveTypes[j];
				const colors = this.mirror ? LASER_COLORS_MIRROR : LASER_COLORS;

				this.drawLasers(
					canvas,
					layer[1],
					startPulse,
					lasers,
					curveTypes,
					colors[j]
				);
			}

			for (let i = LayerOrder.FXShort; i <= LayerOrder.BTShort; i++) {
				const layer = layers[i];
				const isFx = i === LayerOrder.FXShort;
				const notes = (isFx ? this.chart.note?.fx : this.chart.note?.bt) ?? [];
				const keySounds = isFx ? this.chart.impl.fxKeySounds : undefined;

				this.drawNotes(
					canvas,
					layer[1],
					startPulse,
					notes,
					isFx,
					keySounds,
					false,
					true
				);
			}

			section.generateImages(
				this.name,
				i,
				outputPath,
				this.measureData.slice(chartSection.startIdx, chartSection.endIdx)
			);
		});

		this.stitchImages(outputPath);
	}

	stitchImages(outputPath: string) {
		const widths: number[] = [];

		this.canvasSections.forEach((section) => {
			widths.push(CANVAS_WIDTH * section.chartSection.numCols);
		});

		const canvas = createCanvas(
			widths.reduce((a, b) => a + b, 0),
			CANVAS_HEIGHT + 32
		);
		const ctx = canvas.getContext('2d');
		let x = 0;

		for (let i = 0; i < this.canvasSections.length; i++) {
			const img = new Image();
			const imgFile = `${outputPath}/${this.name}_h_${String(i).padStart(
				2,
				'0'
			)}.png`;
			img.src = imgFile;

			ctx.drawImage(img, x, 0);
			x += widths[i];
		}

		writeFileSync(
			`${outputPath}/${this.name}${this.mirror ? '_m' : ''}.png`,
			canvas.toBuffer()
		);

		for (let i = 0; i < this.canvasSections.length; i++) {
			const imgFile = `${outputPath}/${this.name}_h_${String(i).padStart(
				2,
				'0'
			)}.png`;

			rmSync(imgFile);
		}
	}

	drawLane(canvas: Canvas, ctx: CanvasRenderingContext2D) {
		ctx.clearRect(0, 0, canvas.width, canvas.height);
		ctx.fillStyle = 'rgb(50, 50, 50)';

		for (let i = 0; i < 3; i++) {
			ctx.beginPath();
			ctx.fillRect(48 + i * 10, 0, 1, canvas.height);
		}

		this.drawLaserLanes(ctx, canvas.height);
	}

	drawLaserLanes(ctx: CanvasRenderingContext2D, h: number) {
		const leftGrad = ctx.createLinearGradient(33, 0, 38, 0);
		const rightGrad = ctx.createLinearGradient(79, 0, 84, 0);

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

	drawMeasures(
		canvas: Canvas,
		ctx: CanvasRenderingContext2D,
		section: ChartSection
	) {
		let y = canvas.height - 14;

		ctx.clearRect(0, 0, canvas.width, canvas.height);
		ctx.font = 'bold 12px monospace';
		ctx.textBaseline = 'bottom';

		for (let i = section.startIdx; i <= section.endIdx; i++) {
			const measure = this.measureData[i];
			const beatHeight = (kson.PULSE_RESOLUTION * SCALE_FACTOR) / measure.d;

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
				const chars = measure.bpm.toString().split('');

				ctx.textAlign = 'left';
				ctx.fillStyle = 'rgb(0, 255, 0)';

				if (chars.length > 3 && chars.includes('.')) {
					const parts = measure.bpm.toString().split('.');

					ctx.fillText(`${parts[0]}`, 88, y + 5);
					ctx.fillText(`.${parts[1]}`, 88, y + 17);
				} else {
					ctx.fillText(`${measure.bpm}`, 88, y + 5);
				}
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
		}
	}

	drawNotes(
		canvas: Canvas,
		ctx: CanvasRenderingContext2D,
		sectionStartPulse: kson.Pulse,
		notes: (kson.Pulse | kson.ButtonNote)[][],
		isFx: boolean,
		keySounds?: [number[], number[]],
		onlyLongs?: boolean,
		onlyShorts?: boolean
	) {
		ctx.clearRect(0, 0, canvas.width, canvas.height);

		notes.forEach((lane, laneIdx) => {
			lane.forEach((note: kson.Pulse | kson.ButtonNote, noteIdx) => {
				const isLong = Array.isArray(note);
				let h = isFx ? 4 : 3;
				let pulse = 0;

				if (isLong) {
					pulse = note[0];
					h = note[1];
				} else {
					pulse = note;
				}

				const x = 39 + laneIdx * (isFx ? 20 : 10);
				const y = canvas.height - 14 - pulse - h + sectionStartPulse;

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
						const hasKeysound =
							((keySounds && keySounds[laneIdx][noteIdx]) || 0) > 0;
						const grad = ctx.createLinearGradient(x + 1, 0, x + 17, 0);

						if (hasKeysound) {
							grad.addColorStop(0, 'rgb(255, 255, 55)');
							grad.addColorStop(0.5, 'rgb(255, 155, 55)');
							grad.addColorStop(1, 'rgb(255, 255, 55)');
							ctx.fillStyle = 'rgb(225, 125, 75)';
						} else {
							grad.addColorStop(0, 'rgb(250, 180, 0)');
							grad.addColorStop(0.5, 'rgb(250, 125, 0)');
							grad.addColorStop(1, 'rgb(250, 180, 0)');
							ctx.fillStyle = 'rgb(200, 100, 50)';
						}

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
		canvas: Canvas,
		ctx: CanvasRenderingContext2D,
		sectionStartPulse: kson.Pulse,
		laserSections: LaserSection[],
		curveTypes: number[][],
		color: string
	) {
		const LASER_WIDTH = 8;
		const HALF_LASER = LASER_WIDTH * 0.5;
		const SLAM_HEIGHT = 6;
		const SLAM_END_HEIGHT = 4;

		ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

		laserSections.forEach(([startPulse, segments, wideVal], sectionIdx) => {
			ctx.save();
			ctx.translate(
				wideVal === 1 ? 35.5 : 12.5,
				canvas.height - 14 - startPulse + sectionStartPulse
			);

			segments.forEach((segment, i) => {
				const p1 = segment[1];
				const isSlam = p1[0] !== p1[1];
				const nextSegment = segments[i + 1];
				let y1 = segment[0];

				// Laser entry
				if (y1 === 0) {
					const x = p1[0];

					ctx.fillStyle = 'rgb(255, 255, 155)';
					ctx.beginPath();
					ctx.fillRect(x - HALF_LASER, 0, LASER_WIDTH, 1.5);
					ctx.strokeStyle = color;
					ctx.lineWidth = 2;
					ctx.beginPath();
					ctx.moveTo(x - HALF_LASER, 7);
					ctx.lineTo(x, 3);
					ctx.lineTo(x + HALF_LASER, 7);
					ctx.stroke();
				}

				ctx.fillStyle = color;
				ctx.beginPath();

				if (isSlam) {
					// 1 = left to right, -1 = right to left
					const dir = p1[0] < p1[1] ? 1 : -1;
					const dx = HALF_LASER * dir;
					const nextNextSegment = segments[i + 2];
					const isCurvedSlam = curveTypes[sectionIdx][i] > 1;

					ctx.fillStyle = color;
					ctx.beginPath();

					// Pretty much guaranteed that curved slams have at least 2 segments after it
					if (isCurvedSlam && nextSegment && nextNextSegment) {
						const p2 = nextSegment[1];
						const p3 = nextNextSegment[1];

						// Straight segment follows the slam
						if (p1[1] === p2[0]) {
							const w = 0.1 * dir;

							ctx.moveTo(p1[0] - dx, -y1 - SLAM_HEIGHT);
							ctx.lineTo(p2[0] - dx + w, -y1 - SLAM_HEIGHT);
							ctx.lineTo(p2[0] - dx + w, -y1);
							ctx.lineTo(p1[0] - dx, -y1);
						} else {
							if (dir === 1) {
								ctx.moveTo(p1[0] - HALF_LASER, -y1 - SLAM_HEIGHT);
								ctx.lineTo(p3[0] - HALF_LASER + 0.25, -y1 - SLAM_HEIGHT);
								ctx.lineTo(p1[1] - HALF_LASER + 0.25, -y1);
								ctx.lineTo(p1[0] - HALF_LASER, -y1);
							} else {
								ctx.moveTo(p3[1] + HALF_LASER - 0.25, -y1 - SLAM_HEIGHT);
								ctx.lineTo(p1[0] + HALF_LASER, -y1 - SLAM_HEIGHT);
								ctx.lineTo(p1[0] + HALF_LASER, -y1);
								ctx.lineTo(p1[1] + HALF_LASER - 0.25, -y1);
							}
						}
					} else {
						ctx.moveTo(p1[0] - dx, -y1 - SLAM_HEIGHT);
						ctx.lineTo(p1[1] + dx, -y1 - SLAM_HEIGHT);
						ctx.lineTo(p1[1] + dx, -y1);
						ctx.lineTo(p1[0] - dx, -y1);

						y1 += SLAM_HEIGHT;
					}

					ctx.closePath();
					ctx.fill();
				}

				if (nextSegment && i + 1 !== segments.length) {
					const [y2, p2] = nextSegment;
					let x1 = isSlam ? p1[1] : p1[0];
					let x2 = p2[0];

					// Straight segment
					if (p1[1] === p2[0]) {
						x1 = p1[1];
						x2 = p2[0];
					}

					ctx.fillStyle = color;
					ctx.beginPath();
					ctx.moveTo(x2 - HALF_LASER, -y2);
					ctx.lineTo(x2 + HALF_LASER, -y2);
					ctx.lineTo(x1 + HALF_LASER, -y1);
					ctx.lineTo(x1 - HALF_LASER, -y1);
					ctx.closePath();
					ctx.fill();
				}

				// Slam end
				if (isSlam && i === segments.length - 1) {
					ctx.fillStyle = color;
					ctx.beginPath();
					ctx.moveTo(p1[1] - HALF_LASER, -y1 - SLAM_END_HEIGHT);
					ctx.lineTo(p1[1] + HALF_LASER, -y1 - SLAM_END_HEIGHT);
					ctx.lineTo(p1[1] + HALF_LASER, -y1);
					ctx.lineTo(p1[1] - HALF_LASER, -y1);
					ctx.closePath();
					ctx.fill();
				}
			});

			ctx.restore();
		});
	}
}
