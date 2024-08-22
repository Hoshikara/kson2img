import { readFileSync, rmSync, writeFileSync } from 'fs';
import * as kson from '../kson-ts/types';
import { Chart, ChartSection, LaserSection, Measure } from './types';
import {
	CANVAS_HEIGHT,
	CANVAS_WIDTH,
	LANE_WIDTH,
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

			ctx.closePath();
			ctx.beginPath();
			ctx.fillStyle = 'black';
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			ctx.fill();

			this.drawLane(canvas, layers[LayerOrder.Lane][1]);
			this.drawMeasures(canvas, layers[LayerOrder.Measure][1], chartSection);

			for (let j = LayerOrder.FXLong; j <= LayerOrder.BTLong; j++) {
				const layer = layers[j];
				const isFx = j === LayerOrder.FXLong;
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

			for (let j = LayerOrder.Laser1; j < LayerOrder.FXShort; j++) {
				const layer = layers[j];
				const laserIdx = j - LayerOrder.Laser1;
				const lasers = (this.chart.note?.laser?.[laserIdx] ??
					[]) as LaserSection[];
				const curveTypes = this.chart.impl.laserCurveTypes[laserIdx];
				const colors = this.mirror ? LASER_COLORS_MIRROR : LASER_COLORS;

				this.drawLasers(
					canvas,
					layer[1],
					startPulse,
					lasers,
					curveTypes,
					colors[laserIdx]
				);
			}

			for (let j = LayerOrder.FXShort; j <= LayerOrder.BTShort; j++) {
				const layer = layers[j];
				const isFx = j === LayerOrder.FXShort;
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
		const x = 56;

		ctx.clearRect(0, 0, canvas.width, canvas.height);
		ctx.fillStyle = 'rgb(40, 40, 40)';

		for (let i = 0; i < 3; i++) {
			ctx.beginPath();
			ctx.fillRect(x + i * LANE_WIDTH, 0, 1, canvas.height);
		}

		this.drawLaserLanes(ctx, canvas.height);
	}

	drawLaserLanes(ctx: CanvasRenderingContext2D, h: number) {
		const x = 41;
		const leftGrad = ctx.createLinearGradient(x, 0, x + 5, 0);
		const rightGrad = ctx.createLinearGradient(x + 46, 0, x + 46 + 5, 0);

		leftGrad.addColorStop(0, 'rgb(10, 25, 40');
		leftGrad.addColorStop(0.5, 'rgb(5, 15, 25');
		leftGrad.addColorStop(1, 'rgb(10, 25, 40');

		rightGrad.addColorStop(0, 'rgb(40, 10, 25');
		rightGrad.addColorStop(0.5, 'rgb(25, 5, 15');
		rightGrad.addColorStop(1, 'rgb(40, 10, 25');

		ctx.fillStyle = leftGrad;
		ctx.beginPath();
		ctx.fillRect(x, 0, 5, h);

		ctx.fillStyle = 'rgba(10, 85, 100, 0.64)';
		ctx.beginPath();
		ctx.rect(x - 1, 0, 1, h);
		ctx.rect(x + 5, 0, 1, h);
		ctx.fill();

		ctx.fillStyle = rightGrad;
		ctx.beginPath();
		ctx.fillRect(x + 46, 0, 5, h);

		ctx.fillStyle = 'rgba(110, 30, 70, 0.64)';
		ctx.beginPath();
		ctx.rect(x + 46 - 1, 0, 1, h);
		ctx.rect(x + 46 + 5, 0, 1, h);
		ctx.fill();
	}

	drawMeasures(
		canvas: Canvas,
		ctx: CanvasRenderingContext2D,
		section: ChartSection
	) {
		const x = 40;
		let y = canvas.height - 14;
		let prevBpm = -1;

		ctx.clearRect(0, 0, canvas.width, canvas.height);
		ctx.font = '700 9px SF Mono';
		ctx.textBaseline = 'bottom';
		ctx.lineWidth = 1;

		for (let i = section.startIdx; i <= section.endIdx; i++) {
			const measure = this.measureData[i];
			const beatHeight = (kson.PULSE_RESOLUTION * SCALE_FACTOR) / measure.d;

			ctx.strokeStyle = 'rgb(240, 240, 240)';
			ctx.beginPath();
			ctx.moveTo(x, y);
			ctx.lineTo(x + 53, y);
			ctx.stroke();

			ctx.strokeStyle = 'rgb(80, 80, 80)';

			for (let j = 1; j <= measure.n; j++) {
				ctx.beginPath();
				ctx.moveTo(x + 7, y - j * beatHeight);
				ctx.lineTo(x + 7 + 39, y - j * beatHeight);
				ctx.stroke();
			}

			ctx.textAlign = 'right';
			ctx.fillStyle = 'rgb(255, 255, 255)';
			ctx.fillText((i + 1).toString().padStart(2, '0'), x - 1, y + 4);

			if (measure.timeSigChange) {
				const w = ((i + 1).toString().padStart(2, '0').length + 1) * 4;

				ctx.fillStyle = 'rgb(240, 240, 0)';
				ctx.fillText(`${measure.n}/${measure.d}`, x - 1 - w - 3, y + 4);
			}

			for (const [start, bpm] of measure.bpmInfo) {
				if (bpm !== prevBpm) {
					ctx.textAlign = 'left';
					ctx.fillStyle = 'rgb(0, 255, 0)';
					ctx.fillText(`${bpm}`, x + 55, y - start + 4);

					prevBpm = bpm;
				}
			}

			if (measure.stops) {
				measure.stops.forEach(([start, length]) => {
					const h = length * SCALE_FACTOR;

					ctx.fillStyle = 'rgba(255, 0, 0, 0.32)';
					ctx.fillRect(x + 7, y - start * SCALE_FACTOR - h, 39, h);
				});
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
		const startX = 47;

		ctx.clearRect(0, 0, canvas.width, canvas.height);

		notes.forEach((lane, laneIdx) => {
			lane.forEach((note: kson.Pulse | kson.ButtonNote, noteIdx) => {
				const isLong = Array.isArray(note);
				let h = isFx ? 4 : 3.5;
				let pulse = 0;

				if (isLong) {
					pulse = note[0];
					h = note[1];
				} else {
					pulse = note;
				}

				const x = startX + laneIdx * (isFx ? LANE_WIDTH * 2 : LANE_WIDTH);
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
						const grad = ctx.createLinearGradient(
							x + 1,
							0,
							x + (LANE_WIDTH * 2 - 3),
							0
						);

						if (hasKeysound) {
							grad.addColorStop(0, 'rgb(255, 255, 55)');
							grad.addColorStop(0.5, 'rgb(255, 175, 55)');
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
						ctx.fillStyle = 'rgb(110, 125, 140)';
						ctx.fillRect(x, y, LANE_WIDTH - 1, h);
						ctx.fillStyle = 'rgb(235, 245, 255)';
						ctx.fillRect(x + 1, y + 1, LANE_WIDTH - 3, h - 2);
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
		const NORMAL_X = 43.5;
		const WIDE_X = 20.5;
		const HALF_LASER = 4;
		const SLAM_HEIGHT = 6;
		const SLAM_END_HEIGHT = 5;

		ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

		laserSections.forEach((section, sectionIdx) => {
			const [startPulse, segments, wideVal] = section;
			let x0 = segments[0][1][0];
			let doesEndWithSlam = false;

			ctx.save();
			ctx.translate(
				wideVal === 1 ? NORMAL_X : WIDE_X,
				canvas.height - 14 - startPulse + sectionStartPulse
			);

			// Laser start indicator
			ctx.beginPath();
			ctx.fillStyle = 'rgb(255, 255, 155)';
			ctx.fillRect(x0 - HALF_LASER, 0, HALF_LASER * 2, 1.5);

			ctx.beginPath();
			ctx.strokeStyle = color;
			ctx.lineWidth = 2;
			ctx.moveTo(x0 - HALF_LASER, 7.5);
			ctx.lineTo(x0, 3.5);
			ctx.lineTo(x0 + HALF_LASER, 7.5);
			ctx.stroke();

			ctx.beginPath();
			ctx.moveTo(0, 0);

			// Create a path upwards on the left side of the laser
			segments.forEach((segment, segmentIdx) => {
				const [x1, x2] = segment[1];
				const y = -segment[0];
				const isSlam = x1 !== x2;

				if (isSlam) {
					const isLeftToRight = x1 < x2;
					const flowsIntoCurve =
						curveTypes[sectionIdx] && curveTypes[sectionIdx][segmentIdx] > 1;
					const curveStartSegment = segments[segmentIdx + 1];

					if (isLeftToRight) {
						ctx.lineTo(x1 - HALF_LASER, y);
						ctx.lineTo(x1 - HALF_LASER, y - SLAM_HEIGHT);

						if (flowsIntoCurve && curveStartSegment) {
							const cx1 = curveStartSegment[1][0];
							const offset = x2 < cx1 ? HALF_LASER : -HALF_LASER;

							// Offset is the distance to connect the curve to the slam
							// this could either be offseting to the left or right
							// x2 < cx1 means the curve follows the direction of the slam
							// otherwise it goes the opposite direction

							ctx.lineTo(cx1 + offset, y - SLAM_HEIGHT);
						} else {
							ctx.lineTo(x2 - HALF_LASER, y - SLAM_HEIGHT);
						}
					} else {
						ctx.lineTo(x1 - HALF_LASER, y);
						ctx.lineTo(x2 - HALF_LASER, y);

						if (!flowsIntoCurve) {
							ctx.lineTo(x2 - HALF_LASER, y - SLAM_HEIGHT);
						}
					}

					if (segmentIdx === segments.length - 1) {
						doesEndWithSlam = true;

						ctx.lineTo(x2 - HALF_LASER, y - (SLAM_HEIGHT + SLAM_END_HEIGHT));
					}
				} else {
					ctx.lineTo(x1 - HALF_LASER, y);
				}
			});

			// Continue the path downwards on the right side of the laser
			// Making a copy here because there may be other canvas sections that use the same segments
			segments
				.slice()
				.reverse()
				.forEach((segment, segmentIdx, self) => {
					const [x1, x2] = segment[1];
					const y = -segment[0];
					const isSlam = x1 !== x2;

					if (doesEndWithSlam && segmentIdx === 0) {
						ctx.lineTo(x2 + HALF_LASER, y - (SLAM_HEIGHT + SLAM_END_HEIGHT));
					}

					if (isSlam) {
						const isLeftToRight = x1 < x2;
						const flowsIntoCurve =
							curveTypes[sectionIdx] &&
							curveTypes[sectionIdx][segments.length - segmentIdx - 1] > 1;
						const prevCurveSegment = self[segmentIdx - 1];

						if (isLeftToRight) {
							if (!flowsIntoCurve) {
								ctx.lineTo(x2 + HALF_LASER, y - SLAM_HEIGHT);
							}

							ctx.lineTo(x2 + HALF_LASER, y);
							ctx.lineTo(x1 + HALF_LASER, y);
						} else {
							if (flowsIntoCurve && prevCurveSegment) {
								const cx1 = prevCurveSegment[1][0];
								const offset = cx1 < x2 ? -HALF_LASER : HALF_LASER;

								ctx.lineTo(cx1 + offset, y - SLAM_HEIGHT);
							}

							ctx.lineTo(x2 + HALF_LASER, y - SLAM_HEIGHT);
							ctx.lineTo(x1 + HALF_LASER, y - SLAM_HEIGHT);
							ctx.lineTo(x1 + HALF_LASER, y);
						}
					} else {
						ctx.lineTo(x2 + HALF_LASER, y);
					}
				});

			ctx.closePath();
			ctx.fillStyle = color;
			ctx.fill();
			ctx.restore();
		});
	}
}
