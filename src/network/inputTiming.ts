import { FIXED_STEP_MS } from '../simulation/match';
import { MAX_INPUT_LEAD_TICKS } from './protocol';

/** The last checkpoint is already one downstream trip old. Allow for the
 * return trip, sampling jitter and fixed-step quantization, not two RTTs. */
export class InputTiming {
  private samples:number[] = [];
  private anchor?:number;
  private rttLead=12;
  private extraTicks=0;
  private timelyInputs=0;

  get lead():number {
    return Math.min(MAX_INPUT_LEAD_TICKS-4,this.rttLead+this.extraTicks);
  }

  // Ping samples can miss short queues. Use only newly acknowledged inputs
  // from this seat, including late commands covered by a coalesced snapshot.
  acknowledge(count:number, late:boolean):void {
    if(count<=0)return;
    if(late) {
      this.extraTicks=Math.min(4,this.extraTicks+1);
      this.timelyInputs=0;
    } else if(this.extraTicks && (this.timelyInputs+=count)>=32) {
      this.extraTicks--;
      this.timelyInputs=0;
    }
  }

  observe(rtt:number):number {
    this.samples.push(rtt);
    if(this.samples.length>8)this.samples.shift();
    const sorted=[...this.samples].sort((a,b)=>a-b);
    const median=sorted[Math.floor(sorted.length/2)]!;
    const upper=sorted[Math.floor(sorted.length*0.75)]!;
    const reserve=Math.max(FIXED_STEP_MS*1.5, upper-median);
    this.rttLead=Math.max(3,Math.ceil((median+reserve)/FIXED_STEP_MS));
    return this.lead;
  }

  // Keep the presentation clock advancing between unevenly spaced snapshots.
  // Never extrapolate this offset through a pause or connection change.
  synchronize(tick:number, now:number, reset:boolean):void {
    const sample=tick-now/FIXED_STEP_MS;
    if(reset || this.anchor===undefined || Math.abs(sample-this.anchor)>12)this.anchor=sample;
    else this.anchor+=Math.max(-0.5,Math.min(0.5,(sample-this.anchor)*0.2));
  }
  target(now:number, lead:number):number {
    return Math.floor((this.anchor??0)+now/FIXED_STEP_MS+lead);
  }
}
