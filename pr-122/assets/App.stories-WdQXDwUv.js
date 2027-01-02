import{n as e}from"./rolldown-runtime-Dxh6kD9_.js";import{$ as t,A as n,B as r,C as i,D as a,E as o,F as s,G as c,H as l,I as u,J as d,K as f,L as p,O as m,P as h,Q as g,R as _,Rt as v,S as ee,T as te,V as ne,W as y,X as re,Y as b,Z as ie,_ as ae,a as x,at as oe,b as se,c as ce,d as S,f as le,g as ue,h as de,i as fe,it as pe,j as me,k as he,l as C,m as ge,n as _e,nt as ve,o as w,ot as ye,p as T,q as be,r as E,rt as xe,s as Se,tt as D,u as O,v as Ce,w as we,x as Te,y as Ee,z as De}from"./iframe-nQb_EofP.js";import{a as Oe,c as ke,d as Ae,f as je,i as Me,l as Ne,m as Pe,n as Fe,o as Ie,p as k,r as Le,s as Re,u as ze}from"./Viewer-GUFVbVdV.js";import{t as A}from"./jsx-runtime-DclU3Yl9.js";import{_ as Be,a as Ve,c as He,d as Ue,f as We,g as Ge,h as Ke,i as qe,l as Je,m as Ye,n as Xe,o as Ze,p as Qe,r as $e,s as et,t as tt,u as nt}from"./Queue-DXEm8MsP.js";import{_ as rt,a as it,c as at,d as ot,f as j,g as st,h as ct,i as lt,l as ut,m as dt,n as ft,o as pt,p as mt,r as ht,s as gt,t as _t,u as vt,v as yt,y as bt}from"./Settings-DaIO2jym.js";function xt(e){let[t,...n]=e.split(`:`),r=n.join(`:`);if(t===`item`)return{page:{kind:`item`},slug:r,docket:null};if(t===`docket`)return{page:{kind:`home`},slug:null,docket:r||null};if(t===`source`){let[e,...t]=n;return{page:{kind:`source`,docket:e,name:t.join(`:`)||null},slug:null,docket:e}}return t===`workspace`?{page:{kind:`workspace`,name:n[n.length-1]},slug:null,docket:null}:e===`settings`?{page:{kind:`settings`},slug:null,docket:null}:e===`new-docket`?{page:{kind:`new-docket`},slug:null,docket:null}:{page:{kind:`home`},slug:null,docket:null}}function St(e,t=null){return e.kind===`settings`?kt:e.kind===`new-docket`?At:e.kind===`source`?`source:${e.docket}:${e.name??``}`:e.kind===`workspace`?`workspace:${e.name}`:Ot(t??``)}function Ct(e,t,n,r={dockets:[],sources:[],workspaces:[]}){let{page:i,slug:a,docket:o}=xt(e);return a===null?i.kind===`settings`?`Settings`:i.kind===`new-docket`?`New docket`:i.kind===`source`?i.name?`Source · ${_(r.sources,i.docket,i.name)}`:`New source`:i.kind===`workspace`?`Workspace · ${ne(r.workspaces,i.name)}`:o===n?`No docket`:o?u(r.dockets,o):`All dockets`:t.find(e=>e.slug===a)?.title??a}function wt(e,t){return e.includes(t)?e:[...e,t]}function Tt(e,t){let n=e.indexOf(t),r=e.filter(e=>e!==t);return{open:r,next:r[Math.min(Math.max(n,0),r.length-1)]??``}}function Et(e){let t=e.tags.url??``,n=``;try{n=t?new URL(t).hostname:``}catch{n=``}return`${/(^|\.)github\.com$/.test(n)?`GH`:/(^|\.)gitlab\.com$/.test(n)?`GL`:/(^|\.)linear\.app$/.test(n)?`LIN`:/atlassian\.net$/.test(n)?`JIRA`:e.source.slice(0,2).toUpperCase()}:${e.id.match(/#\d+$/)?.[0]??e.id}`}var Dt,Ot,kt,At;function jt(){return(jt=e((()=>{p(),Dt=e=>`item:${e}`,Ot=e=>`docket:${e}`,kt=`settings`,At=`new-docket`})))()}function Mt(e,t){let n=e===``?[]:e.split(`
`),r=t.split(`
`),i=0;for(;i<n.length&&i<r.length&&n[i]===r[i];)i++;let a=n.length,o=r.length;for(;a>i&&o>i&&n[a-1]===r[o-1];)a--,o--;let s=new Set,c=a-i,l=o-i;if(l===0)return s;if(c===0||c*l>Nt){for(let e=i;e<o;e++)s.add(e);return s}let u=Array.from({length:c+1},()=>new Uint32Array(l+1));for(let e=c-1;e>=0;e--)for(let t=l-1;t>=0;t--)u[e][t]=n[i+e]===r[i+t]?u[e+1][t+1]+1:Math.max(u[e+1][t],u[e][t+1]);let d=0,f=0;for(;f<l;)d<c&&n[i+d]===r[i+f]?(d++,f++):d<c&&u[d+1][f]>=u[d][f+1]?d++:(s.add(i+f),f++);return s}var Nt;function Pt(){return(Pt=e((()=>{Nt=4e6})))()}function Ft(e){let{slug:r,flow:i}=e,a=i.brief??``,o=(0,It.useRef)(null),[s,c]=(0,It.useState)(null),[l,u]=(0,It.useState)(!1),[d,f]=(0,It.useState)(null),p=(0,It.useMemo)(()=>Ae(a),[a]),m=(0,It.useMemo)(()=>i.briefSubmitted===null?new Set:Mt(i.briefSubmitted,a),[i.briefSubmitted,a]);(0,It.useLayoutEffect)(()=>{if(o.current)for(let e of Array.from(o.current.querySelectorAll(`[data-line]`))){let t=Number(e.dataset.line),n=Number(e.dataset.lineEnd),r=!1;for(let e=t;e<n;e++)m.has(e)&&(r=!0);e.classList.toggle(`changed`,r)}},[p,m,s===null]);let h=async t=>{u(!0),f(null);try{await t(),c(null),e.onChanged()}catch(e){f(String(e))}finally{u(!1)}},g=()=>s===null?Promise.resolve():h(()=>t.saveBrief(r,s)),_=()=>h(()=>t.submitBrief(r,s??a).then(()=>e.onSubmitted?.())),v=n(i,`brief`),ee=Ce(i),te=s===null?ae(i)||!ee:s!==i.briefSubmitted,ne=v?`Claude planned from this brief. It's read-only now: Start over to change it.`:ee?ae(i)?`Changed since you submitted it.`:`Submitted to Claude.`:`Not submitted: Claude starts planning when you submit the brief.`,y=s===null?null:{path:`brief.md`,label:`brief.md`,content:s,saved:a,readOnly:!1,diskChanged:null,problem:null};return(0,M.jsxs)(`div`,{className:`doc-pane brief-pane`,children:[(0,M.jsxs)(`div`,{className:`doc-tools`,children:[(0,M.jsx)(`span`,{className:`muted`,children:ne}),d&&(0,M.jsx)(`span`,{className:`error`,children:d}),v?null:s===null?(0,M.jsx)(`button`,{onClick:()=>c(a),title:`Edit the brief's Markdown; saving makes a new version`,children:`Edit`}):(0,M.jsxs)(M.Fragment,{children:[(0,M.jsx)(`button`,{onClick:g,disabled:l||s===a,children:`Save`}),(0,M.jsx)(`button`,{onClick:()=>c(null),disabled:l,children:`Cancel`})]}),!v&&(0,M.jsx)(`button`,{className:`primary`,onClick:_,disabled:l||!te||!(s??a).trim(),title:ee?`Send Claude what changed in the brief since you last submitted it`:`Start the item's Claude session with this brief: it plans the work in plan mode for you to approve`,children:l?`Submitting…`:`Submit brief`})]}),y?(0,M.jsx)(Me,{tab:y,onEdit:c,onSave:g,onReload:()=>{},onKeep:()=>{},onSelect:()=>{}}):(0,M.jsx)(`div`,{className:`doc`,ref:o,dangerouslySetInnerHTML:{__html:p},onClick:e=>{let t=e.target.closest(`a`);if(!t)return;e.preventDefault();let n=t.getAttribute(`href`);n&&/^(https?:|mailto:)/i.test(n)&&k(n)}})]})}var It,M;function Lt(){return(Lt=e((()=>{je(),It=v(),ze(),Pt(),Te(),D(),Oe(),M=A(),Ft.__docgenInfo={description:``,methods:[],displayName:`BriefPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},flow:{required:!0,tsType:{name:`Flow`},description:``},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`The brief was saved or submitted: read the flow again.`},onSubmitted:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`The brief was submitted: Claude plans next.`}}}})))()}function N(e){for(let t of Array.from(e.querySelectorAll(Vt))){let e=t.parentNode;for(;t.firstChild;)e.insertBefore(t.firstChild,t);e.removeChild(t),e.normalize()}}function Rt(e){let t=[],n=``,r=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);for(let e=r.nextNode();e;e=r.nextNode()){let r=e,i=[],a=r.data;for(let e=0;e<a.length;e++)/\s/.test(a[e])||(i.push(e),n+=a[e]);t.push({node:r,chars:i})}return{nodes:t,flat:n}}function zt(e,t,n,r){let i=r.replace(/\s+/g,``);for(let t of Array.from(e.querySelectorAll(`h1,h2,h3,h4,h5,h6`))){if((t.textContent??``).replace(/\s+/g,``)!==i)continue;let e=0;for(let{node:r,chars:i}of n){if(t.contains(r))return e;e+=i.length}}return t.indexOf(i)}function Bt(e,t){N(e);let n=new Set;for(let r of t){let{nodes:t,flat:i}=Rt(e),a=r.quote.replace(/\s+/g,``);if(!a){n.add(r.id);continue}let o=r.heading?Math.max(0,zt(e,i,t,r.heading)):0,s=i.indexOf(a,o);if(s<0&&(s=i.indexOf(a)),s<0){n.add(r.id);continue}let c=s+a.length,l=[],u=0;for(let{node:e,chars:n}of t){let t=Math.max(s,u),r=Math.min(c,u+n.length);t<r&&l.push({node:e,start:n[t-u],stop:n[r-u-1]+1}),u+=n.length}for(let{node:e,start:t,stop:n}of l.reverse()){let i=document.createRange();i.setStart(e,t),i.setEnd(e,n);let a=document.createElement(`mark`);a.className=`anchor`,a.dataset.thread=r.id,i.surroundContents(a)}}return n}var Vt;function Ht(){return(Ht=e((()=>{Vt=`mark.anchor`})))()}function Ut(e){let{slug:n,threads:r}=e,[i,a]=(0,Kt.useState)(null),o=async e=>{try{return a(null),await e(),!0}catch(e){return a(String(e)),!1}},s=r.filter(e=>!e.resolved),c=r.filter(e=>e.resolved),l=e=>e.messages[e.messages.length-1],u=s.filter(e=>l(e)?.author===`you`&&l(e)?.state!==`queued`),d=u.some(e=>l(e)?.state===`submitted`),f=`item's session`;return(0,P.jsxs)(`aside`,{className:`threads`,"aria-label":`Comments`,children:[e.queued>0&&!e.readOnly&&(0,P.jsxs)(`div`,{className:`submit-bar`,children:[(0,P.jsxs)(`span`,{children:[e.queued,` unsent `,e.queued===1?`comment`:`comments`]}),(0,P.jsx)(`span`,{className:`muted`,children:e.sentBy})]}),u.length>0&&(0,P.jsxs)(`div`,{className:`awaiting`,role:`status`,children:[(0,P.jsx)(`span`,{className:`dot busy pulse`}),(0,P.jsx)(`span`,{children:d?`Sending ${u.length===1?`your comment`:`${u.length} comments`} to the ${f}…`:`The ${f} has ${u.length===1?`your comment`:`${u.length} comments`}; waiting for ${u.length===1?`its reply`:`replies`}.`})]}),i&&(0,P.jsx)(`div`,{className:`error`,children:i}),e.draft&&(0,P.jsx)(Gt,{quote:e.draft.quote,placeholder:`Comment on this passage…`,onCancel:e.onDraftDone,onSend:async r=>{await o(()=>t.addComment(n,{doc:e.doc??`doc.md`,quote:e.draft.quote,heading:e.draft.heading,body:r}))&&e.onDraftDone()}}),!r.length&&!e.draft&&(0,P.jsx)(`p`,{className:`muted threads-empty`,children:e.readOnly?`No comments.`:`Select text in the doc to comment on it.`}),[...s,...c].map(t=>(0,P.jsx)(Wt,{thread:t,missing:e.missing.has(t.id),active:e.active===t.id,onActive:()=>e.onActive(t.id),onDeactivate:()=>e.active===t.id&&e.onActive(null),run:o,slug:n,readOnly:e.readOnly},t.id))]})}function Wt(e){let{thread:n,slug:r,run:i}=e,[a,o]=(0,Kt.useState)(!1),[s,c]=(0,Kt.useState)(!n.resolved),{onDeactivate:l}=e;(0,Kt.useEffect)(()=>{c(!n.resolved),n.resolved&&l()},[n.resolved]);let u=(0,Kt.useRef)(null);(0,Kt.useEffect)(()=>{e.active&&u.current?.scrollIntoView?.({block:`nearest`})},[e.active]);let d=n.messages[n.messages.length-1],f=n.kind===`question`?`Accept pick`:d?.author===`claude`?`Accept`:`Resolve`;return n.resolved&&!s?(0,P.jsx)(`div`,{className:`thread resolved`,ref:u,children:(0,P.jsxs)(`button`,{className:`link`,title:`Show the thread and its passage`,onClick:()=>{c(!0),e.onActive()},children:[`✓ Resolved: “`,n.quote.slice(0,60),n.quote.length>60?`…`:``,`”`]})}):(0,P.jsxs)(`div`,{className:`thread ${e.active?`active`:``} ${n.kind}`,ref:u,onClick:e.onActive,"data-thread":n.id,children:[(0,P.jsxs)(`div`,{className:`thread-quote`,children:[n.kind===`question`&&(0,P.jsx)(`span`,{className:`badge warn`,children:`Question`}),e.missing&&(0,P.jsx)(`span`,{className:`badge`,title:`The text this thread was on has been rewritten`,children:`text changed`}),(0,P.jsx)(`blockquote`,{children:n.quote})]}),n.pick&&(0,P.jsxs)(`div`,{className:`pick`,children:[(0,P.jsx)(`strong`,{children:`Claude would pick:`}),` `,n.pick]}),n.messages.map(e=>(0,P.jsxs)(`div`,{className:`msg ${e.author} ${e.state}`,children:[(0,P.jsx)(`span`,{className:`who`,children:e.author===`you`?`You`:`Claude`}),(0,P.jsx)(`span`,{className:`body`,children:e.body}),e.state===`queued`&&(0,P.jsxs)(`span`,{className:`draft-tag`,children:[`unsent`,(0,P.jsx)(`button`,{className:`link`,onClick:()=>i(()=>t.discardComment(r,e.id)),"aria-label":`Discard`,children:`×`})]}),e.state===`submitted`&&(0,P.jsx)(`span`,{className:`draft-tag`,children:`sending…`}),e.state===`delivered`&&e.author===`you`&&e===d&&!n.resolved&&(0,P.jsx)(`span`,{className:`draft-tag`,children:`delivered · waiting for Claude`})]},e.id)),n.readonly||e.readOnly?(0,P.jsx)(`p`,{className:`muted small`,children:e.readOnly?`Read-only.`:`Read-only: this thread was on the plan when it locked.`}):a?(0,P.jsx)(Gt,{placeholder:n.resolved?`Reply to reopen…`:`Reply…`,onCancel:()=>o(!1),onSend:async e=>{await i(()=>t.replyComment(r,n.id,e))&&o(!1)}}):(0,P.jsxs)(`div`,{className:`thread-actions`,children:[xe(n)&&(0,P.jsx)(`button`,{onClick:()=>i(()=>t.resolveThread(r,n.id)),title:n.kind===`question`?`Go with Claude's pick`:`Close this thread`,children:f}),(0,P.jsx)(`button`,{onClick:()=>o(!0),children:n.resolved?`Reopen`:`Reply`}),n.resolved&&(0,P.jsx)(`button`,{className:`link`,onClick:e=>{e.stopPropagation(),c(!1),l()},children:`Collapse`})]})]})}function Gt(e){let[t,n]=(0,Kt.useState)(``);return(0,P.jsxs)(`div`,{className:`composer`,onClick:e=>e.stopPropagation(),children:[e.quote&&(0,P.jsx)(`blockquote`,{children:e.quote}),(0,P.jsx)(`textarea`,{autoFocus:!0,value:t,placeholder:e.placeholder,onChange:e=>n(e.target.value),onKeyDown:n=>{n.key===`Enter`&&(n.metaKey||n.ctrlKey)&&t.trim()&&e.onSend(t.trim()),n.key===`Escape`&&e.onCancel()}}),(0,P.jsxs)(`div`,{className:`composer-actions`,children:[(0,P.jsx)(`span`,{className:`muted small`,children:`Queued until you submit`}),(0,P.jsx)(`button`,{onClick:e.onCancel,children:`Cancel`}),(0,P.jsx)(`button`,{className:`primary`,disabled:!t.trim(),onClick:()=>e.onSend(t.trim()),children:`Add`})]})]})}var Kt,P;function qt(){return(qt=e((()=>{Kt=v(),D(),P=A(),Ut.__docgenInfo={description:`A doc's comment threads (the item doc's or the plan's), beside it. Your comments and replies queue, and the step's
decision button sends them (No, keep planning or No, keep building: one way to send), so there's no Submit here.
Claude always replies; only you resolve, and accepting Claude's answer or pick is the same, and tells the session.`,methods:[],displayName:`Threads`,props:{slug:{required:!0,tsType:{name:`string`},description:``},doc:{required:!1,tsType:{name:`union`,raw:`typeof ITEM_DOC | typeof PLAN_DOC`,elements:[{name:`ITEM_DOC`},{name:`PLAN_DOC`}]},description:`The doc new threads go on.`},threads:{required:!0,tsType:{name:`Array`,elements:[{name:`Thread`}],raw:`Thread[]`},description:``},missing:{required:!0,tsType:{name:`Set`,elements:[{name:`string`}],raw:`Set<string>`},description:`Threads whose quoted text is no longer in the doc.`},queued:{required:!0,tsType:{name:`number`},description:`Your unsent messages.`},sentBy:{required:!0,tsType:{name:`string`},description:`What sends your unsent messages, e.g. "No, keep building sends them".`},readOnly:{required:!1,tsType:{name:`string`},description:`Why the doc's threads can't take replies any more (a step you've passed).`},draft:{required:!0,tsType:{name:`union`,raw:`Draft | null`,elements:[{name:`Draft`},{name:`null`}]},description:``},onDraftDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},active:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:``},onActive:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(id: string | null) => void`,signature:{arguments:[{type:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},name:`id`}],return:{name:`void`}}},description:``}}}})))()}function Jt(e){let{slug:n,text:r}=e,i=e.doc??`doc.md`,a=(0,F.useRef)(null),[o,s]=(0,F.useState)(null),[c,l]=(0,F.useState)(null),u=(0,F.useMemo)(()=>Ae(r??``),[r]),[d,f]=(0,F.useState)(e.seen),p=(0,F.useMemo)(()=>d===null||r===null?new Set:Mt(d,r),[d,r]),m=e.authors.includes(`you`)&&e.authors.includes(`claude`),[h,g]=(0,F.useState)(null),[_,v]=(0,F.useState)(null),[ee,te]=(0,F.useState)(new Set),ne=e.threads.filter(e=>!e.resolved||e.id===_),y=JSON.stringify(ne.map(e=>[e.id,e.quote,e.heading]));(0,F.useLayoutEffect)(()=>{if(!a.current)return;Yt(a.current,p,m?e.authors:[]);let t=Bt(a.current,ne);for(let e of Array.from(a.current.querySelectorAll(`mark.anchor`)))e.classList.toggle(`active`,e.dataset.thread===_);te(e=>[...e].sort().join()===[...t].sort().join()?e:t)},[u,y,_,o===null,p,m,e.authors.join()]),(0,F.useEffect)(()=>{r!==null&&t.markSeen(n,i).catch(()=>{})},[n,i,r]),(0,F.useEffect)(()=>()=>void t.markSeen(n,i).catch(()=>{}),[n,i]);let re=async()=>{if(o!==null)try{await t.saveDoc(n,o,i),s(null),l(null)}catch(e){l(String(e))}},b=o===null?null:{path:i,label:i,content:o,saved:r??``,readOnly:!1,diskChanged:null,problem:null};return(0,I.jsxs)(`div`,{className:`doc-pane with-threads`,children:[(0,I.jsxs)(`div`,{className:`doc-main ${e.after?`scrolls`:``}`,children:[(0,I.jsxs)(`div`,{className:`doc-tools`,children:[p.size>0&&o===null&&(0,I.jsx)(`button`,{onClick:()=>f(r),title:`Clear the highlights on what changed since you last looked`,children:`Mark read`}),c&&(0,I.jsx)(`span`,{className:`error`,children:c}),e.readOnly&&(0,I.jsx)(`span`,{className:`muted`,children:e.readOnly}),o===null&&!e.readOnly&&(0,I.jsx)(`button`,{onClick:()=>s(r??``),title:`Edit the doc's Markdown; saving makes a new version`,children:r===null?`Write it`:`Edit`}),o!==null&&(0,I.jsxs)(I.Fragment,{children:[(0,I.jsx)(`button`,{className:`primary`,onClick:re,disabled:o===(r??``),children:`Save`}),(0,I.jsx)(`button`,{onClick:()=>s(null),children:`Cancel`})]})]}),b?(0,I.jsx)(Me,{tab:b,onEdit:s,onSave:re,onReload:()=>{},onKeep:()=>{},onSelect:()=>{}}):r===null?(0,I.jsx)(`div`,{className:`doc-empty muted`,children:e.empty}):(0,I.jsx)(`div`,{className:`doc`,ref:a,dangerouslySetInnerHTML:{__html:u},onClick:e=>{let t=e.target.closest(`mark.anchor`);t?.dataset.thread&&v(t.dataset.thread);let n=e.target.closest(`a`);if(n){e.preventDefault();let t=n.getAttribute(`href`);t&&/^(https?:|mailto:)/i.test(t)&&k(t)}},onMouseUp:()=>{if(e.readOnly)return;let t=a.current&&Ne(a.current,i);t&&g({quote:t.text,heading:t.heading??null})}}),o===null&&e.after]}),r!==null&&(0,I.jsx)(Ut,{slug:n,doc:i,threads:e.threads,missing:ee,queued:e.queued,sentBy:e.sentBy,readOnly:e.readOnly,draft:h,onDraftDone:()=>{g(null),window.getSelection()?.removeAllRanges()},active:_,onActive:v})]})}function Yt(e,t,n){for(let r of Array.from(e.querySelectorAll(`[data-line]`))){let e=Number(r.dataset.line),i=Number(r.dataset.lineEnd),a=Array.from(r.querySelectorAll(`[data-line]`)).map(e=>[Number(e.dataset.line),Number(e.dataset.lineEnd)]),o=!1,s=!1;for(let r=e;r<i;r++)a.some(([e,t])=>r>=e&&r<t)||(t.has(r)&&(o=!0),n[r]===`claude`&&(s=!0));r.classList.toggle(`changed`,o),r.classList.toggle(`by-claude`,s)}}var F,I;function Xt(){return(Xt=e((()=>{F=v(),je(),ze(),Pt(),ke(),D(),Ht(),qt(),Oe(),I=A(),Jt.__docgenInfo={description:`The item doc, or the plan (\`doc\`): rendered Markdown, with an Edit toggle (CodeMirror on the source, saved through Docket
as a version by you). Showing it marks it seen, and so does leaving it.

Blocks changed since you last looked are highlighted until you leave or press Mark read (the doc is
recorded as seen at once; the highlights keep the view you came in with). Where you've written some of
the doc too, Claude's blocks have a bar.`,methods:[],displayName:`DocPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},doc:{required:!1,tsType:{name:`union`,raw:`typeof ITEM_DOC | typeof PLAN_DOC`,elements:[{name:`ITEM_DOC`},{name:`PLAN_DOC`}]},description:`Which doc: the item doc (the default) or the plan.`},after:{required:!1,tsType:{name:`ReactNode`},description:`Shown under the doc, in the same scroll (the plan's worker tasks).`},text:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:``},empty:{required:!0,tsType:{name:`string`},description:`Shown while there's no doc yet.`},seen:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:`The text when you last looked (none: you haven't, so nothing is marked new).`},authors:{required:!0,tsType:{name:`Array`,elements:[{name:`union`,raw:`"you" | "claude"`,elements:[{name:`literal`,value:`"you"`},{name:`literal`,value:`"claude"`}]}],raw:`Author[]`},description:"Who wrote each line of `text`."},threads:{required:!0,tsType:{name:`Array`,elements:[{name:`Thread`}],raw:`Thread[]`},description:`The doc's threads.`},queued:{required:!0,tsType:{name:`number`},description:`Your unsent messages.`},sentBy:{required:!0,tsType:{name:`string`},description:"What sends them: the step's decision button (`Threads`)."},readOnly:{required:!1,tsType:{name:`string`},description:`Why the doc can't be changed any more (a step you've passed): no editing or new comments.`}}}})))()}function Zt(e){let[t,n]=(0,$t.useState)(!1),[r,i]=(0,$t.useState)(!1),[a,o]=(0,$t.useState)(null),s=async t=>{i(!0),o(null);try{await t.run(),n(!1),e.onDone()}catch(e){o(String(e))}finally{i(!1)}},[c]=e.choices,{keep:l}=e;return(0,L.jsxs)(`div`,{className:`split-button`,children:[a&&(0,L.jsx)(`span`,{className:`error`,children:a}),(0,L.jsx)(`button`,{className:`primary split-main`,onClick:()=>s(c),disabled:r,title:c.detail,children:r?`Sending…`:c.label}),(0,L.jsx)(`button`,{className:`primary split-arrow`,onClick:()=>n(e=>!e),disabled:r,"aria-label":e.more,"aria-expanded":t,children:`▾`}),t&&(0,L.jsxs)(`div`,{className:`split-menu`,role:`menu`,children:[e.choices.map(e=>(0,L.jsxs)(`button`,{role:`menuitem`,onClick:()=>s(e),disabled:r,children:[(0,L.jsx)(`span`,{className:`split-label`,children:e.label}),(0,L.jsx)(`span`,{className:`split-detail muted`,children:e.detail})]},e.label)),(0,L.jsxs)(`button`,{role:`menuitem`,onClick:()=>s(l),disabled:r||!l.enabled,children:[(0,L.jsx)(`span`,{className:`split-label`,children:l.label}),(0,L.jsx)(`span`,{className:`split-detail muted`,children:l.enabled?l.detail:l.why})]})]})]})}function Qt(e){return e===1?`your comment`:`your ${e} comments`}var $t,L;function en(){return(en=e((()=>{$t=v(),L=A(),Zt.__docgenInfo={description:``,methods:[],displayName:`DecisionButton`,props:{choices:{required:!0,tsType:{name:`Array`,elements:[{name:`Choice`}],raw:`Choice[]`},description:`The choices, the default first.`},keep:{required:!0,tsType:{name:`intersection`,raw:`Choice & { enabled: boolean; why: string }`,elements:[{name:`Choice`},{name:`signature`,type:`object`,raw:`{ enabled: boolean; why: string }`,signature:{properties:[{key:`enabled`,value:{name:`boolean`,required:!0}},{key:`why`,value:{name:`string`,required:!0}}]}}]},description:`"No, keep …": what to change goes with it. Off until there's something to send.`},more:{required:!0,tsType:{name:`string`},description:`The arrow's label, e.g. "Other ways to approve the plan".`},onDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`After any choice went through.`}}}})))()}function tn(e){let{slug:t,flow:r}=e,i=n(r,`plan`),a=!i&&Ce(r)&&e.status===`working`,o=de(r)&&!a,s=te(r),c=r.mode===null?a?`Claude is planning, in plan mode.`:o?`Claude's plan is waiting for you. Comment on it to refine it, or approve it.`:Ce(r)?`Claude is planning, in plan mode.`:`No plan yet: submit the brief first.`:an[r.mode]??`You approved the plan (${r.mode}).`;return(0,rn.jsxs)(`div`,{className:`plan-pane`,children:[(0,rn.jsxs)(`div`,{className:`plan-bar`,children:[(0,rn.jsxs)(`span`,{className:`muted`,children:[a&&(0,rn.jsx)(`span`,{className:`dot busy pulse`}),` `,c]}),o&&(0,rn.jsx)(nn,{slug:t,queued:s,onChanged:e.onChanged,onRestarted:e.onRestarted,onApproved:e.onApproved})]}),(0,rn.jsx)(Jt,{slug:t,doc:re,text:r.plan,readOnly:i?`Read-only: you approved it. Start over to plan again.`:void 0,empty:Ce(r)?`Claude presents the plan here once it has looked into the brief: the approach, the criteria and the decisions behind them. Select text to comment on it; Claude refines the plan with you.`:`The plan shows here once you submit the brief: Claude researches it in plan mode and presents how the work will be done, for you to refine and approve.`,seen:r.planSeen,authors:r.planAuthors,threads:se(r,re),queued:s,sentBy:o?`No, keep planning sends them`:`No, keep planning sends them once Claude stops`},t)]})}function nn(e){let n=n=>async()=>{await t.submitPlan(e.slug,n)&&e.onRestarted?.(),e.onApproved?.()};return(0,rn.jsx)(Zt,{choices:b.map(e=>({label:e.label,detail:e.detail,run:n(e.approval)})),keep:{label:`No, keep planning`,detail:`Sends ${Qt(e.queued)}; Claude revises the plan.`,why:`Comment on the plan first, to say what to change.`,enabled:e.queued>0,run:()=>t.keepPlanning(e.slug)},more:`Other ways to approve the plan`,onDone:e.onChanged})}var rn,an;function on(){return(on=e((()=>{D(),Xt(),en(),Te(),rn=A(),an={acceptEdits:`You approved the plan: Claude builds it and auto-accepts edits.`,default:`You approved the plan: Claude builds it and asks before each edit.`},tn.__docgenInfo={description:``,methods:[],displayName:`PlanPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},flow:{required:!0,tsType:{name:`Flow`},description:``},status:{required:!1,tsType:{name:`union`,raw:`AgentState["status"] | null`,elements:[{name:`AgentState["status"]`,raw:`AgentState["status"]`},{name:`null`}]},description:`The item's session's status: while Claude works, it's revising the plan.`},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},onRestarted:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},onApproved:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}},nn.__docgenInfo={description:`Approve: the main button is Claude's first choice, named; the arrow shows the others.`,methods:[],displayName:`ApproveButton`,props:{slug:{required:!0,tsType:{name:`string`},description:``},queued:{required:!0,tsType:{name:`number`},description:``},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},onRestarted:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},onApproved:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function sn(e){let{slug:n,flow:r,status:i}=e,a=r.mode!==null&&i===`working`,o=r.mode!==null&&i===`blocked`,s=a&&!r.accepted,c=ue(r,i),l=c||r.accepted&&r.mode!==null&&r.doc!==null&&!ge(i),u=te(r),f=[u>0&&Qt(u),r.docEdited&&`your edits to the doc`].filter(Boolean).join(` and `),p=o?r.accepted?`Claude is publishing the work, and waits on a dialog in its session: answer it in the Claude panel.`:`Claude is building the plan, and waits on a dialog in its session: answer it in the Claude panel. Review what it built once it stops.`:s?`Claude is building the plan. This doc says what it built, and why, as it goes.`:r.accepted?a?`You accepted the work. Claude is publishing it: by default, opening or updating its pull request.`:`You accepted the work as this doc says it is. Docket can't tell whether Claude published it: check the chat, and press Publish to have Claude try.`:c?`Claude has stopped: review what it built. Comment on the doc or edit it to say how the work should be, or accept it.`:r.mode===null?null:`Claude builds the plan here once it starts.`;return(0,cn.jsxs)(`div`,{className:`plan-pane`,children:[p&&(0,cn.jsxs)(`div`,{className:`plan-bar`,children:[(0,cn.jsxs)(`span`,{className:`muted`,children:[a&&(0,cn.jsx)(`span`,{className:`dot busy pulse`}),` `,p]}),l&&(0,cn.jsx)(Zt,{choices:[{label:r.accepted?`Publish`:`Accept`,detail:r.accepted?`Have Claude publish the work: push it, and open its pull request or update the one already open.`:`Accept the work as this doc says it is, and have Claude publish it: push it, and open or update its pull request.`,run:()=>t.acceptWork(n)}],keep:{label:`No, keep building`,detail:`Sends ${f}; Claude changes the code to match the doc.`,why:`Comment on the doc or edit it first, to say what to change.`,enabled:u>0||r.docEdited,run:()=>t.keepBuilding(n)},more:`Other ways to finish the review`,onDone:e.onChanged})]}),(0,cn.jsx)(Jt,{slug:n,text:r.doc,empty:Ce(r)?`Review: what Claude built, the decisions behind it and the evidence for each criterion, as it works.`:`Review: what Claude built and why, shared by you and Claude. Submit the brief to start, or write it yourself.`,seen:r.seen,authors:r.authors,threads:se(r,d),queued:u,sentBy:l?`No, keep building sends them`:`No, keep building sends them once Claude stops`},n)]})}var cn;function ln(){return(ln=e((()=>{D(),Xt(),en(),Te(),cn=A(),sn.__docgenInfo={description:``,methods:[],displayName:`ReviewPane`,props:{slug:{required:!0,tsType:{name:`string`},description:``},flow:{required:!0,tsType:{name:`Flow`},description:``},status:{required:!0,tsType:{name:`union`,raw:`AgentState["status"] | null`,elements:[{name:`AgentState["status"]`,raw:`AgentState["status"]`},{name:`null`}]},description:``},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function un(e,t=Date.now()/1e3){let n=Math.max(0,t-e);return n<60?`just now`:n<3600?`${Math.floor(n/60)}m ago`:n<86400?`${Math.floor(n/3600)}h ago`:new Date(e*1e3).toLocaleDateString()}function dn(e){let{slug:n}=e,r=e.doc??`doc.md`,[i,a]=(0,fn.useState)(null),[o,s]=(0,fn.useState)(null),[c,l]=(0,fn.useState)(null),[u,d]=(0,fn.useState)(null);(0,fn.useEffect)(()=>{let e=!0;return t.docHistory(n,r).then(t=>e&&a(t)).catch(t=>e&&d(String(t))),()=>{e=!1}},[n,r,e.current]),(0,fn.useEffect)(()=>{if(!o)return l(null);let e=!0;return t.docVersion(n,o,r).then(t=>e&&l(t)).catch(t=>e&&d(String(t))),()=>{e=!1}},[n,r,o]);let f=(0,fn.useMemo)(()=>Ae(c??``),[c]),p=(0,fn.useMemo)(()=>c===null||e.current===null?new Set:Mt(e.current,c),[c,e.current]),m=i?.[0]?.id,g=async i=>{if(await h(`Restore the version from ${un(i.at)} ("${i.summary}")? It becomes the doc's newest version; nothing is lost.`,`Restore`))try{await t.restoreDoc(n,i.id,r),e.onRestored()}catch(e){d(String(e))}},_=i?.find(e=>e.id===o);return(0,R.jsxs)(`div`,{className:`doc-pane history`,children:[(0,R.jsxs)(`aside`,{className:`versions`,"aria-label":`Versions`,children:[u&&(0,R.jsx)(`div`,{className:`error`,children:u}),i===null?(0,R.jsx)(`p`,{className:`muted`,children:`Loading…`}):i.length===0?(0,R.jsx)(`p`,{className:`muted`,children:`No versions yet. Every change, by you or Claude, becomes one.`}):(0,R.jsx)(`ol`,{children:i.map(e=>(0,R.jsx)(`li`,{children:(0,R.jsxs)(`button`,{className:`version ${o===e.id?`on`:``}`,"aria-current":o===e.id?`true`:void 0,onClick:()=>s(e.id),children:[(0,R.jsx)(`span`,{className:`who ${e.author}`,children:e.author===`you`?`You`:`Claude`}),(0,R.jsx)(`span`,{className:`summary`,children:e.summary}),(0,R.jsxs)(`span`,{className:`muted small`,children:[un(e.at),e.id===m&&` · current`]})]})},e.id))})]}),(0,R.jsxs)(`div`,{className:`doc-main`,children:[_&&(0,R.jsxs)(`div`,{className:`doc-tools`,children:[(0,R.jsx)(`span`,{className:`muted`,children:_.id===m?`The current version.`:`Highlighted: what differs from the current doc.`}),_.id!==m&&(0,R.jsx)(`button`,{className:`primary`,onClick:()=>g(_),children:`Restore this version`})]}),c===null?(0,R.jsx)(`div`,{className:`doc-empty muted`,children:`Pick a version to see it.`}):(0,R.jsx)(`div`,{className:`doc`,ref:e=>{if(e)for(let t of Array.from(e.querySelectorAll(`[data-line]`))){let e=Number(t.dataset.line),n=Number(t.dataset.lineEnd),r=!1;for(let t=e;t<n;t++)p.has(t)&&(r=!0);t.classList.toggle(`changed`,r)}},dangerouslySetInnerHTML:{__html:f}})]})]})}var fn,R;function pn(){return(pn=e((()=>{fn=v(),D(),ze(),Pt(),s(),R=A(),dn.__docgenInfo={description:`One doc's history: every version of the item doc, the plan or the brief, newest first, with who
made it. Picking one shows it, with what differs from the current text highlighted. Restoring it
adds it as a new version; nothing in the history is ever lost.`,methods:[],displayName:`History`,props:{slug:{required:!0,tsType:{name:`string`},description:``},doc:{required:!1,tsType:{name:`union`,raw:`typeof ITEM_DOC | typeof BRIEF_DOC | typeof PLAN_DOC`,elements:[{name:`ITEM_DOC`},{name:`BRIEF_DOC`},{name:`PLAN_DOC`}]},description:`Which doc (default the item doc).`},current:{required:!0,tsType:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}]},description:`Its current text, to compare with (and to reload the list when it changes).`},onRestored:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``}}}})))()}function mn(e){let{item:n,flow:r}=e,[s,c]=(0,vn.useState)(!1),[l,u]=(0,vn.useState)(null),[f,p]=(0,vn.useState)(!1),h=o(r,e.view),g=Ee(r),_=m(e.states,n),v=_n(r?r.doc:void 0)&&_===`working`,te=_n(r?r.plan:void 0)&&_===`working`,ne=async()=>{if(r?.brief){c(!0),u(null);try{await t.submitBrief(n.slug,r.brief),e.onChanged(),y(`plan`)}catch(e){u(String(e))}finally{c(!1)}}},y=t=>{p(!1),e.onView(t)},b=nt(e.states,n)[0],ie=Je(e.states,n),ae=Ve(n,r&&we(r),e.states);return(0,z.jsxs)(`div`,{className:`item-tab`,children:[(0,z.jsxs)(`header`,{className:`item-head`,children:[(0,z.jsx)(`span`,{className:`item-title`,title:n.title,children:n.title}),r&&(0,z.jsxs)(`span`,{className:`item-status ${ae??`none`}`,title:`What the item needs from you, from its docs and its sessions`,children:[ae&&(0,z.jsx)(`span`,{className:`dot ${Ze(ae)}`}),ae?qe[ae]:`Not started`]}),b&&(b.task||b.msg||b.kind)&&(0,z.jsxs)(`span`,{className:`item-reason`,title:`${Ke(b)}: ${Qe(b)}`,children:[b.task&&(0,z.jsxs)(`b`,{children:[b.task,`: `]}),Qe(b)]}),ie&&!Ye(e.shown,ie)&&(0,z.jsx)(`button`,{className:`item-chat primary`,onClick:()=>e.onShow(ie,{answer:!0}),title:ie.kind===`task`?`The ${ie.task} session is waiting on a dialog: show it in the Claude panel, to type into`:`The item's session is waiting on a dialog: show it in the Claude panel`,children:`Answer`})]}),(0,z.jsxs)(`nav`,{className:`tracker`,"aria-label":`Item progress`,children:[n.tags.url?(0,z.jsx)(`button`,{className:`link item-source`,onClick:()=>k(n.tags.url),title:`Open ${n.id} where it came from: ${n.tags.url}`,children:Et(n)}):(0,z.jsx)(`span`,{className:`item-source muted`,title:n.id,children:Et(n)}),(0,z.jsx)(`ol`,{children:T.map((e,t)=>{let n=r?me(r,e,_):{text:``,done:!1,busy:!1},a=he(r,e),o=e===`plan`?re:d,s=r&&!a&&e!==`brief`;return(0,z.jsxs)(`li`,{className:`track-step ${n.done?`done`:``} ${g===e?`current`:``} ${a?`locked`:``}`,children:[t>0&&(0,z.jsx)(`span`,{className:`track-line`,"aria-hidden":!0}),(0,z.jsxs)(`button`,{"aria-current":h===e?`page`:void 0,className:h===e?`on`:``,onClick:()=>y(e),disabled:a,title:a?`Review opens once you approve the plan, and Claude builds it`:void 0,children:[(0,z.jsx)(`span`,{className:`track-dot`,"aria-hidden":!0,children:n.done?`✓`:t+1}),(0,z.jsxs)(`span`,{className:`track-text`,children:[(0,z.jsxs)(`span`,{className:`track-label`,children:[le[e],(n.busy||s&&(e===`plan`?te:v))&&(0,z.jsx)(`span`,{className:`dot busy pulse`,"aria-label":`Claude is at work`}),s&&!!i(r,o)&&(0,z.jsxs)(`span`,{className:`count`,title:`Open threads`,children:[`💬`,i(r,o)]}),s&&!!ee(r,o)&&(0,z.jsxs)(`span`,{className:`count question`,title:`Questions from Claude`,children:[`?`,ee(r,o)]})]}),(0,z.jsx)(`span`,{className:`track-state`,children:n.text})]})]})]},e)})}),(0,z.jsxs)(`span`,{className:`step-action`,children:[r&&a(r)===`brief`&&r.briefSubmitted===null&&h!==`brief`&&(0,z.jsx)(`button`,{className:`primary`,onClick:ne,disabled:s||!r.brief?.trim(),title:`Start the item's Claude session with the brief: it plans the work in plan mode for you to approve.`,children:s?`Submitting…`:`Submit brief`}),(0,z.jsx)(`button`,{"aria-pressed":f,className:f?`on`:``,onClick:()=>p(e=>!e),title:`Every version of the ${le[h].toLowerCase()}, by you or Claude`,children:`History`})]})]}),l&&(0,z.jsx)(`div`,{className:`error item-error`,children:l}),(0,z.jsx)(`div`,{className:`step-body`,children:r&&(f?(0,z.jsx)(gn,{step:h,slug:n.slug,flow:r,onChanged:e.onChanged,onDone:()=>p(!1)}):(0,z.jsx)(hn,{step:h,item:n,flow:r,status:_,onChanged:e.onChanged,onRestarted:e.onRestarted,onAdvance:y}))})]})}function hn(e){let{step:t,item:n,flow:r,status:i,onChanged:a}=e;return t===`brief`?(0,z.jsx)(Ft,{slug:n.slug,flow:r,onChanged:a,onSubmitted:()=>e.onAdvance(`plan`)},n.slug):t===`plan`?(0,z.jsx)(tn,{slug:n.slug,flow:r,status:i,onChanged:a,onRestarted:e.onRestarted,onApproved:()=>e.onAdvance(`review`)},n.slug):(0,z.jsx)(sn,{slug:n.slug,flow:r,status:i,onChanged:a},n.slug)}function gn({step:e,slug:t,flow:n,onChanged:r,onDone:i}){let a=()=>{r(),i()};return e===`brief`?(0,z.jsx)(dn,{slug:t,doc:be,current:n.brief,onRestored:a},`${t}-brief`):e===`plan`?(0,z.jsx)(dn,{slug:t,doc:re,current:n.plan,onRestored:a},`${t}-plan`):(0,z.jsx)(dn,{slug:t,doc:d,current:n.doc,onRestored:a},`${t}-doc`)}function _n(e){let t=(0,vn.useRef)(null),[,n]=(0,vn.useState)(0),r=Date.now();!t.current||t.current.text===void 0?t.current={text:e,at:0}:t.current.text!==e&&(t.current={text:e,at:r});let i=r-t.current.at<yn;return(0,vn.useEffect)(()=>{if(!i)return;let e=window.setTimeout(()=>n(e=>e+1),yn);return()=>clearTimeout(e)}),i}var vn,z,yn;function bn(){return(bn=e((()=>{vn=v(),je(),jt(),D(),Lt(),on(),ln(),pn(),Te(),et(),We(),z=A(),yn=2e4,mn.__docgenInfo={description:`The item's pinned tab. Submitting the brief opens the item's session and starts its work the first
time. Only you switch the step.`,methods:[],displayName:`ItemTab`,props:{item:{required:!0,tsType:{name:`Item`},description:``},flow:{required:!0,tsType:{name:`union`,raw:`Flow | null`,elements:[{name:`Flow`},{name:`null`}]},description:``},view:{required:!0,tsType:{name:`union`,raw:`View | undefined`,elements:[{name:`union`,raw:`"brief" | "plan" | "review"`,elements:[{name:`literal`,value:`"brief"`},{name:`literal`,value:`"plan"`},{name:`literal`,value:`"review"`}]},{name:`undefined`}]},description:``},onView:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(v: View) => void`,signature:{arguments:[{type:{name:`union`,raw:`"brief" | "plan" | "review"`,elements:[{name:`literal`,value:`"brief"`},{name:`literal`,value:`"plan"`},{name:`literal`,value:`"review"`}]},name:`v`}],return:{name:`void`}}},description:``},states:{required:!0,tsType:{name:`Array`,elements:[{name:`AgentState`}],raw:`AgentState[]`},description:``},shown:{required:!0,tsType:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},description:`What the Claude panel shows (App owns it), and how to show another session there.`},onShow:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(t: PanelTarget, opts?: { answer?: boolean }) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},name:`t`},{type:{name:`signature`,type:`object`,raw:`{ answer?: boolean }`,signature:{properties:[{key:`answer`,value:{name:`boolean`,required:!1}}]}},name:`opts`}],return:{name:`void`}}},description:"`answer`: opened by Answer, to type into its dialog."},onChanged:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`A doc changed here (a save, submit or restore): read it again.`},onRestarted:{required:!1,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:`Approving the plan with clear context started a new session: attach the Claude panel to it.`}}}})))()}function xn({item:e,states:t,shown:n,onShow:r}){let i=Ge(t,e);if(!i)return(0,B.jsxs)(`div`,{className:`session-tree empty`,children:[(0,B.jsx)(`p`,{className:`muted`,children:`No Claude session is running for this item.`}),(0,B.jsx)(`button`,{onClick:()=>r({kind:`worker`,slug:e.slug}),children:`Open the session in the Claude panel`})]});let a=e=>{let t=Ye(e.target,n);return(0,B.jsxs)(`li`,{children:[(0,B.jsxs)(`button`,{className:`session-node ${t?`on`:``}`,"aria-current":t?`true`:void 0,onClick:()=>r(e.target),title:t?`Shown in the Claude panel`:`Show in the Claude panel`,children:[(0,B.jsx)(`span`,{className:`dot ${e.status===`working`?`busy pulse`:e.status===`blocked`?`err`:e.status===`unknown`?``:`ok`}`}),(0,B.jsx)(`span`,{className:`session-label`,children:e.label}),e.reason&&(0,B.jsx)(`span`,{className:`session-reason`,title:e.reason,children:e.reason}),(0,B.jsx)(`span`,{className:`session-status muted`,children:Tn[e.status]})]}),e.children.length>0&&(0,B.jsx)(`ul`,{children:e.children.map(a)})]},e.agent||e.label)};return(0,B.jsx)(`nav`,{className:`session-tree`,"aria-label":`The item's sessions`,children:(0,B.jsx)(`ul`,{children:a(i)})})}function Sn(e){return(e.status===`unknown`?0:1)+e.children.reduce((e,t)=>e+Sn(t),0)}function Cn(e){let[t,n]=(0,wn.useState)(!1),r=(0,wn.useRef)(null),i=Ge(e.states,e.item),a=i?Sn(i):0,o=i?[i,...i.children].some(e=>e.status===`blocked`):!1;return(0,wn.useEffect)(()=>{if(!t)return;let e=e=>{r.current&&!r.current.contains(e.target)&&n(!1)};return document.addEventListener(`mousedown`,e),()=>document.removeEventListener(`mousedown`,e)},[t]),(0,B.jsxs)(`div`,{className:`sessions-menu`,ref:r,children:[(0,B.jsxs)(`button`,{className:`link ${t?`on`:``}`,"aria-expanded":t,"aria-haspopup":`true`,onClick:()=>n(e=>!e),title:`The item's Claude sessions`,children:[o&&(0,B.jsx)(`span`,{className:`dot err`,"aria-label":`A session is waiting on you`}),`Sessions`,a?` (${a})`:``]}),t&&(0,B.jsx)(`div`,{className:`sessions-pop`,children:(0,B.jsx)(xn,{item:e.item,states:e.states,shown:e.shown,onShow:t=>{e.onShow(t),n(!1)}})})]})}var wn,B,Tn;function En(){return(En=e((()=>{wn=v(),We(),B=A(),Tn={working:`working`,blocked:`waiting on you`,idle:`idle`,done:`idle`,unknown:`not running`},xn.__docgenInfo={description:``,methods:[],displayName:`SessionTree`,props:{item:{required:!0,tsType:{name:`Item`},description:``},states:{required:!0,tsType:{name:`Array`,elements:[{name:`AgentState`}],raw:`AgentState[]`},description:``},shown:{required:!0,tsType:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},description:`What the Claude panel shows now.`},onShow:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(t: PanelTarget) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},name:`t`}],return:{name:`void`}}},description:``}}},Cn.__docgenInfo={description:`The Claude panel's Sessions switcher: how many of the item's sessions run, and the tree of them to
pick from. Picking one shows it in the panel and closes the list.`,methods:[],displayName:`SessionsMenu`,props:{item:{required:!0,tsType:{name:`Item`},description:``},states:{required:!0,tsType:{name:`Array`,elements:[{name:`AgentState`}],raw:`AgentState[]`},description:``},shown:{required:!0,tsType:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},description:``},onShow:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(t: PanelTarget) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "orchestrator" }
| { kind: "worker"; slug: string }
| { kind: "task"; slug: string; agent: string; task: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "orchestrator" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"orchestrator"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "worker"; slug: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"worker"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "task"; slug: string; agent: string; task: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"task"`,required:!0}},{key:`slug`,value:{name:`string`,required:!0}},{key:`agent`,value:{name:`string`,required:!0}},{key:`task`,value:{name:`string`,required:!0}}]}}]},name:`t`}],return:{name:`void`}}},description:``}}}})))()}var V,Dn,On,kn,An,jn,Mn;function Nn(){return(Nn=e((()=>{V=A(),Dn=({size:e=16,children:t})=>(0,V.jsx)(`svg`,{width:e,height:e,viewBox:`0 0 24 24`,fill:`none`,stroke:`currentColor`,strokeWidth:2,strokeLinecap:`round`,strokeLinejoin:`round`,"aria-hidden":!0,focusable:`false`,children:t}),On=e=>(0,V.jsxs)(Dn,{...e,children:[(0,V.jsx)(`rect`,{x:`3`,y:`4`,width:`18`,height:`16`,rx:`2`}),(0,V.jsx)(`path`,{d:`M9 4v16`})]}),kn=e=>(0,V.jsx)(Dn,{...e,children:(0,V.jsx)(`path`,{d:`M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.4A8 8 0 1 1 21 12z`})}),An=e=>(0,V.jsx)(Dn,{...e,children:(0,V.jsx)(`path`,{d:`M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z`})}),jn=e=>(0,V.jsxs)(Dn,{...e,children:[(0,V.jsx)(`path`,{d:`M4 17l6-5-6-5`}),(0,V.jsx)(`path`,{d:`M12 19h8`})]}),Mn=e=>(0,V.jsx)(Dn,{...e,children:(0,V.jsx)(`path`,{d:`M3 5h18l-7 8v6l-4 2v-8z`})}),On.__docgenInfo={description:`A window with its left panel marked: the Docket panel.`,methods:[],displayName:`PanelLeftIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},kn.__docgenInfo={description:`A speech bubble: the Claude panel.`,methods:[],displayName:`ChatIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},An.__docgenInfo={description:`A folder: the file tree.`,methods:[],displayName:`FolderIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},jn.__docgenInfo={description:`A prompt: the terminal.`,methods:[],displayName:`TerminalIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}},Mn.__docgenInfo={description:`A funnel: the docket panel's filters.`,methods:[],displayName:`FilterIcon`,props:{size:{required:!1,tsType:{name:`number`},description:``}}}})))()}function Pn(){let[e,n]=(0,Ln.useState)(null),[r,i]=(0,Ln.useState)(()=>localStorage.getItem(Rn));(0,Ln.useEffect)(()=>{let e=!1,r=ye(`update-status`,t=>{e=!0,n(t.payload)});return t.updateStatus().then(t=>e||n(t)),()=>void r.then(e=>e())},[]);let a=e&&e.state!==`off`&&e.state!==`current`?e:null;return{status:a,folded:!!a&&r===zn(a),setFolded:e=>{let t=e&&a?zn(a):``;localStorage.setItem(Rn,t),i(t)}}}function Fn({update:{status:e,folded:n,setFolded:r}}){if(!e||n)return null;let i=e.state===`available`?e.count-e.titles.length:0;return(0,H.jsxs)(`section`,{className:`update-popup`,role:`status`,"aria-label":Bn[e.state],children:[(0,H.jsxs)(`strong`,{children:[Bn[e.state],e.state===`available`&&e.count>0&&(0,H.jsxs)(`span`,{className:`muted`,children:[` · `,e.count===1?`1 change`:`${e.count} changes`]})]}),e.state===`available`&&(0,H.jsxs)(H.Fragment,{children:[e.titles.length>0&&(0,H.jsxs)(`ul`,{children:[e.titles.map((e,t)=>(0,H.jsx)(`li`,{title:e,children:e},t)),i>0&&(0,H.jsxs)(`li`,{className:`muted`,children:[`and `,i,` more`]})]}),(0,H.jsx)(`p`,{className:`muted`,children:`Docket builds the update, then restarts. Claude sessions keep running; terminals close.`})]}),e.state===`updating`&&(0,H.jsxs)(H.Fragment,{children:[(0,H.jsxs)(`p`,{children:[e.step,`…`]}),(0,H.jsx)(`p`,{className:`muted`,children:`You can keep working. Docket restarts when it's ready. Claude sessions keep running; terminals close.`})]}),e.state===`failed`&&(0,H.jsxs)(H.Fragment,{children:[(0,H.jsx)(`p`,{children:`You're still on the version you had.`}),(0,H.jsx)(`pre`,{children:e.message})]}),(0,H.jsxs)(`div`,{className:`update-actions`,children:[e.state===`failed`&&(0,H.jsx)(`button`,{onClick:()=>Pe(e.log),children:`Show log`}),(0,H.jsx)(`button`,{onClick:()=>r(!0),children:e.state===`updating`?`Hide`:`Later`}),e.state!==`updating`&&(0,H.jsx)(`button`,{className:`primary`,onClick:()=>t.installUpdate(),children:e.state===`failed`?`Retry`:`Update`})]})]})}function In({update:{status:e,folded:t,setFolded:n}}){return!e||!t?null:(0,H.jsx)(`button`,{className:`update-button`,onClick:()=>n(!1),children:e.state===`available`?`Update`:e.state===`updating`?`Updating…`:`Update failed`})}var Ln,H,Rn,zn,Bn;function Vn(){return(Vn=e((()=>{Ln=v(),oe(),je(),D(),H=A(),Rn=`docket.updateFolded`,zn=e=>e.state===`failed`?`failed:${e.commit}`:e.commit,Bn={available:`Update available`,updating:`Updating Docket`,failed:`Update failed`},Fn.__docgenInfo={description:``,methods:[],displayName:`UpdatePopup`,props:{update:{required:!0,tsType:{name:`Update`},description:``}}},In.__docgenInfo={description:`Stands in for the folded popup, in the bottom bar.`,methods:[],displayName:`UpdateButton`,props:{update:{required:!0,tsType:{name:`Update`},description:``}}}})))()}function Hn({items:e,onDocket:n,onOpen:i}){let[a,o]=(0,Un.useState)([]),[s,c]=(0,Un.useState)([]),[l,u]=(0,Un.useState)([]),d=(0,Un.useCallback)(()=>{t.listSources().then(o),t.listDockets().then(c),t.listWorkspaces().then(u)},[]);(0,Un.useEffect)(()=>{d();let e=[ye(`sources-changed`,d),ye(`dockets-changed`,d)];return()=>e.forEach(e=>e.then(e=>e()))},[d]);let f=t=>e.filter(t).length,p=[...ie.map(e=>[g[e].toLowerCase(),f(t=>t.status===e)]),[`with a session`,f(e=>!!e.session)],[`closed at source`,f(e=>e.sourceState===`closed`&&ve(e.status))]];return(0,U.jsxs)(`div`,{className:`page home`,children:[(0,U.jsx)(`h2`,{children:`All dockets`}),(0,U.jsx)(`p`,{className:`muted`,children:`Each docket is a queue filled by its sources, and each source names the workspace its items are worked in. Pick a docket to manage it with Claude, or an item in the queue to work on it.`}),(0,U.jsx)(`div`,{className:`stats`,children:p.map(([e,t])=>(0,U.jsxs)(`div`,{className:`stat`,children:[(0,U.jsx)(`strong`,{children:t}),(0,U.jsx)(`span`,{children:e})]},e))}),s.length?s.map(e=>(0,U.jsxs)(`section`,{className:`docket-summary`,children:[(0,U.jsxs)(`h3`,{className:`link-head`,onClick:()=>n(e.name),children:[(0,U.jsx)(`span`,{className:`dot ${ct(e.name,a,l)}`}),De(e),(0,U.jsxs)(`span`,{className:`muted`,children:[` `,`· `,f(t=>t.docket?.name===e.name&&t.status===`triage`),` to triage ·`,` `,f(t=>t.docket?.name===e.name&&ve(t.status)),` active ·`,` `,[...new Set(a.filter(t=>t.docket===e.name&&t.workspace).map(r))].join(`, `)||`no workspace`]})]}),(0,U.jsx)(`ul`,{className:`home-list`,children:a.filter(t=>t.docket===e.name).map(t=>(0,U.jsxs)(`li`,{onClick:()=>i({kind:`source`,docket:e.name,name:t.name}),children:[(0,U.jsx)(`span`,{className:`dot ${rt(t)}`}),De(t),(0,U.jsxs)(`span`,{className:`muted`,children:[` `,`· `,t.plugin,t.paused?` · paused`:``,t.status.lastError?` · ${t.status.lastError}`:``]})]},t.name))})]},e.name)):(0,U.jsx)(`p`,{className:`muted`,children:`No dockets yet. Make one with + at the top of the queue.`})]})}var Un,U;function Wn(){return(Wn=e((()=>{Un=v(),oe(),D(),p(),st(),U=A(),Hn.__docgenInfo={description:`Every docket at a glance: what's in each and how its sources are doing. Pick one to manage it.`,methods:[],displayName:`AllDocketsPage`,props:{items:{required:!0,tsType:{name:`Array`,elements:[{name:`Item`}],raw:`Item[]`},description:``},onDocket:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(name: string) => void`,signature:{arguments:[{type:{name:`string`},name:`name`}],return:{name:`void`}}},description:``},onOpen:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(p: Page) => void`,signature:{arguments:[{type:{name:`union`,raw:`| { kind: "home" }
| { kind: "item" }
| { kind: "settings" }
| { kind: "new-docket" }
| { kind: "source"; docket: string; name: string | null }
| { kind: "workspace"; name: string }`,elements:[{name:`signature`,type:`object`,raw:`{ kind: "home" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"home"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "item" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"item"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "settings" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"settings"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "new-docket" }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"new-docket"`,required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "source"; docket: string; name: string | null }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"source"`,required:!0}},{key:`docket`,value:{name:`string`,required:!0}},{key:`name`,value:{name:`union`,raw:`string | null`,elements:[{name:`string`},{name:`null`}],required:!0}}]}},{name:`signature`,type:`object`,raw:`{ kind: "workspace"; name: string }`,signature:{properties:[{key:`kind`,value:{name:`literal`,value:`"workspace"`,required:!0}},{key:`name`,value:{name:`string`,required:!0}}]}}]},name:`p`}],return:{name:`void`}}},description:``}}}})))()}function Gn({area:e,edge:t,size:n,min:r,max:i,onResize:a,onDone:o,label:s}){let c=(0,Kn.useRef)(null),l=t===`top`,u=t===`right`?1:-1,d=e=>l?e.clientY:e.clientX;return(0,qn.jsx)(`div`,{className:`splitter ${t}`,style:{gridArea:e},role:`separator`,"aria-orientation":l?`horizontal`:`vertical`,"aria-label":s,onPointerDown:e=>{e.preventDefault(),e.currentTarget.setPointerCapture(e.pointerId),c.current={start:d(e),size:n},document.body.classList.add(l?`resizing-v`:`resizing-h`)},onPointerMove:e=>{let t=c.current;t&&a(Math.round(Math.min(i,Math.max(r,t.size+u*(d(e)-t.start)))))},onPointerUp:e=>{c.current&&(c.current=null,e.currentTarget.releasePointerCapture(e.pointerId),document.body.classList.remove(`resizing-v`,`resizing-h`),o())}})}var Kn,qn;function Jn(){return(Jn=e((()=>{Kn=v(),qn=A(),Gn.__docgenInfo={description:"A drag handle on one edge of a grid area. Dragging changes that panel's size in px.\n`edge` is the side of the area the handle sits on; dragging away from the panel grows it.",methods:[],displayName:`Splitter`,props:{area:{required:!0,tsType:{name:`string`},description:``},edge:{required:!0,tsType:{name:`union`,raw:`"left" | "right" | "top"`,elements:[{name:`literal`,value:`"left"`},{name:`literal`,value:`"right"`},{name:`literal`,value:`"top"`}]},description:``},size:{required:!0,tsType:{name:`number`},description:``},min:{required:!0,tsType:{name:`number`},description:``},max:{required:!0,tsType:{name:`number`},description:``},onResize:{required:!0,tsType:{name:`signature`,type:`function`,raw:`(px: number) => void`,signature:{arguments:[{type:{name:`number`},name:`px`}],return:{name:`void`}}},description:``},onDone:{required:!0,tsType:{name:`signature`,type:`function`,raw:`() => void`,signature:{arguments:[],return:{name:`void`}}},description:``},label:{required:!0,tsType:{name:`string`},description:``}}}})))()}function Yn(e,t,n=null){if(e.kind===`settings`||e.kind===`workspace`)return{key:`settings`,spec:{kind:`settings-shell`}};let r=e=>({key:`docket:${e}`,spec:{kind:`docket-shell`,name:e}});if(e.kind===`source`)return r(e.docket);if(e.kind===`home`&&n)return r(n);if(e.kind===`item`&&t){let e=t.docket?.dirs[0]??t.docket?.cwd??``;return{key:`item:${t.slug}:${e}`,spec:{kind:`shell`,slug:t.slug}}}return{key:`home`,spec:{kind:`home`}}}function Xn(e,t,n=8){let r=t.key.startsWith(`item:`)?t.key.split(`:`).slice(0,2).join(`:`)+`:`:null;return[t,...e.filter(e=>e.key!==t.key&&!(r&&e.key.startsWith(r)))].slice(0,n)}function Zn(){return(Zn=e((()=>{})))()}function Qn(e,t,n=100){if(er(nr(e),t))return e;let r=[...e.list.slice(0,e.at+1),t].slice(-n);return{list:r,at:r.length-1}}function $n(e,t){if(er(nr(e),t))return e;let n=[...e.list];return n[e.at]=t,{list:n,at:e.at}}var er,tr,nr,rr,ir,ar,or;function sr(){return(sr=e((()=>{er=(e,t)=>!!e&&e.ctx===t.ctx&&e.tab===t.tab,tr=e=>({list:[e],at:0}),nr=e=>e.list[e.at],rr=e=>e.at>0,ir=e=>e.at<e.list.length-1,ar=e=>rr(e)?{...e,at:e.at-1}:e,or=e=>ir(e)?{...e,at:e.at+1}:e})))()}function cr(){let e=it(!0,t.openOrchestrator);return(0,G.jsx)(_t,{session:e.session,onRetry:e.open,onExit:e.ended})}function lr(e,t){(0,W.useEffect)(()=>{let n,r=ye(e,()=>{clearTimeout(n),n=window.setTimeout(t,150)});return()=>{clearTimeout(n),r.then(e=>e())}},[e,t])}function ur({name:e,on:t,onClick:n,icon:r,disabled:i}){return(0,G.jsx)(`button`,{className:`icon-toggle ${t?`on`:``}`,onClick:n,disabled:i,title:e,"aria-label":e,"aria-pressed":t,children:r})}function dr(e,t){let[n,r]=(0,W.useState)(()=>{let n=localStorage.getItem(e);return n===null?t:n===`1`});return[n,()=>r(t=>(localStorage.setItem(e,t?`0`:`1`),!t))]}function fr(e,t){try{return JSON.parse(localStorage.getItem(e)??`null`)??t}catch{return t}}function pr(){try{return{...hr,...JSON.parse(localStorage.getItem(`docket.layout`)??`{}`)}}catch{return hr}}function mr(){let[e,n]=(0,W.useState)([]),[r,i]=(0,W.useState)(null),[a,o]=(0,W.useState)(null),[s,c]=(0,W.useState)([]),[l,d]=(0,W.useState)({}),[f,p]=(0,W.useState)(()=>fr(`docket.views`,{})),[m,g]=(0,W.useState)({state:`none`}),[_,v]=(0,W.useState)(null),ee=async(e,t)=>{v(e);try{await t()}catch(e){g({state:`error`,msg:String(e)})}finally{v(t=>t===e?null:t)}},[te,ne]=(0,W.useState)(He),[y,re]=(0,W.useState)(!0),[b,ie]=(0,W.useState)(null),[ae,x]=(0,W.useState)({}),[oe,se]=(0,W.useState)({dockets:[],sources:[],workspaces:[]}),ce=b??[],[S,le]=(0,W.useState)(()=>localStorage.getItem(`docket.docket`)??``),ue=e=>{localStorage.setItem(`docket.docket`,e),le(e)},de=e.some(e=>!e.docket),fe=[...ce].sort((e,t)=>De(e).localeCompare(De(t)))[0]?.name??``,pe=S===`\0none`&&de?tt:b?ce.length?ce.some(e=>e.name===S)?S:fe:``:S===`\0none`?``:S,[me]=(0,W.useState)(()=>{let e=fr(`docket.openTabs`,[]),t=localStorage.getItem(`docket.activeTab`);return{open:e,ctx:t!==null&&e.includes(t)?t:e[0]??``}}),he=(0,W.useRef)(!1),[C,ge]=(0,W.useState)(me.open),[_e,w]=(0,W.useState)(()=>tr({ctx:me.ctx,tab:me.ctx})),T=nr(_e);(0,W.useEffect)(()=>localStorage.setItem(`docket.openTabs`,JSON.stringify(C)),[C]),(0,W.useEffect)(()=>localStorage.setItem(`docket.activeTab`,T.ctx),[T.ctx]),(0,W.useEffect)(()=>localStorage.setItem(`docket.views`,JSON.stringify(f)),[f]);let be=xt(T.ctx),E=T.ctx?be.slug:null,xe=E!==null,Se=T.ctx?be.page:{kind:`home`},D=be.docket===`\0none`?null:be.docket,O=T.ctx===kt,Ce=Pn(),[we,Te]=dr(`docket.queue`,!0),[Ee,Oe]=dr(`docket.filters`,!0),[ke,Ae]=dr(`docket.chat`,!0),[je,Me]=dr(`docket.shell`,!0),[Ne,Pe]=(0,W.useState)([]),[k,Le]=(0,W.useState)(pr),Re=e=>t=>Le(n=>({...n,[e]:t})),ze=()=>Le(e=>(localStorage.setItem(`docket.layout`,JSON.stringify(e)),e)),A=e=>{if(!e.ctx)return;ge(t=>wt(t,e.ctx));let{page:t,docket:n}=xt(e.ctx);e.ctx.startsWith(`docket:`)?ue(e.ctx.slice(7)):t.kind===`source`&&n&&ue(n)},Ve=(e,t=!1)=>{A(e),w(n=>t?$n(n,e):Qn(n,e))},We=(e,t=!1)=>Ve({ctx:e,tab:e},t),Ge=e=>{let t=e(_e);t!==_e&&(A(nr(t)),w(t))},Ke=()=>Ge(ar),qe=()=>Ge(or),Je=e=>We(Dt(e)),Ye=e=>We(Ot(e)),Ze=e=>{e.kind!==`item`&&We(St(e,pe))},Qe=e=>Ve({ctx:T.ctx,tab:e}),$e=e=>{let{open:t,next:n}=Tt(C,e);ge(t),T.ctx===e&&Ve({ctx:n,tab:n})},et=e=>{let t=C.includes(e)?e:C[0]??``;Ve({ctx:t,tab:t},!0)},nt=e=>{e.kind===`source`&&e.name&&T.ctx===`source:${e.docket}:`&&ge(e=>e.filter(e=>e!==T.ctx)),Ze(e)},rt={goBack:Ke,goForward:qe},it=(0,W.useRef)(rt);it.current=rt,(0,W.useEffect)(()=>{let e=e=>{if(!(!(e.metaKey||e.ctrlKey)||e.altKey||e.shiftKey)){if(e.key===`[`)it.current.goBack();else if(e.key===`]`)it.current.goForward();else return;e.preventDefault()}};return window.addEventListener(`keydown`,e),()=>window.removeEventListener(`keydown`,e)},[]);let j=e.find(e=>e.slug===E)??null,[st,dt]=dr(`docket.files`,!1),ht=(0,W.useRef)(null),gt=(0,W.useCallback)(()=>{t.listItems().then(n),t.itemProgress().then(d)},[]),_t=(0,W.useCallback)(()=>{E&&(t.readSelection(E).then(i),t.readFlow(E).then(o))},[E]);(0,W.useEffect)(gt,[gt]),(0,W.useEffect)(()=>{o(null)},[E]),(0,W.useEffect)(()=>{t.agentStatuses().then(e=>c(e??[]));let e=ye(`agent-status`,e=>c(e.payload));return()=>void e.then(e=>e())},[]),(0,W.useEffect)(_t,[_t]),lr(`items-changed`,gt),lr(`items-changed`,_t);let vt=(0,W.useCallback)(()=>{t.listDockets().then(ie)},[]),bt=(0,W.useCallback)(()=>{Promise.all([t.listDockets(),t.listSources(),t.listWorkspaces()]).then(([e,t,n])=>{x(Object.fromEntries(e.map(e=>[e.name,ct(e.name,t,n)]))),se({dockets:e,sources:t,workspaces:n})}).catch(()=>{})},[]);(0,W.useEffect)(bt,[bt]),lr(`dockets-changed`,bt),lr(`sources-changed`,bt),(0,W.useEffect)(()=>{if(!b)return;let e=new Set(b.map(e=>e.name)),t=t=>{let n=xt(t).docket;return!n||n===`\0none`||e.has(n)},n=Ot(pe),r=!he.current;he.current=!0;let i=T.ctx&&!t(T.ctx)||r&&!T.ctx;ge(e=>{let a=e.filter(t);return i||r&&!a.length?wt(a,n):a.length===e.length?e:a}),w(e=>{let i=nr(e);return i.ctx&&!t(i.ctx)||r&&!i.ctx?$n(e,{ctx:n,tab:n}):e})},[b]),(0,W.useEffect)(vt,[vt]),lr(`dockets-changed`,vt);let Et=xe?j?.docket?.name??null:D,At=xe?E:null;(0,W.useEffect)(()=>{t.setFocus(Et,At).catch(()=>{})},[Et,At]);let jt=xe?`item:${E}`:``;(0,W.useEffect)(()=>{ne(xe&&E?{kind:`worker`,slug:E}:He),re(!0)},[jt]),(0,W.useEffect)(()=>{if(g({state:`none`}),!E)return;let e=!0;return t.sessionAlive(E).then(t=>e&&t&&g({state:`live`,n:Date.now()})),()=>{e=!1}},[E]),(0,W.useEffect)(()=>{E&&m.state===`none`&&s.some(e=>e.slug===E&&!e.task&&e.status!==`unknown`)&&g({state:`live`,n:Date.now()})},[E,s,m]);let Mt=()=>{E&&(g({state:`opening`}),t.openItem(E).then(()=>g({state:`live`,n:Date.now()})).catch(e=>g({state:`error`,msg:String(e)})))},Nt=async()=>{if(!j)return;let e=j.docket,n=`End this item's Claude session?

`+(e?.dirs.length?`This deletes the item's working folders:\n${e.dirs.join(`
`)}\n\nUncommitted changes there will be lost. Commits stay on their branch.\n\n`:``)+(e?`The item stays in docket ${u(ce,e.name)} with its notes, brief, plan and review. Opening a session again prepares its folders fresh.`:`Its notes, brief, plan and review are kept.`);if(!await h(n,e?.dirs.length?`End and delete`:`End session`))return;let r=j.slug;await ee(r,async()=>{let n=await t.closeItem(r);if(n.length&&e){if(await h(`Claude has stopped, but the item's working folders couldn't be deleted:\n\n${n.join(`
`)}\n\nYou can fix this (e.g. enable the plugin in Settings) and End session again.

Or end anyway and leave the folders on disk?`,`End anyway`)){let n=await t.closeItem(r,!0);g(n.length?{state:`error`,msg:`Ended. These were left on disk: ${e.dirs.join(`, `)}`}:{state:`none`})}else g({state:`error`,msg:`Cleanup failed: ${n.join(`; `)}`})}else g({state:`none`})}),gt(),_t()},Pt=async()=>{if(!j)return;let e=`Start this item over?

This ends its session, and deletes:
- your approval of the plan
- the plan and the item doc (their History keeps every version)
- the item's notes
- comments and replies on the docs

`+(j.docket?.dirs.length?`It also deletes the item's working folders:\n${j.docket.dirs.join(`
`)}\n\n`:``)+`The item and its source text stay. Start then plans it afresh.`;await h(e,`Start over`)&&(await ee(j.slug,async()=>{let e=await t.startOver(j.slug);g(e.length?{state:`error`,msg:`Started over, but cleanup failed: ${e.join(`; `)}`}:{state:`none`})}),gt(),_t())},Ft=e=>{E&&t.saveSelection(E,e).then(()=>i(e))},It=e=>{let t=m,n=s.some(t=>t.slug===e.slug&&!t.task);return _===e.slug?(0,G.jsx)(`div`,{className:`chat-empty`,children:(0,G.jsx)(`p`,{children:`Ending the item's session…`})}):t.state===`live`?(0,G.jsx)(yt,{spec:{kind:`chat`,slug:e.slug},onExit:()=>g({state:`ended`})},`chat-${e.slug}-${t.n}`):(0,G.jsxs)(`div`,{className:`chat-empty`,children:[t.state===`opening`&&(0,G.jsx)(`p`,{children:`Starting the item's session…`}),t.state===`error`&&(0,G.jsx)(`p`,{className:`error`,children:t.msg}),t.state===`ended`&&(0,G.jsx)(`p`,{children:`The view detached or the item's session ended.`}),t.state===`none`&&(0,G.jsx)(`p`,{children:`The item's Claude session plans the work in plan mode, builds it once you approve, and keeps the item doc. Submit the item's brief to start its work, or open it here and talk to it. Docket, above, goes back to the orchestrator.`}),t.state!==`opening`&&(0,G.jsx)(`div`,{className:`start-row`,children:(0,G.jsx)(`button`,{className:`primary`,onClick:Mt,children:t.state===`ended`||n?`Reopen session`:`Open session`})}),e.docket?(0,G.jsxs)(`p`,{className:`hint`,children:[`Runs in docket `,(0,G.jsx)(`strong`,{children:u(ce,e.docket.name)}),` · `,(0,G.jsx)(`code`,{children:e.docket.cwd}),e.docket.dirs.length===0&&` · its workspace prepares what it needs (e.g. a worktree) when the session starts`,e.docket.dirs.length>0&&(0,G.jsxs)(G.Fragment,{children:[` `,`with access to`,` `,e.docket.dirs.map((e,t)=>(0,G.jsxs)(`span`,{children:[t?`, `:``,(0,G.jsx)(`code`,{children:e})]},e))]})]}):(0,G.jsx)(`p`,{className:`hint`,children:`Runs in the item's own folder: it is in no docket (its source is gone).`})]})},M=(e,t)=>{ne(e),re(!t?.answer),ke||Ae()},Lt=xe?j:null,N=Be(te,Lt),Rt=(0,G.jsxs)(`div`,{className:`chat-head`,children:[(0,G.jsx)(`nav`,{className:`crumbs`,"aria-label":`Claude sessions`,children:Ue(N,Lt).map((e,t)=>(0,G.jsxs)(W.Fragment,{children:[t>0&&(0,G.jsx)(`span`,{className:`crumb-sep`,children:`›`}),(0,G.jsx)(`button`,{className:`link crumb ${e.current?`on`:``}`,"aria-current":e.current?`page`:void 0,"aria-label":e.aria,title:e.title,onClick:()=>ne(e.target),children:e.label})]},t))}),Lt&&(0,G.jsx)(Cn,{item:Lt,states:s,shown:N,onShow:ne}),N.kind===`worker`&&j&&(0,G.jsxs)(G.Fragment,{children:[j.sourceState===`closed`&&(0,G.jsx)(`span`,{className:`badge warn`,children:`closed at source`}),(m.state===`live`||j.session||!!j.docket?.dirs.length)&&m.state!==`opening`&&_!==j.slug&&(0,G.jsx)(`button`,{className:`end-session`,onClick:Nt,title:`End the item's session and delete its working folders`,children:`End session`}),m.state!==`opening`&&_!==j.slug&&(a?.started||a?.doc!=null||m.state===`live`||!!j.session)&&(0,G.jsx)(`button`,{className:`end-session`,onClick:Pt,title:`End the session and forget its plan, doc, notes and comments, to plan the item afresh`,children:`Start over`})]}),N.kind===`task`&&(0,G.jsx)(`button`,{className:`link watch-toggle`,"aria-pressed":y,onClick:()=>re(e=>!e),title:y?`Type into the session, to answer a dialog`:`Watch the session read-only: no typing, no resizing it`,children:y?`Type`:`Watch`}),(0,G.jsx)(`button`,{className:`link hide-chat`,onClick:Ae,title:`Hide the Claude panel`,"aria-label":`Hide the Claude panel`,children:`«`})]}),zt=j&&(0,G.jsxs)(G.Fragment,{children:[r&&(0,G.jsxs)(`div`,{className:`chip`,title:r.text,children:[(0,G.jsxs)(`span`,{children:[`Highlight`,r.heading?` · ${r.heading}`:r.doc.startsWith(`/`)?` · ${r.doc.split(`/`).pop()}`:``,`: “`,r.text.slice(0,80),r.text.length>80?`…`:``,`” — goes with your next message to the item's session`]}),(0,G.jsx)(`button`,{onClick:()=>t.clearSelection(j.slug).then(()=>i(null)),"aria-label":`Clear highlight`,children:`×`})]}),(0,G.jsx)(`div`,{className:`chat-pane`,children:It(j)})]}),Bt=Yn(Se,j,D);je&&Ne[0]?.key!==Bt.key&&Pe(Xn(Ne,Bt));let Vt=T.ctx?xe?j?{loadRoots:()=>t.itemRoots(j.slug),rootsKey:`${j.slug}:${JSON.stringify(j.docket)}`,guardDataDir:!0,bound:!!j.docket}:null:{loadRoots:()=>b?t.docketRoots(D).then(e=>(ht.current=e[0]?.path??null,e)):Promise.resolve([]),rootsKey:`${T.ctx}:${!!b}`,guardDataDir:!1,bound:!0,showInTree:e=>!!ht.current&&Ie(ht.current,e,D?`docket`:`all`)}:null,Ht=st&&!!Vt,Ut=je,Wt=[];ke&&Wt.push([`chat`,`${k.chat}px`]),Wt.push([`viewer`,`minmax(0, 1fr)`]),Ht&&Wt.push([`files`,`${k.files}px`]);let Gt=e=>`"${Wt.map(([t])=>t===`viewer`?e:t).join(` `)}"`,Kt={gridTemplateColumns:Wt.map(([,e])=>e).join(` `),gridTemplateRows:Ut?`minmax(0, 1fr) ${k.shell}px`:`minmax(0, 1fr)`,gridTemplateAreas:Ut?`${Gt(`viewer`)} ${Gt(`shell`)}`:Gt(`viewer`)},P=Math.max(240,Math.round(window.innerWidth*.6)),qt=T.ctx?Ct(T.ctx,e,tt,oe):`Docket`,Jt={canBack:rr(_e),canForward:ir(_e),back:Ke,forward:qe},Yt=n=>{let{page:r,slug:i,docket:o}=xt(n);if(i!==null){let t=e.find(e=>e.slug===i);return t?(0,G.jsx)(mn,{item:t,flow:a,view:f[t.slug],onView:e=>p(n=>({...n,[t.slug]:e})),states:s,shown:N,onShow:M,onChanged:_t,onRestarted:()=>g({state:`live`,n:Date.now()})}):(0,G.jsx)(`div`,{className:`placeholder`,children:`This item is no longer in the queue.`})}let c=o===`\0none`?null:o;return(0,G.jsx)(`div`,{className:`page-area`,children:r.kind===`settings`?(0,G.jsx)(ft,{onOpen:Ze,onFile:Qe}):r.kind===`new-docket`?(0,G.jsx)(ut,{onCreated:async e=>{ie(await t.listDockets()),ge(e=>e.filter(e=>e!==n)),Ye(e)},onCancel:()=>$e(n)}):r.kind===`source`?(0,G.jsx)(ot,{docket:r.docket,name:r.name,onOpen:nt,onDocket:Ye,onGone:()=>$e(n)}):r.kind===`workspace`?(0,G.jsx)(mt,{name:r.name,onFile:Qe,onGone:()=>$e(n)}):c?(0,G.jsx)(at,{name:c,items:e,onOpen:Ze,onGone:()=>$e(n)},c):(0,G.jsx)(Hn,{items:e,onDocket:Ye,onOpen:Ze})})},F=C.map(t=>({id:t,label:Ct(t,e,tt,oe),render:()=>Yt(t)})),I=e.filter(e=>e.status===`triage`).length,Xt=e.filter(e=>ve(e.status)).length;return(0,G.jsxs)(`div`,{className:`app`,style:{gridTemplateColumns:we?`${k.queue}px minmax(0, 1fr)`:`0 minmax(0, 1fr)`},children:[(0,G.jsxs)(`div`,{className:`docket-panel`,hidden:!we,children:[(0,G.jsxs)(`div`,{className:`bar top`,children:[(0,G.jsx)(`strong`,{children:`Docket`}),(0,G.jsxs)(`div`,{className:`bar-actions`,children:[(0,G.jsx)(ur,{name:`Filters`,on:Ee,onClick:Oe,icon:(0,G.jsx)(Mn,{})}),(0,G.jsx)(`button`,{className:`link new-docket`,"aria-label":`New docket`,title:`New docket`,onClick:()=>Ze({kind:`new-docket`}),children:`+`})]})]}),(0,G.jsx)(Xe,{items:e,dockets:ce,dots:ae,sources:oe.sources,docket:pe,states:s,progress:l,showFilters:Ee,onDocket:Ye,home:!xe,selected:xe?E:null,onSelect:Je}),(0,G.jsx)(`div`,{className:`bar bottom`,children:(0,G.jsxs)(`span`,{className:`muted`,children:[I,` to triage · `,Xt,` active`]})})]}),we&&(0,G.jsx)(Gn,{area:`docket`,edge:`right`,label:`Resize queue`,size:k.queue,min:200,max:P,onResize:Re(`queue`),onDone:ze}),(0,G.jsxs)(`div`,{className:`main-panel`,children:[(0,G.jsxs)(`div`,{className:`bar top`,children:[(0,G.jsx)(`span`,{className:`bar-title`,title:qt,children:qt}),(0,G.jsx)(`div`,{className:`bar-actions`,children:(0,G.jsx)(`button`,{className:O?`on`:``,onClick:()=>We(kt),children:`⚙ Settings`})})]}),!O&&(0,G.jsx)(pt,{onOpen:()=>(lt(`tools`),We(`settings`))}),(0,G.jsxs)(`main`,{className:`work`,style:Kt,children:[(0,G.jsx)(Fe,{tabs:F,ctx:T.ctx||null,files:Vt,active:T.tab,onActivate:(e,t)=>Ve({ctx:e,tab:t}),onClose:$e,onFileGone:et,showFiles:st,nav:Jt,onSelect:Ft}),Ne.map(e=>(0,G.jsx)(`section`,{className:`shell`,"data-shell":e.key,hidden:!je||e.key!==Bt.key,children:(0,G.jsx)(yt,{spec:e.spec})},e.key)),Ht&&(0,G.jsx)(Gn,{area:`files`,edge:`left`,label:`Resize files`,size:k.files,min:140,max:P,onResize:Re(`files`),onDone:ze}),Ut&&(0,G.jsx)(Gn,{area:`shell`,edge:`top`,label:`Resize terminal`,size:k.shell,min:80,max:Math.max(120,window.innerHeight-240),onResize:Re(`shell`),onDone:ze}),ke&&(0,G.jsx)(Gn,{area:`chat`,edge:`right`,label:`Resize Claude panel`,size:k.chat,min:280,max:P,onResize:Re(`chat`),onDone:ze}),ke&&(0,G.jsxs)(`section`,{className:`chat`,children:[Rt,(0,G.jsx)(`div`,{className:`chat-pane`,hidden:N.kind!==`orchestrator`,children:(0,G.jsx)(cr,{})}),N.kind===`worker`&&zt,N.kind===`task`&&(0,G.jsx)(`div`,{className:`chat-pane`,children:(0,G.jsx)(yt,{spec:{kind:`agent`,agent:N.agent},watch:y,onExit:()=>ne({kind:`worker`,slug:N.slug})},`${N.agent}-${y}`)})]})]}),(0,G.jsxs)(`div`,{className:`bar bottom`,children:[(0,G.jsxs)(`div`,{className:`bar-actions`,children:[(0,G.jsx)(ur,{name:`Docket`,on:we,onClick:Te,icon:(0,G.jsx)(On,{})}),(0,G.jsx)(ur,{name:`Claude`,on:ke,onClick:Ae,icon:(0,G.jsx)(kn,{})})]}),(0,G.jsxs)(`div`,{className:`bar-actions`,children:[(0,G.jsx)(In,{update:Ce}),(0,G.jsx)(ur,{name:`Files`,on:Ht,onClick:dt,disabled:xe&&!j,icon:(0,G.jsx)(An,{})}),(0,G.jsx)(ur,{name:`Terminal`,on:je,onClick:Me,icon:(0,G.jsx)(jn,{})})]})]})]}),(0,G.jsx)(Fn,{update:Ce})]})}var W,G,hr;function gr(){return(gr=e((()=>{W=v(),oe(),D(),We(),jt(),$e(),Le(),bn(),En(),bt(),j(),dt(),Nn(),vt(),ht(),gt(),Vn(),Wn(),Jn(),Zn(),s(),Re(),st(),p(),sr(),G=A(),hr={queue:300,files:240,chat:520,shell:220},mr.__docgenInfo={description:``,methods:[],displayName:`App`}})))()}async function K(){await _r(()=>q(_e(window.__shots)).toBe(!0),{timeout:15e3})}var q,J,_r,Y,vr,X,yr,Z,Q,$,br,xr,Sr,Cr,wr,Tr,Er,Dr,Or,kr,Ar,jr,Mr,Nr,Pr,Fr,Ir,Lr,Rr,zr,Br,Vr,Hr,Ur,Wr,Gr,Kr,qr,Jr,Yr,Xr,Zr,Qr,$r,ei,ti;function ni(){return(ni=e((()=>{gr(),y(),fe(),oe(),{expect:q,userEvent:J,waitFor:_r,within:Y}=__STORYBOOK_MODULE_TEST__,vr={title:`Screens/App`,component:mr,parameters:{docs:{description:{component:`The whole app against the fake backend: what you see in Docket, with scripted Claude sessions.`}}}},X=e=>({demo:e}),yr=()=>void pe(`items-changed`),Z={"docket.docket":`web-app`},Q=`~/.docket/sessions/orchestrator`,$=`web-app-00000000019c`,br={parameters:X({storage:Z,transcripts:{"agent:dk-orchestrator":[O(Q),x()]}})},xr=e=>{let t=f(e,`Bump vite`),n=f(e,`Dark mode`),r=f(e,`README`);return{"agent:dk-orchestrator":[O(Q),S(`Triage the new PRs, and close the README issue: Maria fixed it in #405.`),C(`docket - get_focus`),w(`docket: "web-app", item: null`),C(`docket - list_items`,`docket: "web-app", status: "triage"`),w(`2 items: #409 Dark mode for the settings pages, #405 Bump vite`),C(`docket - tag_item`,`docket: "web-app", slug: "${t}", tags: {"area": "deps"}`,e=>{l(e,t,{area:`deps`}),c(e,t,`todo`),yr()}),w(`Tagged #405 area=deps; status todo`),C(`docket - tag_item`,`docket: "web-app", slug: "${n}", tags: {"area": "ui", "review": "me"}`,e=>{l(e,n,{area:`ui`,review:`me`}),c(e,n,`todo`),yr()}),w(`Tagged #409 area=ui, review=me; status todo`),C(`docket - set_item_status`,`docket: "web-app", slug: "${r}", status: "done"`,e=>{c(e,r,`done`),yr()}),w(`#377 is done`),Se(`Triage is clear: #405 (deps) and #409 (ui, your review) are in Todo, and the README issue is done.`),x()]}},Sr={parameters:X({storage:Z,transcripts:{"agent:dk-orchestrator":[O(Q),S(`Triage the new PRs, and close the README issue: Maria fixed it in #405.`),x()]}}),play:async()=>K()},Cr={parameters:X({storage:Z,transcripts:xr}),play:async({canvasElement:e})=>{await K();let t=Y(e);await _r(()=>q(t.queryByText(`README: local setup is out of date`)).toBeNull())}},wr={parameters:X({storage:Z,transcripts:{"agent:dk-orchestrator":[O(Q),S(`We don't review design-system PRs here any more. Remove that source.`),C(`docket - list_sources`,`docket: "web-app"`),w(`web-app (github, every 5m)
design-reviews (github, paused)`),E(`docket - delete_source`,`docket: "web-app", name: "design-reviews"`)]}}),play:async()=>K()},Tr={parameters:X({storage:{...Z,"docket.files":`1`},transcripts:e=>{let t=f(e,`Checkout`);return{"agent:dk-orchestrator":[O(Q),x()],[`chat:${t}`]:[O(`~/.docket/workspaces/web-app/checkout/worktrees/${t}`),S(`Review this PR. Anything missing before it merges?`),C(`Read`,`src/cart.ts`),w(`Read 4 lines`),Se(`The restore logic looks right. One gap: nothing tests the expired-token path, which is the bug this PR fixes.`),C(`docket - tag_item`,`tags: {"needs": "test"}`,e=>{l(e,t,{needs:`test`}),yr()}),w(`Tagged this item needs=test`),Se("I tagged the item `needs=test`. Want me to write the test in the worktree?"),x()],[`shell:${t}`]:[ce(`web-app/worktrees/${t.slice(-6)}`,`git log --oneline -3`,`a1f3c9e Restore the cart after re-login
7be21d0 Save the cart per user
5c0d4aa Merge main`),ce(`web-app/worktrees/${t.slice(-6)}`)]}}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await _r(()=>q(e.querySelector(`section.chat .term:not(.watch)`)).not.toBeNull()),await J.click(await t.findByRole(`button`,{name:/Sessions/})),q(await t.findByRole(`button`,{name:/Worker/})).toBeTruthy(),await K(),await t.findByText(`needs=test`)}},Er={parameters:X({storage:{...Z,"docket.views":JSON.stringify({[$]:`review`})},state:e=>{e.agents=e.agents.map(e=>e.slug===$&&!e.task?{...e,status:`blocked`,kind:`permission`,msg:`Bash(npm test -- cart)`}:e)},transcripts:e=>{let t=f(e,`Checkout`);return{"agent:dk-orchestrator":[O(Q),x()],[`chat:${t}`]:[O(`~/.docket/workspaces/web-app/checkout/worktrees/${t}`),C(`Edit`,`src/cart.ts`),w(`Updated src/cart.ts with 6 additions`),Se(`Run the cart tests`),E(`Bash`,`npm test -- cart`)]}}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Needs you`),await t.findByText(`No, keep building sends them once Claude stops`),q(t.queryByRole(`button`,{name:/^Submit/})).toBeNull(),q(t.queryByRole(`button`,{name:`Answer`})).toBeNull(),await K()}},Dr={parameters:Er.parameters,play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),q(e.querySelector(`.needs-you`)?.textContent).toContain(`npm test`),await J.click(await t.findByRole(`button`,{name:`Docket chat`})),await J.click(await t.findByRole(`button`,{name:`Answer`})),await _r(()=>q(t.queryByRole(`button`,{name:`Answer`})).toBeNull()),await K()}},Or={parameters:X({storage:Z,state:e=>{let t=f(e,`Checkout`);e.agents.push({agent:`dk-${t}-build`,slug:t,task:`build`,status:`blocked`,kind:`permission`,msg:`Bash(gh api repos/acme/web-app/issues/412/timeline)`})},grids:e=>({[`agent:dk-${f(e,`Checkout`)}-build`]:{cols:200,rows:120}}),transcripts:e=>{let t=f(e,`Checkout`);return{"agent:dk-orchestrator":[O(Q),x()],[`agent:dk-${t}-build`]:[O(`~/.docket/workspaces/web-app/checkout/worktrees/${t}`),C(`Read`,`src/cart.ts`),w(Array.from({length:90},(e,t)=>`${String(t+1).padStart(3)}  // cart.ts line ${t+1}`).join(`
`)),Se(`Look for existing PRs on the issue`),E(`Bash`,`gh api repos/acme/web-app/issues/412/timeline`)]}}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await J.click(await t.findByRole(`button`,{name:/Sessions/})),await J.click(await t.findByRole(`button`,{name:/build/})),await t.findByRole(`button`,{name:`build`}),await K();let n=()=>e.querySelector(`section.chat .term.watch`);await _r(()=>q(n().scrollTop).toBeGreaterThan(0))}},kr={parameters:Or.parameters,play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await J.click(await t.findByRole(`button`,{name:/Sessions/})),await J.click(await t.findByRole(`button`,{name:/build/})),await J.click(await t.findByRole(`button`,{name:`Type`})),await t.findByRole(`button`,{name:`Watch`}),await _r(()=>q(e.querySelector(`section.chat .term:not(.watch)`)).not.toBeNull()),await K()}},Ar={parameters:X({storage:{...Z,"docket.views":JSON.stringify({[$]:`review`})},transcripts:e=>{let t=f(e,`Checkout`);return{"agent:dk-orchestrator":[O(Q),S(`Where is this one at? Ask it to add a test for the expired-token path.`),C(`docket - get_focus`),w(`docket: "web-app", item: "${t}" (Checkout: keep the cart when the session expires, in progress)`),C(`docket - message_item`,`docket: "web-app", slug: "${t}", text: "Add a test for the expired-token path."`),w(`sent: "${t}"`),Se(`It's in progress: the fix is in and the item doc has the plan. I asked its worker to add the expired-token test; pick the item in the breadcrumb to follow it.`),x()]}}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await J.click(await t.findByRole(`button`,{name:`Docket chat`})),await K()}},jr={parameters:X({storage:Z}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Dark mode for the settings pages`)),await J.click(await t.findByRole(`button`,{name:/Sessions/})),await t.findByRole(`button`,{name:`Open session`}),await t.findByRole(`button`,{name:`Open the session in the Claude panel`}),await t.findByRole(`button`,{name:`Submit brief`})}},Mr={parameters:X({state:e=>void(e.endPending=!0),storage:Z,transcripts:{"agent:dk-orchestrator":[O(Q),x()]}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await J.click(await t.findByRole(`button`,{name:`End session`})),await t.findByText(`Ending the item's session…`),q(t.queryByRole(`button`,{name:/(re)?open session|end session|start over/i})).toBeNull()}},Nr={parameters:X({storage:Z,transcripts:{"agent:dk-orchestrator":[O(Q),x()]}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await _r(()=>q(t.queryByRole(`button`,{name:`Submit brief`})).toBeNull()),await J.click(await t.findByRole(`button`,{name:`End session`})),await t.findByRole(`button`,{name:/(Re)?open session/i}),q(t.queryByRole(`button`,{name:`Submit brief`})).toBeNull()}},Pr={parameters:X({storage:Z,transcripts:{"agent:dk-orchestrator":[O(Q),x()]}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Checkout keeps the cart across expired sessions`),await J.click(await t.findByRole(`button`,{name:`Start over`})),await t.findByRole(`button`,{name:`Submit brief`}),await _r(()=>q(t.queryByText(`Checkout keeps the cart across expired sessions`)).toBeNull()),q(t.queryByRole(`button`,{name:`Start over`})).toBeNull()}},Fr={parameters:X({storage:Z}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Dark mode for the settings pages`)),await t.findByText(/Claude starts planning when you submit the brief/),await t.findByRole(`button`,{name:`Submit brief`})}},Ir={parameters:X({storage:{...Z,"docket.views":JSON.stringify({[$]:`brief`})},state:e=>{let t=e.flows[$];Object.assign(t,{plan:null,planSeen:null,mode:null,doc:null,seen:null,accepted:!1}),t.brief=`${t.briefSubmitted??``}\n## Also\n\nShow a notice when the cart was restored, so people know why it's there.\n`}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Changed since you submitted it.`),await t.findByRole(`button`,{name:`Submit brief`}),(await t.findByText(/Show a notice when the cart was restored/)).scrollIntoView({block:`center`})}},Lr={parameters:X({storage:{"docket.docket":`api`,"docket.views":JSON.stringify({"api-000000000058":`plan`}),"docket.layout":JSON.stringify({chat:260})}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Rate-limit the public search endpoint`)),await t.findByText(/is waiting for you/),await t.findByText(`Plan: rate-limit the public search endpoint`),await t.findByRole(`button`,{name:`Yes, auto-accept edits`})}},Rr={parameters:Lr.parameters,play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Rate-limit the public search endpoint`)),await J.click(await t.findByRole(`button`,{name:`Reply`})),await J.type(await t.findByPlaceholderText(`Reply…`),`Keep partner limits for a follow-up.`),await J.click(await t.findByRole(`button`,{name:`Add`})),await t.findByText(`No, keep planning sends them`),await J.click(await t.findByRole(`button`,{name:`Other ways to approve the plan`})),await t.findByRole(`menuitem`,{name:/Yes, manually approve edits/}),await t.findByRole(`menuitem`,{name:/No, keep planning/})}},zr={parameters:X({storage:{...Z,"docket.views":JSON.stringify({[$]:`plan`}),"docket.layout":JSON.stringify({chat:260})}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(/You approved the plan: Claude builds it and auto-accepts edits/)}},Br={parameters:X({storage:Z}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(`Checkout keeps the cart across expired sessions`),await t.findByText(/Claude is building the plan/)}},Vr={parameters:X({storage:{...Z,"docket.views":JSON.stringify({[$]:`review`})},state:e=>{e.agents=e.agents.map(e=>e.slug===$?{...e,status:`idle`}:e),e.flows[$].docEdited=!0}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await t.findByText(/review what it built/),await J.click(await t.findByRole(`button`,{name:`Other ways to finish the review`})),await t.findByRole(`menuitem`,{name:/No, keep building/})}},Hr={parameters:X({storage:{...Z,"docket.views":JSON.stringify({[$]:`review`})}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`)),await J.click(await t.findByRole(`button`,{name:`History`})),await J.click(await t.findByText(`Started the build notes`)),await t.findByRole(`button`,{name:`Restore this version`})}},Ur={parameters:Lr.parameters,play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Rate-limit the public search endpoint`)),await J.click(await t.findByRole(`button`,{name:`History`})),await J.click(await t.findByText(`Edited the plan`)),await t.findByRole(`button`,{name:`Restore this version`})}},Wr={parameters:X({storage:Z}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`Checkout: keep the cart when the session expires`));let n=(await t.findByText(/I've gone with 7 days/)).closest(`.thread`);await J.click(Y(n).getByRole(`button`,{name:`Reply`})),await J.type(Y(n).getByPlaceholderText(`Reply…`),`14 days: people come back after a fortnight.`),await J.click(Y(n).getByRole(`button`,{name:`Add`})),await t.findByText(`2 unsent comments`)}},Gr={parameters:X({storage:{...Z,"docket.files":`1`,"docket.openTabs":JSON.stringify([`settings`]),"docket.activeTab":`settings`},transcripts:{"agent:dk-orchestrator":[O(Q),x()]}}),play:async({canvasElement:e})=>{let t=Y(e);await J.click(await t.findByText(`agents`)),await J.click(await t.findByText(`plan`)),await J.click(await t.findByText(`AGENTS.md`));let n=e=>t.findByText((t,n)=>!!n?.classList.contains(`cm-line`)&&e.test(n.textContent??``));await n(/^description: Researches the item for its worker/),await n(/^disallowedTools: Edit, Write, NotebookEdit$/),await t.findByText(`settings.json`)}},Kr={parameters:X({storage:Z,state:e=>{Object.assign(e.tools.find(e=>e.name===`hc`),{path:null,version:null,problem:`Not found on PATH`})},transcripts:{"agent:dk-orchestrator":[O(Q),x()]}}),play:async({canvasElement:e})=>{await Y(e).findByRole(`alert`),await K()}},qr={parameters:X({storage:Z,transcripts:{"agent:dk-orchestrator":[O(Q),S(`Write a source plugin for Linear issues assigned to me, and turn it on.`),C(`Write`,`~/.docket/source-plugins/linear/plugin.py`),w(`Wrote 64 lines`),Se("It lists your open Linear issues every 5 minutes. It only reads, reaches api.linear.app, and gets `LINEAR_API_KEY`."),E(`docket - enable_plugin`,`source "linear", LINEAR_API_KEY`)]}}),play:async({canvasElement:e})=>{await J.click(await Y(e).findByText(`⚙ Settings`)),await K()}},Jr={parameters:X({storage:{...Z,"docket.openTabs":JSON.stringify([`docket:web-app`,`source:web-app:web-app`]),"docket.activeTab":`source:web-app:web-app`}})},Yr={parameters:X({storage:{...Z,"docket.openTabs":JSON.stringify([`docket:web-app`,`workspace:design-system`]),"docket.activeTab":`workspace:design-system`}})},Xr={parameters:X({state:e=>{e.items=[],e.dockets=[],e.sources=[]},transcripts:{"agent:dk-orchestrator":[O(Q),S(`Make a docket for the web app.`),C(`docket - create_docket`,`name: "web-app"`,e=>{e.dockets.push({name:`web-app`}),pe(`dockets-changed`)}),w(`Made docket "web-app"`),Se("Docket `web-app` is ready. Want me to add a source, such as the repo's GitHub PRs?"),x()]}}),play:async()=>K()},Zr={parameters:X({state:e=>{e.update={state:`available`,commit:`9f1c2ab`,count:7,titles:[`Show why a session needs you, and Answer the one that's waiting`,`Plan in Claude's plan mode`,`Track an item as Brief, Plan, Review`,`Show the worker plan as a graph`,`Make the worker plan data`]}},storage:Z,transcripts:{"agent:dk-orchestrator":[O(Q),x()]}})},Qr={...Zr,play:async({canvasElement:e})=>{let t=await Y(e).findByRole(`status`,{name:`Update available`});await J.click(Y(t).getByRole(`button`,{name:`Update`})),await Y(e).findByRole(`status`,{name:`Updating Docket`})}},$r={...Zr,play:async({canvasElement:e})=>{await J.click(await Y(e).findByRole(`button`,{name:`Later`})),await Y(e).findByRole(`button`,{name:`Update`})}},ei={parameters:X({state:e=>{e.update={state:`failed`,commit:`9f1c2ab`,message:"==> Building the app\nerror[E0425]: cannot find value `stor` in this scope\n  --> src/app.rs:228:5\nerror: could not compile `docket` (lib) due to 1 previous error",log:`/Users/me/Library/Application Support/dev.docket.app/update.log`}},storage:Z,transcripts:{"agent:dk-orchestrator":[O(Q),x()]}})},ti=`DocketOverview.OrchestratorTriageBefore.OrchestratorTriageAfter.DeleteSourceApproval.ItemSession.ItemSessionDialog.ItemAnswer.ItemOldSession.ItemOldSessionType.OrchestratorOnItem.ItemNoSession.ItemEndingSession.ItemEndSession.ItemStartOver.ItemNotStarted.ItemBriefChanged.ItemPlan.ItemPlanApprovals.ItemPlanRunning.ItemDoc.ItemReview.ItemDocHistory.ItemPlanHistory.ItemFlowThreads.AgentFiles.SetupNeeded.Settings.SourcePage.WorkspaceError.Empty.UpdateAvailable.Updating.UpdateFolded.UpdateFailed`.split(`.`),br.parameters={...br.parameters,docs:{...br.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), prompt()]
    }
  })
}`,...br.parameters?.docs?.source},description:{story:`A docket with nothing playing yet: the orchestrator, the app-wide chat, has just started.`,...br.parameters?.docs?.description}}},Sr.parameters={...Sr.parameters,docs:{...Sr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("Triage the new PRs, and close the README issue: Maria fixed it in #405."), prompt()]
    }
  }),
  play: async () => transcriptsDone()
}`,...Sr.parameters?.docs?.source},description:{story:`Before: the orchestrator is asked to triage the docket shown.`,...Sr.parameters?.docs?.description}}},Cr.parameters={...Cr.parameters,docs:{...Cr.parameters?.docs,source:{originalSource:`{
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
}`,...Cr.parameters?.docs?.source},description:{story:`After: it asked what's shown, tagged the PRs and closed the issue through Docket's MCP server; the
queue followed.`,...Cr.parameters?.docs?.description}}},wr.parameters={...wr.parameters,docs:{...wr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("We don't review design-system PRs here any more. Remove that source."), toolCall("docket - list_sources", 'docket: "web-app"'), result("web-app (github, every 5m)\\ndesign-reviews (github, paused)"), approval("docket - delete_source", 'docket: "web-app", name: "design-reviews"')]
    }
  }),
  play: async () => transcriptsDone()
}`,...wr.parameters?.docs?.source},description:{story:"The orchestrator asks before removing a source (`delete_source` needs approval).",...wr.parameters?.docs?.description}}},Tr.parameters={...Tr.parameters,docs:{...Tr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.files": "1"
    },
    transcripts: s => {
      const slug = slugOf(s, "Checkout");
      return {
        "agent:dk-orchestrator": [welcome(HOME), prompt()],
        [\`chat:\${slug}\`]: [welcome(\`~/.docket/workspaces/web-app/checkout/worktrees/\${slug}\`), you("Review this PR. Anything missing before it merges?"), toolCall("Read", "src/cart.ts"), result("Read 4 lines"), say("The restore logic looks right. One gap: nothing tests the expired-token path, which is the bug this PR fixes."), toolCall("docket - tag_item", 'tags: {"needs": "test"}', st => {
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
    await userEvent.click(await c.findByRole("button", {
      name: /Sessions/
    }));
    expect(await c.findByRole("button", {
      name: /Worker/
    })).toBeTruthy();
    await transcriptsDone();
    await c.findByText("needs=test");
  }
}`,...Tr.parameters?.docs?.source},description:{story:`Selecting an item shows its worker in the Claude panel, a chat about the item (here tagging its
own item); the breadcrumb goes back to Docket. Sessions in the panel header lists the item's sessions.`,...Tr.parameters?.docs?.description}}},Er.parameters={...Er.parameters,docs:{...Er.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.views": JSON.stringify({
        [CHECKOUT]: "review"
      })
    },
    state: s => {
      s.agents = s.agents.map(a => a.slug === CHECKOUT && !a.task ? {
        ...a,
        status: "blocked",
        kind: "permission",
        msg: "Bash(npm test -- cart)"
      } : a);
    },
    transcripts: s => {
      const slug = slugOf(s, "Checkout");
      return {
        "agent:dk-orchestrator": [welcome(HOME), prompt()],
        [\`chat:\${slug}\`]: [welcome(\`~/.docket/workspaces/web-app/checkout/worktrees/\${slug}\`), toolCall("Edit", "src/cart.ts"), result("Updated src/cart.ts with 6 additions"), say("Run the cart tests"), approval("Bash", "npm test -- cart")]
      };
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText("Needs you");
    await c.findByText("No, keep building sends them once Claude stops");
    expect(c.queryByRole("button", {
      name: /^Submit/
    })).toBeNull();
    // The panel already shows the waiting session, so there's nothing for Answer to bring up.
    expect(c.queryByRole("button", {
      name: "Answer"
    })).toBeNull();
    await transcriptsDone();
  }
}`,...Er.parameters?.docs?.source},description:{story:`Claude, building, waits on a tool-use dialog in the item's own session: the header says why, and
the panel shows the session, ready to answer. A comment you added meanwhile stays queued:
"No, keep building" sends it once Claude stops.`,...Er.parameters?.docs?.description}}},Dr.parameters={...Dr.parameters,docs:{...Dr.parameters?.docs,source:{originalSource:`{
  parameters: ItemSessionDialog.parameters,
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    expect(canvasElement.querySelector(".needs-you")?.textContent).toContain("npm test");
    await userEvent.click(await c.findByRole("button", {
      name: "Docket chat"
    }));
    await userEvent.click(await c.findByRole("button", {
      name: "Answer"
    }));
    await waitFor(() => expect(c.queryByRole("button", {
      name: "Answer"
    })).toBeNull());
    await transcriptsDone();
  }
}`,...Dr.parameters?.docs?.source},description:{story:`The same session while you're in the Docket chat: the item's row says "needs you" and why, and
the item's Answer brings its session back to the panel, to answer the dialog.`,...Dr.parameters?.docs?.description}}},Or.parameters={...Or.parameters,docs:{...Or.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    state: s => {
      const slug = slugOf(s, "Checkout");
      s.agents.push({
        agent: \`dk-\${slug}-build\`,
        slug,
        task: "build",
        status: "blocked",
        kind: "permission",
        msg: "Bash(gh api repos/acme/web-app/issues/412/timeline)"
      });
    },
    grids: s => ({
      [\`agent:dk-\${slugOf(s, "Checkout")}-build\`]: {
        cols: 200,
        rows: 120
      }
    }),
    transcripts: s => {
      const slug = slugOf(s, "Checkout");
      return {
        "agent:dk-orchestrator": [welcome(HOME), prompt()],
        [\`agent:dk-\${slug}-build\`]: [welcome(\`~/.docket/workspaces/web-app/checkout/worktrees/\${slug}\`), toolCall("Read", "src/cart.ts"), result(Array.from({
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
      name: /Sessions/
    }));
    await userEvent.click(await c.findByRole("button", {
      name: /build/
    }));
    await c.findByRole("button", {
      name: "build"
    });
    await transcriptsDone();
    const view = () => canvasElement.querySelector("section.chat .term.watch") as HTMLElement;
    await waitFor(() => expect(view().scrollTop).toBeGreaterThan(0));
  }
}`,...Or.parameters?.docs?.source},description:{story:"A session from before an item had one session (`-plan`, `-build`), still listed under the item's\nSessions until you end the item. Picked, the panel shows it read-only (Docket › item › build). Its\ngrid is much taller than the panel (a big terminal drove it last); the view follows Claude's\ncursor, so the question shows.",...Or.parameters?.docs?.description}}},kr.parameters={...kr.parameters,docs:{...kr.parameters?.docs,source:{originalSource:`{
  parameters: ItemOldSession.parameters,
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByRole("button", {
      name: /Sessions/
    }));
    await userEvent.click(await c.findByRole("button", {
      name: /build/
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
}`,...kr.parameters?.docs?.source},description:{story:`The same old session typed into, to answer its dialog: Type swaps herdr-core's read-only observer
for the terminal. Watch switches back.`,...kr.parameters?.docs?.description}}},Ar.parameters={...Ar.parameters,docs:{...Ar.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.views": JSON.stringify({
        [CHECKOUT]: "review"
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
}`,...Ar.parameters?.docs?.source},description:{story:`On an item, Docket in the breadcrumb goes back to the orchestrator, which knows which item "this"
is and passes the item's worker a message.`,...Ar.parameters?.docs?.description}}},jr.parameters={...jr.parameters,docs:{...jr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Dark mode for the settings pages"));
    await userEvent.click(await c.findByRole("button", {
      name: /Sessions/
    }));
    await c.findByRole("button", {
      name: "Open session"
    });
    await c.findByRole("button", {
      name: "Open the session in the Claude panel"
    });
    await c.findByRole("button", {
      name: "Submit brief"
    });
  }
}`,...jr.parameters?.docs?.source},description:{story:`An item not started yet, its Sessions menu open: no sessions yet. Submit the brief in the tab, or
open the worker in the panel first.`,...jr.parameters?.docs?.description}}},Mr.parameters={...Mr.parameters,docs:{...Mr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    state: s => void (s.endPending = true),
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
    await userEvent.click(await c.findByRole("button", {
      name: "End session"
    }));
    await c.findByText("Ending the item's session…");
    expect(c.queryByRole("button", {
      name: /(re)?open session|end session|start over/i
    })).toBeNull();
  }
}`,...Mr.parameters?.docs?.source},description:{story:`While a session is ending (deleting its folders takes a while), the panel says so and offers
nothing for it: no Open, End session or Start over.`,...Mr.parameters?.docs?.description}}},Nr.parameters={...Nr.parameters,docs:{...Nr.parameters?.docs,source:{originalSource:`{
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
      name: /(Re)?open session/i
    });
    expect(c.queryByRole("button", {
      name: "Submit brief"
    })).toBeNull();
  }
}`,...Nr.parameters?.docs?.source},description:{story:`Ending a started item's session keeps the item where it was: no Submit brief again, and Open
session picks it up.`,...Nr.parameters?.docs?.description}}},Pr.parameters={...Pr.parameters,docs:{...Pr.parameters?.docs,source:{originalSource:`{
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
}`,...Pr.parameters?.docs?.source},description:{story:`Start over: the worker's doc, notes and threads go after the confirm, and the brief, with Submit
brief, comes back.`,...Pr.parameters?.docs?.description}}},Fr.parameters={...Fr.parameters,docs:{...Fr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Dark mode for the settings pages"));
    await c.findByText(/Claude starts planning when you submit the brief/);
    await c.findByRole("button", {
      name: "Submit brief"
    });
  }
}`,...Fr.parameters?.docs?.source},description:{story:`The item tab before any work: the brief, started from the PR's description, with Edit and
Submit brief, which starts the item's worker.`,...Fr.parameters?.docs?.description}}},Ir.parameters={...Ir.parameters,docs:{...Ir.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.views": JSON.stringify({
        [CHECKOUT]: "brief"
      })
    },
    state: s => {
      const f = s.flows[CHECKOUT];
      // No plan yet: Claude is still planning from the brief.
      Object.assign(f, {
        plan: null,
        planSeen: null,
        mode: null,
        doc: null,
        seen: null,
        accepted: false
      });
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
}`,...Ir.parameters?.docs?.source},description:{story:`The brief of an item Claude is still planning, edited since it was submitted: the change is
marked, and Submit brief sends the session only that. Once there's a plan, the brief is read-only.`,...Ir.parameters?.docs?.description}}},Lr.parameters={...Lr.parameters,docs:{...Lr.parameters?.docs,source:{originalSource:`{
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
    await c.findByText("Plan: rate-limit the public search endpoint");
    await c.findByRole("button", {
      name: "Yes, auto-accept edits"
    });
  }
}`,...Lr.parameters?.docs?.source},description:{story:`The plan, waiting for you: what Claude presented in plan mode, with its new line marked and your
thread on it. The main button, "Yes, auto-accept edits", approves it with Claude's first choice; Review stays locked until you do.`,...Lr.parameters?.docs?.description}}},Rr.parameters={...Rr.parameters,docs:{...Rr.parameters?.docs,source:{originalSource:`{
  parameters: ItemPlan.parameters,
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Rate-limit the public search endpoint"));
    await userEvent.click(await c.findByRole("button", {
      name: "Reply"
    }));
    await userEvent.type(await c.findByPlaceholderText("Reply…"), "Keep partner limits for a follow-up.");
    await userEvent.click(await c.findByRole("button", {
      name: "Add"
    }));
    await c.findByText("No, keep planning sends them");
    await userEvent.click(await c.findByRole("button", {
      name: "Other ways to approve the plan"
    }));
    await c.findByRole("menuitem", {
      name: /Yes, manually approve edits/
    });
    await c.findByRole("menuitem", {
      name: /No, keep planning/
    });
  }
}`,...Rr.parameters?.docs?.source},description:{story:`The approve button's other choices: Claude Code's own plan approval options, in its words. With
an unsent reply on the plan, "No, keep planning" sends it, in place of the comments' Submit.`,...Rr.parameters?.docs?.description}}},zr.parameters={...zr.parameters,docs:{...zr.parameters?.docs,source:{originalSource:`{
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
    await c.findByText(/You approved the plan: Claude builds it and auto-accepts edits/);
  }
}`,...zr.parameters?.docs?.source},description:{story:`An approved plan: Claude builds it in the mode you chose, and Review is open.`,...zr.parameters?.docs?.description}}},Br.parameters={...Br.parameters,docs:{...Br.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText("Checkout keeps the cart across expired sessions");
    await c.findByText(/Claude is building the plan/);
  }
}`,...Br.parameters?.docs?.source},description:{story:`Building: Plan is done and Review is current, "Building" while Claude works. The item doc shows
what was built so far, new since you looked, and a question waiting.`,...Br.parameters?.docs?.description}}},Vr.parameters={...Vr.parameters,docs:{...Vr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.views": JSON.stringify({
        [CHECKOUT]: "review"
      })
    },
    state: s => {
      s.agents = s.agents.map(a => a.slug === CHECKOUT ? {
        ...a,
        status: "idle"
      } : a);
      s.flows[CHECKOUT].docEdited = true;
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await c.findByText(/review what it built/);
    await userEvent.click(await c.findByRole("button", {
      name: "Other ways to finish the review"
    }));
    await c.findByRole("menuitem", {
      name: /No, keep building/
    });
  }
}`,...Vr.parameters?.docs?.source},description:{story:`Claude stopped building: what it built waits for you. Accept it, or comment on it or edit it and
keep building; "No, keep building" sends your edits and comments.`,...Vr.parameters?.docs?.description}}},Hr.parameters={...Hr.parameters,docs:{...Hr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.views": JSON.stringify({
        [CHECKOUT]: "review"
      })
    }
  }),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Checkout: keep the cart when the session expires"));
    await userEvent.click(await c.findByRole("button", {
      name: "History"
    }));
    await userEvent.click(await c.findByText("Started the build notes"));
    await c.findByRole("button", {
      name: "Restore this version"
    });
  }
}`,...Hr.parameters?.docs?.source},description:{story:`The item doc's history, from History on the Review step: every version with who made it; an older
one shown against the current doc, ready to restore as a new version.`,...Hr.parameters?.docs?.description}}},Ur.parameters={...Ur.parameters,docs:{...Ur.parameters?.docs,source:{originalSource:`{
  parameters: ItemPlan.parameters,
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByText("Rate-limit the public search endpoint"));
    await userEvent.click(await c.findByRole("button", {
      name: "History"
    }));
    await userEvent.click(await c.findByText("Edited the plan"));
    await c.findByRole("button", {
      name: "Restore this version"
    });
  }
}`,...Ur.parameters?.docs?.source},description:{story:`The plan doc has its own history: each version Claude wrote or you edited, shown against the
current plan, ready to restore.`,...Ur.parameters?.docs?.description}}},Wr.parameters={...Wr.parameters,docs:{...Wr.parameters?.docs,source:{originalSource:`{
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
    await c.findByText("2 unsent comments");
  }
}`,...Wr.parameters?.docs?.source},description:{story:`Threads beside the item doc in every state; replying to Claude's question queues it until "No,
keep building" sends it, once Claude stops.`,...Wr.parameters?.docs?.description}}},Gr.parameters={...Gr.parameters,docs:{...Gr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.files": "1",
      "docket.openTabs": JSON.stringify(["settings"]),
      "docket.activeTab": "settings"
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
    await line(/^description: Researches the item for its worker/);
    await line(/^disallowedTools: Edit, Write, NotebookEdit$/);
    await c.findByText("settings.json");
  }
}`,...Gr.parameters?.docs?.source},description:{story:`An agent, open from the file tree to edit: a Claude Code subagent file, with Claude settings beside it.`,...Gr.parameters?.docs?.description}}},Kr.parameters={...Kr.parameters,docs:{...Kr.parameters?.docs,source:{originalSource:`{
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
}`,...Kr.parameters?.docs?.source},description:{story:`hc (herdr-core) isn't installed: a banner says sessions can't start and links to Settings.`,...Kr.parameters?.docs?.description}}},qr.parameters={...qr.parameters,docs:{...qr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("Write a source plugin for Linear issues assigned to me, and turn it on."), toolCall("Write", "~/.docket/source-plugins/linear/plugin.py"), result("Wrote 64 lines"), say("It lists your open Linear issues every 5 minutes. It only reads, reaches api.linear.app, and gets \`LINEAR_API_KEY\`."), approval("docket - enable_plugin", 'source "linear", LINEAR_API_KEY')]
    }
  }),
  play: async ({
    canvasElement
  }) => {
    await userEvent.click(await within(canvasElement).findByText("⚙ Settings"));
    await transcriptsDone();
  }
}`,...qr.parameters?.docs?.source},description:{story:`Settings, with the orchestrator still in the panel: it wrote a plugin and asks before enabling it.`,...qr.parameters?.docs?.description}}},Jr.parameters={...Jr.parameters,docs:{...Jr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.openTabs": JSON.stringify(["docket:web-app", "source:web-app:web-app"]),
      "docket.activeTab": "source:web-app:web-app"
    }
  })
}`,...Jr.parameters?.docs?.source},description:{story:`A source's page, with its sync status.`,...Jr.parameters?.docs?.description}}},Yr.parameters={...Yr.parameters,docs:{...Yr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    storage: {
      ...WEB,
      "docket.openTabs": JSON.stringify(["docket:web-app", "workspace:design-system"]),
      "docket.activeTab": "workspace:design-system"
    }
  })
}`,...Yr.parameters?.docs?.source},description:{story:`A workspace that failed to set up, with its error and Retry.`,...Yr.parameters?.docs?.description}}},Xr.parameters={...Xr.parameters,docs:{...Xr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    state: s => {
      s.items = [];
      s.dockets = [];
      s.sources = [];
    },
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), you("Make a docket for the web app."), toolCall("docket - create_docket", 'name: "web-app"', st => {
        st.dockets.push({
          name: "web-app"
        });
        void emit("dockets-changed");
      }), result('Made docket "web-app"'), say("Docket \`web-app\` is ready. Want me to add a source, such as the repo's GitHub PRs?"), prompt()]
    }
  }),
  play: async () => transcriptsDone()
}`,...Xr.parameters?.docs?.source},description:{story:`No dockets yet: the first-run state. The orchestrator is already there to make the first one.`,...Xr.parameters?.docs?.description}}},Zr.parameters={...Zr.parameters,docs:{...Zr.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    state: s => {
      s.update = {
        state: "available",
        commit: "9f1c2ab",
        count: 7,
        titles: ["Show why a session needs you, and Answer the one that's waiting", "Plan in Claude's plan mode", "Track an item as Brief, Plan, Review", "Show the worker plan as a graph", "Make the worker plan data"]
      };
    },
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), prompt()]
    }
  })
}`,...Zr.parameters?.docs?.source},description:{story:"Something landed on `main`: the popup that offers it.",...Zr.parameters?.docs?.description}}},Qr.parameters={...Qr.parameters,docs:{...Qr.parameters?.docs,source:{originalSource:`{
  ...UpdateAvailable,
  play: async ({
    canvasElement
  }) => {
    const popup = await within(canvasElement).findByRole("status", {
      name: "Update available"
    });
    await userEvent.click(within(popup).getByRole("button", {
      name: "Update"
    }));
    await within(canvasElement).findByRole("status", {
      name: "Updating Docket"
    });
  }
}`,...Qr.parameters?.docs?.source},description:{story:`The update is building, after a click on Update.`,...Qr.parameters?.docs?.description}}},$r.parameters={...$r.parameters,docs:{...$r.parameters?.docs,source:{originalSource:`{
  ...UpdateAvailable,
  play: async ({
    canvasElement
  }) => {
    await userEvent.click(await within(canvasElement).findByRole("button", {
      name: "Later"
    }));
    await within(canvasElement).findByRole("button", {
      name: "Update"
    });
  }
}`,...$r.parameters?.docs?.source},description:{story:`Later folds the popup into a button in the bottom bar.`,...$r.parameters?.docs?.description}}},ei.parameters={...ei.parameters,docs:{...ei.parameters?.docs,source:{originalSource:`{
  parameters: demo({
    state: s => {
      s.update = {
        state: "failed",
        commit: "9f1c2ab",
        message: "==> Building the app\\nerror[E0425]: cannot find value \`stor\` in this scope\\n  --> src/app.rs:228:5\\nerror: could not compile \`docket\` (lib) due to 1 previous error",
        log: "/Users/me/Library/Application Support/dev.docket.app/update.log"
      };
    },
    storage: WEB,
    transcripts: {
      "agent:dk-orchestrator": [welcome(HOME), prompt()]
    }
  })
}`,...ei.parameters?.docs?.source},description:{story:`The new commit didn't build; the app you had keeps running.`,...ei.parameters?.docs?.description}}}})))()}ni();export{Gr as AgentFiles,wr as DeleteSourceApproval,br as DocketOverview,Xr as Empty,Dr as ItemAnswer,Ir as ItemBriefChanged,Br as ItemDoc,Hr as ItemDocHistory,Nr as ItemEndSession,Mr as ItemEndingSession,Wr as ItemFlowThreads,jr as ItemNoSession,Fr as ItemNotStarted,Or as ItemOldSession,kr as ItemOldSessionType,Lr as ItemPlan,Rr as ItemPlanApprovals,Ur as ItemPlanHistory,zr as ItemPlanRunning,Vr as ItemReview,Tr as ItemSession,Er as ItemSessionDialog,Pr as ItemStartOver,Ar as OrchestratorOnItem,Cr as OrchestratorTriageAfter,Sr as OrchestratorTriageBefore,qr as Settings,Kr as SetupNeeded,Jr as SourcePage,Zr as UpdateAvailable,ei as UpdateFailed,$r as UpdateFolded,Qr as Updating,Yr as WorkspaceError,ti as __namedExportsOrder,vr as default};