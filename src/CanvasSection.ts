import { rmSync, writeFileSync } from 'fs';
import { CANVAS_HEIGHT, CANVAS_WIDTH, LayerOrder } from './constants';
import { ChartSection, Measure } from './types';
import { createCanvas, Canvas, CanvasRenderingContext2D, Image } from 'canvas';

export class CanvasSection {
	canvas: Canvas;
	ctx: CanvasRenderingContext2D;
	chartSection: ChartSection;
	layers: [canvas: Canvas, ctx: CanvasRenderingContext2D][];
	totalWidth: number = 0;
	mirror: boolean;

	constructor(section: ChartSection, mirror: boolean) {
		this.canvas = createCanvas(CANVAS_WIDTH, section.height);
		this.ctx = this.canvas.getContext('2d');
		this.layers = [];
		this.chartSection = section;
		this.mirror = mirror;

		for (let i = 0; i < LayerOrder.MAX; i++) {
			const currCanvas = createCanvas(CANVAS_WIDTH, section.height);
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

	generateImages(
		name: string,
		i: number,
		outputPath: string,
		measureData: Measure[]
	) {
		const verticalName = `${outputPath}/${name}_v_${String(i).padStart(
			2,
			'0'
		)}.png`;
		const horizontalName = `${outputPath}/${name}_h_${String(i).padStart(
			2,
			'0'
		)}.png`;

		this.drawLayers();
		writeFileSync(verticalName, this.canvas.toBuffer());

		const canvas = createCanvas(
			CANVAS_WIDTH * this.chartSection.numCols,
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

		// Delete the vertical image
		rmSync(verticalName);
	}
}
