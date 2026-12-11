import {localDay,readLocal,writeLocal} from './companion';

export interface InputTotals {keys:number;movement:number}
export interface DailyInput extends InputTotals {day:string}
const key='yierbubu.input.today';

export function todayInput(now=Date.now()):DailyInput|null {
  const saved=readLocal<DailyInput|null>(key,null);
  return saved?.day===localDay(now) && Number.isSafeInteger(saved.keys) && saved.keys>=0
    && Number.isFinite(saved.movement) && saved.movement>=0 ? {day:saved.day,keys:saved.keys,movement:saved.movement} : null;
}

export function recordDailyInput(delta:InputTotals,now=Date.now()):void {
  if(!Number.isSafeInteger(delta.keys) || delta.keys<0 || !Number.isFinite(delta.movement) || delta.movement<0)return;
  const today=todayInput(now);
  if(today && delta.keys===0 && delta.movement===0)return;
  writeLocal(key,{day:localDay(now),keys:(today?.keys??0)+delta.keys,movement:(today?.movement??0)+delta.movement} satisfies DailyInput);
}