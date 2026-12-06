const bookingForm=document.querySelector('#booking-form');
const feedback=document.querySelector('#booking-feedback');
const resultPanel=document.querySelector('#booking-result');
const acceptButton=document.querySelector('#booking-accept');
const refreshButton=document.querySelector('#booking-refresh');
let receipt=new URLSearchParams(location.hash.slice(1)).get('request')||'',latestQuote=null;
const currency=new Intl.NumberFormat('en-GB',{style:'currency',currency:'GBP'});
const statusCopy={
  new:'Dispatch has received your request.',
  quoted:'Your quote is ready. Accept it to ask dispatch to schedule the delivery.',
  accepted:'Quote accepted. Dispatch will confirm the booking here.',
  scheduled:'Your vehicle delivery is booked.',
  closed:'Dispatch has closed this request.'
};

async function customerApi(input){
  if(globalThis.relayPreview)return globalThis.relayPreview('/api/booking-request',input);
  const response=await fetch('/api/booking-request',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(input)});
  const output=await response.json();
  if(!response.ok)throw new Error(output.error||'Could not reach dispatch. Try again.');
  return output;
}
function showBooking(result){
  latestQuote=result.status==='quoted'?result.quote:null;
  bookingForm.hidden=true;
  resultPanel.hidden=false;
  document.querySelector('#booking-reference').textContent='Request '+result.id;
  document.querySelector('#booking-status').textContent=statusCopy[result.status]+(result.scheduledDate?' Collection '+result.scheduledDate+' · '+result.jobId+'.':'');
  const price=document.querySelector('#booking-quote'),note=document.querySelector('#booking-note');
  price.hidden=!result.quote;
  price.textContent=result.quote?'Quoted price '+currency.format(result.quote.pence/100):'';
  note.hidden=!result.quote?.note;
  note.textContent=result.quote?.note||'';
  acceptButton.hidden=!latestQuote;
}
async function loadBooking(button,input,onSuccess=showBooking){
  feedback.textContent='';button.disabled=true;
  try{onSuccess(await customerApi(input))}
  catch(error){feedback.textContent=error.message}
  finally{button.disabled=false}
}
bookingForm.addEventListener('submit',event=>{
  event.preventDefault();
  loadBooking(bookingForm.querySelector('[type="submit"]'),{action:'create',...Object.fromEntries(new FormData(bookingForm))},result=>{
    receipt=result.token;
    history.replaceState(null,'','#request='+encodeURIComponent(receipt));
    showBooking(result);
    document.querySelector('#booking-reference').setAttribute('tabindex','-1');
    document.querySelector('#booking-reference').focus();
  });
});
refreshButton.addEventListener('click',()=>loadBooking(refreshButton,{action:'status',token:receipt}));
acceptButton.addEventListener('click',()=>{
  if(latestQuote)loadBooking(acceptButton,{action:'accept',token:receipt,pence:latestQuote.pence,at:latestQuote.at});
});
document.querySelector('#booking-copy').addEventListener('click',async()=>{
  try{await navigator.clipboard.writeText(location.href);feedback.textContent='Status link copied.'}
  catch{feedback.textContent='Copy the address from your browser to keep the status link.'}
});
const sample=document.querySelector('#booking-sample');
if(globalThis.relayPreview){
  sample.hidden=false;
  document.querySelector('.customer-preview').hidden=false;
  sample.addEventListener('click',()=>{
    for(const [key,value] of Object.entries({car:'Ford Puma',plate:'TRN-912',from:'Doncaster',collectionAddress:'Doncaster station, Station Court, DN1 1PE',
      to:'Sheffield',deliveryAddress:'Sheffield station, Sheaf Street, S1 2BP',name:'Alex Rowan',email:'alex@example.test'}))bookingForm.elements[key].value=value;
  });
}
if(receipt)loadBooking(refreshButton,{action:'status',token:receipt});
