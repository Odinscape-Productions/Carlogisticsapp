import { editJob, logEvent, office, requireThat, text } from './domain.js';

const bookingToken=/^[a-f0-9-]{36}$/i;
const bookingFields={name:100,email:160,car:120,plate:24,from:100,collectionAddress:500,to:100,deliveryAddress:500,workDate:10,notes:500};
const bookingDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/London',dateStyle:'short'});

export function submitBooking(state,input,makeToken,now){
  const fields=Object.fromEntries(Object.entries(bookingFields).map(([key,max])=>[key,text(input[key],max)]));
  requireThat(fields.name&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email),'Enter a name and valid email address.');
  requireThat(fields.car&&fields.from&&fields.to&&fields.collectionAddress&&fields.deliveryAddress,'Enter the vehicle and both addresses.');
  if(fields.workDate){
    const value=Date.parse(fields.workDate);
    requireThat(/^\d{4}-\d{2}-\d{2}$/.test(fields.workDate)&&Number.isFinite(value)&&new Date(value).toISOString().slice(0,10)===fields.workDate&&fields.workDate>=bookingDate.format(now),'Choose a valid preferred date from today onwards.');
  }
  requireThat(['quote','booking'].includes(input.kind),'Choose a quote or booking request.');
  state.nextBooking??=1;
  const request={...fields,id:'RQ-'+String(state.nextBooking++).padStart(4,'0'),token:makeToken(),kind:input.kind,status:'new',createdAt:now};
  (state.bookingRequests??=[]).unshift(request);
  return {token:request.token,...publicBooking(request)};
}
function publicBooking(request){
  const {id,kind,status,quote,jobId,scheduledDate}=request;
  return {id,kind,status,quote,jobId,scheduledDate};
}
export function trackBooking(state,input){
  const request=bookingToken.test(input.token??'')&&(state.bookingRequests||[]).find(item=>item.token===input.token);
  requireThat(request,'Booking request unavailable.',404);
  if(input.action==='accept'){
    requireThat(request.status==='quoted'&&request.quote?.pence===input.pence&&request.quote.at===input.at,'The quote changed. Reopen the latest quote before accepting.',409);
    request.status='accepted';
  }
  return publicBooking(request);
}
export function bookingList(state,actor){
  return office(actor)?(state.bookingRequests||[]).map(({token,...request})=>request):[];
}
export function bookingStaffAction(state,actor,input,now){
  requireThat(office(actor),'Office access required.',403);
  const request=(state.bookingRequests||[]).find(item=>item.id===input.booking);
  requireThat(request,'Booking request unavailable.',404);
  requireThat(!['scheduled','closed'].includes(request.status),'This request has already been handled.',409);
  if(input.action==='booking-quote'){
    requireThat(['new','quoted'].includes(request.status),'This quote has already been accepted.',409);
    const amount=text(input.amount,10);
    requireThat(/^\d{1,5}(\.\d{1,2})?$/.test(amount)&&Number(amount)>0,'Enter a valid quote amount greater than zero.');
    request.quote={pence:Math.round(Number(amount)*100),note:text(input.note,500),at:now};
    request.status='quoted';
    logEvent(state,actor,'Issued customer quote',request.id,now);
  }else{
    requireThat(input.action==='job'&&!input.id&&request.status==='accepted','An accepted quote is required before scheduling.',409);
    requireThat(input.workDate,'Choose a scheduled date for the booking.');
    const notification=editJob(state,actor,input,now);
    const job=state.jobs.at(-1);
    request.jobId=job.id;
    request.scheduledDate=job.workDate;
    request.status='scheduled';
    logEvent(state,actor,'Scheduled customer booking',job.id,now,{detail:{reference:request.id}});
    return notification;
  }
}
