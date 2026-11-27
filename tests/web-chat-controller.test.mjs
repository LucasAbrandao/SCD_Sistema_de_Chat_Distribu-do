import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
const code=ts.transpileModule(readFileSync('apps/web/src/chat/controller.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.ES2022,target:ts.ScriptTarget.ES2022}}).outputText;
const {createChat}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));
globalThis.window=new EventTarget(); globalThis.document=new EventTarget();
const tick=()=>new Promise(r=>setTimeout(r,0));
const user={id:'me',username:'me'};
const msg=(position,id='m'+position)=>({id,conversationId:'c',senderId:'other',clientMessageId:'x'+id,content:id,position:String(position),createdAt:new Date().toISOString()});
test('HTTP cursor remains independent of higher event; pages merge without duplicates and use bigint order',async()=>{
 let state,listener,release; const seen=[]; const gate=new Promise(r=>release=r);
 const session={subscribe:f=>(listener=f,()=>{}),send:()=>false,http:async url=>{if(url.includes('/messages')){seen.push(url);if(seen.length===1){await gate;return {items:[msg(1),msg(2)],nextCursor:'2'};}if(seen.length===2)return {items:[msg(3),msg('9007199254740993')],nextCursor:null};return {items:[],nextCursor:null};}return {items:[],nextCursor:null};}};
 const c=createChat(session,user,s=>state=s);c.select('c');await tick();listener('message',msg('9007199254740993'));release();await tick();await tick();
 assert.match(seen[0],/after=0/);assert.match(seen[1],/after=2/);assert.deepEqual(state.messages.map(m=>m.position),['1','2','3','9007199254740993']);c.dispose();
});
test('retry retains payload and a late error cannot regress a persisted attempt',async()=>{
 let state,listener;const sent=[],acks=[];
 const session={subscribe:f=>(listener=f,()=>{}),http:async()=>({items:[],nextCursor:null}),send:(input,ack)=>(sent.push(input),acks.push(ack),true)};
 const c=createChat(session,user,s=>state=s);c.select('c');await tick();assert.equal(c.send('texto'),true);listener('disconnect');c.retry(sent[0].clientMessageId);assert.deepEqual(sent[0],sent[1]);
 const persisted={...msg(1),senderId:'me',clientMessageId:sent[0].clientMessageId,content:'texto'};listener('message',persisted);acks[0]({ok:false,error:{message:'tardio'}});assert.equal(state.attempts[0].state,'persisted');assert.equal(state.messages.length,1);c.dispose();
});
test('old history cannot replace a new selection',async()=>{
 let state,release;const gate=new Promise(r=>release=r);
 const session={subscribe:()=>()=>{},send:()=>false,http:async url=>{if(url.includes('/c/messages')){await gate;return {items:[msg(1)],nextCursor:null};}if(url.includes('/d/messages'))return {items:[{...msg(1,'new'),conversationId:'d'}],nextCursor:null};return {items:[],nextCursor:null};}};
 const c=createChat(session,user,s=>state=s);c.select('c');await tick();c.select('d');release();await tick();await tick();assert.equal(state.selected,'d');assert.deepEqual(state.messages.map(m=>m.id),['new']);c.dispose();
});
test('search exposes loading and empty, and obsolete creation cannot select or report error',async()=>{
 let state,releaseSearch,releaseCreate;const searchGate=new Promise(r=>releaseSearch=r);const createGate=new Promise((_,reject)=>releaseCreate=reject);
 const session={subscribe:()=>()=>{},send:()=>false,http:async (url,init)=>{if(init?.method==='POST')return createGate;if(url.includes('q=first')){await searchGate;return {items:[],nextCursor:null};}return {items:[],nextCursor:null};}};
 const c=createChat(session,user,s=>state=s);const pending=c.search('first');assert.equal(state.searchLoading,true);releaseSearch();await pending;assert.equal(state.searchLoading,false);assert.equal(state.searched,true);assert.deepEqual(state.results,[]);
 const creation=c.create({id:'other',username:'other'});await c.search('new');releaseCreate(new Error('late'));await creation;assert.equal(state.searchError,'');assert.equal(state.selected,null);c.dispose();
});
test('dispose aborts ongoing list and name requests',async()=>{
 let signals=[];const session={subscribe:()=>()=>{},send:()=>false,http:async (url,init)=>{signals.push(init?.signal);if(url.includes('/conversations'))return {items:[],nextCursor:null};return new Promise(()=>{});}};
 const c=createChat(session,user,()=>{});await tick();c.dispose();assert.ok(signals.length>=2);assert.ok(signals.every(signal=>signal?.aborted));
});
test('list refresh starts from zero and finds a new UUID before the old cursor',async()=>{
 let state, scans=0;const cursors=[]; const conversation=id=>({id,type:'private',participantIds:[],name:null,createdAt:''});
 const first='10000000-0000-4000-8000-000000000001', last='f0000000-0000-4000-8000-000000000001', added='00000000-0000-4000-8000-000000000001';
 const session={subscribe:()=>()=>{},send:()=>false,http:async url=>{if(url.startsWith('/api/chat/conversations?')){cursors.push(url);if(!url.includes('after=')){scans++;return {items:scans===1?[conversation(first)]:[conversation(added),conversation(first)],nextCursor:first};}return {items:[conversation(last)],nextCursor:null};}return {items:[],nextCursor:null};}};
 const c=createChat(session,user,s=>state=s);await tick();c.sync();await tick();assert.equal(cursors.filter(url=>!url.includes('after=')).length,2);assert.deepEqual(state.conversations.map(x=>x.id),[added,first,last]);c.dispose();
});
test('late search cannot overwrite a newer query',async()=>{
 let state,release;const gate=new Promise(r=>release=r);
 const session={subscribe:()=>()=>{},send:()=>false,http:async url=>{if(url.includes('q=old')){await gate;return {items:[{id:'old',username:'old'}],nextCursor:null};}if(url.includes('q=new'))return {items:[{id:'new',username:'new'}],nextCursor:null};return {items:[],nextCursor:null};}};
 const c=createChat(session,user,s=>state=s);const old=c.search('old');await c.search('new');release();await old;assert.equal(state.search,'new');assert.deepEqual(state.results.map(x=>x.username),['new']);c.dispose();
});
test('most recent creation wins regardless of response order and ignores older errors',async()=>{
 for (const order of ['older-first','newer-first','older-error']) {
  let state;const pending=[];
  const session={subscribe:()=>()=>{},send:()=>false,http:async (url,init)=>{if(init?.method==='POST')return new Promise((resolve,reject)=>pending.push({resolve,reject}));return {items:[],nextCursor:null};}};
  const c=createChat(session,user,s=>state=s);const a=c.create({id:'a',username:'a'});const b=c.create({id:'b',username:'b'});
  const conversation=id=>({id,type:'private',name:null,participantIds:['me',id],createdAt:''});
  if(order==='older-first'){pending[0].resolve(conversation('a'));await a;assert.equal(state.selected,null);pending[1].resolve(conversation('b'));}
  else if(order==='newer-first'){pending[1].resolve(conversation('b'));await b;pending[0].resolve(conversation('a'));}
  else {pending[0].reject(new Error('old failure'));await a;assert.equal(state.searchError,'');pending[1].resolve(conversation('b'));}
  await Promise.all([a,b]);assert.equal(state.selected,'b');assert.equal(state.searchError,'');c.dispose();
 }
});
