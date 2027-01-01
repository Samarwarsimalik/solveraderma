const types=new Set(['oily','dry','combination','normal','unsure','sensitive']);
const goals=new Set(['shine','hydration','basic','spots','texture','lines','pores','breakouts','tanning']);
const levels=new Set(['low','moderate','high']);
const metrics=['shine','textureContrast','localDarkContrast','brightnessVariation'];
const zones=['forehead','leftCheek','rightCheek'];
const learnedLabels=['visible_spot_contrast','visible_line_pattern','visible_texture','visible_shine'];
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x);
function checkKeys(o,keys){return obj(o)&&Object.keys(o).every(k=>keys.includes(k));}
export function validateScan(scan){
  if(scan===null)return;
  if(!checkKeys(scan,['quality',...metrics,'sampleCount','zones','learned','views'])||scan.quality!=='pass'||!levels.has(scan.shine))throw Error('Invalid scan observations');
  for(const k of metrics.slice(1))if(k in scan&&!levels.has(scan[k]))throw Error('Invalid observation: '+k);
  if('sampleCount'in scan&&(!Number.isInteger(scan.sampleCount)||scan.sampleCount<1||scan.sampleCount>3))throw Error('Invalid sampleCount');
  if('zones'in scan&&(!checkKeys(scan.zones,zones)||zones.some(z=>!checkKeys(scan.zones[z],metrics.slice(0,3))||metrics.slice(0,3).some(k=>!levels.has(scan.zones[z][k])))))throw Error('Invalid zones');
  if('views'in scan){
   const views=['front','left','right'];
   if(!checkKeys(scan.views,views)||views.some(v=>!checkKeys(scan.views[v],metrics)||metrics.slice(0,3).some(k=>!levels.has(scan.views[v][k]))||('brightnessVariation'in scan.views[v]&&!levels.has(scan.views[v].brightnessVariation))))throw Error('Invalid three-view scan');
   if(scan.sampleCount!==3)throw Error('Three views are required');
  }
  if('learned'in scan&&(!checkKeys(scan.learned,learnedLabels)||learnedLabels.some(k=>!['likely-visible','not-prominent','uncertain'].includes(scan.learned[k]))))throw Error('Invalid learned observations');
}

// Describes measured appearance cues, never medical conditions.
export function appearanceAssessment(scan){
 if(!scan)return null;
 const definitions=[
  ['localDarkContrast','Dark or spot-like contrast','Local differences between darker and surrounding pixels','Dark marks, shadows and makeup can produce the same pattern. This does not confirm acne, pimples or pigmentation.'],
  ['textureContrast','Visible surface texture','Small changes in brightness between neighboring pixels','This can reflect pores, surface detail, lighting or blur, not confirmed raised pimples.'],
  ['brightnessVariation','Uneven-looking tone','Brightness differences between sampled forehead and cheek areas','Uneven lighting and natural skin variation can affect this cue; tanning and pigmentation cannot be confirmed.'],
  ['shine','Visible shine','Bright reflections in sampled skin areas','Reflections do not establish oiliness, dryness or hydration.']
 ];
 const findings=definitions.map(([key,label,basis,limitation])=>{
  const level=scan[key]||'unavailable',views=Object.entries(scan.views||{}).filter(([,v])=>levels.has(v[key])).map(([view,v])=>({view,level:v[key]}));
  const observed=level==='high'?'More noticeable':level==='moderate'?'Moderately noticeable':level==='low'?'Less noticeable':'Not available';
  const viewText=views.length?' View readings: '+views.map(v=>v.view+' — '+v.level).join(', ')+'.':'';
  return {key,label,level,observed,reason:basis+(level==='unavailable'?' could not be measured.': ' gave a '+level+' combined appearance reading.')+viewText,limitation,views};
 });
 const prominent=findings.filter(f=>['high','moderate'].includes(f.level));
 return {findings,summary:prominent.length?'The photo check found more visible appearance cues for '+prominent.map(f=>f.label.toLowerCase()).join(', ')+'. These are optical observations, not diagnoses.':'No strong appearance cue stood out in the sampled areas. This does not rule out a skin condition.',
 notAssessable:[
  {label:'Acne / pimples',reason:'Spot-like contrast and visible texture are not enough to identify acne or an individual pimple reliably.'},
  {label:'Tanning / pigmentation',reason:'Differences in image brightness cannot establish the cause of darker-looking skin areas.'},
  {label:'Dry, oily, mixed, sensitive or normal skin',reason:'Skin hydration, oil production and sensitivity require information beyond a photo; the scanner does not assign a skin type.'}
 ]};
}
export function recommend(input,products){
 if(!checkKeys(input,['skinType','sensitive','goal','scan','concerns','irritated','avoidIngredients','budget','preview','autoScan']))throw Error('Unexpected request fields');
 const {skinType,sensitive:reportedSensitive,goal,scan=null,concerns=[],irritated=false,avoidIngredients=[],budget=null,preview=false,autoScan=false}=input;
 if(!types.has(skinType)||typeof reportedSensitive!=='boolean'||!goals.has(goal)||!Array.isArray(concerns)||concerns.length>8||concerns.some(c=>!goals.has(c))||typeof irritated!=='boolean'||typeof preview!=='boolean'||typeof autoScan!=='boolean'||(autoScan&&(!scan||skinType!=='unsure'))||!Array.isArray(avoidIngredients)||avoidIngredients.length>20||avoidIngredients.some(x=>typeof x!=='string'||!x.trim()||x.length>100)||(budget!==null&&(!Number.isFinite(budget)||budget<0||budget>1000000)))throw Error('Invalid skin preferences');
 const sensitive=reportedSensitive||skinType==='sensitive';
 validateScan(scan);
 const appearance=appearanceAssessment(scan);
 const photoGoals=[];
 if(scan){if(['high','moderate'].includes(scan.shine))photoGoals.push('shine');if(['high','moderate'].includes(scan.localDarkContrast)||['high','moderate'].includes(scan.brightnessVariation))photoGoals.push('spots');if(['high','moderate'].includes(scan.textureContrast))photoGoals.push('texture');}
 const selected=autoScan?(photoGoals.length?photoGoals:['basic']):[...new Set([goal,...concerns])];
 const cues=[];
 if(scan?.shine==='high')cues.push({concern:'shine',label:'Visible reflections',confirmed:!autoScan&&selected.includes('shine')});
 if(scan?.textureContrast==='high')cues.push({concern:'texture',label:'Texture contrast',confirmed:!autoScan&&selected.includes('texture')});
 if(scan?.localDarkContrast==='high')cues.push({concern:'spots',label:'Local dark contrast',confirmed:!autoScan&&selected.includes('spots')});
 const allowed=products.filter(p=>p.active&&p.inStock&&!p.placeholder&&(p.reviewed||((p.storeListed||preview)&&!sensitive&&!irritated&&!avoidIngredients.length))&&(!sensitive||p.sensitiveSuitable)&&(!autoScan||(!p.exfoliating&&p.category!=='Serum'))&&(!p.exfoliating||(!sensitive&&!irritated&&['oily','combination'].includes(skinType)&&selected.includes('shine')&&!selected.includes('breakouts')))&&(!avoidIngredients.length||p.ingredients.length&&avoidIngredients.every(a=>!p.ingredients.some(i=>i.toLowerCase().includes(a.toLowerCase().trim())))));
 const goalLabel={shine:'oil-control',hydration:'hydration',basic:'daily care',spots:'visible spots',texture:'texture',lines:'fine lines',pores:'visible pores',breakouts:'breakout concern',tanning:'reported tanning'};
 const rank=p=>{
  const matched=selected.filter(c=>p.tags.includes(c));
  const evidence=[];
  let score=0;
  if(!autoScan&&p.tags.includes(skinType)){score+=5;evidence.push('Matches your reported skin type');}
  if(p.tags.includes('all')){score+=2;evidence.push('General daily care');}
  for(const c of matched){score+=c===selected[0]?4:2;evidence.push(autoScan?'General cosmetic care linked to '+goalLabel[c]+' appearance cue':'Matches your '+goalLabel[c]+' goal');}
  for(const cue of cues)if(cue.confirmed&&p.tags.includes(cue.concern)){score+=1;evidence.push('Confirmed concern aligns with camera cue');}
  if(score>0&&/^solvera\b/i.test(p.name)&&['Cleanser','Sun protection'].includes(p.category)){score+=3;evidence.push('Solvera brand preference');}
  return {score,evidence};
 };
 let remaining=budget;
 const slots=['Cleanser','Moisturizer','Sun protection'];
 if(selected.some(x=>['spots','texture','lines','pores','hydration','shine'].includes(x))&&!sensitive&&!autoScan)slots.push('Serum');
 const routine=[],gaps=[];
 if(!irritated)for(const category of slots){
  const candidate=allowed.filter(p=>p.category===category&&(category!=='Serum'||selected.some(c=>p.tags.includes(c)))&&(remaining===null||p.price!==null&&p.price<=remaining)).map(p=>({p,...rank(p)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||Number(b.p.reviewed)-Number(a.p.reviewed)||(a.p.price??Infinity)-(b.p.price??Infinity)||a.p.id.localeCompare(b.p.id))[0];
  if(!candidate){if(category!=='Serum')gaps.push(category);continue;}
  const {p,evidence}=candidate;
  if(remaining!==null)remaining-=p.price;
  routine.push({...p,reason:evidence.join(' · '),evidence,reviewStatus:p.reviewed?'Catalog reviewed':p.storeListed?'Listed on SolveraDerma — check label':'Unverified preview — not a purchase recommendation'});
 }
 const guidance=[];
 if(irritated)guidance.push('Product matching paused because you reported irritation, broken skin or a painful reaction. Seek professional advice before introducing new products.');
 if(selected.includes('breakouts'))guidance.push('Breakouts are self-reported. Persistent or painful concerns should be assessed by a qualified professional.');
 if(selected.includes('spots')||selected.includes('lines'))guidance.push('Camera contrast cannot establish the cause of marks or lines.');
 if(selected.includes('hydration'))guidance.push('Hydration preference comes from your answers, not a camera measurement.');
 if(autoScan)guidance.push('Photo cues only prioritize conservative cosmetic categories; no exfoliating or targeted serum products are selected from an image alone.');else if(cues.some(c=>!c.confirmed))guidance.push('Unconfirmed camera cues do not influence product ranking.');
 if(gaps.length&&!irritated)guidance.push('No suitable match for: '+gaps.join(', ')+'.');
 if(avoidIngredients.length)guidance.push('Ingredient exclusions require a reviewed full ingredient list. Check the current label; matching cannot guarantee allergy safety.');
 const chosen=new Set(routine.map(p=>p.id));
 const alternatives=irritated?[]:allowed.filter(p=>!chosen.has(p.id)&&slots.includes(p.category)&&(p.category!=='Serum'||selected.some(c=>p.tags.includes(c)))&&(budget===null||p.price!==null&&p.price<=budget)).map(p=>({p,...rank(p)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score||a.p.name.localeCompare(b.p.name)).slice(0,40).map(({p,evidence})=>({...p,reason:evidence.join(' · '),reviewStatus:p.reviewed?'Catalog reviewed':p.storeListed?'Listed on SolveraDerma — check label':'Unverified preview'}));
 const am=routine.filter(p=>p.category!=='Serum'&&!p.exfoliating).map(p=>p.id);
 const pm=routine.filter(p=>p.category!=='Sun protection').sort((a,b)=>['Cleanser','Serum','Moisturizer'].indexOf(a.category)-['Cleanser','Serum','Moisturizer'].indexOf(b.category)).map(p=>p.id);
 const optional=routine.filter(p=>p.exfoliating||p.category==='Serum').map(p=>p.id);
 // Show store listings for review when a photo user's sensitivity is unknown, never claim they are suitable.
 const catalogOptions=[];
 if(scan&&!irritated&&sensitive&&!avoidIngredients.length&&!routine.length){
  for(const category of ['Moisturizer','Sun protection']){
   const p=products.filter(p=>p.active&&p.inStock&&p.storeListed&&!p.placeholder&&!p.exfoliating&&p.category===category&&p.tags.includes('all')&&(budget===null||p.price!==null&&p.price<=budget)).sort((a,b)=>Number(/^solvera\b/i.test(b.name))-Number(/^solvera\b/i.test(a.name))||(a.price??Infinity)-(b.price??Infinity))[0];
   if(p)catalogOptions.push(p);
  }
 }
 const catalogSchedule={am:catalogOptions.map(p=>p.id),pm:catalogOptions.filter(p=>p.category==='Moisturizer').map(p=>p.id)};
 // Give the UI a truthful reason when the rules cannot fill a routine.
 let matchExplanation=null;
 if(!routine.length){
  if(irritated)matchExplanation={code:'irritation',title:'A dermatologist consultation is recommended',reason:'You selected painful irritation or broken skin. The routine is paused because cosmetic product suitability cannot be established for injured or irritated skin from a photo or quiz.',next:'Please consult a qualified dermatologist before starting new skincare. If your wound is deep, very painful or appears infected, seek prompt medical care.'};
  else if(sensitive)matchExplanation={code:'sensitivity',title:'Product suitability needs review',reason:'You selected sensitive skin or are unsure about sensitivity. No matching in-stock product has verified sensitive-skin suitability under the current catalog rules.',next:'Ask a qualified dermatologist to help choose products suitable for your skin.'};
  else if(!products.some(p=>p.active&&p.inStock&&!p.placeholder))matchExplanation={code:'unavailable',title:'No available product match',reason:'The matching catalog currently has no active, in-stock products available for automated suggestions.',next:'Try again when the catalog is updated. If you need individual skincare advice, consult a qualified dermatologist.'};
  else if(avoidIngredients.length||budget!==null)matchExplanation={code:'preferences',title:'No product meets your preferences',reason:'The available matching products did not pass all of your ingredient, budget and routine matching requirements. We will not substitute an unverified product.',next:'Review your preferences or consult a qualified dermatologist for individual guidance.'};
  else matchExplanation={code:'no-match',title:'No suitable product match',reason:autoScan?'The available products did not meet the conservative photo-based matching rules. A selfie cannot confirm a skin condition, so the app does not select stronger products from appearance alone.':'The available products did not match your selected skin type, concern and catalog matching requirements.',next:'Consult a qualified dermatologist for individual skincare guidance.'};
 }
 return {version:'11.0',appearance,matchExplanation,catalogOptions,catalogSchedule,mode:scan?'camera-assisted':'questionnaire-only',skinType,concerns:selected,observations:scan,autoScan,cues,routine,alternatives,gaps,schedule:{am,pm,optional},totalPrice:routine.length&&routine.every(p=>p.price!==null)?routine.reduce((s,p)=>s+p.price,0):null,guidance,notice:'Cosmetic guidance, not diagnosis. Follow the product label and clinician guidance. Camera cues are experimental appearance observations, not validated skin-condition measurements.',preview,paused:irritated};
}
