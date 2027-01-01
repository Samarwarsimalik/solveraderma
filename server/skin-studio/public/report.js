// Browser-side PDF: categorical observations, text and locally cropped image samples.
const types={dry:'Dry',oily:'Oily',sensitive:'Sensitive',combination:'Mixed',normal:'Normal',unsure:'Not reported'};
const goals={hydration:'Dryness',shine:'Excess oil / shine',tanning:'Tanning',breakouts:'Acne-prone / breakouts',spots:'Pigmentation / dark spots',texture:'Rough texture',pores:'Visible pores',lines:'Fine lines',basic:'Daily care'};
const viewNames={front:'Front',left:'Left',right:'Right'};
const metrics={shine:'Visible shine',textureContrast:'Visible texture',localDarkContrast:'Dark-looking areas',brightnessVariation:'Uneven-looking tone'};
export function reportDetails(result){
 const skinType=result.autoScan?'Not determined from photos':types[result.skinType]||'Not reported';
 const prominent=result.appearance?.findings?.filter(f=>f.level==='high'||f.level==='moderate').map(f=>f.label)||[];
 const concerns=result.autoScan?(prominent.length?prominent:['No prominent sampled appearance cue']):(result.concerns||[]).map(c=>goals[c]||c);
 const name=result.profile?.name||'Local preview',email=result.profile?.email||'Email not available';
 const date=new Date(result.issuedAt||Date.now()).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Kolkata'});
 const summary=result.autoScan?(result.appearance?.summary||'Automatic photo appearance check. Skin type and disease cannot be confirmed from photos.'):'You selected '+skinType.toLowerCase()+' skin and reported '+(concerns.join(', ')||'daily care')+'. '+(result.observations?'Photo observations describe visible appearance and cannot determine acne, tanning, pigmentation or skin type.':'This assessment is based on your answers, not a medical examination.');
 return {name,email,date,skinType,concerns:concerns.length?concerns:['Daily care'],summary};
}
export function reportSections(result){
 const d=reportDetails(result),sections=[
  {title:'Customer details',lines:['Name: '+d.name,'Email: '+d.email,'Assessment date: '+d.date]},
  {title:result.autoScan?'Automatic photo assessment summary':'Personal skin profile (self-reported)',lines:['Skin type: '+d.skinType,(result.autoScan?'Appearance cues: ':'Concerns: ')+d.concerns.join(', '),d.summary]}
 ];
 if(result.observations){
  const obs=result.observations;
  const lines=['Combined appearance observations: '+Object.entries(metrics).map(([k,l])=>l+': '+(obs[k]||'not available')).join(' | ')];
  for(const [view,m] of Object.entries(obs.views||{}))lines.push((viewNames[view]||view)+' view: '+Object.entries(metrics).map(([k,l])=>l+': '+(m[k]||'not available')).join(' | '));
  lines.push('Lighting, makeup and camera angle may affect appearance. These are not validated measures of hydration, oil or disease.');
  sections.push({title:'Three-view photo observations',lines});
  if(result.appearance){for(const f of result.appearance.findings)sections.push({title:f.label+' — '+f.observed,lines:[f.reason,f.limitation]});sections.push({title:'Not confirmed from photos',lines:result.appearance.notAssessable.map(item=>item.label+': '+item.reason)});}
 }
 const options=!result.routine?.length&&result.catalogOptions?.length;
 const rows=options?result.catalogOptions:result.routine||[],schedule=options?result.catalogSchedule:result.schedule;
 if(result.matchExplanation)sections.push({title:result.matchExplanation.title,lines:[result.matchExplanation.reason,result.matchExplanation.next,'Consultation: https://solveraderma.com/consultation',...(options?['The listings below are for review only, not a personalized recommendation.']:[])]});
 if(rows.length){
  for(const [key,title] of [['am',options?'Morning product options (review only)':'Morning routine'],['pm',options?'Evening product options (review only)':'Evening routine']]){
   const lines=[];
   for(const id of schedule?.[key]||[]){const p=rows.find(x=>x.id===id);if(p){lines.push(p.category+' — '+p.name+(p.price!=null?' | INR '+Number(p.price).toLocaleString('en-IN'):''));if(p.reason)lines.push(p.reason);if(p.url)lines.push(p.url);}}
   sections.push({title,lines:lines.length?lines:['No suitable product match for this time of day.']});
  }
 }
 sections.push({title:'Important information',lines:[...(result.guidance||[]),result.notice||'Cosmetic guidance, not a medical diagnosis.','Follow the product label and consult a qualified dermatologist for individual advice. Prices and availability may change. Any sampled photo crops are appearance examples, not diagnosed lesions. Images are processed on your device.']});
 return sections;
}
// JPEG pages rendered by the browser preserve local fonts, including customer names in non-Latin scripts.
export function assemblePdf(images,width=1120,height=1584){
 const enc=new TextEncoder(),chunks=[],offsets=[0];let length=0;
 const add=x=>{const a=typeof x==='string'?enc.encode(x):x;chunks.push(a);length+=a.length;};
 const obj=(id,body)=>{offsets[id]=length;add(id+' 0 obj\n');if(Array.isArray(body))for(const part of body)add(part);else add(body);add('\nendobj\n');};
 add('%PDF-1.4\n');
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>');
 obj(2,'<< /Type /Pages /Count '+images.length+' /Kids ['+images.map((_,i)=>(3+i*3)+' 0 R').join(' ')+'] >>');
 images.forEach((jpeg,i)=>{
  const page=3+i*3,img=page+1,content=page+2,stream='q 595 0 0 842 0 0 cm /Im0 Do Q\n';
  obj(page,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /XObject << /Im0 '+img+' 0 R >> >> /Contents '+content+' 0 R >>');
  obj(img,['<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+jpeg.length+' >>\nstream\n',jpeg,'\nendstream']);
  obj(content,'<< /Length '+enc.encode(stream).length+' >>\nstream\n'+stream+'endstream');
 });
 const xref=length;add('xref\n0 '+offsets.length+'\n0000000000 65535 f \n');
 for(let i=1;i<offsets.length;i++)add(String(offsets[i]).padStart(10,'0')+' 00000 n \n');
 add('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 const output=new Uint8Array(length);let pos=0;for(const part of chunks){output.set(part,pos);pos+=part.length;}return output;
}
export async function downloadSkinReport(result,evidence=[]){
 const W=1120,H=1584,M=74,limit=H-110, pages=[];let canvas,ctx,y;
 function page(){
  canvas=document.createElement('canvas');canvas.width=W;canvas.height=H;ctx=canvas.getContext('2d');if(!ctx)throw Error('Report rendering unavailable.');
  ctx.fillStyle='#fcfaf6';ctx.fillRect(0,0,W,H);ctx.fillStyle='#51352e';ctx.fillRect(0,0,W,164);
  ctx.fillStyle='#fff';ctx.font='bold 40px Arial, sans-serif';ctx.fillText('SolveraDerma',M,66);ctx.font='26px Arial, sans-serif';ctx.fillText('Personal skin assessment report',M,116);
  y=212;pages.push(canvas);
 }
 function wrap(text,font){
  ctx.font=font;const width=W-M*2,lines=[];let line='';
  for(const word of String(text).split(/\s+/)){
   if(ctx.measureText(word).width>width){if(line){lines.push(line);line='';}let chunk='';for(const char of word){if(ctx.measureText(chunk+char).width>width){lines.push(chunk);chunk='';}chunk+=char;}line=chunk;continue;}
   const next=line?line+' '+word:word;if(ctx.measureText(next).width>width){lines.push(line);line=word;}else line=next;
  }if(line)lines.push(line);return lines;
 }
 function line(text,font,color,spacing){
  if(y+spacing>limit)page();ctx.font=font;ctx.fillStyle=color;ctx.fillText(text,M,y);y+=spacing;
 }
 page();
 for(const section of reportSections(result)){
  const heading='bold 30px Arial, sans-serif',body='25px Arial, sans-serif';
  if(y+120>limit)page();for(const row of wrap(section.title,heading))line(row,heading,'#51352e',40);
  for(const para of section.lines){for(const row of wrap(para,body))line(row,body,'#302b25',36);y+=10;}
  y+=22;
 }
 // Cropped samples are local data URLs; load only valid image data created by the scanner.
 const samples=[];
 for(const item of evidence.slice(0,6)){if(typeof item.src!=='string'||!item.src.startsWith('data:image/jpeg;base64,'))continue;
  try{const img=new Image();img.src=item.src;await img.decode();samples.push({item,img});}catch{}
 }
 if(samples.length){
  page();line('Sampled face regions','bold 34px Arial, sans-serif','#51352e',50);
  for(const row of wrap('Actual cropped photo samples from areas of localized contrast or texture. Not confirmed pimples or lesions.','25px Arial, sans-serif'))line(row,'25px Arial, sans-serif','#302b25',36);
  y+=14;
  const side=220,rowHeight=346,cardWidth=(W-2*M-34)/2;
  for(let i=0;i<samples.length;i++){
   if(i%2===0&&y+rowHeight>limit){page();line('Sampled face regions (continued)','bold 30px Arial, sans-serif','#51352e',48);}
   const {item,img}=samples[i],x=M+(i%2)*(cardWidth+34);
   ctx.fillStyle='#eee6dc';ctx.fillRect(x,y-12,cardWidth,rowHeight-12);
   ctx.drawImage(img,x+12,y,side,side);
   ctx.font='bold 23px Arial, sans-serif';ctx.fillStyle='#51352e';ctx.fillText(item.title,x+12,y+side+30,cardWidth-24);
   ctx.font='21px Arial, sans-serif';ctx.fillStyle='#302b25';ctx.fillText((viewNames[item.view]||item.view)+' view · '+item.region,x+12,y+side+58,cardWidth-24);
   ctx.fillText('Appearance reading: '+item.level,x+12,y+side+85,cardWidth-24);
   if(i%2===1||i===samples.length-1)y+=rowHeight;
  }
 }
 const count=pages.length,images=pages.map((c,i)=>{const g=c.getContext('2d');g.fillStyle='#d8cbbd';g.fillRect(M,H-76,W-2*M,2);g.font='21px Arial, sans-serif';g.fillStyle='#6a625b';g.fillText('SolveraDerma Skin Studio  |  Cosmetic assessment, not a diagnosis',M,H-39);g.textAlign='right';g.fillText((i+1)+' / '+count,W-M,H-39);const bytes=atob(c.toDataURL('image/jpeg',.93).split(',')[1]);return Uint8Array.from(bytes,c=>c.charCodeAt(0));});
 const blob=new Blob([assemblePdf(images,W,H)],{type:'application/pdf'}),url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download='SolveraDerma-Skin-Report-'+new Date().toISOString().slice(0,10)+'.pdf';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
 for(const c of pages){c.width=0;c.height=0;}
}
