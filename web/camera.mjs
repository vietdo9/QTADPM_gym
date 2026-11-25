import {pageHead} from './ui.mjs';
import {attachSquats} from './workout.mjs';
import {createRepCounter,poseLeg} from './squat.mjs';
import {createCameraOperationGate,shouldStopCameraOnBackground} from './camera_lifecycle.mjs';

export function mountCamera(root,ctx) {
  root.innerHTML=pageHead('Camera squat','Đặt camera ngang hông để nhìn thấy vai, hông, gối và mắt cá chân.')+
    `<div class="grid-two"><section class="card"><div class="camera-view">
      <video playsinline muted hidden></video><canvas hidden></canvas><span data-empty>Camera đang tắt</span></div>
      <p class="muted" data-guidance role="status"></p><div class="actions">
        <label>Camera<select data-facing><option value="environment">Sau</option><option value="user">Trước</option></select></label>
        <button type="button" class="primary" data-camera-start>Bật camera</button>
        <button type="button" class="secondary" data-camera-stop hidden>Dừng</button></div></section>
      <section class="card camera-results"><h2>Kết quả hiệp</h2><output data-count>0</output><div class="muted">Lần squat</div>
      <ol data-reps></ol>${ctx.draft?'<button type="button" class="primary" data-apply-reps disabled>Điền vào hiệp squat</button>':''}</section></div>`;
  const $=selector=>root.querySelector(selector);
  const video=$('video');
  const canvas=$('canvas');
  const draw=canvas.getContext('2d');
  const guidance=$('[data-guidance]');
  const facing=$('[data-facing]');
  const start=$('[data-camera-start]');
  const stop=$('[data-camera-stop]');
  const apply=$('[data-apply-reps]');
  let stream,model,frame,counter=createRepCounter();
  const operations=createCameraOperationGate();
  let ended=false;

  function results() {
    $('[data-count]').value=String(counter.reps.length);
    $('[data-reps]').innerHTML=counter.reps.map(rep=>`<li>${rep.at} giây · góc gối ước tính ${rep.angle}°</li>`).join('');
    if(apply)apply.disabled=!counter.reps.length;
  }
  function shutdown(message='') {
    operations.invalidate();
    cancelAnimationFrame(frame);
    stream?.getTracks().forEach(track=>track.stop());
    stream=undefined;
    video.srcObject=null;
    model?.close();
    model=undefined;
    video.hidden=canvas.hidden=true;
    if(!ended){
      $('[data-empty]').hidden=false;
      stop.hidden=true;
      start.disabled=false;
      facing.disabled=false;
      guidance.textContent=message;
    }
  }
  start.onclick=async()=>{
    if(!navigator.mediaDevices?.getUserMedia){guidance.textContent='Camera trên web cần HTTPS hoặc localhost.';return;}
    start.disabled=facing.disabled=true;
    stop.hidden=false;
    const current=operations.begin();
    counter=createRepCounter();
    results();
    guidance.textContent='Đang mở camera và tải mô hình…';
    try {
      const camera=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:facing.value},width:{ideal:640},height:{ideal:480}}});
      if(!operations.isCurrent(current)){camera.getTracks().forEach(track=>track.stop());return;}
      stream=camera;
      const {FilesetResolver,PoseLandmarker}=await import('./vendor/vision_bundle.mjs');
      const wasm=await FilesetResolver.forVisionTasks(new URL('./vendor/wasm',import.meta.url).href);
      const detector=await PoseLandmarker.createFromOptions(wasm,{baseOptions:{modelAssetPath:new URL('./vendor/pose_landmarker_lite.task',import.meta.url).href},runningMode:'VIDEO',numPoses:1});
      if(!operations.isCurrent(current)){detector.close();return;}
      model=detector;
      video.srcObject=stream;
      await video.play();
      if(!operations.isCurrent(current))return;
      canvas.width=video.videoWidth;canvas.height=video.videoHeight;
      video.hidden=canvas.hidden=false;
      $('[data-empty]').hidden=true;
      const began=performance.now();
      let last=-1,lastFrame=0;
      function tick(now){
        try {
          if(video.readyState>=2&&video.currentTime!==last&&now-lastFrame>=60){
            last=video.currentTime;lastFrame=now;
            const pose=poseLeg(model.detectForVideo(video,now).landmarks[0],canvas.width,canvas.height);
            draw.clearRect(0,0,canvas.width,canvas.height);
            if(pose){
              draw.strokeStyle='#a7ef72';draw.lineWidth=4;draw.beginPath();
              pose.leg.forEach((point,index)=>draw[index?'lineTo':'moveTo'](point.x*canvas.width,point.y*canvas.height));
              draw.stroke();
            }
            const message=pose?'Đứng thẳng giữa các lần để app nhận đủ chu kỳ.':'Dịch camera để thấy đủ các khớp chân.';
            if(guidance.textContent!==message)guidance.textContent=message;
            if(counter.push(pose?.angle,now-began))results();
          }
          frame=requestAnimationFrame(tick);
        }catch{shutdown('Mô hình không đọc được hình ảnh trên thiết bị này.');}
      }
      frame=requestAnimationFrame(tick);
    }catch(error){
      if(!operations.isCurrent(current))return;
      shutdown(error.name==='NotAllowedError'?'Cấp quyền camera để tiếp tục.':'Camera hoặc mô hình chưa sẵn sàng.');
    }
  };
  stop.onclick=()=>shutdown('Đã kết thúc hiệp.');
  if(apply)apply.onclick=()=>{
    if(!attachSquats(ctx.draft,counter.reps.length)){ctx.notify('Cần một hiệp squat chưa ghi trong buổi tập.');return;}
    ctx.saveDraft();
    location.hash='workout';
  };
  const background=()=>{if(shouldStopCameraOnBackground(stream,start.disabled))shutdown('Camera đã dừng khi mở màn hình khác.');};
  document.addEventListener('nhiptap:background',background);
  return ()=>{ended=true;document.removeEventListener('nhiptap:background',background);shutdown();};
}
