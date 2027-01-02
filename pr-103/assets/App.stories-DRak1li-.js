import{n as e}from"./rolldown-runtime-Dxh6kD9_.js";import{A as t,C as n,D as r,E as i,O as a,S as o,a as s,b as c,c as l,d as u,g as d,h as f,i as p,j as m,k as ee,l as h,lt as g,m as te,n as ne,o as _,r as re,s as v,u as y,v as ie,w as b,x as ae,y as x}from"./iframe-C0Op5QsY.js";import{a as oe,c as se,d as ce,f as le,i as S,l as C,n as ue,o as de,p as fe,r as pe,s as me,t as he,u as ge}from"./Viewer-BYRGi0Zy.js";import{t as w}from"./jsx-runtime-DclU3Yl9.js";import{n as _e,r as T,t as E}from"./dots-BRsag1FS.js";import{n as ve,r as D,t as ye}from"./Queue-DBEZsKJD.js";import{a as be,c as xe,d as Se,f as Ce,g as we,h as Te,i as Ee,l as De,m as Oe,n as ke,o as Ae,p as je,r as Me,s as Ne,t as Pe,u as Fe}from"./Settings-HMbXwExO.js";function Ie(e,t){return e.kind===`orchestrator`||e.slug===t?.slug?e:Be}function Le(e,t){let n=Ie(e,t),r=[{label:`Docket`,aria:`Docket chat`,title:`The orchestrator: Docket's chat about every docket and the app`,target:Be,current:n.kind===`orchestrator`}];return t&&(r.push({label:t.title,title:`${t.title}: the item's worker`,target:{kind:`worker`,slug:t.slug},current:n.kind===`worker`}),n.kind===`task`&&r.push({label:n.task,title:`The ${n.task} session under the worker (read-only)`,target:n,current:!0})),r}function Re(e,t){let n=e.filter(e=>e.slug===t.slug),r=n.find(e=>!e.task),i=n.filter(e=>e.task);return!r&&!i.length?null:{target:{kind:`worker`,slug:t.slug},label:`Worker`,agent:r?.agent??``,status:r?.status??`unknown`,children:i.map(e=>({target:{kind:`task`,slug:t.slug,agent:e.agent,task:e.task},label:e.task,agent:e.agent,status:e.status,children:[]}))}}function ze(e,t){return e.kind===t.kind?e.kind===`orchestrator`?!0:e.kind===`worker`?e.slug===t.slug:e.agent===t.agent:!1}var Be;function Ve(){return(Ve=e((()=>{Be={kind:`orchestrator`}})))()}function He(e,t){let n=e===``?[]:e.split(`
`),r=t.split(`
`),i=0;for(;i<n.length&&i<r.length&&n[i]===r[i];)i++;let a=n.length,o=r.length;for(;a>i&&o>i&&n[a-1]===r[o-1];)a--,o--;let s=new Set,c=a-i,l=o-i;if(l===0)return s;if(c===0||c*l>Ue){for(let e=i;e<o;e++)s.add(e);return s}let u=Array.from({length:c+1},()=>new Uint32Array(l+1));for(let e=c-1;e>=0;e--)for(let t=l-1;t>=0;t--)u[e][t]=n[i+e]===r[i+t]?u[e+1][t+1]+1:Math.max(u[e+1][t],u[e][t+1]);let d=0,f=0;for(;f<l;)d<c&&n[i+d]===r[i+f]?(d++,f++):d<c&&u[d+1][f]>=u[d][f+1]?d++:(s.add(i+f),f++);return s}var Ue;function O(){return(O=e((()=>{Ue=4e6})))()}function We(e){for(let t of Array.from(e.querySelectorAll(k))){let e=t.parentNode;for(;t.firstChild;)e.insertBefore(t.firstChild,t);e.removeChild(t),e.normalize()}}function Ge(e){let t=[],n=``,r=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);for(let e=r.nextNode();e;e=r.nextNode()){let r=e,i=[],a=r.data;for(let e=0;e<a.length;e++)/\s/.test(a[e])||(i.push(e),n+=a[e]);t.push({node:r,chars:i})}return{nodes:t,flat:n}}function Ke(e,t,n,r){let i=r.replace(/\s+/g,``);for(let t of Array.from(e.querySelectorAll(`h1,h2,h3,h4,h5,h6`))){if((t.textContent??``).replace(/\s+/g,``)!==i)continue;let e=0;for(let{node:r,chars:i}of n){if(t.contains(r))return e;e+=i.length}}return t.indexOf(i)}function qe(e,t){We(e);let n=new Set;for(let r of t){let{nodes:t,flat:i}=Ge(e),a=r.quote.replace(/\s+/g,``);if(!a){n.add(r.id);continue}let o=r.heading?Math.max(0,Ke(e,i,t,r.heading)):0,s=i.indexOf(a,o);if(s<0&&(s=i.indexOf(a)),s<0){n.add(r.id);continue}let c=s+a.length,l=[],u=0;for(let{node:e,chars:n}of t){let t=Math.max(s,u),r=Math.min(c,u+n.length);t<r&&l.push({node:e,start:n[t-u],stop:n[r-u-1]+1}),u+=n.length}for(let{node:e,start:t,stop:n}of l.reverse()){let i=document.createRange();i.setStart(e,t),i.setEnd(e,n);let a=document.createElement(`mark`);a.className=`anchor`,a.dataset.thread=r.id,i.surroundContents(a)}}return n}var k;function Je(){return(Je=e((()=>{k=`mark.anchor`})))()}function Ye(e){let{slug:t,threads:n}=e,[r,i]=(0,A.useState)(null),a=async e=>{try{return i(null),await e(),!0}catch(e){return i(String(e)),!1}},o=n.filter(e=>!e.resolved),s=n.filter(e=>e.resolved),c=e=>e.messages[e.messages.length-1],l=o.filter(e=>c(e)?.author===`you`&&c(e)?.state!==`queued`),u=l.some(e=>c(e)?.state===`submitted`),d=`item's worker`;return(0,j.jsxs)(`aside`,{className:`threads`,"aria-label":`Comments`,children:[e.queued>0&&(0,j.jsxs)(`div`,{className:`submit-bar`,children:[(0,j.jsxs)(`span`,{children:[e.queued,` unsent `,e.queued===1?`comment`:`comments`]}),(0,j.jsxs)(`button`,{className:`primary`,onClick:()=>a(()=>b.submitComments(t)),children:[`Submit (`,e.queued,`)`]})]}),l.length>0&&(0,j.jsxs)(`div`,{className:`awaiting`,role:`status`,children:[(0,j.jsx)(`span`,{className:`dot busy pulse`}),(0,j.jsx)(`span`,{children:u?`Sending ${l.length===1?`your comment`:`${l.length} comments`} to the ${d}…`:`The ${d} has ${l.length===1?`your comment`:`${l.length} comments`}; waiting for ${l.length===1?`its reply`:`replies`}.`})]}),r&&(0,j.jsx)(`div`,{className:`error`,children:r}),e.draft&&(0,j.jsx)(Ze,{quote:e.draft.quote,placeholder:`Comment on this passage…`,onCancel:e.onDraftDone,onSend:async n=>{await a(()=>b.addComment(t,{quote:e.draft.quote,heading:e.draft.heading,body:n}))&&e.onDraftDone()}}),!n.length&&!e.draft&&(0,j.jsx)(`p`,{className:`muted threads-empty`,children:`Select text in the doc to comment on it.`}),[...o,...s].map(n=>(0,j.jsx)(Xe,{thread:n,missing:e.missing.has(n.id),active:e.active===n.id,onActive:()=>e.onActive(n.id),onDeactivate:()=>e.active===n.id&&e.onActive(null),run:a,slug:t},n.id))]})}function Xe(e){let{thread:t,slug:n,run:r}=e,[i,o]=(0,A.useState)(!1),[s,c]=(0,A.useState)(!t.resolved),{onDeactivate:l}=e;(0,A.useEffect)(()=>{c(!t.resolved),t.resolved&&l()},[t.resolved]);let u=(0,A.useRef)(null);(0,A.useEffect)(()=>{e.active&&u.current?.scrollIntoView?.({block:`nearest`})},[e.active]);let d=t.messages[t.messages.length-1],f=t.kind===`question`?`Accept pick`:d?.author===`claude`?`Accept`:`Resolve`;return t.resolved&&!s?(0,j.jsx)(`div`,{className:`thread resolved`,ref:u,children:(0,j.jsxs)(`button`,{className:`link`,title:`Show the thread and its passage`,onClick:()=>{c(!0),e.onActive()},children:[`✓ Resolved: “`,t.quote.slice(0,60),t.quote.length>60?`…`:``,`”`]})}):(0,j.jsxs)(`div`,{className:`thread ${e.active?`active`:``} ${t.kind}`,ref:u,onClick:e.onActive,"data-thread":t.id,children:[(0,j.jsxs)(`div`,{className:`thread-quote`,children:[t.kind===`question`&&(0,j.jsx)(`span`,{className:`badge warn`,children:`Question`}),e.missing&&(0,j.jsx)(`span`,{className:`badge`,title:`The text this thread was on has been rewritten`,children:`text changed`}),(0,j.jsx)(`blockquote`,{children:t.quote})]}),t.pick&&(0,j.jsxs)(`div`,{className:`pick`,children:[(0,j.jsx)(`strong`,{children:`Claude would pick:`}),` `,t.pick]}),t.messages.map(e=>(0,j.jsxs)(`div`,{className:`msg ${e.author} ${e.state}`,children:[(0,j.jsx)(`span`,{className:`who`,children:e.author===`you`?`You`:`Claude`}),(0,j.jsx)(`span`,{className:`body`,children:e.body}),e.state===`queued`&&(0,j.jsxs)(`span`,{className:`draft-tag`,children:[`unsent`,(0,j.jsx)(`button`,{className:`link`,onClick:()=>r(()=>b.discardComment(n,e.id)),"aria-label":`Discard`,children:`×`})]}),e.state===`submitted`&&(0,j.jsx)(`span`,{className:`draft-tag`,children:`sending…`}),e.state===`delivered`&&e.author===`you`&&e===d&&!t.resolved&&(0,j.jsx)(`span`,{className:`draft-tag`,children:`delivered · waiting for Claude`})]},e.id)),t.readonly?(0,j.jsx)(`p`,{className:`muted small`,children:`Read-only: this thread was on the plan when it locked.`}):i?(0,j.jsx)(Ze,{placeholder:t.resolved?`Reply to reopen…`:`Reply…`,onCancel:()=>o(!1),onSend:async e=>{await r(()=>b.replyComment(n,t.id,e))&&o(!1)}}):(0,j.jsxs)(`div`,{className:`thread-actions`,children:[a(t)&&(0,j.jsx)(`button`,{onClick:()=>r(()=>b.resolveThread(n,t.id)),title:t.kind===`question`?`Go with Claude's pick`:`Close this thread`,children:f}),(0,j.jsx)(`button`,{onClick:()=>o(!0),children:t.resolved?`Reopen`:`Reply`}),t.resolved&&(0,j.jsx)(`button`,{className:`link`,onClick:e=>{e.stopPropagation(),c(!1),l()},children:`Collapse`})]})]})}function Ze(e){let[t,n]=(0,A.useState)(``);return(0,j.jsxs)(`div`,{className:`composer`,onClick:e=>e.stopPropagation(),children:[e.quote&&(0,j.jsx)(`blockquote`,{children:e.quote}),(0,j.jsx)(`textarea`,{autoFocus:!0,value:t,placeholder:e.placeholder,onChange:e=>n(e.target.value),onKeyDown:n=>{n.key===`Enter`&&(n.metaKey||n.ctrlKey)&&t.trim()&&e.onSend(t.trim()),n.key===`Escape`&&e.onCancel()}}),(0,j.jsxs)(`div`,{className:`composer-actions`,children:[(0,j.jsx)(`span`,{className:`muted small`,children:`Queued until you submit`}),(0,j.jsx)(`button`,{onClick:e.onCancel,children:`Cancel`}),(0,j.jsx)(`button`,{className:`primary`,disabled:!t.trim(),onClick:()=>e.onSend(t.trim()),children:`Add`})]})]})}var A,j;function Qe(){return(Qe=e((()=>{A=g(),i(),j=w(),Ye.__docgenInfo={description:`The item doc's comment threads, beside it. Your comments and replies queue until Submit (one way to send);
Claude always replies; only you resolve, and accepting Claude's answer or pick is the same.`,methods:[],displayName:`Threads`,props:{slug:{required:!0,tsType:{name:`string`},description:``},threads:{required:!0,tsType:{name:`Array`,elements:[{name:`Thread`}],raw:`Thread[]`},description:``},missing:{required:!0,tsType:{name:`Set`,elements:[{name:`string`}],raw:`Set<string>`},description:`Threads whose quoted text is no longer in the doc.`},queued:{required:!0,tsType:{name:`number`},description:`Your unsent messages (Submit sends them all).`},draft:{required:!0,tsType:{name:`union`,raw:`Draft | null`,elements:[{name:`Draft`},{name:`null`}]},description:``},onDraftDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},active:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:``},onActive:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(id: string | null) => void`,signature:{arguments:[{type:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},name:`id`}],return:{name:`void`}}},description:``}}}})))()}function $e(e){let{slug:t,text:n}=e,r=ae,i=(0,M.useRef)(null),[a,o]=(0,M.useState)(null),[s,c]=(0,M.useState)(null),l=(0,M.useMemo)(()=>ce(n??``),[n]),[u,d]=(0,M.useState)(e.seen),f=(0,M.useMemo)(()=>u===null||n===null?new Set:He(u,n),[u,n]),p=e.authors.includes(`you`)&&e.authors.includes(`claude`),[m,ee]=(0,M.useState)(null),[h,g]=(0,M.useState)(null),[te,ne]=(0,M.useState)(new Set),_=e.threads.filter(e=>!e.resolved||e.id===h),re=JSON.stringify(_.map(e=>[e.id,e.quote,e.heading]));(0,M.useLayoutEffect)(()=>{if(!i.current)return;et(i.current,f,p?e.authors:[]);let t=qe(i.current,_);for(let e of Array.from(i.current.querySelectorAll(`mark.anchor`)))e.classList.toggle(`active`,e.dataset.thread===h);ne(e=>[...e].sort().join()===[...t].sort().join()?e:t)},[l,re,h,a===null,f,p,e.authors.join()]),(0,M.useEffect)(()=>{n!==null&&b.markSeen(t).catch(()=>{})},[t,n]),(0,M.useEffect)(()=>()=>void b.markSeen(t).catch(()=>{}),[t]);let v=async()=>{if(a!==null)try{await b.saveDoc(t,a),o(null),c(null)}catch(e){c(String(e))}},y=a===null?null:{path:r,label:r,content:a,saved:n??``,readOnly:!1,diskChanged:null,problem:null};return(0,N.jsxs)(`div`,{className:`doc-pane with-threads`,children:[(0,N.jsxs)(`div`,{className:`doc-main`,children:[(0,N.jsxs)(`div`,{className:`doc-tools`,children:[f.size>0&&a===null&&(0,N.jsx)(`button`,{onClick:()=>d(n),title:`Clear the highlights on what changed since you last looked`,children:`Mark read`}),s&&(0,N.jsx)(`span`,{className:`error`,children:s}),a===null&&(0,N.jsx)(`button`,{onClick:()=>o(n??``),title:`Edit the doc's Markdown; saving makes a new version`,children:n===null?`Write it`:`Edit`}),a!==null&&(0,N.jsxs)(N.Fragment,{children:[(0,N.jsx)(`button`,{className:`primary`,onClick:v,disabled:a===(n??``),children:`Save`}),(0,N.jsx)(`button`,{onClick:()=>o(null),children:`Cancel`})]})]}),y?(0,N.jsx)(S,{tab:y,onEdit:o,onSave:v,onReload:()=>{},onKeep:()=>{},onSelect:()=>{}}):n===null?(0,N.jsx)(`div`,{className:`doc-empty muted`,children:e.empty}):(0,N.jsx)(`div`,{className:`doc`,ref:i,dangerouslySetInnerHTML:{__html:l},onClick:e=>{let t=e.target.closest(`mark.anchor`);t?.dataset.thread&&g(t.dataset.thread);let n=e.target.closest(`a`);if(n){e.preventDefault();let t=n.getAttribute(`href`);t&&/^(https?:|mailto:)/i.test(t)&&fe(t)}},onMouseUp:()=>{let e=i.current&&C(i.current,r);e&&ee({quote:e.text,heading:e.heading??null})}})]}),n!==null&&(0,N.jsx)(Ye,{slug:t,threads:e.threads,missing:te,queued:e.queued,draft:m,onDraftDone:()=>{ee(null),window.getSelection()?.removeAllRanges()},active:h,onActive:g})]})}function et(e,t,n){for(let r of Array.from(e.querySelectorAll(`[data-line]`))){let e=Number(r.dataset.line),i=Number(r.dataset.lineEnd),a=Array.from(r.querySelectorAll(`[data-line]`)).map(e=>[Number(e.dataset.line),Number(e.dataset.lineEnd)]),o=!1,s=!1;for(let r=e;r<i;r++)a.some(([e,t])=>r>=e&&r<t)||(t.has(r)&&(o=!0),n[r]===`claude`&&(s=!0));r.classList.toggle(`changed`,o),r.classList.toggle(`by-claude`,s)}}var M,N;function tt(){return(tt=e((()=>{M=g(),le(),ge(),O(),se(),i(),Je(),Qe(),oe(),N=w(),$e.__docgenInfo={description:`The item doc: rendered Markdown, with an Edit toggle (CodeMirror on the source, saved through Docket
as a version by you). Showing it marks it seen, and so does leaving it.

Blocks changed since you last looked are highlighted until you leave or press Mark read (the doc is
recorded as seen at once; the highlights keep the view you came in with). Where you've written some of
the doc too, Claude's blocks have a bar.`,methods:[],displayName:`DocPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},text:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:``},empty:{required:!0,tsType:{name:`string`},description:`Shown while there's no doc yet.`},seen:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:`The text when you last looked (none: you haven't, so nothing is marked new).`},authors:{required:!0,tsType:{name:`Array`,elements:[{name:`union`,raw:`"you" | "claude"`,elements:[{name:`literal`,value:`"you"`},{name:`literal`,value:`"claude"`}]}],raw:`Author[]`},description:"Who wrote each line of `text`."},threads:{required:!0,tsType:{name:`Array`,elements:[{name:`Thread`}],raw:`Thread[]`},description:`The doc's threads.`},queued:{required:!0,tsType:{name:`number`},description:`Your unsent messages.`}}}})))()}function nt(e){return e.briefSubmitted!==null&&e.brief!==null&&e.brief!==e.briefSubmitted}function rt(e){let t=e.tags.kind??``;return t===`pr`?`PR`:t===`issue`?`Issue`:`Item`}function it(e){return e.doc!==null&&e.doc!==(e.seen??``)}function at(e){return e.threads.filter(e=>a(e)&&e.kind!==`question`).length}function ot(e){return e.threads.filter(e=>a(e)&&e.kind===`question`).length}function st(e){return e.threads.flatMap(e=>e.messages).filter(e=>e.state===`queued`).length}function ct(e,t){return t&&dt.includes(t)?t:e?.doc?`doc`:e&&!e.started?`brief`:`item`}function lt(e,t){return e.find(e=>e.slug===t.slug&&!e.task)?.status??null}function ut(e){switch(e){case`working`:return`Claude is working`;case`blocked`:return`Claude is waiting on you`;case`idle`:case`done`:return`Claude is idle`;default:return`No session`}}var dt;function ft(){return(ft=e((()=>{i(),dt=[`brief`,`plan`,`doc`,`item`,`history`,`session`]})))()}function pt(e){let{slug:t,flow:n}=e,r=n.brief??``,i=(0,P.useRef)(null),[a,o]=(0,P.useState)(null),[s,c]=(0,P.useState)(!1),[l,u]=(0,P.useState)(null),d=(0,P.useMemo)(()=>ce(r),[r]),f=(0,P.useMemo)(()=>n.briefSubmitted===null?new Set:He(n.briefSubmitted,r),[n.briefSubmitted,r]);(0,P.useLayoutEffect)(()=>{if(i.current)for(let e of Array.from(i.current.querySelectorAll(`[data-line]`))){let t=Number(e.dataset.line),n=Number(e.dataset.lineEnd),r=!1;for(let e=t;e<n;e++)f.has(e)&&(r=!0);e.classList.toggle(`changed`,r)}},[d,f,a===null]);let p=async t=>{c(!0),u(null);try{await t(),o(null),e.onChanged()}catch(e){u(String(e))}finally{c(!1)}},m=()=>a===null?Promise.resolve():p(()=>b.saveBrief(t,a)),ee=()=>p(()=>b.submitBrief(t,a??r)),h=a===null?nt(n)||!n.started:a!==n.briefSubmitted,g=n.started?n.briefSubmitted===null?`Not submitted yet.`:nt(n)?`Changed since you submitted it.`:`Submitted to the worker.`:`Not submitted: the worker starts when you submit the brief.`,te=a===null?null:{path:`brief.md`,label:`brief.md`,content:a,saved:r,readOnly:!1,diskChanged:null,problem:null};return(0,F.jsxs)(`div`,{className:`doc-pane brief-pane`,children:[(0,F.jsxs)(`div`,{className:`doc-tools`,children:[(0,F.jsx)(`span`,{className:`muted`,children:g}),l&&(0,F.jsx)(`span`,{className:`error`,children:l}),a===null?(0,F.jsx)(`button`,{onClick:()=>o(r),title:`Edit the brief's Markdown; saving makes a new version`,children:`Edit`}):(0,F.jsxs)(F.Fragment,{children:[(0,F.jsx)(`button`,{onClick:m,disabled:s||a===r,children:`Save`}),(0,F.jsx)(`button`,{onClick:()=>o(null),disabled:s,children:`Cancel`})]}),(0,F.jsx)(`button`,{className:`primary`,onClick:ee,disabled:s||!h||!(a??r).trim(),title:n.started?`Send the worker what changed in the brief since you last submitted it`:`Start the item's worker with this brief: it plans the work and runs agents to do it`,children:s?`Submitting…`:`Submit brief`})]}),te?(0,F.jsx)(S,{tab:te,onEdit:o,onSave:m,onReload:()=>{},onKeep:()=>{},onSelect:()=>{}}):(0,F.jsx)(`div`,{className:`doc`,ref:i,dangerouslySetInnerHTML:{__html:d},onClick:e=>{let t=e.target.closest(`a`);if(!t)return;e.preventDefault();let n=t.getAttribute(`href`);n&&/^(https?:|mailto:)/i.test(n)&&fe(n)}})]})}var P,F;function mt(){return(mt=e((()=>{le(),P=g(),ge(),O(),ft(),i(),oe(),F=w(),pt.__docgenInfo={description:``,methods:[],displayName:`BriefPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},flow:{required:!0,tsType:{name:`Flow`},description:``},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`The brief was saved or submitted: read the flow again.`}}}})))()}function I(e){let t=new Map(e.map(e=>[e.id,e])),n=new Map,r=new Set,i=e=>{let a=n.get(e.id);if(a!==void 0)return a;if(r.has(e.id))return 0;r.add(e.id);let o=0;for(let n of e.dependsOn??[]){let e=t.get(n);e&&(o=Math.max(o,i(e)+1))}return r.delete(e.id),n.set(e.id,o),o},a=[];for(let t of e)(a[i(t)]??=[]).push(t);let o=e.flatMap(e=>(e.dependsOn??[]).filter(n=>t.has(n)&&n!==e.id).map(t=>[t,e.id]));return{columns:a.filter(Boolean),edges:o}}function ht(e){return e.version>0&&e.approved!==e.version}function gt(e){return e.filter(e=>e.state===`planned`).map(e=>({id:e.id,agent:e.agent,instructions:e.instructions,criteria:[...e.criteria],dependsOn:[...e.dependsOn??[]]}))}function _t(e){return`t${Math.max(0,...e.map(e=>Number(e.slice(1))).filter(e=>Number.isFinite(e)))+1}`}function vt(e,t){return e.filter(e=>e.id!==t).map(e=>({...e,dependsOn:e.dependsOn.filter(e=>e!==t)}))}function yt(e){let{slug:t,flow:n}=e,{plan:r,tasks:i}=n.tasks,[a,o]=(0,L.useState)(null),[s,c]=(0,L.useState)(!1),[l,u]=(0,L.useState)(null),d=ht(r),f=async()=>{c(!0),u(null);try{await b.submitPlan(t,a??gt(i),r.version),o(null),e.onChanged()}catch(e){u(String(e))}finally{c(!1)}},p=r.version===0?`No worker plan yet: the worker proposes one once it has looked into the brief.`:d?`Version ${r.version}${r.by?`, by ${r.by===`you`?`you`:`the worker`},`:``} is waiting for you. Agents that change the workspace start only once you submit it.`:`You approved version ${r.version}.`;return(0,R.jsxs)(`div`,{className:`doc-pane plan-pane`,children:[(0,R.jsxs)(`div`,{className:`doc-tools`,children:[(0,R.jsx)(`span`,{className:`muted`,children:a?`Editing the planned tasks. Submitting approves the plan as you leave it.`:p}),l&&(0,R.jsx)(`span`,{className:`error`,children:l}),a===null?(0,R.jsx)(`button`,{onClick:()=>o(gt(i)),title:`Change the planned tasks: their agents, instructions, criteria and order`,children:`Edit`}):(0,R.jsx)(`button`,{onClick:()=>o(null),disabled:s,children:`Cancel`}),(0,R.jsx)(`button`,{className:`primary`,onClick:f,disabled:s||r.version===0&&!a?.length||a===null&&!d,title:`Approve the plan as shown: the worker starts its tasks, each agent within worker.md`,children:s?`Submitting…`:`Submit plan`})]}),a?(0,R.jsx)(St,{draft:a,started:i.filter(e=>e.state!==`planned`),agents:n.agents,onChange:o}):i.length===0?(0,R.jsx)(`div`,{className:`doc-empty muted`,children:`The worker plan shows here: each worker task, the agent that runs it, and what it waits for.`}):(0,R.jsx)(bt,{tasks:i,agents:n.agents})]})}function bt(e){let t=I(e.tasks),n=(0,L.useRef)(null),[r,i]=(0,L.useState)([]),[a,o]=(0,L.useState)({w:0,h:0}),s=JSON.stringify(e.tasks);return(0,L.useLayoutEffect)(()=>{let e=n.current;if(!e)return;let r=()=>{let n=e.getBoundingClientRect(),r=t=>e.querySelector(`[data-task="${t}"]`)?.getBoundingClientRect(),a=[];for(let[i,o]of t.edges){let t=r(i),s=r(o);if(!t||!s)continue;let c=t.right-n.left+e.scrollLeft,l=t.top+Math.min(t.height/2,28)-n.top+e.scrollTop,u=s.left-n.left+e.scrollLeft,d=s.top+Math.min(s.height/2,28)-n.top+e.scrollTop,f=(c+u)/2;a.push(`M${c},${l} C${f},${l} ${f},${d} ${u-6},${d}`)}i(a),o({w:e.scrollWidth,h:e.scrollHeight})};if(r(),typeof ResizeObserver>`u`)return;let a=new ResizeObserver(r);return a.observe(e),()=>a.disconnect()},[s]),(0,R.jsxs)(`div`,{className:`plan-graph`,ref:n,children:[(0,R.jsxs)(`svg`,{className:`plan-edges`,width:a.w,height:a.h,"aria-hidden":!0,children:[(0,R.jsx)(`defs`,{children:(0,R.jsx)(`marker`,{id:`plan-arrow`,viewBox:`0 0 8 8`,refX:`1`,refY:`4`,markerWidth:`8`,markerHeight:`8`,orient:`auto`,children:(0,R.jsx)(`path`,{d:`M0,0 L8,4 L0,8 z`})})}),r.map((e,t)=>(0,R.jsx)(`path`,{d:e,markerEnd:`url(#plan-arrow)`},t))]}),t.columns.map((t,n)=>(0,R.jsx)(`div`,{className:`plan-col`,children:t.map(t=>(0,R.jsx)(xt,{task:t,start:e.agents.find(e=>e.name===t.agent)?.start},t.id))},n))]})}function xt({task:e,start:t}){return(0,R.jsxs)(`section`,{className:`plan-task ${e.state}`,"data-task":e.id,"aria-label":`Task ${e.id}`,children:[(0,R.jsxs)(`header`,{children:[(0,R.jsx)(`span`,{className:`plan-id`,children:e.id}),(0,R.jsx)(`span`,{className:`plan-agent`,children:e.agent}),t&&(0,R.jsx)(`span`,{className:`plan-start ${t}`,children:Ct[t]}),(0,R.jsx)(`span`,{className:`plan-state ${e.state}`,children:e.state})]}),(0,R.jsx)(`p`,{className:`plan-instructions`,children:e.instructions}),e.criteria.length>0&&(0,R.jsx)(`ul`,{className:`plan-criteria`,"aria-label":`Criteria`,children:e.criteria.map((e,t)=>(0,R.jsx)(`li`,{children:e},t))}),e.dependsOn?.length?(0,R.jsxs)(`div`,{className:`plan-deps muted`,children:[`Waits for `,e.dependsOn.join(`, `)]}):null,e.summary&&(0,R.jsx)(`div`,{className:`plan-summary`,children:e.summary})]})}function St(e){let{draft:t,onChange:n}=e,r=(e,r)=>n(t.map(t=>t.id===e?{...t,...r}:t)),i=()=>{let r=_t([...e.started,...t].map(e=>e.id));n([...t,{id:r,agent:e.agents.find(e=>e.start!==`not-allowed`)?.name??``,instructions:``,criteria:[],dependsOn:[]}])},a=n=>[...e.started.map(e=>e.id),...t.map(e=>e.id)].filter(e=>e!==n);return(0,R.jsxs)(`div`,{className:`plan-editor`,children:[t.map(i=>(0,R.jsxs)(`section`,{className:`plan-task editing`,"aria-label":`Edit task ${i.id}`,children:[(0,R.jsxs)(`header`,{children:[(0,R.jsx)(`span`,{className:`plan-id`,children:i.id}),(0,R.jsx)(`select`,{"aria-label":`Agent`,value:i.agent,onChange:e=>r(i.id,{agent:e.target.value}),children:e.agents.map(e=>(0,R.jsxs)(`option`,{value:e.name,children:[e.name,` (`,Ct[e.start],`)`]},e.name))}),(0,R.jsx)(`button`,{className:`plan-remove`,onClick:()=>n(vt(t,i.id)),title:`Take this task out of the plan`,children:`Remove`})]}),(0,R.jsxs)(`label`,{children:[`Instructions`,(0,R.jsx)(`textarea`,{rows:4,value:i.instructions,onChange:e=>r(i.id,{instructions:e.target.value})})]}),(0,R.jsxs)(`label`,{children:[`Criteria, one a line`,(0,R.jsx)(`textarea`,{rows:2,value:i.criteria.join(`
`),onChange:e=>r(i.id,{criteria:e.target.value.split(`
`)})})]}),a(i.id).length>0&&(0,R.jsxs)(`fieldset`,{className:`plan-deps-edit`,children:[(0,R.jsx)(`legend`,{children:`Waits for`}),a(i.id).map(e=>(0,R.jsxs)(`label`,{children:[(0,R.jsx)(`input`,{type:`checkbox`,checked:i.dependsOn.includes(e),onChange:t=>r(i.id,{dependsOn:t.target.checked?[...i.dependsOn,e]:i.dependsOn.filter(t=>t!==e)})}),e]},e))]})]},i.id)),(0,R.jsx)(`button`,{className:`plan-add`,onClick:i,children:`Add task`})]})}var L,R,Ct;function wt(){return(wt=e((()=>{L=g(),i(),R=w(),Ct={auto:`starts on its own`,approve:`asks you first`,"not-allowed":`not allowed`},yt.__docgenInfo={description:``,methods:[],displayName:`PlanPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},flow:{required:!0,tsType:{name:`Flow`},description:``},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}},bt.__docgenInfo={description:`The tasks in columns, with an arrow from each task to those that wait for it.`,methods:[],displayName:`PlanGraph`,props:{tasks:{required:!0,tsType:{name:`Array`,elements:[{name:`Task`}],raw:`Task[]`},description:``},agents:{required:!0,tsType:{name:`Array`,elements:[{name:`AgentStart`}],raw:`AgentStart[]`},description:``}}}})))()}function Tt(e,t=Date.now()/1e3){let n=Math.max(0,t-e);return n<60?`just now`:n<3600?`${Math.floor(n/60)}m ago`:n<86400?`${Math.floor(n/3600)}h ago`:new Date(e*1e3).toLocaleDateString()}function Et(e){let{slug:t}=e,[n,r]=(0,z.useState)(null),[i,a]=(0,z.useState)(null),[o,s]=(0,z.useState)(null),[c,l]=(0,z.useState)(null);(0,z.useEffect)(()=>{let e=!0;return b.docHistory(t).then(t=>e&&r(t)).catch(t=>e&&l(String(t))),()=>{e=!1}},[t,e.current]),(0,z.useEffect)(()=>{if(!i)return s(null);let e=!0;return b.docVersion(t,i).then(t=>e&&s(t)).catch(t=>e&&l(String(t))),()=>{e=!1}},[t,i]);let u=(0,z.useMemo)(()=>ce(o??``),[o]),d=(0,z.useMemo)(()=>o===null||e.current===null?new Set:He(e.current,o),[o,e.current]),f=n?.[0]?.id,p=async n=>{if(await te(`Restore the version from ${Tt(n.at)} ("${n.summary}")? It becomes the doc's newest version; nothing is lost.`,`Restore`))try{await b.restoreDoc(t,n.id),e.onRestored()}catch(e){l(String(e))}},m=n?.find(e=>e.id===i);return(0,B.jsxs)(`div`,{className:`doc-pane history`,children:[(0,B.jsxs)(`aside`,{className:`versions`,"aria-label":`Versions`,children:[c&&(0,B.jsx)(`div`,{className:`error`,children:c}),n===null?(0,B.jsx)(`p`,{className:`muted`,children:`Loading…`}):n.length===0?(0,B.jsx)(`p`,{className:`muted`,children:`No versions yet. Every change to the doc, by you or Claude, becomes one.`}):(0,B.jsx)(`ol`,{children:n.map(e=>(0,B.jsx)(`li`,{children:(0,B.jsxs)(`button`,{className:`version ${i===e.id?`on`:``}`,"aria-current":i===e.id?`true`:void 0,onClick:()=>a(e.id),children:[(0,B.jsx)(`span`,{className:`who ${e.author}`,children:e.author===`you`?`You`:`Claude`}),(0,B.jsx)(`span`,{className:`summary`,children:e.summary}),(0,B.jsxs)(`span`,{className:`muted small`,children:[Tt(e.at),e.id===f&&` · current`]})]})},e.id))})]}),(0,B.jsxs)(`div`,{className:`doc-main`,children:[m&&(0,B.jsxs)(`div`,{className:`doc-tools`,children:[(0,B.jsx)(`span`,{className:`muted`,children:m.id===f?`The current version.`:`Highlighted: what differs from the current doc.`}),m.id!==f&&(0,B.jsx)(`button`,{className:`primary`,onClick:()=>p(m),children:`Restore this version`})]}),o===null?(0,B.jsx)(`div`,{className:`doc-empty muted`,children:`Pick a version to see it.`}):(0,B.jsx)(`div`,{className:`doc`,ref:e=>{if(e)for(let t of Array.from(e.querySelectorAll(`[data-line]`))){let e=Number(t.dataset.line),n=Number(t.dataset.lineEnd),r=!1;for(let t=e;t<n;t++)d.has(t)&&(r=!0);t.classList.toggle(`changed`,r)}},dangerouslySetInnerHTML:{__html:u}})]})]})}var z,B;function Dt(){return(Dt=e((()=>{z=g(),i(),ge(),O(),f(),B=w(),Et.__docgenInfo={description:`The item doc's history: every version, newest first, with who made it. Picking one shows it, with
what differs from the current doc highlighted. Restoring it adds it as a new version; nothing in the
history is ever lost.`,methods:[],displayName:`History`,props:{slug:{required:!0,tsType:{name:`string`},description:``},current:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:``},onRestored:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function Ot({item:e,states:t,shown:n,onShow:r}){let i=Re(t,e);if(!i)return(0,V.jsxs)(`div`,{className:`session-tree empty`,children:[(0,V.jsx)(`p`,{className:`muted`,children:`No Claude session is running for this item.`}),(0,V.jsx)(`button`,{onClick:()=>r({kind:`worker`,slug:e.slug}),children:`Open the worker in the Claude panel`})]});let a=e=>{let t=ze(e.target,n);return(0,V.jsxs)(`li`,{children:[(0,V.jsxs)(`button`,{className:`session-node ${t?`on`:``}`,"aria-current":t?`true`:void 0,onClick:()=>r(e.target),title:t?`Shown in the Claude panel`:`Show in the Claude panel`,children:[(0,V.jsx)(`span`,{className:`dot ${e.status===`working`?`busy pulse`:e.status===`blocked`?`err`:e.status===`unknown`?``:`ok`}`}),(0,V.jsx)(`span`,{className:`session-label`,children:e.label}),(0,V.jsx)(`span`,{className:`session-status muted`,children:kt[e.status]})]}),e.children.length>0&&(0,V.jsx)(`ul`,{children:e.children.map(a)})]},e.agent||e.label)};return(0,V.jsx)(`nav`,{className:`session-tree`,"aria-label":`The item's sessions`,children:(0,V.jsx)(`ul`,{children:a(i)})})}var V,kt;function At(){return(At=e((()=>{Ve(),V=w(),kt={working:`working`,blocked:`waiting on you`,idle:`idle`,done:`idle`,unknown:`not running`},Ot.__docgenInfo={description:``,methods:[],displayName:`SessionTree`,props:{item:{required:!0,tsType:{name:`Item`},description:``},states:{required:!0,tsType:{name:`Array`,elements:[{name:`AgentState`}],raw:`AgentState[]`},description:``},shown:{required:!0,tsType:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},description:`What the Claude panel shows now.`},onShow:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(t: PanelTarget) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},name:`t`}],return:{name:`void`}}},description:``}}}})))()}function jt(e){let{item:t,flow:n}=e,[r,i]=(0,Nt.useState)(!1),[a,o]=(0,Nt.useState)(null),s=ct(n,e.view),c=lt(e.states,t),l=Mt(n?.doc??null)&&c===`working`,u=async()=>{if(n?.brief){i(!0),o(null);try{await b.submitBrief(t.slug,n.brief),e.onChanged()}catch(e){o(String(e))}finally{i(!1)}}},d=e=>e===`brief`?`Brief`:e===`plan`?`Plan`:e===`doc`?`Doc`:e===`item`?rt(t):e===`history`?`History`:`Session`,f={kind:`worker`,slug:t.slug};return(0,H.jsxs)(`div`,{className:`item-tab`,children:[(0,H.jsxs)(`header`,{className:`item-head`,children:[(0,H.jsx)(`span`,{className:`item-title`,title:t.title,children:t.title}),n?.started&&(0,H.jsxs)(`span`,{className:`item-status ${c??``}`,children:[(0,H.jsx)(`span`,{className:`dot ${c===`working`?`busy pulse`:c===`blocked`?`err`:`ok`}`}),ut(c)]}),c===`blocked`&&!ze(e.shown,f)&&(0,H.jsx)(`button`,{className:`item-chat primary`,onClick:()=>e.onShow(f),title:`The item's worker is waiting on a dialog: show it in the Claude panel`,children:`Answer`})]}),(0,H.jsxs)(`nav`,{className:`stepper`,"aria-label":`Item views`,children:[dt.map(t=>(0,H.jsx)(`span`,{className:`step-wrap`,children:(0,H.jsxs)(`button`,{className:`step ${s===t?`on`:``}`,"aria-current":s===t?`page`:void 0,onClick:()=>e.onView(t),children:[d(t),t===`brief`&&n&&nt(n)&&(0,H.jsx)(`span`,{className:`unread`,"aria-label":`Changed since you submitted it`}),t===`plan`&&n&&ht(n.tasks.plan)&&(0,H.jsx)(`span`,{className:`count question`,title:`The worker plan is waiting for your approval`,children:`✓?`}),t===`doc`&&n&&(0,H.jsxs)(H.Fragment,{children:[l&&(0,H.jsx)(`span`,{className:`dot busy pulse`,"aria-label":`Claude is writing`}),it(n)&&!l&&(0,H.jsx)(`span`,{className:`unread`,"aria-label":`Changed since you looked`}),!!at(n)&&(0,H.jsxs)(`span`,{className:`count`,title:`Open threads`,children:[`💬`,at(n)]}),!!ot(n)&&(0,H.jsxs)(`span`,{className:`count question`,title:`Questions from Claude`,children:[`?`,ot(n)]})]})]})},t)),(0,H.jsx)(`span`,{className:`step-action`,children:n&&!n.started&&s!==`brief`&&(0,H.jsx)(`button`,{className:`primary`,onClick:u,disabled:r||!n.brief?.trim(),title:`Start the item's worker with the brief: it plans the work and runs agents to do it. After End session, submitting starts a new worker`,children:r?`Submitting…`:`Submit brief`})})]}),a&&(0,H.jsx)(`div`,{className:`error item-error`,children:a}),(0,H.jsx)(`div`,{className:`step-body`,children:s===`brief`?n?(0,H.jsx)(pt,{slug:t.slug,flow:n,onChanged:e.onChanged},t.slug):null:s===`plan`?n?(0,H.jsx)(yt,{slug:t.slug,flow:n,onChanged:e.onChanged},t.slug):null:s===`session`?(0,H.jsx)(Ot,{item:t,states:e.states,shown:e.shown,onShow:e.onShow}):s===`item`?e.doc?(0,H.jsx)(he,{doc:e.doc,onSelect:e.onSelect}):(0,H.jsx)(`div`,{className:`doc-empty muted`,children:`Loading…`}):s===`history`?(0,H.jsx)(Et,{slug:t.slug,current:n?.doc??null,onRestored:()=>{e.onChanged(),e.onView(`doc`)}},t.slug):n?(0,H.jsx)($e,{slug:t.slug,text:n.doc,empty:n.started?`Claude is writing the plan here…`:`The item doc: the plan, then what was built and why, shared by you and Claude. Submit the brief to start, or write it yourself.`,seen:n.seen,authors:n.authors,threads:n.threads,queued:st(n)},t.slug):null})]})}function Mt(e){let t=(0,Nt.useRef)(null),[,n]=(0,Nt.useState)(0),r=Date.now();t.current?t.current.text!==e&&(t.current={text:e,at:r}):t.current={text:e,at:0};let i=r-t.current.at<Pt;return(0,Nt.useEffect)(()=>{if(!i)return;let e=window.setTimeout(()=>n(e=>e+1),Pt);return()=>clearTimeout(e)}),i}var Nt,H,Pt;function Ft(){return(Ft=e((()=>{Nt=g(),i(),pe(),tt(),mt(),wt(),Dt(),ft(),Ve(),At(),H=w(),Pt=2e4,jt.__docgenInfo={description:`The item's pinned tab. Submitting the brief opens the item's worker and starts its work the first
time. Only you switch the view.`,methods:[],displayName:`ItemTab`,props:{item:{required:!0,tsType:{name:`Item`},description:``},flow:{required:!0,tsType:{name:`union`,raw:`Flow | null`,elements:[{name:`Flow`},{name:`null`}]},description:``},doc:{required:!0,tsType:{name:`union`,raw:`DocTab | null`,elements:[{name:`DocTab`},{name:`null`}]},description:"The source's copy of the item (`item.md`)."},view:{required:!0,tsType:{name:`union`,raw:`View | undefined`,elements:[{name:`union`,raw:`"brief" | "plan" | "doc" | "item" | "history" | "session"`,elements:[{name:`literal`,value:`"brief"`},{name:`literal`,value:`"plan"`},{name:`literal`,value:`"doc"`},{name:`literal`,value:`"item"`},{name:`literal`,value:`"history"`},{name:`literal`,value:`"session"`}]},{name:`undefined`}]},description:``},onView:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(v: View) => void`,signature:{arguments:[{type:{name:`union`,raw:`"brief" | "plan" | "doc" | "item" | "history" | "session"`,elements:[{name:`literal`,value:`"brief"`},{name:`literal`,value:`"plan"`},{name:`literal`,value:`"doc"`},{name:`literal`,value:`"item"`},{name:`literal`,value:`"history"`},{name:`literal`,value:`"session"`}]},name:`v`}],return:{name:`void`}}},description:``},states:{required:!0,tsType:{name:`Array`,elements:[{name:`AgentState`}],raw:`AgentState[]`},description:``},shown:{required:!0,tsType:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},description:`What the Claude panel shows (App owns it), and how to show another session there.`},onShow:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(t: PanelTarget) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},name:`t`}],return:{name:`void`}}},description:``},onSelect:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(s: Selection) => void`,signature:{arguments:[{type:{name:`Selection`},name:`s`}],return:{name:`void`}}},description:``},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`The doc changed here (a restore): read it again.`}}}})))()}var U,It,Lt,Rt,zt,Bt,Vt;function Ht(){return(Ht=e((()=>{U=w(),It=({size:e=16,children:t})=>(0,U.jsx)(`svg`,{width:e,height:e,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:2,strokeLinecap:`round`,strokeLinejoin:`round`,"aria-hidden":!0,focusable:`false`,children:t}),Lt=e=>(0,U.jsxs)(It,{...e,children:[(0,U.jsx)(`rect`,{x:`3`,y:`4`,width:`18`,height:`16`,rx:`2`}),(0,U.jsx)(`path`,{d:`M9 4v16`})]}),Rt=e=>(0,U.jsx)(It,{...e,children:(0,U.jsx)(`path`,{d:`M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z`})}),zt=e=>(0,U.jsx)(It,{...e,children:(0,U.jsx)(`path`,{d:`M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z`})}),Bt=e=>(0,U.jsxs)(It,{...e,children:[(0,U.jsx)(`path`,{d:`M4 17l6-5-6-5`}),(0,U.jsx)(`path`,{d:`M12 19h8`})]}),Vt=e=>(0,U.jsx)(It,{...e,children:(0,U.jsx)(`path`,{d:`M3 5h18l-7 8v6l-4 2v-8z`})}),Lt.__docgenInfo={description:`A window with its left panel marked: the Docket panel.`,methods:[],displayName:`PanelLeftIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},Rt.__docgenInfo={description:`A speech bubble: the Claude panel.`,methods:[],displayName:`ChatIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},zt.__docgenInfo={description:`A folder: the file tree.`,methods:[],displayName:`FolderIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},Bt.__docgenInfo={description:`A prompt: the terminal.`,methods:[],displayName:`TerminalIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},Vt.__docgenInfo={description:`A funnel: the docket panel's filters.`,methods:[],displayName:`FilterIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}}})))()}function Ut({items:e,onDocket:t,onOpen:i}){let[a,s]=(0,Wt.useState)([]),[c,l]=(0,Wt.useState)([]),u=(0,Wt.useCallback)(()=>{b.listSources().then(s),b.listDockets().then(l)},[]);(0,Wt.useEffect)(()=>{u();let e=[m(`sources-changed`,u),m(`dockets-changed`,u)];return()=>e.forEach(e=>e.then(e=>e()))},[u]);let d=t=>e.filter(t).length,f=[...o.map(e=>[n[e].toLowerCase(),d(t=>t.status===e)]),[`with a session`,d(e=>!!e.session)],[`closed at source`,d(e=>e.sourceState===`closed`&&r(e.status))]];return(0,W.jsxs)(`div`,{className:`page home`,children:[(0,W.jsx)(`h2`,{children:`All dockets`}),(0,W.jsx)(`p`,{className:`muted`,children:`Each docket is a queue filled by its sources, with workspaces for where its items are worked on. Pick a docket to manage it with its own Claude session, or an item in the queue to work on it.`}),(0,W.jsx)(`div`,{className:`stats`,children:f.map(([e,t])=>(0,W.jsxs)(`div`,{className:`stat`,children:[(0,W.jsx)(`strong`,{children:t}),(0,W.jsx)(`span`,{children:e})]},e))}),c.length?c.map(e=>(0,W.jsxs)(`section`,{className:`docket-summary`,children:[(0,W.jsxs)(`h3`,{className:`link-head`,onClick:()=>t(e.name),children:[(0,W.jsx)(`span`,{className:`dot ${E(e)}`}),e.name,(0,W.jsxs)(`span`,{className:`muted`,children:[` `,`· `,d(t=>t.docket?.name===e.name&&t.status===`triage`),` to triage ·`,` `,d(t=>t.docket?.name===e.name&&r(t.status)),` active ·`,` `,e.plugins.map(e=>e.name).join(`, `)||`no workspaces`]})]}),(0,W.jsx)(`ul`,{className:`home-list`,children:a.filter(t=>t.docket===e.name).map(t=>(0,W.jsxs)(`li`,{onClick:()=>i({kind:`source`,docket:e.name,name:t.name}),children:[(0,W.jsx)(`span`,{className:`dot ${T(t)}`}),t.name,(0,W.jsxs)(`span`,{className:`muted`,children:[` `,`· `,t.plugin,t.paused?` · paused`:``,t.status.lastError?` · ${t.status.lastError}`:``]})]},t.name))})]},e.name)):(0,W.jsx)(`p`,{className:`muted`,children:`No dockets yet. Make one with + at the top of the queue.`})]})}var Wt,W;function Gt(){return(Gt=e((()=>{Wt=g(),t(),i(),_e(),W=w(),Ut.__docgenInfo={description:`Every docket at a glance: what's in each and how its sources are doing. Pick one to manage it with
its own Claude session.`,methods:[],displayName:`AllDocketsPage`,props:{items:{required:!0,tsType:{name:`Array`,elements:[{name:`Item`}],raw:`Item[]`},description:``},onDocket:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(name: string) => void`,signature:{arguments:[{type:{name:`string`},name:`name`}],return:{name:`void`}}},description:``},onOpen:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(p: Page) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "home" }
| { kind: "item" }
| { kind: "settings" }
| { kind: "new-docket" }
| { kind: "source"; docket: string; name: string | null }
| { kind: "workspace"; docket: string; name: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "home" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"home"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "item" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"item"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "settings" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"settings"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "new-docket" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"new-docket"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "source"; docket: string; name: string | null }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"source"`,required:!0}},{key:`docket`,value:{name:`string`,required:!0}},{key:`name`,value:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}],required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "workspace"; docket: string; name: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"workspace"`,required:!0}},{key:`docket`,value:{name:`string`,required:!0}},{key:`name`,value:{name:`string`,required:!0}}]}}]},name:`p`}],return:{name:`void`}}},description:``}}}})))()}function Kt({area:e,edge:t,size:n,min:r,max:i,onResize:a,onDone:o,label:s}){let c=(0,qt.useRef)(null),l=t===`top`,u=t===`right`?1:-1,d=e=>l?e.clientY:e.clientX;return(0,Jt.jsx)(`div`,{className:`splitter ${t}`,style:{gridArea:e},role:`separator`,"aria-orientation":l?`horizontal`:`vertical`,"aria-label":s,onPointerDown:e=>{e.preventDefault(),e.currentTarget.setPointerCapture(e.pointerId),c.current={start:d(e),size:n},document.body.classList.add(l?`resizing-v`:`resizing-h`)},onPointerMove:e=>{let t=c.current;t&&a(Math.round(Math.min(i,Math.max(r,t.size+u*(d(e)-t.start)))))},onPointerUp:e=>{c.current&&(c.current=null,e.currentTarget.releasePointerCapture(e.pointerId),document.body.classList.remove(`resizing-v`,`resizing-h`),o())}})}var qt,Jt;function Yt(){return(Yt=e((()=>{qt=g(),Jt=w(),Kt.__docgenInfo={description:"A drag handle on one edge of a grid area. Dragging changes that panel's size in px.\n`edge` is the side of the area the handle sits on; dragging away from the panel grows it.",methods:[],displayName:`Splitter`,props:{area:{required:!0,tsType:{name:`string`},description:``},edge:{required:!0,tsType:{name:`union`,raw:`"left" | "right" | "top"`,elements:[{name:`literal`,value:`"left"`},{name:`literal`,value:`"right"`},{name:`literal`,value:`"top"`}]},description:``},size:{required:!0,tsType:{name:`number`},description:``},min:{required:!0,tsType:{name:`number`},description:``},max:{required:!0,tsType:{name:`number`},description:``},onResize:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(px: number) => void`,signature:{arguments:[{type:{name:`number`},name:`px`}],return:{name:`void`}}},description:``},onDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},label:{required:!0,tsType:{name:`string`},description:``}}}})))()}function Xt(e,t,n=null){if(e.kind===`settings`)return{key:`settings`,spec:{kind:`settings-shell`}};let r=e=>({key:`docket:${e}`,spec:{kind:`docket-shell`,name:e}});if(e.kind===`source`||e.kind===`workspace`)return r(e.docket);if(e.kind===`home`&&n)return r(n);if(e.kind===`item`&&t){let e=t.docket?.dirs[0]??t.docket?.cwd??``;return{key:`item:${t.slug}:${e}`,spec:{kind:`shell`,slug:t.slug}}}return{key:`home`,spec:{kind:`home`}}}function Zt(e,t,n=8){let r=t.key.startsWith(`item:`)?t.key.split(`:`).slice(0,2).join(`:`)+`:`:null;return[t,...e.filter(e=>e.key!==t.key&&!(r&&e.key.startsWith(r)))].slice(0,n)}function Qt(){return(Qt=e((()=>{})))()}function $t(e,t,n=100){if(tn(rn(e),t))return e;let r=[...e.list.slice(0,e.at+1),t].slice(-n);return{list:r,at:r.length-1}}function en(e,t){if(tn(rn(e),t))return e;let n=[...e.list];return n[e.at]=t,{list:n,at:e.at}}var tn,nn,rn,an,on,sn,cn;function ln(){return(ln=e((()=>{tn=(e,t)=>!!e&&e.ctx===t.ctx&&e.tab===t.tab,nn=e=>({list:[e],at:0}),rn=e=>e.list[e.at],an=e=>e.at>0,on=e=>e.at<e.list.length-1,sn=e=>an(e)?{...e,at:e.at-1}:e,cn=e=>on(e)?{...e,at:e.at+1}:e})))()}function un(){let e=Ee(!0,b.openOrchestrator);return(0,K.jsx)(Pe,{session:e.session,onRetry:e.open,onExit:e.ended})}function dn(e,t){(0,G.useEffect)(()=>{let n,r=m(e,()=>{clearTimeout(n),n=window.setTimeout(t,150)});return()=>{clearTimeout(n),r.then(e=>e())}},[e,t])}function fn({name:e,on:t,onClick:n,icon:r,disabled:i}){return(0,K.jsx)(`button`,{className:`icon-toggle ${t?`on`:``}`,onClick:n,disabled:i,title:e,"aria-label":e,"aria-pressed":t,children:r})}function pn(e,t){let[n,r]=(0,G.useState)(()=>{let n=localStorage.getItem(e);return n===null?t:n===`1`});return[n,()=>r(t=>(localStorage.setItem(e,t?`0`:`1`),!t))]}function mn(e,t){try{return JSON.parse(localStorage.getItem(e)??`null`)??t}catch{return t}}function hn(e,t){return e===`settings`?{kind:`settings`}:e===`new-docket`?{kind:`new-docket`}:e.startsWith(`source:`)&&t?{kind:`source`,docket:t,name:e.slice(7)||null}:e.startsWith(`workspace:`)&&t?{kind:`workspace`,docket:t,name:e.slice(10)}:{kind:`home`}}function gn(e){return e.kind===`settings`?`settings`:e.kind===`new-docket`?`new-docket`:e.kind===`source`?`source:${e.name??``}`:e.kind===`workspace`?`workspace:${e.name}`:`overview`}function _n(e){return e===`settings`?`Settings`:e===`new-docket`?`New docket`:e.startsWith(`source:`)?e.length>7?`Source · ${e.slice(7)}`:`New source`:e.startsWith(`workspace:`)?`Workspace · ${e.slice(10)}`:e}function vn(){try{return{...xn,...JSON.parse(localStorage.getItem(`docket.layout`)??`{}`)}}catch{return xn}}function yn(){let[e,t]=(0,G.useState)([]),[n,i]=(0,G.useState)(null),[a,o]=(0,G.useState)([]),[s,c]=(0,G.useState)(null),[l,u]=(0,G.useState)(null),[d,f]=(0,G.useState)([]),[p,ee]=(0,G.useState)(()=>mn(`docket.views`,{})),[h,g]=(0,G.useState)({state:`none`}),[ne,_]=(0,G.useState)(Be),[re,v]=(0,G.useState)(!0),[y,ie]=(0,G.useState)(null),ae=y??[],[x,oe]=(0,G.useState)(()=>localStorage.getItem(`docket.docket`)??``),se=e=>{localStorage.setItem(`docket.docket`,e),oe(e)},ce=e.some(e=>!e.docket),le=[...ae].sort((e,t)=>e.name.localeCompare(t.name))[0]?.name??``,S=x===`\0none`&&ce?ye:y?ae.length?ae.some(e=>e.name===x)?x:le:``:x===`\0none`?``:x,C=S===``||S===`\0none`?null:S,[fe,pe]=(0,G.useState)(()=>mn(`docket.docketTabs`,{})),[me,ge]=(0,G.useState)(()=>mn(`docket.active`,{})),[w,_e]=(0,G.useState)(()=>{let e=bn(localStorage.getItem(`docket.docket`)??``);return nn({ctx:e,tab:mn(`docket.active`,{})[e]??`overview`})});(0,G.useEffect)(()=>localStorage.setItem(`docket.docketTabs`,JSON.stringify(fe)),[fe]),(0,G.useEffect)(()=>localStorage.setItem(`docket.active`,JSON.stringify(me)),[me]),(0,G.useEffect)(()=>localStorage.setItem(`docket.views`,JSON.stringify(p)),[p]);let T=rn(w),E=T.ctx.startsWith(`item:`),D=bn(S),Ce=fe[D]??[],we=E?{kind:`item`}:hn(T.tab,C),Ee=be(we.kind===`settings`),[Oe,Me]=pn(`docket.queue`,!0),[Ne,Pe]=pn(`docket.filters`,!0),[Fe,Re]=pn(`docket.chat`,!0),[ze,Ve]=pn(`docket.shell`,!0),[He,Ue]=(0,G.useState)([]),[O,We]=(0,G.useState)(vn),Ge=e=>t=>We(n=>({...n,[e]:t})),Ke=()=>We(e=>(localStorage.setItem(`docket.layout`,JSON.stringify(e)),e)),qe=e=>{e.ctx.startsWith(`item:`)&&i(e.ctx.slice(5)),e.ctx.startsWith(`docket:`)&&(se(e.ctx.slice(7)),e.tab!==`overview`&&!e.tab.startsWith(`/`)&&pe(t=>{let n=t[e.ctx]??[];return n.includes(e.tab)?t:{...t,[e.ctx]:[...n,e.tab]}})),ge(t=>t[e.ctx]===e.tab?t:{...t,[e.ctx]:e.tab})},k=(e,t=!1)=>{qe(e),_e(n=>t?en(n,e):$t(n,e))},Je=e=>{let t=e(w);t!==w&&(qe(rn(t)),_e(t))},Ye=()=>Je(sn),Xe=()=>Je(cn),Ze=e=>k({ctx:`item:${e}`,tab:me[`item:${e}`]??`item`}),A=e=>{let t=bn(e);k({ctx:t,tab:me[t]??`overview`})},j=e=>{if(e.kind===`item`)return n?Ze(n):void 0;let t=e.kind===`source`||e.kind===`workspace`?bn(e.docket):D;k({ctx:t,tab:gn(e)})},Qe=(e,t=D)=>{pe(n=>({...n,[t]:(n[t]??[]).filter(t=>t!==e)})),!E&&T.ctx===t&&T.tab===e&&k({ctx:t,tab:`overview`})},$e=e=>{e.kind===`source`&&e.name&&T.tab===`source:`&&Qe(`source:`,bn(e.docket)),j(e)};(0,G.useEffect)(()=>{if(E||T.ctx===D)return;let e={ctx:D,tab:me[D]??`overview`},t=T.ctx;qe(e),_e(n=>rn(n).ctx===t?en(n,e):n)});let et={goBack:Ye,goForward:Xe},M=(0,G.useRef)(et);M.current=et,(0,G.useEffect)(()=>{let e=e=>{if(!(!(e.metaKey||e.ctrlKey)||e.altKey||e.shiftKey)){if(e.key===`[`)M.current.goBack();else if(e.key===`]`)M.current.goForward();else return;e.preventDefault()}};return window.addEventListener(`keydown`,e),()=>window.removeEventListener(`keydown`,e)},[]);let N=e.find(e=>e.slug===n)??null,[tt,nt]=pn(`docket.files`,!1),rt=(0,G.useRef)(null),it=(0,G.useCallback)(()=>{b.listItems().then(t)},[]),at=(0,G.useCallback)(()=>{n&&(b.readDocs(n).then(o),b.readSelection(n).then(c),b.readFlow(n).then(u))},[n]);(0,G.useEffect)(it,[it]),(0,G.useEffect)(()=>{o([]),u(null)},[n]),(0,G.useEffect)(()=>{b.agentStatuses().then(e=>f(e??[]));let e=m(`agent-status`,e=>f(e.payload));return()=>void e.then(e=>e())},[]),(0,G.useEffect)(at,[at]),dn(`items-changed`,it),dn(`items-changed`,at);let ot=(0,G.useCallback)(()=>{b.listDockets().then(ie)},[]);(0,G.useEffect)(ot,[ot]),dn(`dockets-changed`,ot);let st=E?N?.docket?.name??null:C,ct=E?n:null;(0,G.useEffect)(()=>{b.setFocus(st,ct).catch(()=>{})},[st,ct]);let lt=E?n:null;(0,G.useEffect)(()=>{_(lt?{kind:`worker`,slug:lt}:Be),v(!0)},[lt]),(0,G.useEffect)(()=>{if(g({state:`none`}),!n)return;let e=!0;return b.sessionAlive(n).then(t=>e&&t&&g({state:`live`,n:Date.now()})),()=>{e=!1}},[n]),(0,G.useEffect)(()=>{n&&h.state===`none`&&d.some(e=>e.slug===n&&!e.task&&e.status!==`unknown`)&&g({state:`live`,n:Date.now()})},[n,d,h]);let ut=()=>{n&&(g({state:`opening`}),b.openItem(n).then(()=>g({state:`live`,n:Date.now()})).catch(e=>g({state:`error`,msg:String(e)})))},dt=async()=>{if(!N)return;let e=N.docket,t=`End this item's Claude session?

`+(e?.dirs.length?`This deletes the item's working folders:\n${e.dirs.join(`
`)}\n\nUncommitted changes there will be lost. Commits stay on their branch.\n\n`:``)+(e?`The item stays in docket ${e.name} with its notes. Starting a session again prepares it fresh.`:`Its notes are kept.`);if(!await te(t,e?.dirs.length?`End and delete`:`End session`))return;let n=N.slug;try{let t=await b.closeItem(n);if(t.length&&e){if(await te(`Claude has stopped, but the item's working folders couldn't be deleted:\n\n${t.join(`
`)}\n\nYou can fix this (e.g. enable the plugin in Settings) and End session again.

Or end anyway and leave the folders on disk?`,`End anyway`)){let t=await b.closeItem(n,!0);g(t.length?{state:`error`,msg:`Ended. These were left on disk: ${e.dirs.join(`, `)}`}:{state:`none`})}else g({state:`error`,msg:`Cleanup failed: ${t.join(`; `)}`})}else g({state:`none`})}catch(e){g({state:`error`,msg:String(e)})}it(),at()},ft=async()=>{if(!N)return;let e=`Start this item over?

This ends its worker and agents, and deletes:
- the worker tasks and what each agent reported
- the item doc (its History keeps every version)
- the item's notes
- comments and replies on the doc

`+(N.docket?.dirs.length?`It also deletes the item's working folders:\n${N.docket.dirs.join(`
`)}\n\n`:``)+`The item and its source text stay. Start then plans it afresh.`;if(await te(e,`Start over`)){try{let e=await b.startOver(N.slug);g(e.length?{state:`error`,msg:`Started over, but cleanup failed: ${e.join(`; `)}`}:{state:`none`})}catch(e){g({state:`error`,msg:String(e)})}it(),at()}},pt=e=>{n&&b.saveSelection(n,e).then(()=>c(e))},P=e=>{let t=h,n=d.some(t=>t.slug===e.slug&&!t.task);return t.state===`live`?(0,K.jsx)(Te,{spec:{kind:`chat`,slug:e.slug},onExit:()=>g({state:`ended`})},`chat-${e.slug}-${t.n}`):(0,K.jsxs)(`div`,{className:`chat-empty`,children:[t.state===`opening`&&(0,K.jsx)(`p`,{children:`Starting the item's worker…`}),t.state===`error`&&(0,K.jsx)(`p`,{className:`error`,children:t.msg}),t.state===`ended`&&(0,K.jsx)(`p`,{children:`The view detached or the item's worker ended.`}),t.state===`none`&&(0,K.jsx)(`p`,{children:`The item's worker plans the work and runs agents to do it, and keeps the item doc. Submit the item's brief to start its work, or open it here and talk to it. Docket, above, goes back to the orchestrator.`}),t.state!==`opening`&&(0,K.jsx)(`div`,{className:`start-row`,children:(0,K.jsx)(`button`,{className:`primary`,onClick:ut,children:t.state===`ended`||n?`Reopen session`:`Open session`})}),e.docket?(0,K.jsxs)(`p`,{className:`hint`,children:[`Runs in docket `,(0,K.jsx)(`strong`,{children:e.docket.name}),` · `,(0,K.jsx)(`code`,{children:e.docket.cwd}),e.docket.dirs.length===0&&` · its workspaces prepare what it needs (e.g. a worktree) when the session starts`,e.docket.dirs.length>0&&(0,K.jsxs)(K.Fragment,{children:[` `,`with access to`,` `,e.docket.dirs.map((e,t)=>(0,K.jsxs)(`span`,{children:[t?`, `:``,(0,K.jsx)(`code`,{children:e})]},e))]})]}):(0,K.jsx)(`p`,{className:`hint`,children:`Runs in the item's own folder: it is in no docket (its source is gone).`})]})},F=e=>{_(e),Fe||Re()},mt=E?N:null,I=Ie(ne,mt),ht=(0,K.jsxs)(`div`,{className:`chat-head`,children:[(0,K.jsx)(`nav`,{className:`crumbs`,"aria-label":`Claude sessions`,children:Le(I,mt).map((e,t)=>(0,K.jsxs)(G.Fragment,{children:[t>0&&(0,K.jsx)(`span`,{className:`crumb-sep`,children:`›`}),(0,K.jsx)(`button`,{className:`link crumb ${e.current?`on`:``}`,"aria-current":e.current?`page`:void 0,"aria-label":e.aria,title:e.title,onClick:()=>_(e.target),children:e.label})]},t))}),I.kind===`worker`&&N&&(0,K.jsxs)(K.Fragment,{children:[N.sourceState===`closed`&&(0,K.jsx)(`span`,{className:`badge warn`,children:`closed at source`}),(h.state===`live`||N.session||!!N.docket?.dirs.length)&&h.state!==`opening`&&(0,K.jsx)(`button`,{className:`end-session`,onClick:dt,title:`End the item's worker and delete its working folders`,children:`End session`}),h.state!==`opening`&&(l?.started||l?.doc!=null||h.state===`live`||!!N.session)&&(0,K.jsx)(`button`,{className:`end-session`,onClick:ft,title:`End the worker and forget its tasks, doc, notes and comments, to plan the item afresh`,children:`Start over`})]}),I.kind===`task`&&(0,K.jsx)(`button`,{className:`link watch-toggle`,"aria-pressed":re,onClick:()=>v(e=>!e),title:re?`Type into the session, to answer a dialog`:`Watch the session read-only: no typing, no resizing it`,children:re?`Type`:`Watch`}),(0,K.jsx)(`button`,{className:`link hide-chat`,onClick:Re,title:`Hide the Claude panel`,"aria-label":`Hide the Claude panel`,children:`«`})]}),gt=N&&(0,K.jsxs)(K.Fragment,{children:[s&&(0,K.jsxs)(`div`,{className:`chip`,title:s.text,children:[(0,K.jsxs)(`span`,{children:[`Highlight`,s.heading?` · ${s.heading}`:s.doc.startsWith(`/`)?` · ${s.doc.split(`/`).pop()}`:``,`: “`,s.text.slice(0,80),s.text.length>80?`…`:``,`” — goes with your next message to the item's worker`]}),(0,K.jsx)(`button`,{onClick:()=>b.clearSelection(N.slug).then(()=>c(null)),"aria-label":`Clear highlight`,children:`×`})]}),(0,K.jsx)(`div`,{className:`chat-pane`,children:P(N)})]}),_t=we.kind===`settings`,vt=E&&!!N,yt=Xt(we,N,C);ze&&He[0]?.key!==yt.key&&Ue(Zt(He,yt));let bt=tt&&(vt||!E),xt=ze,St=[];Fe&&St.push([`chat`,`${O.chat}px`]),St.push([`viewer`,`minmax(0, 1fr)`]),bt&&St.push([`files`,`${O.files}px`]);let L=e=>`"${St.map(([t])=>t===`viewer`?e:t).join(` `)}"`,R={gridTemplateColumns:St.map(([,e])=>e).join(` `),gridTemplateRows:xt?`minmax(0, 1fr) ${O.shell}px`:`minmax(0, 1fr)`,gridTemplateAreas:xt?`${L(`viewer`)} ${L(`shell`)}`:L(`viewer`)},Ct=Math.max(240,Math.round(window.innerWidth*.6)),wt=E?N?.title??``:C??(S===`\0none`?`No docket`:`All dockets`),Tt={canBack:an(w),canForward:on(w),back:Ye,forward:Xe},Et=[{id:`overview`,label:C?`Overview`:`All dockets`,render:()=>(0,K.jsx)(`div`,{className:`page-area`,children:C?(0,K.jsx)(xe,{name:C,items:e,onOpen:j,onGone:()=>A(``)},C):(0,K.jsx)(Ut,{items:e,onDocket:A,onOpen:j})})},...Ce.map(e=>({id:e,label:_n(e),closable:!0,render:()=>{let t=hn(e,C);return(0,K.jsx)(`div`,{className:`page-area`,children:t.kind===`settings`?(0,K.jsx)(ke,{session:Ee}):t.kind===`new-docket`?(0,K.jsx)(De,{onCreated:async t=>{ie(await b.listDockets()),Qe(e),A(t)},onCancel:()=>Qe(e)}):t.kind===`source`?(0,K.jsx)(je,{docket:t.docket,name:t.name,onOpen:$e,onDocket:A,onGone:()=>Qe(e)}):t.kind===`workspace`?(0,K.jsx)(Se,{docket:t.docket,name:t.name,onDocket:A,onGone:()=>Qe(e)}):null})}}))],z=e.filter(e=>e.status===`triage`).length,B=e.filter(e=>r(e.status)).length;return(0,K.jsxs)(`div`,{className:`app`,style:{gridTemplateColumns:Oe?`${O.queue}px minmax(0, 1fr)`:`0 minmax(0, 1fr)`},children:[(0,K.jsxs)(`div`,{className:`docket-panel`,hidden:!Oe,children:[(0,K.jsxs)(`div`,{className:`bar top`,children:[(0,K.jsx)(`strong`,{children:`Docket`}),(0,K.jsxs)(`div`,{className:`bar-actions`,children:[(0,K.jsx)(fn,{name:`Filters`,on:Ne,onClick:Pe,icon:(0,K.jsx)(Vt,{})}),(0,K.jsx)(`button`,{className:`link new-docket`,"aria-label":`New docket`,title:`New docket`,onClick:()=>j({kind:`new-docket`}),children:`+`})]})]}),(0,K.jsx)(ve,{items:e,dockets:ae,docket:S,showFilters:Ne,onDocket:A,home:!E,selected:E?n:null,onSelect:Ze}),(0,K.jsx)(`div`,{className:`bar bottom`,children:(0,K.jsxs)(`span`,{className:`muted`,children:[z,` to triage · `,B,` active`]})})]}),Oe&&(0,K.jsx)(Kt,{area:`docket`,edge:`right`,label:`Resize queue`,size:O.queue,min:200,max:Ct,onResize:Ge(`queue`),onDone:Ke}),(0,K.jsxs)(`div`,{className:`main-panel`,children:[(0,K.jsxs)(`div`,{className:`bar top`,children:[(0,K.jsx)(`span`,{className:`bar-title`,title:wt,children:wt}),(0,K.jsx)(`div`,{className:`bar-actions`,children:(0,K.jsx)(`button`,{className:_t?`on`:``,onClick:()=>j({kind:`settings`}),children:`⚙ Settings`})})]}),!_t&&(0,K.jsx)(Ae,{onOpen:()=>j({kind:`settings`})}),(0,K.jsxs)(`main`,{className:`work`,style:R,children:[E?N?(0,K.jsx)(ue,{ctx:T.ctx,fixed:[{id:`item`,label:`Item`,render:()=>(0,K.jsx)(jt,{item:N,flow:l,doc:a.find(e=>e.name===`item.md`)??null,view:p[N.slug],onView:e=>ee(t=>({...t,[N.slug]:e})),states:d,shown:I,onShow:F,onSelect:pt,onChanged:at})},...a.filter(e=>e.name!==`item.md`).map(e=>({id:e.name,label:e.name,render:()=>(0,K.jsx)(he,{doc:e,onSelect:pt})}))],defaultTab:`item`,active:T.tab,onActivate:(e,t)=>k({ctx:T.ctx,tab:e},t),loadRoots:()=>b.itemRoots(N.slug),rootsKey:JSON.stringify(N.docket),guardDataDir:!0,bound:!!N.docket,showFiles:tt,nav:Tt,onSelect:pt},N.slug):(0,K.jsx)(`div`,{className:`placeholder`,children:`This item is no longer in the queue. Use ‹ to go back.`}):(0,K.jsx)(ue,{ctx:D,fixed:Et,defaultTab:`overview`,active:T.ctx===D?T.tab:`overview`,onActivate:(e,t)=>k({ctx:D,tab:e},t),onCloseFixed:e=>Qe(e),loadRoots:()=>y?b.docketRoots(C).then(e=>(rt.current=e[0]?.path??null,e)):Promise.resolve([]),rootsKey:`${D}:${!!y}`,showInTree:e=>!!rt.current&&de(rt.current,e,C?`docket`:`all`),guardDataDir:!1,bound:!0,showFiles:tt,nav:Tt,onSelect:()=>{}},D),He.map(e=>(0,K.jsx)(`section`,{className:`shell`,"data-shell":e.key,hidden:!ze||e.key!==yt.key,children:(0,K.jsx)(Te,{spec:e.spec})},e.key)),bt&&(0,K.jsx)(Kt,{area:`files`,edge:`left`,label:`Resize files`,size:O.files,min:140,max:Ct,onResize:Ge(`files`),onDone:Ke}),xt&&(0,K.jsx)(Kt,{area:`shell`,edge:`top`,label:`Resize terminal`,size:O.shell,min:80,max:Math.max(120,window.innerHeight-240),onResize:Ge(`shell`),onDone:Ke}),Fe&&(0,K.jsx)(Kt,{area:`chat`,edge:`right`,label:`Resize Claude panel`,size:O.chat,min:280,max:Ct,onResize:Ge(`chat`),onDone:Ke}),Fe&&(0,K.jsxs)(`section`,{className:`chat`,children:[ht,(0,K.jsx)(`div`,{className:`chat-pane`,hidden:I.kind!==`orchestrator`,children:(0,K.jsx)(un,{})}),I.kind===`worker`&&gt,I.kind===`task`&&(0,K.jsx)(`div`,{className:`chat-pane`,children:(0,K.jsx)(Te,{spec:{kind:`agent`,agent:I.agent},watch:re,onExit:()=>_({kind:`worker`,slug:I.slug})},`${I.agent}-${re}`)})]})]}),(0,K.jsxs)(`div`,{className:`bar bottom`,children:[(0,K.jsxs)(`div`,{className:`bar-actions`,children:[(0,K.jsx)(fn,{name:`Docket`,on:Oe,onClick:Me,icon:(0,K.jsx)(Lt,{})}),(0,K.jsx)(fn,{name:`Claude`,on:Fe,onClick:Re,icon:(0,K.jsx)(Rt,{})})]}),(0,K.jsxs)(`div`,{className:`bar-actions`,children:[(0,K.jsx)(fn,{name:`Files`,on:bt,onClick:nt,disabled:E&&!N,icon:(0,K.jsx)(zt,{})}),(0,K.jsx)(fn,{name:`Terminal`,on:ze,onClick:Ve,icon:(0,K.jsx)(Bt,{})})]})]})]})]})}var G,K,bn,xn;function Sn(){return(Sn=e((()=>{G=g(),t(),i(),Ve(),D(),pe(),Ft(),we(),Oe(),Ce(),Ht(),Fe(),Me(),Ne(),Gt(),Yt(),Qt(),f(),me(),ln(),K=w(),bn=e=>`docket:${e}`,xn={queue:300,files:240,chat:520,shell:220},yn.__docgenInfo={description:``,methods:[],displayName:`App`}})))()}async function q(){await Cn(()=>J(ne(window.__shots)).toBe(!0),{timeout:15e3})}var J,Y,Cn,X,wn,Z,Tn,Q,$,En,Dn,On,kn,An,jn,Mn,Nn,Pn,Fn,In,Ln,Rn,zn,Bn,Vn,Hn,Un,Wn,Gn,Kn,qn,Jn,Yn,Xn,Zn,Qn,$n,er;function tr(){return(tr=e((()=>{Sn(),ie(),p(),t(),{expect:J,userEvent:Y,waitFor:Cn,within:X}=__STORYBOOK_MODULE_TEST__,wn={title:`Screens/App`,component:yn,parameters:{docs:{description:{component:`The whole app against the fake backend: what you see in Docket, with scripted Claude sessions.`}}}},Z=e=>({demo:e}),Tn=()=>void ee(`items-changed`),Q={"docket.docket":`web-app`},$=`~/.docket/sessions/orchestrator`,En=`web-app-00000000019c`,Dn={parameters:Z({storage:Q,transcripts:{"agent:dk-orchestrator":[y($),s()]}})},On=e=>{let t=c(e,`Bump vite`),n=c(e,`Dark mode`),r=c(e,`README`);return{"agent:dk-orchestrator":[y($),u(`Triage the new PRs, and close the README issue: Maria fixed it in #405.`),h(`docket - get_focus`),_(`docket: "web-app", item: null`),h(`docket - list_items`,`docket: "web-app", status: "triage"`),_(`2 items: #409 Dark mode for the settings pages, #405 Bump vite`),h(`docket - tag_item`,`docket: "web-app", slug: "${t}", tags: {"area": "deps"}`,e=>{d(e,t,{area:`deps`}),x(e,t,`todo`),Tn()}),_(`Tagged #405 area=deps; status todo`),h(`docket - tag_item`,`docket: "web-app", slug: "${n}", tags: {"area": "ui", "review": "me"}`,e=>{d(e,n,{area:`ui`,review:`me`}),x(e,n,`todo`),Tn()}),_(`Tagged #409 area=ui, review=me; status todo`),h(`docket - set_item_status`,`docket: "web-app", slug: "${r}", status: "done"`,e=>{x(e,r,`done`),Tn()}),_(`#377 is done`),v(`Triage is clear: #405 (deps) and #409 (ui, your review) are in Todo, and the README issue is done.`),s()]}},kn={parameters:Z({storage:Q,transcripts:{"agent:dk-orchestrator":[y($),u(`Triage the new PRs, and close the README issue: Maria fixed it in #405.`),s()]}}),play:async()=>q()},An={parameters:Z({storage:Q,transcripts:On}),play:async({canvasElement:e})=>{await q();let t=X(e);await Cn(()=>J(t.queryByText(`README: local setup is out of date`)).toBeNull())}},jn={parameters:Z({storage:Q,transcripts:{"agent:dk-orchestrator":[y($),u(`We don't review design-system PRs here any more. Remove that source.`),h(`docket - list_sources`,`docket: "web-app"`),_(`web-app (github, every 5m)
design-reviews (github, paused)`),re(`docket - delete_source`,`docket: "web-app", name: "design-reviews"`)]}}),play:async()=>q()},Mn={parameters:Z({storage:{...Q,"docket.files":`1`,"docket.views":JSON.stringify({[En]:`session`})},transcripts:e=>{let t=c(e,`Checkout`);return{"agent:dk-orchestrator":[y($),s()],[`chat:${t}`]:[y(`~/.docket/dockets/web-app/web-app/worktrees/${t}`),u(`Review this PR. Anything missing before it merges?`),h(`Read`,`src/cart.ts`),_(`Read 4 lines`),v(`The restore logic looks right. One gap: nothing tests the expired-token path, which is the bug this PR fixes.`),h(`docket - tag_item`,`tags: {"needs": "test"}`,e=>{d(e,t,{needs:`test`}),Tn()}),_(`Tagged this item needs=test`),v("I tagged the item `needs=test`. Want me to write the test in the worktree?"),s()],[`shell:${t}`]:[l(`web-app/worktrees/${t.slice(-6)}`,`git log --oneline -3`,`a1f3c9e Restore the cart after re-login
7be21d0 Save the cart per user
5c0d4aa Merge main`),l(`web-app/worktrees/${t.slice(-6)}`)]}}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await Cn(()=>J(e.querySelector(`section.chat .term:not(.watch)`)).not.toBeNull()),J(await t.findByRole(`button`,{name:/Worker/})).toBeTruthy(),await q(),await t.findByText(`needs=test`)}},Nn={parameters:Z({storage:{...Q,"docket.views":JSON.stringify({[En]:`session`})},state:e=>{let t=c(e,`Checkout`);e.agents.push({agent:`dk-${t}-plan`,slug:t,task:`plan`,status:`blocked`})},grids:e=>({[`agent:dk-${c(e,`Checkout`)}-plan`]:{cols:200,rows:120}}),transcripts:e=>{let t=c(e,`Checkout`);return{"agent:dk-orchestrator":[y($),s()],[`agent:dk-${t}-plan`]:[y(`~/.docket/dockets/web-app/web-app/worktrees/${t}`),h(`Read`,`src/cart.ts`),_(Array.from({length:90},(e,t)=>`${String(t+1).padStart(3)}  // cart.ts line ${t+1}`).join(`
`)),v(`Look for existing PRs on the issue`),re(`Bash`,`gh api repos/acme/web-app/issues/412/timeline`)]}}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await Y.click(await t.findByRole(`button`,{name:/plan/})),await t.findByRole(`button`,{name:`plan`}),await q();let n=()=>e.querySelector(`section.chat .term.watch`);await Cn(()=>J(n().scrollTop).toBeGreaterThan(0))}},Pn={parameters:Nn.parameters,play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await Y.click(await t.findByRole(`button`,{name:/plan/})),await Y.click(await t.findByRole(`button`,{name:`Type`})),await t.findByRole(`button`,{name:`Watch`}),await Cn(()=>J(e.querySelector(`section.chat .term:not(.watch)`)).not.toBeNull()),await q()}},Fn={parameters:Z({storage:{...Q,"docket.views":JSON.stringify({[En]:`doc`})},transcripts:e=>{let t=c(e,`Checkout`);return{"agent:dk-orchestrator":[y($),u(`Where is this one at? Ask it to add a test for the expired-token path.`),h(`docket - get_focus`),_(`docket: "web-app", item: "${t}" (Checkout: keep the cart when the session expires, in progress)`),h(`docket - message_item`,`docket: "web-app", slug: "${t}", text: "Add a test for the expired-token path."`),_(`sent: "${t}"`),v(`It's in progress: the fix is in and the item doc has the plan. I asked its worker to add the expired-token test; pick the item in the breadcrumb to follow it.`),s()]}}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await Y.click(await t.findByRole(`button`,{name:`Docket chat`})),await q()}},In={parameters:Z({storage:{...Q,"docket.views":JSON.stringify({"web-app-000000000199":`session`})}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Dark mode for the settings pages`)),await t.findByRole(`button`,{name:`Open session`}),await t.findByRole(`button`,{name:`Open the worker in the Claude panel`}),await t.findByRole(`button`,{name:`Submit brief`})}},Ln={parameters:Z({storage:Q,transcripts:{"agent:dk-orchestrator":[y($),s()]}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await Cn(()=>J(t.queryByRole(`button`,{name:`Submit brief`})).toBeNull()),await Y.click(await t.findByRole(`button`,{name:`End session`})),await t.findByRole(`button`,{name:`Submit brief`})}},Rn={parameters:Z({storage:Q,transcripts:{"agent:dk-orchestrator":[y($),s()]}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Checkout keeps the cart across expired sessions`),await Y.click(await t.findByRole(`button`,{name:`Start over`})),await t.findByRole(`button`,{name:`Submit brief`}),await Cn(()=>J(t.queryByText(`Checkout keeps the cart across expired sessions`)).toBeNull()),J(t.queryByRole(`button`,{name:`Start over`})).toBeNull()}},zn={parameters:Z({storage:Q}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Dark mode for the settings pages`)),await t.findByText(/the worker starts when you submit the brief/),await t.findByRole(`button`,{name:`Submit brief`})}},Bn={parameters:Z({storage:{...Q,"docket.views":JSON.stringify({[En]:`brief`})},state:e=>{let t=e.flows[En];t.brief=`${t.briefSubmitted??``}\n## Also\n\nShow a notice when the cart was restored, so people know why it's there.\n`}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Changed since you submitted it.`),await t.findByRole(`button`,{name:`Submit brief`}),(await t.findByText(/Show a notice when the cart was restored/)).scrollIntoView({block:`center`})}},Vn={parameters:Z({storage:{"docket.docket":`api`,"docket.views":JSON.stringify({"api-000000000058":`plan`}),"docket.layout":JSON.stringify({chat:260})}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Rate-limit the public search endpoint`)),await t.findByText(/is waiting for you/),await t.findByRole(`region`,{name:`Task t4`})}},Hn={parameters:Z({storage:{"docket.docket":`api`,"docket.views":JSON.stringify({"api-000000000058":`plan`}),"docket.layout":JSON.stringify({chat:260})}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Rate-limit the public search endpoint`)),await Y.click(await t.findByRole(`button`,{name:`Edit`}));let n=await t.findByRole(`region`,{name:`Edit task t3`});await Y.clear(X(n).getByLabelText(`Instructions`)),await Y.type(X(n).getByLabelText(`Instructions`),`Let API keys raise their limit, per tier.`)}},Un={parameters:Z({storage:{...Q,"docket.views":JSON.stringify({[En]:`plan`}),"docket.layout":JSON.stringify({chat:260})}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`You approved version 1.`)}},Wn={parameters:Z({storage:{"docket.docket":`api`}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Rate-limit the public search endpoint`)),await t.findByText(`Plan: rate-limit the public search endpoint`),await t.findByRole(`button`,{name:`Edit`})}},Gn={parameters:Z({storage:Q}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Checkout keeps the cart across expired sessions`)}},Kn={parameters:Z({storage:{...Q,"docket.views":JSON.stringify({[En]:`history`})}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await Y.click(await t.findByText(`Wrote the plan`)),await t.findByRole(`button`,{name:`Restore this version`})}},qn={parameters:Z({storage:Q}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`Checkout: keep the cart when the session expires`));let n=(await t.findByText(/I've gone with 7 days/)).closest(`.thread`);await Y.click(X(n).getByRole(`button`,{name:`Reply`})),await Y.type(X(n).getByPlaceholderText(`Reply…`),`14 days: people come back after a fortnight.`),await Y.click(X(n).getByRole(`button`,{name:`Add`})),await t.findByRole(`button`,{name:`Submit (2)`})}},Jn={parameters:Z({storage:{...Q,"docket.files":`1`},transcripts:{"agent:dk-orchestrator":[y($),s()]}}),play:async({canvasElement:e})=>{let t=X(e);await Y.click(await t.findByText(`agents`)),await Y.click(await t.findByText(`plan`)),await Y.click(await t.findByText(`AGENTS.md`));let n=e=>t.findByText((t,n)=>!!n?.classList.contains(`cm-line`)&&e.test(n.textContent??``));await n(/^description: Researches the item and writes the plan/),await n(/^disallowedTools: Edit, Write, NotebookEdit$/),await t.findByText(`settings.json`)}},Yn={parameters:Z({storage:Q,state:e=>{Object.assign(e.tools.find(e=>e.name===`hc`),{path:null,version:null,problem:`Not found on PATH`})},transcripts:{"agent:dk-orchestrator":[y($),s()]}}),play:async({canvasElement:e})=>{await X(e).findByRole(`alert`),await q()}},Xn={parameters:Z({storage:Q,transcripts:{"agent:dk-orchestrator":[y($),u(`Write a source plugin for Linear issues assigned to me.`),h(`docket - ask_settings_session`,`text: "Write a source plugin for Linear issues assigned to me."`),_(`sent: "dk-settings"`),v(`The Settings session is writing it; follow along on the Settings page, then review and enable it there.`),s()],"agent:dk-settings":[y(`~/.docket`),u(`Write a source plugin for Linear issues assigned to me.`),h(`Write`,`source-plugins/linear/plugin.py`),_(`Wrote 64 lines`),v("The Linear plugin is ready to review in Settings. It needs `LINEAR_API_KEY`."),s()]}}),play:async({canvasElement:e})=>{await Y.click(await X(e).findByText(`⚙ Settings`)),await q()}},Zn={parameters:Z({storage:{...Q,"docket.docketTabs":JSON.stringify({"docket:web-app":[`source:web-app`]}),"docket.active":JSON.stringify({"docket:web-app":`source:web-app`})}})},Qn={parameters:Z({storage:{...Q,"docket.docketTabs":JSON.stringify({"docket:web-app":[`workspace:design-system`]}),"docket.active":JSON.stringify({"docket:web-app":`workspace:design-system`})}})},$n={parameters:Z({state:e=>{e.items=[],e.dockets=[],e.sources=[]},transcripts:{"agent:dk-orchestrator":[y($),u(`Make a docket for the web app.`),h(`docket - create_docket`,`name: "web-app"`,e=>{e.dockets.push({name:`web-app`,plugins:[]}),ee(`dockets-changed`)}),_(`Made docket "web-app"`),v("Docket `web-app` is ready. Want me to add a source, such as the repo's GitHub PRs?"),s()]}}),play:async()=>q()},er=`DocketOverview.OrchestratorTriageBefore.OrchestratorTriageAfter.DeleteSourceApproval.ItemSession.ItemSessionTask.ItemSessionTaskType.OrchestratorOnItem.ItemNoSession.ItemEndSession.ItemStartOver.ItemNotStarted.ItemBriefChanged.ItemPlan.ItemPlanEditing.ItemPlanRunning.ItemDocPlanning.ItemDoc.ItemDocHistory.ItemFlowThreads.DocketAgents.SetupNeeded.Settings.SourcePage.WorkspaceError.Empty`.split(`.`),Dn.parameters={...Dn.parameters,docs:{...Dn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), prompt()]
    }
  })
}`,...Dn.parameters?.docs?.source},description:{story:`A docket with nothing playing yet: the orchestrator, the app-wide chat, has just started.`,...Dn.parameters?.docs?.description}}},kn.parameters={...kn.parameters,docs:{...kn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("Triage the new PRs, and close the README issue: Maria fixed it in #405."), prompt()]
    }
  }),
  play: async () => transcriptsDone()
}`,...kn.parameters?.docs?.source},description:{story:`Before: the orchestrator is asked to triage the docket shown.`,...kn.parameters?.docs?.description}}},An.parameters={...An.parameters,docs:{...An.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: triage
  }),
  play: async ({
    canvasElement
  }) => {
    await transcriptsDone();
    const c = within(canvasElement);
    // The closed issue leaves the queue; the two PRs move to Todo.
    await waitFor(() => expect(c.queryByText("README: local setup is out of date")).toBeNull());
  }
}`,...An.parameters?.docs?.source},description:{story:`After: it asked what's shown, tagged the PRs and closed the issue through Docket's MCP server; the
queue followed.`,...An.parameters?.docs?.description}}},jn.parameters={...jn.parameters,docs:{...jn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("We don't review design-system PRs here any more. Remove that source."), toolCall("docket - list_sources", 'docket: "web-app"'), result("web-app (github, every 5m)\\ndesign-reviews (github, paused)"), approval("docket - delete_source", 'docket: "web-app", name: "design-reviews"')]
    }
  }),
  play: async () => transcriptsDone()
}`,...jn.parameters?.docs?.source},description:{story:"The orchestrator asks before removing a source (`delete_source` needs approval).",...jn.parameters?.docs?.description}}},Mn.parameters={...Mn.parameters,docs:{...Mn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.files": "1",
      "docket.views": JSON.stringify({
        [CHECKOUT]: "session"
      })
    },
    transcripts: s => {
      const slug = slugOf(s, "Checkout");
      return {
        "agent:dk-orchestrator": [welcome(HOME), prompt()],
        [\`chat:\${slug}\`]: [welcome(\`~/.docket/dockets/web-app/web-app/worktrees/\${slug}\`), you("Review this PR. Anything missing before it merges?"), toolCall("Read", "src/cart.ts"), result("Read 4 lines"), say("The restore logic looks right. One gap: nothing tests the expired-token path, which is the bug this PR fixes."), toolCall("docket - tag_item", 'tags: {"needs": "test"}', st => {
          addTags(st, slug, {
            needs: "test"
          });
          changed();
        }), result("Tagged this item needs=test"), say("I tagged the item \`needs=test\`. Want me to write the test in the worktree?"), prompt()],
        [\`shell:\${slug}\`]: [shell(\`web-app/worktrees/\${slug.slice(-6)}\`, "git log --oneline -3", "a1f3c9e Restore the cart after re-login\\n7be21d0 Save the cart per user\\n5c0d4aa Merge main"), shell(\`web-app/worktrees/\${slug.slice(-6)}\`)]
      };
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await waitFor(() => expect(canvasElement.querySelector("section.chat .term:not(.watch)")).not.toBeNull());
    expect(await c.findByRole("button", {
      name: /Worker/
    })).toBeTruthy();
    await transcriptsDone();
    await c.findByText("needs=test");
  }
}`,...Mn.parameters?.docs?.source},description:{story:`Selecting an item shows its worker in the Claude panel, a chat about the item (here tagging its
own item); the breadcrumb goes back to Docket. The Session view lists the item's sessions.`,...Mn.parameters?.docs?.description}}},Nn.parameters={...Nn.parameters,docs:{...Nn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.views": JSON.stringify({
        [CHECKOUT]: "session"
      })
    },
    state: s => {
      const slug = slugOf(s, "Checkout");
      s.agents.push({
        agent: \`dk-\${slug}-plan\`,
        slug,
        task: "plan",
        status: "blocked"
      });
    },
    grids: s => ({
      [\`agent:dk-\${slugOf(s, "Checkout")}-plan\`]: {
        cols: 200,
        rows: 120
      }
    }),
    transcripts: s => {
      const slug = slugOf(s, "Checkout");
      return {
        "agent:dk-orchestrator": [welcome(HOME), prompt()],
        [\`agent:dk-\${slug}-plan\`]: [welcome(\`~/.docket/dockets/web-app/web-app/worktrees/\${slug}\`), toolCall("Read", "src/cart.ts"), result(Array.from({
          length: 90
        }, (_, i) => \`\${String(i + 1).padStart(3)}  // cart.ts line \${i + 1}\`).join("\\n")), say("Look for existing PRs on the issue"), approval("Bash", "gh api repos/acme/web-app/issues/412/timeline")]
      };
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByRole("button", {
      name: /plan/
    }));
    await c.findByRole("button", {
      name: "plan"
    });
    await transcriptsDone();
    const view = () => canvasElement.querySelector("section.chat .term.watch") as HTMLElement;
    await waitFor(() => expect(view().scrollTop).toBeGreaterThan(0));
  }
}`,...Nn.parameters?.docs?.source},description:{story:`A session the worker runs, under it in the Session view, waiting on a permission dialog. Picked,
the panel shows it read-only (Docket › item › plan). Its grid is much taller than the panel (a
big terminal drove it last); the view follows Claude's cursor, so the question shows.`,...Nn.parameters?.docs?.description}}},Pn.parameters={...Pn.parameters,docs:{...Pn.parameters?.docs,source:{originalSource:`{
  parameters: ItemSessionTask.parameters,
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByRole("button", {
      name: /plan/
    }));
    await userEvent.click(await c.findByRole("button", {
      name: "Type"
    }));
    await c.findByRole("button", {
      name: "Watch"
    });
    await waitFor(() => expect(canvasElement.querySelector("section.chat .term:not(.watch)")).not.toBeNull());
    await transcriptsDone();
  }
}`,...Pn.parameters?.docs?.source},description:{story:`The same session typed into, to answer its dialog: Type swaps herdr-core's read-only observer
for the terminal. Watch switches back.`,...Pn.parameters?.docs?.description}}},Fn.parameters={...Fn.parameters,docs:{...Fn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.views": JSON.stringify({
        [CHECKOUT]: "doc"
      })
    },
    transcripts: s => {
      const slug = slugOf(s, "Checkout");
      return {
        "agent:dk-orchestrator": [welcome(HOME), you("Where is this one at? Ask it to add a test for the expired-token path."), toolCall("docket - get_focus"), result(\`docket: "web-app", item: "\${slug}" (Checkout: keep the cart when the session expires, in progress)\`), toolCall("docket - message_item", \`docket: "web-app", slug: "\${slug}", text: "Add a test for the expired-token path."\`), result(\`sent: "\${slug}"\`), say("It's in progress: the fix is in and the item doc has the plan. I asked its worker to add the expired-token test; pick the item in the breadcrumb to follow it."), prompt()]
      };
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByRole("button", {
      name: "Docket chat"
    }));
    await transcriptsDone();
  }
}`,...Fn.parameters?.docs?.source},description:{story:`On an item, Docket in the breadcrumb goes back to the orchestrator, which knows which item "this"
is and passes the item's worker a message.`,...Fn.parameters?.docs?.description}}},In.parameters={...In.parameters,docs:{...In.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.views": JSON.stringify({
        "web-app-000000000199": "session"
      })
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Dark mode for the settings pages"));
    await c.findByRole("button", {
      name: "Open session"
    });
    await c.findByRole("button", {
      name: "Open the worker in the Claude panel"
    });
    await c.findByRole("button", {
      name: "Submit brief"
    });
  }
}`,...In.parameters?.docs?.source},description:{story:`An item not started yet, on its Session view: no sessions yet. Submit the brief in the tab, or
open the worker in the panel first.`,...In.parameters?.docs?.description}}},Ln.parameters={...Ln.parameters,docs:{...Ln.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), prompt()]
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await waitFor(() => expect(c.queryByRole("button", {
      name: "Submit brief"
    })).toBeNull());
    await userEvent.click(await c.findByRole("button", {
      name: "End session"
    }));
    await c.findByRole("button", {
      name: "Submit brief"
    });
  }
}`,...Ln.parameters?.docs?.source},description:{story:`Ending a started item's worker goes back to the start: Submit brief shows again, to send a new
worker the whole brief.`,...Ln.parameters?.docs?.description}}},Rn.parameters={...Rn.parameters,docs:{...Rn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), prompt()]
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText("Checkout keeps the cart across expired sessions");
    await userEvent.click(await c.findByRole("button", {
      name: "Start over"
    }));
    await c.findByRole("button", {
      name: "Submit brief"
    });
    await waitFor(() => expect(c.queryByText("Checkout keeps the cart across expired sessions")).toBeNull());
    expect(c.queryByRole("button", {
      name: "Start over"
    })).toBeNull();
  }
}`,...Rn.parameters?.docs?.source},description:{story:`Start over: the worker's doc, notes and threads go after the confirm, and the brief, with Submit
brief, comes back.`,...Rn.parameters?.docs?.description}}},zn.parameters={...zn.parameters,docs:{...zn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Dark mode for the settings pages"));
    await c.findByText(/the worker starts when you submit the brief/);
    await c.findByRole("button", {
      name: "Submit brief"
    });
  }
}`,...zn.parameters?.docs?.source},description:{story:`The item tab before any work: the brief, started from the PR's description, with Edit and
Submit brief, which starts the item's worker.`,...zn.parameters?.docs?.description}}},Bn.parameters={...Bn.parameters,docs:{...Bn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.views": JSON.stringify({
        [CHECKOUT]: "brief"
      })
    },
    state: s => {
      const f = s.flows[CHECKOUT];
      f.brief = \`\${f.briefSubmitted ?? ""}\\n## Also\\n\\nShow a notice when the cart was restored, so people know why it's there.\\n\`;
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText("Changed since you submitted it.");
    await c.findByRole("button", {
      name: "Submit brief"
    });
    (await c.findByText(/Show a notice when the cart was restored/)).scrollIntoView({
      block: "center"
    });
  }
}`,...Bn.parameters?.docs?.source},description:{story:`The brief of a running item, edited since it was submitted: the change is marked, and Submit brief
sends the worker only that.`,...Bn.parameters?.docs?.description}}},Vn.parameters={...Vn.parameters,docs:{...Vn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      "docket.docket": "api",
      "docket.views": JSON.stringify({
        "api-000000000058": "plan"
      }),
      "docket.layout": JSON.stringify({
        chat: 260
      })
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Rate-limit the public search endpoint"));
    await c.findByText(/is waiting for you/);
    await c.findByRole("region", {
      name: "Task t4"
    });
  }
}`,...Vn.parameters?.docs?.source},description:{story:`The worker plan, waiting for you: research done, two builds after it and a review after both, each
with its agent, start policy, instructions and criteria. Submit plan approves it.`,...Vn.parameters?.docs?.description}}},Hn.parameters={...Hn.parameters,docs:{...Hn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      "docket.docket": "api",
      "docket.views": JSON.stringify({
        "api-000000000058": "plan"
      }),
      "docket.layout": JSON.stringify({
        chat: 260
      })
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Rate-limit the public search endpoint"));
    await userEvent.click(await c.findByRole("button", {
      name: "Edit"
    }));
    const t3 = await c.findByRole("region", {
      name: "Edit task t3"
    });
    await userEvent.clear(within(t3).getByLabelText("Instructions"));
    await userEvent.type(within(t3).getByLabelText("Instructions"), "Let API keys raise their limit, per tier.");
  }
}`,...Hn.parameters?.docs?.source},description:{story:`Editing the worker plan: each planned task's agent, instructions, criteria and what it waits for.`,...Hn.parameters?.docs?.description}}},Un.parameters={...Un.parameters,docs:{...Un.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.views": JSON.stringify({
        [CHECKOUT]: "plan"
      }),
      "docket.layout": JSON.stringify({
        chat: 260
      })
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText("You approved version 1.");
  }
}`,...Un.parameters?.docs?.source},description:{story:`An approved plan under way: research done, a build running with its latest report, the next one waiting.`,...Un.parameters?.docs?.description}}},Wn.parameters={...Wn.parameters,docs:{...Wn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      "docket.docket": "api"
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Rate-limit the public search endpoint"));
    await c.findByText("Plan: rate-limit the public search endpoint");
    await c.findByRole("button", {
      name: "Edit"
    });
  }
}`,...Wn.parameters?.docs?.source},description:{story:`Planning: the item doc with the plan draft, Claude's new line marked, Edit, and a thread on it.`,...Wn.parameters?.docs?.description}}},Gn.parameters={...Gn.parameters,docs:{...Gn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText("Checkout keeps the cart across expired sessions");
  }
}`,...Gn.parameters?.docs?.source},description:{story:`Building: the item doc, with what was built so far new since you looked, and a question waiting.`,...Gn.parameters?.docs?.description}}},Kn.parameters={...Kn.parameters,docs:{...Kn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.views": JSON.stringify({
        [CHECKOUT]: "history"
      })
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByText("Wrote the plan"));
    await c.findByRole("button", {
      name: "Restore this version"
    });
  }
}`,...Kn.parameters?.docs?.source},description:{story:`The item doc's history: every version with who made it; an older one shown against the current doc,
ready to restore as a new version.`,...Kn.parameters?.docs?.description}}},qn.parameters={...qn.parameters,docs:{...qn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    const question = (await c.findByText(/I've gone with 7 days/)).closest(".thread") as HTMLElement;
    await userEvent.click(within(question).getByRole("button", {
      name: "Reply"
    }));
    await userEvent.type(within(question).getByPlaceholderText("Reply…"), "14 days: people come back after a fortnight.");
    await userEvent.click(within(question).getByRole("button", {
      name: "Add"
    }));
    await c.findByRole("button", {
      name: "Submit (2)"
    });
  }
}`,...qn.parameters?.docs?.source},description:{story:`Threads beside the item doc in every state; replying to Claude's question queues it until Submit.`,...qn.parameters?.docs?.description}}},Jn.parameters={...Jn.parameters,docs:{...Jn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.files": "1"
    },
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), prompt()]
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("agents"));
    await userEvent.click(await c.findByText("plan"));
    await userEvent.click(await c.findByText("AGENTS.md"));
    // CodeMirror renders only the lines in view and splits each line into highlight spans, so match
    // whole lines near the top: the prompt body is out of view.
    const line = (re: RegExp) => c.findByText((_, el) => !!el?.classList.contains("cm-line") && re.test(el.textContent ?? ""));
    await line(/^description: Researches the item and writes the plan/);
    await line(/^disallowedTools: Edit, Write, NotebookEdit$/);
    await c.findByText("settings.json");
  }
}`,...Jn.parameters?.docs?.source},description:{story:`A docket's agents, open from its file tree to edit: Claude Code subagent files, with Claude settings beside them.`,...Jn.parameters?.docs?.description}}},Yn.parameters={...Yn.parameters,docs:{...Yn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    state: s => {
      Object.assign(s.tools.find(t => t.name === "hc")!, {
        path: null,
        version: null,
        problem: "Not found on PATH"
      });
    },
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), prompt()]
    }
  }),
  play: async ({
    canvasElement
  }) => {
    await within(canvasElement).findByRole("alert");
    await transcriptsDone();
  }
}`,...Yn.parameters?.docs?.source},description:{story:`hc (herdr-core) isn't installed: a banner says sessions can't start and links to Settings.`,...Yn.parameters?.docs?.description}}},Xn.parameters={...Xn.parameters,docs:{...Xn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("Write a source plugin for Linear issues assigned to me."), toolCall("docket - ask_settings_session", 'text: "Write a source plugin for Linear issues assigned to me."'), result('sent: "dk-settings"'), say("The Settings session is writing it; follow along on the Settings page, then review and enable it there."), prompt()],
      "agent:dk-settings": [welcome("~/.docket"), you("Write a source plugin for Linear issues assigned to me."), toolCall("Write", "source-plugins/linear/plugin.py"), result("Wrote 64 lines"), say("The Linear plugin is ready to review in Settings. It needs \`LINEAR_API_KEY\`."), prompt()]
    }
  }),
  play: async ({
    canvasElement
  }) => {
    await userEvent.click(await within(canvasElement).findByText("⚙ Settings"));
    await transcriptsDone();
  }
}`,...Xn.parameters?.docs?.source},description:{story:`Settings: you ask the orchestrator for a plugin, it passes the request to the plugin-writing
session, and the Settings page shows that session read-only.`,...Xn.parameters?.docs?.description}}},Zn.parameters={...Zn.parameters,docs:{...Zn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.docketTabs": JSON.stringify({
        "docket:web-app": ["source:web-app"]
      }),
      "docket.active": JSON.stringify({
        "docket:web-app": "source:web-app"
      })
    }
  })
}`,...Zn.parameters?.docs?.source},description:{story:`A source's page, with its sync status.`,...Zn.parameters?.docs?.description}}},Qn.parameters={...Qn.parameters,docs:{...Qn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.docketTabs": JSON.stringify({
        "docket:web-app": ["workspace:design-system"]
      }),
      "docket.active": JSON.stringify({
        "docket:web-app": "workspace:design-system"
      })
    }
  })
}`,...Qn.parameters?.docs?.source},description:{story:`A workspace that failed to set up, with its error and Retry.`,...Qn.parameters?.docs?.description}}},$n.parameters={...$n.parameters,docs:{...$n.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    state: s => {
      s.items = [];
      s.dockets = [];
      s.sources = [];
    },
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("Make a docket for the web app."), toolCall("docket - create_docket", 'name: "web-app"', st => {
        st.dockets.push({
          name: "web-app",
          plugins: []
        });
        void emit("dockets-changed");
      }), result('Made docket "web-app"'), say("Docket \`web-app\` is ready. Want me to add a source, such as the repo's GitHub PRs?"), prompt()]
    }
  }),
  play: async () => transcriptsDone()
}`,...$n.parameters?.docs?.source},description:{story:`No dockets yet: the first-run state. The orchestrator is already there to make the first one.`,...$n.parameters?.docs?.description}}}})))()}tr();export{jn as DeleteSourceApproval,Jn as DocketAgents,Dn as DocketOverview,$n as Empty,Bn as ItemBriefChanged,Gn as ItemDoc,Kn as ItemDocHistory,Wn as ItemDocPlanning,Ln as ItemEndSession,qn as ItemFlowThreads,In as ItemNoSession,zn as ItemNotStarted,Vn as ItemPlan,Hn as ItemPlanEditing,Un as ItemPlanRunning,Mn as ItemSession,Nn as ItemSessionTask,Pn as ItemSessionTaskType,Rn as ItemStartOver,Fn as OrchestratorOnItem,An as OrchestratorTriageAfter,kn as OrchestratorTriageBefore,Xn as Settings,Yn as SetupNeeded,Zn as SourcePage,Qn as WorkspaceError,er as __namedExportsOrder,wn as default};