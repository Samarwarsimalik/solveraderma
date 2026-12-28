// RFC 4180-style CSV, including escaped quotes and multiline cells.
export function parseCsv(source){
  const rows=[]; let row=[],cell='',quoted=false,closed=false;
  const push=()=>{row.push(cell);cell='';closed=false;};
  for(let i=0;i<source.length;i++){
    const c=source[i];
    if(quoted){if(c==='"'){if(source[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}}else cell+=c;continue;}
    if(c===',' ){push();continue;}
    if(c==='\r'||c==='\n'){if(c==='\r'&&source[i+1]==='\n')i++;push();rows.push(row);row=[];continue;}
    if(closed)throw Error('Unexpected character after a quoted field.');
    if(c==='"'){if(cell)throw Error('Unexpected quote in a field.');quoted=true;}else cell+=c;
  }
  if(quoted)throw Error('Unclosed quoted field.');
  if(cell||row.length||closed){push();rows.push(row);}
  return rows;
}
export function csvRecords(source,kind="products"){
  const [header,...rows]=parseCsv(source.replace(/^\uFEFF/,''));
  if(!header)throw Error('CSV is empty.');
  const names=header.map(x=>x.trim().toLowerCase());
  const required=kind==='posts'?['title','category','author']:['title','category','price','sku','stock'];
  if(new Set(names).size!==names.length||!required.every(k=>names.includes(k)))throw Error('CSV requires unique headers: '+required.join(', ')+'.');
  if(rows.length>200)throw Error('Import up to 200 '+(kind==='posts'?'articles':'products')+' at a time.');
  return rows.filter(r=>r.some(x=>x.trim())).map(r=>{
    if(r.length!==names.length)throw Error('CSV row has a different number of fields from its header.');
    return Object.fromEntries(names.map((k,i)=>[k,r[i].trim()]));
  });
}
