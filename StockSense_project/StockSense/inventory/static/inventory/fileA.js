// Member 1: dashboard and inventory
const itemRows=list=>list.map(i=>[esc(i.code),esc(i.name),SEC[i.sec],esc(i.loc),`<span class="${bal(i)<i.min?'low':''}">${bal(i)}</span>`]);
const COLS=['Code','Name','Category','Location','Balance'];
page('dashboard','Inventory','Dashboard',()=>`<div class="cards">${Object.entries(SEC).map(([k,v])=>`<div class="card">${v}<b>${DB.items.filter(i=>i.sec===k).reduce((n,i)=>n+bal(i),0)}</b></div>`).join('')}</div><h2>Stock by item</h2>${bars(DB.items.map(i=>[esc(i.code),bal(i)]))}<h2>Low stock</h2>${grid('low',COLS,itemRows(DB.items.filter(i=>bal(i)<i.min)))}`);
function addItem(){ask('Add item',[['code','Code'],['name','Name'],['sec','Category',Object.values(SEC)],['loc','Location'],['min','Minimum','number']],async v=>{if(find(v.code))return say('Code already exists.'),false;try{await api('items/','POST',{...v,sec:Object.keys(SEC).find(k=>SEC[k]===v.sec)})}catch{return false}await load();log('Added item '+v.code)})}
page('items','Inventory','Item master',()=>btn('Add item','addItem()')+'<p></p>'+grid('items',COLS,itemRows(DB.items)));
Object.entries(SEC).forEach(([k,v])=>page('cat'+k,'Inventory',v,()=>grid('cat'+k,COLS,itemRows(DB.items.filter(i=>i.sec===k)))));
function stockForm(type){ask(type,[['code','Item',DB.items.map(i=>i.code)],['qty','Quantity','number']],v=>move(v.code,type,+v.qty))}
page('stock','Inventory','Stock in / out',()=>`<div class="bar">${btn('Stock in',"stockForm('Stock in')")}${btn('Stock out',"stockForm('Stock out')")}</div>${grid('moves',['Date','Item','Type','Change','Note'],DB.ledger.map(t=>[t.date,esc(t.code),t.type,t.qty,esc(t.note)]))}`,['Store keeper']);
page('ageing','Inventory','Ageing and alerts',()=>grid('age',['Item','Balance','Last movement','Alert'],DB.items.map(i=>[esc(i.code),bal(i),DB.ledger.find(t=>t.code===i.code)?.date||'No history',bal(i)<i.min?'<span class="low">Low stock</span>':'OK'])));
