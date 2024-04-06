import * as kson from '../kson-ts/types';

export interface Measure {
	startPulse: kson.Pulse;
	endPulse: kson.Pulse;
	col: number;
	colStartPulse: number;
	length: kson.Pulse;
	bpm?: number;
	n: number;
	d: number;
}
