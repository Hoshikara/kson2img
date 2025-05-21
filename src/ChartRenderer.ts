import * as kson from "../kson-ts/types";
import { Chart, ChartSection, LaserSection, Measure } from "./types";
import {
	createCanvas,
	loadImage,
	GlobalFonts,
	type Canvas,
	type SKRSContext2D,
} from "@napi-rs/canvas";
import { CanvasSection } from "./CanvasSection";
import {
	CANVAS_W,
	CANVAS_H,
	LANE_W,
	LASER_COLORS,
	LASER_COLORS_MIRROR,
	LASER_LANE_W,
	LAYER_ORDER,
	TRACK_X,
	TRACK_W,
	TRACK_ROLLOVER,
	CANVAS_PADDING,
} from "./constants";
import {
	convertLaserPositions,
	generateMeasureData,
	getChartSections,
	getScale,
	scaleChartPulses,
} from "./helpers";
import path from "path";

export class ChartRenderer {
	chart: Chart;
	measureData: Measure[] = [];
	// Canvas has a dimension limitation of 32,768px
	// So we need to split the chart into multiple sections if needed
	canvasSections: CanvasSection[] = [];
	chartSections: ChartSection[] = [];
	chartSectionBuffers: Buffer[] = [];
	mirror: boolean;
	scale: number;

	constructor(chart: Chart, mirror: boolean = false) {
		// Uncomment for website usage
		// GlobalFonts.registerFromPath(
		// 	path.join(process.cwd(), "fonts/PixeloidMono.ttf"),
		// 	"Pixeloid Mono"
		// );

		this.scale = getScale(chart);
		this.chart = scaleChartPulses(chart, this.scale);
		this.measureData = generateMeasureData(this.chart, this.scale);
		this.mirror = mirror;

		convertLaserPositions(
			(this.chart.note?.laser ?? [[], []]) as [LaserSection[], LaserSection[]]
		);

		this.chartSections = getChartSections(this.measureData);

		for (const section of this.chartSections) {
			this.canvasSections.push(new CanvasSection(section, mirror));
		}
	}

	async render(): Promise<Buffer> {
		for (const section of this.canvasSections) {
			const { canvas, ctx, layers, chartSection } = section;
			const startPulse = chartSection.startPulse;

			ctx.closePath();
			ctx.beginPath();
			ctx.fillStyle = "black";
			ctx.fillRect(0, 0, canvas.width, canvas.height);
			ctx.fill();

			this.drawTrack(canvas, layers[LAYER_ORDER.Lane][1]);
			this.drawMeasures(canvas, layers[LAYER_ORDER.Measure][1], chartSection);

			for (let j = LAYER_ORDER.FXLong; j <= LAYER_ORDER.BTLong; j++) {
				const layer = layers[j];
				const isFx = j === LAYER_ORDER.FXLong;
				const notes = (isFx ? this.chart.note?.fx : this.chart.note?.bt) ?? [];

				this.drawNotes(
					canvas,
					layer[1],
					startPulse,
					notes,
					this.chart.note?.fx ?? [],
					isFx,
					undefined,
					true,
					false
				);
			}

			for (let j = LAYER_ORDER.Laser1; j < LAYER_ORDER.FXShort; j++) {
				const layer = layers[j];
				const laserIdx = j - LAYER_ORDER.Laser1;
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
					colors[laserIdx],
					false
				);
				this.drawLasers(
					canvas,
					layer[1],
					startPulse,
					lasers,
					curveTypes,
					"rgba(0, 0, 0, 0.46)",
					true
				);
			}

			for (let j = LAYER_ORDER.FXShort; j <= LAYER_ORDER.BTShort; j++) {
				const layer = layers[j];
				const isFx = j === LAYER_ORDER.FXShort;
				const notes = (isFx ? this.chart.note?.fx : this.chart.note?.bt) ?? [];
				const keySounds = isFx ? this.chart.impl.fxKeySounds : undefined;

				this.drawNotes(
					canvas,
					layer[1],
					startPulse,
					notes,
					this.chart.note?.fx ?? [],
					isFx,
					keySounds,
					false,
					true
				);
			}

			this.chartSectionBuffers.push(
				await section.generateImages(
					this.measureData.slice(chartSection.startIdx, chartSection.endIdx)
				)
			);
		}

		return this.stitchImages();
	}

	async stitchImages() {
		const widths: number[] = [];

		for (const section of this.canvasSections) {
			widths.push(CANVAS_W * section.chartSection.numCols);
		}

		const canvas = createCanvas(
			widths.reduce((a, b) => a + b, 0),
			CANVAS_H + TRACK_ROLLOVER * 2 + CANVAS_PADDING * 2
		);
		const ctx = canvas.getContext("2d");
		let x = 0;
		let i = 0;

		for (const buffer of this.chartSectionBuffers) {
			ctx.drawImage(await loadImage(buffer), x, 0);

			x += widths[i];
			i++;
		}

		return canvas.toBuffer("image/png");
	}

	drawTrack(canvas: Canvas, ctx: SKRSContext2D) {
		const x = TRACK_X + LASER_LANE_W;

		ctx.clearRect(0, 0, canvas.width, canvas.height);
		ctx.fillStyle = "rgb(50, 50, 50)";

		for (let i = 1; i < 4; i++) {
			ctx.beginPath();
			ctx.fillRect(x + i * LANE_W - 1, 0, 1, canvas.height);
		}

		this.drawLaserLanes(ctx, canvas.height);
	}

	drawLaserLanes(ctx: SKRSContext2D, h: number) {
		const x = TRACK_X + 1;
		const leftGrad = ctx.createLinearGradient(x, 0, x + 5, 0);
		const rightGrad = ctx.createLinearGradient(x + 46, 0, x + 46 + 5, 0);

		leftGrad.addColorStop(0, "rgb(10, 25, 40");
		leftGrad.addColorStop(0.5, "rgb(5, 15, 25");
		leftGrad.addColorStop(1, "rgb(10, 25, 40");

		rightGrad.addColorStop(0, "rgb(40, 10, 20");
		rightGrad.addColorStop(0.5, "rgb(25, 5, 10");
		rightGrad.addColorStop(1, "rgb(40, 10, 20");

		ctx.fillStyle = leftGrad;
		ctx.beginPath();
		ctx.fillRect(x, 0, 5, h);

		ctx.fillStyle = "rgba(30, 110, 100, 0.64)";
		ctx.beginPath();
		ctx.rect(x - 1, 0, 1, h);
		ctx.rect(x + 5, 0, 1, h);
		ctx.fill();

		ctx.fillStyle = rightGrad;
		ctx.beginPath();
		ctx.fillRect(x + 46, 0, 5, h);

		ctx.fillStyle = "rgba(130, 50, 80, 0.64)";
		ctx.beginPath();
		ctx.rect(x + 46 - 1, 0, 1, h);
		ctx.rect(x + 46 + 5, 0, 1, h);
		ctx.fill();
	}

	drawMeasures(canvas: Canvas, ctx: SKRSContext2D, section: ChartSection) {
		const x = TRACK_X;
		let y = canvas.height - 17;
		let prevBpm = -1;

		ctx.clearRect(0, 0, canvas.width, canvas.height);
		ctx.font = "9px 'Pixeloid Mono'";
		ctx.textBaseline = "bottom";

		for (let i = section.startIdx; i <= section.endIdx; i++) {
			const measure = this.measureData[i];
			const beatHeight = (kson.PULSE_RESOLUTION * this.scale) / measure.d;

			ctx.fillStyle = "rgb(150, 150, 150)";
			ctx.beginPath();
			ctx.fillRect(x, y, TRACK_W, 1);

			ctx.fillStyle = "rgb(50, 50, 50)";

			for (let j = 1; j <= measure.n; j++) {
				ctx.beginPath();
				ctx.fillRect(
					x + LASER_LANE_W,
					y - j * beatHeight,
					TRACK_W - LASER_LANE_W * 2,
					1
				);
			}

			ctx.textAlign = "right";

			if (measure.timeSigChange) {
				ctx.fillStyle = "rgb(200, 200, 0)";
				ctx.fillText(`${measure.n}/${measure.d}`, x - 1, y + 3);
			} else {
				const prevMeasure = this.measureData[i - 1];
				const distance = prevMeasure
					? (measure.start - prevMeasure.start) * this.scale
					: 0;

				if (i === 0 || distance > 3) {
					ctx.fillStyle = "rgb(150, 150, 150)";
					ctx.fillText((i + 1).toString().padStart(2, "0"), x - 1, y + 3);
				}
			}

			measure.bpmInfo.forEach(([start, bpm], i, self) => {
				const nextPulse = self[i + 1]?.[0] ?? -1;
				const doesOverlap = nextPulse === start;

				if (!doesOverlap && bpm !== prevBpm) {
					ctx.textAlign = "left";
					ctx.fillStyle = "rgb(0, 200, 0)";
					ctx.fillText(`${bpm}`, x + TRACK_W + 2, y - start + 3);

					prevBpm = bpm;
				}
			});

			if (measure.stops) {
				for (const stop of measure.stops) {
					const [start, length] = stop;
					const h = length * this.scale;

					ctx.fillStyle = "rgba(255, 0, 0, 0.32)";
					ctx.beginPath();
					ctx.fillRect(
						x + LASER_LANE_W,
						y - start * this.scale - h,
						TRACK_W - LASER_LANE_W * 2,
						h
					);
				}
			}

			y -= measure.length;
		}
	}

	drawNotes(
		canvas: Canvas,
		ctx: SKRSContext2D,
		sectionStartPulse: kson.Pulse,
		notes: (kson.Pulse | kson.ButtonNote)[][],
		fxNotes: (kson.Pulse | kson.ButtonNote)[][],
		isFx: boolean,
		keySounds?: [number[], number[]],
		onlyLongs?: boolean,
		onlyShorts?: boolean
	) {
		const startX = TRACK_X + LASER_LANE_W;

		ctx.clearRect(0, 0, canvas.width, canvas.height);

		notes.forEach((lane, laneIdx) => {
			lane.forEach((note, noteIdx) => {
				const isLong = Array.isArray(note);
				let h = 3;
				let pulse = 0;

				if (isLong) {
					pulse = note[0];
					h = note[1];
				} else {
					pulse = note;
				}

				const x = startX + laneIdx * (isFx ? LANE_W * 2 : LANE_W);
				const y = canvas.height - 17 - pulse - h + sectionStartPulse;

				ctx.beginPath();

				if (isLong) {
					if (!onlyShorts) {
						if (isFx) {
							ctx.fillStyle = "rgba(230, 140, 80, 0.5)";
							ctx.fillRect(x, y, 19, h);

							ctx.fillStyle = "rgb(230, 140, 80, 0.7)";
							ctx.fillRect(x, y, 1, h);
							ctx.fillRect(x + 18, y, 1, h);
						} else {
							const grad = ctx.createLinearGradient(x + 1, 0, x + 8, 0);

							grad.addColorStop(0, "rgb(60, 90, 120)");
							grad.addColorStop(0.2, "rgb(220, 240, 240)");
							grad.addColorStop(0.5, "rgb(190, 200, 210)");
							grad.addColorStop(0.8, "rgb(220, 240, 240)");
							grad.addColorStop(1, "rgb(60, 90, 120)");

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
							x + (LANE_W * 2 - 3),
							0
						);

						if (hasKeysound) {
							grad.addColorStop(0, "rgb(250, 250, 70)");
							grad.addColorStop(0.5, "rgb(250, 180, 50)");
							grad.addColorStop(1, "rgb(250, 250, 70)");
							ctx.fillStyle = "rgb(250, 160, 100)";
						} else {
							grad.addColorStop(0, "rgb(250, 180, 0)");
							grad.addColorStop(0.5, "rgb(250, 125, 0)");
							grad.addColorStop(1, "rgb(250, 180, 0)");
							ctx.fillStyle = "rgb(200, 100, 50)";
						}

						ctx.fillRect(x, y, 19, h);
						ctx.fillStyle = grad;
						ctx.fillRect(x + 1, y + 1, 17, h - 2);
					} else {
						const onFX = fxNotes[laneIdx < 2 ? 0 : 1].includes(note);

						if (onFX) {
							if (laneIdx === 0 || laneIdx === 2) {
								ctx.fillStyle = "rgb(130, 140, 160)";
								ctx.fillRect(x + 1, y, LANE_W - 2, h);
								ctx.fillStyle = "rgb(235, 245, 255)";
								ctx.fillRect(x + 2, y + 1, LANE_W - 4, h - 2);
							} else {
								ctx.fillStyle = "rgb(130, 140, 160)";
								ctx.fillRect(x, y, LANE_W - 2, h);
								ctx.fillStyle = "rgb(235, 245, 255)";
								ctx.fillRect(x + 1, y + 1, LANE_W - 4, h - 2);
							}
						} else {
							ctx.fillStyle = "rgb(130, 140, 160)";
							ctx.fillRect(x, y, LANE_W - 1, h);
							ctx.fillStyle = "rgb(235, 245, 255)";
							ctx.fillRect(x + 1, y + 1, LANE_W - 3, h - 2);
						}
					}
				}
			});
		});
	}

	drawLasers(
		canvas: Canvas,
		ctx: SKRSContext2D,
		sectionStartPulse: kson.Pulse,
		laserSections: LaserSection[],
		curveTypes: number[][],
		color: string,
		isInside: boolean
	) {
		// Center of left laser lane
		const NORMAL_X = TRACK_X + LASER_LANE_W * 0.5;
		// Center of left laser lane - 23
		// 23 is half the distance between the centers of both laser lanes
		const WIDE_X = NORMAL_X - 23;
		const HALF_LASER = 4;
		const SLAM_HEIGHT = 6;
		const SLAM_END_HEIGHT = 5;

		if (!isInside) {
			ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
		}

		laserSections.forEach((section, sectionIdx) => {
			const [startPulse, segments, wideVal] = section;
			const x0 = segments[0][1][0];
			let doesEndWithSlam = false;
			let extendSegment = false;

			ctx.save();
			ctx.translate(
				wideVal === 1 ? NORMAL_X : WIDE_X,
				canvas.height - 17 - startPulse + sectionStartPulse
			);

			if (isInside) {
				ctx.filter = "blur(1px)";
			} else {
				ctx.filter = "saturate(2)";
			}

			if (!isInside) {
				// Laser start indicator
				ctx.beginPath();
				ctx.fillStyle = "rgb(255, 255, 155)";
				ctx.fillRect(x0 - (HALF_LASER - 0.5), 0, (HALF_LASER - 0.5) * 2, 1);

				ctx.beginPath();
				ctx.strokeStyle = color;
				ctx.lineWidth = 1.5;
				ctx.moveTo(x0 - (HALF_LASER - 0.5), 6.5);
				ctx.lineTo(x0, 2.5);
				ctx.lineTo(x0 + (HALF_LASER - 0.5), 6.5);
				ctx.stroke();
			}

			ctx.beginPath();

			// Create a path upwards on the left side of the laser
			segments.forEach((segment, segmentIdx) => {
				const [x1, x2] = segment[1];
				const y = -segment[0];
				const isSlam = x1 !== x2;
				const pathFunc = segmentIdx === 0 ? ctx.moveTo : ctx.lineTo;

				if (isSlam) {
					const isLeftToRight = x1 < x2;
					const flowsIntoCurve =
						curveTypes[sectionIdx] && curveTypes[sectionIdx][segmentIdx] > 1;
					const curveStartSegment = segments[segmentIdx + 1];

					if (isLeftToRight) {
						pathFunc.call(ctx, x1 - HALF_LASER + (isInside ? 1 : 0), y);
						ctx.lineTo(
							x1 - HALF_LASER + (isInside ? 1 : 0),
							y - SLAM_HEIGHT + (isInside ? 1 : 0)
						);

						if (flowsIntoCurve && curveStartSegment) {
							const cx1 = curveStartSegment[1][0];
							const offset = x2 < cx1 ? HALF_LASER : -HALF_LASER;

							// Offset is the distance to connect the curve to the slam
							// this could either be offseting to the left or right
							// x2 < cx1 means the curve follows the direction of the slam
							// otherwise it goes the opposite direction

							ctx.lineTo(
								cx1 + offset + (isInside ? 1 : 0),
								y - SLAM_HEIGHT + (isInside ? 1 : 0)
							);
						} else {
							ctx.lineTo(
								x2 - HALF_LASER + (isInside ? 1 : 0),
								y - SLAM_HEIGHT + (isInside ? 1 : 0)
							);
						}
					} else {
						if (isInside) {
							pathFunc.call(ctx, x1 - HALF_LASER + (isInside ? 1 : 0), y);
							ctx.lineTo(
								x1 - HALF_LASER + (isInside ? 1 : 0),
								y - (isInside ? 1 : 0)
							);
						} else {
							pathFunc.call(
								ctx,
								x1 - HALF_LASER + (isInside ? 1 : 0),
								y - (isInside ? 1 : 0)
							);
						}
						ctx.lineTo(
							x2 - HALF_LASER + (isInside ? 1 : 0),
							y - (isInside ? 1 : 0)
						);

						if (!flowsIntoCurve) {
							ctx.lineTo(x2 - HALF_LASER + (isInside ? 1 : 0), y - SLAM_HEIGHT);
						}
					}

					if (segmentIdx === segments.length - 1) {
						doesEndWithSlam = true;

						ctx.lineTo(
							x2 - HALF_LASER + (isInside ? 1 : 0),
							y - (SLAM_HEIGHT + SLAM_END_HEIGHT)
						);
					}
				} else {
					const isLast = segmentIdx === segments.length - 1;
					const isStraightSegment = x1 === x2;
					const prevSegment = segments[segmentIdx - 1];
					const isSmallSegmentAfterSlam =
						prevSegment &&
						prevSegment[1][0] !== prevSegment[1][1] &&
						segment[0] - prevSegment[0] <= SLAM_HEIGHT;
					const isOnlySegment = segments.length === 1;

					if (isOnlySegment) {
						extendSegment = true;

						ctx.moveTo(x1 - HALF_LASER + (isInside ? 1 : 0), y);
						ctx.lineTo(x1 - HALF_LASER + (isInside ? 1 : 0), y - SLAM_HEIGHT);
					} else if (isLast && isStraightSegment && isSmallSegmentAfterSlam) {
						extendSegment = true;

						pathFunc.call(
							ctx,
							x1 - HALF_LASER + (isInside ? 1 : 0),
							y - SLAM_HEIGHT
						);
					} else {
						pathFunc.call(ctx, x1 - HALF_LASER + (isInside ? 1 : 0), y);
					}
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

					if (segmentIdx === 0) {
						if (doesEndWithSlam) {
							ctx.lineTo(
								x2 + HALF_LASER - (isInside ? 1 : 0),
								y - (SLAM_HEIGHT + SLAM_END_HEIGHT)
							);
						} else if (extendSegment) {
							ctx.lineTo(x2 + HALF_LASER - (isInside ? 1 : 0), y - SLAM_HEIGHT);
						}
					}

					if (isSlam) {
						const isLeftToRight = x1 < x2;
						const flowsIntoCurve =
							curveTypes[sectionIdx] &&
							curveTypes[sectionIdx][segments.length - segmentIdx - 1] > 1;
						const prevCurveSegment = self[segmentIdx - 1];

						if (isLeftToRight) {
							if (!flowsIntoCurve) {
								ctx.lineTo(
									x2 + HALF_LASER - (isInside ? 1 : 0),
									y - SLAM_HEIGHT
								);
							}

							ctx.lineTo(
								x2 + HALF_LASER - (isInside ? 1 : 0),
								y - (isInside ? 1 : 0)
							);
							ctx.lineTo(
								x1 + HALF_LASER - (isInside ? 1 : 0),
								y - (isInside ? 1 : 0)
							);

							if (isInside) {
								ctx.lineTo(x1 + HALF_LASER - (isInside ? 1 : 0), y);
							}
						} else {
							if (flowsIntoCurve && prevCurveSegment) {
								const cx1 = prevCurveSegment[1][0];
								const offset = cx1 < x2 ? -HALF_LASER : HALF_LASER;

								ctx.lineTo(
									cx1 + offset + (isInside ? 1 : 0),
									y - SLAM_HEIGHT + (isInside ? 1 : 0)
								);
							}

							ctx.lineTo(
								x2 + HALF_LASER - (isInside ? 1 : 0),
								y - SLAM_HEIGHT + (isInside ? 1 : 0)
							);
							ctx.lineTo(
								x1 + HALF_LASER - (isInside ? 1 : 0),
								y - SLAM_HEIGHT + (isInside ? 1 : 0)
							);
							ctx.lineTo(x1 + HALF_LASER - (isInside ? 1 : 0), y);
						}
					} else {
						ctx.lineTo(x2 + HALF_LASER - (isInside ? 1 : 0), y);
					}
				});

			ctx.closePath();
			ctx.fillStyle = color;
			ctx.fill();
			ctx.restore();
		});
	}
}
