import { CAPTURE_GAP, distance, requireThat } from './domain.js';

const maxTracePoints=80;
const maxTraceDistance=300;

export function roadMatcherUrl(value){
  if(!value)return null;
  const url=new URL(value);
  if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.search||url.hash)throw new Error('RELAY_OSRM_URL must be an HTTP(S) OSRM base URL.');
  if(!url.pathname.endsWith('/'))url.pathname+='/';
  return url;
}
function traceBatches(points){
  const batches=[];
  let batch=[];
  const flush=()=>{if(batch.length>1)batches.push(batch);batch=[]};
  for(const point of points){
    const last=batch.at(-1);
    if(last){
      const elapsed=point.at-last.at;
      if(last.segment!==point.segment||elapsed<1000||elapsed>CAPTURE_GAP||distance(last,point)>maxTraceDistance)flush();
      else if(batch.length===maxTracePoints){flush();batch=[last]}
    }
    batch.push(point);
  }
  flush();
  return batches;
}
function verifiedGeometry(response,points){
  if(response.code!=='Ok'||response.matchings?.length!==1||response.tracepoints?.length!==points.length||
    response.tracepoints.some(point=>point?.matchings_index!==0))return null;
  const match=response.matchings[0],coordinates=match.geometry?.coordinates;
  const raw=points.slice(1).reduce((sum,point,index)=>sum+distance(points[index],point),0);
  if(!Number.isFinite(match.confidence)||match.confidence<0.75||!Number.isFinite(match.distance)||match.distance<0||
    match.distance>raw*2+150||match.distance+150<distance(points[0],points.at(-1))||
    !Array.isArray(coordinates)||coordinates.length<2||
    !coordinates.every(pair=>Array.isArray(pair)&&Number.isFinite(pair[0])&&Math.abs(pair[0])<=180&&Number.isFinite(pair[1])&&Math.abs(pair[1])<=90))return null;
  const shape=coordinates.map(([lon,lat])=>({lat,lon}));
  if(distance(shape[0],points[0])>Math.max(45,points[0].accuracy*2)||
    distance(shape.at(-1),points.at(-1))>Math.max(45,points.at(-1).accuracy*2))return null;
  return {shape,metres:match.distance};
}
export async function matchTripToRoads(trip,base,fetcher=fetch,now=Date.now()){
  requireThat(base,'Road matching is unavailable on this server.',503);
  requireThat(trip?.endedAt&&trip.points.length>=2,'Finish the delivery before matching its recorded route.',409);
  const batches=traceBatches(trip.points);
  const signal=AbortSignal.timeout(20_000);
  const results=[];
  async function match(points){
    if(points.every(point=>distance(points[0],point)<=8))return {shape:[],metres:0};
    const coordinates=points.map(point=>point.lon.toFixed(6)+','+point.lat.toFixed(6)).join(';');
    const url=new URL('match/v1/driving/'+coordinates,base);
    url.search=new URLSearchParams({geometries:'geojson',overview:'full',gaps:'split',tidy:'false',
      timestamps:points.map(point=>Math.floor(point.at/1000)).join(';'),
      radiuses:points.map(point=>Math.max(5,Math.min(40,Math.round(point.accuracy/2)))).join(';')});
    const response=await fetcher(url,{signal,redirect:'error'});
    const result=await response.json();
    if(!response.ok&&result.code!=='NoMatch'&&result.code!=='NoSegment')throw new Error('Road matcher unavailable');
    return verifiedGeometry(result,points);
  }
  try{
    for(let i=0;i<batches.length;i+=4)results.push(...await Promise.all(batches.slice(i,i+4).map(match)));
  }catch{requireThat(false,'Road matching could not finish. Try again later.',502)}
  const matchedLegs=results.reduce((sum,result,index)=>sum+(result?batches[index].length-1:0),0);
  const metres=results.reduce((sum,result)=>sum+(result?.metres||0),0);
  const shape=results.flatMap((result,index)=>(result?.shape||[]).map(point=>({...point,segment:index})));
  return {shape,metres:matchedLegs?metres:null,matchedLegs,pointCount:trip.points.length,
    complete:matchedLegs===trip.points.length-1&&!trip.coverageIncomplete&&!trip.gaps,at:now};
}

export function routeEvidence(job,matchingAvailable=false){
  const trip=job.trip;
  const points=(trip?.points||[]).map(({lat,lon,accuracy,at,receivedAt,capturedAt,segment,speedMps})=>
    ({lat,lon,accuracy,at,receivedAt,capturedAt,segment,speedMps:speedMps??null}));
  const road=trip?.roadMatch||null;
  return {points,road,endedAt:trip?.endedAt||null,gapMs:CAPTURE_GAP,coverageIncomplete:Boolean(trip?.coverageIncomplete||trip?.gaps),
    sample:Boolean(trip?.sample),matchingAvailable};
}
