import {bell, mix, plateau, smoothStep} from './drawUtils';
import {gesturePoseAt, type GesturePose} from './gestureMotion';
import {interactionDurations, type SceneKind} from './duoTypes';

export type SceneProp='heart'|'milk'|'chicken';
export interface SceneMotion {
  gesture?:GesturePose;
  phone?:number;
  typing:number;
  look:number;
  tilt:number;
  dip:number;
  blink:number;
  heart:number;
  flash:number;
  surprise:number;
  prop?:{kind:SceneProp;x:number;y:number;scale:number;angle:number};
}

// Local bear coordinates. Direction is determined by the viewer's layout, never by account or skin.
export function sceneMotion(kind:SceneKind, t:number, lead:boolean, dir:1|-1):SceneMotion {
  const p:SceneMotion={typing:0,look:0,tilt:0,dip:0,blink:0,heart:0,flash:0,surprise:0};
  if(t<=0 || t>=interactionDurations[kind])return p;
  const ramp=(a:number,b:number)=>smoothStep((t-a)/(b-a));
  const hold=(a:number,b:number,c:number,d:number)=>plateau(t,a,b,c,d);
  const turn=(amount:number)=>{
    p.look=(dir===1?20:-11)*amount;
    p.tilt=dir*0.095*amount;
  };
  const reach=(amount:number,x:number,y:number,smile:number)=>{
    if(amount<=0)return;
    const g=gesturePoseAt('wave',0);
    g.amount=amount;g.effect=0;g.eyeSmile=smile;
    if(dir===1){g.rightX=mix(163,120+x,amount);g.rightY=mix(176,y,amount);}
    else {g.leftX=mix(74,120-x,amount);g.leftY=mix(178,y,amount);}
    p.gesture=g;
  };
  switch(kind){
    case 'glance': {
      const look=lead?hold(180,800,1950,2220):hold(1390,1900,3250,3900);
      turn(look);
      if(lead){
        p.dip=6*hold(1960,2200,3120,4050);
        p.look-=dir*6*hold(1980,2280,2900,3800);
        p.blink=bell(t,1920,2030,2190);
        p.surprise=bell(t,1820,2010,2440);
        p.typing=hold(2300,2520,3400,3880);
      }else p.heart=hold(2200,2600,3410,4030);
      break;
    }
    case 'chainYawn':
    case 'duet': {
      const dance=kind==='duet', delay=lead?0:dance?1200:1500;
      if(!lead)turn(hold(280,740,delay,delay+480));
      if(t>delay && t<delay+(dance?4800:4200))p.gesture=gesturePoseAt(dance?'dance':'yawn',t-delay);
      if(dance && lead && t>=4800)p.dip=3*bell(t,4850,5250,5670);
      break;
    }
    case 'caught':
      if(lead){
        turn(hold(1050,1870,3250,4300));
        p.tilt+=0.10*Math.sin((t-3270)/144)*hold(3270,3500,4600,5000);
        p.blink=hold(3300,3500,3870,4150);
      }else{
        if(t<3100)p.phone=t;
        p.typing=hold(3100,3310,4750,5230);
        p.dip=p.typing*(3+2*Math.sin(t/66));
      }
      break;
    case 'highFive': {
      const up=lead?hold(100,760,2060,2760):hold(670,1280,2120,2860);
      const strike=bell(t,1270,1560,1940);
      turn(up);
      reach(up,91+40*strike,101-12*strike,hold(1300,1510,2220,2670));
      p.dip=-5*bell(t,1460,1600,1870)+3*bell(t,1600,1870,2110);
      p.flash=bell(t,1490,1570,2000);
      break;
    }
    default: {
      const kiss=kind==='kissPass', stolen=kind==='snatch';
      const gives=stolen?!lead:lead;
      const flight=stolen?ramp(1270,1920):ramp(1210,2130);
      const distance=gives?flight*2:(1-flight)*2;
      const lift=gives?hold(130,720,1580,2330):hold(940,1640,2610,3250);
      const receive=hold(2040,2710,interactionDurations[kind]-880,interactionDurations[kind]-200);
      turn(hold(gives?50:420,gives?560:1020,2180,2960));
      const stretch=gives?ramp(stolen?1210:700,1370):1-ramp(1940,2590);
      reach(lift,55+40*stretch,146-19*stretch,stolen && gives?0:gives?lift:receive);
      if(!gives && receive>0){
        const g=p.gesture??gesturePoseAt('wave',0);
        g.amount=Math.max(g.amount,receive);
        g.leftX=mix(g.leftX,91,receive);g.rightX=mix(g.rightX,137,receive);
        g.leftY=mix(g.leftY,151,receive);g.rightY=mix(g.rightY,151,receive);
        g.eyeSmile=receive;
        p.gesture=g;
      }
      if(distance<=1){
        const caught=gives?0:ramp(1940,2710);
        const scale=gives?ramp(320,740):1-ramp(interactionDurations[kind]-900,interactionDurations[kind]-300);
        const bite=stolen?bell(t,2720,3110,3440):bell(t,2890,3340,3730)+bell(t,3750,4070,4450);
        const x=mix(120+dir*(55+42*stretch+74*distance),kiss?114:111,caught);
        const y=mix(141-14*stretch-46*Math.sin(Math.PI*flight),kiss?151:149-6*bite,caught);
        p.prop={kind:kiss?'heart':stolen?'chicken':'milk',x,y,scale:scale*(1+0.12*bell(t,2050,2230,2480)),angle:dir*(stolen?flight*Math.PI*2:0.17*Math.sin(flight*Math.PI*2))};
        p.dip=caught*(kiss?3:4*bite);
      }
      if(stolen && gives){
        p.surprise=hold(1280,1460,2000,2370);
        p.dip=hold(2380,2750,3660,4150)*(5+2*Math.sin(t/70));
        p.tilt+=0.06*hold(2320,2600,3370,4050)*Math.sin(t/91);
      }else if(!gives)p.heart=hold(2440,2820,interactionDurations[kind]-850,interactionDurations[kind]-160);
    }
  }
  return p;
}
