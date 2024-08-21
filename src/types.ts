import * as kson from '../kson-ts/types';
import * as ksonImpl from '../kson-ts/impl';

// KSON implementation extensions
export interface Chart extends ksonImpl.Chart {
	impl: {
		endMeasure: number;
		// By note index
		fxKeySounds: [number[], number[]];
		// BySectionIndex<BySegmentIndex<CurveType>>[]
		laserCurveTypes: [number[][], number[][]];
		stops: Record<string, [number, number][]>;
	};
}

export type ChartSection = {
	height: number;
	numCols: number;
	startIdx: number;
	startPulse: kson.Pulse;
	endIdx: number;
};

export type LaserSection = [y: kson.Pulse, v: GraphSectionPoint[], w: number];

export type GraphSectionPoint = [
	ry: kson.Pulse,
	v: kson.GraphValue,
	curve: kson.GraphCurveValue
];

export interface Measure {
	start: kson.Pulse;
	length: kson.Pulse;
	bpm: number | undefined | boolean;
	timeSigChange: boolean;
	n: number;
	d: number;
	stops?: [number, number][];
}
