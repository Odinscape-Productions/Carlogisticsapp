import assert from 'node:assert/strict';
import { test } from 'node:test';
import { matchTripToRoads, roadMatcherUrl, routeEvidence } from './routes.js';

const service=roadMatcherUrl('https://routing.example.test/osrm');
const start=1_800_000_000_000;
const fix=(second,lon,segment=0,speedMps=10)=>({at:start+second*1000,lat:53.5,lon,segment,accuracy:10,speedMps});
const trip=(points,fields={})=>({points,endedAt:start+60_000,...fields});

function roadReply(url,{confidence=.95,split=false}={}){
  assert.match(url.pathname,/^\/osrm\/match\/v1\/driving\//);
  assert.equal(url.searchParams.get('gaps'),'split');
  const coordinates=url.pathname.split('/').at(-1).split(';').map(pair=>pair.split(',').map(Number));
  const [lon,lat]=coordinates[0];
  return new Response(JSON.stringify({code:'Ok',tracepoints:coordinates.map((_,index)=>({matchings_index:split&&index>0?1:0})),
    matchings:[{confidence,distance:91,geometry:{coordinates:[coordinates[0],[lon+.0003,lat+.0001],coordinates.at(-1)]}}]}));
}

test('road matching keeps provider geometry and mileage separate from timed device fixes',async()=>{
  const input=trip([fix(3,-1.2,0,0),fix(10,-1.199),fix(15,-1.1988,0,null)]);
  const raw=structuredClone(input.points);
  const road=await matchTripToRoads(input,service,url=>roadReply(url));
  assert.equal(road.complete,true);
  assert.equal(road.metres,91);
  assert.equal(road.shape[1].lat,53.5001);
  assert.deepEqual(input.points,raw);
  const evidence=routeEvidence({trip:{...input,roadMatch:road}},true);
  assert.equal(evidence.points[0].speedMps,0);
  assert.equal(evidence.points[2].speedMps,null);
  assert.equal(evidence.road,road);
});

test('road matching omits missing, uncertain and split connections from mileage',async()=>{
  const input=trip([fix(2,-1.2),fix(10,-1.199),fix(40,-1.18,1),fix(46,-1.179,1)],{gaps:1});
  const batches=[];
  const partial=await matchTripToRoads(input,service,url=>{
    batches.push(url.searchParams.get('timestamps').split(';').length);
    return roadReply(url,{confidence:batches.length===1?.96:.3});
  });
  assert.deepEqual(batches,[2,2]);
  assert.equal(partial.complete,false);
  assert.equal(partial.metres,91);
  assert.equal(partial.matchedLegs,1);
  const rejected=await matchTripToRoads(input,service,url=>roadReply(url,{split:true}));
  assert.equal(rejected.metres,null);
  assert.deepEqual(rejected.shape,[]);
});
