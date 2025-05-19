import {
	TRACK_ROLLOVER,
	CANVAS_W,
	CANVAS_H,
	CANVAS_PADDING,
	LAYER_ORDER,
} from "./constants";
import { ChartSection, Measure } from "./types";
import {
	createCanvas,
	loadImage,
	type Canvas,
	type SKRSContext2D,
} from "@napi-rs/canvas";

export class CanvasSection {
	canvas: Canvas;
	ctx: SKRSContext2D;
	chartSection: ChartSection;
	layers: [canvas: Canvas, ctx: SKRSContext2D][];
	mirror: boolean;

	constructor(section: ChartSection, mirror: boolean) {
		this.canvas = createCanvas(CANVAS_W, section.height);
		this.ctx = this.canvas.getContext("2d");
		this.chartSection = section;
		this.layers = [];
		this.mirror = mirror;

		for (let i = 0; i < LAYER_ORDER.MAX; i++) {
			const currCanvas = createCanvas(CANVAS_W, section.height);

			this.layers.push([currCanvas, currCanvas.getContext("2d")]);
		}
	}

	drawLayers() {
		this.layers.forEach((layer, i) => {
			if (i === LAYER_ORDER.Laser1 || i === LAYER_ORDER.Laser2) {
				this.ctx.globalCompositeOperation = "screen";
			} else {
				this.ctx.globalCompositeOperation = "source-over";
			}

			// If mirror, mirror horizontally
			if (this.mirror && i !== LAYER_ORDER.Measure && i !== LAYER_ORDER.Lane) {
				this.ctx.save();
				this.ctx.translate(this.canvas.width, 0);
				this.ctx.scale(-1, 1);
			}

			if (i === LAYER_ORDER.Laser1 || i === LAYER_ORDER.Laser2) {
				this.ctx.drawImage(layer[0], 0, 0);
				this.ctx.drawImage(layer[0], 0, 0);
				this.ctx.drawImage(layer[0], 0, 0);
				this.ctx.drawImage(layer[0], 0, 0);
				this.ctx.drawImage(layer[0], 0, 0);
				this.ctx.drawImage(layer[0], 0, 0);
			} else {
				this.ctx.drawImage(layer[0], 0, 0);
			}

			if (this.mirror && i !== LAYER_ORDER.Measure && i !== LAYER_ORDER.Lane) {
				this.ctx.restore();
			}
		});
	}

	async generateImages(measureData: Measure[]): Promise<Buffer> {
		this.drawLayers();

		const canvas = createCanvas(
			CANVAS_W * this.chartSection.numCols,
			CANVAS_H + TRACK_ROLLOVER * 2 + CANVAS_PADDING * 2
		);
		const ctx = canvas.getContext("2d");
		const img = await loadImage(this.canvas.toBuffer("image/png"));

		// For accumulating the height of the current column
		let height = 0;
		let x = 0;
		let y = img.height;

		ctx.fillStyle = "black";
		ctx.beginPath();
		ctx.fillRect(0, 0, canvas.width, canvas.height);

		for (const measure of measureData) {
			if (height + measure.length > CANVAS_H) {
				const sectionHeight = height + TRACK_ROLLOVER * 2;

				ctx.drawImage(
					img,
					0,
					y - sectionHeight,
					CANVAS_W,
					sectionHeight,
					x * CANVAS_W,
					CANVAS_H - height + CANVAS_PADDING,
					CANVAS_W,
					sectionHeight
				);

				x++;
				y -= height;
				height = 0;
			}

			height += measure.length;
		}

		// Draw the last column
		ctx.drawImage(
			img,
			0,
			y - (height + TRACK_ROLLOVER * 2),
			CANVAS_W,
			height + TRACK_ROLLOVER * 2,
			x * CANVAS_W,
			CANVAS_H - height + CANVAS_PADDING,
			CANVAS_W,
			height + TRACK_ROLLOVER * 2
		);

		return canvas.toBuffer("image/png");
	}
}
