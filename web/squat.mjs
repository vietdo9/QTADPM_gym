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

export function createRepCounter() {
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
      if(phase==='ready'&&estimate>=157)phase='up';
      if(phase==='up'&&estimate<=122){phase='down';lowest=estimate;bottomSince=time;}
      if(phase!=='down')return false;
      lowest=Math.min(lowest,estimate);
      if(estimate<155||time-bottomSince<120)return false;
      reps.push({angle:Math.round(lowest),at:Math.round(time/1000)});
      phase='up';
      bottomSince=null;
      return true;
    }
  };
}
