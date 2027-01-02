import{n as e}from"./rolldown-runtime-Dxh6kD9_.js";import{B as t,V as n,z as r}from"./iframe-Dl8iqc--.js";import{t as i}from"./jsx-runtime-DclU3Yl9.js";import{_ as a,a as o,g as s,h as c,i as l,m as u,n as d,p as f,t as p,v as m}from"./Home-BVBfulk3.js";var h,g,_,v,y,b,x,S,C,w,T,E,D,O,k,A,j,M,N,P,F,I,L,R,z,B,V,H,U,W,G,K;function q(){return(q=e((()=>{c(),m(),d(),o(),n(),h=i(),{fn:g,userEvent:_,within:v}=__STORYBOOK_MODULE_TEST__,y={title:`Components/Pages`,decorators:[e=>(0,h.jsx)(`div`,{style:{height:`100vh`,overflow:`auto`},children:e()})],parameters:{docs:{description:{component:`The main area's pages, each on its own. They load from the fake backend.`}}}},b=r().items,x={render:()=>(0,h.jsx)(s,{name:`web-app`,items:b,onOpen:g(),onGone:g()})},S={render:()=>(0,h.jsx)(s,{name:`api`,items:b,onOpen:g(),onGone:g()})},C={render:()=>(0,h.jsx)(s,{name:`design-reviews`,items:b,onOpen:g(),onGone:g()})},w={...x,parameters:{demo:{state:e=>void(e.dockets.find(e=>e.name===`web-app`).title=`Web app & design`)}},play:async({canvasElement:e})=>{let t=v(e);await t.findByText(/GitHub · every/),await _.click(await t.findByRole(`button`,{name:`Edit`}))}},T={render:()=>(0,h.jsx)(a,{workspace:`notes`,onCreated:g(),onCancel:g()}),play:async({canvasElement:e})=>{let t=v(e);await _.type(await t.findByLabelText(`Name`),`Design PRs & issues`)}},E=(e,t)=>({render:()=>(0,h.jsx)(a,{workspace:`notes`,onCreated:g(),onCancel:g()}),play:async({canvasElement:n})=>{let r=v(n);await _.type(await r.findByLabelText(`Name`),`Bugs`),await _.type(r.getByLabelText(`Repository`),`acme/web-app`),await _.selectOptions(r.getByLabelText(`Query`),`Custom`);let i=r.getByLabelText(`Custom query`);await _.clear(i),await _.type(i,e),await _.click(r.getByRole(`button`,{name:`Test`})),await r.findByText(t)}}),D=E(`is:issue label:bug -label:wontfix`,`First 5 of 12 items`),O={render:()=>(0,h.jsx)(a,{workspace:`notes`,onCreated:g(),onCancel:g()}),play:async({canvasElement:e})=>{let t=v(e);await _.type(await t.findByLabelText(`Name`),`Mine`),await _.type(t.getByLabelText(`Repository`),`acme/web-app`),await _.selectOptions(t.getByLabelText(`Query`),`Custom`),await t.findByLabelText(`Custom query`)}},k=E(`is:issue label:nomatch`,`No items match.`),A=E(`(is:pr label:bug`,/invalid syntax/),j={render:()=>(0,h.jsx)(p,{items:b,onOpen:g()})},M={render:()=>(0,h.jsx)(p,{items:[],onOpen:g()}),parameters:{demo:{state:e=>void Object.assign(e,{items:[],dockets:[],workspaces:[]})}}},N={render:()=>(0,h.jsx)(u,{name:`web-app`,onOpen:g(),onFile:g(),onGone:g()})},P={render:()=>(0,h.jsx)(u,{name:`notes`,onOpen:g(),onFile:g(),onGone:g()}),parameters:{demo:{state:e=>{e.dockets.push(t(`notes`,`launch`,{repo:`acme/launch`,query:`is:issue assignee:@me`},{title:`Launch tasks`}));for(let t of e.items.slice(-2))t.docket={...t.docket,name:`launch`,dirs:[`/Users/demo/Documents/Launch`]}}}}},F={render:()=>(0,h.jsx)(u,{name:`design-system`,onOpen:g(),onFile:g(),onGone:g()})},I={...N,play:async({canvasElement:e})=>{let t=v(e);await _.click(await t.findByRole(`button`,{name:`Edit`})),await t.findByRole(`option`,{name:`careful-build`})}},L=(e,t)=>({render:()=>(0,h.jsx)(l,{onOpen:g(),onFile:g()}),parameters:{demo:{storage:{"docket.settings.section":e},state:t}}}),R=L(`workspaces`),z=L(`agents`),B=L(`plugins`),V=L(`tools`),H={render:()=>(0,h.jsx)(f,{onCreated:g(),onCancel:g()}),play:async({canvasElement:e})=>{let t=v(e);await _.click(await t.findByRole(`button`,{name:`Choose…`})),await t.findByDisplayValue(`mobile-app`)}},U={...L(`workspaces`),play:async({canvasElement:e})=>{let t=v(e),n=(await t.findByRole(`button`,{name:`Design reviews`})).closest(`tr`);await _.click(v(n).getByRole(`button`,{name:`Remove`})),await t.findByText(/web-app is in use by docket web-app, docket Design reviews/)}},W={render:()=>(0,h.jsx)(l,{onOpen:g(),onFile:g()}),parameters:{demo:{storage:{"docket.settings.section":`tools`},state:e=>{let t=t=>e.tools.find(e=>e.name===t);Object.assign(t(`hc`),{path:null,version:null,problem:`Not found on PATH`}),Object.assign(t(`gh`),{problem:"Not logged in to GitHub: run `gh auth login` in a terminal"}),Object.assign(t(`git`),{configured:`/opt/homebrew/bin/git`,path:`/opt/homebrew/Cellar/git/2.52.0/bin/git`,version:`git version 2.52.0`}),e.toolSettings={tools:{git:`/opt/homebrew/bin/git`},extraPath:[`~/.local/bin`]}}}}},G={render:()=>(0,h.jsx)(l,{onOpen:g(),onFile:g()}),parameters:{demo:{storage:{"docket.settings.section":`tools`},state:e=>void(e.toolsPending=[`gh`])}}},K=[`Docket`,`DocketSyncError`,`DocketPaused`,`DocketEdit`,`NewDocket`,`NewDocketTest`,`NewDocketCustom`,`NewDocketTestEmpty`,`NewDocketTestError`,`AllDockets`,`AllDocketsEmpty`,`Workspace`,`WorkspacePlainFolder`,`WorkspaceProblem`,`WorkspaceEdit`,`SettingsWorkspaces`,`SettingsAgents`,`SettingsPlugins`,`SettingsTools`,`NewWorkspace`,`SettingsWorkspaceInUse`,`SettingsToolProblems`,`SettingsToolsChecking`],x.parameters={...x.parameters,docs:{...x.parameters?.docs,source:{originalSource:`{
  render: () => <DocketPage name="web-app" items={items} onOpen={fn()} onGone={fn()} />
}`,...x.parameters?.docs?.source}}},S.parameters={...S.parameters,docs:{...S.parameters?.docs,source:{originalSource:`{
  render: () => <DocketPage name="api" items={items} onOpen={fn()} onGone={fn()} />
}`,...S.parameters?.docs?.source},description:{story:`Its last sync failed.`,...S.parameters?.docs?.description}}},C.parameters={...C.parameters,docs:{...C.parameters?.docs,source:{originalSource:`{
  render: () => <DocketPage name="design-reviews" items={items} onOpen={fn()} onGone={fn()} />
}`,...C.parameters?.docs?.source}}},w.parameters={...w.parameters,docs:{...w.parameters?.docs,source:{originalSource:`{
  ...Docket,
  parameters: {
    demo: {
      state: (s: State) => void (s.dockets.find(d => d.name === "web-app")!.title = "Web app & design")
    }
  },
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await c.findByText(/GitHub · every/);
    await userEvent.click(await c.findByRole("button", {
      name: "Edit"
    }));
  }
}`,...w.parameters?.docs?.source},description:{story:`Changing a docket's name and what it brings in.`,...w.parameters?.docs?.description}}},T.parameters={...T.parameters,docs:{...T.parameters?.docs,source:{originalSource:`{
  render: () => <NewDocketPage workspace="notes" onCreated={fn()} onCancel={fn()} />,
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.type(await c.findByLabelText("Name"), "Design PRs & issues");
  }
}`,...T.parameters?.docs?.source},description:{story:`Adding a docket to a workspace. Any name will do: the id comes from it.`,...T.parameters?.docs?.description}}},D.parameters={...D.parameters,docs:{...D.parameters?.docs,source:{originalSource:`testQuery("is:issue label:bug -label:wontfix", "First 5 of 12 items")`,...D.parameters?.docs?.source}}},O.parameters={...O.parameters,docs:{...O.parameters?.docs,source:{originalSource:`{
  render: () => <NewDocketPage workspace="notes" onCreated={fn()} onCancel={fn()} />,
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.type(await c.findByLabelText("Name"), "Mine");
    await userEvent.type(c.getByLabelText("Repository"), "acme/web-app");
    await userEvent.selectOptions(c.getByLabelText("Query"), "Custom");
    await c.findByLabelText("Custom query");
  }
}`,...O.parameters?.docs?.source},description:{story:`Custom shows the query field, starting from the plugin's custom default.`,...O.parameters?.docs?.description}}},k.parameters={...k.parameters,docs:{...k.parameters?.docs,source:{originalSource:`testQuery("is:issue label:nomatch", "No items match.")`,...k.parameters?.docs?.source},description:{story:`A query that finds nothing.`,...k.parameters?.docs?.description}}},A.parameters={...A.parameters,docs:{...A.parameters?.docs,source:{originalSource:`testQuery("(is:pr label:bug", /invalid syntax/)`,...A.parameters?.docs?.source},description:{story:`A query GitHub rejects: its message, as a sync would show it.`,...A.parameters?.docs?.description}}},j.parameters={...j.parameters,docs:{...j.parameters?.docs,source:{originalSource:`{
  render: () => <AllDocketsPage items={items} onOpen={fn()} />
}`,...j.parameters?.docs?.source},description:{story:`Every workspace and its dockets at a glance.`,...j.parameters?.docs?.description}}},M.parameters={...M.parameters,docs:{...M.parameters?.docs,source:{originalSource:`{
  render: () => <AllDocketsPage items={[]} onOpen={fn()} />,
  parameters: {
    demo: {
      state: (s: State) => void Object.assign(s, {
        items: [],
        dockets: [],
        workspaces: []
      })
    }
  }
}`,...M.parameters?.docs?.source}}},N.parameters={...N.parameters,docs:{...N.parameters?.docs,source:{originalSource:`{
  render: () => <WorkspacePage name="web-app" onOpen={fn()} onFile={fn()} onGone={fn()} />
}`,...N.parameters?.docs?.source}}},P.parameters={...P.parameters,docs:{...P.parameters?.docs,source:{originalSource:`{
  render: () => <WorkspacePage name="notes" onOpen={fn()} onFile={fn()} onGone={fn()} />,
  parameters: {
    demo: {
      state: (s: State) => {
        s.dockets.push(docket("notes", "launch", {
          repo: "acme/launch",
          query: "is:issue assignee:@me"
        }, {
          title: "Launch tasks"
        }));
        for (const i of s.items.slice(-2)) i.docket = {
          ...i.docket!,
          name: "launch",
          dirs: ["/Users/demo/Documents/Launch"]
        };
      }
    }
  }
}`,...P.parameters?.docs?.source},description:{story:`Its folder isn't a git repo, so the two items open there share it.`,...P.parameters?.docs?.description}}},F.parameters={...F.parameters,docs:{...F.parameters?.docs,source:{originalSource:`{
  render: () => <WorkspacePage name="design-system" onOpen={fn()} onFile={fn()} onGone={fn()} />
}`,...F.parameters?.docs?.source},description:{story:`Its folder is gone.`,...F.parameters?.docs?.description}}},I.parameters={...I.parameters,docs:{...I.parameters?.docs,source:{originalSource:`{
  ...Workspace,
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("button", {
      name: "Edit"
    }));
    await c.findByRole("option", {
      name: "careful-build"
    });
  }
}`,...I.parameters?.docs?.source}}},R.parameters={...R.parameters,docs:{...R.parameters?.docs,source:{originalSource:`settings("workspaces")`,...R.parameters?.docs?.source}}},z.parameters={...z.parameters,docs:{...z.parameters?.docs,source:{originalSource:`settings("agents")`,...z.parameters?.docs?.source}}},B.parameters={...B.parameters,docs:{...B.parameters?.docs,source:{originalSource:`settings("plugins")`,...B.parameters?.docs?.source}}},V.parameters={...V.parameters,docs:{...V.parameters?.docs,source:{originalSource:`settings("tools")`,...V.parameters?.docs?.source}}},H.parameters={...H.parameters,docs:{...H.parameters?.docs,source:{originalSource:`{
  render: () => <NewWorkspacePage onCreated={fn()} onCancel={fn()} />,
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("button", {
      name: "Choose…"
    }));
    await c.findByDisplayValue("mobile-app");
  }
}`,...H.parameters?.docs?.source},description:{story:`Adding a workspace: pick its folder, and it's called what the folder is.`,...H.parameters?.docs?.description}}},U.parameters={...U.parameters,docs:{...U.parameters?.docs,source:{originalSource:`{
  ...settings("workspaces"),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    const row = (await c.findByRole("button", {
      name: "Design reviews"
    })).closest("tr") as HTMLElement;
    await userEvent.click(within(row).getByRole("button", {
      name: "Remove"
    }));
    await c.findByText(/web-app is in use by docket web-app, docket Design reviews/);
  }
}`,...U.parameters?.docs?.source},description:{story:`Removing a workspace that has dockets is refused, and says which.`,...U.parameters?.docs?.description}}},W.parameters={...W.parameters,docs:{...W.parameters?.docs,source:{originalSource:`{
  render: () => <SettingsPage onOpen={fn()} onFile={fn()} />,
  parameters: {
    demo: {
      storage: {
        "docket.settings.section": "tools"
      },
      state: (s: State) => {
        const t = (n: string) => s.tools.find(x => x.name === n)!;
        Object.assign(t("hc"), {
          path: null,
          version: null,
          problem: "Not found on PATH"
        });
        Object.assign(t("gh"), {
          problem: "Not logged in to GitHub: run \`gh auth login\` in a terminal"
        });
        Object.assign(t("git"), {
          configured: "/opt/homebrew/bin/git",
          path: "/opt/homebrew/Cellar/git/2.52.0/bin/git",
          version: "git version 2.52.0"
        });
        s.toolSettings = {
          tools: {
            git: "/opt/homebrew/bin/git"
          },
          extraPath: ["~/.local/bin"]
        };
      }
    }
  }
}`,...W.parameters?.docs?.source},description:{story:`Settings → Tools on a Mac that isn't set up: hc missing, gh not logged in, git and an extra
PATH folder set by hand.`,...W.parameters?.docs?.description}}},G.parameters={...G.parameters,docs:{...G.parameters?.docs,source:{originalSource:`{
  render: () => <SettingsPage onOpen={fn()} onFile={fn()} />,
  parameters: {
    demo: {
      storage: {
        "docket.settings.section": "tools"
      },
      state: (s: State) => void (s.toolsPending = ["gh"])
    }
  }
}`,...G.parameters?.docs?.source},description:{story:`Settings → Tools mid-check: every row is listed, and gh's GitHub login check (a network call) is
still running.`,...G.parameters?.docs?.description}}}})))()}q();export{j as AllDockets,M as AllDocketsEmpty,x as Docket,w as DocketEdit,C as DocketPaused,S as DocketSyncError,T as NewDocket,O as NewDocketCustom,D as NewDocketTest,k as NewDocketTestEmpty,A as NewDocketTestError,H as NewWorkspace,z as SettingsAgents,B as SettingsPlugins,W as SettingsToolProblems,V as SettingsTools,G as SettingsToolsChecking,U as SettingsWorkspaceInUse,R as SettingsWorkspaces,N as Workspace,I as WorkspaceEdit,P as WorkspacePlainFolder,F as WorkspaceProblem,K as __namedExportsOrder,y as default};