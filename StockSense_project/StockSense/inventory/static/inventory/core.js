// Shared core: agree changes as a team
const SEC={RM:'Raw Materials',TR:'Trading Goods',SF:'Semi-Finished Goods',FG:'Finished Goods'};
const DB={items:[],ledger:[],audit:[],batches:[]};
const $=s=>document.querySelector(s);
const esc=v=>String(v).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const find=c=>DB.items.find(i=>i.code===c);
const bal=i=>i.open+DB.ledger.filter(t=>t.code===i.code).reduce((s,t)=>s+t.qty,0);
const today=()=>new Date().toISOString().slice(0,10);
const log=a=>DB.audit.unshift([new Date().toLocaleString(),esc($('#user').value),esc(a)]);
const say=t=>{$('#msg').textContent=t;clearTimeout(say.t);say.t=setTimeout(()=>$('#msg').textContent='',3000)};
async function api(url,method='GET',body){
  const r=await fetch('/api/'+url,{method,headers:{'Content-Type':'application/json','X-CSRFToken':$('[name=csrfmiddlewaretoken]').value},body:body&&JSON.stringify(body)});
  const data=await r.json().catch(()=>({}));
  if(!r.ok){const m=Object.values(data).flat().join(' ')||'Request failed ('+r.status+').';say(m);throw Error(m)}
  return data;
}
async function load(){[DB.items,DB.ledger]=await Promise.all([api('items/'),api('movements/')])}
const KEYS=['audit','batches','suppliers','requisitions','demand','pos','orders'];
const persist=()=>api('state/','PUT',Object.fromEntries(KEYS.map(k=>[k,DB[k]])));
async function move(code,type,qty,note=''){
  try{await api('movements/','POST',{code,type,qty,note})}catch{return false}
  await load();log(type+' '+qty+' '+code);return true;
}
const PAGES={},state={};
const page=(id,group,title,render,roles)=>PAGES[id]={group,title,render,roles};
// table with search and pagination
function grid(key,head,rows){
  const s=state[key]??={q:'',p:0};
  const body=()=>{const f=rows.filter(r=>r.join(' ').replace(/<[^>]*>/g,'').toLowerCase().includes(s.q.toLowerCase())),n=Math.max(1,Math.ceil(f.length/8));s.p=Math.max(0,Math.min(s.p,n-1));
    return `<div class="wrap"><table><tr>${head.map(h=>`<th>${h}</th>`).join('')}</tr>${f.slice(s.p*8,s.p*8+8).map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')||'<tr><td>No records yet.</td></tr>'}</table></div><div class="bar"><button onclick="turn('${key}',-1)">Previous</button>Page ${s.p+1} of ${n}<button onclick="turn('${key}',1)">Next</button></div>`};
  grid[key]=body;
  return `<input placeholder="Search" aria-label="Search" value="${esc(s.q)}" oninput="state['${key}'].q=this.value;$('#g-${key}').innerHTML=grid['${key}']()" style="margin-bottom:8px"><div id="g-${key}">${body()}</div>`;
}
function turn(k,d){state[k].p+=d;$('#g-'+k).innerHTML=grid[k]()}
// modal form. fields: [name,label,type or options]
function ask(title,fields,save){
  const d=$('#dlg');
  d.innerHTML=`<form><h2>${title}</h2>${fields.map(([n,l,t='text'])=>`<label>${l}${Array.isArray(t)?`<select name="${n}">${t.map(o=>`<option>${esc(o)}</option>`).join('')}</select>`:`<input name="${n}" type="${t}" ${t==='number'?'min="0"':''} required>`}</label>`).join('')}<div class="bar"><button>Save</button><button type="button" onclick="dlg.close()">Cancel</button></div></form>`;
  d.firstChild.onsubmit=async e=>{e.preventDefault();if(await save(Object.fromEntries(new FormData(e.target)))!==false){await persist();d.close();draw();say('Saved')}};
  d.showModal();
}
const btn=(label,call)=>`<button onclick="${call}">${label}</button>`;
// simple register screen (suppliers, demand, etc.)
function register(id,group,title,fields,roles){
  const list=DB[id]=[];
  page(id,group,title,()=>btn('Add record',`add_('${id}')`)+'<p></p>'+grid(id,fields.map(f=>f[1]),list),roles);
  register[id]=()=>ask(title,fields,v=>{list.push(fields.map(f=>esc(v[f[0]])));log('Added to '+title)});
}
const add_=id=>register[id]();
const bars=data=>{const max=Math.max(1,...data.map(d=>d[1]));return `<div class="chart">${data.map(([l,v])=>`<div><span>${l}</span><span><i style="display:block;height:100%;width:${v/max*100}%"></i></span><b>${v}</b></div>`).join('')}</div>`};
function draw(){
  const role=$('#role').value,ok=Object.entries(PAGES).filter(([,p])=>!p.roles||role==='Admin'||p.roles.includes(role));
  let id=location.hash.slice(1);if(!ok.some(([k])=>k===id))id='dashboard';
  let g='';$('#nav').innerHTML='<h2>StockSense</h2>'+ok.map(([k,p])=>(p.group!==g?`<small>${g=p.group}</small>`:'')+`<a href="#${k}" ${k===id?'aria-current="page"':''}>${p.title}</a>`).join('');
  $('#title').textContent=PAGES[id].title;$('#view').innerHTML=PAGES[id].render();
}
addEventListener('hashchange',draw);
addEventListener('DOMContentLoaded',async()=>{
  await load();
  const saved=await api('state/');KEYS.forEach(k=>DB[k].splice(0,DB[k].length,...(saved[k]||[])));
  if(innerWidth<700)$('#app').classList.add('mini');
  draw();
});
