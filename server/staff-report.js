const reportEscape=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const reportDate=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/London',dateStyle:'medium',timeStyle:'short'});
const reportMoney=new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'});
const reportWhen=at=>Number.isFinite(at)?reportDate.format(at):'—';
const reportAmount=pence=>pence==null?'Needs review':reportMoney.format(pence/100);
const reportHours=ms=>{
  const minutes=Math.floor(ms/60000),seconds=Math.floor(ms/1000)%60;
  return Math.floor(minutes/60)+'h '+(minutes%60)+'m'+(seconds&&minutes<1?' '+seconds+'s':'');
};
function reportRate(rate){
  if(!rate)return 'Rate needed';
  return rate.kind==='hourly'?reportAmount(rate.hourlyPence)+'/hour':
    reportAmount(rate.basePence)+' up to '+rate.firstMiles+' mi, then '+reportAmount(rate.extraPence)+'/mi';
}
function reportTable(headers,rows,empty='No records.'){
  if(!rows.length)return '<p class="muted">'+reportEscape(empty)+'</p>';
  return '<div class="table"><table><thead><tr>'+headers.map(header=>'<th scope="col">'+reportEscape(header)+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(cell=>'<td>'+reportEscape(cell)+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>';
}
function reportMessages(messages){
  return messages.map(message=>'<figure><figcaption><strong>'+reportEscape(message.by||message.name)+'</strong><time datetime="'+new Date(message.at).toISOString()+'">'+reportWhen(message.at)+'</time></figcaption><blockquote>'+reportEscape(message.text)+'</blockquote></figure>').join('')||'<p>No messages recorded.</p>';
}
export function* staffReport(report,photoFiles){
  const {account,pay}=report;
  const driver=account.role==='driver';
  const summary=driver?[
    [pay.deliveryMiles.toFixed(2)+' mi','Recorded delivery miles'],[reportAmount(pay.grossPence),'Estimated delivery pay before tax'],
    [pay.deliveries.length,'Completed deliveries'],[pay.pending,'Deliveries needing pay review']
  ]:[
    [reportHours(pay.recordedMs),'Closed recorded and verified hours'],[pay.days.length,'Dates with closed hours'],
    [reportAmount(pay.grossPence),'Priced work before tax'],[pay.pending,'Pay lines needing review']
  ];
  const rates=driver?pay.rates.filter(rate=>rate.kind==='mileage'):pay.rates;
  yield `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><title>${reportEscape(account.name)} · Relay Dispatch staff report</title><style>
*{box-sizing:border-box}html{color:#162c3a;background:#f0f5f7;font:16px/1.5 system-ui,sans-serif}body{max-width:1080px;margin:auto;padding:22px}h1,h2,h3,p{margin:0}h1{font-size:clamp(2rem,5vw,3.2rem);line-height:1.15}h2{margin-bottom:12px}h3{margin:15px 0 6px}a{color:#145b69}header{background:#153844;color:#fff;border-radius:14px;padding:26px}header strong{display:block;margin-bottom:8px;color:#bfe9e3}header p{margin-top:8px}nav{display:flex;gap:12px;flex-wrap:wrap;margin:14px 0}nav a{padding:8px 0}.summary{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:9px}.summary div,section{background:#fff;border:1px solid #d3dfe4;border-radius:12px;padding:16px;margin-bottom:12px}.summary strong{display:block;font-size:1.4rem}.muted{color:#516877}.table{overflow:auto;margin:8px 0 12px}table{border-collapse:collapse;width:100%;text-align:left}td,th{border-bottom:1px solid #dbe5e9;padding:8px;vertical-align:top}th{background:#e8f1f3}td{white-space:pre-wrap;overflow-wrap:anywhere}figure{margin:8px 0;padding:8px 12px;border-left:3px solid #37777a;background:#f1f6f7;break-inside:avoid}figcaption{display:flex;flex-wrap:wrap;gap:5px 14px}time{color:#415d6b}blockquote{margin:4px 0 0;white-space:pre-wrap;overflow-wrap:anywhere}details{margin:7px 0;padding:8px 0;border-bottom:1px solid #dbe5e9}summary{cursor:pointer;font-weight:650}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:.82rem}.photo{width:100%;max-width:420px;max-height:280px;object-fit:contain;display:block}.notice{margin-bottom:8px}@media print{html{background:#fff;color:#000}body{max-width:none;padding:0}header{color:#000;background:none;border:1px solid #999}header strong{color:#000}nav{display:none}section{border-color:#ccc}td,th{padding:5px}}@media(max-width:540px){body{padding:10px}section{padding:11px}}
</style></head><body><header><strong>Relay Dispatch · Staff report</strong><h1>${reportEscape(account.name)}</h1><p>${reportEscape(account.role)} · ${reportEscape(account.username)} · ${account.accessEnabled?'Account active':'Access disabled'}</p><p>Generated ${reportWhen(Date.parse(report.exportedAt))} · UK time</p></header>
<nav aria-label="Report sections"><a href="#pay">${driver?'Delivery pay':'Pay'}</a><a href="#hours">${driver?'Shift records':'Hours'}</a><a href="#messages">Messages</a><a href="#jobs">Jobs and activity</a><a href="#photos">Photos</a></nav>
<div class="summary">${summary.map(([value,label])=>'<div><strong>'+reportEscape(value)+'</strong>'+reportEscape(label)+'</div>').join('')}</div>`;
  const shifts='<section id="hours"><h2>'+(driver?'Shift records':'Hours worked')+'</h2><p class="muted">'+
    (driver?'These records show attendance. Delivery miles determine pay. ':'')+
    'Closed clock records and verified entries are grouped by UK date. Open shifts are listed separately from the totals.</p><h3>Daily summary</h3>'+
    reportTable(['Date','Recorded hours','Of which verified'],pay.days.map(day=>[day.day,reportHours(day.duration),reportHours(day.verified)]))+
    '<h3>Shift records</h3>'+reportTable(['Reference','Clocked on','Clocked off','Duration','Source'],pay.shifts.map(shift=>[shift.id,reportWhen(shift.inAt),shift.outAt?reportWhen(shift.outAt):'Open',shift.outAt?reportHours(shift.recordedMs):'—',shift.reason?'Verified by '+shift.by+' · '+shift.reason:'Clock record']))+'</section>';
  if(!driver)yield shifts;
  yield '<section id="pay"><h2>'+(driver?'Delivery pay estimate':'Pay estimate')+'</h2><p class="muted notice">Amounts are before tax. Lines without complete evidence or rates are marked for review. Proposed adjustments are listed separately.</p>'+
    (driver?'':'<h3>Hourly lines</h3>'+reportTable(['Date','Shift','Hours','Rate','Amount'],pay.hourly.map(line=>[line.day,line.shiftId,reportHours(line.duration),reportRate(line.rate),reportAmount(line.pence)])))+
    '<h3>Deliveries</h3>'+reportTable(['Date','Job','Mileage evidence','Miles','Extra miles','Rate','Amount'],pay.deliveries.map(line=>[line.day||'Date needed',line.id+' · '+line.car,line.source+(line.reason?' · '+line.reason:''),line.miles?.toFixed(2)||'—',line.extraMiles?.toFixed(2)||'—',reportRate(line.rate),reportAmount(line.pence)]))+
    '<h3>Rate history</h3>'+reportTable(['Effective date','Rate','Set by','Recorded'],rates.map(rate=>[rate.from,reportRate(rate),rate.by,reportWhen(rate.at)]))+
    '<h3>Proposed adjustments</h3>'+reportTable(['Date','Amount','Reason','Authority','Exception','Status','Recorded by'],pay.adjustments.map(item=>[item.day,reportAmount(item.pence),item.reason,item.basis,item.flag,item.withdrawal?'Withdrawn · '+item.withdrawal.reason:'Proposed',item.by]))+'</section>';
  if(driver)yield shifts;
  yield '<section id="messages"><h2>Message transcripts</h2><h3>Support conversations</h3>';
  for(const thread of report.supportThreads)yield '<h3>'+reportEscape([thread.jobId,thread.vehicle].filter(Boolean).join(' · '))+'</h3>'+reportMessages(thread.messages);
  if(!report.supportThreads.length)yield '<p>No support conversations recorded.</p>';
  yield '<h3>Review conversations</h3>';
  for(const discussion of report.reviewDiscussions)yield '<h3>'+reportEscape(discussion.jobId||discussion.id)+'</h3>'+reportMessages(discussion.messages)+
    reportTable(['Decision','Reason','Recorded by','Date'],discussion.decisions.map(item=>[item.outcome,item.note,item.by,reportWhen(item.at)]),'');
  if(!report.reviewDiscussions.length)yield '<p>No review conversations recorded.</p>';
  yield '</section><section id="jobs"><h2>Jobs and activity</h2><h3>Delivery records</h3>'+
    reportTable(['Job','Vehicle','Status','Collection','Delivery','Client'],report.jobs.map(job=>[job.id,job.vehicle+' · '+job.registration,job.jobStatus,job.collectionAddress||job.collectionTown,job.deliveryAddress||job.deliveryTown,job.client]))+
    '<h3>Work record exceptions</h3>'+reportTable(['Date','Job','Exception','Review'],report.workFlags.map(flag=>[reportWhen(flag.at),flag.jobId,flag.kind,flag.review?.note||'Open']))+
    '<h3>Account activity</h3>'+reportTable(['Date','Activity','Person','Reference','Details'],report.activity.map(item=>[reportWhen(item.at),item.event,item.user,item.subject,item.detail?JSON.stringify(item.detail):'']))+
    '<details><summary>Complete structured records</summary><pre>'+reportEscape(JSON.stringify(report,null,2))+'</pre></details></section>';
  yield '<section id="photos"><h2>Handover photos</h2>';
  let count=0;
  for(const image of photoFiles){
    if(!/^image\/(jpeg|png|webp)$/.test(image.type)||!/^[-+/0-9A-Za-z]+={0,2}$/.test(image.base64))continue;
    const photo=report.photos.find(item=>item.id===image.id),caption=[image.jobId,photo?.stage,reportWhen(photo?.at)].filter(Boolean).join(' · ');
    yield '<figure><figcaption>'+reportEscape(caption)+'</figcaption><img class="photo" loading="lazy" alt="'+reportEscape(caption)+'" src="data:'+image.type+';base64,'+image.base64+'"></figure>';
    count++;
  }
  if(!count)yield '<p>No attributable handover photos recorded.</p>';
  yield '</section></body></html>';
}
