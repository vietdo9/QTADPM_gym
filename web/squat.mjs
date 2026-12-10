const sides=[[11,23,25,27],[12,24,26,28]];

export function poseLeg(points,width,height) {
  if(!points)return null;
  const candidates=sides.map(ids=>ids.map(id=>points[id])).filter(leg=>leg.every(point=>point&&
    point.x>.015&&point.x<.985&&point.y>.015&&point.y<.985&&Math.min(point.visibility??1,point.presence??1)>.6));
  const leg=candidates.sort((a,b)=>Math.min(...b.map(p=>p.visibility??1))-Math.min(...a.map(p=>p.visibility??1)))[0];
  if(!leg)return null;
  const [,hip,knee,ankle]=leg;
  const hx=(hip.x-knee.x)*width,hy=(hip.y-knee.y)*height;
  const ax=(ankle.x-knee.x)*width,ay=(ankle.y-knee.y)*height;
  const size=Math.hypot(hx,hy)*Math.hypot(ax,ay);
  if(size<1)return null;
  const angle=Math.acos(Math.max(-1,Math.min(1,(hx*ax+hy*ay)/size)))*180/Math.PI;
  return {leg,angle};
}

export function createRepCounter(options={}) {
  const bottomAngle=Number.isFinite(options.bottomAngle)?Math.min(145,Math.max(90,options.bottomAngle)):122;
  const returnAngle=Number.isFinite(options.returnAngle)?Math.min(175,Math.max(bottomAngle+5,options.returnAngle)):155;
  const topAngle=Number.isFinite(options.topAngle)?Math.min(179,Math.max(returnAngle,options.topAngle)):157;
  const minBottomMs=Number.isFinite(options.minBottomMs)?Math.min(1000,Math.max(0,options.minBottomMs)):120;
  let phase='ready';
  let estimate;
  let lowest=180;
  let missingSince=null;
  let bottomSince=null;
  const reps=[];
  return {
    reps,
    push(angle,time) {
      if(!Number.isFinite(time))return false;
      if(!Number.isFinite(angle)){
        missingSince ??= time;
        if(time-missingSince>650){phase='ready';estimate=undefined;bottomSince=null;}
        return false;
      }
      if(missingSince!==null&&time-missingSince>650){phase='ready';estimate=undefined;bottomSince=null;}
      missingSince=null;
      estimate=estimate===undefined?angle:estimate*.42+angle*.58;
      if(phase==='ready'&&estimate>=topAngle)phase='up';
      if(phase==='up'&&estimate<=bottomAngle){phase='down';lowest=estimate;bottomSince=time;}
      if(phase!=='down')return false;
      lowest=Math.min(lowest,estimate);
      if(estimate<returnAngle||time-bottomSince<minBottomMs)return false;
      reps.push({angle:Math.round(lowest),at:Math.round(time/1000)});
      phase='up';
      bottomSince=null;
      return true;
    }
  };
}
