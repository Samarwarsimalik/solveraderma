import {scanBurst,scanFrame,loadDetector} from './scan.js';
const $=id=>document.getElementById(id),video=$('video'),camera=$('camera');
const screens=['home','scanScreen','questionScreen','results'];
let mode='quiz',autoInput=null,scan=null,stream=null,busy=false,ready=false,checking=false,session=0,request=0,timer=null,photoUrl=null;
const labels={shine:'Visible shine',textureContrast:'Visible texture',localDarkContrast:'Dark-looking areas'};
const goalNames={shine:'Excess shine',hydration:'Dryness',spots:'Dark-looking spots',texture:'Rough texture',pores:'Visible pores',lines:'Fine lines',breakouts:'Breakouts',basic:'Daily care'};
const typeNames={oily:'Oily',dry:'Dry',combination:'Combination',normal:'Balanced',unsure:'Not sure'};
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
function show(id){for(const screen of screens)$(screen).hidden=screen!==id;window.scrollTo({top:0,behavior:'smooth'});const heading=$(id).querySelector('h1');if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}}
function status(message){$('status').textContent=message;const visible=!!stream||!!photoUrl;$('cameraInstruction').hidden=!visible;$('cameraInstruction').textContent=message;}
function controls(){const liveCamera=!!globalThis.navigator?.mediaDevices?.getUserMedia;const consent=$('consent').checked&&!!$('scanSafety').value;$('start').hidden=!!stream||!liveCamera;$('mobileCameraLabel').hidden=liveCamera;$('mobileCamera').disabled=busy||!!stream||!consent;$('lanCameraNote').hidden=liveCamera;$('start').disabled=busy||!consent;$('capture').hidden=!stream;$('capture').disabled=busy||checking||!ready||!stream;$('upload').disabled=busy||!!stream||!consent;$('stop').hidden=!stream&&!busy;$('stop').textContent=stream?'Turn off camera':'Cancel scan';camera.classList.toggle('ready',ready&&!busy);camera.classList.toggle('scanning',busy&&(!!stream||!!photoUrl));}
function clearPhoto(){if(photoUrl)URL.revokeObjectURL(photoUrl);photoUrl=null;$('photo').removeAttribute('src');$('photo').hidden=true;}
function stopCamera(){session++;if(timer)clearTimeout(timer);timer=null;if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;video.hidden=true;$('live').hidden=true;clearPhoto();$('empty').hidden=false;$('cameraInstruction').hidden=true;busy=false;ready=false;checking=false;$('scanProgress').hidden=true;controls();}
function reset(){stopCamera();request++;scan=null;autoInput=null;$('scanSafety').value='';$('retryRoutine').hidden=true;$('consent').checked=false;$('preferences').reset();$('scanReport').hidden=true;$('recommend').disabled=false;$('formStatus').textContent='';status('Select your skin safety preference and agree to scan.');controls();}
function selectMode(choice){reset();mode=choice;if(choice==='quiz'){showQuestions();}else show('scanScreen');}
$('chooseQuiz').onclick=()=>selectMode('quiz');$('chooseScan').onclick=()=>selectMode('scan');
$('scanBack').onclick=()=>{reset();show('home');};
$('questionBack').onclick=()=>{request++;$('recommend').disabled=false;if(mode==='scan'){stopCamera();scan=null;show('scanScreen');status('Choose a camera or upload a photo.');}else{reset();show('home');}};
$('retake').onclick=()=>{request++;$('recommend').disabled=false;stopCamera();scan=null;$('preferences').reset();show('scanScreen');status('Ready for another selfie.');};
$('restart').onclick=()=>{reset();show('home');};
function scanInputsChanged(){request++;autoInput=null;$('retryRoutine').hidden=true;if(stream||busy){stopCamera();scan=null;}status($('consent').checked&&$('scanSafety').value?'Choose camera or upload a photo.':'Select your skin safety preference and agree to scan.');controls();}
$('consent').onchange=scanInputsChanged;$('scanSafety').onchange=scanInputsChanged;

async function checkLive(token){
 if(token!==session||!stream||busy)return;
 checking=true;controls();
 try{const result=await scanFrame(video,{includeLearned:false});if(token!==session||busy)return;ready=!result.error;status(result.error||'Face positioned well. You can scan now.');}
 catch(e){if(token===session){ready=false;status('Could not check the camera. '+e.message);}}
 finally{if(token===session){checking=false;controls();if(stream&&!busy)timer=setTimeout(()=>checkLive(token),900);}}
}
$('start').onclick=async()=>{
 const token=++session;busy=true;controls();status('Opening camera…');
 try{if(!navigator.mediaDevices?.getUserMedia)throw Error('Camera requires HTTPS or localhost.');
 const next=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user',width:{ideal:1280},height:{ideal:960}},audio:false});
 if(token!==session){next.getTracks().forEach(t=>t.stop());return;}
 stream=next;video.srcObject=stream;await video.play();if(token!==session)return;video.hidden=false;$('empty').hidden=true;$('live').hidden=false;controls();status('Loading face scanner…');
 await loadDetector();if(token!==session)return;busy=false;controls();checkLive(token);
 }catch(e){if(token===session){stopCamera();status('Camera unavailable. Try uploading a selfie instead. '+e.message);}}
};
$('stop').onclick=()=>{request++;autoInput=null;$('retryRoutine').hidden=true;stopCamera();status('Capture stopped.');};
function progress(n,total){$('scanProgress').hidden=false;$('progressFill').style.width=(n/total*100)+'%';status('Checking skin appearance · '+n+' of '+total+' frames');}
function showQuestions(){
 $('questionTitle').textContent=mode==='scan'?'Confirm your skin details.':'Tell us about your skin.';
 $('questionSubtitle').textContent=mode==='scan'?'Your photo helps guide the routine; your answers confirm it.':'Choose the options that feel right for you.';
 $('scanReport').hidden=!scan;
 $('appearance').replaceChildren();
 if(scan){for(const [key,label] of Object.entries(labels)){const level=scan[key]||'unavailable';const item=el('div');item.append(el('span',label),el('strong',level.charAt(0).toUpperCase()+level.slice(1)));$('appearance').append(item);}
  // A suggested goal is clearly highlighted rather than silently assumed.
  const cue=[['shine','shine'],['textureContrast','texture'],['localDarkContrast','spots']].find(([k])=>scan[k]==='high');
  // The visitor confirms or changes this suggestion. A camera cannot reliably infer skin type.
  $('preferences').querySelector('input[name="skinType"][value="unsure"]').checked=true;
  const suggested=cue?cue[1]:'basic';
  $('preferences').querySelector('input[name="goal"][value="'+suggested+'"]').checked=true;
  $('questionSubtitle').textContent=cue?'We suggested '+goalNames[suggested].toLowerCase()+' from the photo. Confirm or change the choice below.':'No strong appearance cue stood out. Choose the concern that matters to you.';
  for(const choice of $('goals').querySelectorAll('label')){const input=choice.querySelector('input');choice.classList.toggle('suggested',!!cue&&input.value===cue[1]);}
 }else for(const choice of $('goals').querySelectorAll('label'))choice.classList.remove('suggested');
 show('questionScreen');
}
$('capture').onclick=async()=>{
 if(!stream||checking||busy||!ready)return;
 const token=session;clearTimeout(timer);busy=true;ready=false;controls();progress(0,3);
 try{
 const result=await scanBurst(video,{onProgress:(n,total)=>{if(token===session)progress(n,total);},onFeedback:msg=>{if(token===session)status(msg);},isCancelled:()=>token!==session});
 if(token!==session)return;
 if(result.error){status(result.error+' Please try again.');return;}
 await finishScan(result);
 }catch(e){if(token===session)status('Could not scan: '+e.message);}
 finally{if(token===session){busy=false;controls();$('scanProgress').hidden=true;if(stream)timer=setTimeout(()=>checkLive(token),300);}}
};
async function handlePhoto(event){
 const input=event?.target||$('upload');const file=input.files[0];input.value='';if(!file||!$('consent').checked||!$('scanSafety').value)return;
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024){status('Choose a JPEG, PNG or WebP under 12 MB.');return;}
 const token=++session;busy=true;ready=false;photoUrl=URL.createObjectURL(file);const photo=$('photo');photo.src=photoUrl;photo.hidden=false;$('empty').hidden=true;controls();progress(0,1);status('Checking your photo…');
 try{await photo.decode();if(photo.naturalWidth*photo.naturalHeight>40000000)throw Error('Choose a smaller photo.');const result=await scanFrame(photo);if(token!==session)return;if(result.error)throw Error(result.error);progress(1,1);await finishScan({...result,sampleCount:1});}
 catch(e){if(token===session){clearPhoto();$('empty').hidden=false;status(e.message+' Try another photo.');}}
 finally{if(token===session){busy=false;controls();$('scanProgress').hidden=true;}}
}
$('upload').onchange=handlePhoto;$('mobileCamera').onchange=handlePhoto;
// Both successful capture methods use this one path: no second questionnaire gate.
async function finishScan(result){
 scan=result;stopCamera();
 const safety=$('scanSafety').value;
 autoInput={skinType:'unsure',goal:'basic',sensitive:safety!=='no',irritated:safety==='irritated',scan,autoScan:true};
 await loadAutomaticRoutine();
}
async function loadAutomaticRoutine(){
 if(!autoInput)return;
 const token=++request;busy=true;controls();$('retryRoutine').hidden=true;status('Scan complete. Finding your SolveraDerma products…');
 try{const result=await fetchRoutine(autoInput);if(token!==request)return;renderResults(result);}
 catch(e){if(token===request){status('Could not load products: '+e.message);$('retryRoutine').hidden=false;}}
 finally{if(token===request){busy=false;controls();}}
}
$('retryRoutine').onclick=loadAutomaticRoutine;
async function fetchRoutine(input){
 const endpoint=$('recommendEndpoint')?.content||'/api/v1/recommend';
 const response=await fetch(endpoint,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(input)});
 if(response.status===401&&endpoint==='/api/skin-studio/recommend'){window.location.assign('/login?next=skin-studio');throw Error('Sign in to continue.');}
 const result=await response.json();if(!response.ok)throw Error(result.error||'Unable to find a routine');
 return result;
}
function productCard(product,optional){
 const card=el('article',undefined,'routine-card'),imageWrap=el('div');
 const fallback=()=>imageWrap.replaceChildren(el('div','Product photo unavailable','photo-fallback'));
 if(product.image){const img=el('img',undefined,'product-photo');img.src=product.image;img.alt=product.name;img.loading='lazy';img.referrerPolicy='no-referrer';img.onerror=fallback;imageWrap.append(img);}else fallback();
 const detail=el('div',undefined,'product-details');
 const step=product.category==='Sun protection'?'Sun protection':product.category==='Cleanser'?'Cleanse':product.category==='Serum'?'Targeted care':'Moisturize';
 detail.append(el('div',step+(optional?' · Optional, label-guided':''),'product-step'),el('h3',product.name));
 if(product.price!==null&&product.price!==undefined)detail.append(el('div','₹'+Number(product.price).toLocaleString('en-IN'),'product-price'));
 if(optional)detail.append(el('p','Follow the label; introduce one active product at a time.','product-note'));
 if(product.url&&(product.storeListed||product.reviewed)){try{const url=new URL(product.url);if(url.protocol==='https:'){const link=el('a','View product ↗','product-link');link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';detail.append(link);}}catch{}}
 card.append(imageWrap,detail);return card;
}
function renderResults(result){
 $('resultMeta').textContent=result.autoScan?(goalNames[result.concerns[0]]+' · Photo-assisted basic skincare'):(typeNames[result.skinType]+' skin · '+goalNames[result.concerns[0]]+(mode==='scan'?' · Photo-assisted':''));

 $('photoSummary').hidden=!result.observations;
 $('resultAppearance').replaceChildren();
 if(result.observations){for(const [key,label] of Object.entries(labels)){const value=result.observations[key]||'unavailable';const item=el('div');item.append(el('span',label),el('strong',value.charAt(0).toUpperCase()+value.slice(1)));$('resultAppearance').append(item);}}
 const browseOnly=!result.routine.length&&!!result.catalogOptions?.length;
 const byId=new Map((browseOnly?result.catalogOptions:result.routine).map(p=>[p.id,p]));const optional=new Set(result.schedule.optional||[]);
 for(const [key,id] of [['am','amProducts'],['pm','pmProducts']]){
   const target=$(id);target.replaceChildren();
   for(const productId of (browseOnly?result.catalogSchedule:result.schedule)[key]){const p=byId.get(productId);if(p)target.append(productCard(p,optional.has(productId)));}
   if(!target.children.length)target.append(el('p','No available product passed the matching rules for this time of day. Consult a dermatologist if you need an individual routine.','routine-empty'));
 }
 $('amTitle').textContent=browseOnly?'Morning product options':'Morning routine';
 $('pmTitle').textContent=browseOnly?'Evening product options':'Evening routine';
 const noMatches=!result.routine.length, explanation=result.matchExplanation;
 $('routineGrid').hidden=noMatches&&!browseOnly;
 $('routineStatus').hidden=!noMatches;
 $('resultTitle').textContent=noMatches&&!browseOnly?'Your skincare assessment.':'Your skincare routine.';
 $('matchTitle').textContent=explanation?.title||'No suitable product match';
 $('matchReason').textContent=explanation?.reason||'No product passed the current matching rules.';
 $('matchNext').textContent=(explanation?.next||'Consult a qualified dermatologist for individual guidance.')+(browseOnly?' The store listings below are for review only, not a personalized recommendation.':'');
 $('woundGuidance').hidden=explanation?.code!=='irritation';
 $('safeNotice').hidden=noMatches&&!browseOnly;
 $('safeNotice').textContent=browseOnly?'Product suitability has not been verified for sensitive or unsure skin.':optional.size?'Optional targeted products are not mandatory daily steps. Follow each product label and introduce only one new active at a time.':'Check the complete ingredient label and patch test new products.';
 $('catalogNote').textContent=(result.catalogSource==='live'?'Live SolveraDerma catalog. ':result.catalogSource==='cached'||result.catalogSource==='snapshot'?'Showing a saved catalog because the live store is unavailable. ':'')+'Prices and availability may change. Photo observations are not a diagnosis.';
 show('results');
}
$('preferences').onsubmit=async e=>{
 e.preventDefault();const token=++request,data=new FormData(e.target);$('recommend').disabled=true;$('formStatus').textContent='Finding products for your routine…';
 if(mode==='scan'&&!scan){$('formStatus').textContent='Complete your scan first.';$('recommend').disabled=false;return;}
 try{const input={skinType:data.get('skinType'),goal:data.get('goal'),sensitive:data.get('sensitive')==='true',irritated:data.get('irritated')==='true',scan:mode==='scan'?scan:null};
 const result=await fetchRoutine(input);if(token!==request)return;renderResults(result);
 }catch(e){if(token===request)$('formStatus').textContent='Unable to build your routine. '+e.message;}
 finally{if(token===request)$('recommend').disabled=false;}
};
window.addEventListener('pagehide',stopCamera);controls();
