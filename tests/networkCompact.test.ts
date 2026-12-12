import {it,expect} from 'vitest';
import {RoomService} from '../server/rooms';
import {SnapshotPublisher,type Publication} from '../server/publication';
import {SnapshotAssembly} from '../src/network/snapshotAssembly';
import {applySnapshotDelta,snapshotDelta} from '../src/network/snapshotDelta';
import {PROTOCOL_VERSION,RULES_VERSION} from '../src/network/protocol';
import {startPreparedMatch} from './helpers/networkArena';
import {InputTiming} from '../src/network/inputTiming';
import {RemotePieceInterpolation} from '../src/rendering/activePieceInterpolation';
import {MatchEngine} from '../src/simulation/match';
import {humanPair} from './fixtures';

it('reconstructs coalesced eight-seat publications against each receiver’s base, and resets at pause',async()=>{
  let now=0;
  const service=new RoomService(()=>now);
  const credentials=[await service.create('Room','Host')];
  for(let i=1;i<8;i++)credentials.push(await service.join(credentials[0]!.roomId,'Guest '+i));
  const links=credentials.map(c=>service.connect(c,PROTOCOL_VERSION,RULES_VERSION));
  const {room,seat,epoch}=links[0]!;
  for(const l of links)service.command(room,l.seat,l.epoch,{type:'ack',visible:true,revision:room.revision});
  for(const l of links)service.command(room,l.seat,l.epoch,{type:'ready',ready:true});
  startPreparedMatch(service,room,seat,epoch);
  for(let i=0;i<260;i++){now+=1000/60;service.advance();}
  const publisher=new SnapshotPublisher(),a=new SnapshotAssembly(),b=new SnapshotAssembly();
  function receive(assembly:SnapshotAssembly,pub:Publication) {
    expect(assembly.accept(JSON.parse(publisher.manifest(pub,seat,true)))).toBeNull();
    let result=null;
    for(const frame of pub.frames)result=assembly.accept(JSON.parse(frame));
    expect(result).toEqual(service.snapshot(room,seat));
    return result!;
  }
  const first=publisher.prepare(service,room,true);
  expect(first.base).toBeDefined();
  const original=receive(a,first);receive(b,first);
  const saved=structuredClone(original);
  now+=55;service.advance();
  const second=publisher.relativeTo(publisher.prepare(service,room,true),first.base);
  expect(second.wireBytes).toBeLessThan(first.wireBytes/3);
  receive(a,second);
  now+=55;service.advance();
  const third=publisher.prepare(service,room,true);
  const fast=publisher.relativeTo(third,second.base);
  const slow=publisher.relativeTo(third,first.base);
  expect(fast.baseId).toBe(second.snapshotId);
  expect(slow.baseId).toBe(first.snapshotId);
  expect(()=>receive(b,fast)).toThrow('Snapshot base mismatch');
  receive(b,slow);receive(a,fast);
  expect(original).toEqual(saved);
  service.command(room,seat,epoch,{type:'pause'});
  const paused=publisher.relativeTo(publisher.prepare(service,room,true),third.base);
  expect(paused.baseId).toBeUndefined();receive(a,paused);
  expect(publisher.prepare(service,room).base).toBeUndefined();
});

it('edits nested grid cells without sharing changed branches or inventing object fields',()=>{
  const base={rows:[[null,1],[2,3]],active:{x:1},events:[]};
  const next={rows:[[null,4],[2,3]],active:null,events:[{n:1}]};
  const patch=JSON.parse(JSON.stringify(snapshotDelta(base,next)));
  expect(applySnapshotDelta(base,patch)).toEqual(next);
  expect(base.rows[0]![1]).toBe(1);
  expect(()=>applySnapshotDelta(base,{rows:{length:[1]}})).toThrow();
  expect(()=>applySnapshotDelta(base,{missing:[42]})).toThrow();
});

it('schedules from a bounded RTT history and keeps time through irregular snapshot arrivals',()=>{
  const clock=new InputTiming();
  for(let i=0;i<6;i++)clock.observe(150);
  expect(clock.observe(900)).toBeLessThanOrEqual(12);
  for(let i=0;i<8;i++)clock.observe(420);
  expect(clock.observe(420)).toBeGreaterThan(25);
  for(let i=0;i<8;i++)clock.observe(2000);
  expect(clock.observe(2000)).toBe(56);
  clock.synchronize(30,0,true);clock.synchronize(33,100,false);
  expect(clock.target(100,10)).toBe(45);
  clock.synchronize(90,200,true);expect(clock.target(200,10)).toBe(100);
});

it('starts remote travel immediately, preserves it on duplicate frames and cancels across discontinuities',()=>{
  const p=new MatchEngine(humanPair(),62).state.participants[1]!;
  const track=new RemotePieceInterpolation();
  const piece=p.board.active!,x=piece.x;
  track.sample(p,0);piece.x++;
  expect(track.sample(p,10)!.x).toBeCloseTo(x+1/3);
  expect(track.sample(p,26)!.x).toBeGreaterThan(x+0.5);
  expect(track.sample(p,45)!.x).toBe(x+1);
  piece.x++;piece.rotation=1;
  expect(track.sample(p,48)).toBe(piece);
  piece.x--;p.board.spawnSerial++;
  expect(track.sample(p,55)).toBe(piece);
  piece.x-=2;expect(track.sample(p,60)).toBe(piece);
  piece.x++;track.reset();expect(track.sample(p,62)).toBe(piece);
});

it('adds bounded per-seat slack on late acknowledgements and sheds it after timely input',()=>{
  const clock=new InputTiming();
  const base=clock.observe(150);
  clock.acknowledge(2,true);
  clock.acknowledge(0,true);
  expect(clock.lead).toBe(base+1);
  clock.acknowledge(31,false);
  expect(clock.lead).toBe(base+1);
  clock.acknowledge(1,false);
  expect(clock.lead).toBe(base);
  for(let i=0;i<20;i++)clock.acknowledge(1,true);
  expect(clock.lead).toBe(base+4);
  expect(clock.observe(150)).toBe(base+4);
  expect(new InputTiming().observe(150)).toBe(base);
});
