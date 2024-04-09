import { readdirSync } from 'fs';
import { ChartRenderer } from './ChartRenderer';

// readdirSync('input').forEach((file) => {
// 	const chartRenderer = new ChartRenderer(`input/${file}`);

// 	chartRenderer.render();
// });

const chartRenderer = new ChartRenderer('input/code0.json');

chartRenderer.render();
