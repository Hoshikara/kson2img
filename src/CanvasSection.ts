import { writeFileSync } from 'fs';
import {
	getNumImageCols,
	CANVAS_HEIGHT,
	CANVAS_WIDTH,
	LayerOrder,
} from './helpers';
import { Measure } from './types';
import { createCanvas, Canvas, CanvasRenderingContext2D, Image } from 'canvas';

export class CanvasSection {
	canvas: Canvas;
	ctx: CanvasRenderingContext2D;
	layers: [canvas: Canvas, ctx: CanvasRenderingContext2D][];

	constructor(height: number) {
		// TODO: Height should be different for each section
		this.canvas = createCanvas(CANVAS_WIDTH, height);
		this.ctx = this.canvas.getContext('2d');
		this.layers = [];

		for (let i = 0; i < LayerOrder.MAX; i++) {
			const currCanvas = createCanvas(CANVAS_WIDTH, height);
			this.layers.push([currCanvas, currCanvas.getContext('2d')]);
		}
	}

	drawLayers() {
		this.layers.forEach((layer, i) => {
			if (i === LayerOrder.Laser1 || i === LayerOrder.Laser2) {
				this.ctx.globalCompositeOperation = 'lighten';
			} else {
				this.ctx.globalCompositeOperation = 'source-over';
			}

			this.ctx.drawImage(layer[0], 0, 0);
		});
	}

	generateImages(name: string, i: number, measureData: Measure[]) {
		const verticalName = `output/${name}_v_${String(i).padStart(2, '0')}.png`;
		const horizontalName = `output/${name}_h_${String(i).padStart(2, '0')}.png`;

		this.drawLayers();
		writeFileSync(verticalName, this.canvas.toBuffer());

		const canvas = createCanvas(
			CANVAS_WIDTH * getNumImageCols(measureData),
			CANVAS_HEIGHT + 32
		);
		const ctx = canvas.getContext('2d');
		const img = new Image();
		img.src = verticalName;

		// For accumulating the height of the current column
		let height = 0;
		let x = 0;
		let y = img.height;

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

		writeFileSync(horizontalName, canvas.toBuffer());
	}
}
