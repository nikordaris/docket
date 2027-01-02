import{n as e}from"./rolldown-runtime-Dxh6kD9_.js";import{H as t,R as n,V as r,W as i,z as a}from"./iframe-B0Nes0uF.js";import{t as o}from"./jsx-runtime-DclU3Yl9.js";import{n as s,r as c}from"./Queue-DQmSWL_e.js";var l,u,d,f,p,m,h,g,_,v,y,b,x,S,C,w,T,E,D,O,k,A,j,M,N,P;function F(){return(F=e((()=>{c(),r(),l=o(),{fn:u}=__STORYBOOK_MODULE_TEST__,d={title:`Components/Queue`,component:s,decorators:[e=>(0,l.jsx)(`div`,{style:{width:320,height:`100vh`,display:`flex`,flexDirection:`column`},children:e()})],args:{onDocket:u(),onWorkspace:u(),onNewDocket:u(),onSelect:u(),home:!0,selected:null},parameters:{docs:{description:{component:`The docket panel's queue: each workspace as one list of the items its dockets bring in, with its
own search, status pick and source chips.`}}}},f=a(),p=f.items[1],m=[...f.items,{...p,slug:`design-review-41`,id:`acme/design-system#41`,title:`Tokens: new spacing scale`,updatedAt:new Date(Date.now()-3e6).toISOString(),docket:{name:`design-reviews`,cwd:``,dirs:[]},tags:{...p.tags,url:`https://github.com/acme/design-system/pull/41`}}],h=`docket.filters.web-app`,g=`docket.filtersOpen`,_={args:{items:m,workspaces:f.workspaces,dockets:f.dockets,docket:`web-app`}},v={args:{items:f.items,workspaces:f.workspaces,dockets:f.dockets,docket:`web-app`,home:!1,selected:i(f,`Checkout`)}},y={args:{items:f.items,workspaces:f.workspaces,dockets:f.dockets,docket:`web-app`,states:[{agent:`dk-checkout`,slug:i(f,`Checkout`),status:`blocked`,kind:`permission`,msg:`Bash(npm test -- cart)`},{agent:`dk-rate-limit`,slug:i(f,`Rate-limit`),status:`blocked`,kind:`question`}]}},b=(e={})=>({started:!0,briefSubmitted:!0,plan:!0,doc:!1,approved:!1,accepted:!1,...e}),x={args:{items:f.items,workspaces:f.workspaces,dockets:f.dockets,docket:`web-app`,progress:{[i(f,`Checkout`)]:b({approved:!0}),[i(f,`Rate-limit`)]:b(),[i(f,`Search results`)]:b({approved:!0,doc:!0}),[i(f,`README`)]:b({approved:!0,doc:!0,accepted:!0})},states:[{agent:`dk-checkout`,slug:i(f,`Checkout`),status:`working`}]}},S={args:{items:f.items,workspaces:f.workspaces,dockets:f.dockets,docket:`web-app`,progress:{[i(f,`Checkout`)]:b({approved:!0,doc:!0}),[i(f,`Search results`)]:b({approved:!0,doc:!0,accepted:!0}),[i(f,`README`)]:b({approved:!0,doc:!0,accepted:!0})},code:{[i(f,`Checkout`)]:n(`checkout-keep-cart`,{prs:[t(`acme/web-app`,431,`Keep the cart`,{ci:{state:`failing`,failing:[{name:`test`}]}})]}),[i(f,`Search results`)]:n(`search-results`,{upstream:void 0}),[i(f,`README`)]:n(`readme`,{prs:[t(`acme/web-app`,440,`README`,{ci:{state:`pending`,failing:[]}})]})}}},C={args:{items:m,workspaces:f.workspaces,dockets:f.dockets,docket:`web-app`},beforeEach:()=>(localStorage.setItem(h,JSON.stringify({q:`tokens`,status:``,sources:[`design-reviews`]})),localStorage.setItem(g,JSON.stringify([`web-app`])),()=>{localStorage.removeItem(h),localStorage.removeItem(g)})},w={args:{items:[...m,{...p,slug:`design-review-38`,id:`acme/design-system#38`,title:`Retire the old button`,status:`done`,docket:{name:`design-reviews`,cwd:``,dirs:[]}},{...p,slug:`design-review-35`,id:`acme/design-system#35`,title:`Dark mode for charts`,status:`declined`,docket:{name:`design-reviews`,cwd:``,dirs:[]}}],workspaces:f.workspaces,dockets:f.dockets,docket:`web-app`},beforeEach:()=>(localStorage.setItem(h,JSON.stringify({q:``,status:`all`,sources:[],sort:`status`})),localStorage.setItem(g,JSON.stringify([`web-app`])),()=>{localStorage.removeItem(h),localStorage.removeItem(g)})},T=w.args.items,E=[e=>(0,l.jsx)(`div`,{style:{width:1e3,height:`100vh`,display:`flex`,flexDirection:`column`},children:e()})],D=()=>(localStorage.setItem(h,JSON.stringify({q:``,status:`all`,sources:[],sort:`status`})),()=>localStorage.removeItem(h)),O={decorators:E,args:{items:m,workspaces:f.workspaces,dockets:f.dockets,docket:`web-app`,layout:`board`}},k={decorators:E,args:{...O.args,home:!1,selected:i(f,`Checkout`)}},A={decorators:E,args:{...O.args,states:y.args.states,progress:x.args.progress}},j={decorators:E,args:{...O.args,items:T},beforeEach:D},M={decorators:E,args:{...O.args,items:T},beforeEach:()=>(localStorage.setItem(h,JSON.stringify({q:``,status:`triage`,sources:[],sort:`status`})),()=>localStorage.removeItem(h))},N={args:{items:[],workspaces:[],dockets:[],docket:``}},P=[`Docket`,`ItemSelected`,`NeedsYou`,`Attention`,`CodeNeedsYou`,`Filtered`,`ByStatus`,`Board`,`BoardSelected`,`BoardNeedsYou`,`BoardEverything`,`BoardFilteredStatus`,`Empty`],_.parameters={..._.parameters,docs:{..._.parameters?.docs,source:{originalSource:`{
  args: {
    items,
    workspaces: s.workspaces,
    dockets: s.dockets,
    docket: "web-app"
  }
}`,..._.parameters?.docs?.source}}},v.parameters={...v.parameters,docs:{...v.parameters?.docs,source:{originalSource:`{
  args: {
    items: s.items,
    workspaces: s.workspaces,
    dockets: s.dockets,
    docket: "web-app",
    home: false,
    selected: slugOf(s, "Checkout")
  }
}`,...v.parameters?.docs?.source},description:{story:"An item picked: its tags, `edit tags` and its status.",...v.parameters?.docs?.description}}},y.parameters={...y.parameters,docs:{...y.parameters?.docs,source:{originalSource:`{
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
}`,...y.parameters?.docs?.source},description:{story:`Items whose session waits on a dialog: a "needs you" line on each, with Claude's reason.`,...y.parameters?.docs?.description}}},x.parameters={...x.parameters,docs:{...x.parameters?.docs,source:{originalSource:`{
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
}`,...x.parameters?.docs?.source},description:{story:`Each item's attention status, from its docs and its sessions: running, needs you (a dialog, or
a plan to approve), ready to verify, blocked externally (accepted, waiting on GitHub). Items
not started show none, and done ones only their status.`,...x.parameters?.docs?.description}}},S.parameters={...S.parameters,docs:{...S.parameters?.docs,source:{originalSource:`{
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
}`,...S.parameters?.docs?.source},description:{story:`Items whose code needs you, each with its reason: CI failed on one, accepted work never pushed on
another. A pull request waiting on review stays quiet (blocked externally).`,...S.parameters?.docs?.description}}},C.parameters={...C.parameters,docs:{...C.parameters?.docs,source:{originalSource:`{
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
}`,...C.parameters?.docs?.source},description:{story:`A workspace narrowed to one source and searched, its filters open: the other workspaces keep their own, closed.`,...C.parameters?.docs?.description}}},w.parameters={...w.parameters,docs:{...w.parameters?.docs,source:{originalSource:`{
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
}`,...w.parameters?.docs?.source},description:{story:`Everything picked, grouped by status in process order from the bottom: triage last, then todo
and in progress above it; done and declined on top, folded, so the archive doesn't crowd out
active items.`,...w.parameters?.docs?.description}}},O.parameters={...O.parameters,docs:{...O.parameters?.docs,source:{originalSource:`{
  decorators: wide,
  args: {
    items,
    workspaces: s.workspaces,
    dockets: s.dockets,
    docket: "web-app",
    layout: "board"
  }
}`,...O.parameters?.docs?.source},description:{story:`The wide panel: a column per Docket status but declined (the archive: a card's status pick
declines it), left to right in process order, a lane per workspace. With the default filter,
done is an empty drop target that says the filter hides it.`,...O.parameters?.docs?.description}}},k.parameters={...k.parameters,docs:{...k.parameters?.docs,source:{originalSource:`{
  decorators: wide,
  args: {
    ...Board.args,
    home: false,
    selected: slugOf(s, "Checkout")
  }
}`,...k.parameters?.docs?.source},description:{story:"A card picked: its tags, `edit tags` and status pick, as on a list row.",...k.parameters?.docs?.description}}},A.parameters={...A.parameters,docs:{...A.parameters?.docs,source:{originalSource:`{
  decorators: wide,
  args: {
    ...Board.args,
    states: NeedsYou.args!.states,
    progress: Attention.args!.progress
  }
}`,...A.parameters?.docs?.source},description:{story:`Cards carry the list's "needs you" lines and attention badges.`,...A.parameters?.docs?.description}}},j.parameters={...j.parameters,docs:{...j.parameters?.docs,source:{originalSource:`{
  decorators: wide,
  args: {
    ...Board.args,
    items: everything
  },
  beforeEach: allPicked
}`,...j.parameters?.docs?.source},description:{story:`Everything picked: done fills in; declined items still have no column.`,...j.parameters?.docs?.description}}},M.parameters={...M.parameters,docs:{...M.parameters?.docs,source:{originalSource:`{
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
}`,...M.parameters?.docs?.source},description:{story:`The status pick on one status: every other column is an empty drop target.`,...M.parameters?.docs?.description}}},N.parameters={...N.parameters,docs:{...N.parameters?.docs,source:{originalSource:`{
  args: {
    items: [],
    workspaces: [],
    dockets: [],
    docket: ALL_DOCKETS
  }
}`,...N.parameters?.docs?.source}}}})))()}F();export{x as Attention,O as Board,j as BoardEverything,M as BoardFilteredStatus,A as BoardNeedsYou,k as BoardSelected,w as ByStatus,S as CodeNeedsYou,_ as Docket,N as Empty,C as Filtered,v as ItemSelected,y as NeedsYou,P as __namedExportsOrder,d as default};