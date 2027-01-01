// Browser-only MediaPipe face detection, sampled appearance metrics, optional learned model.
const CDN='https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODEL='https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
const LABELS=['visible_spot_contrast','visible_line_pattern','visible_texture','visible_shine'];
let detectorPromise, learnedPromise;
export function loadDetector(){
  if(!detectorPromise) detectorPromise=(async()=>{
    const {FaceLandmarker,FilesetResolver}=await import(CDN+'/+esm');
    const vision=await FilesetResolver.forVisionTasks(CDN+'/wasm');
    return FaceLandmarker.createFromOptions(vision,{baseOptions:{modelAssetPath:MODEL,delegate:'CPU'},runningMode:'IMAGE',numFaces:2,minFaceDetectionConfidence:.6,minFacePresenceConfidence:.6});
  })().catch(e=>{detectorPromise=null;throw e;});
  return detectorPromise;
}
const quantile=(values,q)=>{const a=[...values].sort((x,y)=>x-y);return a[Math.floor((a.length-1)*q)];};
const level=(x,a,b)=>x>b?'high':x>a?'moderate':'low';
const lum=(data,j)=>.2126*data[j]+.7152*data[j+1]+.0722*data[j+2];
const median=x=>quantile(x,.5);
const regions=[{name:'forehead',ids:[151,108,337]},{name:'leftCheek',ids:[50,101,205]},{name:'rightCheek',ids:[280,330,425]}];
export function faceBounds(landmarks){
  const xs=landmarks.map(p=>p.x),ys=landmarks.map(p=>p.y);
  return {left:Math.min(...xs),right:Math.max(...xs),top:Math.min(...ys),bottom:Math.max(...ys)};
}
// Conservative capture-quality checks: framing, pose, exposure, and sharpness.
// Thresholds are engineering heuristics, not clinical validation.
export function checkFrameQuality(image,marks,view="front"){
 const {width:w,height:h,data}=image,{left,right,top,bottom}=faceBounds(marks);
 const fw=right-left,fh=bottom-top,cx=(left+right)/2,cy=(top+bottom)/2;
 if(fw<.30||fh<.40)return {error:'Move a little closer.'};
 if(fw>.88||fh>.92||left<.025||right>.975||top<.025||bottom>.975)return {error:'Move back so your full face is visible.'};
 if(Math.abs(cx-.5)>.13||Math.abs(cy-.5)>.15)return {error:'Center your face inside the guide.'};
 const a=marks[33],b=marks[263],nose=marks[1];
 if(view!=='front'&&(!a||!b||!nose||Math.abs(b.x-a.x)<=.03))return {error:'Keep both eyes visible while turning slightly.'};
 if(a&&b&&nose){
   const eyeWidth=Math.abs(b.x-a.x);
   if(eyeWidth>0.03){
      if(Math.abs(b.y-a.y)*h/(eyeWidth*w)>.20)return {error:'Keep your head straight.'};
      const yaw=(nose.x-(a.x+b.x)/2)/eyeWidth;
      if(view==='front'&&Math.abs(yaw)>.26)return {error:'Look straight towards the camera.'};
      if(view==='left'&&(yaw<.27||yaw>.85))return {error:'Turn slightly to your left (nose towards the right side of the unmirrored image).'};
      if(view==='right'&&(yaw>-.27||yaw<-.85))return {error:'Turn slightly to your right (nose towards the left side of the unmirrored image).'};
   }
 }
 const samples=[],lap=[];
 const x0=Math.max(2,Math.round((left+fw*.17)*w)),x1=Math.min(w-2,Math.round((right-fw*.17)*w));
 const y0=Math.max(2,Math.round((top+fh*.18)*h)),y1=Math.min(h-2,Math.round((bottom-fh*.18)*h));
 for(let y=y0;y<y1;y+=2)for(let x=x0;x<x1;x+=2){const j=(y*w+x)*4,v=lum(data,j);samples.push(v);lap.push(4*v-lum(data,j-4)-lum(data,j+4)-lum(data,j-w*4)-lum(data,j+w*4));}
 if(samples.length<100)return {error:'Move closer or use a higher resolution image.'};
 if(samples.filter(v=>v<15).length/samples.length>.48||samples.filter(v=>v>248).length/samples.length>.25)return {error:'Use soft, even lighting without strong glare.'};
 const mean=lap.reduce((sum,v)=>sum+v,0)/lap.length;
 const variance=lap.reduce((sum,v)=>sum+(v-mean)**2,0)/lap.length;
 if(variance<9)return {error:'Image looks blurry. Hold still and focus the camera.'};
 return {quality:'pass'};
}
export function analyzePixels(image,landmarks){
  const {width:w,height:h,data}=image;
  const {left,right,top,bottom}=faceBounds(landmarks);
  if(right-left<.28||bottom-top<.35)return {error:'Move a little closer to the camera.'};
  if(left<.025||right>.975||top<.025||bottom>.975)return {error:'Keep your full face within the frame.'};
  const radius=Math.max(4,Math.round((right-left)*w*.035));
  const values=regions.map(({name,ids})=>{
    const l=[],steps=[],contrasts=[],spots=[];
    for(const i of ids){
      const p=landmarks[i],cx=Math.round(p.x*w),cy=Math.round(p.y*h),patch=[];
      for(let y=Math.max(1,cy-radius);y<Math.min(h-1,cy+radius);y++)
        for(let x=Math.max(1,cx-radius);x<Math.min(w-1,cx+radius);x++){
          if((x-cx)**2+(y-cy)**2>radius**2)continue;
          const j=(y*w+x)*4, v=lum(data,j);
          patch.push(v);l.push(v);
          steps.push((Math.abs(v-lum(data,j+4))+Math.abs(v-lum(data,j+w*4)))/2);
        }
      if(patch.length){contrasts.push(quantile(patch,.95)-median(patch));spots.push(median(patch)-quantile(patch,.1));}
    }
    return {name,l,shine:quantile(contrasts,.75),texture:quantile(steps,.9),spot:quantile(spots,.75),brightness:median(l)};
  });
  const all=values.flatMap(v=>v.l);
  if(all.length<120||values.some(v=>!v.l.length))return {error:'Image too small. Try again.'};
  if(quantile(all,.9)<24||all.filter(v=>v>249).length/all.length>.15)return {error:'Use even lighting without strong glare or deep shadows.'};
  const brightness=values.map(v=>v.brightness);
  // Experimental optical proxies, never estimates of disease, oil or hydration.
  return {quality:'pass',shine:level(quantile(values.map(v=>v.shine),.75),19,37),
    textureContrast:level(quantile(values.map(v=>v.texture),.75),5,13),
    localDarkContrast:level(quantile(values.map(v=>v.spot),.75),12,28),
    brightnessVariation:level(Math.max(...brightness)-Math.min(...brightness),18,40),
    zones:Object.fromEntries(values.map(v=>[v.name,{shine:level(v.shine,19,37),textureContrast:level(v.texture,5,13),localDarkContrast:level(v.spot,12,28)}]))};
}
export function aggregateScans(scans){
  if(!scans.length)throw Error('No usable scan samples.');
  const levels=['low','moderate','high'],middle=items=>levels[median(items.map(x=>levels.indexOf(x)))];
  const keys=['shine','textureContrast','localDarkContrast','brightnessVariation'];
  const result={quality:'pass',sampleCount:scans.length};
  for(const key of keys)result[key]=middle(scans.map(s=>s[key]));
  result.zones={};
  for(const {name} of regions)result.zones[name]=Object.fromEntries(keys.slice(0,3).map(k=>[k,middle(scans.map(s=>s.zones[name][k]))]));
  return result;
}
async function loadLearnedModel(){
  if(!learnedPromise)learnedPromise=(async()=>{
    const r=await fetch('/skin-studio/model/manifest.json',{cache:'no-store'});
    if(!r.ok)return null;
    const m=await r.json();
    if(m.reviewed!==true||m.inputSize!==224||m.labels?.join(',')!==LABELS.join(','))return null;
    const tf=await import('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/+esm');
    await tf.ready();
    const model=await tf.loadGraphModel('/skin-studio/model/model.json');
    return {tf,model};
  })().catch(()=>null);
  return learnedPromise;
}
async function learnedAppearance(canvas,landmarks){
  const loaded=await loadLearnedModel();
  if(!loaded)return null;
  const {tf,model}=loaded,{left,right,top,bottom}=faceBounds(landmarks);
  const crop=document.createElement('canvas');crop.width=crop.height=224;
  const c=crop.getContext('2d'),w=canvas.width,h=canvas.height;
  c.drawImage(canvas,left*w,top*h,(right-left)*w,(bottom-top)*h,0,0,224,224);
  const x=tf.tidy(()=>tf.browser.fromPixels(crop).toFloat().expandDims(0));
  let y;
  try{
    y=await model.executeAsync(x);
    const vals=await (Array.isArray(y)?y[0]:y).data();
    if(vals.length!==LABELS.length||!Array.from(vals).every(v=>Number.isFinite(v)&&v>=0&&v<=1))return null;
    return Object.fromEntries(LABELS.map((k,i)=>[k,vals[i]>=.7?'likely-visible':vals[i]<=.3?'not-prominent':'uncertain']));
  }catch{return null;}finally{x.dispose();if(y)tf.dispose(y);crop.width=crop.height=0;}
}
// Capture the actual sampled region with the strongest local contrast or texture.
// Crop-only previews do not locate or classify skin lesions and never go to the API.
export function sampleEvidence(canvas,image,marks,view){
 const {width:w,height:h,data}=image,{left,right}=faceBounds(marks),fw=(right-left)*w;
 const radius=Math.max(4,Math.round(fw*.035)),patches=[];
 for(const region of regions)for(const id of region.ids){
  const point=marks[id];if(!point)continue;
  const cx=Math.round(point.x*w),cy=Math.round(point.y*h),lumVals=[],grad=[];
  for(let y=Math.max(1,cy-radius);y<Math.min(h-1,cy+radius);y++)for(let x=Math.max(1,cx-radius);x<Math.min(w-1,cx+radius);x++){
   if((x-cx)**2+(y-cy)**2>radius**2)continue;
   const j=(y*w+x)*4,v=lum(data,j);lumVals.push(v);grad.push((Math.abs(v-lum(data,j+4))+Math.abs(v-lum(data,j+w*4)))/2);
  }
  if(lumVals.length<16)continue;
  patches.push({region:region.name,cx,cy,dark:median(lumVals)-quantile(lumVals,.1),texture:quantile(grad,.9)});
 }
 const candidates=[];
 for(const [key,title,threshold] of [['dark','Localized dark contrast',12],['texture','Surface texture',5]]){
  const best=[...patches].sort((a,b)=>b[key]-a[key])[0];
  if(!best||best[key]<=threshold)continue;
  const size=Math.max(24,Math.round(radius*4));
  const x=Math.max(0,Math.min(w-size,best.cx-size/2)),y=Math.max(0,Math.min(h-size,best.cy-size/2));
  const crop=document.createElement('canvas');crop.width=crop.height=192;
  const c=crop.getContext('2d');c.drawImage(canvas,x,y,size,size,0,0,192,192);
  const regionLabel=({forehead:'Forehead',leftCheek:'Cheek sample A',rightCheek:'Cheek sample B'})[best.region];
  const reading=key==='dark'?level(best[key],12,28):level(best[key],5,13);
  candidates.push({view,region:regionLabel,title,level:reading,src:crop.toDataURL('image/jpeg',.88)});
  crop.width=crop.height=0;
 }
 return candidates;
}
export async function scanFrame(video,{includeLearned=true,view="front",captureEvidence=false}={}){
  const detector=await loadDetector();
  const sourceWidth=video.videoWidth||video.naturalWidth, sourceHeight=video.videoHeight||video.naturalHeight;
  if(!sourceWidth||!sourceHeight)throw new Error('Image or camera is not ready yet.');
  const canvas=document.createElement('canvas'),scale=Math.min(1,900/Math.max(sourceWidth,sourceHeight));
  canvas.width=Math.round(sourceWidth*scale);canvas.height=Math.round(sourceHeight*scale);
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(video,0,0,canvas.width,canvas.height);
  try{
    const result=detector.detect(canvas);
    if(result.faceLandmarks.length!==1)return {error:result.faceLandmarks.length?'Keep only one person in the frame.':'No face detected. Look directly at the camera.'};
    const marks=result.faceLandmarks[0],pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
    const quality=checkFrameQuality(pixels,marks,view);if(quality.error)return quality;
    const metrics=analyzePixels(pixels,marks);
    if(metrics.error)return metrics;
    if(captureEvidence)metrics.evidence=sampleEvidence(canvas,pixels,marks,view);
    if(includeLearned){const learned=await learnedAppearance(canvas,marks);if(learned)metrics.learned=learned;}
    return metrics;
  }finally{ctx.clearRect(0,0,canvas.width,canvas.height);canvas.width=0;canvas.height=0;}
}
export async function scanBurst(video,{onProgress=()=>{},onFeedback=()=>{},isCancelled=()=>false,view="front"}={}){
  const scans=[];
  let learned=null,evidence=[];
  let lastError='Hold still and try again.';
  for(let attempt=0;attempt<6&&scans.length<3;attempt++){
    if(isCancelled())throw Error('Scan cancelled.');
    const sample=await scanFrame(video,{includeLearned:scans.length===2,view,captureEvidence:scans.length===2});
    if(isCancelled())throw Error('Scan cancelled.');
    if(sample.error){lastError=sample.error;onFeedback(lastError);}
    else{scans.push(sample);if(sample.learned)learned=sample.learned;if(sample.evidence)evidence=sample.evidence;onProgress(scans.length,3);}
    if(scans.length<3)await new Promise(r=>setTimeout(r,380));
  }
  if(scans.length!==3)return {error:lastError};
  const result=aggregateScans(scans);if(learned)result.learned=learned;result.evidence=evidence;
  return result;
}

// Combine three independently captured views. Preserve only categorical appearance observations.
export function combineViews(views){
 const keys=['shine','textureContrast','localDarkContrast','brightnessVariation'],names=['front','left','right'],levels=['low','moderate','high'];
 if(names.some(name=>!views[name]||views[name].quality!=='pass'))throw Error('Capture all three views first.');
 const result={quality:'pass',sampleCount:3,views:{}};
 for(const name of names)result.views[name]=Object.fromEntries(keys.filter(k=>levels.includes(views[name][k])).map(k=>[k,views[name][k]]));
 for(const key of keys){const vals=names.map(name=>views[name][key]).filter(v=>levels.includes(v));if(vals.length)result[key]=levels[median(vals.map(v=>levels.indexOf(v)))];}
 return result;
}
