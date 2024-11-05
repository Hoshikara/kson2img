import {
	CANVAS_HEIGHT,
	CANVAS_WIDTH,
	CANVAS_ANTIALIAS,
	CANVAS_QUALITY,
	CANVAS_PATTERN_QUALITY,
	LayerOrder,
} from './constants';
import { ChartSection, Measure } from './types';
import { createCanvas, Canvas, CanvasRenderingContext2D, Image } from 'canvas';

export class CanvasSection {
	canvas: Canvas;
	ctx: CanvasRenderingContext2D;
	chartSection: ChartSection;
	layers: [canvas: Canvas, ctx: CanvasRenderingContext2D][];
	mirror: boolean;

	constructor(section: ChartSection, mirror: boolean) {
		this.canvas = createCanvas(CANVAS_WIDTH, section.height);
		this.ctx = this.canvas.getContext('2d');
		this.layers = [];
		this.chartSection = section;
		this.mirror = mirror;

		this.ctx.antialias = CANVAS_ANTIALIAS;
		this.ctx.quality = CANVAS_QUALITY;
		this.ctx.patternQuality = CANVAS_PATTERN_QUALITY;

		for (let i = 0; i < LayerOrder.MAX; i++) {
			const currCanvas = createCanvas(CANVAS_WIDTH, section.height);
			const currCtx = currCanvas.getContext('2d');

			currCtx.antialias = CANVAS_ANTIALIAS;
			currCtx.quality = CANVAS_QUALITY;
			currCtx.patternQuality = CANVAS_PATTERN_QUALITY;

			this.layers.push([currCanvas, currCanvas.getContext('2d')]);
		}
	}

	drawLayers() {
		this.layers.forEach((layer, i) => {
			if (i === LayerOrder.Laser1 || i === LayerOrder.Laser2) {
				this.ctx.globalCompositeOperation = 'screen';
			} else {
				this.ctx.globalCompositeOperation = 'source-over';
			}

			// If mirror, mirror horizontally
			if (this.mirror && i !== LayerOrder.Measure && i !== LayerOrder.Lane) {
				this.ctx.save();
				this.ctx.translate(this.canvas.width, 0);
				this.ctx.scale(-1, 1);
			}

			this.ctx.drawImage(layer[0], 0, 0);

			if (this.mirror && i !== LayerOrder.Measure && i !== LayerOrder.Lane) {
				this.ctx.restore();
			}
		});
	}

	generateImages(measureData: Measure[]): Buffer {
		this.drawLayers();

		const canvas = createCanvas(
			CANVAS_WIDTH * this.chartSection.numCols,
			CANVAS_HEIGHT + 32
		);
		const ctx = canvas.getContext('2d');
		const img = new Image();
		img.src = this.canvas.toBuffer();

		// For accumulating the height of the current column
		let height = 0;
		let x = 0;
		let y = img.height;

		ctx.antialias = CANVAS_ANTIALIAS;
		ctx.quality = CANVAS_QUALITY;
		ctx.patternQuality = CANVAS_PATTERN_QUALITY;
		ctx.fillStyle = 'black';
		ctx.fillRect(0, 0, canvas.width, canvas.height);

		measureData.forEach((measure) => {
			if (height + measure.length > CANVAS_HEIGHT) {
				ctx.drawImage(
					img,
					0,
					y - height - 38,
					CANVAS_WIDTH,
					height + 38,
					x * CANVAS_WIDTH,
					CANVAS_HEIGHT - height + 16,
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
			CANVAS_HEIGHT - height + 16,
			CANVAS_WIDTH,
			height
		);

		return canvas.toBuffer();
	}
}
