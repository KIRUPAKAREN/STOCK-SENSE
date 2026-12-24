// Member 3: production, analytics, reports
const G3='Intelligence',MAKE=['Production lead'],STAGES=['Planned','Wound Sleeve','Bearing-Fitted Sleeve','Handle Assembly'];
register('demand',G3,'Demand',[['product','Product'],['qty','Quantity','number'],['due','Needed by','date']],MAKE);
DB.orders=[];
function addMO(){ask('Production order',[['product','Product'],['qty','Quantity','number']],v=>{DB.orders.push({no:'MO-'+(DB.orders.length+1),product:v.product,qty:+v.qty,stage:0});log('Created production order')})}
function advance(n){DB.orders[n].stage++;log(DB.orders[n].no+' reached '+STAGES[DB.orders[n].stage]);persist();draw()}
page('orders',G3,'Production orders',()=>`<div class="bar">${btn('New order','addMO()')}${btn('Consume material',"stockForm('Stock out')")}${btn('Record output',"stockForm('Stock in')")}</div>${grid('mo',['Order','Product','Quantity','Stage','Next step'],DB.orders.map((o,n)=>[o.no,esc(o.product),o.qty,STAGES[o.stage],o.stage<3?btn('Complete '+STAGES[o.stage+1],`advance(${n})`):'Done']))}`,MAKE);
page('forecast',G3,'Forecast and reorder',()=>{const out={};DB.ledger.filter(t=>t.qty<0).forEach(t=>out[t.code]=(out[t.code]||0)-t.qty);return `<h2>Recorded consumption</h2>${Object.keys(out).length?bars(Object.entries(out).map(([k,v])=>[esc(k),v])):'<p>Forecasting needs consumption history. Record stock out to start.</p>'}<h2>Reorder suggestions</h2>${grid('re',['Item','Balance','Suggested quantity'],DB.items.filter(i=>bal(i)<i.min).map(i=>[esc(i.code),bal(i),i.min*2-bal(i)]))}`});
function csv(){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([['Code,Category,Balance',...DB.items.map(i=>`"${i.code.replace(/"/g,'""')}",${SEC[i.sec]},${bal(i)}`)].join('\n')]));a.download='stock.csv';a.click()}
function count(){ask('Physical count',[['code','Item',DB.items.map(i=>i.code)],['qty','Counted quantity','number']],v=>{const d=+v.qty-bal(find(v.code));log(`Count ${v.code}: difference ${d}`)})}
page('reports',G3,'Reports and reconciliation',()=>`<div class="bar">${btn('Download stock report','csv()')}${btn('Enter physical count','count()')}</div><p>Count differences are logged for review and do not change stock.</p>`);
page('audit',G3,'Audit history',()=>grid('aud',['Time','User','Action'],DB.audit));
