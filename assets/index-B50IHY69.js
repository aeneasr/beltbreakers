import{At as e,B as t,Cn as n,D as r,E as i,Et as a,Ft as o,G as s,Gn as c,H as l,Hn as u,Ht as d,J as f,L as p,M as m,Mt as h,N as g,Nn as _,Ot as v,P as y,Pn as b,R as x,Rn as S,Sn as C,T as w,Tn as T,U as E,Vn as ee,W as D,_t as O,a as k,b as A,bt as j,c as M,d as te,ft as N,gt as ne,ht as P,it as re,j as F,jn as ie,jt as ae,mt as oe,nr as I,o as se,or as ce,ot as le,p as ue,rr as L,rt as de,s as fe,tr as pe,u as me,ut as he,v as ge,x as _e,xt as ve,y as ye,z as be,zn as xe}from"./three-core-3rwROptJ.js";import{t as Se}from"./three-webgl-_pjO5ClK.js";import{n as Ce,r as we,t as Te}from"./three-loaders-T9SshcMH.js";(function(){let e=document.createElement(`link`).relList;if(e&&e.supports&&e.supports(`modulepreload`))return;for(let e of document.querySelectorAll(`link[rel="modulepreload"]`))n(e);new MutationObserver(e=>{for(let t of e)if(t.type===`childList`)for(let e of t.addedNodes)e.tagName===`LINK`&&e.rel===`modulepreload`&&n(e)}).observe(document,{childList:!0,subtree:!0});function t(e){let t={};return e.integrity&&(t.integrity=e.integrity),e.referrerPolicy&&(t.referrerPolicy=e.referrerPolicy),t.credentials=e.crossOrigin===`use-credentials`?`include`:e.crossOrigin===`anonymous`?`omit`:`same-origin`,t}function n(e){if(e.ep)return;e.ep=!0;let n=t(e);fetch(e.href,n)}})();function Ee(e,t=``){return(e.replace(/[\x00-\x1f\x7f<>\u202a-\u202e\u2066-\u2069]/g,``).trim().slice(0,16-t.length).replace(/[\ud800-\udfff]/gu,``).trim()||`Pilot`)+t}function De(e){if(!e||typeof e!=`object`)return!1;let{name:t,earned:n}=e;return typeof t==`string`&&t===Ee(t)&&Number.isSafeInteger(n)&&n>0}function Oe(e,t){e.readyState===WebSocket.OPEN&&e.send(JSON.stringify(t))}function ke(e,t,n){e.onclose=e=>n(e.reason||`Lost the room connection.`),e.onmessage=e=>t(JSON.parse(e.data))}function Ae(){let e=new URL(`wss://beltbreakers-signal-dizbzndvzq-ew.a.run.app/signal`,location.href);return e.protocol===`https:`?e.protocol=`wss:`:e.protocol===`http:`&&(e.protocol=`ws:`),e}function je(e,t){return new Promise((n,r)=>{if(t?.throwIfAborted(),typeof RTCPeerConnection>`u`)throw Error(`This browser cannot run multiplayer. Try another browser.`);let i=new WebSocket(Ae()),a=setTimeout(()=>c(`The room service timed out.`),8e3),o=()=>c(`Connection cancelled.`);t?.addEventListener(`abort`,o,{once:!0});function s(){clearTimeout(a),t?.removeEventListener(`abort`,o)}function c(e){s(),i.close(),r(Error(e))}i.onopen=()=>Oe(i,e),i.onclose=e=>c(e.reason||`Room service unavailable. Check your connection.`),i.onmessage=({data:e})=>{let t=JSON.parse(e);if(t.type!==`ready`)return c(`Could not open room.`);s(),n({...t,socket:i})}})}function Me(){return/^(localhost|127\.|\[::1\]|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname)?[]:[{urls:`stun:stun.l.google.com:19302`}]}var Ne=class{connection=new RTCPeerConnection({iceServers:Me()});control=this.connection.createDataChannel(`control`,{negotiated:!0,id:0});live=this.connection.createDataChannel(`live`,{negotiated:!0,id:1,ordered:!1,maxRetransmits:0});pending=[];negotiation=Promise.resolve();expiry;closed=!1;handlers;constructor(e){this.handlers=e,this.connection.onicecandidate=({candidate:t})=>{t&&e.signal({type:`ice`,candidate:t.toJSON()})},this.connection.onconnectionstatechange=()=>{clearTimeout(this.expiry);let e=this.connection.connectionState;e===`failed`||e===`closed`?this.fail(`Peer disconnected.`):e===`disconnected`&&(this.expiry=setTimeout(()=>this.fail(`Peer connection timed out.`),1e4))},this.control.onopen=()=>e.open?.();for(let t of[this.control,this.live])t.binaryType=`arraybuffer`,t.onclose=()=>this.fail(`Peer disconnected.`),t.onerror=()=>this.fail(`Peer connection failed.`),t.onmessage=({data:n})=>{if(!this.closed)try{if(typeof n==`string`?n.length>65536:n.byteLength>65536)throw Error(`Oversized packet.`);e.message(n,t===this.live)}catch{this.fail(`Invalid peer data. Check both players have the same version.`)}}}async describe(){await this.connection.setLocalDescription();let e=this.connection.localDescription;(e.type===`offer`||e.type===`answer`)&&this.handlers.signal({type:e.type,sdp:e.sdp})}offer(){this.negotiation=this.describe().catch(()=>this.fail(`Could not make a connection offer.`))}receive(e){this.negotiation=this.negotiation.then(async()=>{if(this.closed)return;let t=this.connection;if(e.type===`ice`)t.remoteDescription?await t.addIceCandidate(e.candidate):this.pending.length<64&&this.pending.push(e.candidate);else{await t.setRemoteDescription({type:e.type,sdp:e.sdp});for(let e of this.pending)await t.addIceCandidate(e);this.pending.length=0,e.type===`offer`&&await this.describe()}}).catch(()=>this.fail(`Could not negotiate a peer connection.`))}send(e,t=!1){if(this.closed)return;let n=t?this.live:this.control;if(!(t&&(n.bufferedAmount>8192||n.readyState!==`open`))){if(n.bufferedAmount>262144)return this.fail(`Peer fell too far behind.`);try{typeof e==`string`?this.control.send(e):n.send(e)}catch{this.fail(`Lost the peer connection.`)}}}close(){this.closed=!0,clearTimeout(this.expiry),this.connection.close()}fail(e){this.closed||(this.close(),this.handlers.lost(e))}};function Pe(e,t){return new Promise((n,r)=>{let i=new WebSocket(Ae()),a=setTimeout(()=>{i.close(),r()},8e3);i.onopen=()=>Oe(i,{type:`score`,score:t?{name:Ee(e),earned:t}:null}),i.onclose=()=>{clearTimeout(a),r()},i.onmessage=e=>{try{let t=JSON.parse(e.data);t.type===`score`&&(t.record===null||De(t.record))?n(t.record):r()}catch{r()}finally{clearTimeout(a),i.close()}}})}var R=[`Helion`,`Umbra`],Fe=1800,Ie=1e8,Le=2150,Re=25e3,ze=1e6,Be=1e5,Ve=2e5,He=6e4;function Ue(e){return e.parent===void 0&&e.radius>=23}function We(e,t){return(e.parent===void 0?Ue(e)?Ve:Be:He)*(e.rare?3:1)*(t?2:1)}function Ge(e){return 1e4*(1+Math.min(4,e.lifeMined))}function Ke(e,t){return e.left===0&&e.teamCash[t.team]>e.teamCash[1-t.team]&&!t.bot&&t.earned>0?ze:0}var qe=[{role:`Vanguard`,hull:110,shield:60,speed:90,turn:2.8,mining:1,combat:1,length:12},{role:`Interceptor`,hull:80,shield:45,speed:120,turn:3.6,mining:.8,combat:1.22,length:12},{role:`Miner`,hull:105,shield:50,speed:82,turn:2.4,mining:1.38,combat:.74,length:13},{role:`Heavy`,hull:145,shield:85,speed:68,turn:2.1,mining:.92,combat:1.12,length:14}],z=[`Kestrel`,`Swift`,`Mantis`,`Bastion`,`Wraith`,`Talon`,`Reaver`,`Onyx`].map((e,t)=>({id:e.toLowerCase(),name:e,team:t<qe.length?0:1,...qe[t%qe.length]}));function Je(e){let t=e&&typeof e==`object`?e:{},n=e=>typeof e==`number`&&Number.isFinite(e)?Math.min(3,Math.max(0,Math.floor(e))):0;return{hull:n(t.hull),engine:n(t.engine),cutter:n(t.cutter),pulse:n(t.pulse)}}function B(e){let t=z[e.ship];if(!e.upgrades)return t;let{hull:n,engine:r,cutter:i,pulse:a}=Je(e.upgrades);return{...t,hull:Math.round(t.hull*(1+n*.05)),shield:Math.round(t.shield*(1+n*.05)),speed:t.speed*(1+r*.05),turn:t.turn*(1+r*.05),mining:t.mining*(1+i*.05),combat:t.combat*(1+a*.05)}}function Ye(e){return(e+2*Math.floor(e/16))%16}function Xe(e){return z[e.ship].length*.42}var Ze=new I,Qe=new I;function $e(e,t,n,r,i=0,a=0){let{pos:o}=t,s=-1,c=1;function l(e,t,r,i){let a=e.x-o.x,l=e.y-o.y,u=e.z-o.z,d=a*Ze.x+l*Ze.y+u*Ze.z;if(d<=0||d-t>n)return;let f=a*a+l*l+u*u-d*d;if(f<=t*t){let e=Math.max(0,d-Math.sqrt(t*t-f));e<=n&&(s=r,n=e)}else if(i&&f<(t+i*d)**2){let e=Math.sqrt(f),n=(e-t)/(d*i);if(n<c){let i=r<0?1:Math.min(1,(e-t+.012*d)/e);Qe.set(a,l,u).multiplyScalar(i).addScaledVector(Ze,d*(1-i)).normalize(),c=n}}}for(let t of e.rocks)(t.respawn===0||t===r)&&l(t.pos,t.radius,t.id,a);for(let n of e.pilots)n.team!==t.team&&!n.respawn&&l(n.pos,Xe(n),-(n.id+2),i);return{target:s,distance:n,assist:c<1}}function et(e,t,n){n?Ze.subVectors(n,t.pos).normalize():Ze.set(0,0,-1).applyQuaternion(t.rot);let{target:r,distance:i}=$e(e,t,1/0);return{target:r,distance:i}}function tt(e,t,n){Ze.set(0,0,-1).applyQuaternion(t.rot);let r=t.fire===2,i=$e(e,t,320,n,t.bot?.011:r?.092:.052,r?0:.032);return i.assist&&(i.target===-1||r&&i.target>=0)&&(Ze.copy(Qe),i=$e(e,t,320,n),i.target===-1&&Ze.set(0,0,-1).applyQuaternion(t.rot)),i}function nt(e,t){let{pos:n,end:r}=t,i=tt(e,t);t.target=i.target,r.x=n.x+Ze.x*i.distance,r.y=n.y+Ze.y*i.distance,r.z=n.z+Ze.z*i.distance}var rt=4,it=1.2;function at(e,t){return t.parent===void 0||t.respawn?1/0:Math.max(0,e[t.parent].respawn-rt)}function ot(e){return e.radius>=32?3:2}function st(e,t){let n=e.length;for(let r=0;r<n;r++){let n=e[r];if(Ue(n))for(let r=0;r<ot(n);r++){let r=n.radius*(.26+t()*.06);e.push({id:e.length,pos:{...n.pos},parent:n.id,rare:n.rare,radius:r,hp:0,maxHp:Math.round(32+r*2),respawn:30})}}}function ct(e,t,n){let r=t.id<2,i=r?.18:t.id*2.4,a=r?.12:1.12*Math.sin(t.id*7.3),o=i+e.id%ot(t)*2*Math.PI/ot(t),s=Math.max(0,Math.min(1,n/it)),{x:c,y:l,z:u}=t.pos,d=Math.min(t.radius+6,640-Math.hypot(c,l,u)),f=t.radius*(r?.58:.53),p=f+(Math.min(t.radius*.92,d-e.radius)-f)*s*(2-s),m=Math.cos(o)*p;e.pos.x=c+m*Math.cos(a),e.pos.y=l+p*Math.sin(o),e.pos.z=u+m*Math.sin(a)}function lt(e,t=0){for(let n of e){if(n.parent===void 0||n.respawn)continue;let r=e[n.parent];ct(n,r,20-r.respawn+t)}}function ut(e,t,n,r){if(t.parent!==void 0)t.respawn=30;else if(!Ue(t))t.respawn=13+r()*9;else{t.respawn=20;for(let r of e.rocks)r.parent===t.id&&(n[r.id].clear(),r.rare=t.rare,r.hp=r.maxHp,r.respawn=0,ct(r,t,0))}}function dt(e,t){lt(e.rocks);for(let n of e.rocks){if(n.parent===void 0||at(e.rocks,n)>0)continue;let r=e.rocks[n.parent];r.respawn&&e.pilots.some(t=>!t.respawn&&t.fire===1&&tt(e,t).target===n.id)?r.respawn=rt:(t[n.id].clear(),n.hp=0,n.respawn=30)}}var ft={x:.65,y:.44};function V(e,t){let n=e.x-t.x,r=e.y-t.y,i=e.z-t.z;return n*n+r*r+i*i}function H(e,t){return V(e.pos,t.hotZone.pos)<=t.hotZone.radius**2}function pt(e,t){let n=1/0;for(let r of t.rocks){if(r.respawn)continue;let t=Math.sqrt(V(e.pos,r.pos))-r.radius-320;if(t<=0)return 0;n=Math.min(n,t)}return n}function U(e){let t=e>>>0;return()=>{t=t+0x6d2b79f5|0;let e=Math.imul(t^t>>>15,1|t);return e^=e+Math.imul(e^e>>>7,61|e),((e^e>>>14)>>>0)/4294967296}}var mt=[[-40,18,224],[-7,27,194],[-77,11,176],[-94,39,253],[87,-4,201],[62,18,245],[131,-23,229],[109,-43,290],[-213,-30,94],[-258,3,106],[-251,-59,133],[-192,-23,160],[212,65,98],[263,49,80],[229,17,114],[288,70,165],[-204,39,275],[-153,85,328],[224,-45,296],[162,34,367]];function ht(e){let[t,n,r]=mt[e%20];return e<20?{x:t,y:n,z:r}:{x:-t,y:n,z:-r}}function gt(e){let t=e%20,n=e<20?1:-1;return{x:n*(t%5-2)*47,y:(Math.floor(t/5)-1.5)*34,z:n*1680}}function _t(e,t){for(let n of[1,-1]){let r=242-n*e.z,i=n*e.x+40,a=e.y-24;if(!(r<=0||Math.abs(i)>r*1.1+t||Math.abs(a)>r*.63+t)&&(Math.hypot(i-ft.x*r,a-ft.y*r)<r*.11+t*1.15||t>r*.137||r<280&&Math.hypot(i,a)<.18*r+t))return!0}return!1}function vt(e){return Math.round(54+e*3.5)}function yt(e,t){let n=U(e),r=U(e^0xc13fa9a9),i=e=>e*(n()*2-1),a=Array.from({length:40},(e,t)=>ht(t)),o=[{x:0,y:0,z:0}];for(let e=0;e<8;e++){let t=e%4==0,n=e*Math.PI/4+i(t?.1:.22),r=i(t?45:109),a=Math.sqrt(459**2-r*r),s=Math.min(a,t?434+i(22):380+i(92));o.push({x:Math.sin(n)*s,y:r,z:Math.cos(n)*s})}let s=[];function c(e,n,r=!1,i=0){let a=vt(n),o={id:s.length,pos:e,radius:n,hp:a,maxHp:a,respawn:0,rare:r};s.push(o),t?.register(o,i)}c({x:-40,y:18,z:96},23),c({x:40,y:18,z:-96},23),c({x:0,y:0,z:555},28,!1,1),c({x:0,y:0,z:-555},28,!1,5);let l={x:100+r()*20,y:42+r()*12,z:r()*18},u=14+r()*6;c({...l,x:-l.x},u,!0),c({...l,z:-l.z},u,!0);let d=[a[0],a[20]].map((e,t)=>{let n=s[4+t].pos,r=n.x-e.x,i=n.y-e.y,a=n.z-e.z,o=V(e,n);return(t,n)=>{let s=t.x-e.x,c=t.y-e.y,l=t.z-e.z,u=(s*r+c*i+l*a)/o;return u>0&&u<1&&(s-r*u)**2+(c-i*u)**2+(l-a*u)**2<(n+7)**2}}),f=Math.floor(r()*2);for(let[e,t]of o.entries()){let o=e===0?8:e%2==0?17:e===1||e===5?15:16,l=s.length,u=i(Math.PI),p=i(.55),m=72+n()*72,h=Math.cos(u),g=Math.sin(u);for(let r=0;r<o;r++){let o=e===0?9+n()**1.5*13:r===0?35+n()*7:9+n()**1.8*25;for(let n=0;n<200;n++){let r=n<80?o:10,l=i(140+n*.4),u=i(m+n*.4),f={x:t.x+l*h-u*g,y:t.y+i(86)+p*l,z:t.z+u*h+l*g};if(!(Math.hypot(f.x,f.y,f.z)+r>640)&&!_t(f,r)&&!d.some(e=>e(f,r))&&!a.some(e=>V(f,e)<(r+22)**2)&&!s.some(e=>V(f,e.pos)<(r+e.radius+13)**2)){c(f,r,!1,e);break}}}let _=s.length-l;if(e&&_){let t=Math.floor(r()*_);if(s[l+t].rare=!0,e%2===f&&_>1){let e=(t+1+Math.floor(r()*(_-1)))%_;s[l+e].rare=!0}}}return st(s,n),{clusters:o,rocks:s}}var bt=[0,2,4,0,6,8,0,1,3,5,7];function xt(e){return Math.floor((e+1e-8)/35)}function St(e){let t=xt(e.time),n=(t+1)*35-e.time,r=Math.max(0,1-n/10),i=r*r*(3-2*r),a=t=>{let n=bt[t%bt.length];return e.clusters[n&&e.seed%2?(n+3)%8+1:n]},o=a(t),s=a(t+1),c=e.hotZone.pos;return c.x=o.x+(s.x-o.x)*i,c.y=o.y+(s.y-o.y)*i,c.z=o.z+(s.z-o.z)*i,t}var Ct={"First Light":new URL(`/beltbreakers/assets/first-light-0wbQBLgg.mp3`,``+import.meta.url).href,"Solar Sail":new URL(`/beltbreakers/assets/solar-sail-DICIK9IB.mp3`,``+import.meta.url).href,"Ion Run":new URL(`/beltbreakers/assets/ion-run-DiCcf2Z-.mp3`,``+import.meta.url).href,Nysa:new URL(`/beltbreakers/assets/nysa-5G2d6RTm.mp3`,``+import.meta.url).href},wt=`First Light`,Tt=class{stage;selected;pending;playing;fading=new Map;retryAt=0;constructor(e){this.stage=e}update(e,t){let{now:n,music:r}=this.stage;for(let[e,t]of this.fading)n>=t.until&&this.fading.delete(e);r.gain.setTargetAtTime(e.music*t*.24,n,.16);let i=e.soundtrack??`First Light`;if(this.selected!==i&&(this.pending?.abort(),this.pending=void 0,this.selected=i,this.retryAt=0),!(!e.music||this.pending||this.playing?.track===i||n<this.retryAt))return this.pending=new AbortController,this.load(i,this.pending.signal)}async load(e,t){let{context:n,music:r}=this.stage;try{let i=this.fading.get(e)?.buffer;if(!i){if(this.playing&&await new Promise(e=>setTimeout(e,125)),t.aborted||n.state===`closed`)return;let r=await fetch(Ct[e],{signal:t});if(!r.ok)throw Error(`Music unavailable`);i=await new OfflineAudioContext(2,1,32e3).decodeAudioData(await r.arrayBuffer())}if(t.aborted||n.state===`closed`)return;let a=this.stage.now,o=n.createBufferSource();o.buffer=i,o.loop=!0;let s=n.createGain();if(s.gain.value=0,s.gain.setTargetAtTime(1,a,this.playing?.32:.09),o.connect(s).connect(r),o.start(a),this.playing){let e=this.playing,t=a+2.4;e.gain.gain.setTargetAtTime(0,a,.32),e.source.stop(t),e.source.buffer&&this.fading.set(e.track,{buffer:e.source.buffer,until:t})}this.playing={source:o,gain:s,track:e}}catch(n){t.aborted||(this.retryAt=this.stage.now+15,console.warn(`Could not load soundtrack`,e,n))}finally{t.aborted||(this.pending=void 0)}}},W=e=>1+(Math.random()*2-1)*e,Et=e=>Math.min(1,Math.max(0,e)),Dt={contact:`bite`,break:`fracture`,debris:`gravel`,pitch:1,grind:1},Ot={contact:`scrape`,break:`collapse`,debris:`dust`,pitch:1.12,grind:1.38},kt={contact:`strike`,break:`cleave`,debris:`chips`,pitch:.87,grind:.71},At=[kt,kt,Ot,Dt,Dt,kt,Ot,kt,Ot,Dt,Ot,kt,Dt,kt,Ot,kt],jt=e=>At[Ye(e)]??Dt;function Mt(e,t){let{x:n,y:r,z:i,w:a}=e.rot,o=t.x-e.pos.x,s=t.y-e.pos.y,c=t.z-e.pos.z;return .94*(o*(1-2*(r*r+i*i))+s*2*(n*r+i*a)+c*2*(n*i-r*a))/Math.max(1,Math.hypot(o,s,c))}var Nt=class{s;score;drive;port;starboard;cockpit;cutter;contact;passingBeam;seed;ended=!1;paused=!1;boosted=!1;cutting=!1;touching=!1;lastContact=-1/0;lowShield=!1;warningAt=1/0;earned=0;lastCash=-1/0;nextBell;bellClear=0;dead=!1;returning=!1;inZone=!1;urgent=!1;lastTick=1/0;nextFlyby=0;nextBlast=0;nextPulse=0;lastLocalPulse=-1/0;missedPulses=0;nextImpact=0;nextHover=0;nextZone=0;lastLaunch=-1/0;lastZone={x:0,y:0,z:0};nextScan=0;zoneMoving=!1;alertUntil=0;attackSide=0;constructor(e){this.s=e,this.score=new Tt(e),this.drive=e.loop(`drive`,e.flight),this.port=e.loop(`jets`,e.exterior),this.starboard=e.loop(`jets`,e.exterior,.39),this.cockpit=e.loop(`cabin`,e.flight),this.cutter=e.loop(`cutter`,e.mining),this.contact=e.loop(`abrasion`,e.exterior),this.passingBeam=e.loop(`cutter`,e.exterior,.65)}ui(e){let t=this.s,n=t.instruments;switch(e){case`hover`:if(t.now<this.nextHover)return;t.play(`switchOn`,n,.109,1.16*W(.018));break;case`select`:t.play(`lock`,n,.22,1.18),t.play(`switchOn`,n,.22,.97,0,.045);break;case`back`:t.play(`lock`,n,.19,.79);break;case`launch`:this.lastLaunch=t.now,t.play(`launch`,n,.51),t.play(`lock`,n,.26,.75);break;case`purchase`:t.play(`lock`,n,.32,.84),t.play(`chime`,n,.23,.75,-.21,.068),t.play(`chime`,n,.18,1,.21,.19)}this.nextHover=t.now+.075}menu(e){this.seed!==void 0&&this.cancelPayouts(),this.seed=void 0,this.s.master.gain.setTargetAtTime(e.volume,this.s.now,.022),this.s.flight.gain.setTargetAtTime(0,this.s.now,.08),this.score.update(e,1)}play({state:e,localId:t,events:n,settings:r,paused:i,tutorial:a}){let o=this.s,s=e.pilots[t],c=e.left<=0,l=s.respawn>0,u=Math.max(...e.teamCash)>=9e7||e.left<=60,d=e.hotZone,f=V(d.pos,s.pos)<d.radius**2,p=e.seed!==this.seed||this.ended&&!c;if((p||i&&!this.paused)&&this.cancelPayouts(),p&&(this.ended=!1,this.earned=0,this.lowShield=!1),(p||this.paused&&!i)&&(p&&!i&&o.now-this.lastLaunch>2.5&&this.ui(`launch`),this.seed=e.seed,this.dead=l,this.warningAt=1/0,this.returning=s.deaths>0&&pt(s,e)>0,this.inZone=f,this.urgent=!1,this.cutting=this.boosted=!1,this.missedPulses=0,this.touching=!1,this.lastContact=-1/0,this.lastTick=1/0,this.alertUntil=0,this.nextScan=o.now+1,this.zoneMoving=!1,Object.assign(this.lastZone,d.pos)),this.paused=i,o.master.gain.setTargetAtTime(r.volume,o.now,.022),o.flight.gain.setTargetAtTime(i||c?0:l?.21:1,o.now,i?.04:.13),o.exterior.frequency.setTargetAtTime(r.cockpit?2060:15700,o.now,.09),o.hullReflections.gain.setTargetAtTime(r.cockpit?.164:0,o.now,.065),this.score.update(r,i?.42:c?.68:.78),i){this.earned=s.earned;return}let m=c&&(!this.ended||p);if(c&&!m)return;let h=m&&!a?Ke(e,s):0,g=a?n.reduce((e,n)=>e+(n.actor===t?n.cash??0:0),0):s.earned-this.earned-h;if(this.earned=s.earned,g>0&&this.payout(g),this.ended=c,this.events(n,s,e.pilots),this.engines(s,e.rocks[s.target],r),m){let t=e.teamCash[s.team]-e.teamCash[1-s.team];h&&this.payout(h,Math.max(.08,this.lastCash+.45-o.now)),this.result(t,Math.max(0,this.lastCash+.45-o.now));return}if(l){this.dead||(o.play(`rupture`,o.instruments,.61,.9),o.play(`gravel`,o.instruments,.27,.74,-.57,.045,.7)),this.dead=!0,this.returning=!0;return}if(this.dead&&(this.dead=!1,o.play(`launch`,o.instruments,.42,1.08),o.play(`lock`,o.instruments,.24,1.2)),this.nearby(s,e.pilots),this.returning&&pt(s,e)===0&&(this.returning=!1,o.play(`lock`,o.instruments,.22),o.play(`chime`,o.instruments,.144,.5,0,.085)),f!==this.inZone&&o.now>this.nextZone&&(this.inZone=f,this.nextZone=o.now+2.4,o.play(`chime`,o.instruments,.132,f?.5:.75,-.13),o.play(`chime`,o.instruments,.121,f?.75:.5,.13,.146)),o.now>this.nextScan){let e=V(d.pos,this.lastZone)>4;if(Object.assign(this.lastZone,d.pos),this.nextScan=o.now+.5,e&&!this.zoneMoving){let e=Mt(s,d.pos);o.play(`chime`,o.instruments,.126,.375,e),o.play(`switchOn`,o.instruments,.086,.62,e,.19)}this.zoneMoving=e}u&&!this.urgent&&(this.urgent=!0,o.play(`swell`,o.instruments,.29),o.play(`drum`,o.instruments,.41,.93,0,2.18));let _=Math.ceil(e.left);_<=10&&_<this.lastTick&&(this.lastTick=_,o.play(`lock`,o.instruments,.22,1.38))}cancelPayouts(){this.s.cancelPayouts(),this.nextBell=void 0,this.bellClear=0,this.lastCash=-1/0}holdBell(){let e=this.s,t=this.nextBell;this.bellClear=e.now+.315,t&&t.at>e.now+.01&&t.at<this.bellClear&&(t.source.stop(),this.nextBell=void 0,this.ring(t.level,t.pitch,this.bellClear-e.now))}ring(e,t,n){let r=this.s,i=r.now+n,a=Math.max(i,this.bellClear,(this.nextBell?.at??-1)+.24);if(a>i+.36)return;let o=r.play(`register`,r.payout,e,t,0,a-r.now);this.nextBell={at:a,source:o,level:e,pitch:t}}payout(e,t=.08){let n=this.s,r=n.now+t,i=r-this.lastCash;if(this.lastCash=r,i<.24){n.play(`coin`,n.payout,.316,.962*W(.083),0,t+.153);let r=(this.nextBell?.pitch??1)>1.1;this.ring(.21,e===25e3?.891:r?1:1.1892,t+.219);return}let a=i<.6,o=e<1e5?0:1;!a&&e>=2e5&&(o=e===2e5?2:3);let s=e===25e3?.891:a?1:[1,1.05946,1.1892,1.33484][o];n.play(`ratchet`,n.payout,.32,.94*W(.055),-.07,t);let c=t+(e<6e4?.234:.09);for(let e=0;e<=o;e++)n.play(`coin`,n.payout,.326-e*.024,[1.07,.89,1.17,.975][e]*W(.038),e%2?-.22:.22,c+[0,.056,.12,.164][e]);this.ring(a?.234:.258+.009*o,s,c+.085+o*.044)}engines(e,t,n){let r=this.s,i=B(e),a=!e.respawn,o=a&&e.boost,s=Math.hypot(e.vel.x,e.vel.y,e.vel.z)/i.speed,c=Math.min(1,Math.hypot(e.spin.x,e.spin.y,e.spin.z)/i.turn),l=[1,1.17,.88,.79][e.ship%4]*(e.team?.954:1),u=Math.hypot(e.drive,e.lateral,e.vertical),d=.017+.01*s+.095*u+.034*c,f=l*(.74+s*.13+u*.29+(o?.22:0));this.drive(a?d+.017:0,f,-e.bank*.38,.109);let p=e.lateral+e.spin.y/i.turn,m=.38*d+.073*c+.053*Math.abs(e.vertical);this.port(a?m+.085*Math.max(0,p):0,f,-.72,.038),this.starboard(a?m+.085*Math.max(0,-p):0,f*1.036,.72,.038),this.cockpit(n.cockpit&&a?.052+.014*s:0,1+s*.071),o&&!this.boosted&&r.play(`burn`,r.flight,.32+e.energy*.25,l),!o&&this.boosted&&a&&r.play(`vent`,r.flight,.31,.83*l),this.boosted=o;let h=a&&e.fire===1,g=h&&!!t&&!t.respawn,_=g?jt(t.id):void 0,v=g?Et(1-t.hp/t.maxHp):0,y=v*v;if(this.cutter(g?.207+.084*y:h?.092:0,(e.team?.91:1)*(_?_.pitch*(1+.42*y):.78),0,.025),this.contact(g?.13+.084*v:0,(.76+v*.61)*(_?.grind??1),Math.sin(r.now*9)*.39,.019),h&&!this.cutting&&r.play(`ignite`,r.mining,g?.184:.217,W(.048)),g&&_){let e=r.now-this.lastContact;!this.touching&&e>.1&&r.play(_.contact,r.mining,.436*Et((e-.08)/.35),(1.161-.007*t.radius)*W(.087)),this.lastContact=r.now}if(this.touching=g,!h&&this.cutting&&a&&r.play(`vent`,r.mining,.19,W(.046)),this.cutting=h,!a||e.shield>i.shield*.67)this.lowShield=!1,this.warningAt=1/0;else if(e.shield<=0)this.lowShield=!0,this.warningAt=1/0;else if(!this.lowShield&&e.shield<=i.shield*.4){this.lowShield=!0,this.warningAt=r.now+.025,this.holdBell();for(let e of[r.mining,r.payout])e.gain.setTargetAtTime(.42,r.now,.01),e.gain.setTargetAtTime(1,r.now+.29,.074)}else r.now>=this.warningAt&&(this.warningAt=1/0,r.play(`alarm`,r.instruments,.296,1.94,r.now<this.alertUntil?this.attackSide*.62:0))}events(e,t,n){let r=this.s,i=!1,a,o=265,s=168,c,l;for(let n of e)n.kind===`pulse`&&n.actor===t.id&&(l=n);for(let u of e){let e=t.id===u.actor,d=u.target===-t.id-2,f=n[u.actor];if(d&&f&&!t.safe&&(u.kind===`hit`||u.kind===`pulse`||u.kind===`shield`)&&(this.attackSide=Mt(t,f.pos),this.alertUntil=r.now+1.2),u.kind===`pulse`){if(e){let e=Math.max(0,u.time-this.lastLocalPulse-.27);this.lastLocalPulse=u.time;let n=Math.max(0,this.missedPulses-e*9);if(this.missedPulses=u.target>=-1?Math.min(13,n+1):Math.max(0,n-1),u!==l)continue;let i=Et((this.missedPulses-5)/8),a=Math.sin(u.time*17)*(.44-.13*i),o=W(.065+.07*i)*(1-.053*i)*(t.team?.86:1);r.play(`pulse`,r.flight,.42*.27**i,o,a),r.play(`arc`,r.flight,.15*.41**i,W(.18+.1*i),-a,.013+.008*i*Math.sin(u.time*9.5))}else if(f&&r.now>=this.nextPulse){let e=Math.sqrt(V(t.pos,f.pos));e<s&&(c=f,s=e)}}else if(u.kind===`mine`&&e){i=!0;let e=jt(u.target),t=Math.min(u.radius,42),n=1.23-t*.01;r.play(e.break,r.mining,.54+.005*t,n*W(.081)),r.play(e.debris,r.mining,.205,n*1.17*W(.15),-.55,.053,-.95),r.play(e.debris,r.mining,.178,n*1.36*W(.15),.43,.096,.91)}else if(u.kind===`kill`&&e&&!d)r.play(`rupture`,r.flight,.43,1.29*W(.071),Mt(t,u.pos)*.61),r.play(`disengage`,r.instruments,.46,1,0,.115);else if((u.kind===`mine`||u.kind===`kill`)&&!d&&r.now>=this.nextBlast){let e=Math.sqrt(V(t.pos,u.pos));e<o&&(a=u,o=e)}else if(u.kind===`shield`&&(e||d))d&&(this.holdBell(),r.play(`chime`,r.flight,.23,.98,0,.11).playbackRate.setTargetAtTime(.25,r.now+.11,.06),this.lowShield=!0,this.warningAt=1/0),r.play(`shield`,r.flight,d?.63:.32,d?.83:1.17,d?this.attackSide*.71:0);else if(u.kind===`hit`){if(d&&!t.safe&&f&&r.now>=this.nextImpact)this.nextImpact=r.now+.065,r.play(t.shield?`fieldHit`:`hull`,r.flight,.42,W(.11),this.attackSide*.78);else if(e){let e=n[-u.target-2];!e&&t.fire===2?r.play(`switchOn`,r.exterior,.087,.68):e?e.safe||r.play(e.shield?`fieldHit`:`hull`,r.flight,.24,1.3*W(.13)):r.play(`crack`,r.exterior,.081,W(.29),Math.random()-.5)}}else u.kind===`collision`&&e&&(r.play(`hull`,r.flight,.64,.68*W(.14)),r.play(`gravel`,r.flight,.23,W(.25),.51,.039,-.28))}a&&!i&&(this.nextBlast=r.now+.34,r.play(a.kind===`kill`?`rupture`:jt(a.target).break,r.exterior,.205*(1-o/265)**1.6,W(.09)*.81,Mt(t,a.pos))),c&&(this.nextPulse=r.now+.144,r.play(`pulse`,r.exterior,.16*(1-s/168),.83*W(.14),Mt(t,c.pos)))}nearby(e,t){let n=this.s,r,i=119**2;for(let a of t){if(a.respawn||a.id===e.id)continue;let t=V(e.pos,a.pos);if(t<i&&a.fire===1&&(r=a,i=t),n.now<this.nextFlyby||t>4489)continue;let o=a.vel.x-e.vel.x,s=a.vel.y-e.vel.y,c=a.vel.z-e.vel.z,l=Math.hypot(o,s,c);if(l<81)continue;let u=o*(e.pos.x-a.pos.x)+s*(e.pos.y-a.pos.y)+c*(e.pos.z-a.pos.z);if(u<=0||u/(l*l)>.43)continue;let d={x:a.pos.x+o*.59,y:a.pos.y+s*.59,z:a.pos.z+c*.59};n.play(`flyby`,n.exterior,.172+Et(l/270)*.13,W(.14),Mt(e,a.pos),0,Mt(e,d)),this.nextFlyby=n.now+1.22}this.passingBeam(r?(1-Math.sqrt(i)/119)*.056:0,r?.team?.72:.84,r?Mt(e,r.pos):0,.14)}result(e,t){let n=this.s,r=e>0?[.5,.75,1,1.5]:e<0?[.75,.595,.5]:[.5,.75];n.play(`drum`,n.instruments,.39,.94,0,t);for(let[e,i]of r.entries())n.play(`chime`,n.instruments,.24,i,0,t+.17*e+.112)}},Pt={drive:[0,4],jets:[4,5],cabin:[9,4.5],cutter:[13.5,3],abrasion:[16.5,3.5],ignite:[20,.36],vent:[20.36,.62],burn:[20.98,1.42],launch:[22.4,2.25],flyby:[24.65,1.44],pulse:[26.09,.43],fieldHit:[26.52,.44],hull:[26.96,.64],shield:[27.6,1.14],crack:[28.74,.39],fracture:[29.13,2.48],gravel:[31.61,1.86],rupture:[33.47,2.84],switchOn:[36.31,.175],lock:[36.485,.37],alarm:[36.855,.79],chime:[37.645,1.36],bow:[39.005,5.5],halo:[44.505,6.5],felt:[51.005,4.2],bass:[55.205,3.9],drum:[59.105,1.59],shaker:[60.695,.51],swell:[61.205,2.65],arc:[63.855,.199],bite:[64.054,.32],scrape:[64.374,.26],collapse:[64.634,1.78],dust:[66.414,1.29],strike:[67.704,.35],cleave:[68.054,2.25],chips:[70.304,1.56],disengage:[71.864,.46],ratchet:[72.324,.195],coin:[72.519,.195],register:[72.714,.63]};function Ft(e,t){let n={},r=t.getChannelData(0);for(let i of Object.keys(Pt)){let[a,o]=Pt[i],s=Math.round(a*t.sampleRate),c=e.createBuffer(1,Math.round(o*t.sampleRate),t.sampleRate);c.getChannelData(0).set(r.subarray(s,s+c.length)),n[i]=c}return n}var It=class{context;clips;master;music;flight;mining;payout;exterior;hullReflections;instruments;payoutVoices=new Map;constructor(e,t){this.context=e,this.clips=t;let n=e.createBiquadFilter();n.type=`highpass`,n.frequency.value=26,n.Q.value=-3;let r=e.createDynamicsCompressor();r.threshold.value=-10,r.knee.value=8,r.ratio.value=5,r.attack.value=.002,r.release.value=.19;let i=e.createGain();i.gain.value=.82,this.master=e.createGain(),this.master.gain.value=0,n.connect(r).connect(i).connect(this.master).connect(e.destination),this.instruments=e.createGain(),this.instruments.connect(n),this.flight=e.createGain(),this.flight.gain.value=0,this.flight.connect(n),this.mining=e.createGain(),this.mining.connect(this.flight),this.payout=e.createGain(),this.payout.connect(this.instruments),this.hullReflections=e.createGain(),this.hullReflections.gain.value=0;let a=e.createBiquadFilter();a.type=`bandpass`,a.frequency.value=710,a.Q.value=.46,this.flight.connect(a).connect(this.hullReflections);for(let t of[-1,1]){let r=e.createDelay(.04);r.delayTime.value=t<0?.011:.019;let i=e.createStereoPanner();i.pan.value=t,this.hullReflections.connect(r).connect(i).connect(n)}this.exterior=e.createBiquadFilter(),this.exterior.type=`lowpass`,this.exterior.Q.value=-4,this.exterior.connect(this.flight),this.music=e.createGain(),this.music.gain.value=0,this.music.connect(n)}get now(){return this.context.currentTime}play(e,t,n,r=1,i=0,a=0,o=i){let s=this.now+a,c=this.context.createBufferSource(),l=this.context.createGain(),u=this.context.createStereoPanner();if(c.buffer=this.clips[e],c.playbackRate.value=r,l.gain.value=n,u.pan.value=i,o!==i&&(u.pan.setValueAtTime(i,s),u.pan.linearRampToValueAtTime(o,s+.59/r)),c.connect(l).connect(u).connect(t),t===this.payout){let e=this.payoutVoices;e.set(c,l.gain),c.onended=()=>e.delete(c)}return c.start(s),c}cancelPayouts(){let e=this.now;for(let[t,n]of this.payoutVoices)n.setTargetAtTime(0,e,.003),t.stop(e+.02);this.payoutVoices.clear()}loop(e,t,n=0){let r=this.context.createBufferSource(),i=this.context.createGain(),a=this.context.createStereoPanner();return r.buffer=this.clips[e],r.loop=!0,i.gain.value=0,r.connect(i).connect(a).connect(t),r.start(0,n*r.buffer.duration),(e,t,n=0,o=.069)=>{let s=this.now;i.gain.setTargetAtTime(e,s,o),r.playbackRate.setTargetAtTime(t,s,o),a.pan.setTargetAtTime(n,s,o)}}};async function Lt(e){let t=await fetch(new URL(`/beltbreakers/assets/orbit-hlUGClnM.flac`,``+import.meta.url),{signal:e});if(!t.ok)throw Error(`Sample bank unavailable`);let n=new OfflineAudioContext(1,1,32e3);return Ft(n,await n.decodeAudioData(await t.arrayBuffer()))}var Rt=class{context;stage;mix;recorder;pending;volume=0;controller=new AbortController;sounds=Lt(this.controller.signal).catch(e=>(this.controller.signal.aborted||console.warn(`Beltbreakers audio could not load`,e),null));unlock(){if(!(this.controller.signal.aborted||typeof AudioContext>`u`)){if(!this.context){try{this.context=new AudioContext({latencyHint:`interactive`})}catch{return}let{signal:e}=this.controller;document.addEventListener(`visibilitychange`,()=>{document.hidden?(this.mix?.cancelPayouts(),this.context?.suspend().catch(()=>{})):this.context?.resume().catch(()=>{})},{signal:e}),this.prepare(this.context)}this.context.state!==`running`&&this.context.resume().catch(()=>{})}}async prepare(e){try{let t=await this.sounds;if(!t||this.controller.signal.aborted)return;this.stage=new It(e,t),this.stage.master.gain.value=this.volume,this.recorder&&this.stage.master.connect(this.recorder),this.mix=new Nt(this.stage),this.pending&&this.mix.ui(this.pending)}catch(e){this.controller.signal.aborted||console.warn(`Beltbreakers audio could not start`,e)}}menu(e,t){this.volume=t.volume,this.mix?.menu(t)}play(e){this.volume=e.settings.volume,this.mix?.play(e)}ui(e){this.mix?this.mix.ui(e):e!==`hover`&&(this.pending=e)}capture(){return this.context?(this.recorder||(this.recorder=this.context.createMediaStreamDestination(),this.stage?.master.connect(this.recorder)),this.recorder.stream):null}dispose(){this.controller.abort(),this.recorder?.stream.getTracks().forEach(e=>e.stop()),this.context&&this.context.close().catch(()=>{}),this.recorder=this.context=this.stage=this.mix=void 0}},zt=`beltbreakers.career.v2`,Bt=`sunder.career.v1`,Vt=4096,Ht=new Intl.NumberFormat(`en-US`,{style:`currency`,currency:`USD`,maximumFractionDigits:0});function G(e){return Ht.format(e)}function K(e){return e<0?`-`+K(-e):e>=1e9?`$${e/1e9}B`:e>=1e6?`$${e/1e6}M`:e>=1e3?`$${e/1e3}K`:`$${e}`}var Ut={Vanguard:0,Interceptor:1e6,Miner:18e5,Heavy:28e5},Wt=[3e5,7e5,14e5],Gt=Ie-1+We({radius:23,rare:!0},!0)+ze;function Kt(e){return Ut[z[e]?.role]??0}function qt(e){return Wt[e]??0}function Jt(){try{return window.localStorage}catch{return null}}function Yt(e){let{credits:t=0,equipped:n=0,ships:r=[]}=e??{},i=z.map((e,t)=>{let n=Array.isArray(r)?r[t]:null;return n&&typeof n==`object`&&!Array.isArray(n)||Kt(t)===0?Je(n):null});return{credits:Number.isSafeInteger(t)&&t>=0?t:0,equipped:Number.isInteger(n)&&i[n]?n:0,ships:i}}function Xt(e){return{...e,credits:Math.min(2**53-1,e.credits*1e3)}}function Zt(e){let t=0,n=0;for(let r of e.ships)if(r){t++;for(let e of Object.values(r))n+=e}return{credits:e.credits,equipped:e.equipped,ships:t,upgrades:n}}function Qt(e,t=2){let n={format:t===1?`sunder.career`:`beltbreakers.career`,version:t,save:e},r=0x811c9dc5;for(let e of JSON.stringify(n))r=Math.imul(r^e.charCodeAt(0),16777619);return JSON.stringify({...n,checksum:(r>>>0).toString(16).padStart(8,`0`)})}function $t(e){if(typeof e!=`string`||e.length>4096||new TextEncoder().encode(e).length>4096)throw Error(`Choose a Beltbreakers backup of 4 KB or less.`);let t;try{t=JSON.parse(e)}catch{throw Error(`Choose a valid Beltbreakers backup file.`)}let n=Yt(t?.save),r=t?.version===1?1:2;if(e.trim()!==Qt(n,r))throw Error(`This backup is damaged or incompatible.`);return r===1?Xt(n):n}var en=class{store;save=Yt();paid=new Map;pending=0;queued=0;constructor(e=Jt()){this.store=e,this.refresh()}get persistent(){return this.store!==null}get credits(){return Math.min(2**53-1,this.save.credits+this.pending)}get earned(){let e=this.credits;for(let[t,n]of this.save.ships.entries())if(n){e+=Kt(t);for(let t of Object.values(n))for(let n=0;n<t;n++)e+=qt(n)}return Math.min(2**53-1,e)}get equipped(){return this.save.equipped}refresh(){if(this.store)try{let e=this.store.getItem(zt);if(e!==null){this.save=Yt(JSON.parse(e));return}let t=this.store.getItem(Bt);this.save=t===null?Yt():Xt(Yt(JSON.parse(t)))}catch(e){e instanceof SyntaxError||(this.store=null)}}async update(e){let t=()=>{if(this.refresh(),!e(this.save))return!1;try{this.store?.setItem(zt,JSON.stringify(this.save))}catch{this.store=null}return!0};if(this.store&&typeof window<`u`){this.queued++;try{if(navigator.locks)return await navigator.locks.request(zt,t)}catch(e){if(!(e instanceof DOMException))throw e}finally{this.queued--}}return t()}owned(e){return Number.isInteger(e)&&!!this.save.ships[e]}upgrades(e){return Je(this.save.ships[e])}profile(e){return{name:e,ship:this.equipped,upgrades:this.upgrades(this.equipped)}}exportBackup(){if(this.queued||this.pending)throw Error(`Wait for your progress to save and try again.`);return this.refresh(),Qt(this.save)}previewBackup(e){let t=$t(e),n=this.exportBackup(),r=n===Qt(t),i=!1;return{current:Zt(this.save),incoming:Zt(t),identical:r,restore:async e=>i||r||(i=!0,e?.aborted||this.queued||this.pending)?!1:this.update(r=>e?.aborted||this.pending||Qt(r)!==n?!1:(Object.assign(r,t),!0))}}buy(e){return this.update(t=>{let n=Kt(e);return!Number.isInteger(e)||!n||this.owned(e)||n>t.credits?!1:(t.credits-=n,t.ships[e]=Je(null),!0)})}equip(e){return this.update(t=>this.owned(e)?(t.equipped=e,!0):!1)}upgrade(e,t,n=this.save.ships[e]?.[t]){return this.update(r=>{let i=r.ships[e];if(!i||!Object.hasOwn(i,t))return!1;let a=i[t];if(a!==n||a>=3)return!1;let o=qt(a);return!o||o>r.credits?!1:(r.credits-=o,i[t]++,!0)})}settle(e,t,n){if(!Number.isSafeInteger(e)||!Number.isInteger(t)||t<0||t>=40||!Number.isSafeInteger(n)||n>Gt)return 0;let r=`${e}/${t}`,i=n-(this.paid.get(r)??0);return i<=0?0:(this.paid.set(r,n),this.pending+=i,this.update(e=>(this.pending-=i,e.credits=Math.min(2**53-1,e.credits+i),!0)),i)}endFlight(){this.paid.clear()}},tn=new Set([`KeyX`,`KeyW`,`KeyA`,`KeyS`,`KeyD`,`Space`,`ControlLeft`,`ControlRight`,`KeyC`,`ShiftLeft`,`ShiftRight`,`KeyQ`,`KeyE`,`KeyF`,`KeyR`,`KeyV`,`Tab`,`Escape`,`ArrowLeft`,`ArrowRight`,`ArrowUp`,`ArrowDown`]);function nn(e,t){let n=Math.min(32,t/12);return e<n?e/n-1:e>t-n?1-(t-e)/n:0}var rn=class{canvas;settings;pause;switchView;teardown=new AbortController;active=!1;locked=!1;get usingTouch(){return document.documentElement.classList.contains(`touch`)}keys=new Set;contacts=new Map;tutorial;stickX=0;stickY=0;dx=0;dy=0;previousMouse=null;buttons=0;tap=0;tapTime=0;turnTime=0;deaths=-1;aim=new o;current=new o;delta=new o;angles=new r(0,0,0,`YXZ`);constructor(e,t,n,r){this.canvas=e,this.settings=t,this.pause=n,this.switchView=r;let{signal:i}=this.teardown,a={signal:i,capture:!0};this.setTouch(matchMedia(`(hover: none) and (pointer: coarse)`).matches),window.addEventListener(`keydown`,e=>{if(e.metaKey||e.altKey||e.isComposing)return;let t=this.tutorial&&!e.ctrlKey&&e.code===`KeyT`,n=t||tn.has(e.code);e.repeat||e.target instanceof HTMLInputElement||!n&&e.code!==`KeyH`&&e.code!==`Enter`||this.setTouch(!1),this.active&&n&&(e.preventDefault(),e.stopImmediatePropagation(),e.repeat||(t?this.tutorial?.():e.code===`Escape`?this.pause():e.code===`KeyV`?this.switchView():(this.keys.add(e.code),e.code===`KeyF`&&this.trigger(1),e.code===`KeyR`&&this.trigger(2))))},a),window.addEventListener(`keyup`,e=>this.keys.delete(e.code),a),window.addEventListener(`blur`,()=>{this.active&&this.pause()},{signal:i}),document.addEventListener(`visibilitychange`,()=>{document.hidden&&this.active&&this.pause()},{signal:i}),document.addEventListener(`pointerlockchange`,()=>{let e=this.locked;if(this.locked=document.pointerLockElement===this.canvas,this.previousMouse=null,this.locked&&(!this.active||this.usingTouch))return this.unlockPointer();this.active&&e&&!this.locked&&this.pause()},{signal:i}),e.addEventListener(`contextmenu`,e=>{this.active&&e.preventDefault()},{signal:i}),e.addEventListener(`mousedown`,e=>{this.active&&!this.usingTouch&&(e.preventDefault(),this.buttons=e.buttons,e.button===0&&this.trigger(1),e.button===2&&this.trigger(2),this.lock())},{signal:i}),window.addEventListener(`mouseup`,e=>{this.buttons&=e.buttons},{signal:i}),document.addEventListener(`mouseleave`,()=>{this.locked||(this.previousMouse=null,this.buttons=0)},{signal:i}),document.addEventListener(`mousemove`,e=>{this.active&&!this.usingTouch&&(this.locked?(this.dx+=e.movementX,this.dy+=e.movementY):(this.previousMouse&&(this.dx+=e.clientX-this.previousMouse.x,this.dy+=e.clientY-this.previousMouse.y),this.previousMouse={x:e.clientX,y:e.clientY}))},{signal:i}),document.addEventListener(`pointerdown`,t=>{if(t.pointerType===`mouse`&&this.contacts.size||(this.setTouch(t.pointerType!==`mouse`),!this.active||!(t.target instanceof Element)))return;this.usingTouch&&document.pointerLockElement===e&&(this.buttons=this.dx=this.dy=0,this.unlockPointer());let n=t.target.closest(`[data-flight]`);if(!n&&(!this.usingTouch||t.target!==e))return;t.preventDefault();let r=n?.dataset.flight??`aim`;if(r===`pause`)return this.pause();if(r===`view`)return this.switchView();if(r===`reset`)return this.tutorial?.();r===`cutter`&&this.trigger(1),r===`pulse`&&this.trigger(2);let i=n??e;this.contacts.set(t.pointerId,{control:r,node:i,x:t.clientX,y:t.clientY}),document.pointerLockElement||i.setPointerCapture(t.pointerId),i.dataset.pressed=``,r===`move`&&this.moveStick(i,t)},a),document.addEventListener(`pointermove`,e=>{e.pointerType===`mouse`&&(e.movementX||e.movementY)&&this.setTouch(!1);let t=this.contacts.get(e.pointerId);if(t&&(t.control===`move`&&this.moveStick(t.node,e),t.control===`aim`)){let n=1320/Math.min(innerWidth,innerHeight);this.dx+=(e.clientX-t.x)*n,this.dy+=(e.clientY-t.y)*n,t.x=e.clientX,t.y=e.clientY}},a);let o=e=>this.releaseContact(e.pointerId);document.addEventListener(`pointerup`,o,a),document.addEventListener(`pointercancel`,o,a),document.addEventListener(`lostpointercapture`,o,a)}setTouch(e){this.contacts.size||this.usingTouch===e||(document.documentElement.classList.toggle(`touch`,e),this.previousMouse=null,this.buttons=0)}moveStick(e,t){let n=e.getBoundingClientRect(),r=n.width/6,i=t.clientX-n.left-n.width/2,a=t.clientY-n.top-n.height/2,o=Math.max(1,r,Math.hypot(i,a));this.stickX=i/o,this.stickY=a/o,e.style.setProperty(`--move-x`,this.stickX*r+`px`),e.style.setProperty(`--move-y`,this.stickY*r+`px`)}releaseContact(e){let t=this.contacts.get(e);if(!t)return;this.contacts.delete(e);let{node:n,control:r}=t;n.hasPointerCapture(e)&&n.releasePointerCapture(e),delete n.dataset.pressed,r===`move`&&(this.stickX=this.stickY=0,n.style.removeProperty(`--move-x`),n.style.removeProperty(`--move-y`))}held(e){for(let t of this.contacts.values())if(t.control===e)return!0;return!1}trigger(e){this.tap=e,this.tapTime=1/60}async lock(){if(!(this.locked||this.usingTouch))try{await this.canvas.requestPointerLock?.()}catch{}}unlockPointer(){this.locked=!1,document.pointerLockElement===this.canvas&&document.exitPointerLock()}clearInput(){this.keys.clear(),this.previousMouse=null,this.dx=this.dy=this.buttons=0,this.tap=this.tapTime=this.turnTime=0;for(let e of this.contacts.keys())this.releaseContact(e)}reset(e){this.clearInput(),this.deaths=e.respawn?-1:e.deaths,this.aim.copy(e.rot)}resume(e,t){this.reset(e),this.active=!0,this.tutorial=t,this.canvas.classList.add(`in-flight`),this.canvas.focus({preventScroll:!0}),this.lock()}stop(){this.active=!1,this.unlockPointer(),this.tutorial=void 0,this.clearInput(),this.canvas.classList.remove(`in-flight`)}get scores(){return this.keys.has(`Tab`)||this.held(`scores`)}sample(e,t){if(!this.active)return null;if(e.respawn>0||this.deaths!==e.deaths){if(this.dx=this.dy=0,this.tap=this.turnTime=0,this.deaths=e.respawn?-1:e.deaths,e.respawn)return null;this.aim.copy(e.rot)}let n=e=>Number(this.keys.has(e)),r=.0024*this.settings.sensitivity;this.previousMouse&&!this.usingTouch&&(this.dx+=nn(this.previousMouse.x,innerWidth)*t*800,this.dy+=nn(this.previousMouse.y,innerHeight)*t*800);let i=n(`ArrowUp`)-n(`ArrowDown`),a=n(`ArrowLeft`)-n(`ArrowRight`);this.turnTime=i||a?this.turnTime+t:0;let o=t*(.65+1.6*Math.max(0,Math.min(1,(this.turnTime-.08)/.25))),s=i*o+this.dy*r*(this.settings.invertY?1:-1),c=a*o-this.dx*r,l=(n(`KeyQ`)-n(`KeyE`))*2.4*t;this.dx=this.dy=0,this.delta.setFromEuler(this.angles.set(s,c,l)),this.aim.multiply(this.delta).normalize(),this.current.copy(e.rot);let u=this.aim.angleTo(this.current);u>.8&&this.aim.rotateTowards(this.current,u-.8);let d=this.keys.has(`ShiftLeft`)||this.keys.has(`ShiftRight`)||this.held(`boost`),f=this.keys.has(`ControlLeft`)||this.keys.has(`ControlRight`)||this.keys.has(`KeyC`)||this.held(`down`),p=this.keys.has(`Space`)||this.held(`up`),m=this.tap===2||this.buttons&2||this.keys.has(`KeyR`)||this.held(`pulse`),h=this.tap===1||this.buttons&1||this.keys.has(`KeyF`)||this.held(`cutter`);this.tapTime-=t,this.tapTime<=0&&(this.tap=0);let{x:g,y:_,z:v,w:y}=this.aim;return{rot:{x:g,y:_,z:v,w:y},forward:d?1:Math.max(-1,Math.min(1,n(`KeyW`)-n(`KeyS`)-this.stickY)),strafe:Math.max(-1,Math.min(1,n(`KeyD`)-n(`KeyA`)+this.stickX)),lift:Number(p)-Number(f),boost:d,brake:this.keys.has(`KeyX`)||!d&&!p&&!f&&this.held(`move`)&&Math.hypot(this.stickX,this.stickY)<.24,fire:m?2:+!!h}}dispose(){this.stop(),this.teardown.abort()}},an=`sunder.preferences`;function on(){let e={};try{e=JSON.parse(localStorage.getItem(`sunder.preferences`)??`{}`)??{}}catch{}let t=e.settings,n=typeof e.name==`string`?e.name.trim().slice(0,16):``,r=(e,t)=>typeof e==`number`&&e>=0&&e<=1?e:t;return{name:n||`Pilot ${Math.floor(Math.random()*1e3).toString().padStart(3,`0`)}`,tutorialSeen:e.tutorialSeen===!0||void 0,settings:{volume:r(t?.volume,.85),soundtrack:typeof t?.soundtrack==`string`&&Object.hasOwn(Ct,t.soundtrack)?t.soundtrack:wt,music:r(t?.music,.5),sensitivity:t&&t.sensitivity>=.25&&t.sensitivity<=2.5?Number(t.sensitivity):1,quality:t?.quality===`low`||t?.quality===`high`?t.quality:`auto`,reducedMotion:typeof t?.reducedMotion==`boolean`?t.reducedMotion:matchMedia(`(prefers-reduced-motion: reduce)`).matches,invertY:t?.invertY===!0,cockpit:t?.cockpit===!0}}}function sn(e){try{localStorage.setItem(an,JSON.stringify(e))}catch{}}var cn=new I(1,0,0),ln=new I(0,0,1);function un(e,t,n,r){let i=e.matrixWorldInverse.elements,a=Math.max(1,-(i[2]*n.x+i[6]*n.y+i[10]*n.z+i[14])),o=Math.min(1.6,e.position.distanceTo(n)/a);return .5*e.projectionMatrix.elements[5]*t*r*o/a}var dn=class{offset=new I;lowerEdge=new I;inverse=new o;drift=new I;suspension=new I;boost=0;roll=0;impact=0;wreckTime=0;reset(){this.suspension.setScalar(0),this.boost=this.roll=this.impact=this.wreckTime=0}update(e,t,n,r){let{state:i,localId:a,dt:o,settings:s,events:c}=t,l=i.pilots[a],u=z[l.ship].length,d=s.cockpit&&!l.respawn,f=+!s.reducedMotion,p=z[l.ship],m=this.drift.copy(l.vel).applyQuaternion(this.inverse.copy(l.rot).invert()).multiplyScalar(1/p.speed),h=m.length();m.set(N.clamp(-.94*m.x+.55*l.spin.y,-2.2,2.2),N.clamp(-.48*m.y-.28*l.spin.x,-.85,.58),.04*h+.048*l.drive+(l.boost?.055:0)),l.respawn?this.suspension.setScalar(0):this.suspension.lerp(m,1-Math.exp(-2.5*p.turn*o)),this.boost=N.damp(this.boost,l.boost&&!l.respawn?1:0,l.boost?9:3,o),this.roll=N.damp(this.roll,l.bank,6,o),this.impact*=Math.exp(-8*o);for(let e of c)if(e.kind===`collision`&&e.actor===a&&(this.impact=Math.max(.45,this.impact)),e.target===-a-2&&(e.kind===`kill`&&(this.impact=1.5),e.kind===`shield`&&(this.impact=Math.max(.75,this.impact)),e.kind===`hit`&&(this.impact=Math.max(.26,this.impact))),e.kind===`mine`||e.kind===`kill`){let t=this.offset.copy(e.pos).distanceTo(l.pos);this.impact=Math.max(this.impact,Math.min(.95,e.radius/Math.max(t,1)))}if(e.quaternion.copy(l.rot),e.position.copy(l.pos),e.fov=(d?68:62)+(this.boost*7+Math.min(h,2)*1.6)*f,e.updateProjectionMatrix(),l.respawn>0)this.wreckTime+=o*f,e.rotateY(this.wreckTime*.13),e.rotateX(-.29),e.translateZ(24+this.wreckTime*6);else if(this.wreckTime=0,d)e.translateY(.67),e.translateZ(-.86),e.rotateZ(this.roll*.5*f);else{let t=Math.min(.62*e.aspect,N.clamp(.285*e.aspect,.29,.63)),i=Math.max(u*1.34,n/(1.2*t)+u*.18),a=i*(1+this.suspension.z*f),o=this.roll*.21*f,s=.62*N.smoothstep(e.aspect,.46,1);if(this.offset.set((this.roll*1.25+this.suspension.x)*f*s,.316*i+this.suspension.y*f,a),r){let t=this.lowerEdge.set(0,-1,.82/e.projectionMatrix.elements[5]).applyAxisAngle(ln,o).applyAxisAngle(cn,-Math.atan(this.offset.y/(a+134))),n=t.dot(this.offset);t.applyAxisAngle(ln,f?-l.bank:-.64);let i=0;for(let{center:e,radius:a}of r){let r=t.x*e.x,o=t.y*e.y+t.z*e.z;i=Math.max(i,(f?r:Math.abs(r))+o+1.25*a-n)}this.offset.y-=.5*i,this.offset.z+=1.2*i}e.rotateY(Math.atan(this.offset.x/(this.offset.z+134))),e.rotateX(-Math.atan(this.offset.y/(this.offset.z+134))),e.rotateZ(o),e.position.add(this.offset.applyQuaternion(l.rot))}f&&this.impact>.003&&(e.rotateX(.009*this.impact*Math.sin(97*i.time)),e.rotateY(.007*this.impact*Math.cos(72*i.time))),e.updateMatrixWorld()}},fn=new I,pn=new I,mn={x:0,y:0,z:0},hn={x:0,y:0,z:0},gn=-1,_n;function vn(e){let t=(xt(e.time)+1)*35;if(!(t-e.time>15+1e-8))return(_n!==e.clusters||gn!==t)&&(_n=e.clusters,gn=t,St({...e,time:t,hotZone:{...e.hotZone,pos:hn}})),hn}function yn(e,t,n,r){let i=Math.hypot(n.pos.x,n.pos.y,n.pos.z)-640,a=66/(640+Math.max(0,i)+60),o=t.matrixWorldInverse,s=fn.copy(n.pos).applyMatrix4(o),c=e=>pn.copy(e).applyMatrix4(o).sub(s).multiplyScalar(a),l=(t,n,r)=>{e.beginPath(),e.arc(t,n,r,0,2*Math.PI)};e.save(),e.lineWidth=1,l(0,0,69),e.clip(),e.strokeStyle=`#bcdfff45`;let u=c(mn);l(u.x,u.z,640*a),e.stroke();let{x:d,z:f}=c(r.hotZone.pos),p=r.hotZone.radius*a,m=vn(r);if(m){let t=c(m),n=t.x-d,r=t.z-f,i=Math.hypot(n,r);if(i>p*.5){if(e.save(),i>2*p){let a=p/i;e.strokeStyle=`#ffb64ba6`,e.setLineDash([1,3]),e.beginPath(),e.moveTo(d+n*a,f+r*a),e.lineTo(t.x-n*a,t.z-r*a),e.stroke()}e.strokeStyle=`#ffb64b`,e.globalAlpha*=.8*Math.min(1,i/p-.5),e.setLineDash([3,3]),l(t.x,t.z,p),e.stroke(),e.restore()}}e.fillStyle=`#ffae302f`,e.strokeStyle=`#ffb64b`,l(d,f,p),e.fill(),e.stroke(),e.fillStyle=`#daeffc87`;for(let t of r.rocks){if(t.respawn)continue;let n=c(t.pos);t.rare?(e.fillStyle=`#85adff`,e.fillRect(n.x-1.35,n.z-1.35,2.7,2.7),e.fillStyle=`#daeffc87`):e.fillRect(n.x-.8,n.z-.8,1.6,1.6)}for(let t of r.pilots){if(t===n||t.respawn)continue;let r=c(t.pos),i=r.z-Math.max(-13,Math.min(r.y*.38,13)),a=t.team===n.team;e.fillStyle=e.strokeStyle=a?`#65f7de`:`#ff695b`,Math.abs(r.z-i)>2&&(e.globalAlpha=.48,e.beginPath(),e.moveTo(r.x,r.z),e.lineTo(r.x,i),e.stroke(),e.globalAlpha=1),a?l(r.x,i,1.8):(e.beginPath(),e.moveTo(r.x,i-2.8),e.lineTo(r.x+2.6,i+1.8),e.lineTo(r.x-2.6,i+1.8)),e.fill()}e.restore()}var bn=class extends w{last=new I;lastScale=0;constructor(){super(0xffe6c6,0),this.castShadow=!0,this.target.position.set(0,-.074,-.79);let{shadow:e}=this,{camera:t}=e;t.left=t.bottom=-1.5,t.right=t.top=1.5,t.near=.5,t.far=3.5,t.updateProjectionMatrix(),e.autoUpdate=!1,e.bias=-35e-6,e.normalBias=55e-5,e.radius=.86}update(e,t,n,r){let i=.08+.92*N.smoothstep(-e.z,-.78,.29);this.intensity=5.24*t*i*N.smoothstep(e.y,-.26,.19),this.position.copy(this.target.position).addScaledVector(e,2);let{shadow:a}=this,o=r===`low`?512:r===`high`?1024:768;(a.needsUpdate||!a.map||n!==this.lastScale||o!==a.mapSize.x||this.intensity>.001&&e.distanceToSquared(this.last)>1e-7)&&(a.mapSize.setScalar(o),a.needsUpdate=!0,this.last.copy(e),this.lastScale=n)}invalidate=()=>{this.shadow.map?.dispose(),this.shadow.map=null}},xn=6371,Sn=108,Cn=6479,wn=[.005802,.013558,.0331],Tn=[65e-5,.001881,85e-6],En=.003996,Dn=.00444,On=.8,kn=64,An=40,jn=48,Mn=120,Nn=64,Pn=-.125;function Fn(e){return-Math.sqrt(e*(2*xn+e))/(xn+e)}function In(){let e=new Float32Array(10240);for(let t=0;t<An;++t){let n=Sn*(t/39)**2,r=xn+n,i=Fn(n);for(let n=0;n<kn;++n){let a=r*(i+(1-i)*(n/63)**2),o=Math.sqrt(a**2+Cn**2-r**2)-a,s=0,c=0,l=0;for(let e=0;e<48;++e){let t=(e+.5)/48,n=t*t*o,i=2*t*o/48,u=Math.sqrt(r*r+n*(2*a+n))-xn;s+=Math.exp(-u/8)*i,c+=Math.exp(-u/1.2)*i,l+=Math.max(0,1-Math.abs(u-25)/15)*i}let u=(t*kn+n)*4;for(let t=0;t<3;++t)e[u+t]=Math.exp(-wn[t]*s-Dn*c-Tn[t]*l)}}return e}function Ln(e,t,n){let r=new Float32Array(30720),i=xn/Math.sqrt(1-t**2),a=new Float64Array(Nn),o=new Float64Array(Nn),s=new Float64Array(Nn);for(let t=0;t<Mn;++t){let c=t<jn,l=(t-jn)/71,u=c?xn+Sn*(1-t/47):xn*Math.sqrt(1-l**2),d=Math.sqrt(i**2-u**2),f=Math.sqrt(Cn**2-u**2),p=d-f,m=d+(c?f:-6371*l);for(let e=0;e<Nn;++e){let t=Pn+1.125*e/63,r=(n*d+t*Math.sqrt(1-n**2)*u)/i;a[e]=r,o[e]=3*(1+r*r)/(16*Math.PI);let c=On;s[e]=o[e]*(2*(1-c*c)/2.64)/(1.6400000000000001-2*c*r)**1.5}let h=[1,1,1],g=[0,0,0];for(let l=0;l<32;++l){let f=(l+.5)/32,_=p+(m-p)*(c?f:f*(2-f)),v=(m-p)/32*(c?1:2*(1-f)),y=Math.sqrt(u*u+(_-d)**2),b=y-xn,x=Fn(b),S=Math.exp(-b/8),C=Math.exp(-b/1.2),w=Math.max(0,1-Math.abs(b-25)/15);for(let e=0;e<3;++e){let t=wn[e]*S+Dn*C+Tn[e]*w,n=Math.exp(-t*v);g[e]=h[e]*(1-n)/t,h[e]*=n}let T=Math.sqrt(b/Sn)*39,E=Math.min(38,Math.floor(T)),ee=T-E;for(let c=0;c<Nn;++c){let l=(_*a[c]-i*n)/y;if(l<=x)continue;let u=Math.sqrt((l-x)/(1-x))*63,d=Math.min(62,Math.floor(u)),f=u-d,p=4*(E*kn+d),m=p+256,h=4*(c*Mn+t),v=C*s[c]*En,b=S*o[c];for(let t=0;t<3;++t){let n=e[p+t]*(1-f)+e[p+4+t]*f,i=e[m+t]*(1-f)+e[m+4+t]*f,a=n*(1-ee)+i*ee;r[h+t]+=g[t]*a*(wn[t]*b+v)}}}for(let e=0;e<Nn;++e)r[4*(e*Mn+t)+3]=h[1]}return r}function Rn(e,t,n){let r=Uint16Array.from(e,_e.toHalfFloat),i=new A(r,t,n,d,x);return i.magFilter=i.minFilter=de,i.needsUpdate=!0,i}function zn(e,t){let n=In(),r=Ln(n,e,t),i=xn/Math.sqrt(1-e**2);return{extinction:Rn(n,kn,An),radiance:Rn(r,Mn,Nn),starlight(e){if(e<=0)return 1;let t=i*Math.sqrt(1-e**2)-xn;if(t>=Sn)return 1;let n=Math.min(47,Math.round((1-t/Sn)*47));return r[4*n+3]}}}var Bn=`
uniform sampler2D extinction, radiance;
const float radius = ${xn}.;
const float airHeight = ${Sn}.;

float grazing(float h) {
  return -sqrt(h * (2. * radius + h)) / (radius + h);
}

vec3 transmittance(float mu, float h) {
  float limit = grazing(h);
  vec2 index = sqrt(vec2(max(0., mu - limit) / (1. - limit), h / airHeight));
  vec2 size = vec2(textureSize(extinction, 0));
  return textureLod(extinction, (.5 + index * (size - 1.)) / size, 0.).rgb;
}

vec3 sunlight(float mu, float h) {
  float limit = grazing(h);
  return transmittance(mu, h) * smoothstep(limit - .005, limit + .005, mu);
}

vec4 scattering(float h, float groundCos, float azimuthCos) {
  float x = h > 0. ? 47. * (1. - h / airHeight)
    : ${jn}. + 71. * groundCos;
  float y = 63. * (azimuthCos - (${Pn})) / 1.125;
  return textureLod(radiance, (vec2(x, y) + .5) / vec2(textureSize(radiance, 0)), 0.);
}

// Integrated path lengths in two thin, emitting shells, in km. At night,
// a grazing view compresses both bands to a few pixels above the limb.
vec3 airglow(float impact2, float pixel) {
  vec4 shell = radius + vec4(86., 90., 95., 100.);
  // Average the square-root chord across a pixel to avoid a flickering
  // line when a very thin layer moves across the screen during a roll.
  vec4 q = shell * shell - impact2;
  float width = 2. * radius * max(.5, pixel);
  vec4 hi = max(vec4(0.), q + width);
  vec4 lo = max(vec4(0.), q - width);
  vec4 lengthToEdge = (hi * sqrt(hi) - lo * sqrt(lo)) / (3. * width);
  float sodium = lengthToEdge.y - lengthToEdge.x;
  float oxygen = lengthToEdge.w - lengthToEdge.z;
  return sodium * vec3(.000168,.000056,.000014)
    + oxygen * vec3(.000006,.000105,.000067);
}
`,Vn=`
// The low deck and high cirrus advect separately across the visible cap.
// Projecting about the sub-observer meridian keeps both poles out of frame.
vec2 weatherUV(vec3 n) {
  vec3 x = normalize(vec3(-planet.y, planet.x, 0.));
  vec3 y = cross(planet, x);
  vec2 p = vec2(dot(n, x), dot(n, y));
  return vec2(.295 + time * .000011, .498) + p * vec2(.99, 1.73) / (1. + 2.8 * dot(p, p));
}
`,Hn=`
${Vn}
const float cloudBase = 2.4;
const float lowDeck = 5.;
const float crown = 8.6;
const float cirrus = 11.;

float highCloud(vec3 n) {
  vec2 uv = weatherUV(n) * vec2(2.77, -2.35) + vec2(.17 + .000078 * time, .41);
  return texture2D(weather, uv).r;
}

// Distance from a point at height h to the next shell along the solar ray.
// Curvature limits shadow length even when the sun is just above the sea.
vec3 towardSun(vec3 n, float h, float nextHeight) {
  float r = radius + h;
  float m = max(grazing(h), dot(n, solar)) * r;
  float s = sqrt(m * m + (nextHeight - h) * (2. * r + nextHeight - h)) - m;
  return normalize(r * n + solar * s);
}

float fresnel(float c) {
  const float waterIndex = 1.333;
  float refracted = sqrt(1. - (1. - c * c) / (waterIndex * waterIndex));
  float s = (c - waterIndex * refracted) / (c + waterIndex * refracted);
  float p = (waterIndex * c - refracted) / (waterIndex * c + refracted);
  return .5 * (s * s + p * p);
}

// Smith masking for a Beckmann slope distribution, Walter et al. (2007).
float masking(float cosine, float variance) {
  float a = cosine * inversesqrt(max(.000001, variance * (1. - cosine * cosine)));
  if (a >= 1.6) return 1.;
  return a * (3.535 + 2.181 * a) / (1. + a * (2.276 + 2.577 * a));
}

float sunglint(vec3 n, vec3 d, float viewCos, float sunCos, float wind) {
  if (sunCos <= 0.) return 0.;
  vec3 halfVector = normalize(solar - d);
  float slopeCos = max(.1, dot(n, halfVector));
  float c2 = slopeCos * slopeCos;
  // Cox–Munk mean square slope for an isotropic ocean, wind in m/s.
  float variance = .003 + .00512 * wind;
  float probability = exp((c2 - 1.) / (c2 * variance)) / (3.141593 * variance * c2 * c2);
  float visible = masking(viewCos, variance) * masking(sunCos, variance);
  return fresnel(dot(solar, halfVector)) * probability * visible / (4. * max(.001, viewCos));
}

vec3 atHeight(vec3 tangent, vec3 d, float impact2, float h) {
  float shell = radius + h;
  return normalize(tangent - d * sqrt(max(0., shell * shell - impact2)));
}

// Approximate the fraction of path radiance left in front of a cloud using
// the optical thickness between that layer and the camera in each channel.
vec3 foreground(vec3 light, vec3 layerT, vec3 seaT) {
  return light * clamp((1. - layerT) / max(vec3(.001), 1. - seaT), 0., 1.);
}

// The same bank shadows the sea and the air above it. At a low solar
// elevation, the shadow in the air is closer to the cloud than its image
// on the water. Keep the indirect light after each layer enters night.
vec3 seaLight(vec3 sea, vec3 foot, vec3 d, float viewCos, float sunCos,
              vec3 seaT, vec3 air, float thinShadow) {
  float day = smoothstep(-.15, .06, sunCos);
  vec3 water = vec3(.002,.005,.012) + vec3(.008,.028,.061) * day;
  if (sunCos <= -.016) return water * .79 * seaT + .87 * air;

  float shadow = texture2D(weather, weatherUV(towardSun(sea, 0., lowDeck)), .42).r;
  float shaft = texture2D(weather, weatherUV(towardSun(foot, cloudBase, lowDeck)), 1.25).r;
  float direct = (1. - .979 * smoothstep(.045, .645, shadow)) * (1. - .39 * thinShadow);
  float through = smoothstep(.10, .26, viewCos) * smoothstep(.105, .68, shaft);
  float airLight = smoothstep(-.016, .043, dot(foot, solar));
  float surfaceLight = smoothstep(0., .045, sunCos);
  float nearSea = mix(.91, .83 + .17 * direct, surfaceLight);
  float skyLight = mix(.87, nearSea - .275 * through, airLight);

  float wind = 3.8 + 8.5 * texture2D(weather, weatherUV(sea) * vec2(12., 22.)).r;
  float glint = sunglint(sea, d, viewCos, sunCos, wind);
  water *= mix(.79, .53 + .47 * direct, surfaceLight);
  water += vec3(6.6,5.9,5.2) * sunlight(sunCos, 0.) * glint * direct;
  return water * seaT + air * skyLight;
}

// Near the horizon a pixel covers a long strip of the weather map.
// Split it along the projected planet radius and filter each half.
vec2 bankDensity(vec2 uv, vec2 radial) {
  vec2 x = dFdx(uv), y = dFdy(uv);
  vec2 halfSpan = .5 * (x * radial.x + y * radial.y);
  vec2 width = y * radial.x - x * radial.y;
  return vec2(textureGrad(weather, uv - .5 * halfSpan, halfSpan, width).r,
              textureGrad(weather, uv + .5 * halfSpan, halfSpan, width).r);
}

vec3 ocean(vec3 d, vec3 tangent, float impact2, float altitude, float pixel,
           vec3 air, vec3 background) {
  vec3 sea = atHeight(tangent, d, impact2, 0.);
  vec3 low = atHeight(tangent, d, impact2, lowDeck);
  vec3 high = atHeight(tangent, d, impact2, cirrus);
  float sunCos = dot(sea, solar);
  float viewCos = max(.001, -dot(sea, d));
  vec3 seaT = transmittance(viewCos, 0.);
  vec3 upperSun = sunlight(dot(high, solar), cirrus);

  // The unlit side needs only a silhouette and the high veil.
  vec2 uv = weatherUV(low);
  vec2 radial = vec2(dFdx(altitude), dFdy(altitude));
  radial = dot(radial, radial) > .000001 ? normalize(radial) : vec2(0., 1.);
  vec2 base = bankDensity(uv, radial);
  float cloud = dot(base, vec2(.5));
  float fine = texture2D(weather, uv * vec2(4.7, 3.9) + .13, .12).r;
  float cover = smoothstep(.09, .86, cloud * (.98 + .50 * fine))
    * (1. - smoothstep(lowDeck - pixel, lowDeck + pixel, altitude));
  float height = lowDeck;
  float ambient = .888;
  vec3 bank = low;
  vec3 direct = vec3(0.);
  float thinShadow = 0.;
  vec3 foot = atHeight(tangent, d, impact2, cloudBase);
  if (sunCos > -.072) {
    // At a shallow viewing angle the ray crosses three different parts of
    // the weather field on the way down. Only dense clouds reach the crown.
    vec3 peak = atHeight(tangent, d, impact2, crown);
    vec3 mass = vec3(dot(bankDensity(weatherUV(foot), radial), vec2(.5)), cloud,
                     dot(bankDensity(weatherUV(peak), radial), vec2(.5)));
    vec3 opacity = smoothstep(vec3(.095,.21,.405), vec3(.58,.68,.82),
                              mass + .18 * (fine - .21)) * vec3(.53,.78,.94);
    vec3 heights = vec3(cloudBase, lowDeck, crown);
    opacity *= 1. - smoothstep(heights - pixel, heights + pixel, vec3(altitude));
    // Integrate front to back. Use the visible mass at each height to
    // calculate the point where light leaves the cloud toward the camera.
    opacity.x *= 1. - opacity.y;
    opacity.xy *= 1. - opacity.z;
    float dawn = smoothstep(-.072, -.025, sunCos);
    opacity = mix(vec3(0., cover, 0.), opacity, dawn);
    cover = dot(opacity, vec3(1.));
    vec3 weight = opacity / max(.001, cover);
    height = lowDeck + dot(heights - lowDeck, weight);
    bank = atHeight(tangent, d, impact2, height);

    // Compare the local slope and the next ridge toward the sun. The ray
    // rises by roughly L times the local solar elevation over distance L.
    const float nearKm = 6., farKm = 24.;
    vec2 nearUV = weatherUV(normalize(low + solar * (nearKm / radius)));
    vec2 farUV = weatherUV(normalize(low + solar * (farKm / radius)));
    vec2 nearMass = bankDensity(nearUV, radial);
    vec2 farMass = bankDensity(farUV, radial);
    vec2 relief = base - nearMass + .145 * (fine - .21);
    float incidence = dot(bank, solar);
    // The central part of the opacity profile rises about 10.7 km
    // per unit of weather density. Compare all heights in density units.
    float slope = incidence / 10.7;
    vec2 rise = max(nearMass - base - nearKm * slope, farMass - base - farKm * slope);
    vec2 clearPath = 1. - .76 * smoothstep(.005, .205, rise);
    vec2 exposure = mix(clearPath, vec2(1.), .64 * weight.z);
    vec2 face = clamp(1. + 6.05 * relief, .18, 2.8);
    thinShadow = highCloud(towardSun(low, lowDeck, cirrus));
    // Forward scattering at the sunward edge. Henyey-Greenstein with
    // g = .4, normalized at a scattering cosine of .9.
    float phase = .44 / (1.16 - .8 * dot(d, solar));
    vec2 rim = smoothstep(.045, .26, relief) * (.44 + .56 * weight.z) * phase * sqrt(phase);
    // Average reflected light after shading each half of the footprint.
    ambient = mix(.888, .59 + dot(.24 * face + .22 * exposure, vec2(.5)), dawn);
    vec3 beam = sunlight(incidence, height);
    direct = (.53 * beam * dot(face, exposure) + .57 * upperSun * dot(rim, exposure))
      * (1. - .54 * thinShadow);
  }
  vec3 surface = seaLight(sea, foot, d, viewCos, sunCos, seaT, air, thinShadow);
  vec3 color = mix(surface, background + air, smoothstep(-pixel, pixel, altitude));
  float fill = smoothstep(-.154, .046, dot(bank, solar));
  vec3 indirect = vec3(.006,.011,.021) + vec3(.074,.131,.206) * fill;
  vec3 bankT = transmittance(max(0., -dot(bank, d)), height);
  vec3 deck = (indirect * ambient + direct) * bankT + foreground(air, bankT, seaT);
  color = mix(color, deck, cover);

  vec3 highT = transmittance(max(0., -dot(high, d)), cirrus);
  vec3 ice = (indirect + 1.15 * upperSun) * highT + foreground(air, highT, seaT);
  float wisp = highCloud(high);
  float veil = .39 * wisp * wisp * (1. - smoothstep(cirrus - pixel, cirrus + pixel, altitude));
  return mix(color, ice, veil);
}
`,Un=`
varying vec3 ray;
void main() {
  vec2 slope = (position.xy + projectionMatrix[2].xy) /
      vec2(projectionMatrix[0][0], projectionMatrix[1][1]);
  ray = vec3(slope, -1.) * mat3(viewMatrix);
  gl_Position = vec4(position.xy, 1., 1.);
}`,Wn=`
varying vec3 ray;
uniform vec3 solar, planet, moon;
uniform float time, visibility, aperture, cosPlanet, cosMoon, night;
uniform sampler2D galaxy, weather, lunar;

// Analytic derivatives avoid a low-resolution seam where longitude wraps.
vec2 angularGradient(vec3 g, vec3 delta) {
  float radius2 = max(.000001, dot(g.xz, g.xz));
  float longitude = (g.z * delta.x - g.x * delta.z) / radius2;
  return vec2(longitude * .15915494, delta.y * inversesqrt(radius2) * .31830989);
}

vec3 milkyWay(vec3 d) {
  vec3 up = normalize(vec3(-.4, 1., .19));
  vec3 center = normalize(vec3(.20, .27, -1.));
  vec3 across = normalize(cross(center, up));
  vec3 g = vec3(dot(d, across), dot(d, up), dot(d, cross(up, across)));
  vec2 uv = vec2(atan(g.x, g.z) * .15915494, asin(clamp(g.y, -1., 1.)) * .31830989) + .5;
  vec3 light = textureGrad(galaxy, uv, angularGradient(g, dFdx(g)), angularGradient(g, dFdy(g))).rgb;
  vec3 power = light * light;
  power *= power * light;
  float dust = max(.0, light.r - light.b);
  vec3 band = power * vec3(.052, .143, .305);
  band += vec3(.086, .022, .004) * power.r * smoothstep(.075, .27, dust);
  float core = smoothstep(.44, .82, light.g);
  float metering = mix(.075, .49, night) * (1. - .74 * smoothstep(.83, .99, dot(d, solar)));
  return vec3(.00032, .00051, .00094) + band * mix(.31, 1.07, core) * metering;
}

${Bn}
${Hn}

vec3 lunarSurface(vec3 n) {
  vec2 uv = vec2(atan(n.x, -n.z) * .15915494 + .82, asin(n.y) * .31830989 + .5);
  vec3 regolith = texture2D(lunar, uv).rgb;
  vec3 average = texture2D(lunar, uv, 2.).rgb;
  float relief = clamp(1. + 2.5 * (regolith.r - average.r), .45, 1.35);
  float incidence = max(0., dot(n, solar));
  vec3 day = vec3(.71, .58, .48) * pow(incidence, .64) * relief;
  vec3 planetshine = vec3(.018, .033, .059) * (.4 + .6 * max(0., dot(n, planet)));
  return vec3(.004, .006, .012) + regolith * regolith * (day + planetshine);
}

void main() {
  vec3 d = normalize(ray);
  float center = dot(d, planet);
  float observer = radius * inversesqrt(1. - cosPlanet * cosPlanet);
  vec3 tangent = (d * center - planet) * observer;
  float impact2 = dot(tangent, tangent);
  float altitude = sqrt(impact2) - radius;
  float satellite = dot(d, moon);
  float pixel = max(.001, .5 * fwidth(altitude));
  float moonPixel = max(1e-6, fwidth(satellite));
  vec3 color = milkyWay(d);

  if (satellite > cosMoon - moonPixel) {
    float chord = sqrt(max(0., satellite * satellite - cosMoon * cosMoon));
    vec3 n = normalize(d * (satellite - chord) - moon);
    color = mix(color, lunarSurface(n), smoothstep(cosMoon - moonPixel, cosMoon + moonPixel, satellite));
  }
  if (center > 0. && altitude < airHeight) {
    float phase = dot(planet, solar);
    float azimuthCos = (dot(d, solar) - center * phase)
      * inversesqrt(max(1.e-7, (1. - center * center) * (1. - phase * phase)));
    float groundCos = sqrt(max(0., 1. - impact2 / (radius * radius)));
    vec4 path = scattering(altitude, groundCos, azimuthCos);
    vec3 air = path.rgb * vec3(7.6, 14.6, 17.4);
    // Faint indirect light still reaches the atmosphere in shadow.
    air += vec3(.006,.014,.028) * (1. - path.a);
    if (night > .01) {
      float visibleHalf = .5 + .5 * smoothstep(-pixel, pixel, altitude);
      air += airglow(impact2, pixel) * (night * visibleHalf);
    }
    color *= path.a;
    float transmittedRed = color.r;
    if (altitude < cirrus + pixel) {
      color = ocean(d, tangent, impact2, altitude, pixel, air, color);
    } else {
      color += air;
    }
    // Broaden the green response of the three spectral samples. Long paths
    // through ozone otherwise give neutral clouds a magenta cast.
    color.g += .145 * max(0., color.r - transmittedRed);
    // Keep a narrow bright limb above the darker cloud deck.
    color *= mix(vec3(.42,.48,.55), vec3(.92,.97,1.), smoothstep(0., 32., altitude));
  }

  // Extinction thins quickly above the weather. Resolve the blue fringe
  // with the pixel footprint and fade it across the terminator.
  if (center > 0. && abs(altitude - 24.) < 80.) {
    float sunward = smoothstep(-.16, .37, dot(normalize(tangent), solar));
    float sigma = sqrt(110. + pixel * pixel);
    float h = (altitude - 24.) / sigma;
    color += vec3(.038, .17, .41) * sunward * exp(-h * h) * (10.5 / sigma);
  }
  float angle = length(d - solar);
  float disc = 1. - smoothstep(.005, .0075, angle);
  float glow = .00055 / (.000081 + angle * angle);
  color += vec3(1., .866, .705) * (disc * 11. + glow * visibility * mix(.15, 1., aperture));
  gl_FragColor = vec4(color, 1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,Gn=`
attribute vec3 params;
uniform float pixelRatio, night;
varying vec2 star;
void main() {
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
  gl_Position = p.xyww;
  // Keep the Gaussian broad enough to sample during a turn. Conserve total
  // energy when its projected diameter falls below the pixel filter width.
  float size = params.y * pixelRatio * 6.;
  gl_PointSize = max(size, 6.35);
  star = params.xz;
  float exposure = mix(.105 + .18 * star.x * star.x, .92, night);
  star.x *= exposure * size * size / (gl_PointSize * gl_PointSize);
}`,Kn=`
varying vec2 star;
void main() {
  vec2 q = gl_PointCoord - .5;
  float r = dot(q,q);
  float falloff = exp(-80. * r) + exp(-19. * r) * .19 * star.x;
  vec3 color = mix(vec3(.54,.75,1.), vec3(1.,.72,.47), smoothstep(.42,.88,star.y));
  gl_FragColor = vec4(color, star.x * falloff);
  #include <colorspace_fragment>
}`;function qn(){let e=[],t=[],n=[],r=[[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]];for(let[i,a,o,s,c,l,u]of[[0,1,.8,.8,1,1,1],[1,1,1.85,.052,1,1,1],[2,.56,.052,.052,.012,.036,.048],[2,.51,.036,.036,.046,.026,.008],[2,.848,.012,.012,.15,.081,.02],[2,.836,.031,.031,.055,.027,.014],[2,.79,.009,.009,.08,.069,.032],[2,.705,.025,.025,.03,.057,.086],[2,-.36,.105,.105,.016,.023,.012],[2,-.38,.076,.076,.012,.007,.002],[2,-.83,.168,.168,.012,.018,.028],[3,-.82,.25,.25,.012,.007,.003]])for(let[d,f]of r)e.push(d,f,i),t.push(a,o,s),n.push(c,l,u);let i=new M;return i.setAttribute(`position`,new F(e,3)),i.setAttribute(`shape`,new F(t,3)),i.setAttribute(`tint`,new F(n,3)),i}var Jn=`
uniform vec2 source;
uniform float visibility, aspect;
uniform sampler2D sunMask;
uniform bool checkMask;
attribute vec3 shape, tint;
varying vec2 p;
varying float kind;
varying vec4 light;
// Each filtered sample covers four texels of the 8x8 mask. Omit the
// corners to integrate the circular solar disk in twelve taps.
float transmission() {
  if (!checkMask) return 1.;
  float sum = 0.;
  for (int i = 0; i < 4; ++i) for (int j = 0; j < 4; ++j) {
    vec2 uv = (vec2(i,j) + .5) * .25;
    if (length(uv - .5) < .5) sum += textureLod(sunMask, uv, 0.).a;
  }
  return 1. - sum / 12.;
}
void main() {
  kind = position.z;
  vec2 offset = position.xy * shape.yz;
  p = kind == 2. ? position.xy : offset;
  vec2 offscreen = max(abs(source) - vec2(aspect,1.), 0.);
  float strength = visibility * transmission() * (1. - smoothstep(.004, .46, length(offscreen)));
  if (kind >= 2.) strength *= smoothstep(.04, .6, dot(source,source));
  light = vec4(tint, strength);
  vec2 view = source * shape.x + offset;
  gl_Position = vec4(view.x / aspect, view.y, 0., 1.);
}`,Yn=`
varying vec2 p;
varying float kind;
varying vec4 light;

vec3 diffraction() {
  float r = length(p);
  float angle = atan(p.y, p.x + 1.e-6);
  float narrow = cos(5. * angle + .17);
  float fine = .5 + .5 * sin(37. * angle - .9) * cos(18. * angle);
  float rays = .29 * pow(abs(narrow), 10.) + .28 * fine * fine;
  rays *= .69 + .31 * sin(13. * angle + 1.) * cos(2. * angle);
  return vec3(1.,.9,.76) * (rays * exp(-14.6 * r) + .124 * exp(-7.3 * r));
}

vec3 streak() {
  if (dot(p, p) >= 1.85 * 1.85) return vec3(0.);
  vec3 glow = vec3(.39,.55,1.) * .19 * exp(-129. * abs(p.y) - 1.65 * abs(p.x));
  glow += vec3(1.,.87,.63) * .52 * exp(-349. * abs(p.y) - 3.9 * abs(p.x));
  glow += vec3(1.,.78,.53) * .16 * exp(-136. * abs(p.y) - 9. * abs(p.x));
  return glow;
}

void main() {
  vec3 color;
  if (kind < .5) color = diffraction();
  else if (kind < 1.5) color = streak();
  else if (kind < 2.5) {
    vec2 q = abs(p);
    float boundary = max(max(q.x, q.y), (q.x + q.y) * .707107);
    color = light.rgb * (1. - smoothstep(.83, 1., boundary));
  } else {
    color = light.rgb * exp(-97. * abs(length(p) - .21));
  }
  gl_FragColor = vec4(color, light.a);
}`,q=new I(ft.x,ft.y,-1).normalize(),Xn=.6,Zn=new I(.44,-.856,-.269).normalize(),Qn=Math.cos(67*Math.PI/180),$n=new I(.56,.38,1).normalize(),er=Math.cos(6.6*Math.PI/180);function tr(e){let t=U(87),n=[],r=[],i=new I;for(let a=0;a<27e3;++a){let a=t()*Math.PI*2,o=2*t()-1,s=Math.sqrt(1-o*o);i.set(s*Math.sin(a),o,s*Math.cos(a));let c=i.dot(Zn);if(c>Qn||i.dot($n)>er)continue;let l=t()**9,u=(.055+.86*l)*(1-N.smoothstep(i.dot(q),.936,.998));n.push(i.x,i.y,i.z),r.push(u*e(c),.59+.73*l,t())}let a=new M;a.setAttribute(`position`,new F(n,3)),a.setAttribute(`params`,new F(r,3));let o=new h(a,new b({vertexShader:Gn,fragmentShader:Kn,uniforms:{pixelRatio:{value:1},night:{value:0}},transparent:!0,depthWrite:!1,blending:2}));return o.name=`Starlight`,o.frustumCulled=!1,o.renderOrder=-1e3,o.onBeforeRender=e=>{o.material.uniforms.pixelRatio.value=e.getPixelRatio()},o}var nr=class{scene;backdrop;glare;stars;visibility={value:1};center=new pe;projected=new I;solarEye=new v(Xn,1,.6,15e3);sunMask=new ce(8,8,{depthBuffer:!1});checkMask={value:!1};textures;time={value:0};ready;weather;constructor(e){this.scene=e;let t=new he;this.ready=new Promise(e=>{t.onLoad=e});let n=new u(t),r=n.load(`./sky/galaxy.webp`),i=this.weather=n.load(`./sky/weather.webp`),a=n.load(`./sky/lunar.webp`),o=zn(Qn,Zn.dot(q));this.stars=tr(o.starlight),this.textures=[r,i,a,o.extinction,o.radiance],r.wrapS=a.wrapS=i.wrapS=T,i.wrapT=ve,i.anisotropy=4;let s=new M;s.setAttribute(`position`,new F([-1,-1,0,3,-1,0,-1,3,0],3));let c=new b({vertexShader:Un,fragmentShader:Wn,depthWrite:!1,uniforms:{planet:{value:Zn},cosPlanet:{value:Qn},moon:{value:$n},cosMoon:{value:er},solar:{value:q},visibility:this.visibility,aperture:{value:1},time:this.time,galaxy:{value:r},weather:{value:i},lunar:{value:a},extinction:{value:o.extinction},radiance:{value:o.radiance},night:this.stars.material.uniforms.night}});this.backdrop=new P(s,c),this.backdrop.name=`Nysa`,this.backdrop.frustumCulled=!1,this.backdrop.renderOrder=1e3,this.solarEye.lookAt(q),this.solarEye.layers.set(1),this.glare=new P(qn(),new b({vertexShader:Jn,fragmentShader:Yn,transparent:!0,depthWrite:!1,depthTest:!1,blending:2,uniforms:{source:{value:this.center},aspect:{value:1},visibility:{value:1},sunMask:{value:this.sunMask.texture},checkMask:this.checkMask}})),this.glare.name=`Solar diffraction`,this.glare.frustumCulled=!1,this.glare.renderOrder=3e3,e.add(this.backdrop,this.stars,this.glare)}update(e,t,n=1,r=1,i=!1,a=0){if(this.stars.visible=this.backdrop.visible=!i,i){this.glare.visible=!1;return}this.checkMask.value=!1,this.visibility.value=n;let o=this.projected.copy(q).transformDirection(e.matrixWorldInverse),s=this.stars.material.uniforms.night,c=(1-N.smoothstep(-o.z,.08,.83))*(1-.41*a);s.value=this.time.value?N.damp(s.value,c,c>s.value?1.8:7,t):c,this.time.value+=t;let l=o.z<-.05;l&&(o.applyMatrix4(e.projectionMatrix),this.center.set(o.x*e.aspect,o.y),this.glare.material.uniforms.aspect.value=e.aspect),this.backdrop.material.uniforms.aperture.value=r;let u=n*r;this.glare.material.uniforms.visibility.value=u,this.glare.visible=l&&u>.001&&Math.abs(o.x)<1+.5/e.aspect&&Math.abs(o.y)<1.5}occlude(e,t,n,r){if(!r&&!this.glare.visible)return;let i=n.solarCasters(t.position,r);if(!i)return;this.solarEye.position.copy(t.position);let a=e.getRenderTarget(),o=e.getClearAlpha();e.setRenderTarget(this.sunMask),e.setClearAlpha(0);try{e.clear(!0,!1,!1),e.render(i,this.solarEye),this.checkMask.value=!0}finally{e.setClearAlpha(o),e.setRenderTarget(a)}}dispose(){this.sunMask.dispose(),this.scene.remove(this.backdrop,this.stars,this.glare),this.backdrop.geometry.dispose(),this.stars.geometry.dispose(),this.stars.material.dispose(),this.backdrop.material.dispose(),this.glare.geometry.dispose(),this.glare.material.dispose();for(let e of this.textures)e.dispose()}},rr=class{ray=new C;radius=0;batches=[];candidates=[];pad=new k;a=new I;b=new I;c=new I;hit=new I;add(e){let t=e.index,n=e.getAttribute(`position`),r=this.radius*this.radius;for(let i=0;i<t.count;i+=36){let a=Math.min(i+36,t.count),o=new k;for(let e=i;e<a;e++)this.a.fromBufferAttribute(n,t.getX(e)),o.expandByPoint(this.a),r=Math.max(r,this.a.lengthSq());this.batches.push({bounds:o,geometry:e,start:i,end:a})}this.radius=Math.sqrt(r)}overlaps(e){this.candidates.length=0;for(let t of this.batches)this.pad.copy(t.bounds).expandByScalar(e),this.ray.intersectsBox(this.pad)&&this.candidates.push(t);return this.candidates.length>0}blocked(e=0){let{ray:t,a:n,b:r,c:i}=this;for(let{bounds:a,geometry:o,start:s,end:c}of this.candidates){if(!t.intersectsBox(a))continue;let l=o.index,u=o.getAttribute(`position`);for(let a=s;a<c;a+=3)if(n.fromBufferAttribute(u,l.getX(a)),r.fromBufferAttribute(u,l.getX(a+1)),i.fromBufferAttribute(u,l.getX(a+2)),t.intersectTriangle(n,r,i,!0,this.hit)&&this.hit.distanceToSquared(t.origin)>=e*e)return!0}return!1}},ir=Math.tan(N.degToRad(Xn/2)),ar=24,or=Array.from({length:ar},(e,t)=>{let n=ir*Math.sqrt((t+.5)/ar),r=2.39996323*t;return[n*Math.cos(r),n*Math.sin(r)]}),sr=class{model;eye=new v(64,1,.015,3);braces=new rr;axes=[new I,new I,new I];constructor(e){this.model=e,e.traverse(e=>{e instanceof P&&e.material.depthWrite&&e.material.name!==`LightSpill`&&this.braces.add(e.geometry)})}visibility(e,t,n){let{eye:r}=this,i=n.state.pilots[n.localId];r.aspect!==t.aspect&&(r.aspect=t.aspect,r.updateProjectionMatrix()),this.model.scale.x=Math.min(1,t.aspect/.44);let a=!n.settings.reducedMotion,o=n.state.time,s=a?Math.sin(o*1.15)*.0014:0,c=a?i.bank:0;if(r.position.x=N.damp(r.position.x,c*.021,7,n.dt),r.position.y=s,r.position.z=N.damp(r.position.z,a&&i.boost?.034:0,6,n.dt),r.rotation.z=N.damp(r.rotation.z,c*.044,8,n.dt),e.z>=-.05)return 1;let l=this.model.scale.x,u=t.projectionMatrix.elements[5]/r.projectionMatrix.elements[5],{ray:d}=this.braces,[f,p,m]=this.axes;f.copy(e),p.set(-e.z,0,e.x).normalize(),m.crossVectors(p,e);for(let e of this.axes)e.x*=u,e.y*=u,e.applyQuaternion(r.quaternion),e.x/=l;d.origin.copy(r.position),d.origin.x/=l,d.direction.copy(f);let h=ir*r.far*Math.max(u,1/u)/l;if(!this.braces.overlaps(h))return 1;let g=0;for(let[e,t]of or)d.direction.copy(f).addScaledVector(p,e).addScaledVector(m,t),this.braces.blocked()||g++;return g/or.length}},cr=Math.PI*2,lr=q.clone().addScaledVector(Zn,-q.dot(Zn)).normalize().add(Zn).normalize(),ur=[[4,-86,13,-81,25,-21,61,13,104,63,90,69,42,44,35,71,16,71,10,56],[0,-94,8,-36,34,-20,33,-13,10,-17,12,12,49,18,54,-45,70,-42,70,63,52,72,49,26,12,25,8,61],[0,-36,16,-25,21,3,29,-72,59,-73,72,-33,72,57,55,76,33,76,27,45,10,48],[0,-74,26,-66,42,-20,63,-13,63,26,91,51,65,47,58,72,35,72,28,55],[0,-96,17,-32,57,-1,84,-21,101,-66,100,15,69,37,45,31,31,70,13,70,6,55],[0,-70,14,-13,32,2,58,-14,86,-76,75,-4,53,31,28,19,23,78,8,78,8,37],[0,-15,15,0,29,-49,49,-88,59,-47,69,27,55,64,23,76,12,61],[0,-81,28,-42,70,-19,82,43,61,68,32,61,17,78]];function dr(e,t){let n=document.createElement(`canvas`);return n.width=e,n.height=t,n.getContext(`2d`)}function fr(){let e=dr(1024,512),t=`PORT W1.PORT W2.PORT W3.PORT W4.STBD W1.STBD W2.STBD W3.STBD W4.1.2.3.4.5.6.7.8.CAB AIR.FEED.NAV 01.SYS 02.ORE 03.PWR IN.DRIVE.CELL.RIG LOCK.ID.PORT.STBD.BUS A.BUS B.DC 1.DC 2`.split(`.`);e.textAlign=`center`,e.font=`bold 37px Menlo, monospace`,t.forEach((t,n)=>{let r=n>=18&&n<=23;if(e.save(),e.translate(n%4*256,Math.floor(n/4)*64),e.fillStyle=r?`#151a21`:n===24?`#ecb458`:`#dbd8c8`,e.fillRect(0,0,256,64),e.fillStyle=r?`#d9d9c9`:`#171d28`,n===25){let t=U(905);for(let n=20;n<234;n+=3+Math.floor(t()*5))e.fillRect(n,11,1+Math.floor(t()*3),42)}else e.translate(128,45),n>=8&&n<16&&e.scale(3.6,1),e.fillText(t,0,0);e.restore()});let n=new me(e.canvas);return n.colorSpace=ie,n.flipY=!1,n.anisotropy=4,n}function pr(){let e=dr(512,512),t=e.createImageData(512,512),n=U(5764);for(let e=0;e<t.data.length;e+=4){let r=205+n()*49;t.data[e]=t.data[e+1]=t.data[e+2]=r,t.data[e+3]=255}e.putImageData(t,0,0),e.lineWidth=.55,e.strokeStyle=`#303030ac`,e.beginPath();for(let t=0;t<1600;t++){let t=n()*512,r=n()*512,i=n()*cr,a=1+n()**3*21;e.moveTo(t,r),e.lineTo(t+Math.cos(i)*a,r+Math.sin(i)*a)}e.stroke();for(let t=0;t<1e3;t++)e.fillStyle=t%3?`#292929aa`:`#545454aa`,e.fillRect(n()*512,n()*512,1+n()**3*4,.45+n()**4*3);for(let t=0;t<70;t++){e.save(),e.translate(n()*512,n()*512),e.rotate(n()*cr),e.fillStyle=t%3?`#18181836`:`#ffffff8a`;for(let t=0;t<19;t++)e.fillRect(n()*24,n()*9,4+n()**2*35,.29+n()**3);e.restore()}for(let t=0;t<80;t++){e.save(),e.translate(n()*512,n()*512),e.rotate(n()*cr),e.scale(.38+n()*2.4,.1+n()*.28);let r=e.createRadialGradient(0,0,1,0,0,34);r.addColorStop(0,t%3?`#24242428`:`#ffffff73`),r.addColorStop(1,`#00000000`),e.fillStyle=r,e.fillRect(-34,-34,68,68),e.restore()}let r=new me(e.canvas);return r.wrapS=r.wrapT=T,r}function mr(){let e=dr(128,128),t=e.createRadialGradient(64,64,0,64,64,64);return t.addColorStop(0,`#ffffffb0`),t.addColorStop(.21,`#ffffff3b`),t.addColorStop(.5,`#ffffff13`),t.addColorStop(1,`#ffffff00`),e.fillStyle=t,e.fillRect(0,0,128,128),new me(e.canvas)}function hr(e,t,n,r,i){let a=e.getAttribute(`position`),o=e.getAttribute(`uv`),s=[0,0,0],c=[0,0,0],l=0,u=new I;for(let e of i)e.position.set(0,0,0);for(let e of[...n,...r])e.set(0,0,0,0);let d=(e,t,n)=>{e.x=Math.min(e.x,t),e.y=Math.min(e.y,n),e.z=Math.max(e.z,t),e.w=Math.max(e.w,n)};for(let e=0;e<a.count;e++){let f=o.getX(e),p=o.getY(e),m=a.getX(e),h=-a.getZ(e),g=p<2/3?2:+(f>.75&&p<5/6),_=f<.5&&p<1/3?0:m<0?1:2;if(!g||g<s[_])continue;g===2&&(i[_].position.add(u.set(m,a.getY(e),-h)),c[_]++);let v=m*t/h,y=a.getY(e)*t/h;g===2&&p>1/3&&(l=Math.max(l,Math.abs(v))),g>s[_]?(s[_]=g,n[_].set(v,y,v,y),r[_].set(f,p,f,p)):(d(n[_],v,y),d(r[_],f,p))}i.forEach((e,t)=>{e.intensity=c[t]?.014:0,c[t]&&(e.position.divideScalar(c[t]).multiplyScalar(.89),e.position.y-=.035)});for(let e of n)e.z>e.x&&e.w>e.y?e.set((e.x+e.z)*.35,(e.y+e.w)*.235+.056,1/((e.z-e.x)*.76),1/((e.w-e.y)*.72)):e.set(0,0,0,0);return l?l+.065:1/0}function gr(t,n){let r=new P(new e(2,2),new b({transparent:!0,depthWrite:!1,blending:2,uniforms:{display:{value:t},wear:{value:n},panels:{value:[new L,new L,new L]},atlas:{value:[new L,new L,new L]},head:{value:new L},impact:{value:new L(0,0,0,0)},impactTint:{value:new I},light:{value:new I},sunlit:{value:1},aspect:{value:1},halfHeight:{value:1}},vertexShader:`
      varying vec2 screen;
      void main() {
        screen = position.xy;
        gl_Position = vec4(position.xy, .99999, 1.);
      }`,fragmentShader:`
      varying vec2 screen;
      uniform vec3 light, impactTint;
      uniform vec4 panels[3], atlas[3], head, impact;
      uniform float aspect, sunlit, halfHeight;
      uniform sampler2D wear, display;
      void main() {
        vec2 p = vec2(screen.x * aspect, screen.y);
        vec3 ray = normalize(vec3(p * halfHeight, -1.));
        float facing = max(0., dot(light, ray));
        float sun = sunlit * pow(facing, 11.);
        // The instrument image moves with the cabin, the exterior light does not.
        vec2 q = p + head.xy + head.w * vec2(-p.y,p.x) + head.z * p;
        float marks = texture2D(wear, q * .325 + vec2(.15, .53)).r;
        float haze = max(0., .84 - marks);
        vec3 glow = sun * vec3(1.,.86,.68) * (.008 + .38 * haze);
        if (q.y < -.11) {
          int i = abs(q.x) < .24 ? 0 : q.x < 0. ? 1 : 2;
          vec4 panel = panels[i];
          vec2 lens = (q - panel.xy) * panel.zw;
          lens.y -= (.21 * lens.x + .03) * q.x;
          float fringe = 1. - smoothstep(.26, .5, max(abs(lens.x), abs(lens.y)));
          if (fringe > 0. && panel.z > 0.) {
            vec2 uv = mix(atlas[i].xy, atlas[i].zw, lens + .5);
            // Secondary return from the second surface of the laminated window.
            vec3 lcd = texture2D(display, uv, .92).rgb;
            vec3 ghost = texture2D(display, uv + vec2(.004,.006), 2.1).rgb;
            glow += (lcd * .125 + ghost * .052) * fringe * smoothstep(.11,.24,-q.y);
          }
        }
        if (impact.w > 0.) {
          // A moving patch of light on the pane nearest the fracture.
          float side = smoothstep(-.18, .16, impact.x + .075);
          vec2 nearPane = impact.xy / max(.72, -impact.z) + vec2(mix(-.31,.31,side), -.21);
          vec2 offset = q - nearPane;
          float patchLight = exp(-11. * dot(offset, offset)) * smoothstep(.07,.24,length(p));
          glow += impactTint * patchLight * impact.w * (.068 + .39 * haze);
        }
        gl_FragColor = vec4(glow, 1.);
      }`}));return r.frustumCulled=!1,r}function _r(e,t,n){let r=t.target>=0?e.rocks[t.target]:e.pilots[-t.target-2];if(!r||r.respawn)return{subject:`SCANNING`,caption:n?`PRACTICE`:`EARNED`,cash:K(n?e.teamCash[t.team]:t.earned),health:0};let i=Math.ceil(Math.sqrt(V(t.pos,t.end)))+` M`;if(`hp`in r){let t=r.parent===void 0?Ue(r)?`BIG`:`ORE`:`CHIP`,n=H(r,e);return{subject:t+` · `+i,caption:`VALUE`,cash:K(We(r,n)),health:r.hp/r.maxHp,rare:r.rare,hot:n}}let a=B(r),o=Array.from(r.name);return{subject:(o.length>10?o.slice(0,9).join(``)+`…`:r.name)+` · `+i,caption:r.safe?`PROTECTED`:`BOUNTY`,cash:r.safe?`—`:K(Ge(r)),health:(r.shield+r.hull)/(a.hull+a.shield)}}var vr=class{oreAspect=1/0;c=dr(1024,768);texture=new me(this.c.canvas);delta=new I;lastTick=-1;lastShip=-1;constructor(){this.texture.colorSpace=ie,this.texture.flipY=!1,this.texture.anisotropy=4}update(e,t,n){let{c:r}=this,{time:i}=e.state,a=Math.floor(i*12);if(a===this.lastTick&&this.lastShip===t.ship)return;this.lastTick=a,this.lastShip=t.ship;let o=B(t),s=t.team===1,c=s?`#1a0807`:`#0a1a34`,l=s?`#ff7657`:`#93ccff`,u=s?`#ffd4a2`:`#daedff`,d=s?`#993932`:`#4175aa`,f=Math.max(0,t.hull/o.hull),p=t.shield/o.shield,m=[Math.ceil(t.hull),Math.ceil(t.shield),Math.round(t.energy*100)+`%`],h=this.delta.copy(t.vel).length(),g=(e,t,n,i=19,a=l,o)=>{r.fillStyle=a,r.font=`bold `+i+`px Menlo, monospace`,r.fillText(String(e),t,n,o)},_=(e,t,n,i,a,o=l)=>{r.fillStyle=d,r.fillRect(e,t,n,i),r.fillStyle=o,r.fillRect(e,t,n*Math.min(1,a),i)},v=(e,t,n,i,a=0,o=cr)=>{r.strokeStyle=i,r.beginPath(),r.arc(e,t,n,a,o),r.stroke()};r.fillStyle=c,r.fillRect(0,0,1024,768);for(let e of[256,768])for(let t of[128,384]){let n=r.createRadialGradient(e,t,4,e,t,283);n.addColorStop(0,s?`#411817`:`#1c3e6e`),n.addColorStop(.82,s?`#26100f`:`#0f2448`),n.addColorStop(1,c),r.fillStyle=n,r.fillRect(e-256,t-128,512,256)}r.fillStyle=d,r.globalAlpha=.23;for(let e=0;e<1024;e+=32)r.fillRect(e,0,1,675);for(let e=0;e<672;e+=32)r.fillRect(0,e,1024,1);r.globalAlpha=1;for(let e of[0,512])for(let t of[0,256]){r.fillStyle=d,r.fillRect(e+13,t+12,486,2),r.fillRect(e+13,t+242,486,2);for(let n=0;n<8;n++)r.fillRect(e+15+n*14,t+10,7,6),r.fillRect(e+394+n*14,t+240,7,6)}r.lineWidth=2,r.textAlign=`center`;let y=n.aspect<this.oreAspect;r.save(),r.translate(256,y?108:128),y&&r.scale(.81,.81),r.fillStyle=d,r.fillRect(-115,-1,230,2),r.fillRect(-1,-115,2,230);for(let e=1;e<=3;e++)v(0,0,e*36,d);let b=e.settings.reducedMotion?0:i*1.65;v(0,0,109,l,b,b+.87);for(let e=0;e<36;e++){let t=e*cr/36;r.fillStyle=e%3?d:l,r.fillRect(108*Math.cos(t)-2,108*Math.sin(t)-2,4,4)}r.save(),r.scale(108/69,108/69),r.lineWidth=1.2,r.strokeStyle=d,r.beginPath(),r.moveTo(-34,-59),r.lineTo(0,0),r.lineTo(34,-59),r.stroke(),yn(r,n,t,e.state),r.restore(),r.fillStyle=u,r.beginPath(),r.moveTo(0,-12),r.lineTo(9,9),r.lineTo(0,4),r.lineTo(-9,9),r.fill(),r.restore(),g(`HULL`,72,49),g(m[0],72,90,38,f<.3?`#ff5533`:u),_(23,102,98,8,f),g(`SHIELD`,72,159),g(m[1],72,200,38,u),_(23,212,98,8,p),g(`M / S`,440,49),g(Math.round(h),440,90,38,u),_(391,102,98,8,h/o.speed),g(`BOOST`,440,159),g(m[2],440,200,38,u),_(391,212,98,8,t.energy),g(o.name.toUpperCase(),768,37,23),r.save(),r.translate(765,128),r.scale(1.18,.624),r.rotate(-.97),r.lineWidth=1.8;for(let e of[-1,1]){let n=ur[t.ship];r.strokeStyle=l,r.beginPath(),r.moveTo(0,n[1]);for(let t=0;t<n.length;t+=2)r.lineTo(e*n[t],n[t+1]);r.lineTo(0,n[n.length-1]),r.closePath(),r.stroke(),r.save(),r.clip(),r.strokeStyle=d;for(let e=-10;e<=10;e++)r.beginPath(),r.moveTo(e*10,-85),r.lineTo(e*10,85),r.moveTo(-104,e*10),r.lineTo(104,e*10),r.stroke();r.restore()}r.restore();for(let e=0;e<2;e++){let t=e?954:582;g(e?`SHD`:`SYS`,t,47);for(let n=0;n<11;n++)r.fillStyle=n/11<(e?p:f)?l:d,r.fillRect(t-27,194-n*12,54,7)}g(`AIRFRAME`,768,227,16,l);let{subject:x,caption:S,cash:C,health:w,rare:T,hot:E}=_r(e.state,t,e.tutorial),ee=`#89bdff`,D=`#ffcb62`,O=T?ee:E?D:l,k=T?`RARE 3×`:E?`HOT 2×`:S;y&&(T&&E?(g(`3×`,164,232,32,ee),g(C,256,232,34,u),g(`2×`,348,232,32,D)):g(k+` `+C,256,232,32,T||E?O:u,242)),T&&E?(g(`RARE 3×`,289,313,25,ee),g(`HOT 2×`,421,313,25,D)):g(k,355,313,26,O),g(C,355,373,46,u,244),_(235,396,240,14,w,O),g(x,355,465,28,l,245),g(`MINED `+t.mined,115,465,23,l,172);for(let e=1;e<=4;e++)v(115,359,e*20,d);for(let e=0;e<24;e++){let t=e*cr/24;r.fillStyle=l,r.fillRect(115+Math.cos(t)*80-2,359+Math.sin(t)*80-2,4,4)}v(115,359,69,l,b,b+2),w>0&&(r.lineWidth=5,v(115,359,50,u,-Math.PI/2,-Math.PI/2+w*cr),g(Math.round(w*100)+`%`,115,369,31,O)),r.lineWidth=2;for(let e=0;e<2;e++){let n=192+e*384;g(e?`DRIVE`:`CAPACITOR`,n,553,24);let i=e?h/o.speed:t.energy;for(let e=0;e<19;e++)r.fillStyle=e/19<i?l:d,r.fillRect(n-153+e*17,578,11,57);let a=832+e*128,s=(e?p:i)*4.71+2.36;v(a,576,50,`#facc7d`,2.36,7.07);for(let e=0;e<16;e++){let t=e*.314+2.36;r.fillStyle=`#facc7d`,r.fillRect(a+Math.cos(t)*42-2,574+Math.sin(t)*42,4,4)}r.strokeStyle=`#fff5db`,r.beginPath(),r.moveTo(a,576),r.lineTo(a+Math.cos(s)*39,576+Math.sin(s)*39),r.stroke()}r.fillStyle=`#101318`,r.fillRect(0,672,1024,96),[`PWR`,`NAV`,`AUX`,`BUS`,`TRIM`,`FAN`,`COM`,`AIR`,`MAN`,`PULL`,`AUTO`,`TEST`,`RCS`,`LOCK`,`LIFT`].forEach((e,t)=>{g(e,t%8*128+64,707+Math.floor(t/8)*48,29,`#bcbba5`)}),this.texture.needsUpdate=!0}},yr=class{loader=new we().setMeshoptDecoder(Ce);scene=new _;instruments=new vr;wear=pr();tags=fr();soft=mr();glass=gr(this.instruments.texture,this.wear);key=new bn;canvas;bounce=new be(0xc3ddff,8094872,.83);cabin=new ae(0xadc9ea,.155,1.5);screens=Array.from({length:3},()=>new ae(7715327,0,.35));flare=new ae(0xffffff,0,1.25);reflection=new ae(0xb7d4ff,0,1.04);inverse=new o;loaded;requested=-1;pending=Promise.resolve();disposed=!1;constructor(){this.cabin.position.set(-.15,.26,-.19),this.scene.environmentIntensity=.39,this.scene.add(this.key,this.key.target,this.bounce,this.cabin,...this.screens,this.flare,this.reflection,this.glass)}load(e){if(this.disposed||e===this.requested)return this.pending;this.requested=e;let t=this.loader.loadAsync(`./cockpits/`+z[e].id+`.glb`).then(({scene:n})=>{if(this.disposed||t!==this.pending){this.release(n);return}this.loaded&&this.release(this.loaded.canopy.model);let r=new sr(n);this.key.shadow.needsUpdate=!0,n.traverse(e=>{if(!(e instanceof P)||!(e.material instanceof j))return;let t=e.material;if(e.castShadow=t.name===`Machined`||t.name===`Enamel`||t.name===`Polymer`,e.receiveShadow=e.castShadow||t.name===`Placards`,t.name===`Instruments`){let n=this.glass.material.uniforms;this.instruments.oreAspect=hr(e.geometry,r.eye.projectionMatrix.elements[5],n.panels.value,n.atlas.value,this.screens),t.emissive.set(0xffffff),t.emissiveMap=this.instruments.texture,t.roughness=.52,t.metalness=.81}else t.name===`LightSpill`?(e.material=new ne({map:this.soft,blending:2,transparent:!0,vertexColors:!0,depthWrite:!1,toneMapped:!1}),t.dispose()):t.name===`Annunciator`?(t.color.set(3152137),t.toneMapped=!1):t.name===`Placards`?t.map=this.tags:(t.name===`Machined`||t.name===`Enamel`)&&(t.map=t.bumpMap=t.roughnessMap=this.wear,t.bumpScale=.165,t.roughness=t.name===`Machined`?.226:.406)}),this.loaded={ship:e,canopy:r},this.scene.add(n)}).catch(e=>{throw this.pending===t&&(this.requested=-1),e});return this.pending=t,t}async prepare(e,t){!this.disposed&&this.loaded&&(this.scene.environment=t,e.initTexture(this.instruments.texture),e.initTexture(this.wear),e.initTexture(this.tags),e.initTexture(this.soft),e.extensions.has(`KHR_parallel_shader_compile`)?await e.compileAsync(this.scene,this.loaded.canopy.eye):e.compile(this.scene,this.loaded.canopy.eye))}aperture(e,t){let{loaded:n}=this,r=t.state.pilots[t.localId];if(!n||n.ship!==r.ship)return 1;this.inverse.copy(e.quaternion).invert();let i=this.glass.material.uniforms.light.value.copy(q).applyQuaternion(this.inverse);return n.canopy.visibility(i,e,t)}render(e,t,n,r,i=1,a){let{loaded:o,scene:s}=this,c=n.state.pilots[n.localId];if(!o||o.ship!==c.ship)return;let{eye:l}=o.canopy;this.instruments.update(n,c,t),s.environment=r,s.environmentRotation.setFromQuaternion(this.inverse);let u=this.glass.material.uniforms;this.canvas||(this.canvas=e.domElement,this.canvas.addEventListener(`webglcontextlost`,this.key.invalidate)),u.aspect.value=t.aspect,u.halfHeight.value=1/t.projectionMatrix.elements[5],u.sunlit.value=N.damp(u.sunlit.value,i,24,n.dt),this.glass.visible=n.settings.quality!==`low`,this.bounce.position.copy(Zn).applyQuaternion(this.inverse),this.bounce.intensity=.26+.29*N.smoothstep(-this.bounce.position.z,-.42,.76);let{x:d,y:f,z:p}=this.reflection.position.copy(lr).applyQuaternion(this.inverse);this.reflection.position.set(.31*d,.18+.23*f,-.22+.16*p),this.reflection.intensity=.22*N.smoothstep(-p,-.45,.42),this.key.update(u.light.value,u.sunlit.value,o.canopy.model.scale.x,n.settings.quality),this.cabin.color.set(c.team?0xffd1c1:0xc3daff);for(let e of this.screens)e.color.set(c.team?0xff9063:7518719);this.reflectImpact(a,t),u.head.value.set(l.position.x*1.6,l.position.y,l.position.z,l.rotation.z),e.render(s,l)}reflectImpact(e,t){let{flare:n}=this,r=this.glass.material.uniforms.impact.value;if(n.intensity=r.w=0,!e?.intensity)return;let i=n.position.subVectors(e.position,t.position),a=Math.max(1,i.lengthSq()),o=a/(e.distance*e.distance);if(i.normalize().applyQuaternion(this.inverse),e.distance<=20){if(o>100)return;n.color.copy(e.color).lerp(this.cabin.color,.16),n.intensity=.68*e.intensity/(500+a)*(1-o/100)**2,i.set(i.x*.64,i.y*.38+.02,-.84);return}if(o>=1)return;let s=N.smoothstep(-i.z,0,.44),c=e.intensity/(6*a)*(1-o*o)**2*s;r.set(i.x,i.y,i.z,c);let l=this.glass.material.uniforms.impactTint.value,{r:u,g:d,b:f}=e.color;f>u?l.set(u/f,d/f,1):l.set(1,.49,.21),n.color.copy(e.color),n.intensity=.42*c,i.set(i.x*.72,i.y*.45+.035,-1.02)}release(e){e.removeFromParent(),e.traverse(e=>{e instanceof P&&(e.geometry.dispose(),e.material.dispose())})}dispose(){this.disposed=!0,this.loaded&&this.release(this.loaded.canopy.model),this.instruments.texture.dispose(),this.soft.dispose(),this.glass.geometry.dispose(),this.glass.material.dispose(),this.wear.dispose(),this.tags.dispose(),this.canvas?.removeEventListener(`webglcontextlost`,this.key.invalidate),this.key.dispose(),this.cabin.dispose();for(let e of this.screens)e.dispose();this.flare.dispose(),this.reflection.dispose(),this.scene.environment=null}},br=257,xr=br*br*4,Sr;async function Cr(){let e=await fetch(`./rocks/relief.bin`);if(!e.ok)throw Error(`Cannot load the asteroid surfaces`);let t=new Uint8Array(await e.arrayBuffer());if(t.length!==xr*16)throw Error(`Invalid asteroid surface size`);Sr=t;let n=new ye(t,br,br,16);return n.magFilter=n.minFilter=de,n.needsUpdate=!0,n.addEventListener(`dispose`,()=>{Sr===t&&(Sr=void 0)}),n}var wr=new I;function Tr(e,t,n){let r=t===0?4.45:t*2.4;return wr.set(Math.cos(18.9*t),Math.sin(2.42*t+.72),Math.cos(t*1.33)).normalize(),e.setFromAxisAngle(wr,r+(.017+t%8*.006)*n)}function Er(e,t,n,r){let i=n===`low`,a=+!r,o=r?2:i?5:6,s=a+Math.log2(t*(r?i?86:168:i?13:n===`high`?34:24));e.level=Math.max(a,Math.min(o,Math.ceil(s)));let c=Math.max(0,Math.min(1,(s-e.level+1)/.45));e.blend=e.level===a?0:1-c*c*(3-2*c)}var Dr={level:6,blend:0},Or=new I,kr=new I,Ar=new I,jr=new I,Mr=new I,Nr=new I,Pr=new I,Fr=new I,Ir=new I,Lr=new C;function Rr(e,t,n,r){let i=r%br*2/256-1,a=Math.floor(r/br)*2/256-1,o=1-Math.abs(i)-Math.abs(a),s=Math.max(0,-o);return e.set(i-Math.sign(i)*s,a-Math.sign(a)*s,o).setLength(.7+t[n*xr+4*r]/510)}function zr(e,t,n,r=Dr){let i=(4<<r.level)/(r.blend>0?2:1),a=1/(Math.abs(n.x)+Math.abs(n.y)+Math.abs(n.z)||1),o=Math.max(0,-n.z*a),s=(1+n.x*a+(n.x<0?-o:o))*i/2,c=(1+n.y*a+(n.y<0?-o:o))*i/2,l=Math.max(0,Math.min(i-1,Math.floor(s))),u=Math.max(0,Math.min(i-1,Math.floor(c))),d=256/i,f=d*br,p=l*d+u*f,m=l<i/2==u<i/2,h=m?p+d:p,g=m?p+f:p+d+f,_=m?s-l+c-u>1?p+d+f:p:s-l>c-u?p+d:p+f;return Rr(Or,e,t,h),Rr(kr,e,t,g),Rr(Ar,e,t,_),Lr.direction.copy(n).normalize(),r.blend>0&&r.blend<1&&(Rr(jr,e,t,(h+g)/2).lerp(Fr.lerpVectors(Or,kr,.5),r.blend),Rr(Mr,e,t,(g+_)/2).lerp(Fr.lerpVectors(kr,Ar,.5),r.blend),Rr(Nr,e,t,(_+h)/2).lerp(Fr.lerpVectors(Ar,Or,.5),r.blend),Lr.intersectTriangle(Or,jr,Nr,!1,Ir)||Lr.intersectTriangle(kr,Mr,jr,!1,Ir)||Lr.intersectTriangle(Ar,Nr,Mr,!1,Ir)||Lr.intersectTriangle(jr,Mr,Nr,!1,Ir))?Ir.length():(Pr.crossVectors(Fr.subVectors(kr,Or),Ir.subVectors(Ar,Or)),Pr.dot(Or)/Pr.dot(Lr.direction))}var Br={level:6,blend:0};function Vr(e,t){return Sr?zr(Sr,e,t,Br):1}function Hr(e,t,n){return!!Sr&&t.length()<=zr(Sr,e,t,n)}var Ur=new I,Wr=new I,J=new I,Gr=new o;function Kr(e,t,n,r,i,a,o=`high`){if(!Sr)return e.copy(r);let s=Ye(t.id);if(a){let e=Math.max(1,a.position.distanceTo(t.pos));Er(Dr,t.radius*a.projectionMatrix.elements[5]/e,o,!1)}else Dr.level=6,Dr.blend=0;Tr(Gr,t.id,i).invert(),Ur.subVectors(n,t.pos).divideScalar(t.radius).applyQuaternion(Gr),Wr.subVectors(r,n).normalize().applyQuaternion(Gr);let c=-Ur.dot(Wr),l=Ur.lengthSq()-c*c,u=Math.max(0,c-Math.sqrt(Math.max(0,1.15**2-l))),d=u;for(let n=1;n<=24;++n){let r=u+(c-u)*n/24;if(J.copy(Ur).addScaledVector(Wr,r),J.lengthSq()>.36&&J.length()>zr(Sr,s,J))d=r;else{for(let e=0;e<7;e++){let e=(d+r)/2;J.copy(Ur).addScaledVector(Wr,e),J.length()>zr(Sr,s,J)?d=e:r=e}return J.copy(Ur).addScaledVector(Wr,d),J.lengthSq()<1e-12&&J.set(0,0,1),e.copy(J).setLength(zr(Sr,s,J)).applyQuaternion(Gr.invert()).multiplyScalar(t.radius).add(t.pos)}}let f=-1/0;for(let t=0;t<=24;++t){let n=.035*t;J.copy(Ur).addScaledVector(Wr,c-n);let r=zr(Sr,s,J)/J.length(),i=r+.045*n;i>f&&(e.copy(J).multiplyScalar(r),f=i)}return e.applyQuaternion(Gr.invert()).multiplyScalar(t.radius).add(t.pos)}var qr=[{center:new I(3240,-845,3500),spur:new I(470,905,155)},{center:new I(-3350,875,-3540),spur:new I(340,-960,100)}].map(({center:e,spur:t},n)=>({center:e,spur:t,orientation:new o().setFromAxisAngle(new I(0,1,0),Math.atan2(-e.x,-e.z)).multiply(new o().setFromAxisAngle(new I(0,0,1),n?.11:-.08))})),Jr=qr.flatMap(({center:e,spur:t,orientation:n},r)=>[{id:r?7:3,pos:e,radius:725,q:n},{id:r?9:8,pos:t.clone().applyQuaternion(n).add(e),radius:287,q:n},{id:r?1:5,pos:new I(-350,r?410:-440,350).applyQuaternion(n).add(e),radius:394,q:n}]),Y=8225672,Yr=0xb4bdc4,X=3423043,Xr=1646375,Zr=0xff932d,Qr=0xffefce,$r=Math.PI*2;function ei(){let e=U(3741),t=new Uint8Array(65536);for(let n=0;n<128;n+=16)for(let r=0;r<128;){let i=Math.min(128-r,8<<Math.floor(e()*3)),a=44+175*e(),o=e()<.18;for(let s=0;s<i;++s)for(let i=0;i<16;++i){let c=((n+i)*128+r+s)*4,l=!s||!i?9:s===1||i===1?246:o&&i%3&&s>2?18:a+e()*35;t[c]=t[c+1]=t[c+2]=l,t[c+3]=255}r+=i}let n=new A(t,128,128);return n.magFilter=de,n.minFilter=re,n.wrapS=n.wrapT=T,n.generateMipmaps=!0,n.needsUpdate=!0,n}var ti=class{positions=[];colors=[];uv=[];indices=[];lamps=[];signals=[];color=new ue;light(e,t,n,r=!1){let i=this.color.setHex(t);this.lamps.push(e.x,e.y,e.z),this.signals.push(i.r,i.g,i.b,r?-n:n)}panel(e,t,n,r,i){let a=this.positions.length/3,o=a%13*.07,s=a%9*.11,c=e.distanceTo(r)/162,l=e.distanceTo(t)/162;this.uv.push(o,s,o,s+l,o+c,s+l,o+c,s);for(let a of[e,t,n,r])this.positions.push(a.x,a.y,a.z),this.colors.push(this.color.r*i,this.color.g*i,this.color.b*i);this.indices.push(a,a+1,a+2,a,a+2,a+3)}beam(e,t,n,r,i=n,a=0){let o=t.clone().sub(e).normalize(),s=Math.abs(o.z)>.999?new I(0,1,0):new I(-o.y,o.x,0).normalize();a&&s.applyAxisAngle(o,a);let c=new I().crossVectors(o,s).multiplyScalar(i*.5);s.multiplyScalar(n*.5);let l=e=>[e.clone().sub(s).sub(c),e.clone().add(s).sub(c),e.clone().add(s).add(c),e.clone().sub(s).add(c)],u=l(e),d=l(t);this.color.setHex(r),this.panel(u[3],u[2],u[1],u[0],.81),this.panel(d[0],d[1],d[2],d[3],.81);for(let e=0;e<4;++e){let t=(e+1)%4;this.panel(u[e],u[t],d[t],d[e],e===3?.68:1)}}truss(e,t,n,r,i,a){let o=new I(e.y-t.y,t.x-e.x,0).normalize(),s=t.clone().sub(e).cross(o).normalize(),c=(i,a,c)=>e.clone().lerp(t,i).addScaledVector(o,a*n/2).addScaledVector(s,c*r/2),l=Math.max(4,n*.14);for(let e of[-1,1]){for(let t of[-1,1])this.beam(c(0,t,e),c(1,t,e),l,a);for(let t=0;t<i;++t){let n=t%2?1:-1;this.beam(c(t/i,n,e),c((t+1)/i,-n,e),l*.66,t%3?Y:X),this.beam(c(t/i,e,1),c(t/i,e,-1),l,X)}}}foil(e,t,n,r,i,a,o){let s=o?.22:.78,c=t=>e.clone().lerp(r,s+t),l=e=>t.clone().lerp(n,1-s+e);this.color.setHex(a),this.panel(e,t,l(-.08),c(-.08),1),this.panel(c(-.08),l(-.08),l(.08),c(.08),.08),this.panel(c(.08),l(.08),n,r,1),this.color.setHex(X),this.panel(r,n,t,e,.65);let u=c(0).addScaledVector(i,26),d=l(0).addScaledVector(i,26);this.beam(c(0),u,5,Y),this.beam(l(0),d,5,Y),this.beam(u,d,5,Yr),this.beam(e,r,4,X),this.beam(t,n,4,X)}barrel(e,t,n,r,i,a){let o=(t,n,r)=>new I(Math.cos(t*$r/12)*n,Math.sin(t*$r/12)*n,r).add(e);this.color.setHex(a);for(let e=0;e<12;++e)this.panel(o(e,r,t),o(e+1,r,t),o(e+1,i,n),o(e,i,n),e%3?1:.72);for(let e=1;e<11;e+=2)this.panel(o(0,i,n),o(e,i,n),o(e+1,i,n),o(e+2,i,n),.72),this.panel(o(0,r,t),o(e+2,r,t),o(e+1,r,t),o(e,r,t),.72)}build(e,t){let n=new p,r=new M;r.setAttribute(`position`,new F(this.positions,3)),r.setAttribute(`color`,new F(this.colors,3)),r.setAttribute(`uv`,new F(this.uv,2)),r.setIndex(this.indices),r.computeVertexNormals();let i=new M;return i.setAttribute(`position`,new F(this.lamps,3)),i.setAttribute(`signal`,new F(this.signals,4)),n.add(new P(r,e),new h(i,t)),n}};function ni(e,t){let n=t?472:445,r=t?12:48,i=(e,t=0,i=0)=>new I(Math.cos(e*$r/r)*(n+t),Math.sin(e*$r/r)*(n+t),i),a=t?0xff3215:Zr;for(let o=0;o<r;++o){for(let t of[-29,29])e.beam(i(o,0,t),i(o+1,0,t),12,Yr),e.beam(i(o,-42,t),i(o+1,-42,t),8,Y);if(e.beam(i(o,-48),i(o,8),11,Y,70),e.beam(i(o,0,29),i(o+1,-42,29),5,Y),o%3==1){e.beam(i(o+.04,-19),i(o+.96,-19),42,X,77),e.beam(i(o+.08,-8,43),i(o+.91,-8,43),22,t?9316636:Yr,12,.68);for(let t of[.18,.34,.68])e.light(i(o+t,-28,44),Qr,20)}if(o%(t?3:8)==0&&(e.beam(i(o,-64),i(o,29),46,Xr,102),e.beam(i(o,-34),i(o,8),54,t?0xa82e19:0xba551e,114),e.light(i(o,26,54),a,59,!0),e.truss(i(o,-n+49),i(o,-52),30,36,7,X)),t){let t=o%3==0?116:57;e.beam(i(o,8),i(o,t),17,Y,36),e.beam(i(o,t),i(o+.45,t-54),46,X,69),e.beam(i(o,t,39),i(o+.36,t-44,39),11,0xac2d18)}}let o=new I;e.barrel(o,-55,39,90,92,X),e.barrel(o,36,64,95,78,Yr),e.barrel(o,60,85,68,61,Xr),e.barrel(o,84,99,46,42,Y),e.barrel(o,97,108,36,31,Xr);for(let t=0;t<12;++t){let o=t*r/12;e.light(i(o,71-n,69),a,t%3?25:39),e.beam(i(o,50-n,72),i(o,91-n,48),13,t%4?Yr:X),t%3==1&&(e.light(i(o,28-n,110),Qr,23),e.truss(i(o,36-n,34),i(o,163-n,3),24,27,4,X))}}function ri(e,t,n,r){let i=new I(t.x+673,t.y,181),a=t.clone().add(n?new I(947,-48,-252):new I(875,298,58));e.truss(new I(1440,t.y,181),i,46,50,9,Y),e.truss(i,a,32,38,n?6:9,Yr),e.barrel(i,-38,36,34,30,X),e.barrel(a,-41,46,38,36,Y),e.barrel(a,44,60,33,24,Xr);let o=(n?new I(.54,-.055,.84):new I(-.73,.17,.67)).normalize(),s=new I(n?-.8:-.09,1,0).cross(o).normalize(),c=o.clone().cross(s),l=n?8884643:0xb56926,u=n?-4:-2,d=n?2:5,f=(e,t)=>a.clone().addScaledVector(c,e*73).addScaledVector(s,t).addScaledVector(o,e%2?13:0);e.truss(f(u,0),f(d,0),39,38,13,Y);for(let t of[-1,1]){let i=t*26,a=t*(n?144:106),o=Math.min(i,a),s=Math.max(i,a);for(let n=u;n<=d&&(e.beam(f(n,0),f(n,a+6*t),6,Yr),n!==d);++n)e.foil(f(n,o),f(n,s),f(n+1,s),f(n+1,o),r,l,n%2==0)}}function ii(e,t,n,r){let i=r?0x9d2216:0xe07829,a=r?0xff2411:0xffaf39,o=r?6842226:0xbfc4c1,s=Math.sign(t.y),c=(e,t=0,r=0)=>new I(e,n.y+t*s,181+r);e.truss(c(365),c(1440),90,110,17,Y);for(let t of[-62,62])e.beam(c(360,t),c(1487,t),13,Yr,139),e.beam(c(360,t-10,52),c(1475,t-10,52),13,Xr,30);for(let t of[697,824,901,1157,1260,1400])e.beam(c(t,-66),c(t,109),50,X,142),e.beam(c(t,42),c(t,80),66,o,158),e.beam(c(t,-43,74),c(t,42,74),34,i,21),e.light(c(t,116,72),a,59),e.light(c(t,-59,83),Zr,42);for(let t=0;t<32;++t)t%5!=3&&e.light(c(641+23*t,22,72),t%3?Zr:Qr,23);let l=r?784:845;e.truss(c(l,34),c(l,405),60,68,7,X);for(let t of[600,1100,1399])e.beam(c(l,397),c(t,76),4,Y);e.beam(c(l,273),c(l,316),123,Y,104),e.beam(c(l,312),c(l,323),142,o,117),e.beam(c(l,405),c(l,503),8,Yr),e.light(c(l,506),a,62,!0);for(let t=0;t<5;++t)e.light(c(l-46+t*23,299,68),Qr,30);let u=c(625,0,92);e.truss(u,t,88,98,12,X),e.truss(c(l,375),t,34,42,11,Y);for(let n of[.19,.43,.73]){let r=u.clone().lerp(t,n);e.beam(r.clone().add(new I(-90,0,0)),r.clone().add(new I(95,0,0)),50,Y,139),e.light(r.add(new I(92,0,75)),a,56)}let d=(e,t=0,n=0)=>new I(e,(-185+e*.18)*s+t,833+n);e.truss(d(-385),d(634),48,65,24,Y);for(let t of[-34,34])e.beam(d(-413,t),d(656,t),12,Yr,102);e.truss(d(630),c(695),71,72,12,X);for(let t of[-315,58,412]){let n=new I(t*.74,-80*s,319);e.truss(n,d(t),120,110,8,Y),e.beam(d(t,-97),d(t,90),85,X,129);for(let n of[-1,1])e.beam(d(t+n*47,-78,42),d(t+n*47,74,42),16,X,65),e.beam(d(t+n*47,-71,78),d(t+n*47,66,78),20,o,9,n*.71),e.beam(d(t+n*12,-93,65),d(t+n*12,72,65),9,Y,17),e.light(d(t+n*31,52,86),Zr,46),e.light(d(t+n*33,-20,86),a,64);e.beam(d(t-70,7,79),d(t+69,7,79),28,Xr,22);for(let n=-2;n<=2;++n)e.light(d(t+n*18,8,99),Qr,20)}let f=r?356:-241;e.truss(d(f,-231),d(f,410),62,70,16,Y),e.truss(d(f,-202),new I(f*.7,-185,292),39,43,8,X),e.truss(d(f,317),new I(f*.64,258,297),46,41,10,X),e.beam(d(f,-230,46),d(f,416,46),10,Yr);for(let t of[-217,-101,154,298]){e.beam(d(f-71,t),d(f+65,t),44,Xr,127),e.beam(d(f-74,t+23),d(f+70,t+23),12,o,145);for(let n of[-56,-40,8,24,40])e.light(d(f+n,t,75),n<0?Qr:Zr,n===8?20:29)}e.beam(d(f,383),d(f,536),10,Yr),e.light(d(f,540),a,52,!0);let p=d(575,359,-94),m=d(877,204,-65);e.truss(d(524,-31),p,38,42,8,Y),e.truss(d(464,154,-45),m,30,42,11,Yr),e.beam(p,m,5,Y),e.beam(p,d(703,182,-48),5,Y),e.beam(m,d(877,51,-65),5,Y),e.beam(d(877,53,-65),d(877,18,-65),38,i,52),e.light(p,a,55,!0),e.light(m,Zr,40),e.barrel(n,-426,-197,118,98,Xr),e.barrel(n,-230,-175,126,117,Y),e.barrel(n,-182,-30,82,72,X);for(let t=0;t<4;++t){let r=-165+t*29;e.barrel(n,r,r+14,94,94,o)}}function ai(){return new b({uniforms:{scale:{value:1},time:{value:0}},transparent:!0,depthWrite:!1,blending:2,vertexShader:`
      uniform float scale;
      uniform float time;
      attribute vec4 signal;
      varying vec3 glow;
      void main() {
        vec4 eye = modelViewMatrix * vec4(position,1.);
        gl_Position = projectionMatrix * eye;
        float width = scale * projectionMatrix[1][1] * abs(signal.w) / max(1., -eye.z);
        gl_PointSize = clamp(width, 3., 40.);
        float pulse = signal.w > 0. ? 1. : .19 + .81 * pow(.5 + .5 * cos(time*3.1), 8.);
        glow = signal.rgb * pulse * smoothstep(.5, 3.7, width);
      }
    `,fragmentShader:`
      varying vec3 glow;
      void main() {
        vec2 p = gl_PointCoord - .5;
        float d = dot(p,p);
        float lamp = exp(-d * 119.) + .19 * exp(-d * 16.);
        gl_FragColor = vec4(glow * lamp * 1.7, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `})}var oi=class{scene;root=new p;wheels=[];metal=new j({map:ei(),metalness:.61,roughness:.46,vertexColors:!0});lights=ai();constructor(e){this.scene=e,this.root.name=`Orbital foundries`,this.root.visible=!1,qr.forEach(({center:e,spur:t,orientation:n},r)=>{let i=r===1,a=new I(i?1310:1210,i?390:-340,537),o=new ti,s=new ti;ii(o,t,a,i),ri(o,a,i,q.clone().applyQuaternion(n.clone().invert())),ni(s,i);let c=o.build(this.metal,this.lights);c.name=i?`Umbra works`:`Helion works`,c.position.copy(e),c.quaternion.copy(n);let l=s.build(this.metal,this.lights);l.position.copy(a),l.rotation.y=.18,c.add(l),this.wheels.push(l),this.root.add(c)}),this.root.traverse(e=>{e instanceof h&&(e.onBeforeRender=e=>{this.lights.uniforms.scale.value=e.domElement.height*.5})}),e.add(this.root)}update(e,t){this.root.visible=t,t&&(this.lights.uniforms.time.value=e,this.wheels[0].rotation.z=e*.052,this.wheels[1].rotation.z=.38-e*.037)}dispose(){this.scene.remove(this.root),this.root.traverse(e=>{(e instanceof P||e instanceof h)&&e.geometry.dispose()}),this.metal.map?.dispose(),this.metal.dispose(),this.lights.dispose()}},si=Math.tan(Xn*Math.PI/360),ci=new I().crossVectors(q,new I(0,1,0)).normalize(),li=new I().crossVectors(ci,q),ui=Array.from({length:32},(e,t)=>{let n=t<8,r=n?(t+.5)*Math.PI/4:t*Math.PI*(3-Math.sqrt(5)),i=si*Math.sqrt((n?28:t-7.5)/32);return q.clone().addScaledVector(ci,i*Math.cos(r)).addScaledVector(li,i*Math.sin(r)).normalize()}),di=new I,fi=new I,pi=new I,mi=new o,hi={level:0,blend:0},gi=1.15;function _i(e){let t=fi.dot(di),n=di.lengthSq()-t*t;if(n>gi*gi)return!1;if(n<.25)return!0;let r=Math.sqrt(gi*gi-n),i=8+(1<<hi.level);for(let n=0;n<i;n++){let a=n*r/i;if(pi.copy(fi).multiplyScalar(t+a).sub(di),Hr(e,pi,hi)||n&&a<t&&Hr(e,pi.addScaledVector(fi,-2*a),hi))return!0}return!1}function vi(e,t,n,r,i,a,o,s){di.subVectors(a,r);let c=di.dot(q);if(c<=0)return e;let l=di.lengthSq()-c*c,u=(c+gi*o)*si;if(l>(o*gi+u)**2)return e;if(Math.sqrt(Math.max(0,l))+u<o*.5)return-1;let d=Ye(i),f=Math.max(1,t.position.distanceTo(a));Er(hi,o*t.projectionMatrix.elements[5]/f,n.settings.quality,!1),s?mi.copy(s):Tr(mi,i,n.state.time),di.divideScalar(o).applyQuaternion(mi.invert());let p=!e&&u<o*.5;for(let t=0;t<ui.length;t++){let n=1<<t;if(!(e&n)&&(fi.copy(ui[t]).applyQuaternion(mi),_i(d)&&(e|=n),p&&t===8)){if(!e)return 0;if(e===511)return-1}}return e}var yi=new o,bi=new I(0,0,1);function xi(e,t,n,r,i){let a=0;for(let o of e.state.pilots){if(o.respawn||r&&o.id===e.localId)continue;let s=n[o.ship];if(!s)continue;di.subVectors(o.pos,t);let c=di.dot(q),l=(c+s.radius)*si;if(l<=0||di.lengthSq()-c*c>(s.radius+l)**2)continue;mi.copy(o.rot).multiply(yi.setFromAxisAngle(bi,o.bank)).invert();let{ray:u}=s;if(u.origin.copy(di).negate().applyQuaternion(mi),u.direction.copy(q).applyQuaternion(mi),s.overlaps(l)){for(let e=0;e<ui.length;e++){let t=1<<e;a&t||(u.direction.copy(ui[e]).applyQuaternion(mi),s.blocked(i)&&(a|=t))}if(a===-1)return a}}return a}function Si(e,t,n,r,i){let a=i??e.position,o=xi(t,a,n,t.settings.cockpit||!!i,e.near);if(o===-1)return 0;for(let n of t.state.rocks)if(!(n.respawn||r?.has(n.id))&&(o=vi(o,e,t,a,n.id,n.pos,n.radius),o===-1))return 0;for(let n of Jr)o=vi(o,e,t,a,n.id,n.pos,n.radius,n.q);let s=ui.length;for(;o;)o&=o-1,--s;return s/ui.length}var Ci=7,wi=class{count={value:0};centers={value:Array.from({length:Ci},()=>new L)};flux={value:Array.from({length:Ci},()=>new L)};aft=new I;origin=new I;update(e,t,n){let r=0,i=t.flux.value;if(i.x>0){let n=0,a=this.origin.setScalar(0);for(let{x:e,y:r,z:i,w:o}of t.sources.value){let t=o*o;a.x+=t*e,a.y+=t*r,a.z+=t*i,n+=t}if(n>0){a.divideScalar(n).applyMatrix4(e.matrixWorld);let t=Math.sqrt(n);a.addScaledVector(this.aft,1.5*t);let o=6.2*n;this.centers.value[r].set(a.x,a.y,a.z,16*t),this.flux.value[r++].set(i.x*o,i.y*o,i.z*o,1.23*t)}}for(let{intensity:e,distance:t,position:i,color:a}of n)if(!(e<=0||t<=0)){if(r===Ci)break;this.centers.value[r].set(i.x,i.y,i.z,t),this.flux.value[r++].set(a.r*e,a.g*e,a.b*e,Math.max(.25,t*.055))}this.count.value=r}},Ti=`
uniform int sourceCount;
uniform vec4 origins[${Ci}]; // world center, range in meters
uniform vec4 flux[${Ci}];    // linear RGB intensity, emitter radius

// Three probes toward a finite emitter. The angular radius of a nearby
// source softens its shadow as the obstruction moves away from the face.
float localShadow(vec3 q, vec3 l, float distance, float sourceRadius) {
  float seen = 1.;
  float limit = min(.67, distance / radius);
  float stepSize = min(.052, .10*limit);
  float angle = sourceRadius / distance;
  for (int i = 0; i < 3; i++) {
    vec3 check = q + stepSize * l;
    float height = length(check) - altitude(check,rock.x);
    float penumbra = .002 + stepSize * angle;
    seen = min(seen,smoothstep(-penumbra,penumbra,height+.002));
    stepSize *= 2.74;
  }
  return seen;
}

vec3 illuminate(vec3 q, vec3 n, vec3 v, vec3 albedo, float ore, float cavity) {
  vec3 sum = vec3(0.);
  for (int i = 0; i < sourceCount; i++) {
    vec3 delta = origins[i].xyz - worldPoint;
    float d2 = dot(delta,delta);
    float range = origins[i].w;
    if (d2 >= range*range) continue;
    float dist = sqrt(max(.0001,d2));
    vec3 l = localFrame * (delta / dist);
    float r = flux[i].w;
    float cosine = clamp((dot(n,l)*dist + .31*r) * inversesqrt(d2+r*r),0.,1.);
    if (cosine <= 0.) continue;
    float mask = 1. - d2 / (range*range);
    float energy = mask * mask / (d2 + r*r);
    float transmission = localShadow(q,l,dist,r);
    vec3 h = v + l;
    float nh = clamp(dot(n,h)*inversesqrt(max(.00001,dot(h,h))),0.,1.);
    float glint = exp2(19.*(nh - 1.)) * (.015 + .16*ore);
    sum += flux[i].rgb * (albedo*.418 + glint) * (energy * cosine * transmission);
  }
  return sum * (.25 + .75*cavity);
}
`,Ei=`Ibis.Cirrus.Argo.Vesta.Rigel.Titan.Vega.Mako.Sagan.Draco.Mira.Orbit.Echo.Triton.Halo.Castor.Rhea.Lyra.Atlas.Kilo.Oberon.Comet.Rook.Eris.Atlas II.Sol.Lumen.Atria.Orion.Nova.Corvus.Altair.Phobos.Zenith.Dusk.Sable.Hydra.Kepler.Wisp.Gale`.split(`.`);function Di(e){return{name:Ei[e],ship:(e<20?0:4)+e%4}}var Oi=new oe,ki=new I,Ai=new I(0,1,0),ji=new I,Mi=new I,Ni=new I,Pi=new I,Fi=new o,Ii=8;function Li(e,t,n){return e.pilots.some(e=>e.team===t.team&&e.id!==t.id&&e.fire===1&&e.target===n)}function Ri(e,t){let n=e.pilots.filter(e=>e.bot&&e.team===t.team),r=n.filter(e=>e.ship%4==2),i=Math.ceil(n.length/10),a=r.length>=i?r:n,o=a.indexOf(t);return o>=0&&(o+Math.floor(e.time/35))%a.length<i}var zi=class{objective=-1;quickCut=!1;nextDecision=0;lockAt=0;burstEnd=0;nextBurst=0;dodge=0;climb=0;controls={rot:new o,boost:!1,forward:0,strafe:0,lift:0,fire:0};exposedSeam(e,t){let n=1/0,r=-1;for(let i of e.rocks){if(i.respawn||i.hp>i.maxHp*.95)continue;let a=Math.sqrt(V(i.pos,t.pos))-i.radius,o=H(i,e);if(a>(o?220:190))continue;let s=a+i.hp*.5-(o?45:0)-(i.id===this.objective?60:0);s>=n||Li(e,t,i.id)||et(e,t,i.pos).target===i.id&&(n=s,r=i.id)}return r}choose(e,t){let n=Ri(e,t),r=t.ship%4==1,i=e.hotZone,a=1/0,o=-1,s=!1;if(this.quickCut=!1,n)for(let n of e.rocks){if(n.respawn)continue;let r=n.parent??n.id;if(r<2&&e.time<Ii&&!e.pilots[r*20].bot)continue;let s=n.parent!==void 0,c=Math.sqrt(V(n.pos,t.pos))-n.radius;if(s&&c>150)continue;let l=c*(H(n,e)?.3:1);l+=Math.sqrt(V(n.pos,i.pos))*.17,l+=n.hp*.5-35*Math.log2(We(n,!1)/Be),s&&(l-=35),n.id===this.objective&&(l-=100),l>=a||Li(e,t,n.id)||s&&et(e,t,n.pos).target!==n.id||(a=l,o=n.id)}for(let c of e.pilots){if(c.team===t.team||c.respawn)continue;let l=Math.sqrt(V(c.pos,t.pos));if((l<105||c.target===-(t.id+2))&&(s=!0),c.safe||!c.bot&&e.time<Ii||n&&(l>120||c.target!==-(t.id+2))||V(c.pos,ki)>760**2)continue;let u=-(c.id+2),d=l;c.fire===1&&(d*=r?.5:.8),V(c.pos,i.pos)<i.radius**2&&(d*=.7),r&&l<320&&c.lifeMined&&et(e,t,c.pos).target===u&&(d-=70*Ge(c)/Be),u===this.objective&&(d-=70),c.target===-(t.id+2)&&(d-=85);for(let n of e.pilots)n.team===t.team&&n.id!==t.id&&n.target===u&&(d+=160);d<a&&(o=u,a=d)}if(!n&&!s&&t.ship%4!=2&&e.time>=Ii){let n=this.exposedSeam(e,t);if(n>=0)return this.quickCut=!0,n}return o}fly(e,t,n){let{time:r}=e,i=this.controls;if(r>=this.nextDecision){let i=this.choose(e,t);i!==this.objective&&(this.lockAt=r+.35+n()*.6,this.objective=i),this.nextDecision=r+.48+n()*.45,this.dodge=n()*2-1,this.climb=n()*2-1}let a=this.objective,o=a>=0?e.rocks[a]:void 0,s=a<-1?e.pilots[-a-2]:void 0,c=o||s;c?.respawn&&(this.nextDecision=0);let l=c&&!c.respawn?c.pos:e.hotZone.pos;ji.subVectors(l,t.pos);let u=ji.length(),d=s&&t.target>=0,f=u>320,p=o?o.radius+53:97+t.id%5*13;s&&ji.addScaledVector(s.vel,-.08-t.id%5*.015),Mi.set(this.dodge,this.climb,0).applyQuaternion(t.rot),ji.addScaledVector(Mi,s?4.5:1),i.rot.setFromRotationMatrix(Oi.lookAt(ki,ji,Ai)).normalize(),Fi.copy(t.rot).invert(),Ni.copy(ji).applyQuaternion(Fi).normalize(),i.forward=Math.max(-.45,Math.min(1,(u-p)/110))*Math.max(0,-Ni.z),i.brake=!!o&&u<p+13,i.boost=u>460&&Ni.z<-.94&&t.energy>.05;let m=f?.14:o?.23:.8;return i.strafe=d?t.id%2?1:-1:this.dodge*m,i.lift=this.climb*m*.8,(!i.boost||u<800)&&this.avoidRocks(e,t),i.fire=0,r<this.lockAt||c?.respawn||(o&&t.target===a&&(this.quickCut||u<p+18)&&(i.fire=1),s&&!d&&Ni.z<-.99&&u<297.6&&(r>=this.nextBurst&&(this.burstEnd=r+.26+n()*.29,this.nextBurst=this.burstEnd+1.95+n()*1.6),r<this.burstEnd&&(i.fire=2))),i}avoidRocks(e,t){let n=this.controls,r=20+z[t.ship].speed*(n.boost?.8:.38);for(let i of e.rocks)i.respawn||V(t.pos,i.pos)>(i.radius+r)**2||(Pi.subVectors(i.pos,t.pos).applyQuaternion(Fi),Pi.z>=0||Math.hypot(Pi.x,Pi.y)>i.radius+13||(n.boost=!1,n.forward=Math.min(n.forward,.28),Math.abs(Pi.x)>Math.abs(Pi.y)?n.strafe=Pi.x>0?-1:1:n.lift=Pi.y>0?-1:1))}},Bi=new o,Vi=new o,Hi=new I,Ui=new I,Wi=new I,Gi=new I,Ki=new I;function qi(e,t,n){if(n<=0)return;let{pos:r,vel:i,rot:a}=e,o=B(e),s=o.turn/2.8;Vi.copy(t.rot).normalize().premultiply(Bi.copy(a).invert()),Bi.copy(a);let c=2*Math.acos(Math.min(1,Math.abs(Vi.w)));Hi.set(Vi.x,Vi.y,Vi.z).normalize();let l=34*s*s,u=Math.sqrt(2*l*c+(l*n/2)**2)-l*n/2;Hi.multiplyScalar((Vi.w<0?-1:1)*Math.min(o.turn,u,c/n)),Ui.copy(e.spin),Ui.add(Hi.sub(Ui).clampLength(0,l*n));let d=Ui.length()*n;e.spin.x=Ui.x,e.spin.y=Ui.y,e.spin.z=Ui.z,c<1e-7&&d<1e-7?Bi.copy(t.rot).normalize():d>1e-8&&Bi.multiply(Vi.setFromAxisAngle(Ui.normalize(),d)).normalize(),a.x=Bi.x,a.y=Bi.y,a.z=Bi.z,a.w=Bi.w;let f=-.46*(-e.spin.y/o.turn)-.18*t.strafe;e.bank+=(f-e.bank)*(1-Math.exp(-6*s*n)),e.boost=!t.brake&&t.boost&&e.energy>0&&(e.boost||e.energy>=.32),e.energy=Math.max(0,Math.min(1,e.energy+(e.boost?-n/2.8:n/5))),Wi.copy(i);let p=Wi.length();if(t.brake?(Gi.copy(Wi).normalize().negate().applyQuaternion(Vi.copy(Bi).invert()),Wi.setLength(Math.max(0,p-o.speed*2.6*s*n))):Gi.set(t.strafe,t.lift,e.boost?-1:-t.forward).clampLength(0,1),e.drive=-Gi.z,e.lateral=Gi.x,e.vertical=Gi.y,!t.brake){Gi.x*=.75,Gi.y*=.75,Gi.z>0&&(Gi.z*=.65);let t=Gi.length();if(t>0){Gi.applyQuaternion(Bi).normalize();let r=Wi.dot(Gi),i=o.speed*t*(e.boost?2:1),a=o.speed*(e.boost?7.6:1.65)*s*t,c=Math.min(a*n,Math.max(-o.speed*.72*n,i-r));Wi.addScaledVector(Gi,-r).multiplyScalar(Math.exp(-.68*t*s*n)),Wi.addScaledVector(Gi,r+c).clampLength(0,o.speed*2)}else Wi.setLength(Math.max(0,p*Math.exp(-.09*n)-o.speed*.04*n))}Ki.copy(r);let m=Ki.length();if(m>1990){Ki.multiplyScalar(1/m);let e=Wi.dot(Ki),t=2*(Le-m)-25;e>t&&Wi.addScaledVector(Ki,t-e)}i.x=Wi.x,i.y=Wi.y,i.z=Wi.z,r.x+=i.x*n,r.y+=i.y*n,r.z+=i.z*n,e.fire=t.fire}function Ji(e,t,n){t.rare=n;for(let r of e.rocks)r.parent===t.id&&(r.rare=n)}var Yi=class{groups=[];availableAt=[];waiting=[];arriving=new Set;nextTry=0;turn=0;register(e,t){(this.groups[t]??=[]).push(e)}returning(e,t){t.rare&&!this.arriving.delete(t.id)&&(Ji(e,t,!1),this.availableAt[t.id]=e.time+70,this.waiting.push(t),this.nextTry=e.time)}retry(e){if(!this.waiting.length||e.time<this.nextTry)return;this.nextTry=e.time+1;let t=new Set;for(let n of e.pilots)n.respawn||(t.add(n.target),t.add(et(e,n).target),t.add(tt(e,n).target));for(let n=this.waiting.length-1;n>=0;n--){let r=this.waiting[n],i=this.groups.find(e=>e.includes(r)),a=U(e.seed^++this.turn*0x41c64e6d),o=Math.floor(a()*i.length),s=Ue(i[o]),c,l=-1;for(let n=0;n<i.length;n++){let a=i[(o+n)%i.length];if(a===r||a.rare||this.availableAt[a.id]>e.time)continue;if(a.respawn){if(a.respawn>4||e.rocks.some(e=>e.parent===a.id&&!e.respawn))continue}else if(a.hp!==a.maxHp)continue;if(t.has(a.id)||e.pilots.some(e=>!e.respawn&&V(a.pos,e.pos)<(a.radius+100)**2))continue;let u=(Ue(a)===s?2:0)+ +!!a.respawn;if(u>l&&(c=a,l=u,u===3))break}c&&(c.respawn&&this.arriving.add(c.id),Ji(e,c,!0),this.waiting.splice(n,1))}}},Xi=()=>({x:0,y:0,z:0});function Zi(e){let t=Di(e),{team:n,hull:r,shield:i}=z[t.ship];return{...t,id:e,team:n,bot:!0,pos:ht(e),vel:Xi(),rot:{x:0,y:n,z:0,w:1-n},bank:0,spin:{x:0,y:0,z:0},drive:0,lateral:0,vertical:0,hull:r,shield:i,energy:1,boost:!1,respawn:0,safe:2,mined:0,hotMined:0,lifeMined:0,kills:0,deaths:0,earned:0,fire:0,end:Xi(),target:-1}}function Qi(e){return{rot:{...e.rot},forward:0,strafe:0,lift:0,boost:!1,fire:0}}function $i(e,t){return!e.pilots.some(n=>{if(n.respawn)return!1;let r=V(t.pos,n.pos);return r<(t.radius+32)**2||n.fire===1&&r<=(t.radius+320)**2&&tt(e,n,t).target===t.id})}function ea({ship:e,upgrades:t}){return{ship:e,upgrades:t?Je(t):void 0}}var ta=class{mode;state;random;orderRandom;fireOrder;contributors;controls;ore=new Yi;refits=new Map;bots;cooldowns;events=[];leg=0;constructor(e,t=`match`){this.mode=t;let n=Array.from({length:40},(e,t)=>Zi(t));this.random=U(e^0x7dc7ba21),this.orderRandom=U(e^0x942bd157),this.fireOrder=n.slice(),this.state={seed:e,time:0,left:Fe,teamCash:[0,0],fractures:[0,0],...yt(e,this.ore),pilots:n,hotZone:{pos:Xi(),radius:180,bonus:[0,0]}},this.controls=n.map(Qi),this.bots=n.map(()=>new zi),this.cooldowns=n.map(()=>({pulse:0,hit:0,repair:0})),this.contributors=this.state.rocks.map(()=>new Set);for(let e of n)nt(this.state,e)}join(e){let t=z[e.ship];if(!t||!this.state.left)return-1;let n=this.state.pilots.find(e=>e.bot&&e.team===t.team);return n?(this.replacePilot(n,e,!1),n.id):-1}leave(e){let t=this.state.pilots[e];this.state.left&&t&&!t.bot&&this.replacePilot(t,Di(e),!0)}queueRefit(e,t){if(this.mode!==`match`||!this.state.left||!Number.isInteger(e)||!Number.isInteger(t?.ship))return!1;let n=this.state.pilots[e];return!n||n.bot||z[t.ship]?.team!==n.team?!1:(this.refits.set(e,ea(t)),!0)}replacePilot(e,t,n){let r=B(e),i=e=>e.replace(/\s+/g,` `).toUpperCase().normalize(),a=new Set(this.state.pilots.filter(t=>t!==e).map(e=>i(e.name))),o=Ee(t.name),s=o.replace(/ [1-9]\d?$/,``);for(let e=2;a.has(i(o));e++)o=Ee(s,` `+e);this.refits.delete(e.id),e.bot=n,e.name=o,Object.assign(e,ea(t));let c=B(e);e.hull*=c.hull/r.hull,e.shield*=c.shield/r.shield,e.mined=e.hotMined=e.lifeMined=e.kills=e.deaths=e.earned=0,e.fire=0,this.controls[e.id]=Qi(e),this.bots[e.id]=new zi;for(let t of this.contributors)t.delete(e.id)}input(e,t){let n=this.state.pilots[e];n&&!n.bot&&!n.respawn&&(this.controls[e]=t)}step(e){let t=this.state;if(!t.left||!(e>0))return[];this.events=[],e=Math.min(e,t.left),t.time+=e,this.mode===`match`&&(t.left=Math.max(0,Fe-t.time),t.left<1e-8&&(t.left=0));let n=St(t);n!==this.leg&&(t.hotZone.bonus.fill(0),this.leg=n);for(let n of t.pilots)n.respawn?(n.respawn=Math.max(0,n.respawn-e),n.respawn||this.relaunch(n)):(n.safe=Math.max(0,n.safe-e),this.cooldowns[n.id].repair<=t.time&&(n.shield=Math.min(B(n).shield,n.shield+13*e)));for(let e of t.pilots)e.bot&&!e.respawn&&(this.controls[e.id]=this.bots[e.id].fly(t,e,this.random));for(let n of t.pilots)n.respawn||qi(n,this.controls[n.id],e);this.collisions(),this.mode===`match`&&this.reformRocks(e);let r=this.fireOrder;for(let n=r.length-1;n>=0;n--){let i=Math.floor(this.orderRandom()*(n+1)),a=r[i];if(r[i]=r[n],r[n]=a,!a.respawn&&(nt(t,a),a.fire&&this.fire(a,e),this.mode===`match`&&(t.teamCash[0]>=1e8||t.teamCash[1]>=1e8))){t.left=0;break}}if(!t.left){this.refits.clear();for(let e of t.pilots)e.earned+=Ke(t,e)}return this.events}reformRocks(e){let t=this.state;for(let n of t.rocks)n.parent===void 0&&n.respawn&&(n.respawn=Math.max(0,n.respawn-e),n.respawn||($i(t,n)?(this.ore.returning(t,n),n.hp=n.maxHp):n.respawn=1));dt(t,this.contributors),this.ore.retry(t)}relaunch(e){let t=this.refits.get(e.id);t&&(Object.assign(e,t),this.refits.delete(e.id)),e.pos=gt(e.id),e.vel=Xi();let n=this.state.rocks[2+e.team].pos,r=new oe().lookAt(new I().copy(e.pos),new I().copy(n),new I(0,1,0)),{x:i,y:a,z:s,w:c}=new o().setFromRotationMatrix(r);e.rot={x:i,y:a,z:s,w:c},e.spin=Xi(),e.bank=e.drive=e.lateral=e.vertical=0;let l=B(e);e.hull=l.hull,e.shield=l.shield,e.energy=1,e.safe=2.5,this.controls[e.id]=Qi(e),this.bots[e.id]=new zi,this.emit(`spawn`,e.id,-1,e.pos,Xe(e))}emit(e,t,n,r,i){let a={kind:e,actor:t,target:n,pos:{...r},radius:i,time:this.state.time};return this.events.push(a),a}fire(e,t){let{target:n,id:r,end:i}=e,{time:a,rocks:o,pilots:s}=this.state,c=e.fire===2,l=this.cooldowns[r];if(c){if(a<l.pulse)return;l.pulse=a+.18,this.emit(`pulse`,r,n,i,1)}if(n!==-1){if(a>=l.hit&&(this.emit(`hit`,r,n,i,c?1.4:.8),l.hit=a+.19),n>=0)c||this.mine(e,o[n],t);else{let r=s[-n-2];this.damage(r,e,(c?19:t*30)*B(e).combat)}}}pay(e,t){this.state.teamCash[e.team]+=t,this.mode===`match`&&(e.earned+=t)}mine(e,t,n){let r=this.contributors[t.id];if(r.add(e.id),t.hp=Math.max(0,t.hp-n*74*B(e).mining),t.hp>0)return;let i=H(t,this.state),a=We(t,i);this.state.fractures[e.team]++,e.mined++,e.lifeMined++,i&&(e.hotMined++,this.state.hotZone.bonus[e.team]+=a-We(t,!1)),this.pay(e,a);for(let t of r)t!==e.id&&this.pay(this.state.pilots[t],Re);r.clear();let o=this.emit(`mine`,e.id,t.id,t.pos,t.radius);o.cash=a,o.hot=i,o.rare=!!t.rare,ut(this.state,t,this.contributors,this.random)}damage(e,t,n){if(e.safe||e.respawn)return;this.cooldowns[e.id].repair=this.state.time+4;let r=Math.min(e.shield,n);e.shield-=r;let i=-(e.id+2);if(r&&!e.shield&&this.emit(`shield`,t.id,i,e.pos,Xe(e)),e.hull=Math.max(0,e.hull-(n-r)),e.hull>0)return;let a=t===e?0:Ge(e);t!==e&&(t.kills++,this.pay(t,a)),e.deaths++,e.lifeMined=0,e.respawn=2,e.fire=0,e.drive=e.lateral=e.vertical=0,e.boost=!1,e.vel=Xi(),e.target=-1,this.emit(`kill`,t.id,i,e.pos,Xe(e)).cash=a}collisions(){let{pilots:e,rocks:t}=this.state,n=new I;for(let r of e){if(r.respawn)continue;let i=Xe(r);for(let t=r.id+1;t<e.length;t++){let a=e[t];if(a.respawn)continue;let o=i+Xe(a),s=V(r.pos,a.pos);if(s>=o*o)continue;n.subVectors(r.pos,a.pos).normalize(),s||n.set(1,0,0);let c=(o-Math.sqrt(s))/2;r.pos.x+=n.x*c,r.pos.y+=n.y*c,r.pos.z+=n.z*c,a.pos.x-=n.x*c,a.pos.y-=n.y*c,a.pos.z-=n.z*c}for(let e of t){let t=i+e.radius;if(e.respawn||V(r.pos,e.pos)>=t*t)continue;n.subVectors(r.pos,e.pos).normalize(),n.lengthSq()||n.set(0,1,0),r.pos.x=e.pos.x+n.x*t,r.pos.y=e.pos.y+n.y*t,r.pos.z=e.pos.z+n.z*t;let a=-n.dot(r.vel);a<=0||(r.vel.x+=n.x*a*1.2,r.vel.y+=n.y*a*1.2,r.vel.z+=n.z*a*1.2,a>28&&(this.emit(`collision`,r.id,e.id,r.pos,i),this.damage(r,r,(a-28)*.32)))}}}};function na(e){let t=(e+1)**2,n=new fe(new Float32Array(3*t),3),r=new fe(new Float32Array(4*t),4),i=new(t>65535?Uint32Array:Uint16Array)(6*e*e),a=2/e,o=0;for(let t=0;t<=e;t++)for(let s=0;s<=e;s++){let c=s+(e+1)*t,l=a*s-1,u=a*t-1;n.setXYZ(c,l,u,a);let d=(s&1)*a,f=(t&1)*a*(l*u>0?-1:1);if(r.setXYZW(c,l-d,u-f,l+d,u+f),s===e||t===e)continue;let p=c+1,m=c+e+1,h=m+1,g=s<e/2==t<e/2;i[o++]=c,i[o++]=p,i[o++]=g?m:h,i[o++]=g?m:c,i[o++]=g?p:h,i[o++]=g?h:m}let s=new M;return s.setAttribute(`position`,n),s.setAttribute(`parents`,r),s.setIndex(new fe(i,1)),s}var ra=new I,ia=new I,aa=new oe,oa=new o,sa=3,ca=class{anchor=new I;started=0;last=-1/0;heat(e){return(1+N.smoothstep(this.last-this.started,0,1)*.6)*(1-N.smoothstep(e-this.last,0,sa))}},la=class{point=new I;current=new ca;previous=[new ca,new ca];strike(e,t){if(t-this.current.last>=sa||this.current.anchor.distanceTo(this.point)*e>2){let e=this.previous[1];this.previous[1]=this.previous[0],this.previous[0]=this.current,this.current=e,this.current.started=t,this.current.anchor.copy(this.point)}this.current.last=t}},ua=class extends s{geology;beam;trail;blocker;frame;cleavage;constructor(e,t,n){super(na(e),n,t),this.name=`Asteroid terrain `+e,this.frustumCulled=!1,this.count=0,this.instanceMatrix.setUsage(i);let r=e=>{let n=new l(new Float32Array(4*t),4).setUsage(i);return this.geometry.setAttribute(e,n),n};this.geology=r(`geology`),this.beam=r(`beam`),this.trail=[r(`cutA`),r(`cutB`)],this.blocker=r(`caster`),this.frame=r(`casterFrame`),this.cleavage=r(`cleavage`)}push(e,t,n,r,i,a,o,s,c,l,u,d){let f=this.count++;aa.compose(ra.copy(t),r,ia.setScalar(n)),this.setMatrixAt(f,aa),this.geology.setXYZW(f,Ye(e),a,o,i),u?this.cleavage.setXYZW(f,u.x,u.y,u.z,u.w):this.cleavage.setXYZW(f,0,0,0,0),this.beam.setXYZW(f,s.x,s.y,s.z,l?Ye(l.id):-1);for(let e=0;e<this.trail.length;e++)if(d){let t=d.previous[e],{x:n,y:r,z:i}=t.anchor;this.trail[e].setXYZW(f,n,r,i,t.heat(c))}else this.trail[e].setXYZW(f,0,0,0,0);l&&(ra.subVectors(l.pos,t).divideScalar(n).applyQuaternion(oa.copy(r).invert()),this.blocker.setXYZW(f,ra.x,ra.y,ra.z,l.radius/n),Tr(oa,l.id,c).invert().multiply(r),this.frame.setXYZW(f,oa.x,oa.y,oa.z,oa.w))}flush(){if(this.visible=this.count>0,this.visible)for(let e of[this.geology,this.beam,...this.trail,this.blocker,this.frame,this.cleavage,this.instanceMatrix])e.clearUpdateRanges(),e.addUpdateRange(0,e.itemSize*this.count),e.needsUpdate=!0}dispose(){this.geometry.dispose(),super.dispose()}},da=U(94761),fa=52,pa=12,ma=Array.from({length:fa},(e,t)=>{let n=2.4*t+.41*da(),r=.98-t*1.96/51,i=Math.sqrt(1-r*r),a=new I(i*Math.cos(n),i*Math.sin(n),r);return{dir:a,bend:new I(.35,.91,-.21).cross(a).normalize(),size:.029+.106*da()**2,drift:.23+.69*da(),twist:.81*da()-.32,start:.45*da()}}),ha=new I,ga=new I,_a=new I,va=new I,ya=new o,ba=new o,xa=new L,Sa=new I;function Ca(e,t,n,r){let{state:i,localId:a}=n,o=i.pilots[a];ha.subVectors(t.pos,e.position);let s=ha.length();if(ha.normalize(),xa.set(0,0,0,0),!o.respawn&&(o.fire===1||o.target<-1)&&(ga.subVectors(o.end,e.position),ga.length()>s-t.radius)){ga.normalize();let e=t.radius/s;if(ha.distanceToSquared(ga)<(1.7*e)**2){xa.set(ga.x,ga.y,ga.z,(.91-.58*r)*e);return}}let c=0;for(let n of i.rocks){if(n.respawn)continue;let i=n.id===o.target?4:n.rare?3:n.parent===void 0?0:2;if(i<=c)continue;ga.subVectors(n.pos,e.position);let a=ga.length();if(a<=s)continue;ga.normalize();let l=i===4?.88-.55*r:.31-.065*r,u=Math.max(n.radius/a,l*t.radius/s);if(!(ha.distanceToSquared(ga)>(1.25*t.radius/s+1.2*u)**2)&&(xa.set(ga.x,ga.y,ga.z,u),c=i,i===4))break}}var wa=class{chips=0;stamp=new Float64Array(144);blocked=new Float64Array(144);coverage=new Float32Array(144);rubble;plates;batches;constructor(e){this.rubble=new ua(8,168*fa,e),this.plates=new ua(32,144+pa,e),this.batches=[this.plates,this.rubble];for(let e of this.batches)e.name=`Settling material `+e.name,e.renderOrder=-700}reset(){this.stamp.fill(0),this.blocked.fill(0)}begin(){this.chips=0}crumble(e,t,n,r,i){if(this.chips>=pa)return;let{id:a,pos:o,radius:s}=t,{state:c,settings:l}=n,u=e.position.distanceTo(o),d=s*e.projectionMatrix.elements[5]/u,f=N.smoothstep(d,.016,.043)*N.smoothstep(u-s,2,9);if(!f)return;this.chips++;let{time:p}=c,m=Tr(ya,a,p),h=Ye(a),g=r<=0;if(xa.set(0,0,0,0),g){Ca(e,t,n,0);let c=1-N.smoothstep(-r,0,.32);c&&(va.set(.22+.78*c,f,.73*c),this.plates.push(a,o,s,m,0,0,-3,va,p,i,xa))}let _=l.quality===`low`||d<.054?24:fa,v=l.reducedMotion?.19:1;for(let e=0;e<(g?2*_:_);++e){let n=e>=_,c=ma[(e*7+a)%fa],l=((n?.086-.26*c.start:4*(c.start/.45)**2)-r)/(n?.53+c.drift*.39:.67+c.drift*.58);if(l<=0||l>=1)continue;let u=N.smoothstep(l,0,n?.082:.135)*(1-N.smoothstep(l,.35,1))*(n?.022+2.24*c.size:.027+.63*c.size);if(u*d<24e-5)continue;let y=v*l,b=Vr(h,c.dir)*(n?.52+.43*c.drift:1)+(.29+c.drift)*y*(n?.86:1.11);_a.copy(c.dir).multiplyScalar(b).addScaledVector(c.bend,y*c.twist*.91).applyQuaternion(m).multiplyScalar(s).add(o),ba.setFromAxisAngle(c.bend,e+y*(1.7+c.twist*3)).premultiply(m);let x=!g&&!i&&Sa.subVectors(o,_a).dot(q)>0?t:i;va.set(.28+.67*c.drift,f,n?.48:1),this.rubble.push(a+e+5,_a,s*u,ba,0,0,-5,va,p,x,xa)}}show(e,t,n,r){let{state:i,localId:a,settings:o}=n,{id:s,pos:c,radius:l,respawn:u}=t;if(!(u>0))return;let d=e.position.distanceTo(c),f=Math.min(d,ha.subVectors(c,i.pilots[a].pos).length())-l,p=N.smoothstep(f,32,62);if(!p)return;let m=l*e.projectionMatrix.elements[5]/d,h=1-N.smoothstep(u,1,2.8),g=i.time,_=Tr(ya,s,g);u<.89&&!$i(i,t)&&(this.blocked[s]=g);let v=1-N.smoothstep(u,.02,.89),y=g-this.blocked[s];if(this.blocked[s]&&y<.62){let e=u+y,t=.22*N.smoothstep(e,.19,.6),n=N.smoothstep(y,t,Math.min(t+.39,.76*e));v=.4+Math.max(0,v-.4)*n}let b=g-this.stamp[s],x=this.coverage[s],S=Math.max(3,(1-x)/u),C=this.stamp[s]>0&&b>=0&&b<.25?N.clamp(v,x-2.2*b,x+S*b):v;this.stamp[s]=g,this.coverage[s]=C,Ca(e,t,n,C),va.set(h,p,C),this.plates.push(s,c,l,_,0,0,-3,va,g,r,xa);let w=1-N.smoothstep(C,.58,.998);if(m<.022||!w)return;let T=Ye(s),E=o.quality===`low`?24:fa,ee=p*w*N.smoothstep(m,.022,.064);for(let e=0;e<E;++e){let n=ma[(e*7+s)%fa],i=N.smoothstep(h,n.start,n.start+.18);if(!i)continue;let a=(1-N.smoothstep(h,n.start,1))*(o.reducedMotion?.15:1),u=Vr(T,n.dir)-.7*n.size+n.drift*a;_a.copy(n.dir).multiplyScalar(u).addScaledVector(n.bend,a*n.twist).applyQuaternion(_).multiplyScalar(l).add(c),ba.setFromAxisAngle(n.bend,e+a*n.twist*3).premultiply(_),va.set(h,ee*i,C);let d=!r&&Sa.subVectors(c,_a).dot(q)>0?t:r;this.rubble.push(s+e+3,_a,l*n.size,ba,0,0,-4,va,g,d,xa)}}},Ta=()=>new b({uniforms:{ratio:{value:1}},vertexShader:`
    uniform float ratio;
    attribute vec2 glint;
    varying float energy;
    void main() {
      vec4 view = viewMatrix * vec4(position, 1.);
      gl_Position = projectionMatrix * view;
      gl_PointSize = ratio * clamp(glint.x / max(1., -view.z), 1., 3.3);
      energy = glint.y;
    }`,fragmentShader:`
    varying float energy;
    void main() {
      vec2 p = gl_PointCoord - .5;
      float a = 1. - smoothstep(.26, .55, length(p));
      vec3 glow = mix(vec3(.016, .023, .04), vec3(.87, .675, .47), energy);
      gl_FragColor = vec4(glow, a * .84);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,transparent:!0,depthWrite:!1}),Ea=new I,Da=12;function Oa(e,t){let n=t*(.62+.18*(e()+e())),r=new o(e()-.5,e()-.5,e()-.5,e()-.5).normalize();return{pos:Ea.clone(),radius:n,q:r}}var ka=class extends p{boulders=[];distant=[];near=[];flakes=new h(new M,Ta());seed;get capacity(){return this.boulders.length+this.distant.length+Da*144}constructor(){super(),this.name=`Orbital debris`;let e=U(951289),t=[],n=[];for(let r=0;r<14500;r++){let i=e()*Math.PI*2,a=.02+(Math.sin(i*11)+1)*.017,o=r<310,s=r>=310&&r<3310,c=o?.255:s?.155:a,l=4950+e()*6320,u=Math.sin(i),d=-Math.cos(i),f=.313*u+.113*d+.024*Math.sin(i*8)+(e()-e())*c+(r%6==0?.08:0);Ea.set(u,f,d),Ea.dot(q)/Ea.length()>.993||(Ea.multiplyScalar(l),o?this.boulders.push({pos:Ea.clone(),radius:l*(.0037+e()**3*.013)}):s?this.distant.push(Oa(e,l*(64e-5+e()**3*.0034))):(t.push(Ea.x,Ea.y,Ea.z),n.push(l*(.52+e()**3*1.83),e()**3)))}this.flakes.geometry.setAttribute(`position`,new F(t,3)),this.flakes.geometry.setAttribute(`glint`,new F(n,2)),this.flakes.onBeforeRender=e=>{this.flakes.material.uniforms.ratio.value=e.getPixelRatio()},this.flakes.renderOrder=-800,this.add(this.flakes)}update(e,t){if(this.flakes.visible=!e,!t||this.seed===t.seed)return;this.seed=t.seed;let n=U(this.seed^58431);this.near.length=0;for(let e of t.rocks)if(e.parent===void 0)for(let t=0;t<Da;t++)Ea.set(n()-.5,n()-.5,n()-.5).setLength(e.radius*(1.3+n()*2.6)).add(e.pos),this.near.push(Oa(n,.093+n()**3*1.13))}dispose(){this.flakes.geometry.dispose(),this.flakes.material.dispose()}},Aa=`
vec3 stoneLight(vec3 n, vec3 l, vec3 v, vec3 albedo, float roughness, float ore) {
  float nl = dot(n,l);
  if (nl <= 0.) return vec3(0.);
  float nv = max(.035,dot(n,v));
  float cosine = clamp(dot(l,v),-.99999,1.);

  // Two-lobe Henyey-Greenstein phase function. The coefficients come
  // from the visible-light fit to Bennu in Golish et al. (2021), table 6.
  const float b = .302;
  const float c = .453;
  vec2 d = 1. + b*b + vec2(-1.,1.) * (2.*b*cosine);
  vec2 lobes = (1. - b*b) * inversesqrt(d) / d;
  float phase = mix(lobes.y,lobes.x,.5 + .5*c);
  float halfTangent = sqrt((1. - cosine) / (1. + cosine));
  float opposition = 1. + 2.06 * .11 / (.11 + halfTangent);

  // Hapke's approximation of the Chandrasekhar H-function. A neutral
  // multiple-scattering factor suffices for low-albedo grains.
  vec2 mu = vec2(nl,nv);
  float w = clamp(dot(albedo,vec3(.2126,.7152,.0722)),.001,.5);
  float gamma = sqrt(1. - w);
  float r0 = (1. - gamma) / (1. + gamma);
  vec2 h = 1. / (1. - w * mu * (r0 + (.5 - r0*mu) * log(1. + 1./max(mu,vec2(.0001)))));
  float disk = nl / (nl + nv);
  vec3 diffuse = .25 * albedo * disk * (opposition * phase + h.x*h.y - 1.);

  // Exposed minerals have a second, narrow GGX lobe. The correlated
  // Smith visibility term suppresses unbounded glints at grazing angles.
  vec3 halfway = (l + v) * inversesqrt(2. + 2. * cosine);
  float nh = clamp(dot(n,halfway),0.,1.);
  float alpha = max(.075,roughness * roughness);
  float a2 = alpha * alpha;
  float denom = 1. + (a2 - 1.) * nh * nh;
  float distribution = a2 / (denom * denom);
  vec2 masking = sqrt(a2 + (1.-a2)*mu*mu);
  float visibility = .5 / dot(mu,masking.yx);
  vec3 f0 = mix(vec3(.035),vec3(.64,.39,.15),ore);
  vec3 fresnel = mix(f0,vec3(1.),pow(1. - sqrt(.5 + .5*cosine),5.));
  float exposed = .026 + .14 * (1.-roughness) * (1.-roughness) + .13 * ore;
  vec3 specular = fresnel * (exposed * nl * distribution * visibility);

  // The lunar-Lambert incidence term restores slope contrast near
  // opposition. At high phase angles use the full grazing response.
  float lunar = 1. - smoothstep(-.42,.97,cosine);
  float incidence = mix(.5 * (nl+nv),1.,.22 + .78*lunar);
  float exposure = incidence / (1. + 1.08*pow(max(0.,cosine),4.));
  return vec3(7.3,6.52,5.74) * exposure * (diffuse + specular);
}
`,ja=`
// Convolve a uniform spherical cap with a clamped cosine. Use the first
// three spherical harmonic bands. c is the cosine of its angular radius.
float planetLight(float mu, float c) {
  float area = 1. - c*c;
  return max(0., .5*(1.-c) + .5*area*mu + .15625*c*area*(3.*mu*mu-1.));
}
`,Ma=`
precision highp sampler2DArray;
uniform sampler2DArray terrain;

vec4 surface(vec3 p, float layer) {
  p /= dot(abs(p), vec3(1.));
  vec2 oct = p.xy;
  if (p.z < 0.) oct = (1. - abs(oct.yx)) * (step(vec2(0.), oct) * 2. - 1.);
  return textureLod(terrain, vec3(.5 + oct * (256. / 514.), layer), 0.);
}
float altitude(vec3 p, float layer) {
  return .7 + .5 * surface(p, layer).r;
}
`,Na=Ma+`
varying vec3 point;
varying vec3 normalLocal;
varying vec3 eye;
flat varying float radius;
flat varying mat3 localFrame;
varying vec3 worldPoint;
flat varying vec3 sunLocal;
flat varying vec3 planetLocal;
flat varying vec4 rock;
flat varying vec4 lit;
flat varying vec4 scars[2];
flat varying vec4 shadowBody;
flat varying vec4 shadowFrame;
flat varying vec4 splitFace;
`,Pa=Na+`
uniform vec3 sunlight;
uniform vec3 planet;
attribute vec4 geology; // relief slice, heat, flags (1 hot, 2 rare, negative inert), LOD blend
attribute vec4 cutA, cutB;
attribute vec4 beam;    // cutter contact, occluder layer (-1 when clear)
attribute vec4 cleavage; // exposed face at ejection, initial heat
attribute vec4 caster;
attribute vec4 casterFrame;
attribute vec4 parents;

vec3 displace(vec2 oct) {
  vec3 dir = vec3(oct, 1. - abs(oct.x) - abs(oct.y));
  dir.xy -= sign(dir.xy) * max(0., -dir.z);
  return normalize(dir) * altitude(dir, geology.x);
}

void main() {
  vec3 p = displace(position.xy);
  if (geology.w > 0.) {
    // As the asteroid recedes, odd vertices slide to the coarser triangle
    // edge. The next mesh has exactly the same outline at the switch.
    p = mix(p, (displace(parents.xy) + displace(parents.zw)) * .5, geology.w);
  }
  vec3 dir = normalize(p);
  vec3 tangent = normalize(cross(dir, abs(dir.z) < .96 ? vec3(0,0,1) : vec3(0,1,0)));
  vec3 bitangent = cross(dir,tangent);
  float e = .016;
  float x = altitude(dir + tangent * e, geology.x) - altitude(dir - tangent * e, geology.x);
  float y = altitude(dir + bitangent * e, geology.x) - altitude(dir - bitangent * e, geology.x);
  normalLocal = normalize(dir * (2. * e * length(p)) - tangent * x - bitangent * y);
  radius = length(instanceMatrix[0].xyz);
  mat3 toLocal = transpose(mat3(instanceMatrix)) / radius;
  sunLocal = toLocal * sunlight;
  planetLocal = toLocal * planet;
  lit = beam;
  scars[0] = cutA;
  scars[1] = cutB;
  shadowBody = caster;
  shadowFrame = casterFrame;
  splitFace = cleavage;
  // The 64-cell surface is the first with fine grains and slope detail.
  // Introduce them as its vertices move away from their parent edges.
  rock = vec4(geology.xyz, position.z == 2./64. ? 1. - geology.w : 1.);
  point = p;
  // The unplayable outer ring includes flat shards from a larger breakup.
  vec3 shape = geology.z == -1. ? vec3(1.,.51 + .49*fract(geology.x*.71),.93) : vec3(1.);
  vec3 body = p * shape;
  #ifdef SETTLING
    // A cold splinter has two sloping faces. Cut them at the vertices
    // so the narrow end stays visible when the splinter tumbles.
    if (geology.z == -5.) {
      body.y = clamp(p.y, -.54+.27*p.x-.15*p.z, .54-.32*p.x+.13*p.z) * beam.x;
      body.z *= .65 + .27 * fract(geology.x * .61);
    }
  #endif
  vec4 world = instanceMatrix * vec4(body,1.);
  localFrame = toLocal;
  worldPoint = world.xyz;
  eye = toLocal * (cameraPosition - world.xyz);
  gl_Position = projectionMatrix * viewMatrix * world;
}
`,Fa=`
// Both scans store tangent normals in RG and diffuse response in B.
// The three local projections move with the tumbling asteroid.
vec4 projectStone(sampler2D scan, vec3 p, vec3 w, vec2 bias) {
  vec3 a = texture(scan,p.zy).rgb;
  vec3 b = texture(scan,p.xz).rgb;
  vec3 c = texture(scan,p.xy).rgb;
  vec3 grad = vec3(
    dot(vec2(b.x,c.x)-bias.xx, w.yz),
    dot(vec2(a.y,c.y)-bias.yy, w.xz),
    dot(vec2(a.x-bias.x,b.y-bias.y), w.xy));
  return vec4(grad * 2., dot(vec3(a.b,b.b,c.b), w));
}
`,Ia=Na+Fa+Aa+ja+Ti+`
uniform sampler2D slate;
uniform sampler2D regolith;
uniform float planetCos;

vec3 toBlocker(vec3 d) {
  return d + 2. * cross(shadowFrame.xyz, cross(shadowFrame.xyz,d) + shadowFrame.w*d);
}

// Project the moving silhouette of the asteroid between this point and
// the star. The width of the penumbra grows with distance to the blocker.
float transmission(vec3 p, vec3 l) {
  if (lit.w < 0.) return 1.;
  vec3 ray = p - shadowBody.xyz;
  float depth = -dot(l,ray);
  vec3 lateral = ray + depth*l;
  float d = length(lateral);
  float r = shadowBody.w;
  float penumbra = max(.004, .00465*depth);
  if (d < .70*r - penumbra) return 0.;
  if (d > 1.15*r + penumbra) return 1.;
  if (d > .0001) {
    vec3 dir = toBlocker(lateral/d);
    vec3 rim = .31 * toBlocker(l);
    float h = altitude(dir,lit.w);
    h = max(h,.955 * max(altitude(dir-rim,lit.w),altitude(dir+rim,lit.w)));
    r *= h;
  }
  return smoothstep(r-penumbra,r+penumbra,d);
}

float visibility(vec3 p, vec3 l, float incidence, float daylight, float spread) {
  float litFraction = smoothstep(-.48,-.10,incidence);
  if (rock.z == -1.) return litFraction;
  litFraction *= transmission(p,l);
  if (litFraction <= 0.) return 0.;
  // The grazing ray can hit the far wall of a crater. Steeper rays clear
  // the ground sooner, so spend the same probes on the foot of the ledge.
  #ifdef CLOSE
    float reach = mix(.018,.010,daylight);
    const int steps = 9;
  #else
    float reach = mix(.059,.030,daylight);
    const int steps = 5;
  #endif
  vec2 bias = mix(vec2(.0022,.003),vec2(.00032,.00075),daylight);
  for (int i = 0; i < steps; i++) {
    vec3 q = p + reach * l;
    float clearance = length(q) - altitude(q, rock.x) + bias.x + bias.y*reach;
    float penumbra = spread + .00465 * reach;
    float shadow = smoothstep(-penumbra,penumbra,clearance);
    #ifdef CLOSE
      // The middle five probes overlap the coarse march.
      if (i < 2 || i > 6) shadow = mix(1.,shadow,rock.w);
    #endif
    litFraction = min(litFraction,shadow);
    reach *= 1.74;
  }
  return litFraction;
}

// Screen the extended planet with the highest slope along a ray to its
// bright crescent. Close ledges screen more of that disc than distant rims.
float horizon(vec3 q, vec3 direction) {
  float limit = 1.;
  float s = .049;
  for (int i = 0; i < 3; i++) {
    vec3 probe = q + direction * s;
    limit = min(limit,(length(probe) - altitude(probe, rock.x)) / s);
    s *= 3.;
  }
  return smoothstep(-.72,.44,limit);
}

void main() {
  vec3 smoothN = normalize(normalLocal);
  vec3 radial = normalize(point);
  vec3 v = normalize(eye);
  vec3 l = sunLocal;
  float incidence = dot(radial,l);
  #ifdef SETTLING
    float daylight = smoothstep(0.,.28,incidence);
  #else
    float daylight = step(0.,rock.z) * smoothstep(0.,.28,incidence);
  #endif
  float pixel = max(length(dFdx(radial)),length(dFdy(radial)));
  float resolved = 1. - smoothstep(.007,.031,pixel);
  vec4 profile = surface(radial,rock.x);
  vec3 q = radial * (.7 + .5 * profile.r);
  vec3 w = pow(abs(smoothN),vec3(4.));
  w /= dot(w,vec3(1.));
  float tilt = fract(rock.x * .7863);
  vec3 p = q + vec3(.47,.13,.61) * rock.x;
  vec4 bed = projectStone(slate,p*(.91 + .48 * tilt),w,vec2(.512,.499));
  vec4 dust = projectStone(regolith,p*(2.45 + 1.72 * tilt),w,vec2(.556,.582));

  // Broken faces of bedrock interrupt the smaller grit. Use a much longer
  // wavelength for strata, keeping all three projections fixed in the rock.
  vec3 weight = radial * radial;
  vec4 strata = projectStone(slate,p*.157,weight,vec2(.512,.499));
  float bands = clamp(4.1*(strata.w-.497),-.65,.65);
  float rubble = smoothstep(.20, .84, profile.b + (dust.w-.41)*.53 - .19*bands);
  // On gentle banks the thickest deposits bury the gravel. Retain the
  // fine grain on top. Bare outcrops and steep cuts still show the full scan.
  float silt = smoothstep(.56,.90,profile.b) * smoothstep(.70,.93,profile.g)
    * smoothstep(.73,.97,dot(smoothN,radial));
  vec3 gradient = mix(bed.xyz * 2.19, dust.xyz * 1.43, rubble * .91);
  gradient *= 1. - .82*silt;
  gradient += strata.xyz * (.54 - .35*rubble);
  #ifdef CLOSE
    vec4 grain = projectStone(regolith,p*14.23,w,vec2(.556,.582));
    gradient += grain.xyz * (.74 * rock.w);
    dust.w *= mix(1.,.73 + .67 * grain.w,rock.w);
    bed.w *= mix(1.,.83 + .42 * grain.w,rock.w);
  #endif
  vec3 variation = fwidth(normalize(smoothN + gradient));
  vec3 face = normalize(cross(dFdx(point),dFdy(point)));
  vec3 n = normalize(mix(smoothN,face,.31));
  #ifdef CLOSE
    vec3 cliff = cross(dFdx(q),dFdy(q));
    cliff *= inversesqrt(max(dot(cliff,cliff),1.e-19));
    n = normalize(mix(n,cliff,.61 * resolved * rock.w));
  #endif
  vec3 ground = n;
  n = normalize(n + gradient - n * dot(gradient,n));

  float spread = .00105 + min(.0035,.088*pixel);
  float litSun = visibility(q,l,incidence,daylight,spread);
  float relief = mix(2.*bed.w,2.32*dust.w,rubble);
  relief = mix(relief,.89 + .42*(bed.w-.49) + .21*(dust.w-.41),silt);
  float grains = clamp(dust.w-.403,-.22,.25) * (.58+.40*rubble) * (1.-.85*silt);
  float stratum = clamp(.97 + .57*bands,.53,1.42);
  float reflectance = min(2.42,relief * (.14 + relief * .86) * (1. + grains));
  vec3 mineral = mix(vec3(.045,.048,.052),vec3(.070,.063,.056),tilt);
  vec3 albedo = mineral * stratum * reflectance;

  // A signed distance map fixes the deep faults to the sculpt. Color only
  // exposed deposits. An angular lobe catches light along fractured flakes.
  float rare = step(1.5,rock.z);
  float bonus = max(0.,rock.z - 2.*rare);
  float offset = profile.a-.5 + .043*(bed.w-.49) + .054*(dust.w-.4) + .029*bands;
  float d = abs(offset);
  float aa = clamp(fwidth(offset)*.44,.002,.077);
  float seam = (.012 + .011 * bonus) * (1. - .62*bands);
  float pockets = smoothstep(.14,.66,.97 - .72*profile.b - .39*profile.g
    + 1.35*(dust.w-.403) + .95*(.497-bed.w) - .81*bands);
  float fracture = 1. - smoothstep(seam-aa,seam+aa,d);
  float deposit = fracture * pockets * step(0.,rock.z);
  float chip = smoothstep(.12,.43,dust.w*bed.w);
  float exposed = deposit * (.31 + .69*chip);
  // A new fragment shows pale unweathered planes under the crust. Its
  // hot inner edges fade while the pieces move away from one another.
  #ifdef SETTLING
    float fresh = rock.z == -5. ? lit.z : 0.;
    if (rock.z == -5.) {
      vec3 facet = cross(dFdx(worldPoint),dFdy(worldPoint));
      facet *= inversesqrt(max(dot(facet,facet),1.e-19));
      n = normalize(mix(n, localFrame * facet, .78));
      litSun = transmission(point,l);
    }
  #else
    float fresh = smoothstep(.08,.63,dot(radial,splitFace.xyz) +
      (.38*bands + .23*(.5-profile.b))*dot(splitFace.xyz,splitFace.xyz));
  #endif
  albedo = mix(albedo,vec3(.114,.112,.105)*reflectance,fresh*.82);

  // Cobalt inclusions follow the sculpted faults. A secondary seam
  // branches into glassy grains and dies out in the loose overburden.
  float crystal = 0.;
  float scatter = 0.;
  float farOre = 0.;
  if (rare > 0.) {
    farOre = smoothstep(3.,10.,length(eye)/radius);
    float width = .016 + .015*chip + .009*(1. - resolved) + .009*fresh + .008*farOre;
    float spine = 1. - smoothstep(width-aa,width+aa,d);
    float branch = abs(offset + .16*bands - .065 + .15*(bed.w-dust.w));
    float leaf = 1. - smoothstep(.011-aa,.011+aa,branch);
    float flecks = smoothstep(.22,.74,.36 - .52*bands + .37*chip + .36*pockets);
    crystal = max(spine*(.32 + .68*flecks),leaf*(.22+.61*chip)*pockets);
    scatter = exp2((-17.+6.*farOre)*d)*(.36 + .64*flecks);
    // Preserve some separate gold-bearing pockets in a hot zone.
    float gold = bonus * smoothstep(.21,.52,bands + .46*(dust.w-.41));
    crystal *= 1. - gold;
    exposed *= gold;
    albedo = mix(albedo,vec3(.028,.074,.21)*(.51 + relief),crystal);
  }
  float ore = min(1.,exposed * (.57 + .86*bonus));
  albedo = mix(albedo,vec3(.175,.103,.043)*(.38 + .93*relief),ore);

  float roughness = mix(.87,.53,smoothstep(.35,1.68,reflectance));
  roughness = mix(roughness,.305,max(ore,crystal));
  float a2 = roughness * roughness;
  roughness = sqrt(sqrt(min(1.,a2*a2 + .082 * dot(variation,variation))));
  float nl = max(0.,dot(n,l));
  float cavity = profile.g * profile.g;
  #ifdef SETTLING
    // An exposed flake catches more planetary light than sheltered
    // regolith. The intact chip still blocks sunlight from below it.
    cavity = mix(cavity,1.,.61*fresh);
  #endif
  float cavity3 = cavity * profile.g;
  float occlusion = .045 + .955 * mix(cavity3,cavity,daylight);
  vec3 color = stoneLight(n,l,v,albedo,roughness,ore) * litSun * occlusion;
  vec3 vein = dFdx(q)*dFdy(offset) - dFdy(q)*dFdx(offset);
  vein *= inversesqrt(max(1.e-18,dot(vein,vein)));
  vec3 h = (l+v) * inversesqrt(max(.00001,dot(l+v,l+v)));
  float ht = dot(h,vein);
  float sparkle = exp2(14.*(clamp(dot(h,n),0.,1.)-1.) - 58.*ht*ht);
  color += vec3(1.,.61,.26) * (1.7 * sparkle * ore * litSun * nl * cavity);

  // The planet supplies the broad cool source. Its bright crescent casts
  // a soft directional shadow under ledges. Black space gives no edge light.
  vec3 crescent = normalize(planetLocal+.56*l);
  float disk = planetLight(dot(n,planetLocal),planetCos);
  float day = planetLight(dot(n,crescent),.805);
  float sky = rock.z == -1. ? 1. : horizon(q,normalize(crescent+.32*ground));
  float access = mix(.50,1.,sky) * mix(cavity,cavity3,daylight);
  vec3 fill = vec3(.226,.270,.322) * mix(cavity,cavity3,daylight);
  fill += (vec3(.64,.89,1.14)*disk + vec3(.53,.61,.66)*day) * access;
  color += albedo * fill;
  float reflection = planetLight(dot(reflect(-v,n),planetLocal),planetCos);
  vec3 alloy = mix(vec3(.022,.032,.047),vec3(.265,.157,.058),ore);
  color += alloy * (reflection * access * (1.25 - roughness));

  #ifdef SETTLING
    // The settling pass uses beam.xyz for phase, opacity and coverage.
    // On cold flakes (-5) these are thickness, opacity and fresh stone.
    // It uses cleavage for a clear sight line to the target behind it.
    // Nearby emitters can touch the motes, but a shot that passes through
    // must not look like a bright impact on a non-solid body.
    color += min(vec3(.14), illuminate(q,n,v,albedo,0.,cavity));
    float phase = lit.x;
    float alpha;
    if (rock.z == -3.) {
      // Break broad areas of stone into islands. Large hollows stay
      // between the leading plates, even on a delayed return.
      vec3 joint = sin(q*vec3(7.7,9.3,6.1) + .57*q.yzx + .41*bands + rock.x);
      float ridges = dot(joint, joint.zxy)*.129;
      float island = .23*profile.g - .10*profile.b + .21*profile.r + .25*d
        + ridges - .106*bands;
      float finish = lit.z;
      float edge = min(island-(.92-.55*phase-.194*finish),d-(.22-.12*phase-.061*finish));
      float softness = clamp(.62*fwidth(edge),.005,.047-.018*finish);
      alpha = smoothstep(-softness,softness,edge)*smoothstep(.12,.48,phase);
      // As the loose blocks settle, the lips meet and occlude less of
      // the returning face. Match the live albedo before the final frame.
      color *= mix(.53 + .47*smoothstep(-.02,.105,edge),1.,smoothstep(.70,1.,finish));
    } else {
      alpha = .94;
    }
    if (splitFace.w>0.) {
      vec3 ray = normalize(worldPoint-cameraPosition);
      float range = distance(ray,splitFace.xyz)/splitFace.w;
      alpha *= smoothstep(.75,1.3,range);
    }
    gl_FragColor = vec4(color,alpha*lit.y);
  #else
  if (rock.z >= 0.) {
    color += illuminate(q,n,v,albedo,max(ore,crystal),cavity);
    // At range the filtered signal covers only a few pixels. Preserve a
    // warm trace in the active pockets without outlining the whole body.
    float amber = bonus * exposed * (.34 + .22*(1. - resolved));
    color += vec3(1.,.439,.099) * amber * (.53 + .85*cavity);
    if (rare > 0.) {
      float glow = crystal * (.27 + .44*chip + .20*(1. - resolved));
      float facets = .63*sparkle*litSun*nl + .24*reflection*access;
      float glint = crystal * (facets + .41*smoothstep(.55,.95,chip));
      color += vec3(.026,.12,1.) * (glow + .075*scatter*relief) * (.44 + .86*cavity);
      color += vec3(.145,.405,1.9) * (glint * cavity);
      // When single grains fall below pixel size their radiance survives
      // in clumps on the same fault and leaks onto immediately adjacent grit.
      float glints = smoothstep(.14,.49,.18 + .27*pockets - .44*bands +
        .85*(dust.w-.42) + .54*(bed.w-.49));
      vec3 silver = mix(vec3(.086,.27,1.12),vec3(.48,.82,1.72),glints*glints);
      color += farOre * (silver * crystal * (.30 + .54*glints + .43*facets)
        + vec3(.013,.051,.23) * scatter * relief) * (.35 + .82*cavity);
    }
    if (splitFace.w > 0.) {
      vec3 cooling = mix(vec3(1.,.215,.041),vec3(.145,.405,1.9),rare);
      color += cooling * (splitFace.w * fresh * (.086*reflectance + .68*fracture) * cavity);
    }

    // Combine overlapping cuts before shading so a sweep leaves one
    // ragged molten edge. The cooler centre exposes the excavated stone.
    if (rock.y > 0.) {
      float pit = 0., rim = 0., glow = 0.;
      for (int i = 0; i < 3; i++) {
        vec4 mark = i == 0 ? vec4(lit.xyz,rock.y) : scars[i-1];
        if (mark.w <= 0.) continue;
        float range = length(point-mark.xyz) * radius / max(1.,mark.w);
        mark.w = min(1.,mark.w);
        float edge = range * (.93 + .38*bands + .69*(dust.w-.42) + .55*(bed.w-.49));
        pit = max(pit,mark.w * (1.-smoothstep(1.25,2.1,edge)));
        rim = max(rim,mark.w * (1.-smoothstep(.06,.68,abs(edge-1.73))));
        glow = max(glow,mark.w * (1.-smoothstep(2.,6.,range)) / (1.+.27*range*range));
      }
      vec3 molten = mix(vec3(1.,.095,.006),vec3(.083,.32,1.7),rare);
      vec3 core = mix(vec3(1.,.53,.12),vec3(.37,.71,1.),rare);
      color *= 1. - .89*pit;
      color += molten * (glow*(.48 + 2.4*fracture) + rim*(.36 + 1.7*chip + .5*rubble));
      color += core * (rim*rim*rim*(.34 + 1.5*fracture) + pit*fracture*.75);
    }
  } else if (rock.z == -1.) {
    color = mix(color,vec3(.008,.015,.029),.13) * .79;
  }
  gl_FragColor = vec4(color,1.);
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`,La=[[1.06,1.125,.402,10,4],[.058,.948,.055,49,6],[.164,.899,.027,80,2],[.267,.783,.041,93,0],[.354,.557,.022,177,7],[.408,.944,.031,126,3],[.679,.847,.027,120,1],[.758,.821,.016,220,4],[.993,.487,.018,180,8],[.312,.645,.011,226,9],[.253,.674,.009,241,6],[.163,.803,.012,269,1],[.089,.74,.008,325,6],[.024,.895,.009,224,5],[.221,.85,.015,130,0]],Ra=.4,za=new I(3,3,3),Ba=new I;function Va(e,t,n){if(n<=Math.abs(e-t))return Math.min(1,t*t/(e*e));let r=(n*n+e*e-t*t)/(2*n),i=Math.sqrt(Math.max(0,e*e-r*r)),a=e*e*Math.atan2(i,r)+t*t*Math.atan2(i,n-r);return N.clamp((a-n*i)/(Math.PI*e*e),0,1)}function Ha(e,t,n,r){let i=1;r&&(r.caster=void 0);for(let a of n){if(a.respawn)continue;Ba.subVectors(a.pos,e);let n=Ba.dot(q);if(n<=0)continue;let o=Ba.lengthSq()-n*n,s=Math.max(.001,t,.00465*n),c=s+a.radius;if(o>=c*c)continue;let l=1-Va(s,a.radius,Math.sqrt(Math.max(0,o)));l<i&&(i=l,r&&(r.caster=a))}return i}var Ua=class{scene;hidden=new Set;surfaceMaps={terrain:{value:null},slate:{value:null},regolith:{value:null}};time=0;seed=-1;lastFractures=0;expiring=new Map;spots=new Map;incident=new wi;menuTime=0;belt=new ka;materials;reform;levels;frustum=new y;matrix=new oe;sphere=new S;position=new I;view=new I;orientation=new o;inverse=new o;splitFace=new L;activeBeams=new Map;shadow={};loaded=!1;detail={level:0,blend:0};quality=`auto`;ready;constructor(e){this.scene=e;let t={...this.surfaceMaps,sunlight:{value:q},planet:{value:Zn},planetCos:{value:Qn},sourceCount:this.incident.count,origins:this.incident.centers,flux:this.incident.flux};this.materials=[!1,!0].map(e=>new b({uniforms:t,vertexShader:Pa,fragmentShader:Ia,defines:e?{CLOSE:1}:{}}));let n=new b({uniforms:t,vertexShader:Pa,fragmentShader:Ia,defines:{SETTLING:1,CLOSE:1},transparent:!0,depthWrite:!1});this.materials.push(n),this.reform=new wa(n);let r=Math.max(432+Jr.length,La.length);this.levels=[4,8,16,32,64,128,256].map(e=>new ua(e,r+(e<=16?this.belt.capacity:0),this.materials[+(e>=64)])),this.levels.push(...this.reform.batches);let i=new u;this.ready=Promise.all([Cr(),i.loadAsync(`./rocks/slate.jpg`),i.loadAsync(`./rocks/regolith.jpg`)]).then(([e,t,n])=>{for(let e of[t,n])e.wrapS=e.wrapT=T,e.anisotropy=2;this.surfaceMaps.terrain.value=e,this.surfaceMaps.slate.value=t,this.surfaceMaps.regolith.value=n,this.loaded=!0}),e.add(this.belt,...this.levels)}visible(e,t){return this.sphere.center.copy(e),this.sphere.radius=t*1.15,this.frustum.intersectsSphere(this.sphere)}submit(e,t,n,r,i,a=-1,o,s,c){let l=Math.max(1,e.position.distanceTo(n)),u=a===-1;if(u&&l<30&&(r*=N.smoothstep(l,5,30),r<.001))return;Er(this.detail,r*e.projectionMatrix.elements[5]/l,this.quality,u);let{level:d,blend:f}=this.detail;this.levels[d].push(t,n,r,i,f,o?.current.heat(this.time)??0,a,o?.point??za,this.time,s,c,o)}begin(e,t,n,r){this.time=n,this.incident.count.value=0;let i=t.quality===`low`;this.belt.visible=!0,this.belt.update(i,r?.state),this.quality=t.quality,this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(e.projectionMatrix,e.matrixWorldInverse));for(let e of this.levels)e.count=0;for(let[t,r]of this.belt.boulders.entries())this.visible(r.pos,r.radius)&&this.submit(e,t,r.pos,r.radius,Tr(this.orientation,t,n*.11));for(let t of r?[this.belt.distant,this.belt.near]:[this.belt.distant])for(let n=0;n<t.length;n++){let r=t[n];this.visible(r.pos,r.radius)&&this.submit(e,n,r.pos,r.radius,r.q)}}clearFlight(){this.spots.clear(),this.expiring.clear(),this.reform.reset()}menu(e,t,n,r=!1){if(!this.loaded)return;if(r){this.belt.visible=!1;for(let e of this.levels)e.count=0,e.flush();return}n.reducedMotion||(this.menuTime+=t),this.clearFlight();let i=this.menuTime;this.begin(e,n,i);let a=2/e.projectionMatrix.elements[0],o=2/e.projectionMatrix.elements[5];for(let[t,n,r,s,c]of La){if(e.aspect<1&&s<50)continue;let l=Math.sin(.16*i+c),u=s*(1+.021*l);this.position.set((t-.5)*a*u+.185*l,(.5-n)*o*u+.083*Math.sin(.28*i+c),-u);let d=s*o*r;this.position.dot(q)/this.position.length()+.5*r*r>.989||this.submit(e,c,this.position,d,Tr(this.orientation,c,i*.43),-2)}for(let e of this.levels)e.flush()}trackChipExpiry(e){let{state:t,localId:n,events:r}=e,i=t.fractures[0]+t.fractures[1],a=i-this.lastFractures;if(this.lastFractures=i,this.expiring.size){if(e.tutorial||t.pilots[n].respawn||t.time-this.time>Ra)this.expiring.clear();else{for(let e of r)e.kind===`mine`&&(this.expiring.delete(e.target),e.time>this.time&&a--);for(let[e,n]of this.expiring){let r=n<0?a>0:t.time-n>.9;!t.rocks[e]?.respawn||r?this.expiring.delete(e):n<0&&this.expiring.set(e,t.time)}}}}play(e,t,n=!1){if(this.hidden.clear(),!this.loaded)return;let{state:r,localId:i,settings:a}=t,o=r.pilots[i];(n||this.seed!==r.seed||r.time<this.time)&&this.clearFlight(),this.trackChipExpiry(t),this.reform.begin(),this.seed=r.seed,this.incident.aft.set(0,0,1).applyQuaternion(o.rot),this.begin(e,a,r.time,t);for(let{id:t,pos:n,radius:r,q:i}of Jr)this.visible(n,r)&&this.submit(e,t,n,r,i,-2);this.activeBeams.clear();for(let e of r.pilots)e.fire===1&&e.target>=0&&!e.respawn&&(!this.activeBeams.has(e.target)||e.id===i)&&this.activeBeams.set(e.target,e.id);let s=this.view.subVectors(e.position,o.pos),c=s.length();s.normalize();for(let n of r.rocks){if(n.respawn){if(this.spots.delete(n.id),!t.tutorial&&n.parent===void 0&&!n.hp&&n.respawn<2.8&&this.visible(n.pos,n.radius*1.6))Ha(n.pos,n.radius,r.rocks,this.shadow),this.reform.show(e,n,t,this.shadow.caster);else if(n.parent!==void 0){let i=this.expiring.get(n.id);i!==void 0&&this.visible(n.pos,n.radius*1.8)&&(Ha(n.pos,n.radius,r.rocks,this.shadow),this.reform.crumble(e,n,t,i-r.time,this.shadow.caster))}continue}if(!this.visible(n.pos,n.radius))continue;if(!a.cockpit&&!o.respawn){Ba.subVectors(n.pos,o.pos);let e=Ba.dot(s);if(e>0&&Ba.addScaledVector(s,-Math.min(c,e)).lengthSq()<(1.15*n.radius+1)**2){this.hidden.add(n.id);continue}}let i=Tr(this.orientation,n.id,r.time),l=this.activeBeams.get(n.id),u=this.spots.get(n.id);if(l!==void 0){let t=r.pilots[l];u||(u=new la,this.spots.set(n.id,u)),Kr(u.point,n,t.pos,t.end,r.time,e,a.quality).sub(n.pos).divideScalar(n.radius).applyQuaternion(this.inverse.copy(i).invert()),u.strike(n.radius,r.time)}if(n.parent!==void 0){let e=r.rocks[n.parent],i=t.tutorial?.stage===`chip`?t.tutorial.elapsed:20-e.respawn,a=Tr(this.inverse,n.id,r.time-i);Ba.subVectors(e.pos,n.pos).normalize().applyQuaternion(a.invert()),this.splitFace.set(Ba.x,Ba.y,Ba.z,1-N.smoothstep(i,0,.66))}if(Ha(n.pos,n.radius,r.rocks,this.shadow),n.parent!==void 0&&!t.tutorial&&!o.respawn){let i=at(r.rocks,n);i<Ra&&this.expiring.set(n.id,-1),i>0&&i<=4&&l===void 0&&this.reform.crumble(e,n,t,i,this.shadow.caster)}let d=Number(H(n,r))+(n.rare?2:0);this.submit(e,n.id,n.pos,n.radius,i,d,u,this.shadow.caster,n.parent===void 0?void 0:this.splitFace)}for(let e of this.levels)e.flush()}illuminate(e,t,n){this.incident.update(e,t,n)}dispose(){this.scene.remove(this.belt,...this.levels),this.clearFlight(),this.belt.dispose();for(let e of this.levels)e.dispose();for(let e of this.materials)e.dispose();for(let e of Object.values(this.surfaceMaps))e.value?.dispose()}},Wa=13,Ga={x:0,y:0,z:1};function Ka(e){let t=Uint8Array.from({length:32**3},()=>e()*256),r=new ge(t,32,32,32);return r.format=n,r.magFilter=r.minFilter=de,r.wrapS=r.wrapT=r.wrapR=T,r.needsUpdate=!0,r}var qa=class{mesh;buffer;data;used=0;recycle=0;dirty=!1;constructor(t,n,r){let a=r.geometry??new e(2,2),o=new E;for(let e of[`position`,`sector`,`pigment`])a.hasAttribute(e)&&o.setAttribute(e,a.getAttribute(e));o.setIndex(a.index),this.data=new Float32Array(Wa*r.capacity),this.buffer=new D(this.data,Wa).setUsage(i);for(let[e,t]of[`iCenter`,`iVector`,`iTint`].entries())o.setAttribute(t,new f(this.buffer,4,e*4));o.setAttribute(`iSun`,new f(this.buffer,1,12));let s=new b({...r.shader,uniforms:n,transparent:r.blend!==`opaque`,blending:r.blend?1:2,depthWrite:r.blend===`opaque`});s.name=r.name,this.mesh=new P(o,s),this.mesh.name=r.name,this.mesh.renderOrder=r.order,this.mesh.frustumCulled=!1,this.mesh.visible=!1,t.add(this.mesh)}clear(){this.used=this.recycle=0,this.mesh.visible=!1}expire(e){let t=this.data;for(let n=this.used-Wa;n>=0;n-=Wa)e<t[n+3]+t[n+7]||(this.used-=Wa,n!==this.used&&(t.copyWithin(n,this.used,this.used+Wa),this.dirty=!0))}add(e,t,n,r,i,a,o=1){let s=this.data,c=this.used;c===s.length?(c=this.recycle,this.recycle=(c+Wa)%s.length):this.used+=Wa,s[c]=e.x,s[c+1]=e.y,s[c+2]=e.z,s[c+3]=t,s[c+4]=n.x,s[c+5]=n.y,s[c+6]=n.z,s[c+7]=r,s[c+8]=i[0],s[c+9]=i[1],s[c+10]=i[2],s[c+11]=a,s[c+12]=o,this.dirty=!0}commit(){this.mesh.visible=this.used>0,this.mesh.geometry.instanceCount=this.used/Wa,this.dirty&&this.used&&(this.buffer.clearUpdateRanges(),this.buffer.addUpdateRange(0,this.used),this.buffer.needsUpdate=!0,this.dirty=!1)}warmup(){this.used||=(this.add(Ga,0,Ga,1,[0,0,0],1),this.commit(),0)}dispose(){this.mesh.removeFromParent(),this.mesh.geometry.dispose(),this.mesh.material.dispose()}},Ja=`
  attribute vec4 iCenter, iVector, iTint;
  attribute float iSun;
  uniform float seconds;
`,Ya=`
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`,Xa=`
  varying vec3 uvLine;
  varying vec4 tint;
  void segment(vec3 tail, vec3 head, float size, float pixelFloor) {
    vec3 a = (viewMatrix * vec4(tail, 1.)).xyz;
    vec3 b = (viewMatrix * vec4(head, 1.)).xyz;
    if (max(-a.z, -b.z) < .15) {
      gl_Position = vec4(2., 2., 2., 1.);
      return;
    }
    if (a.z > -.15) a = mix(a,b,(a.z + .15) / (a.z-b.z));
    if (b.z > -.15) b = mix(b,a,(b.z + .15) / (b.z-a.z));
    vec2 axis = b.xy / -b.z - a.xy / -a.z;
    float len = length(axis);
    vec2 along = len > 1e-6 ? axis / len : vec2(1.,0.);
    uvLine.x = position.x * .5 + .5;
    vec3 center = mix(a, b, uvLine.x);
    // Measure the transverse falloff on screen even when the cutter
    // extends from right under the pilot to the opposite side of the belt.
    uvLine.yz = vec2(position.y,1.) * -center.z;
    float width = max(pixelFloor, min(size / -center.z, .016));
    // End-on sparks remain round as the projected length approaches zero.
    center.xy += -center.z * (width * position.y * vec2(-along.y,along.x)
                       + along * position.x * max(0., .45 * width - .5 * len));
    gl_Position = projectionMatrix * vec4(center, 1.);
  }
`,Za={vertexShader:Ja+Xa+`
    varying vec3 wave;
    void main() {
      tint = iTint;
      bool missed = iCenter.w < 0.;
      float floorWidth = iVector.w >= 0. ? .0073 : missed ? .006 : .0093;
      segment(iCenter.xyz, iVector.xyz, abs(iCenter.w), floorWidth);
      // The instrument deck hides most of a cockpit beam's near end.
      float reach = length(iCenter.xyz - cameraPosition) < 4. ? 2.45 : 1.;
      wave = vec3(uvLine.x * length(iVector.xyz - iCenter.xyz), iVector.w,
                  missed ? (1. - (1. - uvLine.x) * reach) * uvLine.z : -1.);
      if (missed) tint.w *= .36;
    }
  `,fragmentShader:`
    varying vec3 uvLine;
    varying vec3 wave;
    varying vec4 tint;
    uniform float seconds;
    void main() {
      float x = uvLine.x;
      float phase = wave.x * .86 - seconds * 56.;
      float modulation = .88 + .08 * sin(phase) + .04 * sin(phase * 2.45);
      float y = uvLine.y / uvLine.z;
      float radial = abs(y) * modulation;
      float r2 = radial * radial;
      float width = clamp(.5 * fwidth(y), .125, .28);
      float hot = exp(-1.7 * r2 / (width * width));
      float halo = .55 * exp(-14. * r2) + .24 * exp(-4.4 * r2);
      if (wave.y >= 0.) {
        // A brief flash excites the full path. The hot front bunches
        // near contact and leaves a cooler tail along the same ray.
        float delta = x - (.25 + .92*wave.y);
        float jet = exp(-delta*delta*(delta > 0. ? 128. : 21.));
        float trail = smoothstep(-.57,.0,delta)*(1.-smoothstep(.0,.11,delta));
        float flash = .085 + .48*exp(-5.*wave.y);
        float radiance = (.64*hot + .38*halo) * flash
                       + hot*(jet*1.52+.46*trail) + halo*(jet*.74+.31*trail);
        vec3 plasma = mix(tint.rgb,vec3(2.,1.89,1.66),(.23+.53*jet)*hot);
        gl_FragColor = vec4(plasma,tint.w*radiance*(1.-smoothstep(.76,1.,radial)));
        ${Ya}
        return;
      }
      float energy = modulation;
      // Fade a miss in screen space, before the streams converge. Otherwise
      // their additive overlap can look like a hit on a distant asteroid.
      energy *= 1. - smoothstep(.19,.84,wave.z / uvLine.z);
      vec3 plasma = mix(tint.rgb, vec3(1.7), hot * .64);
      gl_FragColor = vec4(plasma, tint.w * energy * (hot + halo) * (1.-smoothstep(.76,1.,radial)));
      ${Ya}
    }
  `},Qa=`
  varying vec3 uvLine;
  varying vec4 tint;
  void main() {
    // A round luminous head with a tapered motion trail. Both ends of the
    // exposure reach zero, including grains crossing close to the camera.
    float x = uvLine.x;
    float along = (x-.68) / (x < .68 ? .68 : .32);
    float across = uvLine.y / (uvLine.z * (.46 + .54*x));
    float core = max(0.,1. - along*along - across*across);
    float glow = core * core * (1. + .43 * core * core);
    gl_FragColor = vec4(tint.rgb, tint.a * glow);
    ${Ya}
  }
`,$a={vertexShader:Ja+Xa+`
    void main() {
      float age = max(0., seconds - iCenter.w);
      float heat = clamp(1. - age / iVector.w, 0., 1.);
      vec3 p = iCenter.xyz + iVector.xyz * age;
      float distanceToEye = length(cameraPosition-p);
      float brightness = heat * 1.38 * smoothstep(1.5,10.,distanceToEye);
      vec3 core = iTint.b > 1. ? vec3(.73,.85,1.) : vec3(1.,.51,.21);
      tint = vec4(mix(iTint.rgb * .18, iTint.rgb + core * pow(heat,8.), heat), brightness);
      float size = min(abs(iTint.w), distanceToEye * .008);
      if (iTint.w < 0.) {
        // Sunlight catches the occasional tumbling grain after the sparks cool.
        float glint = .5 + .5*sin(dot(iVector.xyz,vec3(.82,.13,.71)) + 23.*age);
        float light = .23*heat + iSun*(.17+.91*pow(glint,4.));
        tint = vec4(iTint.rgb,brightness*light);
        segment(p - iVector.xyz * min(age + .001, .003), p, size, .0015);
      } else {
        segment(p - iVector.xyz * min(age + .003, .017), p, size, .0024);
      }
    }
  `,fragmentShader:Qa},eo={vertexShader:Ja+Xa+`
    uniform vec3 drift;
    uniform float rush;
    void main() {
      vec3 rel = mod(iCenter.xyz - cameraPosition + 54.,108.) - 54.;
      float distanceFade = smoothstep(3.,11.,length(rel)) * (1.-smoothstep(28.,54.,length(rel)));
      vec3 p = cameraPosition + rel;
      // Project only local dust into longer trails at high speed. Keep
      // the approach corridor clear and leave the star field fixed.
      vec3 view = mat3(viewMatrix) * rel;
      float edge = smoothstep(.19, .74, length(view.xy) / max(.1, -view.z));
      float passing = edge * smoothstep(.61, 1., rush);
      tint = vec4(iTint.rgb, iCenter.w * distanceFade * (.12 + .49 * rush + .47 * passing));
      segment(p + drift * iVector.x * (1. + .38 * passing), p, iTint.w, .0015 + .0008 * passing);
    }
  `,fragmentShader:Qa},to={vertexShader:Ja+`
    varying vec2 disk;
    varying vec4 tint, profile;
    void main() {
      vec4 center = viewMatrix * vec4(iCenter.xyz, 1.);
      float r = min(iCenter.w, max(0., -center.z) * .55);
      disk = position.xy * vec2(iVector.z,1.);
      tint = vec4(iTint.rgb, iTint.w * smoothstep(.25,1.3,-center.z));
      profile = iVector;
      center.xy += disk * r;
      gl_Position = projectionMatrix * center;
    }
  `,fragmentShader:`
    varying vec2 disk;
    varying vec4 tint, profile;
    void main() {
      float r = length(disk);
      vec2 n = disk / max(r,.0001);
      float lobes = 1. + .24 * dot(profile.xy, n) + .18 * (n.x*n.y);
      float dist = r * lobes;
      float core = (1. - smoothstep(.024, .106, dist)) * step(0.,profile.w);
      float bloom = .88*exp(-dist * 5.) + .42*exp(-dist*16.);
      float flare = abs(profile.w) * exp(-abs(disk.y)*95. - abs(disk.x)*2.1);
      float diffraction = exp(-abs(dot(disk,vec2(.43,.903)))*48. - r*3.1)
                        + exp(-abs(dot(disk,vec2(.903,-.43)))*48. - r*3.1);
      float fade = 1.-smoothstep(.7,1.,max(abs(disk.x)/profile.z,abs(disk.y)));
      vec3 corona = mix(tint.rgb, vec3(1.7,1.45,1.15), .33 * exp(-r*4.));
      float energy = core + bloom + flare + diffraction * abs(profile.w) * .19;
      gl_FragColor = vec4(mix(corona,vec3(3.),core),tint.a * energy * fade);
      ${Ya}
    }
  `},no=`
  uniform vec4 source;
  uniform vec3 flux;
  varying vec3 toSource;
`,ro=no+`
  vec3 incidentLight(vec3 n, vec3 v, vec3 albedo, float gloss) {
    float d2 = dot(toSource,toSource);
    float r2 = source.w * source.w;
    if (d2 >= r2) return vec3(0.);
    float soft = max(.25,.055*source.w);
    float cosine = clamp((dot(n,toSource)+.31*soft)*inversesqrt(d2+soft*soft),0.,1.);
    float falloff = 1. - d2/r2;
    vec3 power = flux * (falloff*falloff / (d2+soft*soft));
    vec3 h = toSource*inversesqrt(max(d2,.0001)) + v;
    float nh = clamp(dot(n,h)*inversesqrt(max(.00001,dot(h,h))),0.,1.);
    float sparkle = exp2(28.*(nh-1.)) * gloss;
    return (albedo*.3183 + sparkle) * cosine * power / (1. + power*.091);
  }
`,io=`
  vec3 coolFault(vec3 color, float elapsed, float seed) {
    float ember = smoothstep(.308, .49+.036*seed, elapsed);
    float fade = smoothstep(.4, .628+.079*seed, elapsed);
    vec3 fading = color.b > color.r ? vec3(.013,.044,.34) : vec3(.68*color.r,.053,.006);
    return mix(color, fading, ember) * (1.-.56*fade);
  }
`,ao=Fa+Aa+ja+ro+`
  uniform sampler2D slate, regolith;
  uniform float planetCos;
  vec3 mineralLight(vec3 p, vec3 face, vec3 v, vec3 l, vec3 bounce, float transmission,
                    float tilt, float fresh, float cover, float cavity, out vec3 scans) {
    vec3 w = pow(abs(face),vec3(4.));
    w /= dot(w,vec3(1.));
    vec4 bed = projectStone(slate,p*(.91+.48*tilt),w,vec2(.512,.499));
    vec4 dust = projectStone(regolith,p*(2.45+1.72*tilt),w,vec2(.556,.582));
    fresh = smoothstep(.08,.88,fresh + .46*(dust.w-.41));
    float rubble = smoothstep(.12,.87,cover + (dust.w-.41)*.53) * (1.-.78*fresh);
    vec3 gradient = mix(bed.xyz * 2.31,dust.xyz * 1.34,rubble*.83);
    vec3 n = normalize(face + gradient - face * dot(gradient,face));
    float relief = mix(2.*bed.w,2.27*dust.w,rubble);
    float grit = min(2.35,relief * (.19 + relief * .81));
    scans = vec3(bed.w,dust.w,grit);
    vec3 crust = mix(vec3(.045,.048,.052),vec3(.070,.063,.056),tilt);
    vec3 albedo = mix(crust,vec3(.116,.119,.122),fresh) * grit;
    float inclusions = fresh * smoothstep(.22,.62,dust.w*bed.w);
    float roughness = mix(.84,.55,smoothstep(.44,1.63,grit)) - .14*inclusions;
    float occlusion = smoothstep(-.24,.25,dot(face,l))*mix(.18,1.,cavity);
    vec3 direct = stoneLight(n,l,v,albedo,roughness,inclusions*.13);
    float disk = planetLight(dot(n,bounce),planetCos);
    float day = planetLight(dot(n,normalize(bounce+.56*l)),.805);
    float access = mix(cavity,cavity*sqrt(cavity),smoothstep(.0,.28,dot(n,l)));
    vec3 fill = (vec3(.226,.270,.322) + vec3(.64,.89,1.14)*disk + vec3(.53,.61,.66)*day) * access;
    vec3 color = albedo * fill + direct * transmission * occlusion;
    float reflection = planetLight(dot(reflect(-v,n),bounce),planetCos);
    color += vec3(.013,.018,.024) * (reflection * access * (1.25 - roughness));
    color += incidentLight(n,v,albedo,.009+.04*inclusions) * (.25+.75*cavity);
    return color;
  }
`,oo=Ja+`
  varying vec3 tint;
  varying float age, seed;
  vec3 ballistic() {
    float t = max(0., seconds - iCenter.w);
    age = clamp(t / iVector.w, 0., 1.);
    seed = fract(dot(iVector.xyz,vec3(.817,.233,.448)));
    tint = iTint.rgb;
    return iCenter.xyz + t * iVector.xyz;
  }
`,so=`
  uniform highp sampler3D grain;
  float noise3(vec3 p) { return texture(grain,p/32.).r; }
`,co=no+`
  varying vec3 plane;
  flat varying vec3 scatter, depth, jet;
  flat varying float visibility, powder;
`,lo={vertexShader:oo+co+`
    uniform vec3 sunlight;
    void main() {
      vec3 center = ballistic();
      float phase = max(dot(normalize(center-cameraPosition),sunlight),0.);
      scatter = vec3(.005,.007,.011) + vec3(.27,.24,.21) * iSun * (.29 + pow(phase,6.));
      powder = step(0.,iTint.w);
      if (powder > .5 && age >= .65) {
        gl_Position = vec4(2.,2.,2.,1.);
        return;
      }
      float r = abs(iTint.w) * (.24 + .76 * age);
      vec4 view = viewMatrix * vec4(center, 1.);
      visibility = smoothstep(.22, 1.65, -view.z / r);
      jet = normalize(iVector.xyz);
      depth = vec3(0.,0.,1.) * mat3(viewMatrix);
      plane = vec3(position.xy,0.) * mat3(viewMatrix);
      toSource = source.xyz - center - r*plane;
      view.xy += position.xy * min(r, max(0.,-view.z) * .75);
      gl_Position = projectionMatrix * view;
    }
  `,fragmentShader:so+co+`
    varying vec3 tint;
    varying float age, seed;
    void main() {
      float rr = dot(plane,plane);
      if (rr >= 1.) discard;
      // The plume expands faster along the jet than across it.
      float speed = dot(plane,jet);
      float chord = sqrt(1.-rr);
      vec3 p = (plane - .37*speed*jet)*3.1 + jet*(.77*age) + seed * 29.;
      vec3 dz = depth*(.92*chord);
      float mass = .34*noise3(p) + .21*(noise3(p+dz)+noise3(p-dz));
      mass += .17*noise3(p*3.23) + .07*noise3(p*9.41);
      float density = smoothstep(.01,.56,mass - .71*rr + .24*speed*speed - .09) * chord;
      float heat = max(0.,1.-age*1.35);
      float glow = heat*heat*heat * smoothstep(.29,.7,mass) * (1.-rr);
      // Scatter the same finite flash that reaches the surrounding metal.
      float d2 = dot(toSource,toSource);
      float soft = max(.25,.055*source.w);
      float dim = max(0.,1. - d2/max(.001,source.w*source.w));
      vec3 energy = flux * (dim*dim/(d2+soft*soft));
      vec3 ash = (scatter + energy/(46.+4.*energy)) * (.36+mass);
      vec3 color = ash + tint * (glow * 1.38 + heat * .067) + vec3(3.2,2.4,1.9) * glow*glow;
      if (powder > .5) {
        vec3 fine = p * 15.;
        float footprint = max(length(dFdx(fine)), length(dFdy(fine)));
        float grains = (noise3(fine)-.5) * (1.-smoothstep(.32,1.1,footprint));
        float expansion = 1. - smoothstep(.09,.65,age);
        density *= (.73 + .36*grains) * expansion;
        vec3 core = tint.b > tint.r ? vec3(1.44,2.1,2.75) : vec3(2.64,1.87,1.24);
        color = ash * vec3(1.19,1.04,.89) + tint * (glow*.68 + .048*heat) + core * glow*glow;
      }
      gl_FragColor = vec4(color, density * visibility * (1.-age) * .68);
      ${Ya}
    }
  `},uo=so+`
  varying vec3 localPos, eye;
  flat varying vec3 sunLocal, planetLocal, inward;
  varying float metal, transmission, fresh, flake;
`,fo={vertexShader:oo+uo+io+no+`
    attribute vec4 sector, pigment;
    uniform vec3 sunlight, planet;
    mat3 spin(float a, float b) {
      float c = cos(a), s = sin(a), h = cos(b), k = sin(b);
      return mat3(c*h,s,c*k, -s*h,c,-s*k, -k,0.,h);
    }
    void main() {
      vec3 p = ballistic();
      flake = step(tint.r,0.);
      tint.r = abs(tint.r);
      transmission = iSun;
      metal = step(iTint.w,0.);
      fresh = 0.;
      float radius = abs(iTint.w);
      if (metal > .5) {
        float erode = .67 * noise3(position*1.7 + seed*15.)
                    + .33 * noise3(position*4.3 + seed*21.);
        localPos = position * (.47 + .96 * erode);
        localPos.y = min(localPos.y,.38 + .29 * seed);
        localPos.yz *= vec2(.073,.51+.49*fract(seed*71.));
      } else {
        int kind = int(floor(seed*4.));
        vec3 excess = tint.b > tint.r ? vec3(.05,.13,.21) : vec3(.12,.068,.011);
        tint = coolFault(tint + excess,seconds-iCenter.w,seed);
        fresh = pigment[kind];
        localPos = position * sector[kind];
        localPos.yz *= vec2(.87+.22*fract(seed*37.),.91+.18*fract(seed*71.));
        // A little erosion at chipped corners keeps splinters from sharing
        // exactly the same profile when several tumble past together.
        localPos *= .92 + .16 * noise3(localPos*4.8 + seed*31.);
      }
      float angular = age * (metal>.5 ? 1. : mix(1.48,.46,smoothstep(.15,4.7,radius)));
      mat3 rot = spin(19.*seed+angular*(2.+5.*seed),6.*seed-angular*(1.+6.*fract(seed*13.)));
      float scale = radius * (1.-smoothstep(.59,1.,age));
      scale *= smoothstep(.74, 2.7, length(cameraPosition-p) / radius);
      vec3 world = p + rot * localPos * scale;
      sunLocal = sunlight * rot;
      planetLocal = planet * rot;
      inward = -normalize(iVector.xyz) * rot;
      eye = (cameraPosition-world) * rot;
      toSource = (source.xyz-world) * rot;
      gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.);
    }
  `,fragmentShader:uo+ao+`
    varying vec3 tint;
    varying float age, seed;
    void main() {
      vec3 n = normalize(cross(dFdx(localPos),dFdy(localPos)));
      vec3 v = normalize(eye);
      float face = max(0.,dot(n,inward));
      float hot = max(0.,1.-1.7*age);
      float rock = noise3(localPos * 2.45 + seed * 16.);
      vec3 color;
      if (metal > .5) {
        float grit = noise3(localPos * 10.1);
        vec3 paint = mix(vec3(.09,.10,.12), vec3(.66,.62,.56), step(.55,seed));
        float sun = max(dot(sunLocal, n), 0.);
        float phase = planetLight(dot(n,planetLocal),planetCos);
        vec3 ambient = vec3(.038,.046,.062) + vec3(.19,.24,.31) * phase;
        color = paint * (grit+.29) * (ambient + vec3(1.57,1.39,1.25)*sun*transmission);
        vec3 halfVector = normalize(sunLocal + v);
        color += vec3(1.,.89,.8) * pow(max(dot(n,halfVector),0.),21.) * .57 * transmission;
        color += incidentLight(n,v,paint*(grit+.29),.067);
        color += tint * hot*hot * (.08 + grit) * (.61*face + .085);
      } else {
        vec3 p = localPos * (.34+.21*seed) + vec3(.43,.13,.61) * (seed*16.);
        float crust = smoothstep(.06,.91,fresh + .43*(rock-.5));
        float cavity = .28+.72*smoothstep(.16,.71,rock);
        vec3 scans;
        color = mineralLight(p,n,v,sunLocal,planetLocal,transmission,
                             seed,crust,.61,cavity,scans);
        // A step fracture runs across the slab. A narrower branch
        // leaves that cut and ends within the face.
        float slip = fract(seed*37.41);
        vec3 plane = normalize(vec3(1.-2.*slip,.58-seed,-.43));
        float grit = noise3(localPos*7.7+seed*3.2);
        float stress = .34*(rock-.5) + .088*(grit-.5) + .044*(scans.y-scans.x);
        float fault = dot(localPos,plane) + stress + .29*(seed-.5);
        float branch = dot(localPos,plane.zxy) + .41*(slip-.5) - .78*stress;
        float reach = .11 + .42*fract(seed*53.);
        float taper = (1.-smoothstep(.0,reach,abs(fault))) * smoothstep(.18,.61,slip);
        float d = min(abs(fault),1.6*abs(branch) + .39*max(0.,-fault));
        float width = .004 + .009*smoothstep(.23,.66,scans.x) + .005*crust;
        if (d < abs(fault)) width *= taper;
        float aa = clamp(.4*fwidth(d),.0015,.055);
        float vein = (1.-smoothstep(width-aa,width+aa,d)) * min(1.,width/aa);
        float pockets = smoothstep(.27,.75,scans.y * (.79+crust));
        color *= .48 + .52*smoothstep(width*.33,width+.025,d);
        // Hot edges stay visible against the unlit side of the asteroid.
        if (flake > .5) {
          float edge = 1. - abs(dot(n,v));
          color += tint * (1.-smoothstep(.15,.83,age)) * (.05 + .62*edge*edge + .46*crust + .27*rock);
        }
        color += tint * (hot*hot * vein * (.37+.93*pockets) + pow(hot,6.) * face * pockets * .31);
      }
      gl_FragColor = vec4(color, 1.);
      ${Ya}
    }
  `};function po(){let e=[],n=[],r=[],i=new Map,a=new t(1,0).getAttribute(`position`);for(let e=0;e<a.count;e+=3){let t=[0,1,2].map(t=>new I().fromBufferAttribute(a,e+t)),n=new I().add(t[0]).add(t[1]).add(t[2]).normalize();for(let e of t){let t=[...i.keys()].find(t=>t.equals(e));t?i.get(t).push(n):i.set(e,[n])}}let o=new I;for(let[t,a]of i){let i=new I(t.z,0,-t.x).normalize(),s=new I().crossVectors(t,i),c=e=>Math.atan2(e.dot(s),e.dot(i));a.sort((e,t)=>c(e)-c(t));let l=r=>{o.normalize(),e.push(o.x,o.y,o.z),n.push(t.x,t.y,t.z,r)};for(let n=0;n<a.length;n++){let i=a[n],s=a[(n+1)%a.length];for(let n=0;n<=7;n++){let a=8-n;for(let c=0;c<a;c++){let u=e.length/3;o.copy(t).multiplyScalar(7-c-n).addScaledVector(i,c).addScaledVector(s,n),l(1),c+1<a&&r.push(u,u+1,u+a),c+2<a&&r.push(u+1,u+1+a,u+a)}}for(let t=0;t<=4;t++)for(let n=0;n<=7;n++){let a=e.length/3;o.copy(i).multiplyScalar(7-n).addScaledVector(s,n),l(1-.63*t/4),t!==4&&n!==7&&r.push(a,a+7+1,a+1,a+1,a+7+1,a+7+2)}let c=e.length/3;o.copy(t),l(.29);for(let e=c-7-1;e<c-1;e++)r.push(c,e+1,e)}}let s=new M;return s.setAttribute(`position`,new F(e,3)),s.setAttribute(`sector`,new F(n,4)),s.setIndex(r),s}var mo=Ma+`
  varying vec3 point, eye;
  varying float wall;
  flat varying vec3 sunLocal, planetLocal;
  flat varying float transmission;
  flat varying vec4 rock;
`,ho=`
  vec3 rotateBy(vec4 q, vec3 v) {
    return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v);
  }
  vec4 orientation() {
    return vec4(iVector.xyz, sqrt(max(0., 1.-dot(iVector.xyz, iVector.xyz))));
  }
`,go={vertexShader:Ja+ho+mo+no+`
    attribute vec4 sector;
    uniform vec3 sunlight, planet;
    vec3 unrotate(vec4 q, vec3 v) { return rotateBy(vec4(-q.xyz, q.w), v); }
    void main() {
      float t = max(0., seconds - iCenter.w);
      float age = min(1., t / iVector.w);
      float layer = iTint.x;
      float radius = iTint.w;
      float seed = fract(dot(sector.xyz,vec3(19.752,7.29,3.54)) + iTint.z);
      rock = vec4(layer, iTint.y, t, seed);
      // Warp the cuts in rock coordinates. Neighboring faces see the same
      // irregular cut. The exterior still samples the intact height map.
      vec3 offset = .127 * sin(position.yzx * 4.7 + layer)
                  + .043 * sin(position.zxy * 11.6 - layer);
      vec3 dir = normalize(position + offset);
      wall = 1. - sector.w;
      point = dir * altitude(dir, layer) * sector.w
        + sector.w * wall * .106 * sin(dir.yzx * 16. + sector.w * 12.);
      vec4 q = orientation();
      vec3 axis = normalize(sector.zxy + vec3(.42,-.57,.14) * seed);
      float theta = t * (.61 + 1.28 * seed) * mix(1.,.63,smoothstep(7.,28.,radius));
      vec4 spin = vec4(axis * sin(theta), cos(theta));
      vec3 pivot = sector.xyz * .61;
      float distanceOut = t * (11. + .93 * radius) * (.75 + seed * .8);
      vec3 center = iCenter.xyz + rotateBy(q, pivot * radius + sector.xyz * distanceOut);
      // When the core separates into mineable bodies, leave only small
      // rind fragments around them after the first 150 ms.
      float ablation = iVector.w < 1.
        ? (.8 + seed * .12) * smoothstep(.006,.153,t)
        : (.38 + seed * .34) * smoothstep(.01,.24,t);
      float size = radius * (1.-ablation) * (1.-smoothstep(.41,1.,age));
      size *= smoothstep(.7,1.75,length(cameraPosition-center) / radius);
      vec3 world = center + rotateBy(q,rotateBy(spin,point-pivot)) * size;
      sunLocal = unrotate(spin,unrotate(q,sunlight));
      planetLocal = unrotate(spin,unrotate(q,planet));
      transmission = iSun;
      eye = unrotate(spin,unrotate(q,cameraPosition-world));
      toSource = unrotate(spin,unrotate(q,source.xyz-world));
      gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
    }
  `,fragmentShader:mo+ao+io+`
    uniform highp sampler3D grain;
    void main() {
      vec3 n = normalize(cross(dFdx(point), dFdy(point)));
      vec4 profile = surface(point + vec3(1e-6), rock.x);
      float tilt = fract(rock.x * .7863);
      float inside = smoothstep(.0,.08,wall);
      // The exterior still carries the ledges between the shell vertices.
      vec3 radial = normalize(point);
      vec3 ridge = radial * (.7 + .5 * profile.r);
      vec3 slope = cross(dFdx(ridge),dFdy(ridge));
      slope *= inversesqrt(max(dot(slope,slope),1.e-19));
      float resolved = 1.-smoothstep(.007,.032,length(fwidth(radial)));
      n = normalize(mix(n,slope,.61*resolved*(1.-inside)));
      vec3 p = mix(ridge,point,inside) + vec3(.47,.13,.61) * rock.x;
      float cavity = mix(profile.g * profile.g,.69,inside);
      vec3 scans;
      vec3 color = mineralLight(p,n,normalize(eye),sunLocal,planetLocal,transmission,
                                tilt,inside*.86,profile.b,cavity,scans);
      float d = abs(profile.a-.5 + .043*(scans.x-.49) + .054*(scans.y-.4));
      float faults = (1.-smoothstep(.004,.024,d))*smoothstep(.23,.66,scans.y);
      float heat = max(0., 1. - rock.z * (1.14 + .48 * rock.w));
      float grainMass = texture(grain,p * .18).r;
      float cut = grainMass - .46 + .15 * (scans.y - scans.x);
      float seam = (1.-smoothstep(.002,.026,abs(cut))) * smoothstep(.22,.62,scans.x);
      float specks = smoothstep(.53,.87,grainMass + .36 * (scans.y - .56));
      // The core lights the inward-facing facets. Shallow and sheltered
      // facets stay dark, breaking the hot walls into separate pockets.
      float inward = max(0., dot(n,-normalize(point)));
      float exposure = .08 + .61 * inward + .36 * smoothstep(.39,.75,grainMass);
      float split = inside * exposure * (.018 + .17 * scans.z + .87 * specks) * pow(heat,5.);
      float veins = mix(faults,seam,inside) * heat * heat;
      float fissure = mix(d,abs(cut),inside);
      color *= .48 + .52 * smoothstep(.008,.045,fissure);
      vec3 deposit = rock.y < 0. ? vec3(.145,-rock.y,1.9) : vec3(1.73,rock.y+.046,.011);
      vec3 emission = coolFault(deposit,rock.z,rock.w);
      color += emission * (1.38 * veins + 1.85 * split);
      gl_FragColor = vec4(color,1.);
      ${Ya}
    }
  `};function _o(e){let t=e.index,n=e.getAttribute(`position`),r=new Int32Array(n.count),i=new Map,a=e=>Math.round(e*1e3)+16384;for(let e=0;e<n.count;e++){let t=(a(n.getX(e))*32768+a(n.getY(e)))*32768+a(n.getZ(e)),o=i.get(t);o===void 0&&i.set(t,e),r[e]=o??e}function o(e){for(;r[e]!==e;)r[e]=r[r[e]],e=r[e];return e}for(let e=0;e<t.count;e+=3){let n=o(t.getX(e));r[o(t.getX(e+1))]=n,r[o(t.getX(e+2))]=n}let s=new Map;for(let e=0;e<n.count;e++){let t=o(e),r=s.get(t);r||s.set(t,r=new L(0,0,0,0)),r.x+=n.getX(e),r.y+=n.getY(e),r.z+=n.getZ(e),r.w++}let c=new F(new Float32Array(n.count*4),4);for(let e=0;e<n.count;e++){let t=s.get(o(e));c.setXYZW(e,t.x/t.w,t.y/t.w,t.z/t.w,Math.min(1,Math.sqrt(t.w/480)))}let l=new M;return l.setAttribute(`position`,n),l.setAttribute(`pigment`,e.getAttribute(`color`)),l.setAttribute(`sector`,c),l.setIndex(t),l}var vo={vertexShader:Ja+ho+no+`
    attribute vec4 sector, pigment;
    varying vec3 world, local, inward, paint;
    flat varying vec2 lighting;
    void main() {
      float t = max(0.,seconds - iCenter.w);
      float age = min(1.,t / iVector.w);
      float mass = sector.w;
      float seed = fract(dot(sector.xyz,vec3(19.752,7.29,3.54)) + iTint.w);
      vec3 axis = normalize(vec3(sin(seed*37.),cos(seed*17.),sin(seed*71.)));
      vec3 direction = normalize(sector.xyz * vec3(1.,2.,.66) + axis * 1.7);
      float speed = (17. + seed * 16.) * (1.-.56 * mass);
      vec4 q = orientation();
      float theta = (1.1 + 4.7 * seed) * (1.-.64 * mass) * t;
      vec4 spin = vec4(axis.zxy * sin(theta),cos(theta));
      vec3 center = iCenter.xyz + iTint.xyz * t + rotateBy(q,sector.xyz + t * speed * direction);
      float scale = (1.-.49*smoothstep(.04,.44,age)) * (1.-smoothstep(.42,.99,age));
      scale *= smoothstep(4.,15.,length(cameraPosition-center));
      world = center + rotateBy(q,rotateBy(spin,position-sector.xyz)) * scale;
      inward = -rotateBy(q,direction);
      toSource = source.xyz-world;
      local = position;
      paint = pigment.rgb;
      lighting = vec2(iSun,age);
      gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
    }
  `,fragmentShader:ro+ja+`
    uniform vec3 sunlight, planet;
    uniform float planetCos;
    uniform highp sampler3D grain;
    varying vec3 world, local, inward, paint;
    flat varying vec2 lighting;
    void main() {
      vec3 n = normalize(cross(dFdx(world), dFdy(world)));
      vec3 v = normalize(cameraPosition-world);
      float facing = max(dot(n,inward),0.);
      float fire = pow(max(0.,1.-lighting.y * 2.8),3.);
      // Filter the fine scratches before they shrink to isolated pixels.
      float footprint = max(length(dFdx(local)),length(dFdy(local)));
      float wear = texture(grain, local * vec3(.32,.23,.093)).r;
      float grit = texture(grain, local * 1.9).r;
      wear = mix(wear,.5,smoothstep(.033,.15,footprint));
      grit = mix(grit,.5,smoothstep(.006,.026,footprint));
      float stain = texture(grain, local * vec3(.079,.113,.057)).r;
      float soot = .62 * stain + .24 * wear + .14 * grit;
      float scar = smoothstep(.45,.86,soot + .18 * facing);
      // A broken heat shield still shows the scored joints of its plating.
      vec3 face = abs(normalize(cross(dFdx(local),dFdy(local))));
      vec2 panel = face.y > max(face.x,face.z) ? local.xz : (face.z > face.x ? local.xy : local.zy);
      vec2 grid = abs(fract(panel * vec2(.93,1.66))-.5);
      float joint = max(grid.x,grid.y);
      float aa = fwidth(joint);
      float resolved = 1. - smoothstep(.015,.09,aa);
      float line = resolved * smoothstep(.471,.495,joint);
      // Light catches the narrow lip beside a broken panel seal. Exposed
      // corners stay warm longer than paint on the flat surface.
      float chip = smoothstep(.29,.76,.79*stain+.21*wear);
      float bevel = resolved * (1.-smoothstep(.003,.026+.28*aa,abs(joint-.456)));
      float edge = smoothstep(.45,.95,1.-abs(dot(n,v)));
      float lip = .54*bevel*(.08+.92*chip) + .45*edge*(.23+.77*chip);
      float glint = pow(max(dot(n,normalize(sunlight+v)),0.),54.);
      float rim = planetLight(dot(reflect(-v,n),planet),planetCos);
      vec3 metal = mix(paint, vec3(.034,.031,.028), .76 * scar);
      metal *= (.57 + .45 * wear + .31 * grit) * (1. - .67 * line);
      vec3 ambient = vec3(.025,.034,.044) + vec3(.12,.15,.19)*planetLight(dot(n,planet),planetCos);
      vec3 light = vec3(1.43,1.3,1.19) * lighting.x;
      vec3 color = metal * (ambient + light * max(0.,dot(n,sunlight)));
      color += light * glint * (.22+.38*chip) + vec3(.026,.053,.085) * rim;
      color += vec3(.21,.30,.41) * lip * (.19 + .56*rim + .16*lighting.x);
      float ember = max(0.,1.-1.52*lighting.y);
      color += vec3(1.42,.19,.024)*lip * ember*ember * (.095 + .91*scar*scar);
      color += incidentLight(n,v,metal,.056+.103*chip);
      color += vec3(2.4,.62,.18) * fire * (.45 * scar * scar + (.08 + .48 * facing) * metal);
      gl_FragColor = vec4(color,1.);
      ${Ya}
    }
  `},yo={directions:[0,0,-1,.723607,-.525725,-.44722,-.276388,-.850649,-.44722,-.894426,0,-.447216,-.276388,.850649,-.44722,.723607,.525725,-.44722,.276388,-.850649,.44722,-.723607,-.525725,.44722,-.723607,.525725,.44722,.276388,.850649,.44722,.894426,0,.447216,0,0,1,-.232822,-.716563,-.657519,-.162456,-.499995,-.850654,-.077607,-.238853,-.96795,.203181,-.147618,-.96795,.425323,-.309011,-.850654,.609547,-.442856,-.657519,.531941,-.681712,-.502302,.262869,-.809012,-.525738,-.029639,-.864184,-.502302,.812729,.295238,-.502301,.850648,0,-.525736,.812729,-.295238,-.502301,.203181,.147618,-.96795,.425323,.309011,-.850654,.609547,.442856,-.657519,-.753442,0,-.657515,-.52573,0,-.850652,-.251147,0,-.967949,-.483971,-.716565,-.502302,-.688189,-.499997,-.525736,-.831051,-.238853,-.502299,-.232822,.716563,-.657519,-.162456,.499995,-.850654,-.077607,.238853,-.96795,-.831051,.238853,-.502299,-.688189,.499997,-.525736,-.483971,.716565,-.502302,-.029639,.864184,-.502302,.262869,.809012,-.525738,.531941,.681712,-.502302,.956626,-.147618,.251149,.951058,-.309013,-0,.860698,-.442858,-.251151,.860698,.442858,-.251151,.951058,.309013,0,.956626,.147618,.251149,.155215,-.955422,.251152,0,-1,-0,-.155215,-.955422,-.251152,.687159,-.681715,-.251152,.587786,-.809017,0,.436007,-.864188,.251152,-.860698,-.442858,.251151,-.951058,-.309013,-0,-.956626,-.147618,-.251149,-.436007,-.864188,-.251152,-.587786,-.809017,0,-.687159,-.681715,.251152,-.687159,.681715,.251152,-.587786,.809017,-0,-.436007,.864188,-.251152,-.956626,.147618,-.251149,-.951058,.309013,0,-.860698,.442858,.251151,.436007,.864188,.251152,.587786,.809017,-0,.687159,.681715,-.251152,-.155215,.955422,-.251152,0,1,0,.155215,.955422,.251152,.831051,-.238853,.502299,.688189,-.499997,.525736,.483971,-.716565,.502302,.029639,-.864184,.502302,-.262869,-.809012,.525738,-.531941,-.681712,.502302,-.812729,-.295238,.502301,-.850648,0,.525736,-.812729,.295238,.502301,-.531941,.681712,.502302,-.262869,.809012,.525738,.029639,.864184,.502302,.483971,.716565,.502302,.688189,.499997,.525736,.831051,.238853,.502299,.077607,-.238853,.96795,.162456,-.499995,.850654,.232822,-.716563,.657519,.753442,0,.657515,.52573,0,.850652,.251147,0,.967949,-.203181,-.147618,.96795,-.425323,-.309011,.850654,-.609547,-.442856,.657519,-.203181,.147618,.96795,-.425323,.309011,.850654,-.609547,.442856,.657519,.077607,.238853,.96795,.162456,.499995,.850654,.232822,.716563,.657519,.3618,.262863,.894429,.638194,.262864,.72361,.447209,.525728,.723612,-.138197,.425319,.89443,-.05279,.688185,.723612,-.361804,.587778,.723612,-.44721,0,.894429,-.670817,.162457,.723611,-.670817,-.162457,.723611,-.138197,-.425319,.89443,-.361804,-.587778,.723612,-.05279,-.688185,.723612,.3618,-.262863,.894429,.447209,-.525728,.723612,.638194,-.262864,.72361,.861804,.425322,.276396,.809019,.587782,0,.670821,.688189,.276397,-.138199,.951055,.276397,-.309016,.951057,-0,-.447215,.850649,.276397,-.947213,.162458,.276396,-1,-0,1e-6,-.947213,-.162458,.276397,-.447216,-.850649,.276397,-.309017,-.951057,-1e-6,-.138199,-.951055,.276397,.67082,-.68819,.276396,.809019,-.587783,-2e-6,.861804,-.425323,.276394,.309017,.951056,-0,.447216,.850648,-.276398,.138199,.951055,-.276398,-.809018,.587783,-0,-.670819,.688191,-.276397,-.861803,.425324,-.276396,-.809018,-.587783,0,-.861803,-.425324,-.276396,-.670819,-.688191,-.276397,.309017,-.951056,0,.138199,-.951055,-.276398,.447216,-.850648,-.276398,1,0,0,.947213,-.162458,-.276396,.947213,.162458,-.276396,.361804,.587779,-.723612,.138197,.425321,-.894429,.052789,.688186,-.723611,-.447211,.525727,-.723612,-.361801,.262863,-.894429,-.638195,.262863,-.723609,-.638195,-.262864,-.723609,-.361801,-.262864,-.894428,-.447211,-.525729,-.72361,.670817,.162457,-.723611,.670817,-.162458,-.72361,.447211,-1e-6,-.894428,.05279,-.688185,-.723612,.138199,-.425321,-.894429,.361805,-.587779,-.723611],indices:[0,15,14,1,17,23,0,14,29,0,29,35,0,35,24,1,23,44,2,20,50,3,32,56,4,38,62,5,41,68,1,44,51,2,50,57,3,56,63,4,62,69,5,68,45,6,74,89,7,77,95,8,80,98,9,83,101,10,86,90,92,99,11,91,102,92,90,103,91,92,102,99,102,100,99,91,103,102,103,104,102,102,104,100,104,101,100,90,86,103,86,85,103,103,85,104,85,84,104,104,84,101,84,9,101,99,96,11,100,105,99,101,106,100,99,105,96,105,97,96,100,106,105,106,107,105,105,107,97,107,98,97,101,83,106,83,82,106,106,82,107,82,81,107,107,81,98,81,8,98,96,93,11,97,108,96,98,109,97,96,108,93,108,94,93,97,109,108,109,110,108,108,110,94,110,95,94,98,80,109,80,79,109,109,79,110,79,78,110,110,78,95,78,7,95,93,87,11,94,111,93,95,112,94,93,111,87,111,88,87,94,112,111,112,113,111,111,113,88,113,89,88,95,77,112,77,76,112,112,76,113,76,75,113,113,75,89,75,6,89,87,92,11,88,114,87,89,115,88,87,114,92,114,91,92,88,115,114,115,116,114,114,116,91,116,90,91,89,74,115,74,73,115,115,73,116,73,72,116,116,72,90,72,10,90,47,86,10,46,117,47,45,118,46,47,117,86,117,85,86,46,118,117,118,119,117,117,119,85,119,84,85,45,68,118,68,67,118,118,67,119,67,66,119,119,66,84,66,9,84,71,83,9,70,120,71,69,121,70,71,120,83,120,82,83,70,121,120,121,122,120,120,122,82,122,81,82,69,62,121,62,61,121,121,61,122,61,60,122,122,60,81,60,8,81,65,80,8,64,123,65,63,124,64,65,123,80,123,79,80,64,124,123,124,125,123,123,125,79,125,78,79,63,56,124,56,55,124,124,55,125,55,54,125,125,54,78,54,7,78,59,77,7,58,126,59,57,127,58,59,126,77,126,76,77,58,127,126,127,128,126,126,128,76,128,75,76,57,50,127,50,49,127,127,49,128,49,48,128,128,48,75,48,6,75,53,74,6,52,129,53,51,130,52,53,129,74,129,73,74,52,130,129,130,131,129,129,131,73,131,72,73,51,44,130,44,43,130,130,43,131,43,42,131,131,42,72,42,10,72,66,71,9,67,132,66,68,133,67,66,132,71,132,70,71,67,133,132,133,134,132,132,134,70,134,69,70,68,41,133,41,40,133,133,40,134,40,39,134,134,39,69,39,4,69,60,65,8,61,135,60,62,136,61,60,135,65,135,64,65,61,136,135,136,137,135,135,137,64,137,63,64,62,38,136,38,37,136,136,37,137,37,36,137,137,36,63,36,3,63,54,59,7,55,138,54,56,139,55,54,138,59,138,58,59,55,139,138,139,140,138,138,140,58,140,57,58,56,32,139,32,31,139,139,31,140,31,30,140,140,30,57,30,2,57,48,53,6,49,141,48,50,142,49,48,141,53,141,52,53,49,142,141,142,143,141,141,143,52,143,51,52,50,20,142,20,19,142,142,19,143,19,18,143,143,18,51,18,1,51,42,47,10,43,144,42,44,145,43,42,144,47,144,46,47,43,145,144,145,146,144,144,146,46,146,45,46,44,23,145,23,22,145,145,22,146,22,21,146,146,21,45,21,5,45,26,41,5,25,147,26,24,148,25,26,147,41,147,40,41,25,148,147,148,149,147,147,149,40,149,39,40,24,35,148,35,34,148,148,34,149,34,33,149,149,33,39,33,4,39,33,38,4,34,150,33,35,151,34,33,150,38,150,37,38,34,151,150,151,152,150,150,152,37,152,36,37,35,29,151,29,28,151,151,28,152,28,27,152,152,27,36,27,3,36,27,32,3,28,153,27,29,154,28,27,153,32,153,31,32,28,154,153,154,155,153,153,155,31,155,30,31,29,14,154,14,13,154,154,13,155,13,12,155,155,12,30,12,2,30,21,26,5,22,156,21,23,157,22,21,156,26,156,25,26,22,157,156,157,158,156,156,158,25,158,24,25,23,17,157,17,16,157,157,16,158,16,15,158,158,15,24,15,0,24,12,20,2,13,159,12,14,160,13,12,159,20,159,19,20,13,160,159,160,161,159,159,161,19,161,18,19,14,15,160,15,16,160,160,16,161,16,17,161,161,17,18,17,1,18],radii:[.64297,.38068,.63218,.75226,.78673,.77378,.45193,.86736,.61574,.53029,.60888,.68796,.7157,.79918,.76228,.56095,.90934,.67093,.93706,.48871,.78971,.66525,.76526,.53643,.55227,.48733,.88415,.47873,.72921,.40877,.9345,.42443,.98753,.4868,.53209,.68378,.57455,.70217,.74914,.55778,.72435,.80035,.68721,.46762,.43699,.26078,.77817,1.04978,.5879,.50318,.49398,.73065,.6867,.47716,.52739,.69222,.68675,.41571,.55613,.68202,.62801,.36806,.50782,.74905,.73877,.43983,.45907,.85169,.76452,.49226,.40181,.9387,.55674,.64055,.41796,.86028,.57351,.70912,.43015,.75419,.56717,.55623,.47485,.80041,.72259,.57303,.77408,.55309,.79061,.5732,.5514,.70256,.93112,.63722,.48358,.9073,.63622,.38553,.63345,.80298,.54847,.39968,.7508,1.11166,.68636,.50161,.81633,.77681,.82567,.64894,.7498,.59631,.6303,.46046,.63826,.73417,.59855,.36449,.57123,.67507,.68521,.48969,.68949,.64031,.99131,.59634,.80991,.79859,.74927,.7123,.72362,.62533,.82382,.5209,.78945,.56855,.713,.42686,.646,.69251,.59701,.34811,.58061,.75529,.75534,.81827,.87794,.5636,.80452,.69667,.81601,.56224,1.00523,.62657,.89173,.58645,.82247,.72467,.83001,.52449,.73878,.598,.7075,.60511,.77814,.64499,.75263,.70754,.70392,.8396,.72399,.49704,.7096,.96001,.69496,.57267,.81168,.96495,.48109,.68313,.72355,.89198,.79652,.47984,.63875,.7986,.73027,.42585,.68769,.75478,.62995,.42341,.58753,.71133,.85616,.50417,.47131,.54281,.5391,.46831,.57954,.50419,.58878,.59218,.59716,.78131,.3824,.66192,.61126,.67995,.52726,.53693,.56054,.64982,.67585,.49738,.84079,.57329,.7746,.49718,.76607,.67442,.70779,.61494,.7247,.78373,.72204,.59425,.63454,.48888,.81089,.5431,.61426,.40344,.7271,.4404,.84571,.45492,.74329,.38062,.8682,.73172,.56604,.66854,.84516,.66033,.60356,.51889,.81659,.63275,.72812,.51995,.65579,.82341,.80112,.55474,.67025,.87154,.65603,.55472,.8237,.86435,.5317,.63081,.56883,.70652,.8797,.4378,.52965,.72713,.73551,.47402,.60761,.84427,.71157,.51749,.78916,.68745,.89262,.50872,.61315,.62303,.82244,.46053,.54618,.59611,.73081,.49979,.67656,.61713,.71877,.5327,.58059,.52845,.93748,.63583,.53403,.46461,.99812,.51467,.53978,.42171,.84948,.50573,.49685,.37783,.96621,.47575,.61438,.39403,1.13,.45211,.77431,.37989,.94973,.47776,.93364,.39513,.73737,.64581,.93798,.44021,.62873,.80313,.6935,.55543,.57561,.65836,.61025,.59794,.61517,.60381,.53103,.65428,.73065,.62931,.52822,.71367,.7709,.47852,.59681,.73216,.699,.43999,.65087,.71743,.63279,.43196,.40994,.25924,.78582,.72643,.41891,.29455,.87671,.55072,.46816,.36093,.9688,.47912,.61503,.47459,.68306,.48707,.467,.30928,.71681,.56236,.44693,.28377,.81553,.82251,.43764,.25979,.78327,.80072,.44878,.26485,.79561,.57816,.51601,.30184,.98453,.4658,.46874,.26312,.75716,.96973,.6047,.29552,.6722,1.09673,.86079,.38418,.59795,.99066,.47608,.29112,.87812,.94271,.63527,.33696,.93811,.68694,.5925,.50434,.9659,.61484,.52267,.32484,.88293,.62329,.63289,.44139,.71148,.47449,.63969,.45821,.863,.5286,.52586,.28967,.81327,.91042,.60491,.36599,.66326,.7179,.74045,.39369,.66412,.90231,.46455,.25266,.75688,.73436,.71544,.33846,.70571,.93427,.59413,.31382,.93756,.61399,.41655,.2721,.81824,.63717,.47089,.30515,.94448,.50149,.45384,.31768,.93288,.52448,.4229,.29113,.82007,.65671,.41434,.33731,1.01746,.56215,.50018,.39134,.83844,.64483,.58402,.78691,.70449,.42005,.52429,.61713,.71954,.39666,.56219,.86452,.81317,.43851,.48895,.54264,.66553,.48477,.68301,.61944,.69385,.52771,.71877,.58352,.5876,.4701,.73945,.71896,.57072,.66952,.72872,.77636,.75773,.57625,.67525,.59644,.74561,.62934,.69717,.55886,.94023,.40922,.58359,.47985,.91053,.47868,.58726,.59136,.84777,.49728,.74614,.90671,.79243,.57585,.72965,.90076,.57356,.64479,.71435,1.00712,.80352,.63231,.54687,.69204,.71182,.52885,.70153,.84162,.7302,.647,.55464,.59277,.69106,.49193,.77072,.79906,.61075,.5801,.84307,.72111,.68659,.55773,.76743,1.06145,.75069,.54926,.95011,.56915,.75978,.51962,.85166,.60975,.69531,.64738,.78455,.44588,.65882,.53024,.53213,.68686,.57538,.58768,.47947,.59824,.49392,.64259,.5343,.84085,.41043,.73079,.75307,.80046,.66602,.45188,.85372,.81028,.52318,.58645,.9227,.91379,.78857,.52848,.61371,.42351,.70725,.79523,.63118,.42424,.77517,.9913,.64855,.47891,.8376,.65909,.8686,.50596,.73488,.68429,.67665,.42007,.61868,.7645,.8163,.56696,.65978,.5755,.79019,.55432,.70846,.72633,.59059,.43178,.65245,.61276,.74521,.50072,.60253,.65917,.64175,.45816,.63018,.98614,.7311,.46615,.47287,.92561,.66395,.41129,.50914,.81378,.67036,.57164,.46221,.75608,.74611,.41633,.45004,.69587,.70269,.50136,.41766,.82669],cleavage:[0,.163,1,1,.383,.369,1,.119,.16,1,1,.923,0,0,0,0,.015,0,.679,0,.146,0,0,.413,.858,.93,0,0,.981,1,.243,1,.468,1,.864,.099,0,0,0,.595,0,.931,.222,1,.94,.878,.061,.141,0,.135,.353,.713,0,.164,1,1,.273,.289,.973,.899,0,0,.825,.93,.136,.241,1,1,0,0,.613,0,0,0,.75,0,.132,.031,.813,0,.098,.77,.824,.162,0,0,.471,.374,0,0,.745,.851,.039,.074,.924,.103,.254,.148,.709,.573,0,0,.913,.032,.235,.061,0,.784,.172,.096,.101,0,0,0,0,.068,0,0,0,.724,.186,1,1,.889,.212,1,.355,1,0,.75,0,0,0,0,0,0,.129,0,0,0,.126,.02,.014,.971,.108,.065,.285,.2,0,0,0,.044,0,0,.846,.164,.085,.17,.16,0,0,0,0,.011,.264,.154,.059,.871,0,.885,.192,1,0,.809,.925,1,.147,.389,1,0,.837,.767,.024,.791,1,1,.373,1,.616,.699,0,.618,.135,1,.086,.112,.339,.89,.72,0,.316,.931,.789,.851,.118,0,.56,0,.175,.079,.637,0,0,0,.355,0,.001,1,.304,1,0,.656,.003,1,.065,.121,.061,0,.039,.739,.714,.798,0,.506,0,.993,1,1,.294,1,.093,.266,1,.354,.172,.044,.749,0,0,0,.833,.124,0,0,0,.131,0,0,.686,0,.073,.713,.856,.025,.867,.208,0,.754,.865,0,.004,.966,.521,0,0,.741,.309,.403,.163,.153,.156,.182,0,.002,.465,.48,.155,.161,1,.955,.027,.805,1,1,.318,.204,.678,.595,0,.016,1,.931,.008,.242,.396,.778,.044,.981,1,1,.229,1,.664,.842,.082,1,.964,.853,.736,.909,.187,1,1,.454,.069,.973,1,.341,.178,.836,.737,0,.131,1,1,.443,.619,.415,0,.71,1,.916,.035,.909,.623,.614,0,.847,.918,.895,.07,.174,.947,.997,.109,0,.948,.945,0,0,1,.961,.003,.736,.551,.42,0,.693,1,.954,0,.741,1,.992,.11,.809,.665,.65,0,.882,1,1,.443,1,.616,.646,0,0,.953,.871,.736,0,0,.627,.618,0,.953,1,.286,.97,.877,.654,0,.74,0,.817,0,.926,.843,.831,.107,1,.842,.952,.078,.766,1,1,.361,1,.545,.795,.893,0,.204,.695,.546,0,.105,1,1,.193,1,1,.137,.84,.954,.987,.906,.769,.883,.865,0,1,.985,.972,.103,.164,.681,.815,.103,.937,.989,.931,.012,.133,.776,.652,0,0,.358,.554,0,.087,.898,1,.305,1,.813,1,.258,.949,.537,.59,0,1,.935,1,.322,1,0,0,.803,.191,.129,.135,1,.345,.435,.528,1,.083,.431,1,1,.152,.12,.109,0,0,.135,.797,.313,1,.33,1,.113,.678,.077,.979,1,1,0,.737,0,.987,.167,.075,.931,0,0,0,.623,0,.152,.868,0,.839,.999,0,0,0,1,0,.041,.93,0,0,.09,.194,0,.029,.944,.067,0,0,.721,0,.184,.29,1,.185,.02,.957,.283,1,.242,.927,0,.81,0,.366,0,.782,.044,.202,1,.473,0,.723,.782,0,.533,.289,1,.048,.204,.672,0,.63,0,0,.801,.877,1,1,1,1,0,0,0,0,.29,.406,.426,.215,.107,.277,.417,.433,0,0,.163,.2,0,0,0,0,0,0,0,0,0,0,0,0,0,.128,.15,.78,.124,0,.803,1,0,.016,1,1,.095,.011,.703,0,.322,.228,.726,.384,.271,.354,1,1,0,0,.683,.655,.194,0,.825,.883]},bo=[1.55,.136,.008],xo=[1.76,.35,.013],So=[1.85,.075,.004],Co=[.65,.71,.84],wo=new I,To=new I(0,0,1),Eo=new I(19.752,7.29,3.54);function Do(e,t){let n=e.dot(q),r=t+Math.max(0,n)*.008;return n+t>=0&&e.lengthSq()-n*n<r*r}var Oo=class{parent;uniforms;random;rocks=[];shards;clouds;sparks;fractures;hulls=[];batches;orientation=new o;bank=new o;position=new I;axis=new I;grit=new I;scatter=U(3571);ions=U(7396);velocity=new I;constructor(e,t,n){this.parent=e,this.uniforms=t,this.random=n;let r=new M;r.setAttribute(`position`,new F(yo.directions,3)),r.setAttribute(`sector`,new F(yo.radii,4)),r.setAttribute(`pigment`,new F(yo.cleavage,4)),r.setIndex(yo.indices),this.shards=new qa(e,t,{name:`Slabs and plating`,order:0,shader:fo,capacity:768,blend:`opaque`,geometry:r}),this.clouds=new qa(e,t,{name:`Expanding ejecta`,order:60,shader:lo,capacity:280,blend:`dust`}),this.sparks=new qa(e,t,{name:`Incandescent grains`,order:63,shader:$a,capacity:2400}),this.fractures=new qa(e,t,{name:`Fractured crust`,order:0,shader:go,capacity:24,blend:`opaque`,geometry:po()}),this.batches=[this.shards,this.clouds,this.sparks,this.fractures]}prepareHull(e,t){if(this.hulls[e])return;let n=new qa(this.parent,this.uniforms,{name:`Wreck `+e,order:0,shader:vo,capacity:8,blend:`opaque`,geometry:_o(t)});this.hulls[e]=n,this.batches.push(n)}begin(e,t){this.rocks=t;for(let t of this.batches)t.expire(e)}solarCasters(e,t,n){let r=!1;for(let i of this.batches){let{mesh:a}=i;a.material.transparent||(n||a.visible&&this.crossing(i,e,t)?(a.layers.enable(1),r=!0):a.layers.disable(1))}return r}crossing(e,t,n){let{geometry:r}=e.mesh,{iCenter:i,iVector:a,iTint:o,sector:s}=r.attributes,{axis:c,position:l,orientation:u,velocity:d}=this;for(let f=0;f<r.instanceCount;f++){let r=Math.max(0,n-i.getW(f)),p=Math.abs(o.getW(f));if(l.fromBufferAttribute(i,f).sub(t),e!==this.fractures){let t=e===this.shards;if(d.fromBufferAttribute(t?a:o,f),l.addScaledVector(d,r),Do(l,t?1.43*p:20+33*r))return!0;continue}let m=r*(11+.93*p);if(!Do(l,1.75*p+1.55*m))continue;u.set(a.getX(f),a.getY(f),a.getZ(f),0),u.w=Math.sqrt(Math.max(0,1-u.lengthSq()));let h=a.getW(f),g=1.05*p*(1-N.smoothstep(r/h,.41,1)),_=h<1,v=_?N.smoothstep(r,.006,.153):N.smoothstep(r,.01,.24);for(let e=0;e<s.count;e+=s.count/12){c.fromBufferAttribute(s,e);let t=c.dot(Eo)+o.getZ(f),n=t-Math.floor(t);if(n<2e-5||n>.99998)return!0;let r=.61*p+m*(.75+.8*n);if(c.applyQuaternion(u).multiplyScalar(r).add(l),Do(c,g*(1-(_?.8+.12*n:.38+.34*n)*v)))return!0}}return!1}direction(e){let t=this.random()*Math.PI*2,n=this.random()*2-1,r=Math.sqrt(1-n*n);return e.set(r*Math.cos(t),n,r*Math.sin(t))}grains(e,t,n,r,i,a){let{grit:o,scatter:s}=this;for(let c=0;c<a;++c){o.set(s()-.5,s()-.5,s()-.5).multiplyScalar(5+r*2.4).addScaledVector(t,.43+.82*s());let a=r*(.012+.048*s()**3);this.sparks.add(e,n,o,.25+.47*s(),Co,-a,i)}}ricochet(e,t,n,r,i,a,o){let{velocity:s,axis:c,ions:l}=this;c.set(l()-.5,l()-.5,l()-.5),c.addScaledVector(t,-c.dot(t)).normalize();for(let u=0;u<a;++u){s.set(l()-.5,l()-.5,l()-.5),s.addScaledVector(t,.3+(o?.44:1.25)*l()),s.addScaledVector(c,(u%3?1:-.85)*(.57+.86*l())),s.normalize().multiplyScalar(15+l()*(o?28:39)).add(n);let a=.067+l()*(o?.105:.29);this.sparks.add(e,r,s,a,i,(.036+.084*l())*(o?.73:1))}!o&&a>=5&&(s.sub(n).multiplyScalar(.27).add(n),this.shards.add(e,r,s,.53+.44*l(),i,-.09-.19*l(),Ha(e,.4,this.rocks)))}spray(e,t,n,r,i,a,o=!1){let{velocity:s,random:c}=this;for(let o=0;o<i;o++)this.direction(s).addScaledVector(t,o%3?1.1:2.8),s.normalize().multiplyScalar((12+c()*35)*a),this.sparks.add(e,n,s,.11+c()*.34,r,.038+.136*c());if(i>2&&this.grains(e,s,n,a,Ha(e,.4,this.rocks),Math.min(20,i*2)),c()<i*.061&&(this.direction(s).add(t).normalize().multiplyScalar(5*a),this.clouds.add(e,n,s,.35+c()*.34,r,3.8*a,Ha(e,1,this.rocks))),!o){c()<i*.038&&(this.direction(s).add(t).normalize().multiplyScalar(13*a),this.shards.add(e,n,s,.6+c()*.5,r,(.08+c()*.41)*a,Ha(e,.4,this.rocks)));return}let l=Math.floor(i*.085+c());if(!l)return;let u=[-r[0],r[1],r[2]],d=Ha(e,.4,this.rocks);for(let r=0;r<l;r++)this.direction(s),s.addScaledVector(t,.34+c()*.49-s.dot(t)).normalize().multiplyScalar((12+13*c())*a),this.shards.add(e,n,s,.76+c()*.57,u,(.51+c()**2*.94)*a,d)}burst(e,t,n,r,i,a=wo){let{random:o,axis:s,velocity:c,position:l}=this,u=e.kind===`kill`,d=this.rocks[e.target],f=d&&Ue(d),p=d?.parent!==void 0,m=f||p,h=e.radius,g=Ha(e.pos,h,this.rocks),_=u?39:17+h*.8,v=Math.ceil((u?8:p?7:14)*n)+2,y=f?0:this.rocks.length;for(let d=0;d<v;++d){this.direction(s);let f;for(;y<this.rocks.length;){let t=this.rocks[y++];if(t.parent===e.target&&!t.respawn){f=t;break}}i&&(s.y*=.54,s.z*=.66,d===0&&(s.z+=2.4),s.normalize().applyAxisAngle(To,i.bank).applyQuaternion(i.rot));let v=_*(.68+o());l.copy(e.pos).addScaledVector(s,(.34+.52*o())*h),f&&(c.subVectors(f.pos,e.pos).normalize(),s.addScaledVector(c,-.7*s.dot(c)).normalize(),l.copy(f.pos).addScaledVector(s,f.radius).addScaledVector(c,-.18*f.radius),s.addScaledVector(c,.43).normalize()),c.copy(s).multiplyScalar(v*.69).add(a);let b=m?.5+.37*o():.93+.69*o();this.clouds.add(l,t,c,b,r,h*(u?-3.2:m?.96:1.39),g),!u&&n>.28&&this.grains(l,c,t,.16*h,g,4+Math.ceil(n*7));for(let e=0,i=4+o()*(3+14*n);e<i;++e){let n=e%3==0;this.direction(c).multiplyScalar(.08+.62*o()).add(s),c.multiplyScalar(v*(1.25+o()*2.45)*(n?.46:1)).add(a);let i=(.3+o()*.66)*(m?.74:1),d=(.082+o()*.26)*(u||p?.56:1);this.sparks.add(l,t,c,n?i*1.4:i,r,n?d*.42:d)}}let b=!u&&n>=.28,x=i&&n>=.22&&this.hulls[i.ship];if(b){let n=Tr(this.orientation,e.target,e.time);s.set(n.x,n.y,n.z).multiplyScalar(n.w<0?-1:1);let i=e.rare?-r[1]:r[1];this.fractures.add(e.pos,t,s,m?.78:2.45,[Ye(e.target),i,o()],h,g)}else if(x&&i){let n=this.orientation.copy(i.rot).multiply(this.bank.setFromAxisAngle(To,i.bank));s.set(n.x,n.y,n.z).multiplyScalar(n.w<0?-1:1),x.add(e.pos,t,s,1.62,[a.x,a.y,a.z],o(),g)}let S=b||x||m?0:2+Math.ceil(6*n),C=o()*Math.PI*2,w=(x?22:p?35:62)*n;for(let n=0;n<S+w;++n){if(n<S){let e=1-(2*n+1)/S,t=C+n*2.39996,r=Math.sqrt(1-e*e);s.set(r*Math.cos(t),e,r*Math.sin(t))}else this.direction(s);let i=n<S?.39+.21*o():m?.012+.076*o()**3:.019+(x?.063:.21)*o()**3;l.copy(e.pos).addScaledVector(s,h*(.58+o()*.35-.36*i)),c.copy(s).multiplyScalar(_*(1.08-i)*(.65+o())).add(a);let d=m?.47+.46*o():1.44+1.29*o();this.shards.add(l,t,c,d,r,i*h*(u?-1:1),g)}}finish(){for(let e of this.batches)e.commit()}reset(){for(let e of this.batches)e.clear()}dispose(){for(let e of this.batches)e.dispose()}},ko=new I(0,0,1),Ao=new I(0,1,0),jo=.72;function Mo(e){let t=e.x*e.x,n=e.y*e.y,r=e.z*e.z;return Math.sqrt(.28*(t+n+r)+jo*Math.sqrt(t*t+n*n+r*r))}var No=class extends qa{axes;hull=[];orientation=new o;bank=new o;ray=new C;a=new I;b=new I;c=new I;point=new I;constructor(e,t){let n=z.map(e=>new I(.54,.27,.64).multiplyScalar(e.length));super(e,{...t,axes:{value:n}},{name:`Shield discharge`,order:61,capacity:192,shader:Fo,blend:`dust`,geometry:new xe(1,24,16)}),this.axes=n}prepareHull(e,t){this.hull[e]=t;let n=t.getAttribute(`position`),r=this.axes[e];r.set(.1,.1,.1);for(let e=0;e<n.count;++e)r.x=Math.max(r.x,Math.abs(n.getX(e))+.18),r.y=Math.max(r.y,Math.abs(n.getY(e))+.44),r.z=Math.max(r.z,Math.abs(n.getZ(e))+.28);let i=1;for(let e=0;e<n.count;++e)i=Math.max(i,1.04*Mo(this.point.fromBufferAttribute(n,e).divide(r)));r.multiplyScalar(i)}rotate(e){return this.orientation.copy(e.rot).multiply(this.bank.setFromAxisAngle(ko,e.bank))}strike(e,t,n,r,i,a){let{ray:o,a:s,b:c,c:l,point:u}=this,d=this.rotate(n).conjugate();o.origin.subVectors(t.pos,n.pos).applyQuaternion(d),o.direction.subVectors(r,t.pos).applyQuaternion(d).normalize(),o.direction.lengthSq()||o.direction.set(0,0,-1);let f=this.hull[n.ship];if(!i&&f?.index){let t=f.getAttribute(`position`),n=f.index,r=1/0;if(a){for(let i=0;i<n.count;i+=3)if(s.fromBufferAttribute(t,n.getX(i)),c.fromBufferAttribute(t,n.getX(i+1)),l.fromBufferAttribute(t,n.getX(i+2)),o.intersectTriangle(s,c,l,!1,u)){let t=u.distanceToSquared(o.origin);t<r&&(r=t,e.copy(u))}}if(!Number.isFinite(r)){let n=a?1:Math.max(1,Math.floor(t.count/240));for(let i=0;i<t.count;i+=n){s.fromBufferAttribute(t,i);let n=o.distanceSqToPoint(s)+.002*s.distanceToSquared(o.origin);n<r&&(r=n,e.copy(s))}}return e.addScaledVector(o.direction,-.12),0}let p=this.axes[n.ship],m=o.direction.divide(p).normalize(),h=o.origin.divide(p);e.copy(h).addScaledVector(m,-h.dot(m));let g=Mo(e);g>.972&&e.multiplyScalar(.972/g);let _=0,v=1.27;for(let t=0;t<8;++t){let t=(_+v)*.5;Mo(u.copy(e).addScaledVector(m,-t))>1?v=t:_=t}e.addScaledVector(m,-.5*(_+v)).normalize(),Math.abs(e.dot(m))>.998&&m.set(.81,.21,-.78);let y=s.crossVectors(Math.abs(e.y)>.94?ko:Ao,e).normalize(),b=c.crossVectors(e,y),x=Math.atan2(m.dot(b),m.dot(y));return e.multiplyScalar(1/Mo(e)).multiply(p),x}contact(e,t,n){return e.copy(n).applyQuaternion(this.rotate(t)).add(t.pos)}reflection(e,t,n,r,i,a){let o=this.axes[t.ship],s=this.point.copy(n).divide(o).normalize(),c=this.a.crossVectors(Math.abs(s.y)>.94?ko:Ao,s).normalize(),l=this.b.crossVectors(s,c),u=c.multiplyScalar(Math.cos(r)).addScaledVector(l,Math.sin(r)),d=Math.min(1.86,i*(a?3.24:1.79));e.copy(s).multiplyScalar(Math.cos(d)).addScaledVector(u,Math.sin(d)),e.multiplyScalar(1/Mo(e)).multiply(o).applyQuaternion(this.rotate(t)).add(t.pos)}discharge(e,t,n,r,i){let a=this.rotate(e),o=(1+r)*(i?-1:1),s=this.point.copy(t).divide(this.axes[e.ship]).normalize(),c=[s.x,s.y,s.z];this.add(e.pos,o,a,a.w,c,-e.ship-1,n),this.add(e.pos,o,a,a.w,c,e.ship+1,n)}},Po=`
  varying vec3 local;
  flat varying vec3 eye, contact, tangent;
  flat varying float age, broken, side, extent;
`,Fo={vertexShader:Ja+ho+Po+`
    uniform vec3 axes[${z.length}];
    void main() {
      if (iCenter.w == 0.) { gl_Position = vec4(2.,2.,2.,1.); return; }
      vec3 r = axes[int(abs(iTint.w))-1];
      contact = iTint.xyz;
      vec3 ref = abs(contact.y) > .94 ? vec3(0.,0.,1.) : vec3(0.,1.,0.);
      vec3 u = normalize(cross(ref,contact));
      tangent = cos(iSun) * u + sin(iSun) * cross(contact,u);
      age = abs(iCenter.w)-1.;
      broken = step(iCenter.w,0.);
      side = sign(iTint.w);
      extent = 1.36 + .56*age*broken;
      local = position * (extent+.024) * side;
      vec3 p = iCenter.xyz + rotateBy(iVector,local*r);
      eye = rotateBy(vec4(-iVector.xyz,iVector.w),cameraPosition-iCenter.xyz) / r;
      gl_Position = projectionMatrix * viewMatrix * vec4(p,1.);
    }
  `,fragmentShader:Po+`
    uniform highp sampler3D grain;
    uniform float fieldGain;
    float noise3(vec3 p) { return texture(grain,p/32.).r-.5; }
    void main() {
      vec3 ray = normalize(local-eye);
      vec3 middle = eye - ray*dot(eye,ray);
      float rr = dot(middle,middle);
      if (rr >= extent*extent) discard;
      // The unlit interior is empty. Integrate only the interval between
      // the outer edge and the inner skin, in ellipsoid coordinates.
      float outer = sqrt(max(0.,extent*extent-rr));
      float inner = sqrt(max(0.,.77*.77-rr));
      float stepLen = (outer-inner)/8.;
      vec3 axis = cross(contact,tangent);
      float travel = age*(1.79+1.45*broken);
      float torn = smoothstep(.0,.076,age)*broken;
      float resolution = 1.-smoothstep(.012,.065,length(fwidth(ray))*length(eye));
      float density = 0., heat = 0., post = 0.;
      for (int j=0; j<8; ++j) {
        vec3 p = middle - ray*side*(inner+stepLen*(float(j)+.5));
        float r = length(p);
        vec3 n = p/r;
        float along = dot(n,tangent);
        float across = dot(n,axis);
        vec3 flow = vec3(along,across,dot(n,contact));
        float fold = noise3(flow*vec3(3.2,5.1,3.8) - vec3(age*.86,.0,.0));
        float shear = noise3(flow*vec3(8.7,21.,9.) + fold*1.6 - age*vec3(1.7,.3,.2));
        float dist = length(n-contact) + .16*fold + .072*shear;
        float lead = travel + .23*along + .084;
        float behind = lead-dist;
        // The pressure front is thinner than its cooling wake. The
        // distance field bends as the pulse glances across the surface.
        float arc = exp(-(139.-49.*torn)*behind*behind);
        float wake = smoothstep(-.11,.046,behind)*exp(-4.2*max(behind,0.));
        float spark = exp(-17.*dist*dist - age*(7.1+11.*broken));
        // Pressure first dents the surface. The leading crest lifts out,
        // shears into fine glowing folds and opens into vacuum on failure.
        float dent = smoothstep(.0,.085,age);
        float lift = .031*arc - .122*spark*dent - .021*wake + fold*(.041+.25*age*broken);
        // The wing shoulders are flatter than the nose. Integrate along
        // the actual normal to avoid a blur at shallow entry angles.
        float box = length(n*n);
        float radial = sqrt(mix(1.,box,${jo}));
        vec3 normal = mix(n,n*n*n/box,${jo})/radial;
        float gap = r*radial - 1. - lift - broken*age*(.074+.29*shear);
        float width = .021 + .014*wake;
        float sigma = max(width, .56*stepLen*abs(dot(normal,ray)));
        float sheet = exp(-gap*gap/(sigma*sigma)) * width/sigma;
        float gas = exp(-220.*gap*gap);
        float lace = smoothstep(-.24,.23,.7*fold+shear + .08*along - age*broken*.24);
        float glancing = smoothstep(-.31,.24,along + .23*fold - .11*shear);
        float envelope = smoothstep(-.21,.23,fold+.63*shear+.23*along);
        float strength = (.23+.94*lace) * (.22+.63*glancing+.17*broken) * (.54+.64*envelope);
        float slip = across + .145*along*along + .105*shear;
        float streak = exp(-88.*slip*slip)*smoothstep(-.03,.22,along)*wake;
        float front = 2.94*arc + .58*wake + 2.72*streak;
        float depth = stepLen * (sheet + .187*gas);
        float stream = 0.;
        if (broken > .5) {
          // Shear the collapsing layer in the direction of deflection.
          // Adjacent fibers rise together. Leave gaps between the folds,
          // then let the outermost wisps escape the original contour.
          vec2 bend = flow.xy + vec2(.29*across*dist+.058*fold,.63*along*along-.25*along+.036*shear);
          vec3 q = vec3(bend*vec2(3.21,12.41),flow.z*2.7);
          float drift = noise3(q - vec3(1.38*age,0.,0.) + .42*fold);
          float fine = noise3(q*vec3(2.1,3.34,1.56) + fold + .47*shear - age*1.6);
          float ribbon = drift + .43*resolution*fine + .32*fold;
          float split = smoothstep(-.25,.18,ribbon);
          float thread = smoothstep(.074,.36,ribbon+.41*resolution*fine);
          float trail = behind - .17 - .16*drift - shear*.24;
          float tendril = exp(-91.*trail*trail);
          float hole = smoothstep(-.08,.32,behind);
          float sector = .16+.84*smoothstep(-.52,.38,along+.36*fold+.16*shear);
          strength *= mix(1.,(.13 + 1.29*split)*sector,torn);
          front *= 1.-.84*hole;
          float wind = gap - .052 - age*(.32+.20*drift+.11*along);
          float filament = exp(-wind*wind/(sigma*sigma)) * width/sigma;
          float line = 2.94*arc + 2.63*tendril + .5*wake;
          float peel = stepLen * (filament + .19*sheet);
          float breaks = .27+.73*smoothstep(-.21,.26,shear*1.7+.47*fold+.28*drift);
          stream = thread*line*torn * (.28+.72*sector) * peel * breaks;
          post += stream;
        }
        float falloff = 1. - .97*smoothstep(.52+.28*broken,1.26+.26*broken,dist);
        float light = front*strength + 1.53*spark;
        density += (light * depth + stream) * falloff;
        heat += (.94*spark + streak*strength + .63*arc*lace) * sheet * stepLen * falloff;
      }
      float release = (1.-smoothstep(.16,.91,age)) * (1.-.42*age);
      release *= 1.-.77*broken*smoothstep(.16,.45,age);
      float path = density*release*fieldGain * smoothstep(1.25,1.8,length(eye));
      float opacity = 1.-exp(-(6.4+1.25*broken)*path);
      float melt = min(1.,post*10.);
      vec3 blue = mix(vec3(.012,.086,.26),vec3(.068,.37,.79),min(1.,heat*9.));
      vec3 aqua = mix(vec3(.024,.20,.27),vec3(.18,1.13,.91),melt);
      vec3 glow = mix(blue,aqua,broken*(1.-smoothstep(.25,.62,age)));
      vec3 color = glow + vec3(.91,.97,1.)*min(1.8,heat*heat*(32.-21.*torn)+melt*melt*.38);
      gl_FragColor = vec4(color, opacity);
      ${Ya}
    }
  `},Io=[[1.76,.097,-1.989],[2.48,.02,-2.36],[2.27,.327,-5.32],[2.217,.282,-3.246],[2.92,-.05,-.36],[3.63,-.575,-6],[1.788,-.626,-6.5],[3.16,-.35,-3.45]],Lo=[[.08,.42,.94],[1.22,.102,.049]],Ro=[[1.47,.128,.008],[1.75,.044,.003]],zo=[.084,.49,.96],Bo=[.145,.405,1.9],Vo=[.45,.69,1.85],Ho=[1.73,.69,.27],Uo=[1.82,.54,.16],Wo=[.14,.92,.85],Go=[.44,.75,.99],Ko=new I(.84,-.32,2.45),qo=new I(-.38,.68,1.25),Jo=new I(0,0,1),Yo=950,Xo=class{root=new p;random=U(9240);uniforms={seconds:{value:0},sunlight:{value:q},planet:{value:Zn},grain:{value:Ka(this.random)},drift:{value:new I},rush:{value:0},fieldGain:{value:1},planetCos:{value:Qn},source:{value:new L},flux:{value:new I}};debris;shields=new No(this.root,this.uniforms);beams=new qa(this.root,this.uniforms,{name:`Cutters and pulses`,order:62,capacity:192,shader:Za});flashes=new qa(this.root,this.uniforms,{name:`Optical transients`,order:64,capacity:320,shader:to});dust=new qa(this.root,this.uniforms,{name:`Belt dust`,order:65,capacity:Yo,shader:eo});transient=[];launchedAt=new Float64Array(40);previousVelocity=Array.from({length:40},()=>new I);lastCut=Array.from({length:40},()=>({target:-1,time:0,point:new I}));socket=new I;contact=new I;normal=new I;impact=new ae(0xffffff,0);primary=new ae(0xffffff,0);muzzle=new ae(0xffffff,0);secondary=Array.from({length:4},()=>new ae(0xffffff,0));sources=[this.primary,this.muzzle,...this.secondary];priorities=new Float32Array(this.secondary.length);priority=0;minePeak=0;seed=-1;constructor(e,t){this.debris=new Oo(this.root,{...this.uniforms,...t},this.random),e.add(this.root,this.impact,this.muzzle);for(let e=0;e<Yo;e++){let{random:e}=this;this.contact.set(e()*108,e()*108,e()*108),this.normal.set(.4+e(),0,0),this.dust.add(this.contact,.38+e(),this.normal,0,e()<.9?Go:bo,.014+e()*.02)}this.dust.commit(),this.reset()}prepareHull(e,t){this.shields.prepareHull(e,t),t.index&&t.hasAttribute(`color`)&&this.debris.prepareHull(e,t)}warmup(){for(let e of[this.shields,this.beams,this.flashes,...this.debris.batches])e.warmup()}solarCasters(e,t){if(this.root.visible&&this.debris.solarCasters(e,this.uniforms.seconds.value,t))return this.root}update(e,t,n=!1){let{state:r,settings:i,localId:a}=e,o=r.time;this.root.visible&&(n||this.seed!==r.seed||o<this.uniforms.seconds.value-.4)&&this.reset();let s=Math.max(0,Math.min(.09,o-this.uniforms.seconds.value));this.seed=r.seed,this.uniforms.seconds.value=o,this.root.visible=!0;for(let e of this.sources)e.intensity=0;this.priorities.fill(0),this.priority=0,this.minePeak=0,this.uniforms.fieldGain.value=i.reducedMotion?.47:1,this.beams.clear(),this.shields.clear(),this.flashes.clear(),this.debris.begin(o,r.rocks);let c=r.pilots[a],l=this.uniforms.drift.value.copy(c.vel);this.uniforms.rush.value=Math.min(1,l.length()/175)*(i.reducedMotion?.42:1),l.multiplyScalar(i.reducedMotion?.001:.009+.012*this.uniforms.rush.value);for(let t of e.events)t.kind===`spawn`&&(this.launchedAt[t.actor]=t.time,this.previousVelocity[t.actor].setScalar(0),this.lastCut[t.actor].target=-1);for(let n of e.events)n.kind!==`spawn`&&!this.previousLife(n)&&this.start(n,e,t);for(let n of r.pilots)n.fire===1&&!n.respawn&&this.cutter(n,e,t,s);for(let n=this.transient.length-1;n>=0;--n){let r=this.transient[n],i=Math.max(0,(o-r.start)/r.duration);i>=1||this.previousLife(r.event)?this.transient.splice(n,1):this.show(r,i,e,t)}for(let e of r.pilots)this.previousVelocity[e.id].copy(e.vel);this.beams.commit(),this.shields.commit(),this.flashes.commit();let{color:u,position:d,intensity:f,distance:p}=this.primary;this.impact.position.copy(d),this.impact.color.copy(u),this.impact.distance=p,this.impact.intensity=f*(f>0&&p>16?this.transmission(c,e):1),this.uniforms.source.value.set(d.x,d.y,d.z,f>0?p:0),this.uniforms.flux.value.set(u.r,u.g,u.b).multiplyScalar(f),this.debris.finish()}previousLife({actor:e,target:t,time:n,kind:r}){return r!==`mine`&&(n<this.launchedAt[e]||t<-1&&n<this.launchedAt[-t-2])}transmission(e,t){let{normal:n,contact:r,primary:i}=this,a=n.subVectors(i.position,e.pos).length(),o=.31*z[e.ship].length,s=Math.max(.5,a-o),c=1/(1+this.minePeak/(.72*s*s)),l=t.settings.cockpit?.5+.5*c:c;if(a<=1||a>=i.distance)return l;n.multiplyScalar(1/a);let u=.055*i.distance,d=1;for(let i of t.state.rocks){if(i.respawn)continue;r.subVectors(i.pos,e.pos);let t=r.dot(n);if(t<=0||t>=a-.01)continue;let s=o+(u-o)*t/a,c=.91*i.radius,l=r.lengthSq()-t*t;if(!(l>=(c+s)**2)&&(d=Math.min(d,1-Va(s,c,Math.sqrt(Math.max(0,l)))),!d))break}return l*d}shoot(e,t,n,r,i=-1){let a=e.id===n.localId,o=a&&n.settings.cockpit,s=i>=0,c=!s&&e.target===-1,l=(s?Lo:Ro)[e.team],u=r.position.distanceTo(e.pos),d=(a?1:.65/(1+u/350))*(s?1-i:1),[f,p,m]=Io[e.ship],h=a||u<170?2:1;for(let n=0;n<h;++n){let a=n?-1:1,u=this.socket;o?u.set(1.72*a,-1.88,-2.25).applyQuaternion(r.quaternion).add(r.position):u.set(f*a,p,m).applyAxisAngle(Jo,e.bank).applyQuaternion(e.rot).add(e.pos),this.beams.add(u,s?.56:c?-.24:.34,t,s?i:-1,l,d),o||this.flashes.add(u,s?1.89:1.42,qo,.33,l,d)}a&&(this.muzzle.position.set(0,p+1.6,m).applyAxisAngle(Jo,e.bank).applyQuaternion(e.rot).add(e.pos),this.muzzle.color.setRGB(...l),this.muzzle.intensity=d*(s?33:12),this.muzzle.distance=8)}light(e,t,n,r,i,a=0){let o=this.primary,s=this.priorities,c=0;for(let e=1;e<s.length;++e)s[e]<s[c]&&(c=e);if(i>this.priority){if(this.priority>s[c]){let e=this.secondary[c];s[c]=this.priority,e.position.copy(o.position),e.color.copy(o.color),e.distance=o.distance,e.intensity=o.intensity}this.priority=i,this.minePeak=a}else{if(i<=s[c])return;s[c]=i,o=this.secondary[c]}o.position.copy(e),o.color.setRGB(...t),o.intensity=n,o.distance=r}cutter(e,t,n,r){let{state:i,settings:a}=t,o=t.localId===e.id,s=i.rocks[e.target],c=this.contact.copy(e.end),l=i.pilots[-e.target-2];if(l)this.shields.strike(c,e,l,e.end,!!(l.safe||l.shield),o||t.localId===l.id||n.position.distanceTo(l.pos)<150),this.shields.contact(c,l,c);else if(s){Kr(c,s,e.pos,e.end,i.time,n,a.quality);let t=this.lastCut[e.id];t.point.copy(c),t.target=s.id,t.time=i.time}if(this.shoot(e,c,t,n),e.target===-1||s?.respawn)return;let u=n.position.distanceTo(c),d=this.normal.subVectors(e.pos,c).normalize(),f=s?1-s.hp/s.maxHp:.28,p=s?s.rare?Bo:H(s,i)?xo:bo:l?.shield||l?.safe?zo:So,m=a.reducedMotion?1:1+.065*Math.sin(93*i.time+e.id),h=(o?1:.59)*(1+f*.6)*m;c.addScaledVector(d,.34),this.flashes.add(c,(5.8+f*3.9)*m,Ko,.5,p,h);let g=(o?217:u<180?50:8)*(a.quality===`low`?.55:1),_=Math.floor(g*(1+f)*r+this.random());!l&&_>0&&this.debris.spray(c,d,i.time,p,_,.75+f*.7,!0),c.addScaledVector(d,1.64),this.light(c,s?.rare?Vo:p,91*h,15,o?2:1/(1+u))}start(e,t,n){let{state:r,localId:i,settings:a}=t,o=r.time,{actor:s,target:c,kind:l,pos:u}=e,d=r.pilots[s],f=r.pilots[-c-2],p=s===i||f?.id===i,m=n.position.distanceTo(u),h=(p?1:1/(1+(m/148)**2))*(a.quality===`low`?.56:1),g=0,_;if(f&&!f.respawn&&(l===`pulse`||l===`hit`||l===`shield`)){let n=n=>t.events.some(t=>t.kind===n&&t.target===c&&t.actor===s&&t.time===e.time);if(l!==`pulse`&&n(`pulse`)||l===`shield`&&n(`hit`))return;let r=l===`shield`||n(`shield`),i=!!(r||f.shield||f.safe),a=l===`shield`&&d.target===c?d.end:u,_=new I,v=this.shields.strike(_,d,f,a,i,p||m<150);this.shields.contact(this.contact,f,_),this.normal.subVectors(d.pos,this.contact).normalize(),this.debris.ricochet(this.contact,this.normal,f.vel,o,r?Wo:i?zo:So,Math.ceil((r?25:i?8:18)*h),i),g=r?.43:i?.225:.158,this.transient.push({event:e,start:o,duration:g,shipHit:{offset:_,angle:v,broken:r,shielded:i}})}else{if(l===`mine`||l===`kill`){let t=r.rocks[c];if(t){e.rare===void 0&&(e={...e,rare:!!t.rare});let r=this.lastCut[s];e.time>=this.launchedAt[s]&&d.target===c?_=Kr(new I,t,d.pos,d.end,e.time,n,a.quality):r.target===c&&o-r.time<.25&&(_=r.point.clone())}let i=f?So:e.rare?Bo:e.hot?xo:bo;this.debris.burst(e,o,h,i,f,f&&this.previousVelocity[f.id]),g=f?.46:.34}else if(l===`pulse`){g=.117;let e=r.rocks[c];e&&!e.respawn&&(Kr(this.contact,e,d.pos,u,o,n,a.quality),this.normal.subVectors(d.pos,this.contact).normalize(),this.debris.spray(this.contact,this.normal,o,e.rare?Bo:bo,Math.ceil(8*h),.67))}else l===`collision`&&r.rocks[c]&&(this.normal.subVectors(u,r.rocks[c].pos).normalize(),this.debris.spray(u,this.normal,o,r.rocks[c].rare?Bo:bo,Math.ceil(20*h),1.8));g&&this.transient.push({event:e,start:o,duration:g,strike:_})}}show({event:e,strike:t,duration:n,shipHit:r},i,a,o){let{state:s,localId:c,settings:l}=a,{actor:u,kind:d,target:f,pos:p,radius:m}=e,h=s.pilots[u],g=s.pilots[-f-2],_=(1-i)**2*(l.reducedMotion?.46:1);if(r){if(g.respawn)return;let{offset:e,angle:t,shielded:s,broken:f}=r;this.shields.contact(this.contact,g,e);let p=i*n/.117;d===`pulse`&&p<1&&!h.respawn&&this.shoot(h,this.contact,a,o,p);let m=f?Wo:s?zo:Uo,v=g.id===c,y=u===c||v,b=f?5.2:s?2.85:3.4,x=f?.82*(1-N.smoothstep(i,.03,.35)):s?.61:.91;this.flashes.add(this.contact,b,Ko,.29,m,_*x),s&&!(v&&l.cockpit)&&this.shields.discharge(g,e,t,i,f),s?this.shields.reflection(this.contact,g,e,t,i,f):this.contact.addScaledVector(this.normal.subVectors(h.pos,this.contact).normalize(),.52);let S=y?v?3.8:3:1/(1+o.position.distanceTo(this.contact));this.light(this.contact,m,(f?109:s?83:29)*_,14,S*_)}else if(d===`pulse`){if(h.respawn)return;let e=s.rocks[f];this.contact.copy(p),e&&!e.respawn&&Kr(this.contact,e,h.pos,p,s.time,o,l.quality),this.shoot(h,this.contact,a,o,i),f!==-1&&this.flashes.add(this.contact,4.9,Ko,.48,Lo[h.team],_)}else{let n=d===`kill`,r=e.rare,a=n?So:r?Vo:e.hot?xo:bo,s=t?N.smoothstep(i,0,.14):1;if(t&&i<.3){let e=this.normal.subVectors(o.position,t).length();this.contact.copy(t).addScaledVector(this.normal.normalize(),Math.min(e*.28,m*(.08+i)));let n=Math.min(12,4+.44*m);this.flashes.add(this.contact,n,Ko,.66,a,2.1*_*(1-i/.3))}let l=this.normal.subVectors(o.position,p).length();this.normal.normalize();let f=n?.9:1.12+.66*i;this.contact.copy(p).addScaledVector(this.normal,Math.min(.69*l,f*m));let h=m*(n?4.46:1.75)*(.82+i);this.flashes.add(this.contact,h,Ko,t?-.38:.53,a,(n?1.43:1.14)*_*s);let v=u===c||g?.id===c?5:h/(1+l),y=Math.min((n?172:74)*m*m,6*l*l);this.light(p,n?Uo:r?Vo:Ho,y*_,m*(n?15:8.6),v*_,n?0:y)}}reset(){this.uniforms.seconds.value=0,this.root.visible=!1,this.impact.intensity=0;for(let e of this.sources)e.intensity=0;this.transient.length=0,this.launchedAt.fill(0),this.debris.reset();for(let e of this.previousVelocity)e.set(0,0,0);for(let e of this.lastCut)e.target=-1}dispose(){this.root.removeFromParent(),this.debris.dispose();for(let e of[this.shields,this.beams,this.flashes,this.dust])e.dispose();for(let e of[this.impact,...this.sources])e.removeFromParent(),e.dispose();this.uniforms.grain.value.dispose()}},Zo=[[-12,-35],[5,-37],[14,-27],[15,-25],[14,-13]],Qo=[-11,9];function $o(){let t=document.createElement(`canvas`);t.width=t.height=2048;let n=t.getContext(`2d`);n.scale(2048/48,2048/48),n.translate(24,23),n.fillStyle=`#222c36`,n.fillRect(-24,-23,48,48);for(let e=-24;e<24;e+=4){n.fillStyle=`#23303c`,n.fillRect(e,-23,.035,48),n.fillRect(-24,e,48,.035);for(let t=-24;t<24;t+=4){n.fillStyle=(e+t)%12?`#ffffff05`:`#0000000c`,n.fillRect(e,t,4,4),n.fillStyle=`#182431`;for(let r of[.13,3.87])n.fillRect(e+r,t+.12,.07,.07)}}for(let e of[-1,1]){n.fillStyle=`#e3a238`;for(let t of[10,13])n.fillRect(e*t,-23,.12,48);n.fillRect(e*.18,-23,.1,48);for(let t=-22;t<22;t++)n.fillStyle=`#a4b3b9`,n.fillRect(e*11.5,t,.08,.53)}let r=(e,t,r)=>{n.strokeStyle=r,n.lineWidth=t,n.beginPath(),n.arc(0,0,e,0,Math.PI*2),n.stroke()};r(4.5,9,`#202630`),r(8.65,.49,`#101925`),r(8.18,.09,`#98a9af`),r(9.25,.14,`#f4aa35`),r(6.6,.05,`#617181`);for(let e=0;e<96;e++)n.rotate(Math.PI/48),n.fillStyle=e%4?`#b88437`:`#f8c763`,n.fillRect(-.04,8.95,.08,e%4?.17:.58),e%4||(n.fillStyle=`#151e29`,n.fillRect(0,2,.04,6.1)),e%8||(n.fillStyle=`#a7eaff`,n.fillRect(-.83,8.56,1.66,.16));function i(e,t,r,i,a){n.save(),n.translate(e,t),n.scale(r,i);let o=n.createRadialGradient(0,0,0,0,0,1);o.addColorStop(0,a),o.addColorStop(1,`transparent`),n.fillStyle=o,n.fillRect(-1,-1,2,2),n.restore()}for(let e=-18;e<=18;e+=6)i(e,-14,3,14,`#88bac942`),i(e,-14,.42,12,`#a2d9fe45`),i(e,-21,6,2,`#040913df`);for(let e=-16;e<=16;e+=8)i(16,e,5,3,`#e88b3b56`),i(19,e,4,6,`#050914fa`);for(let[e,t]of Zo)i(e,t+21,2.1,1.45,`#010611ff`);for(let e of Qo)i(e+1.7,-13,3.8,2,`#010611ff`);i(0,0,9,8,`#020611fa`),i(0,0,7,5,`#020611ef`);let a=U(732);for(let e=0;e<14500;e++)n.fillStyle=e%4?`#090c1199`:`#9a816d42`,n.fillRect(a()*40-20,a()*46-23,.024+a()*.085,.06+a()**5*2);let o=new me(t);o.colorSpace=ie,o.anisotropy=4;let s=new P(new e(48,48),new ne({map:o,toneMapped:!1}));return s.rotation.x=-Math.PI/2,s.position.z=-20,s}function es(){let t=document.createElement(`canvas`);t.width=768,t.height=256;let n=t.getContext(`2d`);n.fillStyle=`#172432`,n.fillRect(0,0,768,256),n.fillStyle=`#e89e36`,n.fillRect(0,0,18,256),n.fillRect(750,0,18,256),n.fillStyle=`#d1dce2`,n.font=`bold 160px sans-serif`,n.textAlign=`center`,n.fillText(`BAY  07`,384,185);let r=new me(t);r.colorSpace=ie;let i=new P(new e(4.5,1.5),new ne({map:r,toneMapped:!1}));return i.position.set(0,4.7,-41),i}var ts=class{scene=new _;camera=new v(52,1,.2,100);floor=$o();sign=es();steel=new j({roughness:.64});lamps=new ne({toneMapped:!1});cube=new se;batches=[];constructor(){let e=new w(0xffcf99,1.65);e.position.set(-6,10,4),this.scene.add(this.floor,this.sign,e,new be(0xa7c8e8,4537656,.77)),this.steel.onBeforeCompile=e=>{e.vertexShader=`varying vec3 bayPos;
`+e.vertexShader.replace(`#include <project_vertex>`,`#include <project_vertex>
 bayPos = (instanceMatrix * vec4(position, 1.)).xyz;`),e.fragmentShader=`varying vec3 bayPos;
`+e.fragmentShader.replace(`#include <opaque_fragment>`,`
        vec3 p = bayPos;
        float back = max(0., p.z + 41.);
        float side = max(0., 19. - abs(p.x));
        float aisle = min(back, side);
        float fixture = abs(mod(p.x + 3., 6.) - 3.);
        float spill = exp(-.28 * fixture * fixture - .32 * abs(p.y - 5.6) - .22 * back);
        float wash = exp(-.6 * abs(p.y - 4.7) - .3 * side);
        float contact = smoothstep(0., 1.5, p.y);
        float grain = fract(sin(dot(floor(p * 38.), vec3(13.13, 74.2, 31.7))) * 417.1);
        outgoingLight *= (.55 + .52 * smoothstep(0., 4., aisle)) * (.42 + .58 * contact) * (.89 + .21 * grain);
        outgoingLight += diffuseColor.rgb * vec3(.19, .43, .69) * spill + diffuseColor.rgb * vec3(1., .42, .12) * wash;
        #include <opaque_fragment>
      `)};let t=[],n=new a,r=1450286,i=4278609,o=7368552,c=0xbd7026,l=0xb6d5e0,u=0xffaa44;function d(e,r,i,a,o,s,c,l=0,u=!1){n.position.set(e,r,i),n.scale.set(a,o,s),n.rotation.z=l,n.updateMatrix(),t.push({matrix:n.matrix.clone(),color:new ue(c),lit:u})}d(0,9,-42,41,18,.5,r);for(let e=-18;e<=18;e+=6){d(e,6,-41.6,5.86,12,.4,i);for(let t=-6;t<=6;t++)d(e+t*.43,6,-41.36,.05,12,.09,3491933);for(let t of[.5,3.8,8,11.8])d(e,t,-41.2,5.9,.18,.32,r);d(e,2,-41.22,5.84,.25,.25,c);for(let t=-2;t<=2;t++)d(e+t*1.13,10,-41.15,.95,1.35,.2,(e+t)%4?3426643:1647408,0,!0),d(e+t*1.13,14,-41.4,.94,2.6,.3,(e+t)%5?5400949:2108471,0,!0);d(e,5.9,-40,6,.35,2.7,r);for(let t of[6.5,7.1])d(e,t,-38.7,6,.055,.06,c);for(let t=-3;t<3;t++)d(e+t,6.5,-38.7,.05,1.2,.06,c);d(e,5.68,-38.8,3.6,.09,.18,l,0,!0),d(e+3,8,-40.9,.45,16,.6,r),d(e+3,4,-40.55,.14,.5,.15,u,0,!0)}d(0,18.2,-20,41,.5,46,r);for(let e of[-1,1]){d(e*20,9,-20,.5,18,45,2701384),d(e*18.6,12,-20,1.1,.6,45,i);for(let t=-38;t<=2;t+=8){d(e*19,9,t,1,18,.65,r),d(e*18.45,8,t,.2,16,.85,i),d(e*18.31,1.45,t,.15,2.9,.87,c);for(let n=1;n<8;n++)d(e*19.57,9,t+n,.2,4.5,.85,(t+n)%3?5268083:2700355,0,!0);for(let n of[8.2,9.8])d(e*19.4,n,t+4,.1,.08,8,r);d(e*17.1,13.9,t,.38,5.1,.47,i,e*.67),d(e*18,5,t+4,3.5,.5,8,r),d(e*16.2,4.75,t+4,.14,.09,5.6,l,0,!0);for(let n of[5.7,6.25])d(e*16.3,n,t+4,.07,.06,8,c);for(let n=0;n<8;n++)d(e*16.3,5.7,t+n,.06,1,.06,c)}}for(let e=-41;e<3;e+=6){for(let t of[15.4,17.7])d(0,t,e,40,.25,.44,i);for(let t=0;t<20;t++)d(t*2-19,16.55,e,.17,3,.23,o,t%2?.72:-.72);for(let t=-16;t<=16;t+=4)d(t,17.5,e,.22,.3,6,i),d(t,15.14,e,2.5,.28,.71,r),d(t,14.96,e,2.3,.12,.63,(t+e)%5?l:2437178,0,!0)}for(let e of[-32,-30]){d(0,13,e,38,1.2,.56,c);for(let t of[12.4,13.6])d(0,t,e,38,.12,.82,9851156);for(let t=-18;t<=18;t+=2)d(t,13,e+.3,.11,1.2,.12,c)}d(12,13.9,-31,3.1,.67,3.6,i),d(12,12.35,-31,2.2,.65,2.8,r);for(let e of[11.63,12.37])d(e,10.1,-31,.06,4.5,.06,r);d(12,7.8,-31,1.2,.8,.65,c);for(let e of[11.65,12,12.35])d(e,7.8,-30.65,.16,.8,.06,r,-.32);d(12,7.05,-31,.18,.78,.24,i),d(12.23,6.7,-31,.62,.18,.24,i,.25);for(let[e,t]of Zo){for(let n of[-.8,.8])for(let i of[-.42,.42])d(e+n,.2,t+i,.25,.4,.24,r);d(e,.94,t,2,1.25,1.1,8600868),d(e,1.56,t,2.14,.12,1.18,o);for(let n=0;n<4;n++)d(e,.6+.23*n,t+.57,1.78,.06,.06,r)}for(let e of Qo){for(let t=0;t<11;t++){d(e+t*.32,.24*t+.24,-34,.35,.11,1.4,o);for(let n of[-34.65,-33.35])t%2||d(e+t*.32,.24*t+.73,n,.06,1.1,.06,c)}for(let t of[-34.65,-33.35])d(e+1.6,2.45,t,4.2,.07,.07,c,.644),d(e+1.6,1.33,t,4.2,.15,.12,i,.644),d(e+3.2,1.32,t,.15,2.64,.15,i),d(e+1.6,.13,t,3.6,.23,.18,r)}d(0,.34,-21,5.6,.68,4.6,r),d(0,.71,-21,5.3,.11,4.3,i),d(0,1.65,-21,3.2,1.8,2.8,2372161),d(0,2.6,-21,3.4,.26,3,i),d(0,3.8,-21,2.25,2.2,2,o),d(0,4.9,-21,3.2,.5,2.7,r),d(0,5.55,-21,2.3,.95,2,i);for(let e of[-1,1]){d(e*2.22,.83,-21,.85,.12,4,c);for(let t of[-22.4,-19.6])d(e*1.65,1.9,t,.52,2.3,.52,0xac641b),d(e*1.65,3.04,t,.6,.2,.6,r),d(e*1.65,3.9,t,.29,1.8,.29,o),d(e*1.65,4.85,t,.65,.56,.65,r);d(e*1.7,.43,-18.68,1.25,.085,.06,u,0,!0),d(-2.82,.43,-21+e*1.4,.06,.085,1,u,0,!0)}for(let e=0;e<7;e++)d(0,1+.21*e,-19.55,2.4,.12,.13,r);for(let e of[!1,!0]){let n=t.filter(t=>t.lit===e),r=new s(this.cube,e?this.lamps:this.steel,n.length);n.forEach(({matrix:e,color:t},n)=>{r.setMatrixAt(n,e),r.setColorAt(n,t)}),this.batches.push(r),this.scene.add(r)}}render(e,t,n){let r=this.camera,i=t.aspect<=1.2;r.aspect=t.aspect,r.fov=n?t.fov:52,r.position.set(n?0:i?-5:-10,n?6:10,n?-24:0);let a=Math.atan(.301*r.aspect*Math.tan(r.fov*Math.PI/360)),o=i?-.23:a-Math.atan2(10,21);r.rotation.set(n?0:i?-.42:-.175,n?0:o,0,`YXZ`),r.updateProjectionMatrix(),e.render(this.scene,r),e.clearDepth()}dispose(){for(let e of this.batches)e.dispose();this.steel.dispose(),this.lamps.dispose(),this.cube.dispose();for(let e of[this.floor,this.sign])e.geometry.dispose(),e.material.map?.dispose(),e.material.dispose()}},ns=new I(.09,.94,-.3).normalize(),rs=class{scene;halo=new P(new e(2,2),new b({transparent:!0,depthWrite:!1,blending:2,toneMapped:!1,uniforms:{energy:{value:0}},vertexShader:`
      varying vec2 coord;
      void main() {
        coord = position.xy;
        vec4 p = modelViewMatrix * vec4(0.,0.,0.,1.);
        p.xy += coord * 1.16;
        gl_Position = projectionMatrix * p;
      }`,fragmentShader:`
      varying vec2 coord;
      uniform float energy;
      void main() {
        float d = length(coord);
        float core = 1.8 * exp(-26. * d);
        float light = .63 * exp(-5.4 * d);
        float streak = .36 * exp(-73. * abs(coord.y) - 3.6 * d);
        float ray = .28 * exp(-84. * abs(coord.x + .73 * coord.y) - 5. * d);
        vec3 c = vec3(core) + vec3(1.,.68,.37) * (light + streak + ray);
        gl_FragColor = vec4(c * energy,1.);
      }`}));inverse=new o;eye=new I;ray=new I;half=new I;normal=new I;constructor(e){this.scene=e,this.halo.name=`Canopy reflection`,this.halo.renderOrder=52,this.halo.visible=!1,e.add(this.halo)}hide(){this.halo.visible=!1}update(e,t,n,r,i,a=1){if(this.hide(),!e.length||!a)return;this.inverse.copy(n).invert(),this.eye.subVectors(r.position,t).applyQuaternion(this.inverse),this.ray.copy(i?ns:q).applyQuaternion(this.inverse);let o=this.halo.position.set(0,0,0);this.normal.set(0,0,0);let s=0,c=0;for(let t of e){let{position:e,normal:n}=t;if(this.half.subVectors(this.eye,e).normalize(),this.half.dot(n)<.14)continue;let r=this.half.add(this.ray).normalize().dot(n);if(r<.943)continue;let i=Math.exp((r-1)*214);c=Math.max(c,i),o.addScaledVector(e,i),this.normal.addScaledVector(n,i),s+=i}if(!s)return;o.multiplyScalar(1/s).addScaledVector(this.normal.normalize(),.075).applyQuaternion(n).add(t);let l=N.smoothstep(c,.015,.62);this.halo.material.uniforms.energy.value=l*(i?1.34:.6*a),this.halo.visible=l>0}dispose(){this.scene.remove(this.halo),this.halo.geometry.dispose(),this.halo.material.dispose()}},is=432+Jr.length,as=Math.tan(Xn*Math.PI/360),os=new I(-.28,.53,.84).normalize(),ss=new I(.58,.79,-.19).normalize(),cs=`
  vec3 transformed = vec3(0.);
  float softness = max(.0001, body.y);
  edge = 1. / (2. * softness);
  if (dot(position.xy, position.xy) > .5) {
    vec3 radial = turn(position);
    vec3 along = turn(vec3(0.,0.,1.));
    float width = altitude(radial, body.x);
    for (int i = 1; i <= 8; ++i) {
      float slope = float(i) * .075;
      vec3 offset = along * slope;
      float h = max(altitude(radial + offset, body.x), altitude(radial - offset, body.x));
      width = max(width, h * inversesqrt(1. + slope * slope));
    }
    transformed = position * (width + softness);
    edge = 0.;
  }
`;function ls(e){let t=new O;return t.customProgramCacheKey=()=>`belt-shadow`,t.onBeforeCompile=t=>{t.uniforms.terrain=e,t.vertexShader=Ma+`
      attribute vec2 body;
      attribute vec4 spin;
      varying float edge;
      vec3 turn(vec3 v) {
        return v + 2. * cross(spin.xyz, cross(spin.xyz, v) + spin.w * v);
      }
    `+t.vertexShader.replace(`#include <begin_vertex>`,cs),t.fragmentShader=`varying float edge;
`+t.fragmentShader.replace(`#include <alphatest_fragment>`,`
        if (edge < 1.) {
          float dither = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))));
          if (dither >= smoothstep(0.,1.,edge)) discard;
        }
      `)},t}function us(){let e=new Float32Array(524288),t=new I,n=new I,r=0;for(let i=0;i<256;++i){let a=((i+.5)/256-.5)*Math.PI,o=Math.cos(a);for(let i=0;i<512;++i){let s=((i+.5)/512-.5)*2*Math.PI;t.set(o*Math.cos(s),Math.sin(a),o*Math.sin(s));let c=t.dot(q),l=t.dot(Zn),u=l-Qn,d=Math.sqrt(Math.max(0,l*l-Qn*Qn));n.copy(t).multiplyScalar(l-d).sub(Zn).normalize();let f=n.dot(q),p=N.smoothstep(f,-.23,.16),m=N.smoothstep(u,0,.23)*(.08+.92*p),h=Math.abs(u),g=Math.exp(-h*73)*(.09+7.6*p),_=Math.exp(-h*14)*(.07+1.42*p),v=Math.max(0,c-2*f*n.dot(t))**36*m,y=Math.max(0,c)**128*1.6,b=Math.max(0,c)**1280*20,x=Math.exp(-Math.abs(t.y+.28*t.x+.05*Math.sin(4*s))*14)*(.27+.11*Math.cos(11*s)+.09*Math.sin(19*s)),S=Math.abs(t.x+.3*t.z-.03),C=Math.max(0,t.dot(ns)),w=.72+.24*Math.sin(32*a)+.13*Math.sin(73*a),T=Math.max(0,t.dot(ss)),E=C**12*(.13+6*w*Math.exp(-64*S)+.7*Math.exp(-25*Math.abs(S-.21)))+C**730*16+T**38*(.54+23*Math.exp(-31*Math.abs(t.y+.5*t.z-.685)));e[r++]=.023+.21*m+.46*_+.86*g+4*v+y+b+x+1.17*E,e[r++]=.033+.47*m+.93*_+1.3*g+2.7*v+.81*y+.86*b+.8*x+E,e[r++]=.058+.89*m+1.6*_+1.9*g+1.7*v+.62*y+.64*b+.72*x+.89*E,e[r++]=1}}let i=new A(e,512,256,d,m);return i.mapping=303,i.colorSpace=le,i.needsUpdate=!0,i}var ds=class{scene;probe=us();sun=new w(0xffedda,4.55);strip=new w(0xd1e4ff,4.65);bounce=new be(9547467,2696234,.3);shadows=new s(new te(1,128),new ne({colorWrite:!1,depthWrite:!1,side:2}),is);rotation=new o().setFromUnitVectors(new I(0,0,1),q);body=new l(new Float32Array(is*2),2);spin=new l(new Float32Array(is*4),4);shadowBuffers=[this.shadows.instanceMatrix,this.body,this.spin];orientation=new o;matrix=new oe;pos=new I;scale=new I;canvas;constructor(e,t,n){this.scene=e,e.environment=this.probe,e.environmentIntensity=.46,this.bounce.position.copy(Zn),this.canvas=t.domElement,this.canvas.addEventListener(`webglcontextlost`,this.clearShadow),t.shadowMap.enabled=!0,t.shadowMap.type=1;for(let e of[this.strip,this.sun]){e.castShadow=!0;let t=e.shadow.camera;t.left=t.bottom=-10,t.top=t.right=10,t.near=4,t.far=48,t.updateProjectionMatrix(),e.shadow.bias=-75e-6,e.shadow.normalBias=.008,e.shadow.radius=e===this.sun?1.5:3.5,e.shadow.mapSize.setScalar(1536)}for(let e of this.shadowBuffers)e.setUsage(i);this.shadows.geometry.setAttribute(`body`,this.body),this.shadows.geometry.setAttribute(`spin`,this.spin),this.shadows.customDepthMaterial=ls(n),this.shadows.castShadow=!0,this.shadows.frustumCulled=!1,this.shadows.visible=!1,e.add(this.strip,this.strip.target,this.sun,this.sun.target,this.bounce,this.shadows)}clearShadow=()=>{for(let e of[this.strip,this.sun])e.shadow.map?.dispose(),e.shadow.map=null};update(e,t,n){let{sun:r}=this;r.target.position.copy(e),r.position.copy(e).addScaledVector(q,24),this.strip.visible=!n,this.bounce.intensity=n?.3:.81,this.scene.environmentIntensity=n?.46:.68,this.strip.visible&&(this.strip.target.position.copy(e),this.strip.position.copy(e).addScaledVector(os,24));let i=t===`low`?768:t===`high`?2048:1536;r.shadow.mapSize.x!==i&&(r.shadow.mapSize.setScalar(i),this.strip.shadow.mapSize.setScalar(i),this.clearShadow());let a=this.shadows;if(a.count=0,n){for(let t of n.rocks)t.respawn||this.project(e,t,n.time);for(let t of Jr)this.project(e,t,n.time,t.q)}if(a.visible=a.count>0,a.visible)for(let e of this.shadowBuffers)e.clearUpdateRanges(),e.addUpdateRange(0,a.count*e.itemSize),e.needsUpdate=!0}project(e,t,n,r){let i=this.pos.subVectors(t.pos,e).dot(q),a=this.shadows.count;if(i<=0||a===this.shadows.instanceMatrix.count)return;let o=this.pos.lengthSq()-i*i,s=i*as;if(o>(1.15*t.radius+s+10)**2)return;let c=this.orientation;r?c.copy(r):Tr(c,t.id,n),c.invert().multiply(this.rotation),this.spin.setXYZW(a,c.x,c.y,c.z,c.w),this.body.setXY(a,Ye(t.id),s/t.radius),this.pos.copy(t.pos).addScaledVector(q,11-i),this.shadows.setMatrixAt(a,this.matrix.compose(this.pos,this.rotation,this.scale.setScalar(t.radius))),this.shadows.count++}dispose(){this.canvas.removeEventListener(`webglcontextlost`,this.clearShadow),this.scene.environment=null,this.scene.remove(this.strip,this.strip.target,this.sun,this.sun.target,this.bounce,this.shadows),this.strip.dispose(),this.sun.dispose(),this.probe.dispose(),this.shadows.geometry.dispose(),this.shadows.material.dispose(),this.shadows.customDepthMaterial?.dispose(),this.shadows.dispose()}},fs=new L(.5,.31,.14,.05),ps=new L(.2,.25,.28,.27);function ms(e,t){return new b({uniforms:t,fragmentShader:e,depthTest:!1,depthWrite:!1,toneMapped:!1,vertexShader:`
      varying vec2 coord;
      void main() {
        coord = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }`})}var hs=`
uniform sampler2D frame;
vec3 source(vec3 c) {
  float peak = max(c.r, max(c.g, c.b));
  return c * smoothstep(.74, 1., mix(luminance(c), peak, .28));
}`,gs=`
${hs}
vec3 sampleLight(ivec2 p) {
  vec4 raw = texelFetch(frame, p, 0);
  if (all(lessThan(raw.rgb, vec3(.87)))) return vec3(0.);
  return source(sRGBTransferEOTF(raw).rgb);
}
void main() {
  // Select before averaging so a one-pixel glint survives a camera turn.
  // Reflect the border so a glint on the last pixel cannot fill the padding.
  ivec2 p = 2 * ivec2(gl_FragCoord.xy);
  ivec2 reflected = 2 * textureSize(frame, 0) - 1 - p;
  ivec2 a = max(ivec2(0), min(p, reflected));
  ivec2 b = max(ivec2(0), min(p + 1, reflected - 1));
  vec3 sum = sampleLight(a) + sampleLight(b);
  sum += sampleLight(ivec2(a.x, b.y)) + sampleLight(ivec2(b.x, a.y));
  gl_FragColor = vec4(.25 * sum, 1.);
}`,_s=`
uniform sampler2D previous;
varying vec2 coord;
void main() {
  // Four bilinear taps implement [1, 3, 3, 1] / 8 along both axes.
  vec2 stepUV = .75 / vec2(textureSize(previous, 0));
  vec2 other = vec2(stepUV.x, -stepUV.y);
  vec3 sum = texture2D(previous, coord + stepUV).rgb + texture2D(previous, coord - stepUV).rgb;
  sum += texture2D(previous, coord + other).rgb + texture2D(previous, coord - other).rgb;
  gl_FragColor = vec4(.25 * sum, 1.);
}`,vs=`
${hs}
uniform sampler2D core, innerWing, outerWing, tail;
uniform vec4 weights;
void main() {
  vec4 sharp = texelFetch(frame, ivec2(gl_FragCoord.xy), 0);
  // Sample only the unpadded part of the pyramid.
  vec2 p = gl_FragCoord.xy / (4. * vec2(textureSize(core, 0)));
  vec3 glare = weights.x * texture2D(core, p).rgb + weights.y * texture2D(innerWing, p).rgb
             + weights.z * texture2D(outerWing, p).rgb + weights.w * texture2D(tail, p).rgb;
  if (all(equal(glare, vec3(0.)))) {
    gl_FragColor = sharp;
    return;
  }
  vec3 light = sRGBTransferEOTF(sharp).rgb;
  // Redistribute the same share removed from the direct ray. Leave room
  // for color detail where a channel is already close to saturation.
  vec3 change = min(glare - source(light), 1. - light);
  gl_FragColor = sRGBTransferOETF(vec4(light + .118 * change, sharp.a));
}`,ys=class{levels=Array.from({length:5},()=>new ce(1,1,{depthBuffer:!1}));frame=new c(null);previous=new c(this.levels[0].texture);weights=new c(new L);extract=ms(gs,{frame:this.frame});reduce=ms(_s,{previous:this.previous});combine=ms(vs,{frame:this.frame,weights:this.weights,core:new c(this.levels[1].texture),innerWing:new c(this.levels[2].texture),outerWing:new c(this.levels[3].texture),tail:new c(this.levels[4].texture)});quad=new Te(this.extract);canvas;render(e,t){if(t===`low`){this.frame.value&&this.releaseBuffers();return}let n=e.getContext(),{drawingBufferWidth:r,drawingBufferHeight:i}=n;if(!r||!i||Math.max(r,i)>e.capabilities.maxTextureSize)return;this.canvas||(this.canvas=e.domElement,this.canvas.addEventListener(`webglcontextlost`,this.dispose));let{frame:a,levels:o,quad:s}=this;if(a.value?.image.width!==r||a.value.image.height!==i){a.value?.dispose(),a.value=new g(r,i);let e=2**o.length,t=Math.ceil(r/e+.5),n=Math.ceil(i/e+.5);for(let r=0;r<o.length;++r){let i=e>>r+1;o[r].setSize(t*i,n*i)}this.weights.value.lerpVectors(fs,ps,N.clamp(Math.log2(i/540)*.5,0,1))}e.state.activeTexture(n.TEXTURE0),e.copyFramebufferToTexture(a.value),e.setRenderTarget(o[0]),s.material=this.extract,s.render(e),s.material=this.reduce;for(let t=1;t<o.length;++t)this.previous.value=o[t-1].texture,e.setRenderTarget(o[t]),s.render(e);e.setRenderTarget(null),s.material=this.combine,s.render(e)}releaseBuffers(){this.frame.value?.dispose(),this.frame.value=null;for(let e of this.levels)e.dispose()}dispose=()=>{this.canvas?.removeEventListener(`webglcontextlost`,this.dispose),this.canvas=void 0,this.releaseBuffers(),this.quad.dispose(),this.extract.dispose(),this.reduce.dispose(),this.combine.dispose()}},bs=3686400,xs=921600,Ss=[1,1,.86,.75,2/3,.58,.5],Cs=class{last=0;frames=0;seconds=0;ceiling=0;startLevel=0;level=0;slow=0;fast=0;hold=0;recovery=15;get scatter(){return this.level===0}reset(){this.frames=this.seconds=0,this.level=this.startLevel,this.last=this.slow=this.fast=this.hold=0,this.recovery=15}sample(e,t){let n=(e-this.last)/1e3,r=!this.last;if(this.last=e,r||n<=0||n>.25){this.seconds=this.frames=this.slow=this.fast=0;return}if(this.hold>0){this.hold-=n;return}if(this.seconds+=n,this.frames++,this.seconds<1)return;let i=this.frames/this.seconds;if(this.slow=i<43?this.slow+1:0,this.fast=i>54?this.fast+1:0,this.frames=this.seconds=0,this.slow>=3&&(this.scatter||Ss[this.level]>t))this.level++,i<27&&Ss[this.level]>t&&this.level++;else if(this.fast>=this.recovery&&this.level>this.startLevel)this.level--,this.recovery=Math.min(90,this.recovery*2);else return;this.slow=this.fast=0,this.hold=3}ratio(e,t,n,r,i){let a=e*t,o=Math.min(2,Math.max(1,n));if(r===`high`)return this.startLevel=0,this.reset(),o;let s=r===`low`,c=s?Math.min(1,Math.sqrt(2073600/a)):Math.min(o,Math.sqrt(bs/a)),l=+!!s;(c!==this.ceiling||l!==this.startLevel)&&(this.startLevel=l,this.reset(),this.ceiling=c);let u=Math.min(1,Math.sqrt(xs/a));return i?this.sample(i,Math.max(Ss[Ss.length-1],u/c)):this.last=0,Math.max(u,c*Ss[this.level])}},ws=class{sources={value:Array.from({length:4},()=>new L)};flux={value:new I};point=new I;clear(){this.flux.value.setScalar(0)}update(e,t,n,r,i,a,o=0){let s=this.flux.value;i?s.set(1,.185,.066):s.set(.138,.56,1);let c=Math.min(1,r*1.8);s.x+=(.39-s.x)*c,s.y+=(.68-s.y)*c,s.z+=(1-s.z)*c,s.multiplyScalar(1.01+9.3*r+10*o);let l=this.sources.value;for(let i=0;i<l.length;i++){let o=l[i],s=e[i];if(!s){o.w=0;continue}let{center:c,radius:u}=s,d=this.point.copy(c);d.z+=u*(.9+r),d.applyQuaternion(n).add(t).applyMatrix4(a.matrixWorldInverse),o.set(d.x,d.y,d.z,u)}}},Ts=`
  uniform vec4 outlets[4];
  uniform vec3 flux;

  vec3 areaReflection(vec3 delta, float radius, vec3 N, vec3 V, vec3 R, PhysicalMaterial panel) {
    float dist = max(radius, length(delta));
    vec3 miss = R * max(0., dot(delta, R)) - delta;
    vec3 closest = delta + miss * min(.94, radius / max(.001, length(miss)));
    vec3 L = closest * inversesqrt(max(.000001, dot(closest, closest)));
    float alpha = pow2(panel.roughness);
    float spread = alpha + .5 * radius / dist;
    return BRDF_GGX(L, V, N, panel) * saturate(dot(N, L)) * pow2(alpha / spread);
  }
`,Es=`
  if (flux.r > 0. && vViewPosition.z < 45.) {
    for (int i = 0; i < 4; ++i) {
      float radius = outlets[i].w;
      vec3 delta = outlets[i].xyz + vViewPosition;
      float distance2 = dot(delta, delta);
      if (radius > 0. && distance2 < 64. * radius * radius) {
        float reach = radius * radius;
        float falloff = reach / max(reach, distance2) * pow2(1. - distance2 / (64. * reach));
        float cosine = saturate((dot(delta, normal) + .38 * radius) * inversesqrt(distance2 + reach));
        vec3 glossAtRim = areaReflection(delta, .78 * radius, normal, geometryViewDir, rayView, material);
        // A broad component of the plume reaches the central lock
        // and the inboard faces of the engine trusses.
        float bounce = smoothstep(2., 10., distance2 / reach);
        vec3 diffuse = (.52 + .74 * bounce) * material.diffuseColor;
        vec3 spill = vec3(.005, .029, .089) * bounce * cosine;
        outgoingLight += (glossAtRim + diffuse * cosine + spill) * falloff * flux;
      }
    }
  }
  #if NUM_POINT_LIGHTS > 0
    for (int i = 0; i < NUM_POINT_LIGHTS; ++i) {
      vec3 delta = pointLights[i].position + vViewPosition;
      float reach = pointLights[i].distance;
      if (dot(delta, delta) < reach * reach) {
        IncidentLight source;
        getPointLightInfo(pointLights[i], geometryPosition, source);
        vec3 flash = areaReflection(delta, .13 * reach, normal, geometryViewDir, rayView, material);
        outgoingLight += .51 * source.color * flash;
      }
    }
  #endif
`;function Ds(e,t){if(!t.length)return;let n=t.map(({center:e,radius:t})=>new L(e.x,e.y,e.z,t));e.customProgramCacheKey=()=>`belt-emitter-`+n.length,e.onBeforeCompile=e=>{e.uniforms.wells={value:n},e.vertexShader=`uniform vec4 wells[`+n.length+`]; varying vec2 throat;
`+e.vertexShader.replace(`#include <begin_vertex>`,`
        #include <begin_vertex>
        float nearest = 1.e6;
        for (int i = 0; i < ${n.length}; ++i) {
          vec3 point = (position - wells[i].xyz) / wells[i].w;
          float d2 = dot(point, point);
          if (d2 < nearest) {
            throat = point.xy;
            nearest = d2;
          }
        }
      `),e.fragmentShader=`varying vec2 throat;
`+e.fragmentShader.replace(`#include <emissivemap_fragment>`,`
        #include <emissivemap_fragment>
        float r2 = dot(throat, throat);
        float centre = exp(-36. * r2);
        float shell = exp(-160. * pow2(r2 - .18));
        totalEmissiveRadiance *= .009 + 2.72 * centre + .049 * shell;
      `)}}function Os(){let e=new Uint8Array(1048576),t=U(9246),n=(t,n,r,i)=>{let a=4*((t&511)+(n&511)*512)+r;e[a]=Math.max(e[a],Math.min(255,i))};for(let e=0;e<2170;++e){let e=Math.floor(t()*512),r=Math.floor(t()*512),i=.68+4.1*t()**7,a=i*(2.1+12*t()),o=t()*.28-.14,s=Math.ceil(2.1*i),c=.31+.69*t();for(let l=-s;l<a;l++)for(let u=-s;u<=s;u++){let s=(u-l*o)/i,d=l/i,f=s*s+d*d,p=Math.max(0,1-s*s*.28-(l<0?d*d*.45:l/a));p>0&&n(e+u,r+l,0,c*(158+98*t())*p*p),f<.33+t()&&n(e+u,r+l,1,(174+81*t())*c)}}for(let e=0;e<880;e++){let e=t()*512,r=t()*512,i=3.14*t(),a=Math.cos(i),o=Math.sin(i),s=2+41*t()**4,c=95+159*t();for(let i=0;i<s;i++)t()>.13&&n(Math.floor(e+i*a),Math.floor(r+i*o),2,c*t())}let r=new A(e,512,512);return r.wrapS=r.wrapT=T,r.magFilter=de,r.minFilter=re,r.generateMipmaps=r.needsUpdate=!0,r.anisotropy=4,r}var ks=`
  float ceramic = 1. - smoothstep(.16, .63, metalnessFactor);
  vec3 dxSlope = dFdx(normal), dySlope = dFdy(normal);
  float variance = max(dot(dxSlope, dxSlope), dot(dySlope, dySlope));
  float blurred = min(.016, .21 * variance);
  roughnessFactor = sqrt(sqrt(pow4(roughnessFactor) + blurred));
  vec3 weights = faceN * faceN;
  weights *= weights;
  weights /= max(.0001, dot(weights, vec3(1.)));
  // Finer scratches on the service hardware. At the stern the heated
  // metal takes on a subdued bronze to violet temper along the collars.
  vec3 p = plate / 3.36;
  vec3 abrasion = weights.x * texture2D(scars, p.yz).rgb
                + weights.y * texture2D(scars, p.xz).rgb
                + weights.z * texture2D(scars, p.xy).rgb;
  float heat = smoothstep(lockLight.z - 1.8, lockLight.z + .54, plate.z) * (1. - ceramic);
  float oxide = min(1., abrasion.r * (.68 + heat) + .58 * abrasion.b);
  vec3 temper = mix(vec3(.64,.62,.89), vec3(.91,.70,.47), .5 + .5 * sin(plate.z * 11. + 2. * oxide));
  diffuseColor.rgb *= mix(vec3(1.), temper, heat * .81);
  float chip = min(1., .54 * abrasion.g + .15 * abrasion.b);
  float lightness = dot(diffuseColor.rgb, vec3(.213,.715,.072));
  float paint = smoothstep(.08, .51, diffuseColor.r);
  vec3 china = vec3(.93,.90,.82) * lightness;
  diffuseColor.rgb = mix(diffuseColor.rgb, china, .27 * paint);
  diffuseColor.rgb *= mix(vec3(1.), vec3(.78,.745,.677), paint);
  diffuseColor.rgb *= mix(vec3(1.), vec3(.31,.18,.11), oxide);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.24,.194,.15), chip);
  metalnessFactor = mix(metalnessFactor, .84, chip);
  roughnessFactor = mix(min(1.,roughnessFactor + .23 * oxide + .15 * ceramic), .39, chip);
`,As=`
  // Compress intense solar reflections before adding the local lamp spill.
  float highlight = max(max(outgoingLight.r, outgoingLight.g), outgoingLight.b);
  outgoingLight /= 1. + .57 * max(0., highlight - .54);
  if (rack.w > 0. && vViewPosition.z < 45.) {
    vec3 lamp = rack.xyz;
    lamp.x *= sign(plate.x);
    lamp.z -= rack.w * clamp(floor((lamp.z - plate.z) / rack.w + .5), 0., 2.);
    vec3 delta = lamp - plate;
    float d2 = dot(delta, delta);
    float incidence = saturate(dot(faceN, delta) * inversesqrt(d2 + .003));
    float pool = pow2(saturate(1. - d2 / 1.65)) / (.068 + d2);
    outgoingLight += vec3(1., .42, .103) * (diffuseColor.rgb + .035)
                   * pool * (.064 + .71 * incidence);
    // Cool downlight under the forward crossbeam, directly above the load.
    vec3 gate = rack.xyz + vec3(-1.03, .091, .112 - 2.5 * rack.w)
              - vec3(abs(plate.x), plate.yz);
    float gateD2 = dot(gate, gate);
    float cone = smoothstep(-.04, .24, gate.y) * pow2(saturate(1. - gateD2 * .64));
    outgoingLight += vec3(.56, .77, 1.) * (diffuseColor.rgb + .056)
                   * cone * (.24 + .47 * saturate(-faceN.z)) / (.114 + gateD2);
    // The aft loading lights graze the shutter ribs between the engines.
    vec3 door = vec3(abs(plate.x), plate.yz) - lockLight;
    vec3 brace = door - vec3(.33, .436, -.827);
    float braceD2 = dot(brace, brace);
    outgoingLight += vec3(1., .42, .12) * (diffuseColor.rgb + .046)
                   * pow2(saturate(1. - braceD2)) * .39 / (.073 + braceD2);
    door.y *= .74;
    float spill = pow2(saturate(1. - dot(door, door) * .85));
    outgoingLight += vec3(.67, .82, 1.) * (diffuseColor.rgb + .009)
                   * (.72 * spill * saturate(faceN.z));
  }
`,js=`
  float skyward = dot(normal * mat3(viewMatrix), planet);
  float incidentPlanet = smoothstep(-.86, .59, skyward);
  reflectedLight.indirectDiffuse *= mix(.51, 1.02, incidentPlanet);
  vec3 ray = reflect(-geometryViewDir, normal);
  float horizon = min(1., 1. + dot(ray, nonPerturbedNormal));
  reflectedLight.indirectSpecular *= pow2(horizon) * mix(.60, 1.02, incidentPlanet);
`,Ms=`
  vec3 rayView = reflect(-geometryViewDir, normal);
  vec3 rayWorld = rayView * mat3(viewMatrix);
  float viewCos = saturate(dot(geometryViewDir, normal));
  float fresnel = .035 + .965 * pow4(1. - viewCos) * (1. - viewCos);
  float surfaceSpread = material.roughness * material.roughness;
  vec3 dxRay = dFdx(rayView), dyRay = dFdy(rayView);
  float footprint = max(dot(dxRay, dxRay), dot(dyRay, dyRay));
  float gloss = 1. - smoothstep(.18, .79, material.roughness);
  #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_PMREM)
    // The thin outer varnish stays smoother than chipped base paint. It
    // resolves narrow reflections on the near hull that would otherwise
    // disappear into the roughness mip used for the underlying material.
    float varnish = gloss * (1. - smoothstep(25., 70., vViewPosition.z)) * mix(.23, .79, material.metalness);
    if (varnish > .01) {
      vec3 reflection = getIBLRadiance(geometryViewDir, normal, .084 + .17 * surfaceSpread);
      float filmWeight = (.038 + .38 * fresnel) * varnish;
      outgoingLight = mix(outgoingLight, reflection, filmWeight);
    }
  #endif
  #if NUM_DIR_LIGHTS > 0
    float incidence = saturate(dot(normal, directLight.direction));
    float offset = 1. - saturate(dot(rayView, directLight.direction));
    float width = .00073 + .0068 * surfaceSpread;
    float spread = width + .16 * footprint;
    float peak = exp(-offset / spread) * width / spread;
    float polished = mix(.19, 1., material.metalness);
    outgoingLight += directLight.color * incidence * peak * polished *
                     gloss * (.48 + 1.7 * fresnel);
  #endif

  // The finest blue line on the limb is narrower than one cell of the
  // prefiltered environment. Integrate its footprint on polished edges.
  float center = dot(planet, rayWorld);
  float height = center - capCos;
  float limbWidth = .006 + .12 * surfaceSpread + .38 * fwidth(height);
  float limb = exp(-abs(height) / limbWidth) * .018 / limbWidth;
  vec3 tangentNormal = normalize(rayWorld * capCos - planet);
  float day = smoothstep(-.28, .22, dot(tangentNormal, orbitSun));
  outgoingLight += vec3(.32, .82, 1.65) * day * fresnel * gloss * limb;
`,Ns=`
  float transmitted = sqrt(.55 + .45 * viewCos * viewCos);
  vec3 tint = .5 + .5 * cos(vec3(11.13, 12.95, 14.74) * transmitted);
  vec3 cool = vec3(.006, .012, .017) + tint * vec3(.026, .057, .045);
  vec3 warm = vec3(.016, .006, .006) + tint * vec3(.057, .029, .028);
  vec3 film = mix(cool, warm, copper);
  outgoingLight += film * (.13 + .58 * (1. - viewCos)) * (.34 + .66 * day);

  // Reflect the planet cap in the curved glass. Integrate the narrow limb
  // over one reflected pixel so that the line survives a bank.
  float blur = clamp(1.12 * limbWidth, .012, .12);
  float visibleCap = smoothstep(-blur, blur, height);
  if (visibleCap > 0.) {
    float chord = sqrt(max(0., center * center - capCos * capCos));
    vec3 surface = normalize(rayWorld * (center - chord) - planet);
    float incidenceOnSea = dot(surface, orbitSun);
    float daylight = smoothstep(-.13, .11, incidenceOnSea);
    float lod = clamp(1.8 + log2(1. + 183. * sqrt(footprint)), 2., 8.);
    float cloud = textureLod(weather, weatherUV(surface), lod).r;
    float bank = smoothstep(.08, .73, cloud);
    vec3 water = vec3(.015, .056, .177);
    vec3 clouds = vec3(.63, .77, .95);
    vec3 ocean = mix(water, clouds, bank);
    vec3 night = vec3(.012, .036, .083) * (.8 + .6 * bank);
    vec3 atmosphere = vec3(.038, .12, .225) * exp(-5. * max(0., height));
    vec3 earthshine = mix(night, ocean, daylight) + atmosphere * (.58 + .42 * day);
    outgoingLight += earthshine * (.062 + .74 * fresnel) * visibleCap;
  }
  outgoingLight += vec3(.018, .056, .086) * (1. - .6 * day) * limb * (.39 + .61 * fresnel);

  // The laminate also scatters light from the rest of the planet.
  // Integrate the visible part of its disk over the pane's hemisphere.
  // Where it crosses the tangent plane, the projected boundary has
  // a circular arc along the horizon and an elliptical arc along the limb.
  vec3 paneNormal = normal * mat3(viewMatrix);
  float facing = dot(paneNormal, planet);
  float disk = 1. - capCos * capCos;
  float extent = sqrt(disk);
  if (facing > -extent) {
    float area = disk * facing;
    if (facing < extent) {
      float crossing = sqrt(max(0., disk - facing * facing));
      float ratio = capCos * inversesqrt(1. - facing * facing);
      float arc = acos(min(1., ratio));
      float tilt = acos(clamp(-facing * ratio / extent, -1., 1.));
      area = max(0., (arc + area * tilt - capCos * crossing) * RECIPROCAL_PI);
    }
    float sunlight = dot(paneNormal, orbitSun);
    float coatingWeight = .55 + .45 * sqrt(1. - viewCos);
    vec3 neutral = mix(vec3(.072, .186, .264), vec3(.174, .128, .099), copper);
    vec3 glassColor = neutral * (.82 + .36 * tint);
    float fraction = area / (.87 + 1.83 * area);
    outgoingLight += glassColor * fraction * coatingWeight * (.41 + .31 * smoothstep(-1., .55, sunlight));
  }
`;function Ps(e,t,n,r,i,a,o,s){e.customProgramCacheKey=()=>r?`belt-canopy`:`belt-hull`,e.onBeforeCompile=e=>{e.uniforms.planet={value:Zn},e.uniforms.orbitSun={value:q},e.uniforms.capCos={value:Qn},e.uniforms.outlets=i.sources,e.uniforms.flux=i.flux;let c=`uniform vec3 planet, orbitSun;
uniform float capCos;
`;if(r)e.uniforms.copper={value:n},e.uniforms.weather={value:t.weather},e.uniforms.time=t.time,c+=`uniform float copper, time;
uniform sampler2D weather;
`+Vn;else{e.uniforms.scars={value:a},e.uniforms.rack={value:o},e.uniforms.lockLight={value:s??[0,0,0]};let t=`varying vec3 plate, faceN;
`;c+=t+`uniform vec4 rack; uniform vec3 lockLight; uniform sampler2D scars;
`,e.vertexShader=t+e.vertexShader.replace(`#include <begin_vertex>`,`#include <begin_vertex>
 plate = position; faceN = normal;`)}e.fragmentShader=c+e.fragmentShader.replace(`#include <lights_physical_pars_fragment>`,`#include <lights_physical_pars_fragment>
`+Ts).replace(`#include <lights_physical_fragment>`,(r?``:ks)+`
#include <lights_physical_fragment>`).replace(`#include <aomap_fragment>`,`#include <aomap_fragment>
`+(r?``:js)).replace(`#include <opaque_fragment>`,Ms+(r?Ns:As)+Es+`
#include <opaque_fragment>`)}}var Fs=[[3.765,.02,3.3],[3.175,.02,3.3],[4.105,.02,3.8],[4.365,.02,4.3],[4.015,-.423,3.3],[3.405,-.52,3.3],[3.855,-.396,3.8],[4.705,-.269,4.3]],Is=new o().setFromAxisAngle(new I(0,1,0),-Math.PI/2),Ls=new o().setFromAxisAngle(new I(0,1,0),Math.PI/2),Rs=new o().setFromAxisAngle(new I(0,1,0),-.73*Math.PI),zs=new o().setFromAxisAngle(new I(0,1,0),.73*Math.PI),Bs=new o().setFromAxisAngle(new I(1,0,0),-Math.PI/2),Vs=new o().setFromAxisAngle(new I(1,0,0),Math.PI/2),Hs=class{power=0;flash=0;side=0;vertical=0;roll=0;brake=0;time=-1/0;seed=-1;ship=-1;deaths=0;bot=!1;reset(){this.time=-1/0,this.flash=this.power=this.side=this.vertical=this.roll=this.brake=0}update(e,t,n){let{drive:r,lateral:i,vertical:a,ship:o,boost:s,deaths:c,bot:l}=e,u=n-this.time,d=t!==this.seed||c!==this.deaths||this.ship!==o||l!==this.bot||u<0||u>.25,f=d?1:1-Math.exp(-24*u),p=s?1.8:Math.max(0,r),m=this.power,h=d||p<m?f:1-Math.exp(-13*u);this.power=N.lerp(m,p,h),this.flash=d?0:Math.min(1,this.flash*Math.exp(-10*u)+1.8*Math.max(0,this.power-m));let g=e.spin,_=z[o].turn;this.side=N.lerp(this.side,N.clamp(-i-g.y/_,-1,1),f),this.vertical=N.lerp(this.vertical,N.clamp(-a+g.x/_,-1,1),f),this.roll=N.lerp(this.roll,g.z/_,f),this.brake=N.lerp(this.brake,Math.max(0,-r),f),this.seed=t,this.ship=o,this.deaths=c,this.bot=l,this.time=n}},Us=`
varying vec3 entry;
flat varying vec3 eye;
flat varying vec3 params;
flat varying vec3 extent;
flat varying int count;
void main() {
  entry = position;
  params = instanceColor;
  float throttle = min(params.y, 1.);
  float boost = max(0., params.y - 1.);
  bool gas = params.x < 0.;
  float width = gas ? 1.36 : .96 + .04 * throttle;
  float reach = gas ? .19 + .52 * throttle : .025 + .65 * throttle + .48 * boost;
  extent = vec3(width, width, reach);
  eye = (inverse(instanceMatrix) * vec4(cameraPosition, 1.)).xyz / extent;
  count = int(mix(gas ? 14. : 30., 9., smoothstep(60., 133., length(eye * extent))));
  gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position * extent, 1.);
}`,Ws=`
uniform float clock;
uniform highp sampler3D grain;
varying vec3 entry;
flat varying vec3 eye;
flat varying vec3 params;
flat varying vec3 extent;
flat varying int count;
void main() {
  vec3 ray = normalize(entry - eye);
  vec3 local = entry - vec3(0.,0.,8.);
  vec3 along = (vec3(2.,2.,8.) - sign(ray) * local) / max(abs(ray), vec3(.00001));
  float exitDistance = min(along.x, min(along.y, along.z));
  float power = params.y;
  float throttle = min(power,1.);
  float boost = max(power - 1., 0.);
  vec3 seed = vec3(params.z * vec2(.37,.95), params.z * .77);
  bool gas = params.x < 0.;
  float flash = max(0., params.x);
  float flow = clock * (gas ? 18. : 14. + 2. * sin(seed.y));
  vec3 energy = vec3(0.);
  float transmittance = 1.;
  float stride = exitDistance / float(count);
  float segment = stride * length(ray * extent);
  // Stagger the ray samples across pixels so the sampling planes do not
  // appear as long parallel bars in a foreshortened boost plume.
  float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056,.00583715))));
  vec3 p = entry + ray * ((.16 + .68 * jitter) * stride);
  // A valve opens in short bursts at partial duty. Travel time separates
  // successive packets of cold gas as they move away from the hull.
  float duty = .18 + .78 * throttle;
  for (int i = 0; i < count; ++i) {
    float z = p.z;
    vec2 q = p.xy;
    float advected = z - flow;
    float eddy = textureLod(grain, seed + vec3(q * 1.24, advected * .59) / 32., 0.).r - .5;
    q += (.013 + .031 * z) * vec2(eddy, sin(advected * .51 + seed.x) * .34);
    float roll = .61 * sin(advected * .59 + seed.z) * (1. - exp(-.28 * z));
    q = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * q;
    q.y += eddy * sin(advected * .78 + seed.z) * .057 * z;
    float width = gas ? .31 + .134 * z : .62 + .034 * z;
    vec2 polar = q / width;
    float r2 = dot(polar, polar);
    float noise = textureLod(grain, seed + vec3(5.2 * polar, .31 * advected) / 32., 0.).r - .5;
    vec3 density;
    if (gas) {
      float cycle = fract(clock * 5.2 + params.z - z * .102);
      float packet = smoothstep(0., .09, cycle) * (1. - smoothstep(duty - .09, duty, cycle));
      float vapor = exp(-1.6 * r2 - .19 * z) * (.28 + 1.55 * packet)
                  * smoothstep(-.64, .4, noise + eddy);
      density = vec3(3.2 * exp(-2.2 * r2 - 1.35 * z), vapor, .13 * vapor) * throttle;
    } else {
      // Strands diverge with distance. Rapid small-scale variations at the
      // lip give way to a broader, optically thin blue envelope.
      float filaments = textureLod(grain, seed + vec3(7.5 * polar + 1.27 * eddy, .49 * advected) / 32., 0.).r - .5;
      float plume = smoothstep(-.17, .27, noise + .44 * eddy + .88 * filaments);
      // The shear layer starts inside the aperture. Flow and phase
      // vary with the engine, keeping adjacent plumes independent.
      float shear = textureLod(grain, seed + vec3(3.1 * polar, .91 * advected) / 32., 0.).r - .5;
      float edge = r2 + .61 * noise + .29 * filaments + .38 * shear;
      float nucleus = (1. - smoothstep(.08, .74, edge)) * exp(-z * (1.95 + .75 * shear));
      float stream = exp(-2.86 * r2 - z * (.394 - .048 * boost + .29 * eddy + .09 * noise));
      float sheath = exp(-1.38 * r2 - (.235 + .126 * noise) * z);
      float cool = smoothstep(.1, 2.27, z + .78 * shear);
      density = vec3(3.2 * nucleus + stream * (1. - cool) * (.22 + 1.95 * plume * plume),
                     stream * (.21 + 1.47 * plume * plume) * (.38 + cool),
                     sheath * (.09 + 1.26 * plume * plume));
      density *= (.006 + .78 * throttle + .34 * boost + .72 * flash);
    }
    density *= (1. - smoothstep(9., 16., z)) * (1. - smoothstep(1.4, 1.96, length(p.xy)));
    float total = dot(density, vec3(1.,.72,.24));
    float attenuation = exp(-segment * total);
    energy += transmittance * (1. - attenuation) * density / max(.0001,total);
    transmittance *= attenuation;
    p += ray * stride;
  }
  vec3 emitted = gas
    ? vec3(1.9, 2.2, 2.6) * energy.x + vec3(.32, .42, .53) * energy.y
    : vec3(3.35, 5.2, 7.4) * energy.x + vec3(.103,.461,1.47) * energy.y
      + vec3(.022,.082,.47) * energy.z;
  gl_FragColor = vec4(emitted, 1. - transmittance);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // The framebuffer already contains the exposed hull and nozzle cavity.
  // Limit their contribution under the bright emissive core without
  // darkening the scene through the optically thin edge.
  gl_FragColor.a = max(gl_FragColor.a, .85 * max(gl_FragColor.r,max(gl_FragColor.g,gl_FragColor.b)));
}`,Gs={vertexShader:`
    attribute vec4 iCenter, iVector, iTint;
    varying vec2 uvLens;
    varying float brightness;
    void main() {
      vec3 axis = iVector.xyz;
      float radius = iTint.w;
      vec3 origin = iCenter.xyz + axis * radius * .28;
      float facing = dot(axis, normalize(cameraPosition - origin));
      brightness = iCenter.w * smoothstep(.04, .9, facing);
      vec4 view = viewMatrix * vec4(origin, 1.);
      uvLens = position.xy * vec2(6., 3.8);
      view.xy += uvLens * radius;
      gl_Position = projectionMatrix * view;
    }`,fragmentShader:`
    varying vec2 uvLens;
    varying float brightness;
    void main() {
      float r = length(uvLens);
      float glow = exp(-1.21 * r) + .42 * exp(-2.9 * r * r);
      float streak = exp(-abs(uvLens.y) * 19. - .54 * abs(uvLens.x));
      vec3 tint = vec3(.19, .45, .87) * glow + vec3(.058, .156, .29) * streak;
      gl_FragColor = vec4(tint, brightness * (1. - smoothstep(4., 6., r)));
    }`},Ks=class{scene;halo;axis=new I;time={value:0};grain=Ka(U(572));volume=new s(new se(4,4,16).translate(0,0,8),new b({vertexShader:Us,fragmentShader:Ws,uniforms:{clock:this.time,grain:{value:this.grain}},premultipliedAlpha:!0,transparent:!0,depthWrite:!1}),360);p=new I;matrix=new oe;scale=new I;params=new ue;heading=new o;constructor(e){this.scene=e,this.volume.name=`Ion exhaust`,this.volume.frustumCulled=!1,this.volume.renderOrder=50,this.volume.instanceMatrix.setUsage(i),this.volume.count=0,this.volume.setColorAt(0,this.params),this.volume.instanceColor.setUsage(i),e.add(this.volume),this.halo=new qa(e,{},{name:`Drive scatter`,order:51,capacity:160,shader:Gs})}begin(e){this.volume.count=0,this.halo.clear(),this.time.value+=e}add(e,t,n,r,i,a,o=0){let{id:s}=z[r];this.axis.set(0,0,1).applyQuaternion(n);let c=s===`bastion`?.82:1;for(let r=0;r<e.length;++r){let{center:s,radius:l}=e[r];this.p.copy(s).applyQuaternion(n).add(t),this.write(l*c,n,o,i,a*7.59+r*.21),i>.02&&this.halo.add(this.p,.46*i+.83*o,this.axis,0,[0,0,0],l*c)}}steer(e,t,n,{side:r,vertical:i,roll:a,brake:o}){let[s,c,l]=Fs[e.ship];Math.abs(r)>=.12&&(this.p.set(r<0?-s:s,c,l).applyQuaternion(n).add(t),this.heading.copy(n).multiply(r<0?Is:Ls),this.write(.27,this.heading,-1,Math.abs(r),.7));for(let e=-1;e<=1;e+=2){let r=N.clamp(i-e*a,-1,1);Math.abs(r)<.12||(this.heading.copy(n).multiply(r<0?Vs:Bs),this.p.set(e*s,c,l).applyQuaternion(n).add(t),this.write(.25,this.heading,-1,Math.abs(r),e*.38))}if(o>.08)for(let e=-1;e<=1;e+=2)this.p.set(e*s,c,l).applyQuaternion(n).add(t),this.heading.copy(n).multiply(e<0?Rs:zs),this.write(.27,this.heading,-1,1.3*o,e*.21)}write(e,t,n,r,i){this.matrix.compose(this.p,t,this.scale.setScalar(e)),this.params.setRGB(n,r,i),this.volume.setMatrixAt(this.volume.count,this.matrix),this.volume.setColorAt(this.volume.count++,this.params)}finish(){this.halo.commit(),this.volume.count&&(this.volume.instanceMatrix.needsUpdate=!0,this.volume.instanceColor.needsUpdate=!0)}dispose(){this.halo.dispose(),this.grain.dispose(),this.scene.remove(this.volume),this.volume.geometry.dispose(),this.volume.material.dispose(),this.volume.dispose()}};function qs(e){let t=e.root.clone(),n=[];return t.traverse(t=>{if(!(t instanceof P)||!(t.material instanceof j))return;let r=t.material.name,i=/ (flux|jet)$/i.test(r);if(!i&&!/ (drive|aperture)$/i.test(r))return;let a=t.material=t.material.clone();i?Ds(a,e.nozzles):(a.color.multiplyScalar(.125),a.emissiveIntensity*=.044),n.push({material:a,full:a.emissiveIntensity,idle:i?.061:.023})}),{id:e.id,group:t,emitters:n,dispose(){t.removeFromParent();for(let{material:e}of n)e.dispose()}}}function Js(e){for(let{mesh:t}of e.batches)t.removeFromParent(),t.dispose();let t=new Set;e.root.traverse(e=>{if(e instanceof P){e.geometry.dispose();for(let n of Array.isArray(e.material)?e.material:[e.material]){for(let e of Object.values(n))e instanceof ee&&t.add(e);n.dispose()}}});for(let e of t)e.dispose(),typeof ImageBitmap<`u`&&e.image instanceof ImageBitmap&&e.image.close()}var Ys=new I(0,0,1),Xs=new I(1,1,1);function Zs(){let{connection:e}=navigator;return!e?.saveData&&(!e?.effectiveType||e.effectiveType===`4g`)}var Qs=class{scene;renderer;camera;sky;loader=new we().setMeshoptDecoder(Ce);high=[];low=[];loads=new Map;streamed=new Map;sources=new Map;detailed=new Uint8Array(40);copies=new Map;frustum=new y;sphere=new S(new I,12);matrix=new oe;instance=new oe;rot=new o;bank=new o;engines;driveLight=new ws;wear=Os();thrust=Array.from({length:40},()=>new Hs);glint;previewDelay=1;disposed=!1;constructor(e,t,n,r){this.scene=e,this.renderer=t,this.camera=n,this.sky=r,this.engines=new Ks(e),this.glint=new rs(e)}async decode(e,t,n){let{scene:r}=await this.loader.loadAsync(t),a={id:e,root:r,nozzles:[],glass:[],batches:[],hull:[],span:0},o=new Set;if(this.disposed)return Js(a);r.updateMatrixWorld(!0);let c=r.getObjectByName(`RACK_LIGHT`),l=c?[...c.position.toArray(),c.userData.pitch]:[0,0,0,0];if(r.traverse(t=>{if(t.name.startsWith(`NOZZLE_`)&&a.nozzles.push({center:t.getWorldPosition(new I),radius:t.userData.radius}),!(t instanceof P))return;if(n){let e=new s(t.geometry,t.material,20);e.frustumCulled=!1,e.instanceMatrix.setUsage(i),e.count=0,e.visible=!1,a.batches.push({mesh:e,local:t.matrixWorld.clone()}),this.scene.add(e);return}t.castShadow=t.receiveShadow=!0;for(let n of Array.isArray(t.material)?t.material:[t.material]){let r=/visor|canopy/i.test(n.name);if(r){n.roughness=.115,n.metalness=.67;let{position:e,normal:r}=t.geometry.attributes;for(let n=0;n<e.count;++n)a.glass.push({position:new I().fromBufferAttribute(e,n).applyMatrix4(t.matrixWorld),normal:new I().fromBufferAttribute(r,n).transformDirection(t.matrixWorld)})}n instanceof j&&(r||!n.emissive.getHex())&&Ps(n,this.sky,z[e].team,r,this.driveLight,this.wear,l,c?.userData.lockLight);for(let e of[n.map,n.normalMap,n.roughnessMap,n.metalnessMap]){if(!e||o.has(e))continue;let t=e.name&&this.sources.get(e.name);if(t&&t!==e.source){let n=e.image;e.source=t,n!==t.data&&typeof ImageBitmap<`u`&&n instanceof ImageBitmap&&n.close()}else e.name&&this.sources.set(e.name,e.source);e.anisotropy=4,o.add(e)}}let r=t.geometry.attributes.position,u=Math.ceil(r.count/1e3);for(let e=0;e<r.count;e+=u){let n=new I().fromBufferAttribute(r,e).applyMatrix4(t.matrixWorld);a.span=Math.max(a.span,2*Math.abs(n.x)),a.hull.push(n)}}),n)this.low[e]=a;else{if(this.streamed.has(e)){let{renderer:e}=this;if(e.extensions.has(`KHR_parallel_shader_compile`)?await e.compileAsync(r,this.camera,this.scene):e.compile(r,this.camera,this.scene),this.disposed)return Js(a);for(let t of o)e.initTexture(t)}this.high[e]=a}}load(e,t=!1){let n=`/beltbreakers/fleet/${z[e].id}${t?`-lod`:``}.glb`,r=this.loads.get(n);return r||(r=this.decode(e,n,t).catch(e=>{throw this.loads.delete(n),e}),this.loads.set(n,r)),r}stream(e){if(this.high[e])return;let t=this.streamed.get(e);return t||(t=this.load(e).catch(e=>console.warn(`Optional hull unavailable`,e)),this.streamed.set(e,t)),t}async prepareBattle(e,t){this.previewDelay=0;let n=Promise.all(z.map(async(e,t)=>(await this.load(t,!0),this.low[t]?.batches[0]?.mesh.geometry)));if(!t||!Zs())return n;let r=Promise.all(z.map((t,n)=>n===e?void 0:this.stream(n))),i=await n,a=0;return await Promise.race([r,new Promise(e=>{a=window.setTimeout(e,350)})]),window.clearTimeout(a),i}model(e){return this.high[e]}begin(e){this.driveLight.clear(),this.engines.begin(e),this.glint.hide();for(let e of this.copies.values())e.group.visible=!1;for(let e of this.low)if(e)for(let{mesh:t}of e.batches)t.visible=!1,t.count=0}place(e,t,n,r,i,a=0){if(e.batches.length){this.matrix.compose(n,r,Xs);for(let{mesh:t,local:n}of e.batches)t.setMatrixAt(t.count++,this.instance.multiplyMatrices(this.matrix,n)),t.visible=!0}else{let a=this.copies.get(t);a&&a.id===e.id||(a?.dispose(),a=qs(e),this.copies.set(t,a),this.scene.add(a.group)),a.group.visible=!0,a.group.position.copy(n),a.group.quaternion.copy(r);for(let{material:e,full:t,idle:n}of a.emitters)e.emissiveIntensity=t*(n+(1-n)*Math.min(i,1))}this.engines.add(e.nozzles,n,r,e.id,i,t,a)}menu(e,t,n,r,i,a=!1){this.begin(r);let o=this.high[e];if(o){if(i&&this.previewDelay>0&&(this.previewDelay-=r,this.previewDelay<=0&&Zs())){let t=z.findIndex(t=>t.role===`Vanguard`&&t.team!==z[e].team);t>=0&&this.stream(t)}this.place(o,-1,t,n,a?0:.94),a||this.driveLight.update(o.nozzles,t,n,.94,z[e].team,this.camera),this.glint.update(o.glass,t,n,this.camera,!0)}this.engines.finish()}resetFlight(){for(let e of this.thrust)e.reset();this.detailed.fill(0)}play(e,t){let{state:n,localId:r,dt:i,settings:a}=e,{camera:o}=this;this.begin(i);let s=Math.min(this.renderer.domElement.height,1440);this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(o.projectionMatrix,o.matrixWorldInverse));for(let e of n.pilots){let i=e.id===r,c=this.thrust[e.id];if(e.respawn>0){c.reset();continue}let l=this.sphere.center.copy(e.pos);if(!i&&!this.frustum.intersectsSphere(this.sphere))continue;let u=un(o,s,l,z[e.ship].length),d=a.quality!==`low`,f=i||d&&u>(this.detailed[e.id]?58:76);this.detailed[e.id]=Number(f),(i||d&&u>50)&&this.stream(e.ship);let p=f&&this.high[e.ship]||this.low[e.ship]||this.high[e.ship];if(!p)continue;this.rot.copy(e.rot).multiply(this.bank.setFromAxisAngle(Ys,e.bank)),c.update(e,n.seed,n.time);let m=a.reducedMotion?0:c.flash;i&&this.driveLight.update(p.nozzles,l,this.rot,c.power,e.team,o,m),i&&a.cockpit||(this.place(p,e.id,l,this.rot,c.power,m),f&&!a.reducedMotion&&this.engines.steer(e,l,this.rot,c),i&&this.glint.update(p.glass,l,this.rot,o,!1,t))}for(let e of this.low)if(e)for(let{mesh:t}of e.batches)t.count&&(t.instanceMatrix.needsUpdate=!0);this.engines.finish()}dispose(){this.disposed=!0;for(let e of this.copies.values())e.dispose();this.copies.clear();for(let e of[...this.low,...this.high])e&&Js(e);this.sources.clear(),this.engines.dispose(),this.glint.dispose(),this.wear.dispose()}},$s=[`hero`,`wide`,`ground`,`away`,`motion`,`approach`,`duel`,`rival`],ec=1/60,tc=new I(0,1,0),nc=new I,rc=new I,ic=new oe,ac=new o,oc=class{load;reset;name=`hero`;ship=0;scale=1;flight;carry=0;revision=0;constructor(e,t,n){this.load=t,this.reset=n,window.__worldTaste={cameras:$s,ready:this.setCamera($s.includes(e)?e:`hero`),setCamera:e=>this.setCamera(e),setTimeScale:e=>{Number.isFinite(e)&&(this.scale=Math.max(0,Math.min(1,e)))}}}async setCamera(e){if(!$s.includes(e))return;let t=++this.revision,n=e===`away`||e===`rival`?4:0;if(await this.load(n),t===this.revision){if(this.name=e,this.ship=n,this.reset(),this.flight=void 0,this.carry=0,e!==`hero`&&e!==`rival`){let t=new ta(876),r=t.join({ship:n,name:`Beltbreakers`}),i=Qi(t.state.pilots[r]);this.flight={sim:t,id:r,input:i},e===`motion`&&this.advance(93*ec),e===`duel`&&this.advance(134*ec)}await new Promise(e=>requestAnimationFrame(()=>requestAnimationFrame(()=>e())))}}advance(e){let{sim:t,id:n,input:r}=this.flight,i=[];this.carry+=e;let a=Math.floor((this.carry+1e-8)/ec);this.carry-=a*ec;for(let e=0;e<a;++e){let{pilots:e,time:a}=t.state,o=e[n],s=o.mined>0;if(r.forward=s?1:.25,r.fire=+!s,r.boost=s&&a<2.8,this.name===`duel`&&a>2.35){let t=e[23];r.boost=!1,r.strafe=r.lift=0,!t.respawn&&!o.kills&&(nc.copy(o.pos),rc.copy(t.pos),r.rot=ac.setFromRotationMatrix(ic.lookAt(nc,rc,tc)),r.forward=Math.min(1,Math.max(0,(nc.distanceTo(rc)-36)/95)),r.strafe=-.44,r.lift=.12,r.fire=2)}t.input(n,r),i.push(...t.step(ec))}return i}frame(e,t){if(!this.flight)return;let{sim:n,id:r}=this.flight;return{localId:r,state:n.state,events:this.advance(e),dt:e,settings:{...t,cockpit:this.name===`ground`},paused:!1}}dispose(){this.revision++,delete window.__worldTaste}},sc=new I(1,0,0),cc=new I(0,1,0),lc=new I(0,0,1),uc=new I(0,0,-1),dc=new I(.5205,.42958,-.73793).normalize(),fc=new I().crossVectors(cc,dc).normalize(),pc=new I().crossVectors(dc,fc),mc=new o().setFromRotationMatrix(new oe().makeBasis(fc,pc,dc)),hc=new o().setFromAxisAngle(sc,.34).multiply(new o().setFromAxisAngle(cc,Math.PI-.68)),gc=class{position=new I;rotation=new o;v=new I;q=new o;mouse=new pe;cursor=new pe;keys=new Set;controller=new AbortController;hangar=!1;pointer=-1;yaw=0;pitch=0;spin=0;idle=0;time=0;constructor(e){let{signal:t}=this.controller,n=new pe;window.addEventListener(`pointermove`,e=>{if(e.pointerType===`mouse`&&this.mouse.set(2*e.clientX/innerWidth-1,2*e.clientY/innerHeight-1),!this.hangar||this.pointer!==e.pointerId)return;let t=(e.clientX-n.x)*7/innerWidth;this.yaw+=t,this.spin=N.clamp(t*18,-2,2),this.pitch=N.clamp(this.pitch+(e.clientY-n.y)*4/innerHeight,-1.35,1.35),n.set(e.clientX,e.clientY),this.idle=0},{signal:t}),e.addEventListener(`pointerdown`,t=>{this.hangar&&t.button===0&&t.isPrimary&&!document.querySelector(`dialog[open]`)&&(this.pointer=t.pointerId,e.setPointerCapture(t.pointerId),n.set(t.clientX,t.clientY),this.spin=this.idle=0)},{signal:t}),e.addEventListener(`lostpointercapture`,()=>{this.pointer=-1},{signal:t}),window.addEventListener(`keydown`,e=>{this.hangar&&(e.code===`KeyA`||e.code===`KeyD`)&&!document.querySelector(`dialog[open]`)&&this.keys.add(e.code)},{signal:t}),window.addEventListener(`keyup`,e=>this.keys.delete(e.code),{signal:t}),window.addEventListener(`blur`,()=>this.keys.clear(),{signal:t})}leave(){this.hangar=!1,this.keys.clear(),this.pointer=-1,this.idle=this.spin=this.pitch=this.yaw=0}approach(e,t,n){let r=new ta(n?876:877),{state:i}=r,a=i.pilots[r.join({name:`Hangar`,ship:e})];if(n)i.pilots=[a],a.id=0,i.rocks=[],a.target=-1;else{let t=new Set([e]),n=uc.clone().applyQuaternion(a.rot).multiplyScalar(24).add(a.pos);for(let e of i.pilots)t.has(e.ship)||(t.add(e.ship),e.pos=n.clone())}return{state:i,localId:a.id,events:[],dt:0,settings:{...t,cockpit:n},paused:!1}}update(e,t,n,r,i){this.hangar&&!i&&this.leave(),this.hangar=i;let a=+!r.reducedMotion;this.time+=n*a,this.cursor.lerp(this.mouse,1-Math.exp(-4*n));let o=Number(this.keys.has(`KeyD`))-Number(this.keys.has(`KeyA`));i&&this.pointer===-1&&(this.idle=o?0:this.idle+n,this.yaw+=n*(o*2.1+(this.idle>2.5?.17*a:0)+this.spin*a)),this.spin*=Math.exp(-4*n);let s=e.aspect<=(i?1.2:1),c=s?.055:i?.365:.338,l=s?.945:i?.936:.956,u=s?.11:i?.202:.091,d=s?.435:i?.754:.815,f=1/e.projectionMatrix.elements[0],p=1/e.projectionMatrix.elements[5],m=i?0:a,h=this.yaw+.047*Math.sin(.24*this.time)+.058*this.cursor.x*m,g=i?0:.32+.033*Math.sin(.44*this.time)+.034*this.cursor.y*m;this.v.set((c+l-1)*f,(1-u-d)*p,-1).normalize(),this.rotation.setFromUnitVectors(uc,this.v).multiply(this.q.setFromAxisAngle(sc,this.pitch)).multiply(i?hc:mc).multiply(this.q.setFromAxisAngle(lc,g)).multiply(this.q.setFromAxisAngle(cc,h));let _=(2*c-1)*f,v=(2*l-1)*f,y=(1-2*d)*p,b=(1-2*u)*p,x=1/0,S=1/0,C=-1/0,w=-1/0;for(let e of t){let t=this.v.copy(e).applyQuaternion(this.rotation);x=Math.min(x,t.x+t.z*_),C=Math.max(C,t.x+t.z*v),S=Math.min(S,t.y+t.z*y),w=Math.max(w,t.y+t.z*b)}let T=Math.max((C-x)/(v-_),(w-S)/(b-y),10),E=Math.sin(.72*this.time)*.006;if(this.position.set(((_+v)*T-x-C)/2,((y+b)*T-w-S)/2+E*T,-T),!i&&!s){let e=0;for(let n of t){let t=this.v.copy(n).applyQuaternion(this.rotation).add(this.position),r=.5+t.y/(2*t.z*p),i=.51-.17*N.smoothstep(r,.35,.5),a=.5-t.x/(2*t.z*f);e=Math.max(e,-t.z*(i-a)/(l-i))}this.position.x+=e*v,this.position.z-=e}}dispose(){this.controller.abort()}},_c=class{ready;camera=new v(56,1,.6,15e3);renderer;scene=new _;ships;hulls=[];sky=new nr(this.scene);rocks=new Ua(this.scene);effects=new Xo(this.scene,this.rocks.surfaceMaps);stations=new oi(this.scene);cabin={ship:-1,view:new yr,ready:!1};spare;optics=new ys;resolution=new Cs;chase=new dn;hangar;stage;lights;shots;loaded=!1;warmed=!1;inFlight=!1;resetPending=!1;menuSettings;preview;requested=-1;width=0;height=0;disposed=!1;constructor(e,t=0){let n=this.renderer=new Se({canvas:e,antialias:!0,powerPreference:`high-performance`});n.outputColorSpace=ie,n.toneMapping=4,n.toneMappingExposure=1,n.setClearColor(198414),n.autoClear=!1,this.lights=new ds(this.scene,n,this.rocks.surfaceMaps.terrain),this.ships=new Qs(this.scene,n,this.camera,this.sky),this.stage=new gc(e),this.stations.update(0,!1),this.ready=Promise.all([this.requestPreview(t),this.rocks.ready,this.sky.ready]).then(()=>{this.loaded=!0,this.ships.model(t)&&(e.dataset.preview=`ready`)});let r=new URLSearchParams(location.search);(r.get(`hud`)===`0`||r.has(`cam`))&&(this.shots=new oc(r.get(`cam`)||`hero`,e=>this.load(e),()=>this.resetFlight()))}cabinFor(e,t){if(this.cabin.ship===e)return this.cabin;let n=this.spare;if(n?.ship===e)return t&&(this.spare=this.cabin,this.cabin=n),n;let r=this.preview&&this.requested===this.cabin.ship,i={ship:e,view:(t&&!r?this.cabin:n)?.view??new yr,ready:!1};return t?(r&&(this.spare=this.cabin),this.cabin=i):this.spare=i,i}async loadCabin(e){await e.view.load(e.ship),e.ready=!0}hasCockpit(e){return this.cabin.ship===e&&this.cabin.ready}async preload(e){let t=this.ships.load(e),n=this.preview&&this.requested!==e&&this.requested===this.spare?.ship;await Promise.all([t,!n&&this.loadCabin(this.cabinFor(e,!1))])}async requestPreview(e,t){this.requested=e,this.preview=t;let n=this.renderer.domElement.dataset;n.preview=!t&&this.ships.model(e)?`ready`:`loading`;try{t?await this.loadCabin(this.cabinFor(e,!1)):await this.ships.load(e),this.loaded&&this.requested===e&&this.preview===t&&(n.preview=`ready`)}catch(r){this.requested===e&&this.preview===t&&(n.preview=`failed`),console.warn(`Ship preview unavailable`,r)}}async load(e){let t=this.cabinFor(e,!0),n=this.hulls.length?[]:this.ships.prepareBattle(e,this.menuSettings?.quality!==`low`),[r]=await Promise.all([n,this.ready,this.ships.load(e),this.loadCabin(t)]);if(this.disposed||t!==this.cabin||(r.forEach((e,t)=>{if(!e||this.hulls[t])return;this.effects.prepareHull(t,e);let n=new rr;n.add(e),this.hulls[t]=n}),await Promise.all([this.renderer.extensions.has(`KHR_parallel_shader_compile`)?this.renderer.compileAsync(this.scene,this.camera):this.renderer.compile(this.scene,this.camera),t.view.prepare(this.renderer,this.scene.environment)]),this.disposed||t!==this.cabin))return;let i=this.menuSettings;if(!this.warmed&&!this.inFlight&&i&&this.requested===e){let{renderer:n}=this,r=this.stage.approach(e,i,!1);r.state.rocks[0].pos=new I().copy(r.state.pilots[r.localId].pos).addScaledVector(q,120),n.setScissor(0,0,1,1),n.setScissorTest(!0);try{this.play(r),n.clearDepth(),t.view.aperture(this.camera,r),t.view.render(n,this.camera,r,this.scene.environment)}finally{n.setScissorTest(!1)}this.menu(e,0,i),this.warmed=!0}!this.preview&&e===this.requested&&(this.renderer.domElement.dataset.preview=`ready`)}begin(e,t=!1){let{renderer:n}=this,r=n.domElement,i=Math.max(1,r.clientWidth),a=Math.max(1,r.clientHeight);(i!==this.width||a!==this.height)&&this.resolution.reset();let o=this.resolution.ratio(i,a,window.devicePixelRatio,e.quality,t?performance.now():0);(i!==this.width||a!==this.height||o!==n.getPixelRatio())&&(this.width=i,this.height=a,n.setDrawingBufferSize(i,a,o),this.camera.aspect=i/a),n.clear()}menu(e,t,n,r=!1,i=!1){if(this.menuSettings=n,this.disposed||!this.loaded)return;if(this.shots){t*=this.shots.scale;let i=this.shots.frame(t,n);if(i)return this.play(i),i;e=this.shots.ship,r=!1}let a=r&&i;if((e!==this.requested||!!this.preview!==a)&&(a&&this.resetFlight(),this.requestPreview(e,a?this.stage.approach(e,n,!0):void 0)),this.preview){this.preview.dt=t,this.preview.state.time+=t,this.play(this.preview);return}this.inFlight&&(this.inFlight=!1,this.resolution.reset(),this.effects.reset(),this.stations.update(0,!1));let{camera:o,stage:s}=this;this.begin(n),o.position.set(0,0,0),o.quaternion.identity(),o.fov=56-5.5*N.smoothstep(o.aspect,1.3,1.62),o.updateProjectionMatrix(),o.updateMatrixWorld();let c=this.ships.model(e);c&&s.update(o,c.hull,t,n,r),this.lights.update(s.position,n.quality),this.ships.menu(e,s.position,s.rotation,t,!r&&!this.shots&&n.quality!==`low`,r),this.rocks.menu(o,t,n,r),this.sky.update(o,t,1,1,r),r&&(this.hangar??=new ts,this.hangar.render(this.renderer,o,!1)),this.renderer.render(this.scene,o),this.optics.render(this.renderer,n.quality)}resetFlight(){this.resetPending=!0}play(e){if(this.disposed||!this.loaded)return;this.preview&&this.preview!==e&&(this.preview=void 0,this.requested=-1,this.inFlight=!1);let t=this.inFlight&&this.resetPending;this.resetPending=!1,(!this.inFlight||t)&&(this.inFlight=!0,this.stage.leave(),this.chase.reset(),this.ships.resetFlight());let{renderer:n,camera:r}=this,{state:i,localId:a,dt:o,settings:s}=e,c=i.pilots[a],l=n.getScissorTest();this.begin(s,e!==this.preview&&!e.paused&&!l);let u=this.ships.model(c.ship);if(this.chase.update(r,e,u?.span??10,u?.nozzles),this.shots?.name===`wide`){let{x:e,y:t,z:n}=c.pos;r.position.set(e-24,t+9,n+29),r.lookAt(e+7,t+4,n-69),r.updateMatrixWorld()}if(e===this.preview){this.hangar??=new ts,this.hangar.render(n,r,!0);let t=this.spare?.ship===c.ship?this.spare:this.cabin;t.view.aperture(r,e),t.view.render(n,r,e,this.scene.environment,0),this.optics.render(n,s.quality);return}this.rocks.play(r,e,t);let d=Si(r,e,this.hulls,this.rocks.hidden);this.lights.update(c.pos,s.quality,i);let f=s.cockpit&&!c.respawn,p=this.cabin.view,m=f?p.aperture(r,e):1,h=f||c.respawn||s.reducedMotion?0:c.boost?1.8:Math.max(0,c.drive);this.sky.update(r,o,d,m,!1,h),this.stations.update(i.time,!0);let g=f||c.respawn?0:Si(r,e,this.hulls,void 0,c.pos);this.ships.play(e,g),this.effects.update(e,r,t),this.rocks.illuminate(r,this.ships.driveLight,this.effects.sources),l&&this.effects.warmup(),this.sky.occlude(n,r,this.effects,l),n.render(this.scene,r),f&&(n.clearDepth(),p.render(n,r,e,this.scene.environment,d,this.effects.impact)),l||this.optics.render(n,this.resolution.scatter?s.quality:`low`)}dispose(){this.disposed||(this.disposed=!0,this.shots?.dispose(),this.stage.dispose(),this.hangar?.dispose(),this.cabin.view.dispose(),this.spare?.view.dispose(),this.optics.dispose(),this.hulls.length=0,this.ships.dispose(),this.effects.dispose(),this.stations.dispose(),this.rocks.dispose(),this.sky.dispose(),this.lights.dispose(),this.renderer.dispose())}},vc=40,yc=[`mine`,`kill`,`hit`,`pulse`,`spawn`,`collision`,`shield`];function bc(e){if(typeof e?.name!=`string`||!Number.isInteger(e.ship)||!z[e.ship])throw Error(`Invalid pilot profile.`);return{ship:e.ship,name:Ee(e.name),upgrades:Je(e.upgrades)}}function xc({name:e,ship:t,upgrades:n,bot:r}){return{name:e,ship:t,upgrades:n,bot:r}}function Sc(e,t,n=!1){return JSON.stringify({type:`world`,localId:t,waiting:n,seed:e.seed,clusters:e.clusters,rocks:e.rocks.map(({pos:e,radius:t,maxHp:n,rare:r,parent:i})=>i===void 0?{pos:e,radius:t,maxHp:n,rare:r}:{parent:i,radius:t,maxHp:n}),roster:e.pilots.map(xc)})}function Cc(e){return Math.abs(e?.x)<4096&&Math.abs(e.y)<4096&&Math.abs(e.z)<4096&&Number.isFinite(e.x)&&Number.isFinite(e.y)&&Number.isFinite(e.z)}function wc(e,t){let n=bc(e);if(z[n.ship].team!==Number(t>=20)||typeof e.bot!=`boolean`)throw Error(`Invalid team assignment.`);return{...n,bot:e.bot}}function Tc(e){if(!Number.isSafeInteger(e.seed)||!Number.isInteger(e.localId)||e.localId<0||e.localId>=vc||typeof e.waiting!=`boolean`||!Array.isArray(e.clusters)||e.clusters.length!==9||!e.clusters.every(Cc)||!Array.isArray(e.rocks)||!e.rocks.length||e.rocks.length>576||!Array.isArray(e.roster)||e.roster.length!==vc||e.roster[e.localId]?.bot)throw Error(`Invalid match layout.`);let t=()=>({x:0,y:0,z:0}),n=new Uint8Array(e.rocks.length),r=0;return{seed:e.seed,clusters:e.clusters,time:-1,left:0,teamCash:[0,0],fractures:[0,0],hotZone:{pos:t(),radius:0,bonus:[0,0]},rocks:e.rocks.map(({pos:t,radius:i,maxHp:a,parent:o,rare:s},c)=>{if(!Number.isFinite(i)||!(i>0&&i<4096)||!Number.isFinite(a)||!(a>0&&a<1e6))throw Error(`Invalid asteroid.`);if(o!==void 0){if(!Number.isInteger(o)||o<0||o>=c||!Ue(e.rocks[o]))throw Error(`Invalid asteroid parent.`);if(++n[o]>3)throw Error(`Too many asteroid fragments.`);let t=e.rocks[o];return{id:c,parent:o,pos:{...t.pos},radius:i,rare:t.rare,maxHp:a,hp:0,respawn:30}}if(++r>144)throw Error(`Too many asteroids.`);if(!Cc(t)||s!==void 0&&typeof s!=`boolean`)throw Error(`Invalid asteroid.`);return{id:c,pos:t,radius:i,rare:s,maxHp:a,hp:a,respawn:0}}),pilots:e.roster.map((e,n)=>({...wc(e,n),id:n,team:n<20?0:1,pos:t(),vel:t(),rot:{...t(),w:1},end:t(),bank:0,spin:{x:0,y:0,z:0},drive:0,lateral:0,vertical:0,hull:0,shield:0,energy:0,boost:!1,respawn:0,safe:0,mined:0,kills:0,hotMined:0,lifeMined:0,deaths:0,earned:0,fire:0,target:-1}))}}function Ec(e,t,n,r=8){e.setInt16(t,Math.round(n.x*r)),e.setInt16(t+2,Math.round(n.y*r)),e.setInt16(t+4,Math.round(n.z*r))}function Dc(e,t,n,r=8){n.x=e.getInt16(t)/r,n.y=e.getInt16(t+2)/r,n.z=e.getInt16(t+4)/r}function Oc(e,t,n){Ec(e,t,n,32767),e.setInt16(t+6,Math.round(n.w*32767))}function kc(e,t,n){Dc(e,t,n,32767),n.w=e.getInt16(t+6)/32767;let r=Math.hypot(n.x,n.y,n.z,n.w);if(r<.99||r>1.01)throw Error(`Invalid orientation.`);n.x/=r,n.y/=r,n.z/=r,n.w/=r}function Ac(e){return e.fire|(e.boost?4:0)}function jc(e){if(e>6||(e&3)==3)throw Error(`Invalid controls.`);return e&3}function Mc(e,t,n){let r=new ArrayBuffer(18),i=new DataView(r);return i.setUint32(0,t),i.setUint16(4,n),Oc(i,6,e.rot),i.setInt8(14,Math.round(e.forward*127)),i.setInt8(15,Math.round(e.strafe*127)),i.setInt8(16,Math.round(e.lift*127)),i.setUint8(17,Ac(e)|(e.brake?8:0)),r}function Nc(e,t,n){if(e.byteLength!==18)throw Error(`Invalid input size.`);let r=new DataView(e),i=r.getUint16(4);if(r.getUint32(0)!==t>>>0||!i||n&&(i-n-1&65535)>=32767)return;let a={x:0,y:0,z:0,w:1};kc(r,6,a);let o=e=>Math.max(-1,r.getInt8(e)/127),s=r.getUint8(17);return{seq:i,input:{rot:a,forward:o(14),strafe:o(15),lift:o(16),boost:!!(s&4),brake:!!(s&8),fire:jc(s&-9)}}}var Pc=41,Fc=59,Ic=Pc+Fc*vc,Lc=Ic+18;function Rc(e){return e?e.hull|e.engine<<2|e.cutter<<4|e.pulse<<6:0}function zc(e,t){let n=new Uint8Array(Math.ceil(e.rocks.length/8)),r=0;for(let t of e.rocks)(t.parent===void 0?t.respawn||t.hp<t.maxHp:!t.respawn)&&(n[t.id>>3]|=1<<(t.id&7),r++);let i=new ArrayBuffer(Lc+n.length+2*r),a=new DataView(i);a.setUint8(0,1),a.setUint32(1,e.seed),a.setFloat32(5,e.time),a.setFloat32(9,e.left),a.setUint32(13,e.teamCash[0]),a.setUint32(17,e.teamCash[1]),Ec(a,21,e.hotZone.pos),a.setUint16(27,Math.round(e.hotZone.radius*8)),a.setUint16(29,e.fractures[0]),a.setUint16(31,e.fractures[1]),a.setUint32(33,e.hotZone.bonus[0]),a.setUint32(37,e.hotZone.bonus[1]);let o=Pc;for(let n of e.pilots)Ec(a,o,n.pos),Ec(a,o+6,n.vel,64),Oc(a,o+12,n.rot),Ec(a,o+20,n.end),a.setInt8(o+26,Math.round(n.bank*120)),a.setUint8(o+27,Math.round(n.energy*255)),a.setUint16(o+28,Math.round(n.shield*100)),a.setUint16(o+30,Math.round(n.hull*100)),a.setUint16(o+32,Math.ceil(n.respawn*1e3)),a.setUint16(o+34,Math.ceil(n.safe*1e3)),a.setUint16(o+36,n.mined),a.setUint16(o+38,n.kills),a.setUint16(o+40,n.deaths),a.setUint32(o+42,n.earned),a.setInt16(o+46,n.target),a.setUint8(o+48,Ac(n)|n.ship<<3|Math.round(Math.max(0,n.drive)*3)<<6),a.setUint16(o+49,t[n.id]),a.setUint16(o+51,n.hotMined),a.setUint16(o+53,n.lifeMined),a.setUint8(o+55,Rc(n.upgrades)),a.setInt8(o+56,Math.round(n.spin.x*30)),a.setInt8(o+57,Math.round(n.spin.y*30)),a.setInt8(o+58,Math.round(n.spin.z*30)),o+=Fc;let s=new Uint8Array(i,Ic,Lc-Ic),c=0;o=Lc,new Uint8Array(i,o,n.length).set(n),o+=n.length;for(let t of e.rocks)t.parent===void 0&&(t.rare&&(s[c>>3]|=1<<(c&7)),c++),n[t.id>>3]&1<<(t.id&7)&&(a.setInt16(o,t.respawn>0?-Math.ceil(t.respawn*1e3):Math.round(t.hp/t.maxHp*32767)),o+=2);return i}function Bc(e,t,n){let r=new DataView(e);if(r.getUint8(0)!==1||r.getUint32(1)!==t.seed>>>0)return;let i=r.getFloat32(5);if(i<=t.time)return;let a=r.getFloat32(9),o=Math.ceil(t.rocks.length/8);if(!Number.isFinite(i)||!Number.isFinite(a)||a<0||e.byteLength<Lc+o)throw Error(`Invalid snapshot.`);t.time=i,t.left=a,t.teamCash[0]=r.getUint32(13),t.teamCash[1]=r.getUint32(17),Dc(r,21,t.hotZone.pos),t.hotZone.radius=r.getUint16(27)/8,t.fractures[0]=r.getUint16(29),t.fractures[1]=r.getUint16(31),t.hotZone.bonus[0]=r.getUint32(33),t.hotZone.bonus[1]=r.getUint32(37);let s=Pc;for(let e of t.pilots){if(Dc(r,s,e.pos),Dc(r,s+6,e.vel,64),kc(r,s+12,e.rot),Dc(r,s+20,e.end),e.bank=r.getInt8(s+26)/120,e.energy=r.getUint8(s+27)/255,e.shield=r.getUint16(s+28)/100,e.hull=r.getUint16(s+30)/100,e.respawn=r.getUint16(s+32)/1e3,e.safe=r.getUint16(s+34)/1e3,e.mined=r.getUint16(s+36),e.kills=r.getUint16(s+38),e.deaths=r.getUint16(s+40),e.earned=r.getUint32(s+42),e.target=r.getInt16(s+46),e.target<-vc-1||e.target>=t.rocks.length)throw Error(`Invalid target.`);let n=r.getUint8(s+48),i=n>>3&7;if(e.drive=(n>>6)/3,z[i]?.team!==e.team)throw Error(`Invalid ship assignment.`);e.ship=i,e.fire=jc(n&7),e.boost=!!(n&4),e.hotMined=r.getUint16(s+51),e.lifeMined=r.getUint16(s+53),e.spin.x=r.getInt8(s+56)/30,e.spin.y=r.getInt8(s+57)/30,e.spin.z=r.getInt8(s+58)/30;let a=r.getUint8(s+55);a!==Rc(e.upgrades)&&(e.upgrades={hull:a&3,engine:a>>2&3,cutter:a>>4&3,pulse:a>>6}),s+=Fc}let c=new Uint8Array(e,Ic,Lc-Ic),l=0;s=Lc;let u=new Uint8Array(e,s,o);s+=o;for(let e of t.rocks){if(e.parent===void 0?(e.rare=!!(c[l>>3]&1<<(l&7)),l++):e.rare=t.rocks[e.parent].rare,!(u[e.id>>3]&1<<(e.id&7))){e.hp=e.parent===void 0?e.maxHp:0,e.respawn=e.parent===void 0?0:30;continue}let n=r.getInt16(s);if(e.parent!==void 0&&(n<0||!t.rocks[e.parent].respawn))throw Error(`Invalid active fragment.`);e.hp=Math.max(0,n)/32767*e.maxHp,e.respawn=Math.max(0,-n)/1e3,s+=2}if(s!==e.byteLength)throw Error(`Invalid snapshot.`);return lt(t.rocks),r.getUint16(Pc+n*Fc+49)}var Vc=20,Hc=2048;function Uc(e,t){let n=new ArrayBuffer(5+Vc*e.length),r=new DataView(n);r.setUint8(0,2),r.setUint32(1,t);let i=5;for(let t of e)r.setUint8(i,yc.indexOf(t.kind)|(t.hot?16:0)|(t.rare?32:0)),r.setUint8(i+1,t.actor),r.setInt16(i+2,t.target),Ec(r,i+4,t.pos),r.setUint16(i+10,Math.round(t.radius*64)),r.setFloat32(i+12,t.time),r.setUint32(i+16,t.cash??0),i+=Vc;return n}function Wc(e,t,n){let r=new DataView(e);if(r.getUint8(0)!==2||r.getUint32(1)!==t.seed>>>0)return;if((e.byteLength-5)%Vc||e.byteLength>16384)throw Error(`Invalid event batch.`);let i=[];for(let n=5;n<e.byteLength;n+=Vc){let e=r.getUint8(n),a=yc[e&15],o=r.getUint8(n+1),s=r.getInt16(n+2),c=r.getFloat32(n+12);if(!a||o>=vc||s<-vc-1||s>=t.rocks.length||!Number.isFinite(c))throw Error(`Invalid event.`);let l={x:0,y:0,z:0};Dc(r,n+4,l);let u={kind:a,actor:o,target:s,time:c,pos:l,radius:r.getUint16(n+10)/64},d=r.getUint32(n+16);if(a===`mine`){if(u.hot=!!(e&16),u.rare=!!(e&32),s<0||d!==We({...t.rocks[s],rare:u.rare},u.hot))throw Error(`Invalid mining event.`);u.cash=d}else if(a===`kill`){if(s>-2||o===-s-2!=(d===0))throw Error(`Invalid kill event.`);u.cash=d}i.push(u)}let a=n.length+i.length-Hc;a>0&&n.splice(0,a),n.push(...i)}var Gc=1/60;function Kc(e,t,n,r,i=0){e.x+=(t.x+(r?.x??0)*i-e.x)*n,e.y+=(t.y+(r?.y??0)*i-e.y)*n,e.z+=(t.z+(r?.z??0)*i-e.z)*n}function qc(e,t,n){for(;n>1e-6;){let r=Math.min(n,Gc);qi(e,t,r),n-=r}}var Jc=class{state;localId;latest;rotation=new o;goal=new o;seq=0;elapsed=0;lastFrame=0;remoteTime=0;inputOffset;commands=[];constructor(e,t){this.localId=t,this.latest=e,this.state={...e,pilots:structuredClone(e.pilots)}}get confirmedTime(){return this.latest.time}setSlot(e,t,n){Object.assign(this.latest.pilots[e],t),n&&Object.assign(this.state.pilots[e],t)}receive(e){let t=Bc(e,this.latest,this.localId);if(t===void 0)return;this.elapsed=0;let{time:n,left:r}=this.state,i=n<0,a=this.latest.time-this.remoteTime;i||Math.abs(a)>.3?this.remoteTime=this.latest.time:this.remoteTime+=a*.1,Object.assign(this.state,this.latest,{pilots:this.state.pilots}),!i&&this.latest.left&&(this.state.time=Math.max(n,this.latest.time),this.state.left=Math.min(r,this.latest.left));for(let e of this.latest.pilots){let t=this.state.pilots[e.id];if(i||!this.latest.left||e.respawn||t.respawn||e.deaths!==t.deaths||e.bot!==t.bot||e.ship!==t.ship){this.state.pilots[e.id]=structuredClone(e),e.id===this.localId&&(this.commands.length=0);continue}let{pos:n,rot:r,vel:a,spin:o,end:s,bank:c}=t;t.target!==e.target&&Object.assign(s,e.end),Object.assign(t,e,{pos:n,rot:r,vel:a,spin:o,end:s,bank:c})}let o=this.latest.pilots[this.localId];if(!this.commands.length)return;let s=this.commands.findIndex(e=>e.seq===t),c=this.latest.time*1e3,l=this.commands[0].start,u=l;if(s>=0){this.commands.splice(0,s);let e=c-Gc*1e3,t=this.commands[0].start-e;this.inputOffset===void 0||Math.abs(t-this.inputOffset)>400?this.inputOffset=t:this.inputOffset+=(t-this.inputOffset)*.1,this.inputOffset=Math.max(this.inputOffset,l-e),u=c+this.inputOffset}else this.inputOffset!==void 0&&(this.inputOffset=Math.min(this.inputOffset,l-c));u=Math.max(this.lastFrame-300,u);for(let e=0;e<this.commands.length;e++){let t=this.commands[e],n=this.commands[e+1]?.start??this.lastFrame,r=e?Math.max(u,t.start):u;n>r&&qc(o,t.input,(n-r)/1e3)}}advance(e,t,n){if(!this.latest.left)return;let r=this.state.pilots[this.localId];t=Math.max(0,Math.min(t,.1,.3-this.elapsed)),this.elapsed+=t,this.remoteTime+=t;let i=Math.min(this.elapsed,.2);this.state.time=Math.min(Fe,Math.max(this.state.time,this.latest.time+i)),lt(this.state.rocks,Math.max(0,this.state.time-this.latest.time)),this.state.left=Math.max(.001,Math.min(this.state.left,this.latest.left-i));let a=performance.now();this.lastFrame=a;let o=this.commands.at(-1);if(!r.respawn&&(!o||a-o.sent>=32||o.input.fire!==e.fire||o.input.brake!==e.brake||o.input.boost!==e.boost)&&(this.seq=this.seq%65535+1,this.commands.push({seq:this.seq,input:{...e,rot:{...e.rot}},start:a-t*1e3,sent:a}),this.commands.length>16&&this.commands.shift(),n(Mc(e,this.state.seed,this.seq))),t){for(let n of this.state.pilots){if(n.respawn)continue;let i=this.latest.pilots[n.id],a=n===r;a&&(qc(i,e,t),qc(n,e,t));let o=1-Math.exp(-(a?12:23)*t);Kc(n.pos,i.pos,o,i.vel,a?0:this.remoteTime-this.latest.time),Kc(n.vel,i.vel,o),Kc(n.spin,i.spin,o),Kc(n.end,i.end,o),n.bank+=(i.bank-n.bank)*o;let s=a?1-Math.exp(-4*t):o,c=this.rotation.copy(n.rot).slerp(this.goal.copy(i.rot),s);n.rot.x=c.x,n.rot.y=c.y,n.rot.z=c.z,n.rot.w=c.w}r.respawn||nt(this.state,r)}}},Yc=`Cannot reach the host. Check your connection or try another network.`;async function Xc(e,t,n,r=!1,i){let a=new Map,o=[],s=new Uint16Array(vc),c=!1,l=r,u=!0,d=0,f=!1;function p(e,t=!1){for(let n of a.values())n.id>=0&&n.link.send(e,t)}function m(){if(!o.length)return;let t=Uc(o,e.state.seed);o.length=0,p(t)}function h(t){m(),p(JSON.stringify({type:`slot`,id:t,entry:xc(e.state.pilots[t])}))}function g(t){let n=a.get(t);n&&(a.delete(t),i&&l&&!c&&Oe(w,{type:`release`,id:t}),clearTimeout(n.timeout),n.link.close(),n.id>=0&&!c&&(s[n.id]=0,e.state.left&&(e.leave(n.id),h(n.id))))}function _(t,n,r){let o=a.get(t);if(c||!o)return;if(r){if(l||typeof n==`string`||o.id<0||!e.state.left)return;let t=Nc(n,e.state.seed,s[o.id]);t&&(s[o.id]=t.seq,o.lastInput=performance.now(),e.input(o.id,t.input));return}if(typeof n!=`string`||n.length>1024)throw Error(`Invalid control message.`);let u=JSON.parse(n);if(o.profile){if(l||u.seed!==e.state.seed)return;if(u.type===`ready`&&!e.state.left&&typeof u.ready==`boolean`&&(o.ready=u.ready),u.type===`refit`){let t=bc(u.profile);if(z[t.ship].team!==z[o.profile.ship].team||e.state.left&&!e.queueRefit(o.id,t))return;o.profile={...t,name:o.profile.name},o.ready=!1}return}if(u.type!==`hello`||u.version!==8){o.link.send(JSON.stringify({type:`declined`,reason:`Version mismatch. Refresh both games.`}));return}let d=bc(u.profile),f=e.join(d);if(i&&f<0){let t=z.findIndex(e=>e.team!==z[d.ship].team&&e.role===`Vanguard`);d={name:d.name,ship:t},f=e.join(d)}if(f<0){let t=R[z[d.ship].team],n=e.state.left?t+` is full. Pick the other team.`:`Match ended. Wait for the next round.`;o.link.send(JSON.stringify({type:`declined`,reason:n}))}else clearTimeout(o.timeout),h(f),o.profile=d,o.id=f,o.link.send(Sc(e.state,f,l)),o.link.send(zc(e.state,s)),i&&v()}function v(){c||!l||i&&e.state.pilots.some(e=>e.bot)||(i&&Oe(w,{type:`started`}),l=!1,p(JSON.stringify({type:`start`,seed:e.state.seed})))}function y(e){let{id:n}=e;if(c)return;if(e.type===`guest`){if(a.size>=vc-1)return Oe(w,{type:`reject`,id:n});try{let e=new Ne({signal:e=>Oe(w,{...e,id:n}),message:(e,t)=>_(n,e,t),lost:()=>g(n)});a.set(n,{id:-1,link:e,timeout:setTimeout(()=>g(n),18e3),lastInput:0,ready:!1}),e.offer()}catch{a.size?Oe(w,{type:i?`release`:`reject`,id:n}):(E(),t(`Cannot start multiplayer. Ask the server operator to check the network settings.`))}return}let r=a.get(n);r&&(e.type===`left`?(r.id<0||i&&l)&&g(n):r.link.receive(e))}let b=0,x;function S(){c||(i?l&&(E(),t(`Lost the public lobby. Join again.`)):(u&&(u=!1,p(JSON.stringify({type:`invites`,enabled:!1}))),b!==4&&(x=setTimeout(async()=>{try{if(w=(await je({type:`resume`,code:C,token:T})).socket,ke(w,y,S),b=0,c)return w.close();u=!0,p(JSON.stringify({type:`invites`,enabled:!0}))}catch{S()}},750*2**b++))))}let{code:C,socket:w,token:T}=i??await je({type:`host`},n);ke(w,y,S);function E(){if(!c){c=!0,clearTimeout(x),!l&&e.state.left&&a.size&&(m(),p(zc(e.state,s))),Oe(w,{type:`end`}),w.close();for(let[e,t]of a)t.id<0?g(e):(t.timeout=setTimeout(()=>g(e),1e3),t.link.send(JSON.stringify({type:`ended`})))}}return{get code(){return u?C:``},get waiting(){return l},get guestCount(){let e=0;for(let t of a.values())t.id>=0&&e++;return e},get readyCount(){let e=0;for(let t of a.values())t.ready&&e++;return e},start:v,close:E,publish(t){if(c||l||!a.size){o.length=0;return}o.push(...t);let n=e.state;if(n.time+1e-6<d&&n.left)return;d=n.time+1/15;let r=performance.now();for(let t of a.values())t.id>=0&&t.lastInput&&r-t.lastInput>500&&(e.input(t.id,Qi(n.pilots[t.id])),t.lastInput=0);m(),n.left?f||(f=!0,queueMicrotask(()=>{f=!1,!c&&n===e.state&&n.left&&p(zc(n,s),!0)})):p(zc(n,s))},restart(t){l=!1,e=t,o.length=d=0,s.fill(0);for(let t of a.values())t.profile&&(t.id=e.join(t.profile),t.lastInput=0,t.ready=!1);let n=zc(e.state,s);for(let t of a.values())t.id<0||(t.link.send(Sc(e.state,t.id)),t.link.send(n))}}}async function Zc(e,t,n,r,i,a){if(e=e.trim().toUpperCase(),!/^[A-Z0-9]{6}$/.test(e))throw Error(`Enter a six-character room code.`);let o=bc(t),s,c=!0,l,u,d=!1,f=!1,p=[],m,{id:h,socket:g}=a??await je({type:`join`,code:e},r);return ke(g,e=>{(e.type===`offer`||e.type===`ice`)&&s.receive(e)},e=>{(!l||a&&d)&&!f&&m(e)}),new Promise((t,a)=>{let _=setTimeout(()=>m(Yc),17e3),v=()=>m(`Connection cancelled.`);function y(){clearTimeout(_),r?.removeEventListener(`abort`,v)}function b(){f||(f=!0,y(),s?.close(),g.close())}if(m=e=>{f||(b(),l?n(e):a(Error(e)))},r?.aborted)return v();r?.addEventListener(`abort`,v,{once:!0});function x(e,n){if(typeof e==`string`){if(n)throw Error(`Unexpected text.`);let t=JSON.parse(e);if(t.type===`declined`)return m(String(t.reason).slice(0,100));if(t.type===`ended`)return m(`The host ended the match.`);if(t.type===`invites`)c=!!t.enabled;else if(t.type===`world`)u=new Jc(Tc(t),t.localId),d=t.waiting,p.length=0;else if(t.type===`start`&&l&&t.seed===l.state.seed)d=!1;else if(t.type===`slot`&&l){let e=l.state.pilots[t.id];if(!Number.isInteger(t.id)||!e||t.id===l.localId)throw Error(`Invalid seat.`);l.setSlot(t.id,wc(t.entry,t.id),d)}}else if(u){if(n)return;if(u.receive(e),u.state.time<0)throw Error(`Missing initial state.`);l=u,u=void 0,y(),t(S)}else if(l&&!d){if(!n&&new DataView(e).getUint8(0)===2)Wc(e,l.state,p);else{let t=l.state.left>0;l.receive(e),t&&!l.state.left&&i?.(l.state,l.localId)}}}let S={get code(){return c?e:``},get waiting(){return d},close:b,get localId(){return l.localId},get state(){return l.state},setProfile(e){if(!l||d||f)return;let t=bc(e);s.send(JSON.stringify({type:`refit`,seed:l.state.seed,profile:t}))},setReady(e){!l||l.state.left||f||s.send(JSON.stringify({type:`ready`,seed:l.state.seed,ready:e}))},update(e,t){if(d)return[];let n=l;if(f||n.advance(e??Qi(n.state.pilots[n.localId]),t,e=>s.send(e,!0)),p.length&&p[p.length-1].time>n.confirmedTime)return p.splice(0,p.findIndex(e=>e.time>n.confirmedTime));let r=p;return p=[],r}};try{s=new Ne({signal:e=>Oe(g,{...e,id:h}),message:x,lost:m,open:()=>s.send(JSON.stringify({type:`hello`,version:8,profile:o}))})}catch{m(`Cannot start multiplayer. Ask the server operator to check the network settings.`)}})}var Qc=1/60;function $c(e){let t=new ta(crypto.getRandomValues(new Uint32Array(1))[0]||1),n=t.join(e);if(n<0)throw Error(`No pilot slot available.`);return{sim:t,id:n}}function el(e,t){let n=Je(e.upgrades),r=Je(t.upgrades);return e.ship===t.ship&&n.hull===r.hull&&n.engine===r.engine&&n.cutter===r.cutter&&n.pulse===r.pulse}function tl(e){return{...e,pos:{...e.pos},end:{...e.end},rot:{...e.rot}}}function nl(e,t,n,r){return r===1?Object.assign(e,n):(e.x=t.x+(n.x-t.x)*r,e.y=t.y+(n.y-t.y)*r,e.z=t.z+(n.z-t.z)*r,e)}var rl=class e{mode;profile;source;publicLobby;remainder=0;lastResult;guestFlight;previous=[];displayed=[];rotation=new o;next=new o;constructor(e,t,n,r=!1){this.mode=e,this.profile=t,this.source=n,this.publicLobby=r}static async open(t,n,r,i,a,o,s=!1){a.throwIfAborted();let c;if(t===`public`&&(c=await je({type:`public`},a),t=c.token?`host`:`join`,r=c.code,s=!0),t===`join`){let s,l=await Zc(r,n,i,a,(e,t)=>{o?.(e,t),s&&!a.aborted&&(s.lastResult=e.seed,el(e.pilots[t],s.profile)||s.refit(s.profile))},c),u=l.state.pilots[l.localId];return c&&u.ship!==n.ship&&(n={name:n.name,ship:u.ship,upgrades:u.upgrades}),s=new e(t,n,{guest:l},!!c),s}let l=$c(n);return t===`host`&&(l.host=await Xc(l.sim,i,a,s,c)),new e(t,n,l,!!c)}get code(){if(!this.publicLobby)return`guest`in this.source?this.source.guest.code:this.source.host?.code}get waiting(){return`guest`in this.source?this.source.guest.waiting:!!this.source.host?.waiting}start(){`host`in this.source&&this.source.host?.start()}get guestCount(){return`host`in this.source?this.source.host?.guestCount??0:0}get readyCount(){return`host`in this.source?this.source.host?.readyCount??0:0}setReady(e){`guest`in this.source&&!this.state.left&&this.source.guest.setReady(e)}get state(){return`guest`in this.source?this.source.guest.state:this.source.sim.state}get localId(){return`guest`in this.source?this.source.guest.localId:this.source.id}get pilot(){return this.state.pilots[this.localId]}advance(e,t,n){if(this.waiting)return[];if(`guest`in this.source){let{guest:r}=this.source;return this.state.left&&this.guestFlight!==this.state.seed&&(this.guestFlight=this.state.seed,this.lastResult!==void 0&&!el(this.pilot,this.profile)&&r.setProfile(this.profile)),r.update(n?null:t,e)}let{sim:r,id:i,host:a}=this.source;if(!a&&n||r.state.left<=0)return[];this.remainder+=Math.min(e,2);let o=Math.floor((this.remainder+1e-9)/Qc);this.remainder=Math.max(0,this.remainder-o*Qc);let s=[];for(let e=0;e<o&&r.state.left>0;e++){if(e===o-1)for(let e of r.state.pilots){let t=this.previous[e.id]??=tl(e);Object.assign(t.pos,e.pos),Object.assign(t.end,e.end),Object.assign(t.rot,e.rot),t.bank=e.bank,t.target=e.target,t.respawn=e.respawn,t.bot=e.bot}r.input(i,n||!t?Qi(this.pilot):t);let c=r.step(Qc);a?.publish(c),s.push(...c)}return s}view(){let e=this.state;if(!this.previous.length||e.left<=0)return e;let t=this.remainder/Qc;for(let n of e.pilots){let e=this.previous[n.id],r=this.displayed[n.id]??=tl(n),{pos:i,end:a,rot:o}=r;Object.assign(r,n);let s=n.respawn||e.respawn||n.bot!==e.bot?1:t;r.pos=nl(i,e.pos,n.pos,s),r.end=nl(a,e.end,n.end,n.target===e.target?s:1),r.bank=e.bank+(n.bank-e.bank)*s;let c=this.rotation.copy(e.rot).slerp(this.next.copy(n.rot),s);o.x=c.x,o.y=c.y,o.z=c.z,o.w=c.w,r.rot=o}return{...e,pilots:this.displayed}}get nextShip(){return this.profile.ship}get nextProfile(){return this.profile}refit(e,t=this.state.seed){let n=this.state.left>0,r=z[e.ship];if(this.waiting||!Number.isInteger(e.ship)||!r||(n||this.mode!==`solo`)&&r.team!==this.pilot.team||t!==this.state.seed&&!(n&&t===this.lastResult))return!1;let i={name:this.profile.name,ship:e.ship,upgrades:Je(e.upgrades)};return n&&`sim`in this.source&&!this.source.sim.queueRefit(this.localId,i)?!1:(n&&t===this.state.seed&&(this.lastResult=void 0),this.profile=i,`guest`in this.source&&(this.guestFlight=this.state.seed,this.source.guest.setProfile(i)),!0)}rematch(){if(`guest`in this.source||this.state.left)return;let e=$c(this.profile);this.lastResult=this.state.seed,this.source.sim=e.sim,this.source.id=e.id,this.remainder=0,this.previous.length=this.displayed.length=0,this.source.host?.restart(e.sim)}close(){`guest`in this.source?this.source.guest.close():this.source.host?.close()}},il=1/60,al=2,ol={radius:18,rare:!0},sl={big:Ve,chip:He,bounty:Ge({lifeMined:3}),hot:We(ol,!0)},cl=-2;function ll(e,t){let n=new oe().lookAt(new I().copy(e.pos),new I().copy(t),new I(0,1,0)),{x:r,y:i,z:a,w:s}=new o().setFromRotationMatrix(n);e.rot={x:r,y:i,z:a,w:s}}var ul=class{sim=new ta(cl--,`practice`);state=this.sim.state;localId;pilot;rival;chips=this.state.rocks.filter(e=>e.parent===0);progress={stage:`mine`,target:0,distance:0,elapsed:0,lastCash:0};revision=0;remainder=0;facingAway=0;strafeUntil;constructor(e){if(this.localId=this.sim.join(e),this.localId<0)throw Error(`No pilot slot available.`);let{pilots:t,rocks:n,clusters:r}=this.state;this.pilot=t[this.localId],this.rival=t[this.sim.join({name:`Beacon`,ship:this.pilot.team?0:4})],this.rival.mined=this.rival.lifeMined=3;for(let e of t)e!==this.pilot&&(e.respawn=1/0);for(let e of n)e.id!==0&&(e.respawn=1/0);this.pilot.safe=1/0;let i=this.pilot.team?-1:1,a=ht(this.localId);n[0].pos={...a,z:i*96},n[0].rare=!1;for(let e of this.chips)e.rare=!1;n[1].pos={...gt(this.localId),z:-i*340},n[1].radius=ol.radius,n[1].rare=ol.rare,n[1].hp=n[1].maxHp=vt(ol.radius),r.fill(n[1].pos),St(this.state),nt(this.state,this.pilot),this.measure()}get done(){return this.progress.stage===`done`&&this.progress.elapsed>=al}resetObjective(){if(this.progress.target===-1)return;let{stage:e}=this.progress,{pilot:t,rival:n,state:r}=this;if(e===`return`)this.progress.distance>2150&&(t.pos=gt(t.id));else if(e===`hot`){let{x:e,y:n,z:i}=r.rocks[1].pos;t.pos={x:e,y:n,z:i+(t.team?-180:180)}}else t.pos=ht(t.id),e===`duel`&&(this.strafeUntil=0,this.placeRival());this.recenter(e===`duel`?n.pos:r.rocks[this.progress.target].pos)}placeRival(){let{pilot:e,rival:t}=this,n=e.team?-1:1,{x:r,y:i,z:a}=e.pos;t.pos={x:r+n*17,y:i,z:a-n*96},t.vel={x:0,y:0,z:0},t.drive=t.lateral=t.vertical=0,t.spin={x:0,y:0,z:0},t.bank=t.safe=t.respawn=0,this.sim.input(t.id,{...Qi(t),brake:!0})}steerRival(e){let{pilot:t,rival:n,progress:r,state:i}=this;if(this.strafeUntil===void 0){if(!e.some(e=>e.kind===`pulse`&&e.actor===t.id&&e.target===r.target))return;this.strafeUntil=i.time+1.28,this.sim.input(n.id,{...Qi(n),strafe:.39})}else this.strafeUntil&&(i.time>=this.strafeUntil||t.target!==r.target)&&(this.strafeUntil=0,this.sim.input(n.id,{...Qi(n),brake:!0}))}recenter(e){let{pilot:t}=this;ll(t,e),t.vel={x:0,y:0,z:0},t.drive=t.lateral=t.vertical=0,t.spin={x:0,y:0,z:0},t.bank=t.fire=0,t.boost=!1,t.energy=1,nt(this.state,t),this.measure(),this.facingAway=0,this.revision++}launch(){let{progress:e,pilot:t,state:n}=this;if(e.stage===`chip`||e.stage===`duel`)t.pos=ht(t.id),e.stage===`chip`?e.target=this.chips[0].id:(this.placeRival(),e.target=-(this.rival.id+2)),this.recenter(n.rocks[0].pos);else{t.pos=gt(t.id),e.target=1;let r=n.rocks[1];r.respawn=0;let i=(t.pos.z-r.pos.z)*Math.tan(14*Math.PI/180);this.recenter({...r.pos,x:r.pos.x+i})}}measure(){let{progress:e,pilot:t}=this,n=this.state.rocks[e.target],{pos:r}=n??this.rival;return e.distance=Math.sqrt(V(r,t.pos))-(n?.radius??Xe(this.rival)),r}update(e){let{progress:t,state:n,pilot:r}=this;if(t.elapsed+=il,t.target===-1){t.stage===`chip`&&lt(n.rocks,t.elapsed),t.elapsed>=al&&!this.done&&this.launch();return}t.stage===`chip`&&n.rocks[r.target]?.parent===0&&(t.target=r.target);let i=e.find(e=>e.actor===r.id&&e.cash)?.cash;if(i){if(t.lastCash=i,t.stage===`mine`)t.stage=`chip`;else if(t.stage===`chip`){for(let e of this.chips)e.respawn=1/0;t.stage=`duel`}else t.stage===`duel`?(this.rival.respawn=1/0,t.stage=`return`):t.stage=`done`;t.elapsed=t.distance=0,t.target=-1;return}t.stage===`duel`&&this.steerRival(e);let a=this.measure();t.stage===`return`&&t.distance<=320&&(t.stage=`hot`,t.elapsed=0);let{x:o,y:s,z:c}=r.pos,l=(a.x-o)*(r.end.x-o)+(a.y-s)*(r.end.y-s)+(a.z-c)*(r.end.z-c);this.facingAway=l<0?this.facingAway+il:0;let u=t.stage===`return`?Le:640;(this.facingAway>5||t.distance>u)&&this.resetObjective()}advance(e,t,n){if(n||this.done||!(e>0))return[];let r=[],i=this.revision;for(this.remainder+=Math.min(e,.25);this.remainder+1e-9>=il&&!this.done;){this.remainder-=il;let e=i===this.revision&&this.progress.target!==-1;this.sim.input(this.localId,e&&t?t:Qi(this.pilot));let n=this.sim.step(il);r.push(...n),this.update(n)}return r}},dl={x:0,y:0,z:0},fl=Math.cos(12*Math.PI/180),pl={combat:`Combat zone`,hot:`2× Hot zone`,rival:`Rival ship`},ml=Math.cos(5*Math.PI/180),hl=500,gl=2.8,_l=8;function vl(e,t){let n=We({radius:e.radius,parent:e.parent},!1),r=We(e,H(e,t))/n;return{ore:e.parent===void 0?e.rare?`Blue ore`:`Asteroid`:`Chip`,multiplier:r}}function yl(e){return e>=1e3?(e/1e3).toFixed(1)+` km`:Math.ceil(e)+` m`}function bl(e,t,n){e.style.transform=`translate(${t.toFixed(1)}px,${n.toFixed(1)}px) translate(-50%,-50%)`}function xl(e,t){let n=t.rocks[e.target];return e.fire!==1||!n||n.respawn?0:H(n,t)?2:1}function Z(e,t){e.textContent!==String(t)&&(e.textContent=String(t))}var Sl=class{root;point=new I;aim={x:0,y:0};lock={x:0,y:0,half:0};route={x:0,y:0,half:0};camera;halfW=0;halfH=0;focal=0;reticle;hint;bracket;readout;reward;target;value;price;range;waypoint;destination;distance;contacts;guide;threat;radar;nextScan=0;lastContact=-1;searchStart;splits=new Map;constructor(e){this.root=e;let t=t=>e.querySelector(`.`+t);this.reticle=t(`sight`),this.hint=t(`sight-hint`),this.bracket=t(`sight-lock`),this.readout=t(`sight-info`),this.reward=t(`flight-reward`),this.target=t(`sight-label`),this.value=t(`sight-value`),this.price=t(`sight-price`),this.range=t(`sight-range`),this.waypoint=t(`route`),this.destination=t(`route-name`),this.distance=t(`route-distance`),this.contacts=Array.from(e.querySelectorAll(`.flight-contact`)),this.guide=t(`ore-guide`),this.threat=t(`incoming`),this.radar=e.querySelector(`canvas`).getContext(`2d`)}reset(){this.splits.clear(),this.waypoint.classList.remove(`is-reference`),this.lastContact=-1,this.searchStart=void 0}split(e,t){this.splits.set(e,t)}fresh(e,t){let n=e.parent===void 0?void 0:this.splits.get(e.parent);return n!==void 0&&t.time-n<gl}update(e,t,n,r,i,a){let{state:o,localId:s,settings:c,tutorial:l}=e,u=o.pilots[s];this.camera=t,this.halfW=window.innerWidth/2,this.halfH=window.innerHeight/2,this.focal=t.projectionMatrix.elements[5]*this.halfH;let d=this.project(u.end);this.aim.x=Math.max(12,Math.min(this.halfW*2-12,d.x)),this.aim.y=Math.max(12,Math.min(this.halfH*2-12,d.y)),bl(this.reticle,this.aim.x,this.aim.y);let f=this.lockOn(u,o,!!l);if(this.threat.hidden=!n||n.respawn>0,n&&!this.threat.hidden){let e=this.bearing(u.pos,n.pos);this.threat.style.transform=`translate(${this.aim.x}px,${this.aim.y}px) rotate(${e}rad)`}let p=Math.sqrt(V(u.pos,dl)),m=p-640,h=Math.sqrt(V(u.pos,o.hotZone.pos))-o.hotZone.radius,g=m>0;u.target!==-1&&(this.lastContact=o.time);let _=o.time-this.lastContact,v=!this.threat.hidden||this.root.classList.contains(`is-hit`),y=!l&&!v&&this.bracket.hidden&&(_<0||_>=.24)&&(u.fire||m<=hl)?et(o,u):void 0,b=y&&y.target>=0&&y.distance>320&&y.distance<=hl&&u.fire!==2;if(this.hint.hidden=!y||!u.fire&&!b,this.root.classList.toggle(`is-learning`,i&&!v&&!g&&!r&&u.target>=0&&!u.fire),l){this.searchStart=void 0,this.guide.hidden=this.waypoint.hidden=!0;for(let e of this.contacts)e.hidden=!0;let{stage:t,target:n,distance:i}=l,a=o.rocks[n]??o.pilots[-n-2],s=!1;if(a&&this.bracket.hidden){if(t===`chip`&&n>=0&&this.markContacts(e,u,r))return{fromBelt:m,fromHot:h,turn:!0,hotBearing:void 0};let l=this.point.set(0,0,-1).applyQuaternion(u.rot),d=l.dot(a.pos)-l.dot(u.pos);s=i<=320||d<ml*Math.sqrt(V(u.pos,a.pos));let f=t===`return`&&m>0,p=f?`combat`:t===`duel`?`rival`:vl(o.rocks[n],o);this.steer(a.pos,f?m:Math.max(1,i),p,r,s,!0);let g=this.project(a.pos),_=typeof p!=`string`&&p.multiplier>1;if(_&&g.z>0&&(g.y-=o.rocks[n].radius*this.focal/g.z+10),(s||_)&&g.z>0&&g.x>12&&g.x<this.halfW*2-12&&g.y>112&&g.y<this.halfH*1.65&&(!_||Math.hypot(g.x-this.aim.x,g.y-this.aim.y)>30)&&(Math.abs(g.x-this.route.x)>this.route.half||Math.abs(g.y-this.route.y)>25)&&!this.covered(g.x,g.y,r,c.cockpit)){let e=this.contacts[0];e.className=`flight-contact is-`+(typeof p==`string`?p:_?`bonus`:`normal`),e.hidden=!1,bl(e,g.x,g.y)}}return{fromBelt:m,fromHot:h,turn:s,hotBearing:void 0}}let x=g&&-this.point.set(0,0,-1).applyQuaternion(u.rot).dot(u.pos)<p*fl,S=g&&m<=320?this.radarBearing(u.pos,o.hotZone.pos):void 0,C=vn(o),w=C&&Math.sqrt(V(u.pos,C))-o.hotZone.radius,T=C&&this.radarBearing(u.pos,C);for(let[e,t]of this.splits)o.time-t>=_l&&this.splits.delete(e);g?this.steer(dl,m,`combat`,r,x):this.steer(o.hotZone.pos,h,`hot`,r);let E=this.halfH*.32,ee=!this.bracket.hidden&&this.lock.y-this.lock.half<Math.max(E+92,213),D=!this.waypoint.hidden&&Math.abs(this.route.x-this.halfW)<225&&Math.abs(this.route.y-E)<64,O=this.halfW>=480&&this.halfH>270;!this.reward.hidden&&(O||ee||D)&&this.reward.classList.add(`is-aside`);let k=this.markContacts(e,u,r,n),A=k?.parent,j=k&&(k.rare||H(k,o)),M=k&&A!==void 0&&(!j||this.fresh(k,o)),te=!!b&&!M;if(!u.fire&&!te&&(this.hint.hidden=!0),y&&!this.hint.hidden){let{distance:e}=y,t=e>320&&Number.isFinite(e),n=A!==void 0&&u.fire===1&&(M||!t),r=!t&&(!g||n)&&u.fire===1&&!M&&!!j;this.hint.classList.toggle(`has-bonus`,r),this.hint.classList.toggle(`has-rare`,r&&!!k?.rare),this.hint.lastElementChild.setAttribute(`aria-label`,k?.rare?`the blue crystal`:`the gold chevrons`),Z(this.hint.firstElementChild,te?`${yl(e)} · Move within 320 m`:n?r?`Aim at a chip under`:`Aim at a chip`:t?`Out of range · `+yl(e):r?`Aim at a rock under`:`No target · 320 m max`)}let N=!!k||te||a,ne=u.fire===1&&!this.bracket.hidden,P=w!==void 0&&w<=0;return this.waypoint.classList.toggle(`is-reference`,v||N||ne||P||h<=20),!v&&!g&&(i||h<=0)&&!N&&this.bracket.hidden&&u.fire!==2?this.searchStart??=o.time:this.searchStart=void 0,this.searchStart!==void 0&&o.time-this.searchStart>=.6?this.guideToBonus(u,o,r,c.cockpit,i):this.guide.hidden=!0,this.nextScan-=e.dt,!c.cockpit&&!r&&this.halfW>285&&this.nextScan<=0&&(this.scan(u,o),this.nextScan=1/30),{fromBelt:m,fromHot:h,turn:x,hotBearing:S,nextGap:w,nextBearing:T,engaged:te||N&&m<=320||!this.bracket.hidden||_>=0&&_<.35,danger:v,rivalMining:f}}project(e){let t=this.point.copy(e).applyMatrix4(this.camera.matrixWorldInverse);t.z=-t.z;let n=this.focal/Math.max(.01,t.z);return t.x=this.halfW+t.x*n,t.y=this.halfH-t.y*n,t}bearing(e,t){let n=this.point.copy(t).sub(e).transformDirection(this.camera.matrixWorldInverse);return Math.hypot(n.x,n.y)<.01&&n.z>0?Math.PI:Math.atan2(n.x,n.y)}radarBearing(e,t){let n=this.point.subVectors(t,e).transformDirection(this.camera.matrixWorldInverse);return Math.atan2(n.x,-n.z)}lockOn(e,t,n){let r=t.rocks[e.target],i=t.pilots[-e.target-2],a=r??i;this.bracket.hidden=!a||a.respawn>0;let o=e.fire!==0;if(this.reticle.classList.toggle(`is-firing`,o&&!this.bracket.hidden&&!(r&&e.fire===2)),this.bracket.hidden)return;let s=this.project(a.pos),c=(r?r.radius:Xe(i))*this.focal/Math.max(1,s.z),l=Math.min(this.halfH*.32,this.halfW*.48,132),u=Math.max(23,Math.min(c*1.08+5,l)),d=c>l||s.y-u<108,f=d?this.aim.x:s.x,p=d?this.aim.y:s.y;this.lock.x=f,this.lock.y=p,this.lock.half=u,bl(this.bracket,f,p),this.bracket.style.width=Math.round(2*u)+`px`,this.bracket.classList.toggle(`is-hostile`,!!i);let m=!!i&&!i.bot&&!n;this.bracket.classList.toggle(`is-peer`,m),this.bracket.style.setProperty(`--lock-x`,f+`px`);let h=!!i&&xl(i,t)>0;this.bracket.classList.toggle(`is-mining`,h),this.bracket.classList.toggle(`is-protected`,!!i?.safe);let g=!!r&&H(r,t),_=r&&r.parent!==void 0,v=!!r&&Ue(r);this.value.hidden=!g,this.bracket.classList.toggle(`is-hot`,g),this.bracket.classList.toggle(`is-chip`,!!_),this.bracket.classList.toggle(`is-big`,v),this.bracket.classList.toggle(`is-rare`,!!r?.rare);let y=_?`Chip`:v?`Big asteroid`:`Asteroid`;Z(this.target,r?y:n?`Rival · `+i.name:i.name),Z(this.price,i?.safe?`Protected`:K(r?We(r,g):Ge(i))),Z(this.range,yl(Math.sqrt(V(e.pos,e.end))));let b=i&&B(i),x=r?r.hp/r.maxHp:(i.hull+i.shield)/(b.hull+b.shield);return this.bracket.style.setProperty(`--remaining`,String(Math.max(0,Math.min(1,x)))),h}covered(e,t,n,r){if(t>this.halfH*1.26&&(r||Math.abs(e-this.halfW)<this.halfH*.63))return!0;let i=this.halfW*2;return e>i-190&&((n||r&&i<=950)&&t<124||!n&&!r&&i>570&&i<=950&&t>this.halfH*2-178)?!0:n&&(e<170&&t>this.halfH*2-200||e>i-160&&t>this.halfH*2-165)}markContacts(e,t,n,r){let{state:i,settings:{cockpit:a},tutorial:o}=e,s=o?.stage===`chip`?i.rocks[o.target]?.parent:void 0,c=0,l=[],u=[];this.bracket.hidden||u.push(this.readout.getBoundingClientRect()),this.reward.hidden||u.push(this.reward.getBoundingClientRect()),u.length===2&&u[0].top<u[1].top&&u.reverse();let d=e=>s!==void 0&&e.parent===s||this.fresh(e,i),f=e=>{let t=this.project(e.pos);return t.z<1?1/0:Math.hypot(t.x-this.aim.x,t.y-this.aim.y)-e.radius*this.focal/t.z},p=i.rocks.filter(e=>!e.respawn&&e.id!==t.target&&V(t.pos,e.pos)<(320+e.radius)**2&&(e.rare||H(e,i)||d(e)||e.parent!==void 0&&this.splits.has(e.parent)&&f(e)<this.halfH*.38)),m=this.placeHint(p,t,i,u),h=(e,r,o,s=!1,d=!1)=>{let f=this.project(e),p=s||o.includes(`is-rare`)&&(!d||o.includes(`is-bonus`)),h=o.includes(`is-attacker`),g=h?18:15,_=f.x+(p?h?44:38:g);if(f.z<1||f.x<g||_>this.halfW*2)return;let v=f.y-r*this.focal/f.z-10,y=v;for(let e of u)if(!(_<e.left||f.x-g>e.right||y+16<e.top||y-16>e.bottom)&&(y=e.top-17,v-y>38))return;if(y<Math.max(100,.25*this.halfH)||y>this.halfH*1.6||this.covered(f.x,y,n,a))return;let b=d&&!p&&this.threat.hidden?Math.max(34,Math.min(42,Math.min(this.halfW,this.halfH)*.08)+10):60;if(Math.hypot(f.x-this.aim.x,y-this.aim.y)<b||!this.bracket.hidden&&_>this.lock.x-this.lock.half&&f.x-g<this.lock.x+this.lock.half&&y>this.lock.y-this.lock.half-15&&y<this.lock.y+this.lock.half+15||!this.waypoint.hidden&&Math.abs(f.x-this.route.x)<this.route.half+(p?24:0)&&Math.abs(y-this.route.y)<(o.includes(`is-normal`)?25:34))return;for(let e=0;e<l.length;e+=2)if(Math.hypot(f.x-l[e],y-l[e+1])<36)return;if(et(i,t,e).distance<Math.sqrt(V(e,t.pos))-r-.1)return;if(!this.hint.hidden&&Math.abs(f.x-this.aim.x)<(d?64:108)&&Math.abs(y-m)<25){if(!d)return;this.hint.hidden=!0}l.push(f.x,y);let x=this.contacts[c++];return x.hidden=!1,x.className=`flight-contact `+o+(s?` is-mining`:``),bl(x,f.x,y),x},g=i.pilots.filter(e=>e!==t&&!e.respawn&&-(e.id+2)!==t.target&&V(t.pos,e.pos)<=102400),_=e=>e===r?3:e.team===t.team?0:xl(e,i);g.sort((e,n)=>_(n)-_(e)||V(t.pos,e.pos)-V(t.pos,n.pos));for(let e of g){if(c>=this.contacts.length-2)break;let n=e.team===t.team?`is-ally`:e===r?`is-rival is-attacker`:`is-rival`;h(e.pos,Xe(e),e.bot?n:n+` is-peer`,e.team!==t.team&&xl(e,i)>0)}let v=c,y,b=1/0,x=!1;p.sort((e,t)=>Number(d(t))-Number(d(e))||We(t,H(t,i))-We(e,H(e,i))||f(e)-f(t));for(let e of p){if(c>=v+2)break;let t=H(e,i),n=!t&&!e.rare&&!d(e);if(n&&x)continue;let r=t?e.rare?`is-bonus is-rare`:`is-bonus`:e.rare?`is-rare`:`is-normal`,a=h(e.pos,e.radius,e.parent===void 0?r:r+` is-chip`,!1,e.parent!==void 0);if(!a)continue;if(n&&(x=!0),!o&&e.parent!==void 0){let t=at(i.rocks,e);t>0&&t<=4&&!i.pilots.some(t=>!t.respawn&&t.fire===1&&t.target===e.id)&&(a.classList.add(`is-expiring`),a.style.setProperty(`--chip-sweep`,(t/4).toFixed(3)))}let s=f(e);s<b&&(y=e,b=s)}for(let e=c;e<this.contacts.length;e++)this.contacts[e].hidden=!0;return y}placeHint(e,t,n,r){if(this.hint.hidden)return 0;let i=Math.min(40,Math.max(21,.068*Math.min(this.halfW,this.halfH)))+11,a=this.aim.y-i,o=this.aim.y+i,s=!1,c=!1;for(let r of e){if(r.parent===void 0)continue;let e=this.project(r.pos);if(e.z<=0)continue;let l=r.radius*this.focal/e.z,u=this.fresh(r,n)||!r.rare&&!H(r,n)?Math.min(64,Math.max(43,this.halfH*.12)):96,d=Math.abs(e.x-this.aim.x);if(d>u+Math.max(l+3,12)||Math.abs(e.y-this.aim.y)>l+i+26||et(n,t,r.pos).target!==r.id)continue;let f=t=>d<u+l+3&&Math.abs(e.y-t)<l+13||d<u+12&&Math.abs(e.y-l-10-t)<24;f(o)&&(s=!0),f(a)&&(c=!0)}return this.hint.classList.toggle(`is-above`,s),s?(this.hint.hidden=c||r.some(e=>e.top<a+16&&e.bottom>a-16&&e.left<this.aim.x+108&&e.right>this.aim.x-108)||!this.waypoint.hidden&&Math.abs(this.route.x-this.aim.x)<this.route.half+108&&Math.abs(this.route.y-a)<36,a):o}guideToBonus(e,t,n,r,i){let a,o=320;for(let i of t.rocks){if(i.respawn||!H(i,t))continue;let s=Math.sqrt(V(i.pos,e.pos))-i.radius;if(s>320)continue;let c=this.project(i.pos),l=c.z>0&&c.x>0&&c.x<this.halfW*2&&c.y>0&&c.y<this.halfH*2&&!this.covered(c.x,c.y,n,r);if(!(!l&&s>o||et(t,e,i.pos).target!==i.id)){if(l){this.guide.hidden=!0;return}a=i,o=s}}if(this.guide.hidden=!a||i,!a)return;let s=vl(a,t);if(i){this.steer(a.pos,o,s,n);return}Z(this.guide.lastElementChild,s.multiplier+`×`);let c=this.bearing(e.pos,a.pos),l=Math.max(90,Math.min(140,this.halfW*.5,this.halfH*.24));this.guide.style.setProperty(`--bearing`,c+`rad`),bl(this.guide,this.aim.x+l*Math.sin(c),this.aim.y-l*Math.cos(c))}steer(e,t,n,r,i=!1,a=!1){if(this.waypoint.hidden=t<=0,t<=0)return;let o=n===`combat`,s=n===`hot`,c=this.project(e),l=c.x-this.halfW,u=c.y-this.halfH;c.z<=0&&Math.hypot(l,u)<1&&(u=this.halfH);let d=this.halfH<270&&(r||this.halfW<=475),f=Math.max(s?108:96,Math.min(150,this.halfH*.27)),p=Math.max(48,this.halfW-(d?218:f)),m=this.halfH*(u>0?.2:d?.37:.52),h=Math.max(Math.abs(l)/p,Math.abs(u)/m),g=h>1||c.z<=0;g&&(l/=h,u/=h);let _=Math.atan2(l,-u);l+=this.halfW,u+=this.halfH;let v=r&&this.halfW<=324&&this.halfH>250;v&&(u=Math.max(u,181));let y=!this.bracket.hidden&&Math.abs(this.lock.x-l)<Math.max(this.lock.half+98,204)&&Math.abs(this.lock.y-u)<this.lock.half+68;if(y&&!o&&!this.value.hidden){this.waypoint.hidden=!0;return}let b=Math.hypot(l-this.aim.x,u-this.aim.y)<Math.min(i?90:178,this.halfH*.55),x=s&&!d&&!r&&u>this.aim.y,S=a||y||o&&!i||(!g||x)&&b||s&&Math.abs(l-this.aim.x)<f+24&&Math.abs(u-this.aim.y)<40||!this.hint.hidden&&Math.abs(l-this.aim.x)<162&&Math.abs(u-this.aim.y-36)<48;if(S){l=this.halfW;let e=s&&this.splits.size>0&&this.bracket.hidden;u=this.halfH*(y||e?.49:.58),v&&(u=Math.max(u,e?135:181))}let C=i||!o&&g;if(S&&!this.bracket.hidden){let e=this.lock.y-this.lock.half-(d||this.halfW<=324?46:62);u=v&&e<181?Math.max(this.halfH*1.16,this.aim.y+46):Math.min(u,e)}this.waypoint.classList.toggle(`is-forward`,S&&!C),this.waypoint.classList.toggle(`is-edge`,C),this.waypoint.classList.toggle(`is-return`,o),this.waypoint.classList.toggle(`is-zone`,s),this.waypoint.classList.toggle(`is-hostile`,n===`rival`),this.waypoint.style.setProperty(`--bearing`,_+`rad`),Z(this.destination,typeof n==`string`?pl[n]:n.multiplier>1?`${n.multiplier}× ${n.ore}`:n.ore),Z(this.distance,o?Math.ceil(t)+` m`:yl(t)),this.route.x=l,this.route.y=u,this.route.half=f,bl(this.waypoint,l,u)}scan(e,t){let n=this.radar,r=Math.round(152*Math.min(2,window.devicePixelRatio||1));n.canvas.width!==r&&(n.canvas.width=n.canvas.height=r),n.setTransform(r/152,0,0,r/152,r/2,r/2),n.clearRect(-76,-76,152,152),yn(n,this.camera,e,t)}},Cl=`
  <div class="lesson" data-hud="tutorial" hidden>
    <div class="lesson-brief">
      <div class="lesson-header">
        <span><span>First flight </span><b data-hud="step"></b>/5</span>
        <span><span data-hud="lesson"></span><span class="lesson-rare"> · Rare 3×</span></span>
        <span>Practice <b data-hud="practiceCash"></b></span>
      </div>
      <div role="status">
        <div class="lesson-task"><span data-hud="task"></span><i class="bonus-mark" data-hud="taskMark" role="img" aria-label="the gold chevrons" hidden></i></div>
        <div class="lesson-action" data-hud="action"></div>
      </div>
    </div>
    <div class="lesson-tools">
      <button type="button" aria-label="Recenter ship" aria-describedby="practice-only" data-flight="reset">
        <kbd>T</kbd><span>Recenter<small id="practice-only">Practice only</small></span>
      </button>
    </div>
  </div>`,wl={mine:1,chip:2,duel:3,return:4,hot:5,done:5},Tl={mine:`Big asteroid · ${K(sl.big)}`,chip:`Chip · ${K(sl.chip)}`,duel:`Rival mined 3 rocks`,return:`After a loss`,hot:`Hot 2×`,done:`Flight complete`};function El(e,t,n,r,i,a,o){let{stage:s,target:c,distance:l}=t,u=c===-1,d=wl[s]-Number(u&&s!==`done`),f=!u&&n.target===c,p=l>320,m=s===`duel`,h=!m&&n.fire===2,g,_,v=Tl[s],y=``;if(u){let e=K(t.lastCash);s===`chip`?(v=`Last hit`,g=`Big asteroid split · +${e}`,_=`The last hit pays you and your team.`):m?(v=`Last hit`,g=`Chip mined · +${e}`,_=`Other pilots who cut it get ${K(Re)}.`):s===`return`?(v=`Rival keeps cash`,g=`Bounty · +${e}`,_=`Mining raises your bounty each life.`):(g=`Blue ore in hot zone · 6× · +${e}`,_=`The first team to ${K(Ie)} wins.`)}else p?(g=s===`return`&&i?`Fly back from the No Man Zone`:s===`return`&&!n.fire?`Get within 320 m of the asteroid`:`Out of range · Get within 320 m`,a&&s===`return`&&i?_=o?`Drag to follow the blue arrow.`:`Mouse or arrows · Follow the blue arrow.`:a?_=o?`Drag toward the marker.`:`Use the mouse or arrow keys to turn.`:(y=`boost`,_=o?`<kbd>Boost</kbd> to fly. Release to coast. Center the stick to brake.`:`<kbd>W</kbd> or <kbd>Shift</kbd> to fly. Release to coast. <kbd>X</kbd> to brake.`)):f?m?(v=`Bounty · ${K(sl.bounty)}`,y=`pulse`,n.fire===2?(g=`Track the rival ship`,_=o?`Keep firing. Drag as it moves.`:`Keep firing. Turn as it moves.`):(g=n.fire===1?`Pulses hit ships harder`:`Destroy the rival ship`,_=o?`Hold <kbd>Pulse</kbd> and follow the ship.`:`Hold <kbd>Right click</kbd> or <kbd>R</kbd> to fire pulses.`)):(y=`cutter`,h?(g=`Pulses cannot mine`,_=o?`Release <kbd>Pulse</kbd>. Hold <kbd>Mine</kbd>.`:`Stop firing pulses. Hold <kbd>F</kbd> to mine.`):s===`mine`?(g=`Break the asteroid to mine it`,_=o?`Hold <kbd>Mine</kbd> until it breaks.`:`Hold <kbd>Left click</kbd> or <kbd>F</kbd> to cut.`):s===`chip`?(g=`Mine one of the chips`,_=o?`Hold <kbd>Mine</kbd> again.`:`Hold <kbd>Left click</kbd> or <kbd>F</kbd> again.`):(g=`Mine the blue rock under`,_=`Hold ${o?`<kbd>Mine</kbd>`:`<span class="lesson-mouse"><kbd>Left click</kbd> or </span><kbd>F</kbd>`}. The hot zone moves in matches.`)):(g=m?`Aim at the rival ship`:h?`Pulses cannot mine`:s===`chip`?`Aim at either chip`:`Aim at the asteroid`,_=o?`Drag to aim.`:`Use the mouse or arrow keys to aim.`,(s===`chip`||m)&&t.elapsed>=9&&(_=o?`Drag to aim or tap Recenter.`:`Use the mouse or arrows. <kbd>T</kbd> recenters.`));let b=e.tutorial;b.dataset.stage!==s&&(b.dataset.stage=s),b.dataset.control!==y&&(b.dataset.control=y),b.classList.toggle(`is-result`,u),b.style.setProperty(`--step`,String(d)),Z(e.step,d),Z(e.practiceCash,K(r)),Z(e.lesson,v),Z(e.task,g),e.taskMark.hidden=s!==`hot`||!f||h,e.action.innerHTML!==_&&(e.action.innerHTML=_)}var Dl=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 116 112">
  <g fill="#ff6b34">
    <path d="M12 73A46 46 0 0 1 85 19L53 42 57 29Z"/>
    <path d="M31 94A46 46 0 0 0 105 40L69 66 73 54Z"/>
    <path d="M0 111 64 36 61 47 116 0 51 77 54 65Z"/>
  </g>
</svg>
`,Ol={single:`<path d="M12 2 22 21l-10-4-10 4Z M12 11v6"/>`,multiplayer:`<circle cx="9" cy="8" r="4"/><path d="M2 20v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1M16 4a4 4 0 0 1 0 8m2 2a5 5 0 0 1 4 5v1"/>`,hangar:`<path d="M2 20V8l10-5 10 5v12h-4V10H6v10Z M9 13h6m-6 3h6m-6 3h6"/>`,settings:`<path d="M10 2h4l.6 2.3 2 .9 2.1-1.3 2.5 3.4-1.8 1.8.6 2.2 2 1.2-.8 4-2.5-.1-1.5 1.7.4 2.5-3.8 1.4-1.8-1.9-1.8 1.9-3.8-1.4.4-2.5-1.5-1.7-2.5.1-.8-4 2-1.2.6-2.2-1.8-1.8 2.5-3.4 2.1 1.3 2-.9Z"/><circle cx="12" cy="12" r="3.5"/>`,pilot:`<path d="M4 13V9a8 8 0 0 1 16 0v4l-2 2-1 5-5 2-5-2-1-5Z M5 9h14l-2 5-5 1-5-1Z M9.5 18h5"/>`,credits:`<ellipse cx="12" cy="6" rx="9" ry="3.5"/><path d="M3 6v12a9 3.5 0 0 0 18 0V6M3 12a9 3.5 0 0 0 18 0"/>`,ore:`<path d="m3 8 7-6 9 4 3 9-8 7-10-4Z M3 8l9 3 7-5m-7 5 2 11"/>`,edit:`<path d="m14 5 3-3 5 5-3 3m-5-5L3 16l-1 6 6-1 11-11m-5-5 5 5"/>`,download:`<path d="M3 15v6h18v-6M12 2v13m-5-5 5 5 5-5"/>`,upload:`<path d="M3 15v6h18v-6M12 16V3M7 8l5-5 5 5"/>`,controls:`<rect x="2" y="5" width="20" height="14" rx="1"/><path d="M5 9h2m2 0h2m2 0h2m2 0h2M5 12h2m2 0h2m2 0h2m2 0h2M8 15h8"/>`,back:`<path d="m15 5-7 7 7 7"/>`,next:`<path d="m9 5 7 7-7 7"/>`,enter:`<path d="M4 12h16M14 6l6 6-6 6"/>`,close:`<path d="m5 5 14 14m0-14L5 19"/>`,resume:`<path d="M6 3v18l15-9Z"/>`,leave:`<path d="M12 3H3v18h9M9 12h13m-5-5 5 5-5 5"/>`,link:`<path d="m8 10-3 3a4.2 4.2 0 0 0 6 6l3-3m2-2 3-3a4.2 4.2 0 0 0-6-6l-3 3m-1 7 6-6"/>`,replay:`<path d="M4 11a8 8 0 1 1 2 7M4 5v6h6"/>`,check:`<path d="m4 12 5 5L20 6"/>`,plus:`<path d="M3 12h18M12 3v18"/>`};function Q(e){return`<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linejoin="round">${Ol[e]}</svg>`}function kl(e){return`<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" viewBox="0 0 32 32" fill="currentColor">${e===0?`<path d="M1 22a15 15 0 0 1 30 0h-4a11 11 0 0 0-22 0Zm7 0a8 8 0 0 1 16 0ZM3 25h26l-3 3H6Z"/>`:`<path d="m0 4 12 6 4 13 4-13 12-6-6 14-4-4-6 16-6-16-4 4Zm16 11-3-9 3-4 3 4Z"/>`}</svg>`}var Al={B:`M0 0H59L69 10V30L62 37L71 46V66L61 76H0ZM19 16V30H50V16ZM19 45V60H52V45Z`,E:`M0 0H66L56 16H0ZM0 30H56V45H19V60H66L56 76H0Z`,L:`M0 0H19V59H64L54 76H0Z`,T:`M0 0H70L60 17H42V76H23V17H0Z`,R:`M0 0H60L70 10V37L59 48H51L72 76H49L29 48H19V76H0V31H51V16H0Z`,A:`M0 76L29 0H54L82 76H61L56 61H25L20 76ZM31 45H51L41 16Z`,K:`M0 0H19V29H29L50 0H73L44 37L74 76H50L29 47H19V76H0Z`,S:`M12 0H71L60 16H19V30H59L70 41V65L59 76H0L11 60H51V46H11L0 35V12Z`},jl=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1076 112" aria-hidden="true">
  ${Dl.replace(/<\/?svg\b[^>]*>/g,``)}
  <g transform="translate(149 18) skewX(-11)" fill="currentColor" fill-rule="evenodd">
    ${[...`BELTBREAKERS`].map((e,t)=>`<path transform="translate(${[0,81,155,214,293,374,456,524,616,699,775,856][t]} 0)" d="${Al[e]}"/>`).join(``)}
  </g>
</svg>`;function Ml(e){let t=Math.max(0,Math.ceil(e));return String(Math.floor(t/60)).padStart(2,`0`)+`:`+String(t%60).padStart(2,`0`)}function Nl(e){return`<span>${kl(e)}<i>${R[e]}</i><b></b></span>`}var Pl=class{element=document.createElement(`section`);time;totals;cash=[-1,-1];seconds=-1;constructor(){this.element.className=`live-race`,this.element.ariaLabel=`Team totals and time remaining`,this.element.innerHTML=`${Nl(0)}<time role="timer" aria-label="Time remaining"></time>${Nl(1)}`,this.time=this.element.querySelector(`time`),this.totals=this.element.querySelectorAll(`b`)}update({left:e,teamCash:t}){for(let e=0;e<t.length;e++)this.cash[e]!==t[e]&&(this.cash[e]=t[e],this.totals[e].textContent=K(t[e]));let n=Math.max(0,Math.ceil(e));n!==this.seconds&&(this.seconds=n,this.time.dateTime=`PT${n}S`,this.time.textContent=Ml(n))}};function Fl(e,t){let n=e.pilots.filter(e=>e.team===t).map(t=>{let n=Ke(e,t);return{pilot:t,rank:0,cash:t.earned-n,bonus:n}});return n.sort((e,t)=>t.cash-e.cash||t.pilot.mined-e.pilot.mined||t.pilot.kills-e.pilot.kills||e.pilot.deaths-t.pilot.deaths||e.pilot.id-t.pilot.id),n.forEach((e,t)=>{e.rank=t+1}),n}function Il(e){return`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="${e}"/></svg>`}var Ll=Il(`M12 2 21 5v6q0 7-9 11Q3 18 3 11V5Z M6 8l6 2 6-2`),Rl=Il(`m12 3 9 5-9 5-9-5Z M3 12l9 5 9-5M3 16l9 5 9-5`),zl=Il(`m5 17 7-6 7 6M5 10l7-6 7 6M12 15v7`),Bl=Q(`ore`),Vl=Il(`M3 9l8-6 5 1-3 5-10 4Zm6 12 3-7 8-7 1 4-5 8Z`),Hl=Il(`M2 7h5l2-3h6l2 3h5v13H2Z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0`),Ul=Il(`M8 3v18M10 3v18M14 3v18M16 3v18`),Wl=Il(`M3 5h18M3 12h18M3 19h18`),Gl=[0,1];function Kl(e){return`<div class="match-side side-${e}" data-hud="team${e}">
    ${kl(e)}<span>${R[e]}</span><b data-hud="teamCash${e}"></b>
    <i><i data-hud="track${e}"></i></i>
  </div>`}function ql(e,t){return`<div class="flight-meter meter-${e}">
    ${t}<span>${e}</span><i><i data-hud="${e}Bar"></i></i><b data-hud="${e}"></b>
  </div>`}function Jl(){let e=(e,t,n,r=``)=>`<button data-flight="${e}" type="button" aria-label="${t}">${n}${r}</button>`;return`<div class="flight-touch">
    ${e(`pause`,`Pause`,Ul)}
    ${e(`scores`,`Hold to view standings`,Il(`M4 20V10h3v10Zm7 0V4h3v16Zm7 0v-7h3v7Z`))}
    ${e(`view`,`Switch camera`,Hl)}
    <div class="flight-stick">
      ${e(`move`,`Flight stick`,`<i></i>`)}
      ${e(`boost`,`Boost`,zl,`Boost`)}
      ${e(`up`,`Ascend`,Il(`M5 15l7-7 7 7`))}
      ${e(`down`,`Descend`,Il(`M5 9l7 7 7-7`))}
    </div>
    <div class="flight-triggers">
      ${e(`cutter`,`Mine asteroid`,Bl,`Mine`)}
      ${e(`pulse`,`Fire pulses`,Vl,`Pulse`)}
    </div>
  </div>`}var Yl=`
  <div class="sight">
    <svg viewBox="0 0 80 80" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">
      <defs><g id="aim-mark">
        <path d="M22 30a21 21 0 0 0 0 20M58 30a21 21 0 0 1 0 20M7 40h8m50 0h8M40 11v6"/>
        <circle cx="40" cy="40" r="2" fill="currentColor"/>
      </g></defs>
      <use href="#aim-mark" stroke="#010d1a" stroke-width="3.5" opacity=".8"/>
      <use href="#aim-mark"/>
      <path class="sight-burst" d="M28 28l7 7m10 10 7 7m-24 0 7-7m10-10 7-7"/>
    </svg>
    <span class="sight-hint" hidden><span></span><i class="bonus-mark" role="img" aria-label="the gold chevrons"></i></span>
  </div>
  <div class="sight-lock" hidden>
    <i></i><i></i><i></i><i></i>
    <div class="sight-info">
      <div>${Bl}<b class="sight-value">Hot 2×</b><b class="sight-rare">Rare 3×</b><span class="sight-peer">Peer</span><span class="sight-label"></span><b class="sight-price"></b><span class="sight-range"></span><span class="sight-tip">Hold LMB / F</span></div>
      <div class="sight-life"></div>
    </div>
  </div>
  <div class="route" hidden>
    <i></i>
    <div><span class="route-action">Fly to</span><span class="route-name"></span><b class="route-distance"></b></div>
  </div>
  <div class="ore-guide" hidden><i>${Il(`m5 12 7-6 7 6M5 18l7-6 7 6`)}</i><b></b></div>
  ${`<i class="flight-contact" hidden><span></span>${Bl}</i>`.repeat(7)}
  <div class="incoming" hidden><i></i></div>
`,Xl=`
  <div class="flight-radar">
    <svg viewBox="0 0 152 152" aria-hidden="true" fill="none" stroke="currentColor">
      <circle cx="76" cy="76" r="71"/>
      <circle cx="76" cy="76" r="65" stroke-dasharray="1 7.5" stroke-width="3"/>
      <circle cx="76" cy="76" r="36" opacity=".42"/>
      <path d="M76 4v131M8 76h136" opacity=".36" stroke-dasharray="2 4"/>
      <path d="M33 21l43 55 43-55" opacity=".85"/>
      <path d="M68 4h16l-8 5Z" fill="white" stroke="none"/>
      <path d="M3 76h7m132 0h7M76 142v7" stroke-width="2"/>
    </svg>
    <canvas aria-label="Radar. Forward is up. Red triangles mark rivals and teal dots mark allies."></canvas>
    ${Q(`single`)}
  </div>
`;function Zl(e){return`<div class="flight-team side-${e}">
    <h3>${kl(e)}${R[e]}
      <span class="team-mined"><b data-hud="total${e}"></b> mined</span>
      <span class="team-total" data-hud="totalCash${e}"></span>
    </h3>
    <div><b></b><span>Pilot</span><i></i><small>Ship</small><span>Mined</span><span>Kills</span><span>Lost</span><span>Earned</span></div>
    <ol>${`<li><b></b><span></span><i></i><small></small><span></span><span></span><span></span><strong></strong></li>`.repeat(20)}</ol>
  </div>`}var Ql=`
  ${Cl}
  <div class="match-strip">
    ${Kl(0)}
    <div class="match-center"><b data-hud="clock"></b><span><i>First to </i>${K(Ie)}</span></div>
    ${Kl(1)}
    <div class="match-account">Earned <b data-hud="earned"></b></div>
  </div>
  <div class="flight-action">
    ${Yl}
    <div class="flight-vitals">
      <div class="flight-readout">
        <b data-hud="speed"></b><small>m/s</small><strong data-hud="travel"></strong>
        <span>${Bl}<span data-hud="mined"></span></span>
      </div>
      ${ql(`shield`,Ll)}${ql(`hull`,Rl)}${ql(`boost`,zl)}
      <div class="flight-handling"><kbd>X</kbd> Brake <kbd>Q/E</kbd> Roll</div>
    </div>
    <div class="flight-nav">
      <div class="flight-location">
        <span data-hud="zone"></span><b data-hud="zoneInfo"></b>
        <b class="flight-bonus" data-hud="zoneBonus" hidden>Hot bonus <em class="side-0" data-hud="leg0"></em> / <em class="side-1" data-hud="leg1"></em></b>
        <b data-hud="nextZone" hidden></b>
      </div>
      ${Xl}
    </div>
    <div class="flight-intro" data-hud="intro">
      <span><kbd>WASD</kbd> Fly</span>
      <span class="intro-mine"><kbd>LMB</kbd> Mine</span>
      <span><kbd>RMB</kbd> Attack</span>
      <span><kbd>V</kbd> View</span>
      <span><kbd>Shift</kbd> Boost</span>
      <span><kbd>Tab</kbd> Standings</span>
      <span><kbd>Esc</kbd> <span data-hud="escape">Pause</span></span>
    </div>
    <div class="flight-prompt" data-hud="prompt" role="status"></div>
    <div class="flight-reward" data-hud="reward" role="status" hidden>
      <div><b data-hud="gain"></b><span data-hud="achievement"></span><strong data-hud="detail"></strong></div>
      ${`<div><b></b><span></span><strong></strong></div>`.repeat(2)}
      <small data-hud="earlier" hidden></small>
    </div>
    <div class="flight-warning" data-hud="warning" role="status"></div>
    <div class="flight-recap" data-hud="recap" hidden><span data-hud="lastLoss"></span><b data-hud="lastAssist"></b></div>
  </div>
  <div class="flight-loss">
    ${Rl}<h2>Ship lost</h2><p data-hud="killer"></p>
    <div>Relaunch in <b data-hud="delay"></b></div>
  </div>
  ${Jl()}
  <div class="flight-board" data-hud="standings" hidden>
    <h2>Standings<span data-hud="room"></span></h2>
    <div>${Gl.map(Zl).join(``)}</div>
    <p data-hud="flightStatus">
      <span data-hud="rules">First to ${K(Ie)} · Blue ore 3× · Hot zone rocks 2×</span>
      <span data-hud="statusMessage"></span><b data-hud="statusDetail"></b>
    </p>
  </div>
`,$l=class{root;ui={};lines;receiptRows;scope;velocity=new I;inverse=new o;seed;start=0;paid=0;cuts=0;kills=0;attacker=-1;alertUntil=0;bearingUntil=0;brokeUntil=0;impactUntil=0;shotUntil=0;lastPulse;pulseTip;rewards=[];lastGain=-1;losses=0;lastLoss=-1;cause=``;recapUntil;lastAssist;lossAssist=0;nextTable=0;constructor(e){this.root=e,e.hidden=!0,e.innerHTML=Ql;for(let t of e.querySelectorAll(`[data-hud]`))this.ui[t.dataset.hud]=t;this.ui.pause=e.querySelector(`[data-flight="pause"]`),this.receiptRows=Array.from(this.ui.reward.querySelectorAll(`div`)),this.lines=Gl.map(t=>Array.from(e.querySelectorAll(`.flight-team.side-${t} li`))),this.scope=new Sl(e)}resetFlight(){this.seed=void 0}play(e,t,n,r){if(e.state.left<=0){this.hide();return}let{state:i,localId:a,settings:o,tutorial:s}=e;s&&(n=!1);let c=i.pilots[a],{ui:l,root:u}=this;if((this.seed!==i.seed||i.time<this.start-1)&&(this.seed=i.seed,this.start=i.time,this.cuts=this.kills=this.paid=0,this.lastGain=-1,this.losses=this.lossAssist=0,this.recapUntil=this.lastAssist=void 0,this.cause=``,this.scope.reset(),this.rewards.length=0,l.reward.classList.remove(`is-aside`),this.alertUntil=this.bearingUntil=this.brokeUntil=this.impactUntil=0,this.shotUntil=this.nextTable=0,this.lastPulse=void 0,this.pulseTip=void 0,this.lastLoss=-1,Z(l.killer,``)),this.feedback(e,c),e.paused){this.hide();return}u.hidden=!1,u.classList.toggle(`is-tutorial`,!!s),l.tutorial.hidden=!s;let d=document.documentElement.classList.contains(`touch`),f=!s&&r!==void 0,p=f?`Flight menu`:`Pause`;l.pause.ariaLabel!==p&&(l.pause.ariaLabel=p,l.pause.innerHTML=f?Wl:Ul,Z(l.escape,f?`Menu`:`Pause`)),u.classList.toggle(`is-touch`,d),u.classList.toggle(`is-quiet`,o.reducedMotion),u.classList.toggle(`is-cockpit`,o.cockpit),u.classList.toggle(`is-down`,c.respawn>0),u.classList.toggle(`is-scores`,n),Z(l.clock,Ml(i.left)),Z(l.earned,K(c.earned));for(let e of Gl){let t=i.teamCash[e];l[`team`+e].classList.toggle(`is-home`,e===c.team),Z(l[`teamCash`+e],K(t)),l[`track`+e].style.transform=`scaleX(${Math.min(1,t/Ie)})`}if(n&&(l.standings.hidden||i.time>=this.nextTable)){Z(l.room,r===void 0?`Solo`:r?`Room `+r:`Invites unavailable`);for(let e of Gl)Z(l[`total`+e],i.fractures[e]),Z(l[`totalCash`+e],G(i.teamCash[e])),Fl(i,e).forEach(({pilot:t,rank:n,cash:r})=>{let i=this.lines[e][n-1],o=t.id===a;i.classList.toggle(`is-local`,o),i.classList.toggle(`is-peer`,!o&&!t.bot),i.classList.toggle(`is-away`,t.respawn>0),[n,t.name,t.bot?`AI`:o?`You`:`Peer`,z[t.ship].name,t.mined,t.kills,t.deaths,K(r)].forEach((e,t)=>Z(i.children[t],e))});this.nextTable=i.time+.2}if(l.standings.hidden=!n,l.recap.hidden=!0,n){this.tableStatus(c,i.time,d?p:`Esc`);return}if(c.respawn>0){Z(l.delay,c.respawn.toFixed(1)+` s`);return}let m=i.time-this.start,h=!s&&!c.deaths&&m<15&&(m<8||!c.mined||!c.kills),g=h&&!c.mined,_=i.time<this.bearingUntil?i.pilots[this.attacker]:void 0,v=this.rewards.some(e=>e.bonus),{fromBelt:y,fromHot:b,turn:x,hotBearing:S,nextGap:C,nextBearing:w,engaged:T,danger:E,rivalMining:ee}=this.scope.update(e,t,_,d,g,v);this.vitals(c,i.time);let D=y>0,O=b<=0;if(u.classList.toggle(`over-bonus`,O),Z(l.zone,D?`No Man Zone`:O?`Hot zone`:`Combat zone`),l.zoneInfo.classList.toggle(`has-bearing`,S!==void 0),l.zoneBonus.hidden=!!s||C!==void 0,l.nextZone.hidden=!!s||C===void 0,s){Z(l.zoneInfo,`First flight`),l.intro.hidden=l.prompt.hidden=l.warning.hidden=!0,El(l,s,c,i.teamCash[c.team],D,x,d);return}let k=Math.ceil((xt(i.time)+1)*35-10-i.time-1e-8);if(S!==void 0&&l.zoneInfo.style.setProperty(`--bearing`,S+`rad`),D&&S===void 0?Z(l.zoneInfo,k>0?`Hot zone moves in ${k} s`:`Hot zone moving`):O||!D&&C!==void 0&&k>0?Z(l.zoneInfo,k>0?`2× · Moves in ${k} s`:`2× · Zone moving`):Z(l.zoneInfo,`2× ${k>0?`hot zone`:`zone moving`} · ${Math.ceil(b)} m`),C===void 0)for(let e of Gl)Z(l[`leg`+e],K(i.hotZone.bonus[e]));else Z(l.nextZone,C>0?`Next ${Math.ceil(C)} m`:`Next stop here`),l.nextZone.classList.toggle(`has-bearing`,C>0),C>0&&l.nextZone.style.setProperty(`--bearing`,w+`rad`);let A=``,j=this.pulseTip;if(j!==null){let e=i.pilots[-c.target-2],t=e&&!e.safe&&!e.respawn&&!E&&l.warning.hidden;j&&i.time>=j.at?!t||j.target!==c.target||c.fire===2||i.time-j.at>=2.4?this.pulseTip=null:A=(ee?`Miner · `:``)+(d?`Hold Pulse for stronger hits`:`R / RMB · Pulses hit harder`):!t||c.fire!==1?this.pulseTip=void 0:j?.target!==c.target&&(this.pulseTip={target:c.target,at:i.time+.35})}c.target>=0&&c.fire===2?A=d?`Release Pulse · Hold Mine`:`Release R / RMB · Hold F / LMB`:D&&!T&&(!c.fire||y>320)?A=x?d?`Drag to follow the blue arrow`:`Mouse or arrows · Follow the blue arrow`:y<=320?d?`Push stick up to enter`:`Hold W to enter combat zone`:d?`Hold Boost to return`:`Hold W to return  ·  Shift to boost`:!D&&g&&d&&!c.fire&&c.target>=-1&&(A=`Drag to steer  ·  Hold Mine`),l.intro.hidden=!h||d||!!A||!!E,Z(l.prompt,A),l.prompt.hidden=!A||!!E,this.losses&&i.time-this.lastLoss<8&&(this.recapUntil??=i.time+2.4,(!D||T||i.time<this.alertUntil||this.lastGain>this.lastLoss)&&(this.recapUntil=0),i.time<this.recapUntil&&l.reward.hidden&&(Z(l.lastLoss,`Last loss · `+(this.cause||`Hull breached`)),Z(l.lastAssist,this.lossAssist?`Assist `+K(this.lossAssist):``),l.recap.hidden=!1))}tableStatus(e,t,n){let{ui:r}=this,i=``,a=``,o=t<this.alertUntil||e.hull<B(e).hull*.3;e.respawn?(i=r.killer.textContent||`Ship lost`,a=`Relaunch in `+e.respawn.toFixed(1)+` s`):o?(i=t<this.impactUntil?`Asteroid impact`:t<this.alertUntil?`Taking fire`:`Hull critical`,a=`Hull `+Math.ceil(e.hull)+` · Shield `+Math.ceil(e.shield)):this.losses&&t-this.lastLoss<8&&Math.hypot(e.pos.x,e.pos.y,e.pos.z)>640&&(i=`Relaunched · No Man Zone`,a=this.cause?`Last loss · `+this.cause:``),r.rules.hidden=!!i,r.flightStatus.classList.toggle(`is-alert`,!!e.respawn||o),Z(r.statusMessage,i||`${n} → Hangar · Changes on next launch`),Z(r.statusDetail,a)}vitals(e,t){let{ui:n}=this,r=B(e),i=Math.hypot(e.vel.x,e.vel.y,e.vel.z);Z(n.speed,Math.round(i));let{x:a,y:o,z:s}=this.velocity.copy(e.vel).applyQuaternion(this.inverse.copy(e.rot).invert()),c=Math.abs(s)>Math.max(Math.abs(a),Math.abs(o))?s>0?`Aft`:`Fwd`:Math.abs(a)>Math.abs(o)?a>0?`Right`:`Left`:o>0?`Up`:`Down`;Z(n.travel,i<2?``:c),Z(n.mined,e.mined),Z(n.shield,Math.ceil(e.shield)),Z(n.hull,Math.ceil(e.hull)),Z(n.boost,Math.round(e.energy*100)+`%`),n.hullBar.style.transform=`scaleX(${e.hull/r.hull})`,n.shieldBar.style.transform=`scaleX(${e.shield/r.shield})`,n.boostBar.style.transform=`scaleX(${e.energy})`,this.root.classList.toggle(`is-boosting`,e.boost);let l=e.hull<r.hull*.3;this.root.classList.toggle(`is-critical`,l);let u=t<this.impactUntil&&!e.safe&&!l,d=t<this.alertUntil&&i<10&&e.shield>0&&e.shield<=r.shield/3,f=e.safe>0?`Launch shield`:l?`Hull critical`:u?e.shield>0?`Asteroid impact`:`Asteroid impact · Shield down`:t<this.brokeUntil?`Shield down`:d?`Shield low`:``;n.warning.hidden=!f,n.warning.classList.toggle(`is-safe`,e.safe>0),n.warning.classList.toggle(`is-impact`,u),Z(n.warning,f)}reward(e,t,n,r){let i=this.rewards.findIndex(t=>t.source===e),a=i<0?void 0:this.rewards.splice(i,1)[0],o=e===`assist`?t/Re:1,s={source:e,cash:t,count:o,detail:n,until:r+(e===`bounty`?2.4:1.65)};return a&&a.until>r&&(a.detail===n&&a.cash/a.count===t/o?(s.count+=a.count,s.cash+=a.cash,s.earlier=a.earlier):e===`mine`&&(s.earlier={count:a.count+(a.earlier?.count??0),cash:a.cash+(a.earlier?.cash??0)})),this.rewards.unshift(s),this.lastGain=r,s}showRewards(e){let{reward:t,earlier:n}=this.ui;for(let t=this.rewards.length-1;t>=0;t--)this.rewards[t].until<=e&&this.rewards.splice(t,1);if(t.hidden=!this.rewards.length,t.hidden){t.classList.remove(`is-aside`);return}let r=this.rewards[0].earlier;n.hidden=!r||this.rewards.length>1,r&&Z(n,`${r.count} earlier ${r.count===1?`cut`:`cuts`} · ${K(r.cash)}`);for(let e=0;e<this.receiptRows.length;e++){let t=this.receiptRows[e],n=this.rewards[e];if(t.hidden=!n,!n){t.dataset.source&&delete t.dataset.source;continue}let{source:r,cash:i,count:a,detail:o}=n,s=r===`bounty`?`Bounty`:r===`assist`?`Mining assist`:`Last hit`,c=r===`bounty`?`Bounties`:s+`s`;t.dataset.source!==r&&(t.dataset.source=r),Z(t.children[0],`+`+K(i)),Z(t.children[1],a===1?s:a+` `+c),Z(t.children[2],o)}}feedback(e,t){let{ui:n,root:r}=this,{state:i,events:a}=e,o=i.time;t.deaths>this.losses&&(this.losses=t.deaths,this.pulseTip&&=o>=this.pulseTip.at?null:void 0,this.lastLoss=o,this.cause=``,this.recapUntil=void 0,this.lossAssist=this.lastAssist&&this.lastAssist.until>o-.8?this.lastAssist.cash:0,Z(n.killer,`Hull breached`),this.scope.reset()),t.respawn&&(this.lastLoss=o);for(let r of a){let a=r.actor===t.id,s=r.target===-(t.id+2);if(a&&r.kind===`pulse`&&(this.lastPulse=r),a&&r.kind===`hit`&&!(r.target>=0&&t.fire===2)&&(this.shotUntil=o+.12),s&&r.kind===`kill`){let e=i.pilots[r.actor];this.cause=a?`Asteroid collision`:e?.name||`Hull breached`,Z(n.killer,!a&&e?`Destroyed by `+this.cause:this.cause)}if(!e.tutorial&&a&&!s&&r.cash){if(this.paid+=r.cash,r.kind===`mine`){this.cuts++;let e=i.rocks[r.target],t=e.parent===void 0?Ue(e)?`Big`:`Asteroid`:`Chip`,n=r.rare??e.rare,a=t+(r.hot?` · Hot 2×`:``)+(n?` · Rare 3×`:``);Ue(e)&&r.time>this.lastLoss&&this.scope.split(e.id,r.time),this.reward(`mine`,r.cash,a,o).bonus=r.hot||n}else if(r.kind===`kill`){this.kills++;let e=i.pilots[-r.target-2],t=this.lastPulse?.time===r.time&&this.lastPulse.target===r.target,n=r.time>this.lastLoss?(t?`Pulse`:`Cutter`)+` · `+e.name:``;this.reward(`bounty`,r.cash,n,o)}}s&&r.kind===`shield`&&(this.brokeUntil=o+1.5),s&&!a&&(r.kind===`hit`||r.kind===`shield`)&&(t.safe||(this.alertUntil=o+.8),this.attacker=r.actor,this.bearingUntil=o+(o<this.brokeUntil?2.4:1.8)),a&&r.kind===`collision`&&!t.safe&&(this.alertUntil=o+.8,this.impactUntil=o+1.5),a&&r.kind===`spawn`&&(this.bearingUntil=this.impactUntil=0,this.lastLoss=o)}if(!e.tutorial&&this.cuts===t.mined&&this.kills===t.kills&&t.earned>this.paid&&(this.lastAssist=this.reward(`assist`,t.earned-this.paid,``,o),t.respawn&&(this.lossAssist=this.lastAssist.cash),this.paid=t.earned),o<=this.lastLoss){for(let e of this.rewards)e.source===`bounty`&&(e.detail=``);n.reward.classList.remove(`is-aside`)}this.showRewards(o),r.classList.toggle(`has-gain`,o-this.lastGain<.12),r.classList.toggle(`is-hitting`,o<this.shotUntil),r.classList.toggle(`is-hit`,o<this.alertUntil)}hide(){this.root.hidden=!0,this.root.classList.remove(`is-tutorial`),this.ui.tutorial.hidden=this.ui.standings.hidden=!0}dispose(){this.root.replaceChildren()}};function eu(e,t){if(e.left!==0||!t||t.time!==e.time)return;let[n,r]=e.teamCash;if(n===r||Math.max(n,r)<1e8)return;let i=n>r?0:1,a=e.pilots[t.actor],{cash:o,target:s}=t;if(a?.name&&a.id===t.actor&&!(o===void 0||o<=0||!Number.isSafeInteger(o))){if(t.kind===`mine`){let{hot:n,rare:r}=t;return!e.rocks[s]||n===void 0||r===void 0?void 0:a.team===i?{kind:`mine`,pilot:a,cash:o,hot:n,rare:r}:{kind:`assist`,team:i}}if(t.kind===`kill`&&a.team===i){let t=e.pilots[-s-2];if(t&&t.team!==i)return{kind:`bounty`,pilot:a,cash:o}}}}var tu={kestrel:[`M0 -40H8V-19H12V-22H25V26H22V40H10V26H7V35H0ZM8 -14V18H11V-14Z`,`M12 -19H24V-3H12ZM0 -36H7V-32H0Z`],swift:[`M0 -40H8V2H11V-2H21V25H19V40H8V29H6V35H0Z`,`M0 -39H7V-34H0ZM11 4H20V9H11Z`],mantis:[`M0 -15H8V-10L12 -37V-40H25V25H24V40H11V24H6V36H0Z`,`M12 -37H25V-32H12ZM12 -8H25V4H12Z`],bastion:[`M0 -40H8V-27H24V26H22V40H12V27H6V36H0Z`,`M11 -23H23V-7H11ZM0 -10H5V9H0Z`],wraith:[`M0 -40H8V-24H12L16 -29H23L26 -24V23H25V40H11V25H6V35H0ZM8 -17V18H12V-17Z`,`M13 -21H25V-17H13ZM13 9H25V13H13Z`],talon:[`M0 -40H8V-4H11L14 -9H19L22 -5V24H20V40H9V26H6V35H0Z`,`M0 -40H7V-35H0ZM11 -3H22V2H11Z`],reaver:[`M0 -15H7V-6L12 -37V-40H23V40H9V25H6V36H0Z`,`M12 -39H23V-34H12ZM12 -10H23V4H12Z`],onyx:[`M0 -40H8V-19H13L16 -22H26V25H25V40H14V26H6V36H0ZM8 -14V18H13V-14Z`,`M14 -18H26V-13H14ZM14 10H26V15H14Z`]},nu={Vanguard:`Balanced thrust, armor and mining power.`,Interceptor:`Fast turns and strong pulses. Light armor.`,Miner:`Strongest cutter. Lowest pulse damage.`,Heavy:`Heavy armor and shields. Slow turns.`};function ru(e){let[t,n]=tu[e],r=`<path d="${t}" fill="currentColor"/><path d="${n}" fill="var(--hg-paint)"/>`;return`<svg class="hg-plan" viewBox="-45 -43 90 86" aria-hidden="true">
    ${r}<g transform="scale(-1 1)">${r}</g>
    <path d="M0 -11 3 -5V2H-3V-5ZM-1 6H1V15H-1Z" fill="var(--ink)"/>
  </svg>`}var iu=`<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
  <rect x="4" y="8" width="12" height="10" rx="1"/><path d="M6 8V6a4 4 0 0 1 8 0v2"/>
</svg>`,au={hull:{name:`Armor`,stats:[`hull`,`shield`]},engine:{name:`Engine`,stats:[`speed`,`turn`]},cutter:{name:`Cutter`,stats:[`mining`]},pulse:{name:`Pulse`,stats:[`combat`]}},ou=Object.keys(au),su={hull:`Hull`,shield:`Shield`,speed:`Speed`,turn:`Turn`,mining:`Mining`,combat:`Combat`},cu={hull:3,engine:3,cutter:3,pulse:3},lu=z.map(({name:e},t)=>B({ship:t,name:e,upgrades:cu})),uu={hull:``,shield:``,speed:` m/s`,turn:`°/s`,mining:`%`,combat:`%`};function du(e,t){switch(e){case`turn`:return Math.round(t*180/Math.PI);case`speed`:return+t.toFixed(1);case`mining`:case`combat`:return Math.round(t*100);default:return t}}function fu(e,t){let n=B({ship:e,upgrades:t,name:z[e].name});return ou.flatMap(t=>au[t].stats.map(t=>{let r=Math.max(...lu.map(e=>e[t]));return`<div class="hg-meter">
      <span>${su[t]}</span>
      <i aria-hidden="true" style="--base:${z[e][t]/r*100}%;--level:${n[t]/r*100}%"></i>
      <strong>${du(t,n[t])}${uu[t]}</strong>
    </div>`})).join(``)}function pu(e,t,n){let r=B({ship:e,name:z[e].name,upgrades:t}),i=B({ship:e,name:r.name,upgrades:{...t,[n]:t[n]+1}});return au[n].stats.map(e=>`<span>${e===`combat`?`Ship damage`:su[e]} <b>${du(e,r[e])}</b> → <em>${du(e,i[e])}${uu[e]}</em></span>`).join(``)}function mu(e,t,n){return ou.map(r=>{let i=t[r],a=qt(i);return`<button data-action="${r}" class="hg-part" ${a&&a<=n?``:`disabled`}>
      <span>${au[r].name}</span>
      <span class="hg-pips" role="img" aria-label="Level ${i} of 3">
        ${Array.from({length:3},(e,t)=>`<i class="${t<i?`filled`:``}"></i>`).join(``)}
      </span>
      <strong>${a?K(a):`Max`}</strong>
      <span class="hg-changes">${a?pu(e,t,r):`Fully upgraded`}</span>
    </button>`}).join(``)}function hu(e,t,n,r){if(t)return`<button class="hg-action" data-action="details">${Q(`back`)} Ship details</button>`;if(!n.owned(e)){let t=Kt(e);return`<button class="hg-action hg-primary" data-action="buy" ${t<=n.credits?``:`disabled`}>
      ${iu} Buy ${z[e].name}<strong>${K(t)}</strong>
    </button>`}return`${r?``:`<button class="hg-action hg-primary" data-action="equip">Equip ${Q(`enter`)}</button>`}
    <button class="hg-action ${r?`hg-primary`:``}" data-action="upgrades">${Q(`plus`)} Upgrades</button>`}function gu(e,t){return t?`<div class="hg-locked">
    <span>${kl(e)}${R[e]} ${iu}</span>
    <small>${t}</small>
  </div>`:`<div class="hg-teams">
    ${R.map((t,n)=>`<button data-action="team-${n}" aria-pressed="${e===n}">${kl(n)}${t}</button>`).join(``)}
  </div>`}var _u=R.map((e,t)=>z.flatMap((e,n)=>e.team===t?[n]:[])),vu=_u.flat();function yu(e,t,n){let{team:r,name:i}=z[e];return`<header class="hg-cabin">
    <button data-action="view" aria-keyshortcuts="V Escape">${Q(`back`)} Hangar <kbd aria-hidden="true">V</kbd></button>
    <nav aria-label="Cockpits">
      <button data-action="prev" aria-label="Previous cockpit" aria-keyshortcuts="ArrowLeft">${Q(`back`)}</button>
      <div aria-live="polite">
        ${kl(r)}
        <span><small>${R[r]}</small>${i}</span>
        ${t?``:iu}
      </div>
      <button data-action="next" aria-label="Next cockpit" aria-keyshortcuts="ArrowRight">${Q(`next`)}</button>
    </nav>${n}
  </header>`}function bu(e,t){let{career:n,preview:r,sound:i,close:a,teamLock:o,flight:s,race:c}=t;n.refresh();let l=t.activeShip??n.equipped;o!==void 0&&z[l]?.team!==o&&(l=_u[o][0]);let u=l,d=!1,f=n.credits,p=n.persistent,m=``,h=s?`Next launch`:`Equipped`,g=l,_=!1,v=!1,y,b=new AbortController,x=document.createElement(`section`);x.className=c?`hangar hg-live`:`hangar`,x.ariaLabel=`Hangar`,e.replaceChildren(x);function S(){return d?`Match live · Waiting to relaunch`:`Match live · Your ship is vulnerable`}function C(){return s===`peer`?`<b class="hg-warning">${S()}</b>`:``}function w(e){let{name:r,team:i,role:a}=z[g],c=s?`${d?`Lost`:`Current`} · ${z[u].name}`:t.guest?`The host can restart at any time.`:`Team locked`;n.owned(g)||(_=!1);let f=n.upgrades(g),p=_&&ou.some(e=>qt(f[e])>n.credits)||!n.owned(g)&&Kt(g)>n.credits,m=``;return p?m=`Standard rock +${K(Be)} · Assist +${K(Re)}<br>
        Win bonus +${K(ze)} if you earned cash.`:!_&&o===void 0&&z[l].team!==i&&n.owned(g)&&(m=`Equip ${r} to fly for ${R[i]}.`),`
      <header class="hg-top">
        <button data-action="back">${Q(`back`)} Back</button>
        <h1>Hangar</h1>
        <div class="hg-balance">${Q(`credits`)}<span>${G(n.credits)}</span></div>
        <button data-action="view" aria-keyshortcuts="V">${Q(`pilot`)} Cockpit <kbd aria-hidden="true">V</kbd></button>
        ${s?`<div class="hg-flight">${C()}Changes apply on relaunch or next round.</div>`:``}
        ${n.persistent?``:`<small>Storage is off. Export your career before you reload or close this page.</small>`}
      </header>
      <div class="hg-dock">
        <section class="hg-models" aria-label="Ships">
          <div class="hg-rotate">
            <svg viewBox="0 0 30 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
              <path d="M18 12C24 11.6 29 10 29 7C29 0 1 0 1 7Q1 11 13 12M9 8L13 12 8 15"/>
            </svg>
            Drag to rotate <span>or</span> <kbd>A</kbd><kbd>D</kbd>
          </div>
          <div class="hg-rail">
            ${_u[i].map(e=>`
              <button data-action="ship-${e}" class="${e===l?`hg-equipped`:``}"
                aria-pressed="${g===e}" aria-label="${z[e].name}${e===l?`, `+h.toLowerCase():n.owned(e)?``:`, locked`}">
                ${ru(z[e].id)}${z[e].name}
                ${e===l?Q(`check`):n.owned(e)?``:iu}
              </button>`).join(``)}
          </div>
        </section>
        <section class="hg-profile" aria-label="Ship details">
          ${gu(i,o===void 0?void 0:c)}
          <div class="hg-id" aria-live="polite">
            <div class="hg-class">${a}
              ${g===l?`<span>${Q(`check`)} ${h}</span>`:``}
            </div>
            <h2>${r}</h2>
            <p>${_?`Upgrades apply to this ship only.`:nu[a]}</p>
          </div>
          <div class="${_?`hg-workshop`:`hg-spec`}">
            ${_?mu(g,f,n.credits):fu(g,f)}
          </div>
          <div class="hg-tools">
            <div class="hg-options">${hu(g,_,n,g===l)}</div>
            <p role="status">${e||m}</p>
          </div>
        </section>
      </div>`}function T(){c&&x.querySelector(`.hg-flight, .hg-cabin .hg-warning`)?.before(c)}function E(e,t=``){f=n.credits,p=n.persistent,m=t,x.dataset.team=String(z[g].team),x.classList.toggle(`hg-inside`,v);let r=z[g].name+(v?` cockpit`:``);x.innerHTML=`<div class="hg-preview" role="status">
        <span>Loading ${r}…</span>
        <span>${r} preview unavailable</span>
      </div>${v?yu(g,n.owned(g),C()):w(t)}`,T(),(x.querySelector(`[data-action="${e}"]:enabled`)??x.querySelector(`.hg-cabin [data-action="view"], .hg-primary:enabled, .hg-part:enabled, .hg-action:enabled`)??x.querySelector(`.hg-rail [aria-pressed=true]`))?.focus({preventScroll:!0})}async function ee(e,n,r,a){x.inert=!0;let o=!1;try{o=await e,o||(r=`Balance or inventory changed. Check the price again.`)}catch{r=`Could not save the change. Try again.`}finally{x.inert=!1}o&&a===`equip`&&(l=g),o&&a!==`buy`&&g===l&&t.onChange?.(l),b.signal.aborted?o&&t.onSaved?.():(i(o?a===`equip`?`select`:`purchase`:`back`),E(n,r))}function D(e){let{name:t}=z[g],r=n.upgrades(g),a=e?qt(r[e]):Kt(g),o=document.createElement(`dialog`);o.className=`hg-quote`,o.setAttribute(`aria-labelledby`,`hg-title`);let u=e===`pulse`?`The cutter and pulses do more damage to ships.`:!e&&s?`Equip after purchase to use this ship on the next launch.`:``;u&&o.setAttribute(`aria-describedby`,`hg-effect`),o.innerHTML=`<form method="dialog">
      <div class="hg-class">${e?`${t} / Level ${r[e]+1}`:R[z[g].team]}</div>
      <h2 id="hg-title">${e?`Upgrade ${au[e].name}`:`Buy ${t}`}?</h2>
      ${e?`<div class="hg-changes">${pu(g,r,e)}</div>`:``}
      ${u?`<div id="hg-effect">${u}</div>`:``}
      ${C()}
      <p aria-live="polite">Balance after purchase <strong>${G(n.credits-a)}</strong></p>
      <div class="hg-options">
        <button class="hg-action" value="cancel" autofocus>Cancel</button>
        <button class="hg-action hg-primary" value="buy">Buy · ${G(a)}</button>
      </div>
    </form>`,x.append(o),c&&o.querySelector(`.hg-warning`)?.before(c),o.showModal();let d=!1;y=()=>!(e?n.owned(g)&&n.upgrades(g)[e]===r[e]:!n.owned(g))||n.credits<a?!1:(x.querySelector(`.hg-balance span`).textContent=G(n.credits),x.querySelectorAll(`.hg-warning`).forEach(e=>{e.textContent=S()}),o.querySelector(`p strong`).textContent=G(n.credits-a),d=!0,!0),o.addEventListener(`keydown`,e=>{if(e.key===`ArrowLeft`||e.key===`ArrowRight`){e.preventDefault();let t=e.key===`ArrowRight`?`buy`:`cancel`;o.querySelector(`[value="${t}"]`)?.focus()}}),o.addEventListener(`close`,()=>{if(!b.signal.aborted&&x.contains(o)){if(y=void 0,o.remove(),T(),o.returnValue!==`buy`)return d&&E(e??`buy`),i(`back`);if(e){let i=r[e]+1,a=au[e].name,o=s?g===l?`${a} level ${i} ready for next launch.`:`${a} level ${i} installed. Equip ${t} to use it.`:`${a} upgraded to level ${i}.`;ee(n.upgrade(g,e,r[e]),e,o,`upgrade`)}else ee(n.buy(g),`equip`,`${t} purchased. Equip ${s?`for next launch`:`to fly`}.`,`buy`)}},{once:!0})}function O(e,c=!1){if(x.inert||y)return;if(e===`view`)return v=!v,t.cockpit(v),i(v?`select`:`back`),E(`view`);if(e===`back`)return i(`back`),r(l),a();if(e===`equip`){ee(n.equip(g),`upgrades`,`${z[g].name} ${s?`ready for next launch`:`equipped`}.`,`equip`);return}if(i(e===`details`?`back`:`select`),e===`buy`)return D();if(ou.includes(e))return D(e);if(e===`upgrades`||e===`details`)return _=e===`upgrades`,E();let u=_u[z[g].team];if(e===`next`||e===`prev`){let t=v&&o===void 0?vu:u;g=t[(t.indexOf(g)+(e===`prev`?-1:1)+t.length)%t.length]}else{let[t,n]=e.split(`-`);g=t===`team`?_u[Number(n)][u.indexOf(g)]:Number(n)}_=!1,r(g),E(c?void 0:e)}x.addEventListener(`click`,e=>{let t=e.target.closest(`button[data-action]:enabled`);t&&O(t.dataset.action)}),x.addEventListener(`pointerover`,e=>{let t=e.target.closest(`button:enabled`);t&&e.pointerType===`mouse`&&!(e.relatedTarget instanceof Node&&t.contains(e.relatedTarget))&&i(`hover`)}),window.addEventListener(`keydown`,e=>{if(e.altKey||e.metaKey||e.ctrlKey||x.inert||y)return;let{key:t}=e;e.code===`KeyV`||v&&t===`Escape`?(e.preventDefault(),e.repeat||O(`view`)):t===`Escape`?(e.preventDefault(),e.repeat||O(_?`details`:`back`)):t===`ArrowLeft`||t===`ArrowRight`?(e.preventDefault(),O(t===`ArrowLeft`?`prev`:`next`,!v)):o===void 0&&(t===`ArrowUp`||t===`ArrowDown`)&&(e.preventDefault(),O(`team-${1-z[g].team}`,!0))},{signal:b.signal});function k(e,r){if(b.signal.aborted||x.inert)return;let i=s&&e?e.ship:u,a=s&&e?e.respawn>0:d,c=r?.ship??(t.activeShip===void 0?n.equipped:l);if(s&&e&&i===u&&a===d&&c===l&&f===n.credits&&p===n.persistent)return;if((i!==u||a!==d||c!==l)&&(m=``),u=i,d=a,(o===void 0||z[c]?.team===o)&&(l=c),y?.()){f=n.credits,p=n.persistent;return}let h=document.activeElement?.dataset.action,g=x.querySelector(`.hg-dock`)?.scrollTop,_=x.querySelector(`.hg-profile`)?.scrollTop,v=y?`Balance or inventory changed. Check the price again.`:m;y=void 0,E(h,v),g&&(x.querySelector(`.hg-dock`).scrollTop=g),_&&(x.querySelector(`.hg-profile`).scrollTop=_)}window.addEventListener(`storage`,e=>{(e.key===`beltbreakers.career.v2`||e.key===null)&&(n.refresh(),k())},{signal:b.signal}),r(g),E();function A(){b.abort(),x.querySelector(`dialog`)?.close(),v&&t.cockpit(!1),x.remove()}return{close:A,update:k}}function $(e,t,n){return`<button data-go="${e}" class="deck-row">${Q(t)}${n}${Q(`enter`)}</button>`}function xu(e,t,n=!0){return`<header class="deck-head">
    ${n?`<button data-go="back" class="deck-back">${Q(`back`)}Back</button>`:``}
    <div class="deck-code">${t}</div>
    <h2>${e}</h2>
  </header>`}var Su=`<div role="alert" class="deck-error"></div>`,Cu=`Reach <strong>${K(Ie)}</strong> first or lead after <strong>${Fe/60} minutes</strong>.`,wu=`If you earn cash and your team wins, you get a personal <strong>${K(ze)}</strong> bonus.`,Tu=`<span class="deck-bonus" aria-hidden="true"></span>`,Eu={solo:{next:`Start match`,back:`Main menu`},public:{next:`Join public lobby`,back:`Multiplayer`},host:{next:`Host match`,back:`Multiplayer`},join:{next:`Join room`,back:`Multiplayer`},guide:{next:`Start solo`,back:`Main menu`}};function Du(e=!1){return[[`Mouse / Arrows`,`Steer`,!0],[`W / S`,`Thrust / reverse`],[`Left mouse / F`,`Mine`,!0],[`A / D`,`Strafe`],[`Right mouse / R`,`Fire pulses`,!0],[`Space / Ctrl or C`,`Rise / dive`],[`Shift / X`,`Boost / brake`,!0],[`Q / E`,`Roll`],[`V`,`Change view`],[`Tab`,`Standings`],[`Esc`,`Flight menu`],[`Hold at edge to turn`,`Pointer visible?`]].filter(([,,t])=>!e||t).map(([e,t])=>`<div><dt>${t}</dt><dd>${e}</dd></div>`).join(``)}function Ou(e){let{name:t,team:n,role:r}=z[e];return`<span class="deck-crest">${kl(n)}</span>
    <span><strong>${t}</strong><small><b>${R[n]}</b> / ${r}</small></span>`}function ku(e,t,n,r=0,i=100){return`<label class="deck-range">
    ${t}<input type="range" name="${e}" min="${r}" max="${i}" value="${n}" aria-label="${t}">
    <output></output>
  </label>`}function Au(e){let t=Number(e.min),n=100*(e.valueAsNumber-t)/(Number(e.max)-t);e.style.setProperty(`--filled`,`${n}%`),e.nextElementSibling.textContent=`${e.value}%`}function ju(e,t,n){return`<label class="deck-toggle">${t}
    <input type="checkbox" name="${e}" ${n?`checked`:``}>
    <span aria-hidden="true"></span>
  </label>`}var Mu=class{root;options;cockpitPreview=!1;recordTimer;name;tutorial;actions={};mounted;flight;race;resultRefit;preview;hovered=null;inviteCode;roster;restoring;listeners=new AbortController;constructor(e,t){this.root=e,this.options=t,this.name=Ee(t.name);let n=this.listeners.signal;e.addEventListener(`click`,this.click,{signal:n}),e.addEventListener(`pointermove`,this.highlight,{signal:n}),e.addEventListener(`focusin`,this.highlight,{signal:n}),window.addEventListener(`keydown`,this.keydown,{signal:n}),window.addEventListener(`storage`,e=>{this.inHangar||e.key!==`beltbreakers.career.v2`&&e.key!==null||(this.options.career.refresh(),this.refreshPilot())},{signal:n})}get inHangar(){return this.mounted!==void 0}get previewShip(){return this.preview??this.options.career.equipped}clear(e=!1){clearInterval(this.recordTimer),this.root.querySelector(`.deck-board[open]`)?.close(),e||(this.flight=void 0,this.race=void 0,this.resultRefit=void 0),this.restoring?.abort(),this.restoring=void 0,this.mounted?.close(),this.mounted=void 0,this.preview=void 0,this.cockpitPreview=!1,this.hovered=null,this.roster=void 0,this.actions={},this.root.removeAttribute(`data-screen`),this.root.replaceChildren()}dispose(){this.listeners.abort(),this.hide()}hide(){this.clear(),this.root.hidden=!0}show(e,t,n,r=``){this.clear(e===`settings`||e===`guide`||e===`leave`),this.actions=n,this.root.hidden=!1,this.root.dataset.screen=e,this.root.classList.toggle(`deck-reduced`,this.options.settings.reducedMotion),this.root.innerHTML=`<main class="deck">${t}</main>`,this.root.querySelector(`.deck-row`)?.classList.add(`active`);let i=this.root.querySelector(`.deck-name`);i&&(i.textContent=this.name),r&&this.error(r)}error(e){let t=this.root.querySelector(`.deck-error`);t&&(t.textContent=e,e&&t.scrollIntoView({block:`nearest`}))}highlight=e=>{if(this.inHangar||!(e.target instanceof Element))return;let t=e.target.closest(`button`);if(`pointerType`in e){if(t===this.hovered||e.pointerType!==`mouse`)return;this.hovered=t}t&&(t.classList.contains(`deck-row`)?this.selectRow(t):(`pointerType`in e||t.matches(`:focus-visible`))&&this.options.sound(`hover`))};selectRow(e){e.classList.contains(`active`)||(this.root.querySelector(`.deck-row.active`)?.classList.remove(`active`),e.classList.add(`active`),this.options.sound(`hover`))}click=e=>{if(this.inHangar||!(e.target instanceof Element))return;let t=e.target.closest(`button`)?.dataset.go;t&&this.run(t)};run(e){let t=this.actions[e];if(t){if(![`solo`,`public`,`host`,`join`,`continue`].includes(e)){let t=[`start`,`replay`,`resume`,`tutorial`,`restart`].includes(e);this.options.sound(e===`back`?`back`:t?`launch`:`select`)}t()}}keydown=e=>{if(this.root.hidden||this.inHangar||e.defaultPrevented||e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;let{key:t,target:n}=e;if(this.actions.standings&&e.repeat&&(t===`Tab`||t.toLowerCase()===`s`))e.preventDefault();else if(!this.root.querySelector(`.deck-board[open]`)){if(e.repeat&&t===`Enter`&&n instanceof HTMLButtonElement)e.preventDefault();else if(t===`Escape`)e.preventDefault(),e.repeat||this.run(`back`);else if(n instanceof HTMLInputElement||n instanceof HTMLSelectElement)t===`Enter`&&n instanceof HTMLInputElement&&n.dataset.submit&&(e.preventDefault(),e.repeat||this.run(n.dataset.submit));else if(t.toLowerCase()===`s`&&this.actions.standings)e.preventDefault(),this.run(`standings`);else if(t.toLowerCase()===`h`&&this.actions.guide)e.preventDefault(),e.repeat||this.run(`guide`);else if(n instanceof HTMLUListElement)return;else if([`ArrowLeft`,`ArrowRight`].includes(t)&&this.actions.prev)e.preventDefault(),this.run(t===`ArrowLeft`?`prev`:`next`);else if(t===`ArrowUp`||t===`ArrowDown`){let r=this.root.dataset.screen===`name`?null:this.root.querySelector(`.deck-row.active`),i=r?`.deck-row`:`input:not([hidden]), button:enabled, select`,a=Array.from(this.root.querySelectorAll(i));if(!a.length)return;e.preventDefault();let o=a[(a.findIndex(e=>e===(r??n))+(t===`ArrowDown`?1:-1)+a.length)%a.length];this.hovered=null,r&&o===document.activeElement?this.selectRow(o):o.focus()}else t===`Enter`&&(!(n instanceof HTMLButtonElement)||n.classList.contains(`deck-row`))&&(e.preventDefault(),e.repeat||this.root.querySelector(`.deck-row.active`)?.click())}};pilotBar(){return`<div class="deck-pilot">
      <button data-go="name" aria-label="Edit callsign">
        ${Q(`pilot`)}<span class="deck-name"></span>${Q(`edit`)}
      </button>
      <span class="deck-credit">${Q(`credits`)}<span>${G(this.options.career.credits)}</span></span>
    </div>`}shipPicker(){return`<div class="deck-picker" role="group" aria-label="Team and ship">
      <button data-go="prev" aria-label="Previous ship">${Q(`back`)}</button>
      <button data-go="hangar" class="deck-ship" data-team="${z[this.previewShip].team}" aria-live="polite">
        ${Ou(this.previewShip)}
      </button>
      <button data-go="next" aria-label="Next ship">${Q(`next`)}</button>
    </div>`}async cycle(e){let t=this.options.career,n=z.map((e,t)=>t).filter(e=>t.owned(e)),r=(n.indexOf(t.equipped)+e+n.length)%n.length;await t.equip(n[r]),this.refreshPilot()}refreshPilot(){let e=this.root.querySelector(`.deck-ship`);e&&(this.root.querySelector(`.deck-credit span`).textContent=G(this.options.career.credits),requestAnimationFrame(()=>{if(!e.isConnected)return;let t=this.previewShip;e.dataset.team=String(z[t].team),e.innerHTML=Ou(t)}))}pilotActions(e){return{prev:()=>this.cycle(-1),next:()=>this.cycle(1),hangar:()=>this.hangar(e),name:()=>this.pilot(e)}}home(e=``){let t=()=>this.home();this.show(`home`,`
      ${this.pilotBar()}
      <aside class="deck-record" aria-label="Global career cash record">
        <span>Global cash record</span>
        <div role="status"><bdi>Checking…</bdi><strong></strong></div>
      </aside>
      <div class="deck-title">
        <h1 aria-label="Beltbreakers">${jl}</h1>
        <nav class="deck-list" aria-label="Main menu">
          ${$(`solo`,`single`,`Single Player`)}
          ${$(`online`,`multiplayer`,`Multiplayer`)}
          ${$(`hangar`,`hangar`,`Hangar`)}
          ${$(`settings`,`settings`,`Settings`)}
        </nav>
        ${Su}
      </div>
      <div class="deck-help">
        <span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span>
        <span><kbd>↵</kbd> Select</span>
        <button data-go="guide" aria-keyshortcuts="H"><kbd aria-hidden="true">H</kbd> Flight guide</button>
      </div>
      ${this.shipPicker()}`,{...this.pilotActions(t),solo:()=>this.launch(`solo`),online:()=>this.multiplayer(),settings:()=>this.settings(t),guide:()=>this.guide(t,!0)},e);let n=this.root.querySelector(`.deck-record bdi`),r=this.root.querySelector(`.deck-record strong`),i=async()=>{try{let e=await Pe(this.name,this.options.career.earned);n.textContent=e?.name??`No earnings yet`,r.textContent=e?G(e.earned):``}catch{n.textContent=`Unavailable`,r.textContent=``}};i(),this.recordTimer=window.setInterval(i,3e4)}play({mode:e,profile:t,code:n}){this.options.sound(`launch`),this.options.onLaunch(e,t,n||void 0)}launch(e,t=``){let n={mode:e,profile:this.options.career.profile(this.name),code:t};if(!this.options.firstFlight)return this.play(n);this.options.sound(`select`),this.show(`first`,`<div class="deck-page">
      <div>
        ${xu(`First flight`,`Required tutorial`)}
        <p>Mine asteroids and collect bounties. The first team to <strong>${K(Ie)}</strong> wins.</p>
        <p class="deck-practice">Practice cash is not saved.</p>
      </div>
      <div>
        <dl class="deck-basics" aria-label="Flight controls">${Du(!0)}</dl>
        <p class="deck-touch">Drag to steer. Hold Mine to break asteroids, Pulse to hit rivals or Boost to fly faster.</p>
        <nav class="deck-list">
          ${$(`tutorial`,`single`,`Start tutorial`)}
        </nav>
      </div>
    </div>`,{back:()=>this.returnTo(n),tutorial:()=>this.startTutorial(n)}),this.preview=n.profile.ship}startTutorial(e){this.tutorial=e,this.options.onTutorial(e===`guide`?this.options.career.profile(this.name):e.profile)}rememberTutorial(){this.options.firstFlight&&this.options.onTutorialSeen()}returnTo(e,t=``){e===`guide`?this.guide(()=>this.home(),!0,t):e.mode===`solo`?this.home(t):this.multiplayer(e.code,t)}exitTutorial(e,t=``){let n=this.tutorial;n&&(this.tutorial=void 0,this.options.onTutorialExit(),e===`launch`?n===`guide`?this.launch(`solo`):this.play(n):e===`back`&&n===`guide`&&!t?this.home():this.returnTo(n,t))}cancelTutorial(e=``){this.exitTutorial(`back`,e)}pauseTutorial(){let e=this.tutorial;if(!e)return;let{back:t}=Eu[e===`guide`?`guide`:e.mode];this.show(`training-pause`,`<div class="deck-page">
      ${xu(`Paused`,`First flight`,!1)}
      <nav class="deck-list">
        ${$(`resume`,`resume`,`Resume`)}
        ${$(`restart`,`replay`,`Recenter ship`)}
        ${$(`settings`,`settings`,`Settings`)}
        ${$(`leave`,`leave`,t)}
      </nav>
    </div>`,{resume:this.options.onResume,back:this.options.onResume,restart:this.options.onRestartStep,settings:()=>this.settings(()=>this.pauseTutorial()),leave:()=>this.cancelTutorial()})}tutorialComplete(){let e=this.tutorial;if(!e)return;this.rememberTutorial();let{next:t,back:n}=Eu[e===`guide`?`guide`:e.mode],r=Object.values(sl).reduce((e,t)=>e+t,0);this.show(`recap`,`<div class="deck-page">
      <div>
        ${xu(`Flight complete`,`Practice  /  ${K(r)} not saved`,!1)}
        <dl class="deck-practice-cash" aria-label="Practice cash">
          <div><dt>${Q(`ore`)}Big asteroid</dt><dd>${K(sl.big)}</dd></div>
          <div><dt>${Q(`ore`)}Chip</dt><dd>${K(sl.chip)}</dd></div>
          <div><dt><span class="deck-diamond" aria-hidden="true"></span>Rival bounty</dt><dd>${K(sl.bounty)}</dd></div>
          <div><dt>${Tu}Blue ore in hot zone</dt><dd>${K(sl.hot)}</dd></div>
        </dl>
        <p>${Cu}</p>
      </div>
      <div>
        <p>Blue rocks pay <strong>×3</strong> on the final hit. The hot zone doubles that to <strong>×6</strong>. Each helper gets <strong>${K(Re)}</strong>.</p>
        <p>${wu} During a match, open the flight menu to buy ships and upgrades in the <strong>Hangar</strong>.</p>
        <nav class="deck-list">
          ${$(`continue`,`single`,t)}
          ${e===`guide`?$(`guide`,`controls`,`Flight guide`):$(`back`,`back`,n)}
        </nav>
      </div>
    </div>`,{continue:()=>this.exitTutorial(`launch`),...e===`guide`?{guide:()=>this.exitTutorial(`guide`)}:{},back:()=>this.cancelTutorial()})}hangar(e,t){this.clear(!!t),this.root.hidden=!1,this.root.dataset.screen=`hangar`,this.mounted=bu(this.root,{...t,race:this.race?.element,career:this.options.career,preview:e=>{this.preview=e},cockpit:e=>{this.cockpitPreview=e},sound:this.options.sound,onChange:e=>{t&&(t.activeShip=e,t.onLoadout?.({name:this.name,ship:e,upgrades:this.options.career.upgrades(e)}))},onSaved:()=>{this.refreshPilot();let e=this.resultRefit;this.mounted?.update(this.flight?.pilot,e?{name:this.name,ship:e.activeShip}:this.flight?.nextProfile)},close:e}),this.flight&&this.mounted.update(this.flight.pilot,this.flight.nextProfile)}pilot(e,t,n=``){let{career:r}=this.options;this.show(`name`,`<div class="deck-page">
      ${xu(`Pilot`,`Flight profile`)}
      <label class="deck-label" for="callsign">Callsign</label>
      <input id="callsign" type="text" maxlength="16" spellcheck="false" autocomplete="off" data-submit="save">
      ${Su}
      ${$(`save`,`check`,`Save callsign`)}
      <section class="deck-files" aria-label="Career files">
        <h3 class="deck-label">Career</h3>
        <p>${r.persistent?`This browser saves cash, ships and upgrades for this address. Export your career to use it on another device or server.`:`Browser storage is off. Export your career before you reload or close this page.`}</p>
        <div>
          <button data-go="export">${Q(`download`)} Export career</button>
          <button data-go="import">${Q(`upload`)} Import career</button>
        </div>
        <input type="file" accept=".json,application/json" hidden>
        <p role="status"></p>
      </section>
    </div>`,{back:e,save:()=>{let t=i.value.trim();t?Ee(t)===t?(this.options.onName(t),this.name=t,e()):(this.error(/[<>]/.test(t)?`Remove the angle brackets from your callsign.`:`Remove hidden characters from your callsign.`),i.focus()):this.error(`Enter a callsign.`)},export:()=>{try{let e=new Blob([r.exportBackup()],{type:`application/json`}),t=document.createElement(`a`);t.download=`beltbreakers-career.json`,t.href=URL.createObjectURL(e),t.click(),window.setTimeout(()=>URL.revokeObjectURL(t.href),1e3),c(`Look for beltbreakers-career.json in your downloads.`)}catch(e){c(e instanceof Error?e.message:`Could not export this career.`)}},import:()=>{c(``),a.click()}});let i=this.root.querySelector(`#callsign`),a=this.root.querySelector(`input[type=file]`),o=this.root.querySelector(`[data-go=import]`),s=this.root.querySelector(`.deck-files [role=status]`),c=e=>{s.textContent=e,e&&s.scrollIntoView({block:`nearest`})};i.value=t??this.name,i.oninput=()=>this.error(``),t===void 0?matchMedia(`(pointer: coarse)`).matches||i.select():o.focus(),c(n),a.onchange=async()=>{let t=a.files?.[0];if(a.value=``,t&&a.isConnected&&!o.disabled){if(t.size>4096)c(`Choose a Beltbreakers backup of ${Vt/1024} KB or less.`);else{o.disabled=!0;try{let n=await t.text();if(!a.isConnected)return;let o=r.previewBackup(n);o.identical?c(`This file matches your current career.`):this.confirmCareer(o,t=>this.pilot(e,i.value,t))}catch(e){a.isConnected&&c(e instanceof Error?e.message:`Could not read the file.`)}finally{o.disabled=!1}}}}}confirmCareer(e,t){let{current:n,incoming:r}=e,i=new AbortController,{signal:a}=i;this.show(`restore`,`<div class="deck-page">
      ${xu(`Import career`,`Pilot`,!1)}
      <p>This file will replace your current career. Your callsign and settings stay the same.</p>
      <table class="deck-compare" aria-label="Career comparison">
        <thead><tr><th></th><th>Current</th><th>From file</th></tr></thead>
        <tbody>
          <tr><th>Cash</th><td>${G(n.credits)}</td><td>${G(r.credits)}</td></tr>
          <tr><th>Ships</th><td>${n.ships}</td><td>${r.ships}</td></tr>
          <tr><th>Upgrades</th><td>${n.upgrades}</td><td>${r.upgrades}</td></tr>
          <tr><th>Equipped</th><td>${z[n.equipped].name}</td><td>${z[r.equipped].name}</td></tr>
        </tbody>
      </table>
      <div class="deck-decision">
        <button data-go="back">${Q(`back`)} Cancel</button>
        <button data-go="replace">Replace career</button>
      </div>
    </div>`,{back:()=>t(),replace:async()=>{if(!o.disabled){o.disabled=!0;try{let n=await e.restore(a);if(a.aborted)return;t(n?this.options.career.persistent?`Career imported.`:`Career imported until you reload or close this page.`:`Your career changed. Import the file again to compare.`)}catch{a.aborted||t(`Could not import this career.`)}}}}),this.restoring=i;let o=this.root.querySelector(`[data-go=replace]`);this.root.querySelector(`[data-go=back]`).focus({preventScroll:!0})}multiplayer(e=``,t=``){let n=()=>this.multiplayer(r.value);this.show(`multi`,`
      ${this.pilotBar()}
      <div class="deck-page">
        ${xu(`Multiplayer`,`20 vs 20  /  Peer to peer`)}
        ${$(`public`,`multiplayer`,`Join public lobby`)}
        <p>Starts at 40 pilots. If your team is full, you fly the other team’s free Vanguard.</p>
        <div class="deck-code">Private lobby</div>
        ${$(`host`,`plus`,`Host match`)}
        <p>Share an invite link and start with any number of pilots.</p>
        <label class="deck-label" for="room-code">Join a private lobby</label>
        <div class="deck-join">
          <input id="room-code" data-submit="join" type="text" maxlength="6" autocomplete="off"
            autocapitalize="characters" spellcheck="false" aria-label="Room code" placeholder="Room code">
          <button data-go="join">Join ${Q(`enter`)}</button>
        </div>
        ${Su}
      </div>
      ${this.shipPicker()}`,{...this.pilotActions(n),guide:()=>this.guide(n),back:()=>this.home(),public:()=>this.launch(`public`),host:()=>this.launch(`host`,r.value),join:()=>{/^[A-Z0-9]{6}$/.test(r.value)?this.launch(`join`,r.value):(this.options.sound(`back`),this.error(`Enter the six characters of the room code.`),r.focus())}},t);let r=this.root.querySelector(`#room-code`),i=()=>{r.value=r.value.toUpperCase().replace(/[^A-Z0-9]/g,``),r.closest(`.deck-join`).classList.toggle(`ready`,r.value.length===6)};r.oninput=()=>{i(),this.error(``)},r.onpaste=e=>{let t=e.clipboardData?.getData(`text/plain`).match(/[?&]room=([A-Za-z0-9]{6})(?:&|#|$)/i);t&&(e.preventDefault(),r.value=t[1],i(),this.error(``))},r.value=e,i(),e&&r.focus()}pending(e){this.root.dataset.screen!==`pending`&&this.show(`pending`,`<div class="deck-page">
        ${xu(`Launching`,`Flight systems`,!1)}
        <p role="status" class="deck-wait"></p>
        ${$(`back`,`close`,`Cancel`)}
      </div>`,{back:()=>this.options.onLeave()}),this.root.querySelector(`p`).textContent=e}waiting(e,t,n,r){let i=n===`host`,a=r===void 0,o=e.pilots[t].ship,s=()=>this.waiting(e,t,n,this.inviteCode),c=()=>{if(!i)return this.options.onLeave();this.confirmLeave(s,!0),this.preview=o};this.show(`waiting`,`<div class="deck-page">
      <div>
        ${xu(a?`Public lobby`:`Preflight`,i?`Multiplayer  /  Room host`:`Multiplayer  /  Guest`,!1)}
        ${a?`<p class="deck-count" role="status"></p>`:`<div class="deck-room" aria-live="polite"></div>`}
        ${Su}
      </div>
      <div>
        <div class="deck-roster">
          ${R.map((e,t)=>`<section data-team="${t}">
            <h3>${kl(t===0?0:1)}${e}<span aria-live="polite"></span></h3>
            <ul aria-label="${e} pilots"></ul>
          </section>`).join(``)}
        </div>
        <p class="deck-fill">${a?`Your ship · `+z[o].name:`AI pilots fill open seats.`}</p>
        <nav class="deck-list">
          ${a?``:i?$(`start`,`single`,`Start match`):`<p class="deck-hold" role="status">Waiting for host</p>`}
          ${$(`guide`,`controls`,`Flight guide`)}
          ${$(`leave`,`leave`,`Leave room`)}
        </nav>
      </div>
    </div>`,{start:this.options.onStart,guide:()=>{this.guide(s),this.preview=o},leave:c,back:c,copy:()=>{this.inviteCode&&this.copyInvite(this.inviteCode)}}),this.preview=o,this.inviteCode=void 0,this.roster={localId:t,names:[]},this.waitingUpdate(e,r)}waitingUpdate(e,t){if(!this.roster)return;this.roomCode(t);let{names:n,localId:r}=this.roster;if(!e.pilots.some(e=>n[e.id]!==(e.bot?``:e.name)))return;let i=this.root.querySelector(`.deck-count`);i&&(i.textContent=`${e.pilots.filter(e=>!e.bot).length} / 40 pilots · Starts automatically when full`);for(let t of e.pilots)n[t.id]=t.bot?``:t.name;this.root.querySelectorAll(`.deck-roster section`).forEach((t,n)=>{let i=t.querySelector(`ul`),a=e.pilots.filter(e=>e.team===n&&!e.bot);a.sort((e,t)=>Number(t.id===r)-Number(e.id===r)),t.querySelector(`h3 span`).textContent=`${a.length} / 20`,i.replaceChildren(...a.map(e=>{let t=document.createElement(`li`);return t.textContent=e.name,e.id===r&&t.setAttribute(`aria-current`,`true`),t})),i.tabIndex=i.scrollHeight>i.clientHeight?0:-1})}settings(e){let{settings:t,onSettings:n,career:r}=this.options,i=e=>Math.round(e*100);this.show(`settings`,`<div class="deck-page">
      ${xu(`Settings`,`Flight systems`)}
      <div class="deck-settings">
        ${ku(`volume`,`Master volume`,i(t.volume))}
        ${ku(`music`,`Music`,i(t.music))}
        <label>Soundtrack
          <select name="soundtrack">
            ${Object.keys(Ct).map(e=>`<option>${e}</option>`).join(``)}
          </select>
        </label>
        ${ku(`sensitivity`,`Sensitivity`,i(t.sensitivity),25,250)}
        ${ju(`invertY`,`Invert vertical aim`,t.invertY)}
        ${ju(`cockpit`,`Cockpit view`,t.cockpit)}
        ${ju(`reducedMotion`,`Reduce motion`,t.reducedMotion)}
        <label>Graphics
          <select name="quality">
            <option value="auto">Auto</option>
            <option value="high">High</option>
            <option value="low">Low</option>
          </select>
        </label>
      </div>
      <p class="deck-service">Multiplayer server · <strong></strong></p>
      ${r.persistent?``:`<p>Browser storage is off. Your progress lasts until you reload or close this page.</p>`}
      <button class="deck-text" data-go="guide">${Q(`controls`)} Flight guide</button>
    </div>`,{back:e,guide:()=>this.guide(()=>this.settings(e))}),this.root.querySelector(`.deck-service strong`).textContent=Ae().host,this.root.querySelector(`select[name=quality]`).value=t.quality,this.root.querySelector(`select[name=soundtrack]`).value=t.soundtrack??`First Light`,this.root.querySelectorAll(`input, select`).forEach(e=>{e instanceof HTMLInputElement&&e.type===`range`&&Au(e),e.oninput=()=>{let r=e.value;e instanceof HTMLInputElement&&(e.type===`checkbox`?r=e.checked:(Au(e),r=Number(e.value)/100)),n({...t,[e.name]:r}),this.root.classList.toggle(`deck-reduced`,t.reducedMotion)},e.onchange=()=>this.options.sound(`select`)})}guide(e,t=!1,n=``){this.show(`guide`,`<div class="deck-page">
      ${xu(`Flight guide`,`20 vs 20  /  ${Fe/60} min`)}
      ${t?`<button data-go="tutorial" class="deck-text">${Q(`single`)} Start tutorial</button>${Su}`:``}
      <div class="deck-rules">
        <p>${Cu} Spending never lowers your team total.</p>
        <p class="deck-touch">Drag to aim. Use the stick to fly. Release to coast. Hold the stick at center to brake. Hold Mine for the cutter or Pulse for ships. Tap the camera for cockpit radar.</p>
        <p>Mine within <strong>320 m</strong> from any zone. Final hits pay <strong>${K(Be)}</strong>. Big rocks pay <strong>${K(Ve)}</strong> and split into <strong>${K(He)}</strong> chips. Helpers get <strong>${K(Re)}</strong>. Cutters damage ships. Pulses hit harder.</p>
        <p>Glowing <strong class="deck-rare">blue ore</strong> pays <strong>×3</strong>. <strong>Hot zone rocks</strong>&nbsp;${Tu} pay <strong>×2</strong>, even from outside. Together they pay <strong>×6</strong>. Blue ore returns on another rock in the same cluster.</p>
        <p class="deck-signal">
          <span aria-hidden="true">${Q(`ore`)}</span>
          <span>A gold cube by a diamond marks a miner.
            <svg aria-hidden="true" viewBox="0 -6 28 28" fill="none" stroke="#ff725e">
              <path d="M14 2l8 8-8 8-8-8Z M2 5v10M26 5v10"/>
            </svg> Red ticks mark your last attacker.</span>
        </p>
        <p>A rival’s bounty is <strong>${K(Ge({lifeMined:0}))}</strong> plus <strong>${K(Ge({lifeMined:0}))}</strong> per rock mined this life, up to <strong>${K(Ge({lifeMined:4}))}</strong>. They keep their cash.</p>
        <p>You relaunch in the No Man Zone. Follow the blue Combat zone marker.</p>
        <p class="deck-signal">
          <svg aria-hidden="true" viewBox="0 0 42 22" fill="#ff695b">
            <path d="M10 6v14M32 17V2" stroke="#ff695b" stroke-width="1.5" opacity=".65"/>
            <path d="M10 1l5 8H5ZM32 13l5 8H27Z"/>
          </svg>
          <span>On <strong>radar</strong>, up is forward. A ship above its line is higher. Below means lower.</span>
        </p>
        <p class="deck-signal">
          <svg aria-hidden="true" viewBox="0 0 42 22" fill="none" stroke="#ffb64b" stroke-width="2">
            <path d="M2 11h16" stroke-dasharray="2 3" opacity=".65"/>
            <circle cx="30" cy="11" r="9" stroke-dasharray="3.3 2.35"/>
          </svg>
          <span><strong>Hot bonus</strong> is extra cash here. <strong>Next</strong> and a dashed ring mark the stop 5s early.</span>
        </p>
        <p>${wu} It stays out of the team total.</p>
        <p>Open the flight menu and select <strong>Hangar</strong>. Changes apply on your next launch.</p>
      </div>
      <dl class="deck-bindings">${Du()}</dl>
    </div>`,{back:e,tutorial:()=>this.startTutorial(`guide`)},n)}pause(e,t,n){let r=e===`solo`,i=()=>this.pause(e,this.inviteCode,n);this.show(`pause`,`<div class="deck-page">
      ${xu(r?`Paused`:`Flight menu`,r?`Single player`:`Multiplayer  /  Match in progress`,!1)}
      ${t===void 0?``:`<div class="deck-room" aria-live="polite"></div>`}
      ${Su}
      <nav class="deck-list">
        ${$(`resume`,`resume`,`Resume`)}
        ${$(`hangar`,`hangar`,`Hangar`)}
        ${$(`settings`,`settings`,`Settings`)}
        ${$(`guide`,`controls`,`Flight guide`)}
        ${$(`leave`,`leave`,`Leave match`)}
        <div class="deck-refit" data-team="${n.pilot.team}">
          <div class="deck-loadout" role="status">
            <span>Active <b class="deck-active"></b></span>
            <span hidden>Queued <b class="deck-queued"></b></span>
          </div>
          <p>Changes take effect on relaunch after a loss or in the next round.</p>
          <p>${this.options.career.persistent?`You keep your cash if you leave.`:`You keep your cash until you reload or close this page.`}</p>
        </div>
      </nav>
    </div>`,{resume:this.options.onResume,back:this.options.onResume,hangar:()=>this.hangar(i,{activeShip:n.nextProfile.ship,teamLock:n.pilot.team,flight:r?`solo`:`peer`,guest:e===`join`,onLoadout:e=>{n.nextProfile=e,n.onLoadout(e)}}),settings:()=>this.settings(i),guide:()=>this.guide(i),leave:()=>e===`host`?this.confirmLeave(i):this.options.onLeave(),copy:()=>{this.inviteCode&&this.copyInvite(this.inviteCode)}}),this.flight=n,!r&&n.state&&(this.race=new Pl,this.root.querySelector(`.deck-head`).append(this.race.element)),this.inviteCode=void 0,this.flightUpdate(n.pilot,n.nextProfile,r?void 0:t??``,n.state)}flightUpdate(e,t,n,r){let i=this.flight;if(!i)return;if(i.pilot=e,i.nextProfile=t,r&&(i.state=r,this.race?.update(r)),this.roomCode(n),this.mounted)return this.mounted.update(e,t);if(this.root.dataset.screen!==`pause`)return;let a=this.root.querySelector(`.deck-active`),o=this.root.querySelector(`.deck-queued`),s=z[e.ship].name,c=e.ship===t.ship?el(e,t)?``:`Upgrades`:z[t.ship].name;a.textContent!==s&&(a.textContent=s),o.textContent!==c&&(o.textContent=c,o.parentElement.hidden=!c)}roomCode(e){if(this.inviteCode===e)return;this.inviteCode=e;let t=this.root.querySelector(`.deck-room`);if(!t)return;this.error(``);let n=location.hostname,r=n===`[::1]`||/^127(?:\.\d+){3}$/.test(n)||/(?:^|\.)localhost\.?$/.test(n);t.innerHTML=e?`<section class="deck-invite">
      <span>Room <strong></strong></span>
      <button data-go="copy" class="deck-text">${Q(`link`)}<span>Copy invite</span></button>
    </section>
    ${r?`<p class="deck-local"><strong>This link works only on this device.</strong> For LAN play, share the server’s LAN address and this room code.</p>`:``}`:`<p>Invites unavailable</p>`,e&&(t.querySelector(`strong`).textContent=e)}async copyInvite(e){let t=new URL(location.pathname,location.origin);t.searchParams.set(`room`,e);let n=this.root.querySelector(`.deck-invite button`);try{await navigator.clipboard.writeText(t.href),n.innerHTML=`${Q(`check`)}<span>Link copied</span>`}catch{if(!n.isConnected)return;let e=document.createElement(`input`);e.type=`text`,e.readOnly=!0,e.value=t.href,e.setAttribute(`aria-label`,`Invite link`),n.replaceWith(e),e.select(),this.error(`Copy the selected link or share the room code.`)}}confirmLeave(e,t=!1){this.show(`leave`,`<div class="deck-page">
      ${xu(t?`Close the room?`:`End the match?`,`Room host`,!1)}
      <p>When the host leaves, all pilots disconnect.${t?``:` Everyone keeps their cash.`}</p>
      ${$(`back`,`back`,`Stay`)}
      ${$(`leave`,`leave`,t?`Close room`:`End match`)}
    </div>`,{back:e,leave:()=>this.options.onLeave()})}guests(e,t){let n=this.root.querySelector(`.deck-guests`);if(!n)return;let r=`${e} ${e===1?`guest`:`guests`} · ${t} ready`;if(n.textContent!==r){n.textContent=r;let e=this.root.querySelector(`.deck-board-status`);e&&(e.textContent=r)}}nextFlight(e){if(!this.resultRefit)return;this.resultRefit.activeShip=e;let t=this.root.querySelector(`.deck-next`);if(t){let n=z[e];t.dataset.team=String(n.team),t.querySelector(`strong`).innerHTML=`${kl(n.team)}${R[n.team]} / ${n.name}`}this.showReady(!1)}showReady(e){let t=this.root.querySelector(`[data-go="ready"]`);t&&(t.setAttribute(`aria-pressed`,String(e)),t.innerHTML=`${Q(`check`)}${e?`Undo ready`:`Ready`}${Q(`enter`)}`)}showStandings(e,t,n,r){let i=e.pilots.some(e=>!e.bot&&e.id!==t)&&e.pilots.some(e=>e.bot),a=document.createElement(`dialog`);a.className=`deck-board`,a.setAttribute(`aria-labelledby`,`deck-board-title`),a.innerHTML=`
      <div class="deck-board-tools">
        <button class="deck-back">${Q(`back`)}Back</button>
        <span class="deck-board-status" role="status">${n===`join`?`The host can restart at any time.`:``}</span>
        ${i?`<button class="deck-filter">Show AI</button>`:``}
      </div>
      <h2 id="deck-board-title">Final standings</h2>
      <p>Team ranks include AI. Flight cash excludes personal win bonuses.</p>
      <div class="deck-ledger" tabindex="0" role="region" aria-label="Pilot standings"></div>`;let o=a.querySelector(`.deck-ledger`);for(let n of[0,1]){let i=document.createElement(`table`);i.dataset.team=String(n),i.ariaLabel=R[n]+` standings`;let a=r[n];i.innerHTML=`
        <thead>
          <tr><th colspan="7"><div>${kl(n)}${R[n]}
            <span>${e.fractures[n]} mined</span>${G(e.teamCash[n])}
          </div></th></tr>
          <tr><th>Pilot</th><th>Ship</th><th>Mined</th><th>Hot</th><th>Kills</th><th>Lost</th><th>Flight cash</th></tr>
        </thead>
        <tbody>${a.map(({pilot:e,rank:n,cash:r,bonus:i})=>{let a=e.id===t?`You`:e.bot?`AI`:`Peer`;return`<tr data-role="${a}">
            <th scope="row"><div><b>#${n}</b><bdi></bdi><small>${a}</small></div></th>
            <td data-label="Ship">${z[e.ship].name}</td>
            <td data-label="Mined">${e.mined}</td><td data-label="Hot">${e.hotMined}</td>
            <td data-label="Kills">${e.kills}</td><td data-label="Lost">${e.deaths}</td>
            <td><strong>${G(r)}</strong>${i?`<small>+${K(i)} win</small>`:``}</td>
          </tr>`}).join(``)}
        ${a.every(e=>e.pilot.bot)?`<tr class="deck-only-ai"><td colspan="7">All pilots on this team were AI.</td></tr>`:``}
        </tbody>`,i.querySelectorAll(`bdi`).forEach((e,t)=>{e.textContent=a[t].pilot.name}),o.append(i)}n===`host`&&(a.querySelector(`.deck-board-status`).textContent=this.root.querySelector(`.deck-guests`).textContent);let s=a.querySelector(`.deck-filter`);o.classList.toggle(`deck-humans`,i),s&&(s.onclick=()=>{this.options.sound(`select`),s.textContent=o.classList.toggle(`deck-humans`)?`Show AI`:`Hide AI`,o.scrollTop=0}),a.querySelector(`.deck-back`).onclick=()=>a.close(),a.onclose=()=>{a.isConnected&&this.options.sound(`back`),a.remove()},this.root.querySelector(`.deck`).append(a),a.showModal()}results(e,t,n,r=e.pilots[t].ship,i,a,o=!1){let s=e.pilots[t],c={activeShip:r,teamLock:n===`solo`?void 0:s.team,guest:n===`join`,onLoadout:i},l=()=>this.results(e,t,n,c.activeShip,i,a,o),u=e.teamCash[s.team]-e.teamCash[1-s.team],d=u>0?`Victory`:u<0?`Defeat`:`Draw`,f=[Fl(e,0),Fl(e,1)],{rank:p,bonus:m}=f[s.team].find(e=>e.pilot.id===t),h=eu(e,a),g=R.map((t,n)=>`<tr data-team="${n}">
      <th scope="row"><span>${kl(n===0?0:1)}${t}</span></th>
      <td>${e.fractures[n]}</td>
      <td>${G(e.teamCash[n])}</td>
    </tr>`).join(``),_=Math.max(...e.teamCash)>=Ie;this.show(`results`,`<div class="deck-page">
      <div class="deck-outcome">
        ${xu(d,_?`${K(Ie)} reached`:`Time expired`,!1)}
        ${h?`<p class="deck-finish"></p>`:``}
        <button class="deck-rank" data-team="${s.team}" data-go="standings" aria-label="Standings"
          aria-describedby="deck-rank" aria-haspopup="dialog" aria-keyshortcuts="S">
          <span id="deck-rank">Team rank #${p}</span>
          <strong><kbd aria-hidden="true">S</kbd>Standings ${Q(`next`)}</strong>
        </button>
      </div>
      <table class="deck-final" aria-label="Team earnings">
        <thead><tr><th>Team</th><th>Mined</th><th>Cash</th></tr></thead>
        <tbody>${g}</tbody>
      </table>
      <dl class="deck-stats" aria-label="Your flight">
        <div><dt>Mined</dt><dd>${s.mined}</dd></div>
        <div><dt>In hot zone</dt><dd>${s.hotMined}</dd></div>
        <div><dt>Kills</dt><dd>${s.kills}</dd></div>
        <div><dt>Lost</dt><dd>${s.deaths}</dd></div>
        <div><dt>You earned</dt><dd>+${G(s.earned)}</dd></div>
      </dl>
      ${m?`<p class="deck-payout"><span class="deck-victory">Includes ${K(m)} personal win bonus</span></p>`:``}
      <div class="deck-next">Next flight <strong></strong></div>
      <nav class="deck-list">
        ${!o&&n===`host`?`<p class="deck-guests" role="status"></p>`:``}
        ${o?``:n===`join`?`<p class="deck-restart">The host can start the next round at any time.</p>
          ${$(`ready`,`check`,`Ready`)}`:$(`replay`,`replay`,`Rematch`)}
        ${$(`hangar`,`hangar`,`Hangar`)}
        ${$(`home`,`leave`,n===`solo`?`Main menu`:`Leave room`)}
      </nav>
    </div>`,{standings:()=>this.showStandings(e,t,o?`public`:n,f),replay:this.options.onRematch,ready:()=>{if(!v)return;let e=v.getAttribute(`aria-pressed`)!==`true`;this.showReady(e),this.options.onReady(e)},hangar:()=>{v?.getAttribute(`aria-pressed`)===`true`&&this.options.onReady(!1),(!v||v.isConnected)&&this.hangar(l,c)},home:()=>n===`host`?this.confirmLeave(l,!0):this.options.onLeave()});let v=this.root.querySelector(`[data-go="ready"]`);if(h){let e=this.root.querySelector(`.deck-finish`);if(h.kind===`assist`)e.textContent=`${R[h.team]} won on mining assists.`;else{let t=h.kind===`mine`?`Last cut`:`Last bounty`,n=h.kind===`mine`&&h.rare?` blue ore`:``,r=h.kind===`mine`&&h.hot?` `+Tu:``;e.innerHTML=`${t} · <bdi></bdi> · <strong>${K(h.cash)}${n}${r}</strong>`,e.querySelector(`bdi`).textContent=h.pilot.name,e.dataset.team=String(h.pilot.team)}}this.resultRefit=c,this.nextFlight(r)}};function Nu(e,t){console.error(t);let n=document.createElement(`main`);n.className=`flight-error`,n.setAttribute(`role`,`alert`),n.textContent=e;let r=document.createElement(`button`);r.textContent=`Reload`,r.onclick=()=>location.reload(),n.append(r),document.body.replaceChildren(n)}function Pu(){let e=new URLSearchParams(location.search),t=e.get(`hud`)===`0`||e.has(`cam`),n=document.querySelector(`#flight`),r=document.getElementById(`hud`),i=document.getElementById(`menu`),a=document.getElementById(`flight-status`),o=new en,s=new _c(n,t?0:o.equipped),c=new Rt,l=on(),{settings:u}=l,d=new $l(r),f=new rn(n,u,N,()=>{u.cockpit=!u.cockpit,sn(l)}),p=new Mu(i,{name:l.name,settings:u,career:o,get firstFlight(){return!l.tutorialSeen},onTutorial(e){j(e)},onTutorialExit:ae,onTutorialSeen(){l.tutorialSeen=!0,sn(l)},onRestartStep:F,onName(e){l.name=e,sn(l)},onSettings(e){Object.assign(u,e),sn(l),ne()},onLaunch(e,t,n=``){j(t,{mode:e,code:n})},onStart(){h&&h.mode===`host`&&h.waiting&&!E&&(h.start(),M(h))},onReady(e){x&&h?.setReady(e)},onResume:P,onLeave:A,onRematch(){h&&h.mode!==`join`&&x&&(h.rematch(),M(h))},sound:e=>c.ui(e)}),m=null,h=null,g=null,_=null,v=-1,y=!1,b=null,x=!1,S=performance.now(),C=0,w=!1,T=!1,E=!1,ee=new AbortController,{signal:D}=ee,O=window,k=()=>c.unlock();if(window.addEventListener(`keydown`,k,{signal:D,capture:!0}),window.addEventListener(`pointerdown`,k,{signal:D,capture:!0}),window.addEventListener(`focus`,()=>o.refresh(),{signal:D}),window.addEventListener(`storage`,e=>{e.key===`sunder.preferences`&&!l.tutorialSeen&&(l.tutorialSeen=on().tutorialSeen)},{signal:D}),window.addEventListener(`resize`,ne,{signal:D}),document.addEventListener(`visibilitychange`,ne,{signal:D}),n.addEventListener(`webglcontextlost`,e=>{e.preventDefault(),E=!0,N(),a.classList.add(`restoring`),a.querySelector(`span`).textContent=`Restoring graphics. Reload if this continues.`,a.hidden=!1},{signal:D}),n.addEventListener(`webglcontextrestored`,()=>{E=!1,a.hidden=!0,ne()},{signal:D}),a.hidden=!0,t)r.hidden=i.hidden=!0;else if(e.has(`room`)){let t=e.get(`room`).trim().toUpperCase();/^[A-Z0-9]{6}$/.test(t)?p.multiplayer(t):p.multiplayer(``,`Check the room code in your invitation.`)}else p.home();function A(){if(m&&!h)return m.cancel();ae(),p.home()}async function j(e,n){if(m||t)return;let r=new AbortController,i=e=>{if(m?.controller===r){if(!n)return p.cancelTutorial(e);ae(),n.mode===`solo`?p.home(e):p.multiplayer(n.code,e)}};if(m={controller:r,cancel:()=>i()},E)return i(`Wait for graphics to return and try again.`);let a=!0;try{if(p.pending(T?`Preparing your ship`:`Loading the asteroid field`),await s.load(e.ship),r.signal.aborted)return;if(v=e.ship,a=!1,!n){g=new ul(e),M(g);return}let{mode:t,code:o}=n;t===`public`&&p.pending(`Finding a public lobby`),t===`host`&&p.pending(`Creating room`),t===`join`&&p.pending(`Connecting to host`);let c=await rl.open(t,e,o,i,r.signal,ie,t===`host`);if(r.signal.aborted){c.close();return}h=c,c.waiting?p.waiting(c.state,c.localId,c.mode,c.code):M(c)}catch(e){i(a?`Flight assets could not load. Check your connection and try again.`:e instanceof Error?e.message:`Could not start the match.`)}}function M(e){_=e.state.seed,s.resetFlight(),d.resetFlight(),x=y=!1,S=performance.now(),document.hidden||E?N():P()}function te(e,t,n){return h!==e||!e.refit(n,t)||h!==e?!1:(n.ship!==e.pilot.ship&&s.preload(n.ship).catch(()=>void 0),!0)}function N(){if(!(_===null||y||x)){if(y=!0,f.stop(),d.hide(),g)p.pauseTutorial();else if(h){let e=h,t=e.state.seed;p.pause(e.mode,e.code,{pilot:e.pilot,nextProfile:e.nextProfile,state:e.state,onLoadout(n){te(e,t,n)&&x&&p.nextFlight(e.nextShip)}})}}}function ne(){b=null}function P(){let e=g??h;!e||_===null||x||E||((g||h?.mode===`solo`)&&(S=performance.now()),b=null,y=!1,p.hide(),f.resume(e.pilot,g?re:void 0))}function re(){!g||y||x||F()}function F(){!g||x||E||(g.resetObjective(),s.resetFlight(),y?P():f.reset(g.pilot))}function ie(e,t){o.settle(e.seed,t,e.pilots[t].earned)}function ae(){let t=m?.controller;if(m=null,g=null,h&&(ie(h.state,h.localId),h.close(),h=null,o.endFlight(),o.refresh(),e.has(`room`))){let e=new URL(location.href);e.searchParams.delete(`room`),history.replaceState(null,``,e)}t?.abort(),f.stop(),d.hide(),b=null,_=null,y=x=!1}function oe(e){let t=h,n=g,r=n??t;t&&!t.waiting&&t.state.seed!==_&&M(t);let i=performance.now(),a=(i-S)/1e3;S=i;let m=Math.min(a,.1);if(!r||t?.waiting){if(!e)return;t&&p.waitingUpdate(t.state,t.code);let n=!E&&s.menu(p.previewShip,m,u,p.inHangar,p.cockpitPreview);n?c.play(n):c.menu(m,u);return}let C=e&&!document.hidden&&!E;if(p.inHangar&&(b=null),b){C&&t&&p.flightUpdate(t.pilot,t.nextProfile,t.code,t.state),c.play(b);return}let w=f.sample(r.pilot,m),T=n?.revision,ee=t&&t.mode!==`solo`?a:Math.min(a,.25),D=r.advance(ee,w,y);if(n)n.revision!==T&&(f.reset(n.pilot),s.resetFlight()),n.done&&!x&&(x=y=!0,f.stop(),d.hide(),p.tutorialComplete());else if(t){if(h!==t)return;if(ie(t.state,t.localId),!x&&t.state.left<=0){x=!0,y=!1,f.stop(),d.hide(),t.pilot.earned&&Pe(l.name,o.earned).catch(()=>{});let e=t.state;p.results(e,t.localId,t.mode,t.nextShip,n=>{te(t,e.seed,n)},D.at(-1),t.publicLobby)}}if(!C&&x)return;let O=r.pilot.ship;O!==v&&(v=O,s.resetFlight(),s.load(O).then(ne,e=>{console.warn(`Ship view unavailable. Continuing in chase view.`,e)}));let k=u.cockpit&&!s.hasCockpit(O),A=y&&(!t||t.mode===`solo`),j={state:C&&t?t.view():r.state,localId:r.localId,events:D,dt:A?0:m,settings:k?{...u,cockpit:!1}:u,paused:y||!C,tutorial:n?.progress};c.play(j),C&&(y&&t&&p.flightUpdate(t.pilot,t.nextProfile,t.code,t.state),x&&t?.mode===`host`&&p.guests(t.guestCount,t.readyCount),p.inHangar?s.menu(p.previewShip,m,u,!0,p.cockpitPreview):(A&&(b=j),s.play(j))),x||d.play(j,s.camera,f.scores,t?.code)}function I(){oe(!0),C=requestAnimationFrame(I)}let se=window.setInterval(()=>{document.hidden&&h&&h.mode!==`solo`&&oe(!1)},200);function ce(){w||(w=!0,ee.abort(),cancelAnimationFrame(C),clearInterval(se),ae(),f.dispose(),p.dispose(),d.dispose(),c.dispose(),s.dispose(),delete O.__sunderAudio)}window.addEventListener(`pagehide`,e=>{e.persisted?m&&A():ce()},{signal:D}),s.ready.then(()=>{T=!0,m&&!h&&!g&&p.pending(`Preparing your ship`)},e=>{w||(ce(),Nu(`The flight assets could not load. Check your connection and reload the page.`,e))}),C=requestAnimationFrame(I)}try{Pu()}catch(e){Nu(`Beltbreakers could not start. Enable WebGL 2 and hardware acceleration, then reload the page.`,e)}