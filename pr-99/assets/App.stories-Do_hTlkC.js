import{n as e}from"./rolldown-runtime-Dxh6kD9_.js";import{A as t,C as n,D as r,E as i,O as a,S as o,a as s,b as c,c as l,d as u,g as d,h as f,i as ee,j as p,k as te,l as m,lt as h,m as ne,n as re,o as g,r as _,s as v,u as y,v as ie,w as b,x as ae,y as x}from"./iframe-D99XNeTa.js";import{a as oe,c as se,d as ce,f as le,i as ue,l as S,n as de,o as fe,p as pe,r as me,s as he,t as ge,u as _e}from"./Viewer-DYKoy9RE.js";import{t as C}from"./jsx-runtime-DclU3Yl9.js";import{n as ve,r as w,t as T}from"./dots-BRsag1FS.js";import{n as ye,r as E,t as be}from"./Queue-Chl42kzG.js";import{a as xe,c as Se,d as Ce,f as we,g as Te,h as Ee,i as De,l as Oe,m as ke,n as Ae,o as je,p as Me,r as Ne,s as Pe,t as Fe,u as Ie}from"./Settings-5pNyin0r.js";function Le(e,t){return e.kind===`orchestrator`||e.slug===t?.slug?e:Ve}function Re(e,t){let n=Le(e,t),r=[{label:`Docket`,aria:`Docket chat`,title:`The orchestrator: Docket's chat about every docket and the app`,target:Ve,current:n.kind===`orchestrator`}];return t&&(r.push({label:t.title,title:`${t.title}: the item's worker`,target:{kind:`worker`,slug:t.slug},current:n.kind===`worker`}),n.kind===`task`&&r.push({label:n.task,title:`The ${n.task} session under the worker (read-only)`,target:n,current:!0})),r}function ze(e,t){let n=e.filter(e=>e.slug===t.slug),r=n.find(e=>!e.task),i=n.filter(e=>e.task);return!r&&!i.length?null:{target:{kind:`worker`,slug:t.slug},label:`Worker`,agent:r?.agent??``,status:r?.status??`unknown`,children:i.map(e=>({target:{kind:`task`,slug:t.slug,agent:e.agent,task:e.task},label:e.task,agent:e.agent,status:e.status,children:[]}))}}function Be(e,t){return e.kind===t.kind?e.kind===`orchestrator`?!0:e.kind===`worker`?e.slug===t.slug:e.agent===t.agent:!1}var Ve;function He(){return(He=e((()=>{Ve={kind:`orchestrator`}})))()}function Ue(e,t){let n=e===``?[]:e.split(`
`),r=t.split(`
`),i=0;for(;i<n.length&&i<r.length&&n[i]===r[i];)i++;let a=n.length,o=r.length;for(;a>i&&o>i&&n[a-1]===r[o-1];)a--,o--;let s=new Set,c=a-i,l=o-i;if(l===0)return s;if(c===0||c*l>We){for(let e=i;e<o;e++)s.add(e);return s}let u=Array.from({length:c+1},()=>new Uint32Array(l+1));for(let e=c-1;e>=0;e--)for(let t=l-1;t>=0;t--)u[e][t]=n[i+e]===r[i+t]?u[e+1][t+1]+1:Math.max(u[e+1][t],u[e][t+1]);let d=0,f=0;for(;f<l;)d<c&&n[i+d]===r[i+f]?(d++,f++):d<c&&u[d+1][f]>=u[d][f+1]?d++:(s.add(i+f),f++);return s}var We;function D(){return(D=e((()=>{We=4e6})))()}function Ge(e){for(let t of Array.from(e.querySelectorAll(O))){let e=t.parentNode;for(;t.firstChild;)e.insertBefore(t.firstChild,t);e.removeChild(t),e.normalize()}}function Ke(e){let t=[],n=``,r=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);for(let e=r.nextNode();e;e=r.nextNode()){let r=e,i=[],a=r.data;for(let e=0;e<a.length;e++)/\s/.test(a[e])||(i.push(e),n+=a[e]);t.push({node:r,chars:i})}return{nodes:t,flat:n}}function qe(e,t,n,r){let i=r.replace(/\s+/g,``);for(let t of Array.from(e.querySelectorAll(`h1,h2,h3,h4,h5,h6`))){if((t.textContent??``).replace(/\s+/g,``)!==i)continue;let e=0;for(let{node:r,chars:i}of n){if(t.contains(r))return e;e+=i.length}}return t.indexOf(i)}function Je(e,t){Ge(e);let n=new Set;for(let r of t){let{nodes:t,flat:i}=Ke(e),a=r.quote.replace(/\s+/g,``);if(!a){n.add(r.id);continue}let o=r.heading?Math.max(0,qe(e,i,t,r.heading)):0,s=i.indexOf(a,o);if(s<0&&(s=i.indexOf(a)),s<0){n.add(r.id);continue}let c=s+a.length,l=[],u=0;for(let{node:e,chars:n}of t){let t=Math.max(s,u),r=Math.min(c,u+n.length);t<r&&l.push({node:e,start:n[t-u],stop:n[r-u-1]+1}),u+=n.length}for(let{node:e,start:t,stop:n}of l.reverse()){let i=document.createRange();i.setStart(e,t),i.setEnd(e,n);let a=document.createElement(`mark`);a.className=`anchor`,a.dataset.thread=r.id,i.surroundContents(a)}}return n}var O;function Ye(){return(Ye=e((()=>{O=`mark.anchor`})))()}function Xe(e){let{slug:t,threads:n}=e,[r,i]=(0,k.useState)(null),a=async e=>{try{return i(null),await e(),!0}catch(e){return i(String(e)),!1}},o=n.filter(e=>!e.resolved),s=n.filter(e=>e.resolved),c=e=>e.messages[e.messages.length-1],l=o.filter(e=>c(e)?.author===`you`&&c(e)?.state!==`queued`),u=l.some(e=>c(e)?.state===`submitted`),d=`item's worker`;return(0,A.jsxs)(`aside`,{className:`threads`,"aria-label":`Comments`,children:[e.queued>0&&(0,A.jsxs)(`div`,{className:`submit-bar`,children:[(0,A.jsxs)(`span`,{children:[e.queued,` unsent `,e.queued===1?`comment`:`comments`]}),(0,A.jsxs)(`button`,{className:`primary`,onClick:()=>a(()=>b.submitComments(t)),children:[`Submit (`,e.queued,`)`]})]}),l.length>0&&(0,A.jsxs)(`div`,{className:`awaiting`,role:`status`,children:[(0,A.jsx)(`span`,{className:`dot busy pulse`}),(0,A.jsx)(`span`,{children:u?`Sending ${l.length===1?`your comment`:`${l.length} comments`} to the ${d}…`:`The ${d} has ${l.length===1?`your comment`:`${l.length} comments`}; waiting for ${l.length===1?`its reply`:`replies`}.`})]}),r&&(0,A.jsx)(`div`,{className:`error`,children:r}),e.draft&&(0,A.jsx)(Qe,{quote:e.draft.quote,placeholder:`Comment on this passage…`,onCancel:e.onDraftDone,onSend:async n=>{await a(()=>b.addComment(t,{quote:e.draft.quote,heading:e.draft.heading,body:n}))&&e.onDraftDone()}}),!n.length&&!e.draft&&(0,A.jsx)(`p`,{className:`muted threads-empty`,children:`Select text in the doc to comment on it.`}),[...o,...s].map(n=>(0,A.jsx)(Ze,{thread:n,missing:e.missing.has(n.id),active:e.active===n.id,onActive:()=>e.onActive(n.id),onDeactivate:()=>e.active===n.id&&e.onActive(null),run:a,slug:t},n.id))]})}function Ze(e){let{thread:t,slug:n,run:r}=e,[i,o]=(0,k.useState)(!1),[s,c]=(0,k.useState)(!t.resolved),{onDeactivate:l}=e;(0,k.useEffect)(()=>{c(!t.resolved),t.resolved&&l()},[t.resolved]);let u=(0,k.useRef)(null);(0,k.useEffect)(()=>{e.active&&u.current?.scrollIntoView?.({block:`nearest`})},[e.active]);let d=t.messages[t.messages.length-1],f=t.kind===`question`?`Accept pick`:d?.author===`claude`?`Accept`:`Resolve`;return t.resolved&&!s?(0,A.jsx)(`div`,{className:`thread resolved`,ref:u,children:(0,A.jsxs)(`button`,{className:`link`,title:`Show the thread and its passage`,onClick:()=>{c(!0),e.onActive()},children:[`✓ Resolved: “`,t.quote.slice(0,60),t.quote.length>60?`…`:``,`”`]})}):(0,A.jsxs)(`div`,{className:`thread ${e.active?`active`:``} ${t.kind}`,ref:u,onClick:e.onActive,"data-thread":t.id,children:[(0,A.jsxs)(`div`,{className:`thread-quote`,children:[t.kind===`question`&&(0,A.jsx)(`span`,{className:`badge warn`,children:`Question`}),e.missing&&(0,A.jsx)(`span`,{className:`badge`,title:`The text this thread was on has been rewritten`,children:`text changed`}),(0,A.jsx)(`blockquote`,{children:t.quote})]}),t.pick&&(0,A.jsxs)(`div`,{className:`pick`,children:[(0,A.jsx)(`strong`,{children:`Claude would pick:`}),` `,t.pick]}),t.messages.map(e=>(0,A.jsxs)(`div`,{className:`msg ${e.author} ${e.state}`,children:[(0,A.jsx)(`span`,{className:`who`,children:e.author===`you`?`You`:`Claude`}),(0,A.jsx)(`span`,{className:`body`,children:e.body}),e.state===`queued`&&(0,A.jsxs)(`span`,{className:`draft-tag`,children:[`unsent`,(0,A.jsx)(`button`,{className:`link`,onClick:()=>r(()=>b.discardComment(n,e.id)),"aria-label":`Discard`,children:`×`})]}),e.state===`submitted`&&(0,A.jsx)(`span`,{className:`draft-tag`,children:`sending…`}),e.state===`delivered`&&e.author===`you`&&e===d&&!t.resolved&&(0,A.jsx)(`span`,{className:`draft-tag`,children:`delivered · waiting for Claude`})]},e.id)),t.readonly?(0,A.jsx)(`p`,{className:`muted small`,children:`Read-only: this thread was on the plan when it locked.`}):i?(0,A.jsx)(Qe,{placeholder:t.resolved?`Reply to reopen…`:`Reply…`,onCancel:()=>o(!1),onSend:async e=>{await r(()=>b.replyComment(n,t.id,e))&&o(!1)}}):(0,A.jsxs)(`div`,{className:`thread-actions`,children:[a(t)&&(0,A.jsx)(`button`,{onClick:()=>r(()=>b.resolveThread(n,t.id)),title:t.kind===`question`?`Go with Claude's pick`:`Close this thread`,children:f}),(0,A.jsx)(`button`,{onClick:()=>o(!0),children:t.resolved?`Reopen`:`Reply`}),t.resolved&&(0,A.jsx)(`button`,{className:`link`,onClick:e=>{e.stopPropagation(),c(!1),l()},children:`Collapse`})]})]})}function Qe(e){let[t,n]=(0,k.useState)(``);return(0,A.jsxs)(`div`,{className:`composer`,onClick:e=>e.stopPropagation(),children:[e.quote&&(0,A.jsx)(`blockquote`,{children:e.quote}),(0,A.jsx)(`textarea`,{autoFocus:!0,value:t,placeholder:e.placeholder,onChange:e=>n(e.target.value),onKeyDown:n=>{n.key===`Enter`&&(n.metaKey||n.ctrlKey)&&t.trim()&&e.onSend(t.trim()),n.key===`Escape`&&e.onCancel()}}),(0,A.jsxs)(`div`,{className:`composer-actions`,children:[(0,A.jsx)(`span`,{className:`muted small`,children:`Queued until you submit`}),(0,A.jsx)(`button`,{onClick:e.onCancel,children:`Cancel`}),(0,A.jsx)(`button`,{className:`primary`,disabled:!t.trim(),onClick:()=>e.onSend(t.trim()),children:`Add`})]})]})}var k,A;function j(){return(j=e((()=>{k=h(),i(),A=C(),Xe.__docgenInfo={description:`The item doc's comment threads, beside it. Your comments and replies queue until Submit (one way to send);
Claude always replies; only you resolve, and accepting Claude's answer or pick is the same.`,methods:[],displayName:`Threads`,props:{slug:{required:!0,tsType:{name:`string`},description:``},threads:{required:!0,tsType:{name:`Array`,elements:[{name:`Thread`}],raw:`Thread[]`},description:``},missing:{required:!0,tsType:{name:`Set`,elements:[{name:`string`}],raw:`Set<string>`},description:`Threads whose quoted text is no longer in the doc.`},queued:{required:!0,tsType:{name:`number`},description:`Your unsent messages (Submit sends them all).`},draft:{required:!0,tsType:{name:`union`,raw:`Draft | null`,elements:[{name:`Draft`},{name:`null`}]},description:``},onDraftDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},active:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:``},onActive:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(id: string | null) => void`,signature:{arguments:[{type:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},name:`id`}],return:{name:`void`}}},description:``}}}})))()}function $e(e){let{slug:t,text:n}=e,r=ae,i=(0,M.useRef)(null),[a,o]=(0,M.useState)(null),[s,c]=(0,M.useState)(null),l=(0,M.useMemo)(()=>ce(n??``),[n]),[u,d]=(0,M.useState)(e.seen),f=(0,M.useMemo)(()=>u===null||n===null?new Set:Ue(u,n),[u,n]),ee=e.authors.includes(`you`)&&e.authors.includes(`claude`),[p,te]=(0,M.useState)(null),[m,h]=(0,M.useState)(null),[ne,re]=(0,M.useState)(new Set),g=e.threads.filter(e=>!e.resolved||e.id===m),_=JSON.stringify(g.map(e=>[e.id,e.quote,e.heading]));(0,M.useLayoutEffect)(()=>{if(!i.current)return;et(i.current,f,ee?e.authors:[]);let t=Je(i.current,g);for(let e of Array.from(i.current.querySelectorAll(`mark.anchor`)))e.classList.toggle(`active`,e.dataset.thread===m);re(e=>[...e].sort().join()===[...t].sort().join()?e:t)},[l,_,m,a===null,f,ee,e.authors.join()]),(0,M.useEffect)(()=>{n!==null&&b.markSeen(t).catch(()=>{})},[t,n]),(0,M.useEffect)(()=>()=>void b.markSeen(t).catch(()=>{}),[t]);let v=async()=>{if(a!==null)try{await b.saveDoc(t,a),o(null),c(null)}catch(e){c(String(e))}},y=a===null?null:{path:r,label:r,content:a,saved:n??``,readOnly:!1,diskChanged:null,problem:null};return(0,N.jsxs)(`div`,{className:`doc-pane with-threads`,children:[(0,N.jsxs)(`div`,{className:`doc-main`,children:[(0,N.jsxs)(`div`,{className:`doc-tools`,children:[f.size>0&&a===null&&(0,N.jsx)(`button`,{onClick:()=>d(n),title:`Clear the highlights on what changed since you last looked`,children:`Mark read`}),s&&(0,N.jsx)(`span`,{className:`error`,children:s}),a===null&&(0,N.jsx)(`button`,{onClick:()=>o(n??``),title:`Edit the doc's Markdown; saving makes a new version`,children:n===null?`Write it`:`Edit`}),a!==null&&(0,N.jsxs)(N.Fragment,{children:[(0,N.jsx)(`button`,{className:`primary`,onClick:v,disabled:a===(n??``),children:`Save`}),(0,N.jsx)(`button`,{onClick:()=>o(null),children:`Cancel`})]})]}),y?(0,N.jsx)(ue,{tab:y,onEdit:o,onSave:v,onReload:()=>{},onKeep:()=>{},onSelect:()=>{}}):n===null?(0,N.jsx)(`div`,{className:`doc-empty muted`,children:e.empty}):(0,N.jsx)(`div`,{className:`doc`,ref:i,dangerouslySetInnerHTML:{__html:l},onClick:e=>{let t=e.target.closest(`mark.anchor`);t?.dataset.thread&&h(t.dataset.thread);let n=e.target.closest(`a`);if(n){e.preventDefault();let t=n.getAttribute(`href`);t&&/^(https?:|mailto:)/i.test(t)&&pe(t)}},onMouseUp:()=>{let e=i.current&&S(i.current,r);e&&te({quote:e.text,heading:e.heading??null})}})]}),n!==null&&(0,N.jsx)(Xe,{slug:t,threads:e.threads,missing:ne,queued:e.queued,draft:p,onDraftDone:()=>{te(null),window.getSelection()?.removeAllRanges()},active:m,onActive:h})]})}function et(e,t,n){for(let r of Array.from(e.querySelectorAll(`[data-line]`))){let e=Number(r.dataset.line),i=Number(r.dataset.lineEnd),a=Array.from(r.querySelectorAll(`[data-line]`)).map(e=>[Number(e.dataset.line),Number(e.dataset.lineEnd)]),o=!1,s=!1;for(let r=e;r<i;r++)a.some(([e,t])=>r>=e&&r<t)||(t.has(r)&&(o=!0),n[r]===`claude`&&(s=!0));r.classList.toggle(`changed`,o),r.classList.toggle(`by-claude`,s)}}var M,N;function tt(){return(tt=e((()=>{M=h(),le(),_e(),D(),se(),i(),Ye(),j(),oe(),N=C(),$e.__docgenInfo={description:`The item doc: rendered Markdown, with an Edit toggle (CodeMirror on the source, saved through Docket
as a version by you). Showing it marks it seen, and so does leaving it.

Blocks changed since you last looked are highlighted until you leave or press Mark read (the doc is
recorded as seen at once; the highlights keep the view you came in with). Where you've written some of
the doc too, Claude's blocks have a bar.`,methods:[],displayName:`DocPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},text:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:``},empty:{required:!0,tsType:{name:`string`},description:`Shown while there's no doc yet.`},seen:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:`The text when you last looked (none: you haven't, so nothing is marked new).`},authors:{required:!0,tsType:{name:`Array`,elements:[{name:`union`,raw:`"you" | "claude"`,elements:[{name:`literal`,value:`"you"`},{name:`literal`,value:`"claude"`}]}],raw:`Author[]`},description:"Who wrote each line of `text`."},threads:{required:!0,tsType:{name:`Array`,elements:[{name:`Thread`}],raw:`Thread[]`},description:`The doc's threads.`},queued:{required:!0,tsType:{name:`number`},description:`Your unsent messages.`}}}})))()}function nt(e,t=Date.now()/1e3){let n=Math.max(0,t-e);return n<60?`just now`:n<3600?`${Math.floor(n/60)}m ago`:n<86400?`${Math.floor(n/3600)}h ago`:new Date(e*1e3).toLocaleDateString()}function rt(e){let{slug:t}=e,[n,r]=(0,P.useState)(null),[i,a]=(0,P.useState)(null),[o,s]=(0,P.useState)(null),[c,l]=(0,P.useState)(null);(0,P.useEffect)(()=>{let e=!0;return b.docHistory(t).then(t=>e&&r(t)).catch(t=>e&&l(String(t))),()=>{e=!1}},[t,e.current]),(0,P.useEffect)(()=>{if(!i)return s(null);let e=!0;return b.docVersion(t,i).then(t=>e&&s(t)).catch(t=>e&&l(String(t))),()=>{e=!1}},[t,i]);let u=(0,P.useMemo)(()=>ce(o??``),[o]),d=(0,P.useMemo)(()=>o===null||e.current===null?new Set:Ue(e.current,o),[o,e.current]),f=n?.[0]?.id,ee=async n=>{if(await ne(`Restore the version from ${nt(n.at)} ("${n.summary}")? It becomes the doc's newest version; nothing is lost.`,`Restore`))try{await b.restoreDoc(t,n.id),e.onRestored()}catch(e){l(String(e))}},p=n?.find(e=>e.id===i);return(0,F.jsxs)(`div`,{className:`doc-pane history`,children:[(0,F.jsxs)(`aside`,{className:`versions`,"aria-label":`Versions`,children:[c&&(0,F.jsx)(`div`,{className:`error`,children:c}),n===null?(0,F.jsx)(`p`,{className:`muted`,children:`Loading…`}):n.length===0?(0,F.jsx)(`p`,{className:`muted`,children:`No versions yet. Every change to the doc, by you or Claude, becomes one.`}):(0,F.jsx)(`ol`,{children:n.map(e=>(0,F.jsx)(`li`,{children:(0,F.jsxs)(`button`,{className:`version ${i===e.id?`on`:``}`,"aria-current":i===e.id?`true`:void 0,onClick:()=>a(e.id),children:[(0,F.jsx)(`span`,{className:`who ${e.author}`,children:e.author===`you`?`You`:`Claude`}),(0,F.jsx)(`span`,{className:`summary`,children:e.summary}),(0,F.jsxs)(`span`,{className:`muted small`,children:[nt(e.at),e.id===f&&` · current`]})]})},e.id))})]}),(0,F.jsxs)(`div`,{className:`doc-main`,children:[p&&(0,F.jsxs)(`div`,{className:`doc-tools`,children:[(0,F.jsx)(`span`,{className:`muted`,children:p.id===f?`The current version.`:`Highlighted: what differs from the current doc.`}),p.id!==f&&(0,F.jsx)(`button`,{className:`primary`,onClick:()=>ee(p),children:`Restore this version`})]}),o===null?(0,F.jsx)(`div`,{className:`doc-empty muted`,children:`Pick a version to see it.`}):(0,F.jsx)(`div`,{className:`doc`,ref:e=>{if(e)for(let t of Array.from(e.querySelectorAll(`[data-line]`))){let e=Number(t.dataset.line),n=Number(t.dataset.lineEnd),r=!1;for(let t=e;t<n;t++)d.has(t)&&(r=!0);t.classList.toggle(`changed`,r)}},dangerouslySetInnerHTML:{__html:u}})]})]})}var P,F;function it(){return(it=e((()=>{P=h(),i(),_e(),D(),f(),F=C(),rt.__docgenInfo={description:`The item doc's history: every version, newest first, with who made it. Picking one shows it, with
what differs from the current doc highlighted. Restoring it adds it as a new version; nothing in the
history is ever lost.`,methods:[],displayName:`History`,props:{slug:{required:!0,tsType:{name:`string`},description:``},current:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:``},onRestored:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function at(e){let t=e.tags.kind??``;return t===`pr`?`PR`:t===`issue`?`Issue`:`Item`}function ot(e){return e.doc!==null&&e.doc!==(e.seen??``)}function st(e){return e.threads.filter(e=>a(e)&&e.kind!==`question`).length}function ct(e){return e.threads.filter(e=>a(e)&&e.kind===`question`).length}function lt(e){return e.threads.flatMap(e=>e.messages).filter(e=>e.state===`queued`).length}function ut(e,t){return t&&pt.includes(t)?t:e?.doc?`doc`:`item`}function dt(e,t){return e.find(e=>e.slug===t.slug&&!e.task)?.status??null}function ft(e){switch(e){case`working`:return`Claude is working`;case`blocked`:return`Claude is waiting on you`;case`idle`:case`done`:return`Claude is idle`;default:return`No session`}}var pt;function mt(){return(mt=e((()=>{i(),pt=[`doc`,`item`,`history`,`session`]})))()}function I({item:e,states:t,shown:n,onShow:r}){let i=ze(t,e);if(!i)return(0,L.jsxs)(`div`,{className:`session-tree empty`,children:[(0,L.jsx)(`p`,{className:`muted`,children:`No Claude session is running for this item.`}),(0,L.jsx)(`button`,{onClick:()=>r({kind:`worker`,slug:e.slug}),children:`Open the worker in the Claude panel`})]});let a=e=>{let t=Be(e.target,n);return(0,L.jsxs)(`li`,{children:[(0,L.jsxs)(`button`,{className:`session-node ${t?`on`:``}`,"aria-current":t?`true`:void 0,onClick:()=>r(e.target),title:t?`Shown in the Claude panel`:`Show in the Claude panel`,children:[(0,L.jsx)(`span`,{className:`dot ${e.status===`working`?`busy pulse`:e.status===`blocked`?`err`:e.status===`unknown`?``:`ok`}`}),(0,L.jsx)(`span`,{className:`session-label`,children:e.label}),(0,L.jsx)(`span`,{className:`session-status muted`,children:ht[e.status]})]}),e.children.length>0&&(0,L.jsx)(`ul`,{children:e.children.map(a)})]},e.agent||e.label)};return(0,L.jsx)(`nav`,{className:`session-tree`,"aria-label":`The item's sessions`,children:(0,L.jsx)(`ul`,{children:a(i)})})}var L,ht;function gt(){return(gt=e((()=>{He(),L=C(),ht={working:`working`,blocked:`waiting on you`,idle:`idle`,done:`idle`,unknown:`not running`},I.__docgenInfo={description:``,methods:[],displayName:`SessionTree`,props:{item:{required:!0,tsType:{name:`Item`},description:``},states:{required:!0,tsType:{name:`Array`,elements:[{name:`AgentState`}],raw:`AgentState[]`},description:``},shown:{required:!0,tsType:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},description:`What the Claude panel shows now.`},onShow:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(t: PanelTarget) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},name:`t`}],return:{name:`void`}}},description:``}}}})))()}function _t(e){let{item:t,flow:n}=e,[r,i]=(0,R.useState)(!1),[a,o]=(0,R.useState)(null),s=ut(n,e.view),c=dt(e.states,t),l=vt(n?.doc??null)&&c===`working`,u=async()=>{i(!0),o(null);try{await b.startItem(t.slug),e.onView(`doc`)}catch(e){o(String(e))}finally{i(!1)}},d=e=>e===`doc`?`Doc`:e===`item`?at(t):e===`history`?`History`:`Session`,f={kind:`worker`,slug:t.slug};return(0,z.jsxs)(`div`,{className:`item-tab`,children:[(0,z.jsxs)(`header`,{className:`item-head`,children:[(0,z.jsx)(`span`,{className:`item-title`,title:t.title,children:t.title}),n?.started&&(0,z.jsxs)(`span`,{className:`item-status ${c??``}`,children:[(0,z.jsx)(`span`,{className:`dot ${c===`working`?`busy pulse`:c===`blocked`?`err`:`ok`}`}),ft(c)]}),c===`blocked`&&!Be(e.shown,f)&&(0,z.jsx)(`button`,{className:`item-chat primary`,onClick:()=>e.onShow(f),title:`The item's worker is waiting on a dialog: show it in the Claude panel`,children:`Answer`})]}),(0,z.jsxs)(`nav`,{className:`stepper`,"aria-label":`Item views`,children:[pt.map(t=>(0,z.jsx)(`span`,{className:`step-wrap`,children:(0,z.jsxs)(`button`,{className:`step ${s===t?`on`:``}`,"aria-current":s===t?`page`:void 0,onClick:()=>e.onView(t),children:[d(t),t===`doc`&&n&&(0,z.jsxs)(z.Fragment,{children:[l&&(0,z.jsx)(`span`,{className:`dot busy pulse`,"aria-label":`Claude is writing`}),ot(n)&&!l&&(0,z.jsx)(`span`,{className:`unread`,"aria-label":`Changed since you looked`}),!!st(n)&&(0,z.jsxs)(`span`,{className:`count`,title:`Open threads`,children:[`💬`,st(n)]}),!!ct(n)&&(0,z.jsxs)(`span`,{className:`count question`,title:`Questions from Claude`,children:[`?`,ct(n)]})]})]})},t)),(0,z.jsx)(`span`,{className:`step-action`,children:n&&!n.started&&(0,z.jsx)(`button`,{className:`primary`,onClick:u,disabled:r,title:`Start the item's worker: it plans the work in the doc and runs agents to do it. After End session, Start begins again`,children:r?`Starting…`:`Start`})})]}),a&&(0,z.jsx)(`div`,{className:`error item-error`,children:a}),(0,z.jsx)(`div`,{className:`step-body`,children:s===`session`?(0,z.jsx)(I,{item:t,states:e.states,shown:e.shown,onShow:e.onShow}):s===`item`?e.doc?(0,z.jsx)(ge,{doc:e.doc,onSelect:e.onSelect}):(0,z.jsx)(`div`,{className:`doc-empty muted`,children:`Loading…`}):s===`history`?(0,z.jsx)(rt,{slug:t.slug,current:n?.doc??null,onRestored:()=>{e.onChanged(),e.onView(`doc`)}},t.slug):n?(0,z.jsx)($e,{slug:t.slug,text:n.doc,empty:n.started?`Claude is writing the plan here…`:`The item doc: the plan, then what was built and why, shared by you and Claude. Press Start, or write it yourself.`,seen:n.seen,authors:n.authors,threads:n.threads,queued:lt(n)},t.slug):null})]})}function vt(e){let t=(0,R.useRef)(null),[,n]=(0,R.useState)(0),r=Date.now();t.current?t.current.text!==e&&(t.current={text:e,at:r}):t.current={text:e,at:0};let i=r-t.current.at<yt;return(0,R.useEffect)(()=>{if(!i)return;let e=window.setTimeout(()=>n(e=>e+1),yt);return()=>clearTimeout(e)}),i}var R,z,yt;function bt(){return(bt=e((()=>{R=h(),i(),me(),tt(),it(),mt(),He(),gt(),z=C(),yt=2e4,_t.__docgenInfo={description:`The item's pinned tab. Start opens the item's worker and sends it its opening prompt the first
time. Only you switch the view.`,methods:[],displayName:`ItemTab`,props:{item:{required:!0,tsType:{name:`Item`},description:``},flow:{required:!0,tsType:{name:`union`,raw:`Flow | null`,elements:[{name:`Flow`},{name:`null`}]},description:``},doc:{required:!0,tsType:{name:`union`,raw:`DocTab | null`,elements:[{name:`DocTab`},{name:`null`}]},description:"The source's copy of the item (`item.md`)."},view:{required:!0,tsType:{name:`union`,raw:`View | undefined`,elements:[{name:`union`,raw:`"doc" | "item" | "history" | "session"`,elements:[{name:`literal`,value:`"doc"`},{name:`literal`,value:`"item"`},{name:`literal`,value:`"history"`},{name:`literal`,value:`"session"`}]},{name:`undefined`}]},description:``},onView:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(v: View) => void`,signature:{arguments:[{type:{name:`union`,raw:`"doc" | "item" | "history" | "session"`,elements:[{name:`literal`,value:`"doc"`},{name:`literal`,value:`"item"`},{name:`literal`,value:`"history"`},{name:`literal`,value:`"session"`}]},name:`v`}],return:{name:`void`}}},description:``},states:{required:!0,tsType:{name:`Array`,elements:[{name:`AgentState`}],raw:`AgentState[]`},description:``},shown:{required:!0,tsType:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},description:`What the Claude panel shows (App owns it), and how to show another session there.`},onShow:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(t: PanelTarget) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},name:`t`}],return:{name:`void`}}},description:``},onSelect:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(s: Selection) => void`,signature:{arguments:[{type:{name:`Selection`},name:`s`}],return:{name:`void`}}},description:``},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`The doc changed here (a restore): read it again.`}}}})))()}var B,xt,St,Ct,wt,Tt,Et;function Dt(){return(Dt=e((()=>{B=C(),xt=({size:e=16,children:t})=>(0,B.jsx)(`svg`,{width:e,height:e,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:2,strokeLinecap:`round`,strokeLinejoin:`round`,"aria-hidden":!0,focusable:`false`,children:t}),St=e=>(0,B.jsxs)(xt,{...e,children:[(0,B.jsx)(`rect`,{x:`3`,y:`4`,width:`18`,height:`16`,rx:`2`}),(0,B.jsx)(`path`,{d:`M9 4v16`})]}),Ct=e=>(0,B.jsx)(xt,{...e,children:(0,B.jsx)(`path`,{d:`M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z`})}),wt=e=>(0,B.jsx)(xt,{...e,children:(0,B.jsx)(`path`,{d:`M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z`})}),Tt=e=>(0,B.jsxs)(xt,{...e,children:[(0,B.jsx)(`path`,{d:`M4 17l6-5-6-5`}),(0,B.jsx)(`path`,{d:`M12 19h8`})]}),Et=e=>(0,B.jsx)(xt,{...e,children:(0,B.jsx)(`path`,{d:`M3 5h18l-7 8v6l-4 2v-8z`})}),St.__docgenInfo={description:`A window with its left panel marked: the Docket panel.`,methods:[],displayName:`PanelLeftIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},Ct.__docgenInfo={description:`A speech bubble: the Claude panel.`,methods:[],displayName:`ChatIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},wt.__docgenInfo={description:`A folder: the file tree.`,methods:[],displayName:`FolderIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},Tt.__docgenInfo={description:`A prompt: the terminal.`,methods:[],displayName:`TerminalIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},Et.__docgenInfo={description:`A funnel: the docket panel's filters.`,methods:[],displayName:`FilterIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}}})))()}function Ot({items:e,onDocket:t,onOpen:i}){let[a,s]=(0,kt.useState)([]),[c,l]=(0,kt.useState)([]),u=(0,kt.useCallback)(()=>{b.listSources().then(s),b.listDockets().then(l)},[]);(0,kt.useEffect)(()=>{u();let e=[p(`sources-changed`,u),p(`dockets-changed`,u)];return()=>e.forEach(e=>e.then(e=>e()))},[u]);let d=t=>e.filter(t).length,f=[...o.map(e=>[n[e].toLowerCase(),d(t=>t.status===e)]),[`with a session`,d(e=>!!e.session)],[`closed at source`,d(e=>e.sourceState===`closed`&&r(e.status))]];return(0,V.jsxs)(`div`,{className:`page home`,children:[(0,V.jsx)(`h2`,{children:`All dockets`}),(0,V.jsx)(`p`,{className:`muted`,children:`Each docket is a queue filled by its sources, with workspaces for where its items are worked on. Pick a docket to manage it with its own Claude session, or an item in the queue to work on it.`}),(0,V.jsx)(`div`,{className:`stats`,children:f.map(([e,t])=>(0,V.jsxs)(`div`,{className:`stat`,children:[(0,V.jsx)(`strong`,{children:t}),(0,V.jsx)(`span`,{children:e})]},e))}),c.length?c.map(e=>(0,V.jsxs)(`section`,{className:`docket-summary`,children:[(0,V.jsxs)(`h3`,{className:`link-head`,onClick:()=>t(e.name),children:[(0,V.jsx)(`span`,{className:`dot ${T(e)}`}),e.name,(0,V.jsxs)(`span`,{className:`muted`,children:[` `,`· `,d(t=>t.docket?.name===e.name&&t.status===`triage`),` to triage ·`,` `,d(t=>t.docket?.name===e.name&&r(t.status)),` active ·`,` `,e.plugins.map(e=>e.name).join(`, `)||`no workspaces`]})]}),(0,V.jsx)(`ul`,{className:`home-list`,children:a.filter(t=>t.docket===e.name).map(t=>(0,V.jsxs)(`li`,{onClick:()=>i({kind:`source`,docket:e.name,name:t.name}),children:[(0,V.jsx)(`span`,{className:`dot ${w(t)}`}),t.name,(0,V.jsxs)(`span`,{className:`muted`,children:[` `,`· `,t.plugin,t.paused?` · paused`:``,t.status.lastError?` · ${t.status.lastError}`:``]})]},t.name))})]},e.name)):(0,V.jsx)(`p`,{className:`muted`,children:`No dockets yet. Make one with + at the top of the queue.`})]})}var kt,V;function At(){return(At=e((()=>{kt=h(),t(),i(),ve(),V=C(),Ot.__docgenInfo={description:`Every docket at a glance: what's in each and how its sources are doing. Pick one to manage it with
its own Claude session.`,methods:[],displayName:`AllDocketsPage`,props:{items:{required:!0,tsType:{name:`Array`,elements:[{name:`Item`}],raw:`Item[]`},description:``},onDocket:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(name: string) => void`,signature:{arguments:[{type:{name:`string`},name:`name`}],return:{name:`void`}}},description:``},onOpen:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(p: Page) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "home" }
| { kind: "item" }
| { kind: "settings" }
| { kind: "new-docket" }
| { kind: "source"; docket: string; name: string | null }
| { kind: "workspace"; docket: string; name: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "home" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"home"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "item" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"item"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "settings" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"settings"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "new-docket" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"new-docket"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "source"; docket: string; name: string | null }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"source"`,required:!0}},{key:`docket`,value:{name:`string`,required:!0}},{key:`name`,value:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}],required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "workspace"; docket: string; name: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"workspace"`,required:!0}},{key:`docket`,value:{name:`string`,required:!0}},{key:`name`,value:{name:`string`,required:!0}}]}}]},name:`p`}],return:{name:`void`}}},description:``}}}})))()}function jt({area:e,edge:t,size:n,min:r,max:i,onResize:a,onDone:o,label:s}){let c=(0,Mt.useRef)(null),l=t===`top`,u=t===`right`?1:-1,d=e=>l?e.clientY:e.clientX;return(0,Nt.jsx)(`div`,{className:`splitter ${t}`,style:{gridArea:e},role:`separator`,"aria-orientation":l?`horizontal`:`vertical`,"aria-label":s,onPointerDown:e=>{e.preventDefault(),e.currentTarget.setPointerCapture(e.pointerId),c.current={start:d(e),size:n},document.body.classList.add(l?`resizing-v`:`resizing-h`)},onPointerMove:e=>{let t=c.current;t&&a(Math.round(Math.min(i,Math.max(r,t.size+u*(d(e)-t.start)))))},onPointerUp:e=>{c.current&&(c.current=null,e.currentTarget.releasePointerCapture(e.pointerId),document.body.classList.remove(`resizing-v`,`resizing-h`),o())}})}var Mt,Nt;function Pt(){return(Pt=e((()=>{Mt=h(),Nt=C(),jt.__docgenInfo={description:"A drag handle on one edge of a grid area. Dragging changes that panel's size in px.\n`edge` is the side of the area the handle sits on; dragging away from the panel grows it.",methods:[],displayName:`Splitter`,props:{area:{required:!0,tsType:{name:`string`},description:``},edge:{required:!0,tsType:{name:`union`,raw:`"left" | "right" | "top"`,elements:[{name:`literal`,value:`"left"`},{name:`literal`,value:`"right"`},{name:`literal`,value:`"top"`}]},description:``},size:{required:!0,tsType:{name:`number`},description:``},min:{required:!0,tsType:{name:`number`},description:``},max:{required:!0,tsType:{name:`number`},description:``},onResize:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(px: number) => void`,signature:{arguments:[{type:{name:`number`},name:`px`}],return:{name:`void`}}},description:``},onDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},label:{required:!0,tsType:{name:`string`},description:``}}}})))()}function Ft(e,t,n=null){if(e.kind===`settings`)return{key:`settings`,spec:{kind:`settings-shell`}};let r=e=>({key:`docket:${e}`,spec:{kind:`docket-shell`,name:e}});if(e.kind===`source`||e.kind===`workspace`)return r(e.docket);if(e.kind===`home`&&n)return r(n);if(e.kind===`item`&&t){let e=t.docket?.dirs[0]??t.docket?.cwd??``;return{key:`item:${t.slug}:${e}`,spec:{kind:`shell`,slug:t.slug}}}return{key:`home`,spec:{kind:`home`}}}function It(e,t,n=8){let r=t.key.startsWith(`item:`)?t.key.split(`:`).slice(0,2).join(`:`)+`:`:null;return[t,...e.filter(e=>e.key!==t.key&&!(r&&e.key.startsWith(r)))].slice(0,n)}function Lt(){return(Lt=e((()=>{})))()}function Rt(e,t,n=100){if(Bt(Ht(e),t))return e;let r=[...e.list.slice(0,e.at+1),t].slice(-n);return{list:r,at:r.length-1}}function zt(e,t){if(Bt(Ht(e),t))return e;let n=[...e.list];return n[e.at]=t,{list:n,at:e.at}}var Bt,Vt,Ht,Ut,Wt,Gt,Kt;function qt(){return(qt=e((()=>{Bt=(e,t)=>!!e&&e.ctx===t.ctx&&e.tab===t.tab,Vt=e=>({list:[e],at:0}),Ht=e=>e.list[e.at],Ut=e=>e.at>0,Wt=e=>e.at<e.list.length-1,Gt=e=>Ut(e)?{...e,at:e.at-1}:e,Kt=e=>Wt(e)?{...e,at:e.at+1}:e})))()}function Jt(){let e=De(!0,b.openOrchestrator);return(0,U.jsx)(Fe,{session:e.session,onRetry:e.open,onExit:e.ended})}function Yt(e,t){(0,H.useEffect)(()=>{let n,r=p(e,()=>{clearTimeout(n),n=window.setTimeout(t,150)});return()=>{clearTimeout(n),r.then(e=>e())}},[e,t])}function Xt({name:e,on:t,onClick:n,icon:r,disabled:i}){return(0,U.jsx)(`button`,{className:`icon-toggle ${t?`on`:``}`,onClick:n,disabled:i,title:e,"aria-label":e,"aria-pressed":t,children:r})}function Zt(e,t){let[n,r]=(0,H.useState)(()=>{let n=localStorage.getItem(e);return n===null?t:n===`1`});return[n,()=>r(t=>(localStorage.setItem(e,t?`0`:`1`),!t))]}function Qt(e,t){try{return JSON.parse(localStorage.getItem(e)??`null`)??t}catch{return t}}function $t(e,t){return e===`settings`?{kind:`settings`}:e===`new-docket`?{kind:`new-docket`}:e.startsWith(`source:`)&&t?{kind:`source`,docket:t,name:e.slice(7)||null}:e.startsWith(`workspace:`)&&t?{kind:`workspace`,docket:t,name:e.slice(10)}:{kind:`home`}}function en(e){return e.kind===`settings`?`settings`:e.kind===`new-docket`?`new-docket`:e.kind===`source`?`source:${e.name??``}`:e.kind===`workspace`?`workspace:${e.name}`:`overview`}function tn(e){return e===`settings`?`Settings`:e===`new-docket`?`New docket`:e.startsWith(`source:`)?e.length>7?`Source · ${e.slice(7)}`:`New source`:e.startsWith(`workspace:`)?`Workspace · ${e.slice(10)}`:e}function nn(){try{return{...on,...JSON.parse(localStorage.getItem(`docket.layout`)??`{}`)}}catch{return on}}function rn(){let[e,t]=(0,H.useState)([]),[n,i]=(0,H.useState)(null),[a,o]=(0,H.useState)([]),[s,c]=(0,H.useState)(null),[l,u]=(0,H.useState)(null),[d,f]=(0,H.useState)([]),[ee,te]=(0,H.useState)(()=>Qt(`docket.views`,{})),[m,h]=(0,H.useState)({state:`none`}),[re,g]=(0,H.useState)(Ve),[_,v]=(0,H.useState)(!0),[y,ie]=(0,H.useState)(null),ae=y??[],[x,oe]=(0,H.useState)(()=>localStorage.getItem(`docket.docket`)??``),se=e=>{localStorage.setItem(`docket.docket`,e),oe(e)},ce=e.some(e=>!e.docket),le=[...ae].sort((e,t)=>e.name.localeCompare(t.name))[0]?.name??``,ue=x===`\0none`&&ce?be:y?ae.length?ae.some(e=>e.name===x)?x:le:``:x===`\0none`?``:x,S=ue===``||ue===`\0none`?null:ue,[pe,me]=(0,H.useState)(()=>Qt(`docket.docketTabs`,{})),[he,_e]=(0,H.useState)(()=>Qt(`docket.active`,{})),[C,ve]=(0,H.useState)(()=>{let e=an(localStorage.getItem(`docket.docket`)??``);return Vt({ctx:e,tab:Qt(`docket.active`,{})[e]??`overview`})});(0,H.useEffect)(()=>localStorage.setItem(`docket.docketTabs`,JSON.stringify(pe)),[pe]),(0,H.useEffect)(()=>localStorage.setItem(`docket.active`,JSON.stringify(he)),[he]),(0,H.useEffect)(()=>localStorage.setItem(`docket.views`,JSON.stringify(ee)),[ee]);let w=Ht(C),T=w.ctx.startsWith(`item:`),E=an(ue),we=pe[E]??[],Te=T?{kind:`item`}:$t(w.tab,S),De=xe(Te.kind===`settings`),[ke,Ne]=Zt(`docket.queue`,!0),[Pe,Fe]=Zt(`docket.filters`,!0),[Ie,ze]=Zt(`docket.chat`,!0),[Be,He]=Zt(`docket.shell`,!0),[Ue,We]=(0,H.useState)([]),[D,Ge]=(0,H.useState)(nn),Ke=e=>t=>Ge(n=>({...n,[e]:t})),qe=()=>Ge(e=>(localStorage.setItem(`docket.layout`,JSON.stringify(e)),e)),Je=e=>{e.ctx.startsWith(`item:`)&&i(e.ctx.slice(5)),e.ctx.startsWith(`docket:`)&&(se(e.ctx.slice(7)),e.tab!==`overview`&&!e.tab.startsWith(`/`)&&me(t=>{let n=t[e.ctx]??[];return n.includes(e.tab)?t:{...t,[e.ctx]:[...n,e.tab]}})),_e(t=>t[e.ctx]===e.tab?t:{...t,[e.ctx]:e.tab})},O=(e,t=!1)=>{Je(e),ve(n=>t?zt(n,e):Rt(n,e))},Ye=e=>{let t=e(C);t!==C&&(Je(Ht(t)),ve(t))},Xe=()=>Ye(Gt),Ze=()=>Ye(Kt),Qe=e=>O({ctx:`item:${e}`,tab:he[`item:${e}`]??`item`}),k=e=>{let t=an(e);O({ctx:t,tab:he[t]??`overview`})},A=e=>{if(e.kind===`item`)return n?Qe(n):void 0;let t=e.kind===`source`||e.kind===`workspace`?an(e.docket):E;O({ctx:t,tab:en(e)})},j=(e,t=E)=>{me(n=>({...n,[t]:(n[t]??[]).filter(t=>t!==e)})),!T&&w.ctx===t&&w.tab===e&&O({ctx:t,tab:`overview`})},$e=e=>{e.kind===`source`&&e.name&&w.tab===`source:`&&j(`source:`,an(e.docket)),A(e)};(0,H.useEffect)(()=>{if(T||w.ctx===E)return;let e={ctx:E,tab:he[E]??`overview`},t=w.ctx;Je(e),ve(n=>Ht(n).ctx===t?zt(n,e):n)});let et={goBack:Xe,goForward:Ze},M=(0,H.useRef)(et);M.current=et,(0,H.useEffect)(()=>{let e=e=>{if(!(!(e.metaKey||e.ctrlKey)||e.altKey||e.shiftKey)){if(e.key===`[`)M.current.goBack();else if(e.key===`]`)M.current.goForward();else return;e.preventDefault()}};return window.addEventListener(`keydown`,e),()=>window.removeEventListener(`keydown`,e)},[]);let N=e.find(e=>e.slug===n)??null,[tt,nt]=Zt(`docket.files`,!1),rt=(0,H.useRef)(null),P=(0,H.useCallback)(()=>{b.listItems().then(t)},[]),F=(0,H.useCallback)(()=>{n&&(b.readDocs(n).then(o),b.readSelection(n).then(c),b.readFlow(n).then(u))},[n]);(0,H.useEffect)(P,[P]),(0,H.useEffect)(()=>{o([]),u(null)},[n]),(0,H.useEffect)(()=>{b.agentStatuses().then(e=>f(e??[]));let e=p(`agent-status`,e=>f(e.payload));return()=>void e.then(e=>e())},[]),(0,H.useEffect)(F,[F]),Yt(`items-changed`,P),Yt(`items-changed`,F);let it=(0,H.useCallback)(()=>{b.listDockets().then(ie)},[]);(0,H.useEffect)(it,[it]),Yt(`dockets-changed`,it);let at=T?N?.docket?.name??null:S,ot=T?n:null;(0,H.useEffect)(()=>{b.setFocus(at,ot).catch(()=>{})},[at,ot]);let st=T?n:null;(0,H.useEffect)(()=>{g(st?{kind:`worker`,slug:st}:Ve),v(!0)},[st]),(0,H.useEffect)(()=>{if(h({state:`none`}),!n)return;let e=!0;return b.sessionAlive(n).then(t=>e&&t&&h({state:`live`,n:Date.now()})),()=>{e=!1}},[n]),(0,H.useEffect)(()=>{n&&m.state===`none`&&d.some(e=>e.slug===n&&!e.task&&e.status!==`unknown`)&&h({state:`live`,n:Date.now()})},[n,d,m]);let ct=()=>{n&&(h({state:`opening`}),b.openItem(n).then(()=>h({state:`live`,n:Date.now()})).catch(e=>h({state:`error`,msg:String(e)})))},lt=async()=>{if(!N)return;let e=N.docket,t=`End this item's Claude session?

`+(e?.dirs.length?`This deletes the item's working folders:\n${e.dirs.join(`
`)}\n\nUncommitted changes there will be lost. Commits stay on their branch.\n\n`:``)+(e?`The item stays in docket ${e.name} with its notes. Starting a session again prepares it fresh.`:`Its notes are kept.`);if(!await ne(t,e?.dirs.length?`End and delete`:`End session`))return;let n=N.slug;try{let t=await b.closeItem(n);if(t.length&&e){if(await ne(`Claude has stopped, but the item's working folders couldn't be deleted:\n\n${t.join(`
`)}\n\nYou can fix this (e.g. enable the plugin in Settings) and End session again.

Or end anyway and leave the folders on disk?`,`End anyway`)){let t=await b.closeItem(n,!0);h(t.length?{state:`error`,msg:`Ended. These were left on disk: ${e.dirs.join(`, `)}`}:{state:`none`})}else h({state:`error`,msg:`Cleanup failed: ${t.join(`; `)}`})}else h({state:`none`})}catch(e){h({state:`error`,msg:String(e)})}P(),F()},ut=async()=>{if(!N)return;let e=`Start this item over?

This ends its worker and agents, and deletes:
- the worker tasks and what each agent reported
- the item doc (its History keeps every version)
- the item's notes
- comments and replies on the doc

`+(N.docket?.dirs.length?`It also deletes the item's working folders:\n${N.docket.dirs.join(`
`)}\n\n`:``)+`The item and its source text stay. Start then plans it afresh.`;if(await ne(e,`Start over`)){try{let e=await b.startOver(N.slug);h(e.length?{state:`error`,msg:`Started over, but cleanup failed: ${e.join(`; `)}`}:{state:`none`})}catch(e){h({state:`error`,msg:String(e)})}P(),F()}},dt=e=>{n&&b.saveSelection(n,e).then(()=>c(e))},ft=e=>{let t=m,n=d.some(t=>t.slug===e.slug&&!t.task);return t.state===`live`?(0,U.jsx)(Ee,{spec:{kind:`chat`,slug:e.slug},onExit:()=>h({state:`ended`})},`chat-${e.slug}-${t.n}`):(0,U.jsxs)(`div`,{className:`chat-empty`,children:[t.state===`opening`&&(0,U.jsx)(`p`,{children:`Starting the item's worker…`}),t.state===`error`&&(0,U.jsx)(`p`,{className:`error`,children:t.msg}),t.state===`ended`&&(0,U.jsx)(`p`,{children:`The view detached or the item's worker ended.`}),t.state===`none`&&(0,U.jsx)(`p`,{children:`The item's worker plans the work and runs agents to do it, and keeps the item doc. Press Start to send it its first prompt, or open it here and talk to it. Docket, above, goes back to the orchestrator.`}),t.state!==`opening`&&(0,U.jsx)(`div`,{className:`start-row`,children:(0,U.jsx)(`button`,{className:`primary`,onClick:ct,children:t.state===`ended`||n?`Reopen session`:`Open session`})}),e.docket?(0,U.jsxs)(`p`,{className:`hint`,children:[`Runs in docket `,(0,U.jsx)(`strong`,{children:e.docket.name}),` · `,(0,U.jsx)(`code`,{children:e.docket.cwd}),e.docket.dirs.length===0&&` · its workspaces prepare what it needs (e.g. a worktree) when the session starts`,e.docket.dirs.length>0&&(0,U.jsxs)(U.Fragment,{children:[` `,`with access to`,` `,e.docket.dirs.map((e,t)=>(0,U.jsxs)(`span`,{children:[t?`, `:``,(0,U.jsx)(`code`,{children:e})]},e))]})]}):(0,U.jsx)(`p`,{className:`hint`,children:`Runs in the item's own folder: it is in no docket (its source is gone).`})]})},pt=e=>{g(e),Ie||ze()},mt=T?N:null,I=Le(re,mt),L=(0,U.jsxs)(`div`,{className:`chat-head`,children:[(0,U.jsx)(`nav`,{className:`crumbs`,"aria-label":`Claude sessions`,children:Re(I,mt).map((e,t)=>(0,U.jsxs)(H.Fragment,{children:[t>0&&(0,U.jsx)(`span`,{className:`crumb-sep`,children:`›`}),(0,U.jsx)(`button`,{className:`link crumb ${e.current?`on`:``}`,"aria-current":e.current?`page`:void 0,"aria-label":e.aria,title:e.title,onClick:()=>g(e.target),children:e.label})]},t))}),I.kind===`worker`&&N&&(0,U.jsxs)(U.Fragment,{children:[N.sourceState===`closed`&&(0,U.jsx)(`span`,{className:`badge warn`,children:`closed at source`}),(m.state===`live`||N.session||!!N.docket?.dirs.length)&&m.state!==`opening`&&(0,U.jsx)(`button`,{className:`end-session`,onClick:lt,title:`End the item's worker and delete its working folders`,children:`End session`}),m.state!==`opening`&&(l?.started||l?.doc!=null||m.state===`live`||!!N.session)&&(0,U.jsx)(`button`,{className:`end-session`,onClick:ut,title:`End the worker and forget its tasks, doc, notes and comments, to plan the item afresh`,children:`Start over`})]}),I.kind===`task`&&(0,U.jsx)(`button`,{className:`link watch-toggle`,"aria-pressed":_,onClick:()=>v(e=>!e),title:_?`Type into the session, to answer a dialog`:`Watch the session read-only: no typing, no resizing it`,children:_?`Type`:`Watch`}),(0,U.jsx)(`button`,{className:`link hide-chat`,onClick:ze,title:`Hide the Claude panel`,"aria-label":`Hide the Claude panel`,children:`«`})]}),ht=N&&(0,U.jsxs)(U.Fragment,{children:[s&&(0,U.jsxs)(`div`,{className:`chip`,title:s.text,children:[(0,U.jsxs)(`span`,{children:[`Highlight`,s.heading?` · ${s.heading}`:s.doc.startsWith(`/`)?` · ${s.doc.split(`/`).pop()}`:``,`: “`,s.text.slice(0,80),s.text.length>80?`…`:``,`” — goes with your next message to the item's worker`]}),(0,U.jsx)(`button`,{onClick:()=>b.clearSelection(N.slug).then(()=>c(null)),"aria-label":`Clear highlight`,children:`×`})]}),(0,U.jsx)(`div`,{className:`chat-pane`,children:ft(N)})]}),gt=Te.kind===`settings`,vt=T&&!!N,R=Ft(Te,N,S);Be&&Ue[0]?.key!==R.key&&We(It(Ue,R));let z=tt&&(vt||!T),yt=Be,bt=[];Ie&&bt.push([`chat`,`${D.chat}px`]),bt.push([`viewer`,`minmax(0, 1fr)`]),z&&bt.push([`files`,`${D.files}px`]);let B=e=>`"${bt.map(([t])=>t===`viewer`?e:t).join(` `)}"`,xt={gridTemplateColumns:bt.map(([,e])=>e).join(` `),gridTemplateRows:yt?`minmax(0, 1fr) ${D.shell}px`:`minmax(0, 1fr)`,gridTemplateAreas:yt?`${B(`viewer`)} ${B(`shell`)}`:B(`viewer`)},Dt=Math.max(240,Math.round(window.innerWidth*.6)),kt=T?N?.title??``:S??(ue===`\0none`?`No docket`:`All dockets`),V={canBack:Ut(C),canForward:Wt(C),back:Xe,forward:Ze},At=[{id:`overview`,label:S?`Overview`:`All dockets`,render:()=>(0,U.jsx)(`div`,{className:`page-area`,children:S?(0,U.jsx)(Se,{name:S,items:e,onOpen:A,onGone:()=>k(``)},S):(0,U.jsx)(Ot,{items:e,onDocket:k,onOpen:A})})},...we.map(e=>({id:e,label:tn(e),closable:!0,render:()=>{let t=$t(e,S);return(0,U.jsx)(`div`,{className:`page-area`,children:t.kind===`settings`?(0,U.jsx)(Ae,{session:De}):t.kind===`new-docket`?(0,U.jsx)(Oe,{onCreated:async t=>{ie(await b.listDockets()),j(e),k(t)},onCancel:()=>j(e)}):t.kind===`source`?(0,U.jsx)(Me,{docket:t.docket,name:t.name,onOpen:$e,onDocket:k,onGone:()=>j(e)}):t.kind===`workspace`?(0,U.jsx)(Ce,{docket:t.docket,name:t.name,onDocket:k,onGone:()=>j(e)}):null})}}))],Mt=e.filter(e=>e.status===`triage`).length,Nt=e.filter(e=>r(e.status)).length;return(0,U.jsxs)(`div`,{className:`app`,style:{gridTemplateColumns:ke?`${D.queue}px minmax(0, 1fr)`:`0 minmax(0, 1fr)`},children:[(0,U.jsxs)(`div`,{className:`docket-panel`,hidden:!ke,children:[(0,U.jsxs)(`div`,{className:`bar top`,children:[(0,U.jsx)(`strong`,{children:`Docket`}),(0,U.jsxs)(`div`,{className:`bar-actions`,children:[(0,U.jsx)(Xt,{name:`Filters`,on:Pe,onClick:Fe,icon:(0,U.jsx)(Et,{})}),(0,U.jsx)(`button`,{className:`link new-docket`,"aria-label":`New docket`,title:`New docket`,onClick:()=>A({kind:`new-docket`}),children:`+`})]})]}),(0,U.jsx)(ye,{items:e,dockets:ae,docket:ue,showFilters:Pe,onDocket:k,home:!T,selected:T?n:null,onSelect:Qe}),(0,U.jsx)(`div`,{className:`bar bottom`,children:(0,U.jsxs)(`span`,{className:`muted`,children:[Mt,` to triage · `,Nt,` active`]})})]}),ke&&(0,U.jsx)(jt,{area:`docket`,edge:`right`,label:`Resize queue`,size:D.queue,min:200,max:Dt,onResize:Ke(`queue`),onDone:qe}),(0,U.jsxs)(`div`,{className:`main-panel`,children:[(0,U.jsxs)(`div`,{className:`bar top`,children:[(0,U.jsx)(`span`,{className:`bar-title`,title:kt,children:kt}),(0,U.jsx)(`div`,{className:`bar-actions`,children:(0,U.jsx)(`button`,{className:gt?`on`:``,onClick:()=>A({kind:`settings`}),children:`⚙ Settings`})})]}),!gt&&(0,U.jsx)(je,{onOpen:()=>A({kind:`settings`})}),(0,U.jsxs)(`main`,{className:`work`,style:xt,children:[T?N?(0,U.jsx)(de,{ctx:w.ctx,fixed:[{id:`item`,label:`Item`,render:()=>(0,U.jsx)(_t,{item:N,flow:l,doc:a.find(e=>e.name===`item.md`)??null,view:ee[N.slug],onView:e=>te(t=>({...t,[N.slug]:e})),states:d,shown:I,onShow:pt,onSelect:dt,onChanged:F})},...a.filter(e=>e.name!==`item.md`).map(e=>({id:e.name,label:e.name,render:()=>(0,U.jsx)(ge,{doc:e,onSelect:dt})}))],defaultTab:`item`,active:w.tab,onActivate:(e,t)=>O({ctx:w.ctx,tab:e},t),loadRoots:()=>b.itemRoots(N.slug),rootsKey:JSON.stringify(N.docket),guardDataDir:!0,bound:!!N.docket,showFiles:tt,nav:V,onSelect:dt},N.slug):(0,U.jsx)(`div`,{className:`placeholder`,children:`This item is no longer in the queue. Use ‹ to go back.`}):(0,U.jsx)(de,{ctx:E,fixed:At,defaultTab:`overview`,active:w.ctx===E?w.tab:`overview`,onActivate:(e,t)=>O({ctx:E,tab:e},t),onCloseFixed:e=>j(e),loadRoots:()=>y?b.docketRoots(S).then(e=>(rt.current=e[0]?.path??null,e)):Promise.resolve([]),rootsKey:`${E}:${!!y}`,showInTree:e=>!!rt.current&&fe(rt.current,e,S?`docket`:`all`),guardDataDir:!1,bound:!0,showFiles:tt,nav:V,onSelect:()=>{}},E),Ue.map(e=>(0,U.jsx)(`section`,{className:`shell`,"data-shell":e.key,hidden:!Be||e.key!==R.key,children:(0,U.jsx)(Ee,{spec:e.spec})},e.key)),z&&(0,U.jsx)(jt,{area:`files`,edge:`left`,label:`Resize files`,size:D.files,min:140,max:Dt,onResize:Ke(`files`),onDone:qe}),yt&&(0,U.jsx)(jt,{area:`shell`,edge:`top`,label:`Resize terminal`,size:D.shell,min:80,max:Math.max(120,window.innerHeight-240),onResize:Ke(`shell`),onDone:qe}),Ie&&(0,U.jsx)(jt,{area:`chat`,edge:`right`,label:`Resize Claude panel`,size:D.chat,min:280,max:Dt,onResize:Ke(`chat`),onDone:qe}),Ie&&(0,U.jsxs)(`section`,{className:`chat`,children:[L,(0,U.jsx)(`div`,{className:`chat-pane`,hidden:I.kind!==`orchestrator`,children:(0,U.jsx)(Jt,{})}),I.kind===`worker`&&ht,I.kind===`task`&&(0,U.jsx)(`div`,{className:`chat-pane`,children:(0,U.jsx)(Ee,{spec:{kind:`agent`,agent:I.agent},watch:_,onExit:()=>g({kind:`worker`,slug:I.slug})},`${I.agent}-${_}`)})]})]}),(0,U.jsxs)(`div`,{className:`bar bottom`,children:[(0,U.jsxs)(`div`,{className:`bar-actions`,children:[(0,U.jsx)(Xt,{name:`Docket`,on:ke,onClick:Ne,icon:(0,U.jsx)(St,{})}),(0,U.jsx)(Xt,{name:`Claude`,on:Ie,onClick:ze,icon:(0,U.jsx)(Ct,{})})]}),(0,U.jsxs)(`div`,{className:`bar-actions`,children:[(0,U.jsx)(Xt,{name:`Files`,on:z,onClick:nt,disabled:T&&!N,icon:(0,U.jsx)(wt,{})}),(0,U.jsx)(Xt,{name:`Terminal`,on:Be,onClick:He,icon:(0,U.jsx)(Tt,{})})]})]})]})]})}var H,U,an,on;function sn(){return(sn=e((()=>{H=h(),t(),i(),He(),E(),me(),bt(),Te(),ke(),we(),Dt(),Ie(),Ne(),Pe(),At(),Pt(),Lt(),f(),he(),qt(),U=C(),an=e=>`docket:${e}`,on={queue:300,files:240,chat:520,shell:220},rn.__docgenInfo={description:``,methods:[],displayName:`App`}})))()}async function W(){await q(()=>G(re(window.__shots)).toBe(!0),{timeout:15e3})}var G,K,q,J,cn,Y,ln,X,Z,un,dn,fn,pn,mn,hn,gn,Q,_n,vn,yn,bn,xn,Sn,Cn,wn,Tn,En,Dn,On,$,kn,An,jn,Mn;function Nn(){return(Nn=e((()=>{sn(),ie(),ee(),t(),{expect:G,userEvent:K,waitFor:q,within:J}=__STORYBOOK_MODULE_TEST__,cn={title:`Screens/App`,component:rn,parameters:{docs:{description:{component:`The whole app against the fake backend: what you see in Docket, with scripted Claude sessions.`}}}},Y=e=>({demo:e}),ln=()=>void te(`items-changed`),X={"docket.docket":`web-app`},Z=`~/.docket/sessions/orchestrator`,un=`web-app-00000000019c`,dn={parameters:Y({storage:X,transcripts:{"agent:dk-orchestrator":[y(Z),s()]}})},fn=e=>{let t=c(e,`Bump vite`),n=c(e,`Dark mode`),r=c(e,`README`);return{"agent:dk-orchestrator":[y(Z),u(`Triage the new PRs, and close the README issue: Maria fixed it in #405.`),m(`docket - get_focus`),g(`docket: "web-app", item: null`),m(`docket - list_items`,`docket: "web-app", status: "triage"`),g(`2 items: #409 Dark mode for the settings pages, #405 Bump vite`),m(`docket - tag_item`,`docket: "web-app", slug: "${t}", tags: {"area": "deps"}`,e=>{d(e,t,{area:`deps`}),x(e,t,`todo`),ln()}),g(`Tagged #405 area=deps; status todo`),m(`docket - tag_item`,`docket: "web-app", slug: "${n}", tags: {"area": "ui", "review": "me"}`,e=>{d(e,n,{area:`ui`,review:`me`}),x(e,n,`todo`),ln()}),g(`Tagged #409 area=ui, review=me; status todo`),m(`docket - set_item_status`,`docket: "web-app", slug: "${r}", status: "done"`,e=>{x(e,r,`done`),ln()}),g(`#377 is done`),v(`Triage is clear: #405 (deps) and #409 (ui, your review) are in Todo, and the README issue is done.`),s()]}},pn={parameters:Y({storage:X,transcripts:{"agent:dk-orchestrator":[y(Z),u(`Triage the new PRs, and close the README issue: Maria fixed it in #405.`),s()]}}),play:async()=>W()},mn={parameters:Y({storage:X,transcripts:fn}),play:async({canvasElement:e})=>{await W();let t=J(e);await q(()=>G(t.queryByText(`README: local setup is out of date`)).toBeNull())}},hn={parameters:Y({storage:X,transcripts:{"agent:dk-orchestrator":[y(Z),u(`We don't review design-system PRs here any more. Remove that source.`),m(`docket - list_sources`,`docket: "web-app"`),g(`web-app (github, every 5m)
design-reviews (github, paused)`),_(`docket - delete_source`,`docket: "web-app", name: "design-reviews"`)]}}),play:async()=>W()},gn={parameters:Y({storage:{...X,"docket.files":`1`,"docket.views":JSON.stringify({[un]:`session`})},transcripts:e=>{let t=c(e,`Checkout`);return{"agent:dk-orchestrator":[y(Z),s()],[`chat:${t}`]:[y(`~/.docket/dockets/web-app/web-app/worktrees/${t}`),u(`Review this PR. Anything missing before it merges?`),m(`Read`,`src/cart.ts`),g(`Read 4 lines`),v(`The restore logic looks right. One gap: nothing tests the expired-token path, which is the bug this PR fixes.`),m(`docket - tag_item`,`tags: {"needs": "test"}`,e=>{d(e,t,{needs:`test`}),ln()}),g(`Tagged this item needs=test`),v("I tagged the item `needs=test`. Want me to write the test in the worktree?"),s()],[`shell:${t}`]:[l(`web-app/worktrees/${t.slice(-6)}`,`git log --oneline -3`,`a1f3c9e Restore the cart after re-login
7be21d0 Save the cart per user
5c0d4aa Merge main`),l(`web-app/worktrees/${t.slice(-6)}`)]}}}),play:async({canvasElement:e})=>{let t=J(e);await K.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await q(()=>G(e.querySelector(`section.chat .term:not(.watch)`)).not.toBeNull()),G(await t.findByRole(`button`,{name:/Worker/})).toBeTruthy(),await W(),await t.findByText(`needs=test`)}},Q={parameters:Y({storage:{...X,"docket.views":JSON.stringify({[un]:`session`})},state:e=>{let t=c(e,`Checkout`);e.agents.push({agent:`dk-${t}-plan`,slug:t,task:`plan`,status:`blocked`})},grids:e=>({[`agent:dk-${c(e,`Checkout`)}-plan`]:{cols:200,rows:120}}),transcripts:e=>{let t=c(e,`Checkout`);return{"agent:dk-orchestrator":[y(Z),s()],[`agent:dk-${t}-plan`]:[y(`~/.docket/dockets/web-app/web-app/worktrees/${t}`),m(`Read`,`src/cart.ts`),g(Array.from({length:90},(e,t)=>`${String(t+1).padStart(3)}  // cart.ts line ${t+1}`).join(`
`)),v(`Look for existing PRs on the issue`),_(`Bash`,`gh api repos/acme/web-app/issues/412/timeline`)]}}}),play:async({canvasElement:e})=>{let t=J(e);await K.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await K.click(await t.findByRole(`button`,{name:/plan/})),await t.findByRole(`button`,{name:`plan`}),await W();let n=()=>e.querySelector(`section.chat .term.watch`);await q(()=>G(n().scrollTop).toBeGreaterThan(0))}},_n={parameters:Q.parameters,play:async({canvasElement:e})=>{let t=J(e);await K.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await K.click(await t.findByRole(`button`,{name:/plan/})),await K.click(await t.findByRole(`button`,{name:`Type`})),await t.findByRole(`button`,{name:`Watch`}),await q(()=>G(e.querySelector(`section.chat .term:not(.watch)`)).not.toBeNull()),await W()}},vn={parameters:Y({storage:{...X,"docket.views":JSON.stringify({[un]:`doc`})},transcripts:e=>{let t=c(e,`Checkout`);return{"agent:dk-orchestrator":[y(Z),u(`Where is this one at? Ask it to add a test for the expired-token path.`),m(`docket - get_focus`),g(`docket: "web-app", item: "${t}" (Checkout: keep the cart when the session expires, in progress)`),m(`docket - message_item`,`docket: "web-app", slug: "${t}", text: "Add a test for the expired-token path."`),g(`sent: "${t}"`),v(`It's in progress: the fix is in and the item doc has the plan. I asked its worker to add the expired-token test; pick the item in the breadcrumb to follow it.`),s()]}}}),play:async({canvasElement:e})=>{let t=J(e);await K.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await K.click(await t.findByRole(`button`,{name:`Docket chat`})),await W()}},yn={parameters:Y({storage:{...X,"docket.views":JSON.stringify({"web-app-000000000199":`session`})}}),play:async({canvasElement:e})=>{let t=J(e);await K.click(await t.findByText(`Dark mode for the settings pages`)),await t.findByRole(`button`,{name:`Open session`}),await t.findByRole(`button`,{name:`Open the worker in the Claude panel`}),await t.findByRole(`button`,{name:`Start`})}},bn={parameters:Y({storage:X,transcripts:{"agent:dk-orchestrator":[y(Z),s()]}}),play:async({canvasElement:e})=>{let t=J(e);await K.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await q(()=>G(t.queryByRole(`button`,{name:`Start`})).toBeNull()),await K.click(await t.findByRole(`button`,{name:`End session`})),await t.findByRole(`button`,{name:`Start`})}},xn={parameters:Y({storage:X,transcripts:{"agent:dk-orchestrator":[y(Z),s()]}}),play:async({canvasElement:e})=>{let t=J(e);await K.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Checkout keeps the cart across expired sessions`),await K.click(await t.findByRole(`button`,{name:`Start over`})),await t.findByRole(`button`,{name:`Start`}),await q(()=>G(t.queryByText(`Checkout keeps the cart across expired sessions`)).toBeNull()),G(t.queryByRole(`button`,{name:`Start over`})).toBeNull()}},Sn={parameters:Y({storage:X}),play:async({canvasElement:e})=>{let t=J(e);await K.click(await t.findByText(`Dark mode for the settings pages`)),await t.findByRole(`button`,{name:`Start`})}},Cn={parameters:Y({storage:{"docket.docket":`api`}}),play:async({canvasElement:e})=>{let t=J(e);await K.click(await t.findByText(`Rate-limit the public search endpoint`)),await t.findByText(`Plan: rate-limit the public search endpoint`),await t.findByRole(`button`,{name:`Edit`})}},wn={parameters:Y({storage:X}),play:async({canvasElement:e})=>{let t=J(e);await K.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Checkout keeps the cart across expired sessions`)}},Tn={parameters:Y({storage:{...X,"docket.views":JSON.stringify({[un]:`history`})}}),play:async({canvasElement:e})=>{let t=J(e);await K.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await K.click(await t.findByText(`Wrote the plan`)),await t.findByRole(`button`,{name:`Restore this version`})}},En={parameters:Y({storage:X}),play:async({canvasElement:e})=>{let t=J(e);await K.click(await t.findByText(`Checkout: keep the cart when the session expires`));let n=(await t.findByText(/I've gone with 7 days/)).closest(`.thread`);await K.click(J(n).getByRole(`button`,{name:`Reply`})),await K.type(J(n).getByPlaceholderText(`Reply…`),`14 days: people come back after a fortnight.`),await K.click(J(n).getByRole(`button`,{name:`Add`})),await t.findByRole(`button`,{name:`Submit (2)`})}},Dn={parameters:Y({storage:{...X,"docket.files":`1`},transcripts:{"agent:dk-orchestrator":[y(Z),s()]}}),play:async({canvasElement:e})=>{let t=J(e);await K.click(await t.findByText(`agents`)),await K.click(await t.findByText(`plan`)),await K.click(await t.findByText(`AGENTS.md`));let n=e=>t.findByText((t,n)=>!!n?.classList.contains(`cm-line`)&&e.test(n.textContent??``));await n(/^description: Researches the item and writes the plan/),await n(/^disallowedTools: Edit, Write, NotebookEdit$/),await t.findByText(`settings.json`)}},On={parameters:Y({storage:X,state:e=>{Object.assign(e.tools.find(e=>e.name===`hc`),{path:null,version:null,problem:`Not found on PATH`})},transcripts:{"agent:dk-orchestrator":[y(Z),s()]}}),play:async({canvasElement:e})=>{await J(e).findByRole(`alert`),await W()}},$={parameters:Y({storage:X,transcripts:{"agent:dk-orchestrator":[y(Z),u(`Write a source plugin for Linear issues assigned to me.`),m(`docket - ask_settings_session`,`text: "Write a source plugin for Linear issues assigned to me."`),g(`sent: "dk-settings"`),v(`The Settings session is writing it; follow along on the Settings page, then review and enable it there.`),s()],"agent:dk-settings":[y(`~/.docket`),u(`Write a source plugin for Linear issues assigned to me.`),m(`Write`,`source-plugins/linear/plugin.py`),g(`Wrote 64 lines`),v("The Linear plugin is ready to review in Settings. It needs `LINEAR_API_KEY`."),s()]}}),play:async({canvasElement:e})=>{await K.click(await J(e).findByText(`⚙ Settings`)),await W()}},kn={parameters:Y({storage:{...X,"docket.docketTabs":JSON.stringify({"docket:web-app":[`source:web-app`]}),"docket.active":JSON.stringify({"docket:web-app":`source:web-app`})}})},An={parameters:Y({storage:{...X,"docket.docketTabs":JSON.stringify({"docket:web-app":[`workspace:design-system`]}),"docket.active":JSON.stringify({"docket:web-app":`workspace:design-system`})}})},jn={parameters:Y({state:e=>{e.items=[],e.dockets=[],e.sources=[]},transcripts:{"agent:dk-orchestrator":[y(Z),u(`Make a docket for the web app.`),m(`docket - create_docket`,`name: "web-app"`,e=>{e.dockets.push({name:`web-app`,plugins:[]}),te(`dockets-changed`)}),g(`Made docket "web-app"`),v("Docket `web-app` is ready. Want me to add a source, such as the repo's GitHub PRs?"),s()]}}),play:async()=>W()},Mn=[`DocketOverview`,`OrchestratorTriageBefore`,`OrchestratorTriageAfter`,`DeleteSourceApproval`,`ItemSession`,`ItemSessionTask`,`ItemSessionTaskType`,`OrchestratorOnItem`,`ItemNoSession`,`ItemEndSession`,`ItemStartOver`,`ItemNotStarted`,`ItemDocPlanning`,`ItemDoc`,`ItemDocHistory`,`ItemFlowThreads`,`DocketAgents`,`SetupNeeded`,`Settings`,`SourcePage`,`WorkspaceError`,`Empty`],dn.parameters={...dn.parameters,docs:{...dn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), prompt()]
    }
  })
}`,...dn.parameters?.docs?.source},description:{story:`A docket with nothing playing yet: the orchestrator, the app-wide chat, has just started.`,...dn.parameters?.docs?.description}}},pn.parameters={...pn.parameters,docs:{...pn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("Triage the new PRs, and close the README issue: Maria fixed it in #405."), prompt()]
    }
  }),
  play: async () => transcriptsDone()
}`,...pn.parameters?.docs?.source},description:{story:`Before: the orchestrator is asked to triage the docket shown.`,...pn.parameters?.docs?.description}}},mn.parameters={...mn.parameters,docs:{...mn.parameters?.docs,source:{originalSource:`{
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
}`,...mn.parameters?.docs?.source},description:{story:`After: it asked what's shown, tagged the PRs and closed the issue through Docket's MCP server; the
queue followed.`,...mn.parameters?.docs?.description}}},hn.parameters={...hn.parameters,docs:{...hn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("We don't review design-system PRs here any more. Remove that source."), toolCall("docket - list_sources", 'docket: "web-app"'), result("web-app (github, every 5m)\\ndesign-reviews (github, paused)"), approval("docket - delete_source", 'docket: "web-app", name: "design-reviews"')]
    }
  }),
  play: async () => transcriptsDone()
}`,...hn.parameters?.docs?.source},description:{story:"The orchestrator asks before removing a source (`delete_source` needs approval).",...hn.parameters?.docs?.description}}},gn.parameters={...gn.parameters,docs:{...gn.parameters?.docs,source:{originalSource:`{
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
}`,...gn.parameters?.docs?.source},description:{story:`Selecting an item shows its worker in the Claude panel, a chat about the item (here tagging its
own item); the breadcrumb goes back to Docket. The Session view lists the item's sessions.`,...gn.parameters?.docs?.description}}},Q.parameters={...Q.parameters,docs:{...Q.parameters?.docs,source:{originalSource:`{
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
}`,...Q.parameters?.docs?.source},description:{story:`A session the worker runs, under it in the Session view, waiting on a permission dialog. Picked,
the panel shows it read-only (Docket › item › plan). Its grid is much taller than the panel (a
big terminal drove it last); the view follows Claude's cursor, so the question shows.`,...Q.parameters?.docs?.description}}},_n.parameters={..._n.parameters,docs:{..._n.parameters?.docs,source:{originalSource:`{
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
}`,..._n.parameters?.docs?.source},description:{story:`The same session typed into, to answer its dialog: Type swaps herdr-core's read-only observer
for the terminal. Watch switches back.`,..._n.parameters?.docs?.description}}},vn.parameters={...vn.parameters,docs:{...vn.parameters?.docs,source:{originalSource:`{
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
}`,...vn.parameters?.docs?.source},description:{story:`On an item, Docket in the breadcrumb goes back to the orchestrator, which knows which item "this"
is and passes the item's worker a message.`,...vn.parameters?.docs?.description}}},yn.parameters={...yn.parameters,docs:{...yn.parameters?.docs,source:{originalSource:`{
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
      name: "Start"
    });
  }
}`,...yn.parameters?.docs?.source},description:{story:`An item not started yet, on its Session view: no sessions yet. Start in the tab, or open the
worker in the panel first.`,...yn.parameters?.docs?.description}}},bn.parameters={...bn.parameters,docs:{...bn.parameters?.docs,source:{originalSource:`{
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
      name: "Start"
    })).toBeNull());
    await userEvent.click(await c.findByRole("button", {
      name: "End session"
    }));
    await c.findByRole("button", {
      name: "Start"
    });
  }
}`,...bn.parameters?.docs?.source},description:{story:`Ending a started item's worker goes back to the start: Start shows again, to send a new worker
its opening prompt.`,...bn.parameters?.docs?.description}}},xn.parameters={...xn.parameters,docs:{...xn.parameters?.docs,source:{originalSource:`{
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
      name: "Start"
    });
    await waitFor(() => expect(c.queryByText("Checkout keeps the cart across expired sessions")).toBeNull());
    expect(c.queryByRole("button", {
      name: "Start over"
    })).toBeNull();
  }
}`,...xn.parameters?.docs?.source},description:{story:`Start over: the worker's doc, notes and threads go after the confirm, and Start comes back.`,...xn.parameters?.docs?.description}}},Sn.parameters={...Sn.parameters,docs:{...Sn.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Dark mode for the settings pages"));
    await c.findByRole("button", {
      name: "Start"
    });
  }
}`,...Sn.parameters?.docs?.source},description:{story:`The item tab before any work: the PR, with Start, and the Doc and History views.`,...Sn.parameters?.docs?.description}}},Cn.parameters={...Cn.parameters,docs:{...Cn.parameters?.docs,source:{originalSource:`{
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
}`,...Cn.parameters?.docs?.source},description:{story:`Planning: the item doc with the plan draft, Claude's new line marked, Edit, and a thread on it.`,...Cn.parameters?.docs?.description}}},wn.parameters={...wn.parameters,docs:{...wn.parameters?.docs,source:{originalSource:`{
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
}`,...wn.parameters?.docs?.source},description:{story:`Building: the item doc, with what was built so far new since you looked, and a question waiting.`,...wn.parameters?.docs?.description}}},Tn.parameters={...Tn.parameters,docs:{...Tn.parameters?.docs,source:{originalSource:`{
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
}`,...Tn.parameters?.docs?.source},description:{story:`The item doc's history: every version with who made it; an older one shown against the current doc,
ready to restore as a new version.`,...Tn.parameters?.docs?.description}}},En.parameters={...En.parameters,docs:{...En.parameters?.docs,source:{originalSource:`{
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
}`,...En.parameters?.docs?.source},description:{story:`Threads beside the item doc in every state; replying to Claude's question queues it until Submit.`,...En.parameters?.docs?.description}}},Dn.parameters={...Dn.parameters,docs:{...Dn.parameters?.docs,source:{originalSource:`{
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
}`,...Dn.parameters?.docs?.source},description:{story:`A docket's agents, open from its file tree to edit: Claude Code subagent files, with Claude settings beside them.`,...Dn.parameters?.docs?.description}}},On.parameters={...On.parameters,docs:{...On.parameters?.docs,source:{originalSource:`{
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
}`,...On.parameters?.docs?.source},description:{story:`hc (herdr-core) isn't installed: a banner says sessions can't start and links to Settings.`,...On.parameters?.docs?.description}}},$.parameters={...$.parameters,docs:{...$.parameters?.docs,source:{originalSource:`{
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
}`,...$.parameters?.docs?.source},description:{story:`Settings: you ask the orchestrator for a plugin, it passes the request to the plugin-writing
session, and the Settings page shows that session read-only.`,...$.parameters?.docs?.description}}},kn.parameters={...kn.parameters,docs:{...kn.parameters?.docs,source:{originalSource:`{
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
}`,...kn.parameters?.docs?.source},description:{story:`A source's page, with its sync status.`,...kn.parameters?.docs?.description}}},An.parameters={...An.parameters,docs:{...An.parameters?.docs,source:{originalSource:`{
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
}`,...An.parameters?.docs?.source},description:{story:`A workspace that failed to set up, with its error and Retry.`,...An.parameters?.docs?.description}}},jn.parameters={...jn.parameters,docs:{...jn.parameters?.docs,source:{originalSource:`{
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
}`,...jn.parameters?.docs?.source},description:{story:`No dockets yet: the first-run state. The orchestrator is already there to make the first one.`,...jn.parameters?.docs?.description}}}})))()}Nn();export{hn as DeleteSourceApproval,Dn as DocketAgents,dn as DocketOverview,jn as Empty,wn as ItemDoc,Tn as ItemDocHistory,Cn as ItemDocPlanning,bn as ItemEndSession,En as ItemFlowThreads,yn as ItemNoSession,Sn as ItemNotStarted,gn as ItemSession,Q as ItemSessionTask,_n as ItemSessionTaskType,xn as ItemStartOver,vn as OrchestratorOnItem,mn as OrchestratorTriageAfter,pn as OrchestratorTriageBefore,$ as Settings,On as SetupNeeded,kn as SourcePage,An as WorkspaceError,Mn as __namedExportsOrder,cn as default};