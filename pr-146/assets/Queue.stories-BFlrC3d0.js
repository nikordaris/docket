import{n as e}from"./rolldown-runtime-Dxh6kD9_.js";import{H as t,R as n,V as r,W as i,z as a}from"./iframe-D-nGUomB.js";import{t as o}from"./jsx-runtime-DclU3Yl9.js";import{n as s,r as c}from"./Queue-Dn2Hhs7K.js";var l,u,d,f,p,m,h,g,_,v,y,b,x,S,C,w,T,E,D,O,k,A,j,M,N,P,F,I,L,R,z,B,V;function H(){return(H=e((()=>{c(),r(),l=o(),{fn:u,userEvent:d,within:f}=__STORYBOOK_MODULE_TEST__,p={title:`Components/Queue`,component:s,decorators:[e=>(0,l.jsx)(`div`,{style:{width:320,height:`100vh`,display:`flex`,flexDirection:`column`},children:e()})],args:{onDocket:u(),onWorkspace:u(),onNewDocket:u(),onSelect:u(),home:!0,selected:null},parameters:{docs:{description:{component:`The docket panel's queue: each workspace as one list of the items its dockets bring in, with its
own search, status pick and source chips.`}}}},m=a(),h=m.items[1],g=[...m.items,{...h,slug:`design-review-41`,id:`acme/design-system#41`,title:`Tokens: new spacing scale`,updatedAt:new Date(Date.now()-3e6).toISOString(),docket:{name:`design-reviews`,cwd:``,dirs:[]},tags:{...h.tags,url:`https://github.com/acme/design-system/pull/41`}}],_=`docket.filters.web-app`,v=`docket.filtersOpen`,y={args:{items:g,workspaces:m.workspaces,dockets:m.dockets,docket:`web-app`}},b={args:{items:m.items,workspaces:m.workspaces,dockets:m.dockets,docket:`web-app`,home:!1,selected:i(m,`Checkout`)}},x={args:{items:m.items,workspaces:m.workspaces,dockets:m.dockets,docket:`web-app`,states:[{agent:`dk-checkout`,slug:i(m,`Checkout`),status:`blocked`,kind:`permission`,msg:`Bash(npm test -- cart)`},{agent:`dk-rate-limit`,slug:i(m,`Rate-limit`),status:`blocked`,kind:`question`}]}},S=(e={})=>({started:!0,briefSubmitted:!0,plan:!0,doc:!1,approved:!1,accepted:!1,...e}),C={args:{items:m.items,workspaces:m.workspaces,dockets:m.dockets,docket:`web-app`,progress:{[i(m,`Checkout`)]:S({approved:!0}),[i(m,`Rate-limit`)]:S(),[i(m,`Search results`)]:S({approved:!0,doc:!0}),[i(m,`README`)]:S({approved:!0,doc:!0,accepted:!0})},states:[{agent:`dk-checkout`,slug:i(m,`Checkout`),status:`working`}]}},w={args:{items:m.items,workspaces:m.workspaces,dockets:m.dockets,docket:`web-app`,progress:{[i(m,`Checkout`)]:S({approved:!0,doc:!0}),[i(m,`Search results`)]:S({approved:!0,doc:!0,accepted:!0}),[i(m,`README`)]:S({approved:!0,doc:!0,accepted:!0})},code:{[i(m,`Checkout`)]:n(`checkout-keep-cart`,{prs:[t(`acme/web-app`,431,`Keep the cart`,{ci:{state:`failing`,failing:[{name:`test`}]}})]}),[i(m,`Search results`)]:n(`search-results`,{upstream:void 0}),[i(m,`README`)]:n(`readme`,{prs:[t(`acme/web-app`,440,`README`,{ci:{state:`pending`,failing:[]}})]})}}},T={args:{items:g,workspaces:m.workspaces,dockets:m.dockets,docket:`web-app`},beforeEach:()=>(localStorage.setItem(_,JSON.stringify({q:`tokens`,status:``,sources:[`design-reviews`]})),localStorage.setItem(v,JSON.stringify([`web-app`])),()=>{localStorage.removeItem(_),localStorage.removeItem(v)})},E={args:{items:[...g,{...h,slug:`design-review-38`,id:`acme/design-system#38`,title:`Retire the old button`,status:`done`,docket:{name:`design-reviews`,cwd:``,dirs:[]}},{...h,slug:`design-review-35`,id:`acme/design-system#35`,title:`Dark mode for charts`,status:`declined`,docket:{name:`design-reviews`,cwd:``,dirs:[]}}],workspaces:m.workspaces,dockets:m.dockets,docket:`web-app`},beforeEach:()=>(localStorage.setItem(_,JSON.stringify({q:``,status:`all`,sources:[],sort:`status`})),localStorage.setItem(v,JSON.stringify([`web-app`])),()=>{localStorage.removeItem(_),localStorage.removeItem(v)})},D=E.args.items,O=[e=>(0,l.jsx)(`div`,{style:{width:1e3,height:`100vh`,display:`flex`,flexDirection:`column`},children:e()})],k=()=>(localStorage.setItem(_,JSON.stringify({q:``,status:`all`,sources:[],sort:`status`})),()=>localStorage.removeItem(_)),A={decorators:O,args:{items:g,workspaces:m.workspaces,dockets:m.dockets,docket:`web-app`,layout:`board`}},j={decorators:O,args:{...A.args,home:!1,selected:i(m,`Checkout`)}},M={decorators:O,args:{...A.args,states:x.args.states,progress:C.args.progress}},N={decorators:O,args:{...A.args,items:D},beforeEach:k},P={decorators:O,args:{...A.args,items:D},beforeEach:()=>(localStorage.setItem(_,JSON.stringify({q:``,status:`triage`,sources:[],sort:`status`})),()=>localStorage.removeItem(_))},F={args:{items:[],workspaces:[],dockets:[],docket:``}},I={args:{items:g,workspaces:m.workspaces,dockets:m.dockets,docket:`web-app`}},L=e=>async({canvasElement:t})=>{await d.click(f(t).getByRole(`button`,{name:`Sync ${e}'s dockets now`}))},R={...I,parameters:{demo:{state:e=>void(e.syncs={"web-app":{delayMs:1/0}})}},play:L(`web-app`)},z={...I,parameters:{demo:{state:e=>void(e.syncs={"web-app":{report:{added:2,updated:0,closed:1}}})}},play:async e=>{await L(`web-app`)(e),await f(e.canvasElement).findByText(`2 new, 1 closed`)}},B={...I,parameters:{demo:{state:e=>void(e.syncs={api:{error:`gh: HTTP 502 from api.github.com (retrying in 5m)`}})}},play:async e=>{await L(`api`)(e),await f(e.canvasElement).findByRole(`button`,{name:`Close api's sync errors`})}},V=[`Docket`,`ItemSelected`,`NeedsYou`,`Attention`,`CodeNeedsYou`,`Filtered`,`ByStatus`,`Board`,`BoardSelected`,`BoardNeedsYou`,`BoardEverything`,`BoardFilteredStatus`,`Empty`,`RefreshIdle`,`RefreshSyncing`,`RefreshFinished`,`RefreshError`],y.parameters={...y.parameters,docs:{...y.parameters?.docs,source:{originalSource:`{
  args: {
    items,
    workspaces: s.workspaces,
    dockets: s.dockets,
    docket: "web-app"
  }
}`,...y.parameters?.docs?.source}}},b.parameters={...b.parameters,docs:{...b.parameters?.docs,source:{originalSource:`{
  args: {
    items: s.items,
    workspaces: s.workspaces,
    dockets: s.dockets,
    docket: "web-app",
    home: false,
    selected: slugOf(s, "Checkout")
  }
}`,...b.parameters?.docs?.source},description:{story:"An item picked: its tags, `edit tags` and its status.",...b.parameters?.docs?.description}}},x.parameters={...x.parameters,docs:{...x.parameters?.docs,source:{originalSource:`{
  args: {
    items: s.items,
    workspaces: s.workspaces,
    dockets: s.dockets,
    docket: "web-app",
    states: [{
      agent: "dk-checkout",
      slug: slugOf(s, "Checkout"),
      status: "blocked",
      kind: "permission",
      msg: "Bash(npm test -- cart)"
    }, {
      agent: "dk-rate-limit",
      slug: slugOf(s, "Rate-limit"),
      status: "blocked",
      kind: "question"
    }]
  }
}`,...x.parameters?.docs?.source},description:{story:`Items whose session waits on a dialog: a "needs you" line on each, with Claude's reason.`,...x.parameters?.docs?.description}}},C.parameters={...C.parameters,docs:{...C.parameters?.docs,source:{originalSource:`{
  args: {
    items: s.items,
    workspaces: s.workspaces,
    dockets: s.dockets,
    docket: "web-app",
    progress: {
      [slugOf(s, "Checkout")]: progress({
        approved: true
      }),
      [slugOf(s, "Rate-limit")]: progress(),
      [slugOf(s, "Search results")]: progress({
        approved: true,
        doc: true
      }),
      [slugOf(s, "README")]: progress({
        approved: true,
        doc: true,
        accepted: true
      })
    },
    states: [{
      agent: "dk-checkout",
      slug: slugOf(s, "Checkout"),
      status: "working"
    }]
  }
}`,...C.parameters?.docs?.source},description:{story:`Each item's attention status, from its docs and its sessions: running, needs you (a dialog, or
a plan to approve), ready to verify, blocked externally (accepted, waiting on GitHub). Items
not started show none, and done ones only their status.`,...C.parameters?.docs?.description}}},w.parameters={...w.parameters,docs:{...w.parameters?.docs,source:{originalSource:`{
  args: {
    items: s.items,
    workspaces: s.workspaces,
    dockets: s.dockets,
    docket: "web-app",
    progress: {
      [slugOf(s, "Checkout")]: progress({
        approved: true,
        doc: true
      }),
      [slugOf(s, "Search results")]: progress({
        approved: true,
        doc: true,
        accepted: true
      }),
      [slugOf(s, "README")]: progress({
        approved: true,
        doc: true,
        accepted: true
      })
    },
    code: {
      [slugOf(s, "Checkout")]: codeState("checkout-keep-cart", {
        prs: [pullRequest("acme/web-app", 431, "Keep the cart", {
          ci: {
            state: "failing",
            failing: [{
              name: "test"
            }]
          }
        })]
      }),
      [slugOf(s, "Search results")]: codeState("search-results", {
        upstream: undefined
      }),
      [slugOf(s, "README")]: codeState("readme", {
        prs: [pullRequest("acme/web-app", 440, "README", {
          ci: {
            state: "pending",
            failing: []
          }
        })]
      })
    }
  }
}`,...w.parameters?.docs?.source},description:{story:`Items whose code needs you, each with its reason: CI failed on one, accepted work never pushed on
another. A pull request waiting on review stays quiet (blocked externally).`,...w.parameters?.docs?.description}}},T.parameters={...T.parameters,docs:{...T.parameters?.docs,source:{originalSource:`{
  args: {
    items,
    workspaces: s.workspaces,
    dockets: s.dockets,
    docket: "web-app"
  },
  beforeEach: () => {
    localStorage.setItem(FILTER_KEY, JSON.stringify({
      q: "tokens",
      status: "",
      sources: ["design-reviews"]
    }));
    localStorage.setItem(OPEN_KEY, JSON.stringify(["web-app"]));
    return () => {
      localStorage.removeItem(FILTER_KEY);
      localStorage.removeItem(OPEN_KEY);
    };
  }
}`,...T.parameters?.docs?.source},description:{story:`A workspace narrowed to one source and searched, its filters open: the other workspaces keep their own, closed.`,...T.parameters?.docs?.description}}},E.parameters={...E.parameters,docs:{...E.parameters?.docs,source:{originalSource:`{
  args: {
    items: [...items, {
      ...review,
      slug: "design-review-38",
      id: "acme/design-system#38",
      title: "Retire the old button",
      status: "done",
      docket: {
        name: "design-reviews",
        cwd: "",
        dirs: []
      }
    }, {
      ...review,
      slug: "design-review-35",
      id: "acme/design-system#35",
      title: "Dark mode for charts",
      status: "declined",
      docket: {
        name: "design-reviews",
        cwd: "",
        dirs: []
      }
    }],
    workspaces: s.workspaces,
    dockets: s.dockets,
    docket: "web-app"
  },
  beforeEach: () => {
    localStorage.setItem(FILTER_KEY, JSON.stringify({
      q: "",
      status: "all",
      sources: [],
      sort: "status"
    }));
    localStorage.setItem(OPEN_KEY, JSON.stringify(["web-app"]));
    return () => {
      localStorage.removeItem(FILTER_KEY);
      localStorage.removeItem(OPEN_KEY);
    };
  }
}`,...E.parameters?.docs?.source},description:{story:`Everything picked, grouped by status in process order from the bottom: triage last, then todo
and in progress above it; done and declined on top, folded, so the archive doesn't crowd out
active items.`,...E.parameters?.docs?.description}}},A.parameters={...A.parameters,docs:{...A.parameters?.docs,source:{originalSource:`{
  decorators: wide,
  args: {
    items,
    workspaces: s.workspaces,
    dockets: s.dockets,
    docket: "web-app",
    layout: "board"
  }
}`,...A.parameters?.docs?.source},description:{story:`The wide panel: a column per Docket status but declined (the archive: a card's status pick
declines it), left to right in process order, a lane per workspace. With the default filter,
done is an empty drop target that says the filter hides it.`,...A.parameters?.docs?.description}}},j.parameters={...j.parameters,docs:{...j.parameters?.docs,source:{originalSource:`{
  decorators: wide,
  args: {
    ...Board.args,
    home: false,
    selected: slugOf(s, "Checkout")
  }
}`,...j.parameters?.docs?.source},description:{story:"A card picked: its tags, `edit tags` and status pick, as on a list row.",...j.parameters?.docs?.description}}},M.parameters={...M.parameters,docs:{...M.parameters?.docs,source:{originalSource:`{
  decorators: wide,
  args: {
    ...Board.args,
    states: NeedsYou.args!.states,
    progress: Attention.args!.progress
  }
}`,...M.parameters?.docs?.source},description:{story:`Cards carry the list's "needs you" lines and attention badges.`,...M.parameters?.docs?.description}}},N.parameters={...N.parameters,docs:{...N.parameters?.docs,source:{originalSource:`{
  decorators: wide,
  args: {
    ...Board.args,
    items: everything
  },
  beforeEach: allPicked
}`,...N.parameters?.docs?.source},description:{story:`Everything picked: done fills in; declined items still have no column.`,...N.parameters?.docs?.description}}},P.parameters={...P.parameters,docs:{...P.parameters?.docs,source:{originalSource:`{
  decorators: wide,
  args: {
    ...Board.args,
    items: everything
  },
  beforeEach: () => {
    localStorage.setItem(FILTER_KEY, JSON.stringify({
      q: "",
      status: "triage",
      sources: [],
      sort: "status"
    }));
    return () => localStorage.removeItem(FILTER_KEY);
  }
}`,...P.parameters?.docs?.source},description:{story:`The status pick on one status: every other column is an empty drop target.`,...P.parameters?.docs?.description}}},F.parameters={...F.parameters,docs:{...F.parameters?.docs,source:{originalSource:`{
  args: {
    items: [],
    workspaces: [],
    dockets: [],
    docket: ALL_DOCKETS
  }
}`,...F.parameters?.docs?.source}}},I.parameters={...I.parameters,docs:{...I.parameters?.docs,source:{originalSource:`{
  args: {
    items,
    workspaces: s.workspaces,
    dockets: s.dockets,
    docket: "web-app"
  }
}`,...I.parameters?.docs?.source},description:{story:`The workspace headers' controls: filter, refresh (sync the workspace's dockets now) and new
docket, one set of icon buttons. web-app's refresh skips its paused docket, Design reviews.`,...I.parameters?.docs?.description}}},R.parameters={...R.parameters,docs:{...R.parameters?.docs,source:{originalSource:`{
  ...RefreshIdle,
  parameters: {
    demo: {
      state: (st: State) => void (st.syncs = {
        "web-app": {
          delayMs: Infinity
        }
      })
    }
  },
  play: refresh("web-app")
}`,...R.parameters?.docs?.source},description:{story:`Refreshing: the icon spins and the button is disabled until every sync finishes.`,...R.parameters?.docs?.description}}},z.parameters={...z.parameters,docs:{...z.parameters?.docs,source:{originalSource:`{
  ...RefreshIdle,
  parameters: {
    demo: {
      state: (st: State) => void (st.syncs = {
        "web-app": {
          report: {
            added: 2,
            updated: 0,
            closed: 1
          }
        }
      })
    }
  },
  play: async ctx => {
    await refresh("web-app")!(ctx);
    await within(ctx.canvasElement).findByText("2 new, 1 closed");
  }
}`,...z.parameters?.docs?.source},description:{story:`A refresh finished: what came in, under the header, for a few seconds.`,...z.parameters?.docs?.description}}},B.parameters={...B.parameters,docs:{...B.parameters?.docs,source:{originalSource:`{
  ...RefreshIdle,
  parameters: {
    demo: {
      state: (st: State) => void (st.syncs = {
        api: {
          error: "gh: HTTP 502 from api.github.com (retrying in 5m)"
        }
      })
    }
  },
  play: async ctx => {
    await refresh("api")!(ctx);
    await within(ctx.canvasElement).findByRole("button", {
      name: "Close api's sync errors"
    });
  }
}`,...B.parameters?.docs?.source},description:{story:`A refresh whose sync failed: the docket and its error, until closed with ×.`,...B.parameters?.docs?.description}}}})))()}H();export{C as Attention,A as Board,N as BoardEverything,P as BoardFilteredStatus,M as BoardNeedsYou,j as BoardSelected,E as ByStatus,w as CodeNeedsYou,y as Docket,F as Empty,T as Filtered,b as ItemSelected,x as NeedsYou,B as RefreshError,z as RefreshFinished,I as RefreshIdle,R as RefreshSyncing,V as __namedExportsOrder,p as default};