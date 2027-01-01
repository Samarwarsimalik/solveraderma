import {scanBurst,scanFrame,loadDetector,combineViews} from './scan.js';
import {downloadSkinReport,reportDetails} from './report.js';
const $=id=>document.getElementById(id),video=$('video'),camera=$('camera');
const screens=['home','scanScreen','scanReady','questionScreen','results'];
let mode='quiz',views={},scan=null,lastResult=null,stream=null,busy=false,ready=false,checking=false,session=0,request=0,timer=null,photoUrl=null;
const labels={shine:'Visible shine',textureContrast:'Visible texture',localDarkContrast:'Dark-looking areas',brightnessVariation:'Uneven-looking tone'};
const goalNames={shine:'Excess shine',hydration:'Dryness',spots:'Pigmentation / dark spots',texture:'Rough texture',pores:'Visible pores',lines:'Fine lines',breakouts:'Acne-prone / breakouts',tanning:'Tanning',basic:'Daily care'};
const typeNames={oily:'Oily',dry:'Dry',combination:'Mixed',normal:'Normal',sensitive:'Sensitive',unsure:'Not sure'};
const viewNames=['front','left','right'],viewLabels={front:'Front',left:'Left',right:'Right'},viewDirections={front:'Look straight at the camera.',left:'Turn your head slightly to your left. Keep both eyes and most of your face visible.',right:'Turn your head slightly to your right. Keep both eyes and most of your face visible.'};
const activeView=()=>viewNames.find(v=>!views[v])||'front';
function viewUI(){const v=activeView();$('viewTitle').textContent=viewLabels[v]+' face';$('viewInstruction').textContent=viewDirections[v];for(const name of viewNames){const step=$('step'+viewLabels[name]);step.classList.toggle('done',!!views[name]);step.classList.toggle('active',name===v&&!views[name]);}$('capture').textContent='Capture '+viewLabels[v].toLowerCase()+' view';}
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
function show(id){for(const screen of screens)$(screen).hidden=screen!==id;window.scrollTo({top:0,behavior:'smooth'});const heading=$(id).querySelector('h1');if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}}
function status(message){$('status').textContent=message;const visible=!!stream||!!photoUrl;$('cameraInstruction').hidden=!visible;$('cameraInstruction').textContent=message;}
function controls(){viewUI();const liveCamera=!!globalThis.navigator?.mediaDevices?.getUserMedia;const consent=$('consent').checked&&!!$('scanSafety').value;$('start').hidden=!!stream||!liveCamera;$('mobileCameraLabel').hidden=liveCamera;$('mobileCamera').disabled=busy||!!stream||!consent;$('lanCameraNote').hidden=liveCamera;$('start').disabled=busy||!consent;$('capture').hidden=!stream;$('capture').disabled=busy||checking||!ready||!stream;$('upload').disabled=busy||!!stream||!consent;$('stop').hidden=!stream&&!busy;$('stop').textContent=stream?'Turn off camera':'Cancel scan';camera.classList.toggle('ready',ready&&!busy);camera.classList.toggle('scanning',busy&&(!!stream||!!photoUrl));}
function clearPhoto(){if(photoUrl)URL.revokeObjectURL(photoUrl);photoUrl=null;$('photo').removeAttribute('src');$('photo').hidden=true;}
function stopCamera(){session++;if(timer)clearTimeout(timer);timer=null;if(stream)stream.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;video.hidden=true;$('live').hidden=true;clearPhoto();$('empty').hidden=false;$('cameraInstruction').hidden=true;busy=false;ready=false;checking=false;$('scanProgress').hidden=true;controls();}
function reset(){views={};stopCamera();request++;scan=null;lastResult=null;$('evidenceGrid').replaceChildren();$('scanSafety').value='';$('retryRoutine').hidden=true;$('consent').checked=false;$('preferences').reset();$('recommend').disabled=false;$('formStatus').textContent='';status('Select your skin safety preference and agree to scan.');controls();}
function selectMode(choice){reset();mode=choice;if(choice==='quiz'){showQuestions();}else show('scanScreen');}
$('chooseQuiz').onclick=()=>selectMode('quiz');$('chooseScan').onclick=()=>selectMode('scan');
$('scanBack').onclick=()=>{reset();show('home');};
$('questionBack').onclick=()=>{reset();show('home');};
$('restart').onclick=()=>{reset();show('home');};
function scanInputsChanged(){request++;views={};scan=null;$('retryRoutine').hidden=true;if(stream||busy)stopCamera();status($('consent').checked&&$('scanSafety').value?viewDirections.front:'Select your skin safety preference and agree to scan.');controls();}
$('consent').onchange=scanInputsChanged;$('scanSafety').onchange=scanInputsChanged;

async function checkLive(token){
 if(token!==session||!stream||busy)return;
 checking=true;controls();
 try{const result=await scanFrame(video,{includeLearned:false,view:activeView()});if(token!==session||busy)return;ready=!result.error;status(result.error||'Position accepted. Capture this view.');}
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
$('stop').onclick=()=>{request++;stopCamera();status('Capture paused. You can resume with '+viewLabels[activeView()].toLowerCase()+' view.');};
function progress(n,total){$('scanProgress').hidden=false;$('progressFill').style.width=(n/total*100)+'%';status('Checking skin appearance · '+n+' of '+total+' frames');}
function showQuestions(){show('questionScreen');}
$('capture').onclick=async()=>{
 if(!stream||checking||busy||!ready)return;
 const token=session;clearTimeout(timer);busy=true;ready=false;controls();progress(0,3);
 try{
 const result=await scanBurst(video,{onProgress:(n,total)=>{if(token===session)progress(n,total);},onFeedback:msg=>{if(token===session)status(msg);},isCancelled:()=>token!==session,view:activeView()});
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
 try{await photo.decode();if(photo.naturalWidth*photo.naturalHeight>40000000)throw Error('Choose a smaller photo.');const result=await scanFrame(photo,{view:activeView(),captureEvidence:true});if(token!==session)return;if(result.error)throw Error(result.error);progress(1,1);await finishScan({...result,sampleCount:1});}
 catch(e){if(token===session){clearPhoto();$('empty').hidden=false;status(e.message+' Try another photo.');}}
 finally{if(token===session){busy=false;controls();$('scanProgress').hidden=true;}}
}
$('upload').onchange=handlePhoto;$('mobileCamera').onchange=handlePhoto;
// Keep cropped samples in memory on-device; send only categorical observations.
async function finishScan(result){
 const v=activeView();views[v]=result;
 clearPhoto();ready=false;
 if(viewNames.every(name=>views[name])){
  scan=combineViews(views);stopCamera();$('scanSubmitStatus').textContent='';$('submitScan').disabled=false;show('scanReady');
 }else{
  $('empty').hidden=!!stream;
  status(viewLabels[v]+' captured. '+viewDirections[activeView()]);
  controls();
 }
}
$('scanReadyBack').onclick=()=>{request++;views={};scan=null;stopCamera();status(viewDirections.front);show('scanScreen');};
$('submitScan').onclick=async()=>{
 if(!scan||!scan.views)return;
 const token=++request,safety=$('scanSafety').value;
 $('submitScan').disabled=true;$('scanSubmitStatus').textContent='Analyzing your photo observations and matching products…';
 try{
  const result=await fetchRoutine({skinType:'unsure',goal:'basic',sensitive:safety!=='no',irritated:safety==='irritated',scan,autoScan:true});
  if(token===request)renderResults(result);
 }catch(e){if(token===request)$('scanSubmitStatus').textContent='Unable to generate the report. '+e.message;}
 finally{if(token===request)$('submitScan').disabled=false;}
};
$('retryRoutine').onclick=()=>{views={};scan=null;stopCamera();status(viewDirections.front);controls();};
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
 if(product.reason)detail.append(el('p',product.reason,'product-note'));
 if(optional)detail.append(el('p','Follow the label; introduce one active product at a time.','product-note'));
 if(product.url&&(product.storeListed||product.reviewed)){try{const url=new URL(product.url);if(url.protocol==='https:'){const link=el('a','View product ↗','product-link');link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';detail.append(link);}}catch{}}
 card.append(imageWrap,detail);return card;
}
function renderResults(result){
 lastResult=result;const profile=reportDetails(result);
 $('reportTypeLabel').textContent=result.autoScan?'SKIN TYPE':'REPORTED SKIN TYPE';
 $('reportConcernsLabel').textContent=result.autoScan?'VISIBLE APPEARANCE CUES':'REPORTED CONCERNS';
 const assessment=result.appearance;$('analysisPanel').hidden=!assessment;
 $('findings').replaceChildren();$('notAssessable').replaceChildren();$('evidenceGrid').replaceChildren();
 if(assessment){
  for(const f of assessment.findings){
   const card=el('article',undefined,'finding');const header=el('div',undefined,'finding-head');
   header.append(el('strong',f.label),el('span',f.observed,'reading '+f.level));
   card.append(header,el('p',f.reason),el('small',f.limitation));$('findings').append(card);
  }
  for(const item of assessment.notAssessable){
   const box=el('div',undefined,'analysis-limit');box.append(el('strong',item.label),el('p',item.reason));$('notAssessable').append(box);
  }
 }
 const evidence=result.autoScan?Object.values(views).flatMap(v=>v.evidence||[]):[];
 $('evidencePanel').hidden=!assessment;$('evidenceEmpty').hidden=!!evidence.length;
 for(const e of evidence){const card=el('article',undefined,'evidence-item'),img=el('img');img.src=e.src;img.alt=e.title+' sampled region, '+e.view+' view';card.append(img,el('strong',e.title),el('p',(viewLabels[e.view]||e.view)+' · '+e.region+' · '+e.level));$('evidenceGrid').append(card);}

 $('reportName').textContent=profile.name;$('reportEmail').textContent=profile.email;$('reportDate').textContent=profile.date;$('reportType').textContent=profile.skinType;$('reportConcerns').textContent=profile.concerns.join(', ');$('personalSummary').textContent=profile.summary;
 $('individualViews').replaceChildren();for(const [v,items] of Object.entries(result.observations?.views||{})){const box=el('div',undefined,'view-result');box.append(el('strong',viewLabels[v]+' view'));for(const [key,label] of Object.entries(labels))box.append(el('p',label+': '+(items[key]||'unavailable')));$('individualViews').append(box);}
 $('resultMeta').textContent=result.autoScan?('Automatic photo assessment · Three face views'):(typeNames[result.skinType]+' skin · '+goalNames[result.concerns[0]]+(mode==='scan'?' · Photo-assisted':''));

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
 e.preventDefault();if(mode!=='quiz')return;const token=++request,data=new FormData(e.target);$('recommend').disabled=true;$('formStatus').textContent='Finding products for your routine…';
 try{const concerns=data.getAll('concerns');const skinType=data.get('skinType');const input={skinType,goal:concerns[0]||'basic',concerns:concerns.slice(1),sensitive:skinType==='sensitive'||data.get('sensitive')==='true',irritated:data.get('irritated')==='true',scan:null};
 const result=await fetchRoutine(input);if(token!==request)return;renderResults(result);
 }catch(e){if(token===request)$('formStatus').textContent='Unable to build your routine. '+e.message;}
 finally{if(token===request)$('recommend').disabled=false;}
};
$('downloadReport').onclick=async()=>{if(!lastResult)return;const btn=$('downloadReport'),result=lastResult,evidence=result.autoScan?Object.values(views).flatMap(v=>v.evidence||[]):[];btn.disabled=true;try{await downloadSkinReport(result,evidence);}catch(e){alert('Could not download the report. '+e.message);}finally{btn.disabled=false;}};
window.addEventListener('pagehide',stopCamera);controls();
