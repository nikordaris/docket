import{n as e}from"./rolldown-runtime-Dxh6kD9_.js";import{G as t,W as n}from"./iframe-DhBzNl22.js";import{t as r}from"./jsx-runtime-DclU3Yl9.js";import{c as i,d as a,f as o,l as s,m as c,n as l,p as u,r as d,u as f}from"./Settings-DD9RE8Fq.js";var p,m,h,g,_,v,y,b,x,S,C,w,T,E,D,O,k,A,j,M,N,P,F,I,L,R,z,B,V,H;function U(){return(U=e((()=>{o(),c(),f(),d(),t(),p=r(),{fn:m,userEvent:h,within:g}=__STORYBOOK_MODULE_TEST__,_={title:`Components/Pages`,decorators:[e=>(0,p.jsx)(`div`,{style:{height:`100vh`,overflow:`auto`},children:e()})],parameters:{docs:{description:{component:`The main area's pages, each on its own. They load from the fake backend.`}}}},v=n().items,y={render:()=>(0,p.jsx)(i,{name:`web-app`,items:v,onOpen:m(),onGone:m()})},b={render:()=>(0,p.jsx)(i,{name:`api`,items:v,onOpen:m(),onGone:m()})},x={render:()=>(0,p.jsx)(i,{name:`web-app`,items:v,onOpen:m(),onGone:m()}),parameters:{demo:{state:e=>void(e.dockets.find(e=>e.name===`web-app`).title=`Web app & design`)}},play:async({canvasElement:e})=>{let t=g(e);await h.click(await t.findByRole(`button`,{name:`Rename`}))}},S={render:()=>(0,p.jsx)(s,{onCreated:m(),onCancel:m()})},C={render:()=>(0,p.jsx)(a,{docket:`web-app`,name:`web-app`,onOpen:m(),onDocket:m(),onGone:m()})},w={render:()=>(0,p.jsx)(a,{docket:`api`,name:`api`,onOpen:m(),onDocket:m(),onGone:m()})},T={render:()=>(0,p.jsx)(a,{docket:`web-app`,name:null,onOpen:m(),onDocket:m(),onGone:m()})},E={...T,play:async({canvasElement:e})=>{let t=g(e);await h.type(await t.findByLabelText(`Name`),`Design PRs & issues`)}},D={render:()=>(0,p.jsx)(a,{docket:`web-app`,name:`web-app`,onOpen:m(),onDocket:m(),onGone:m()}),play:async({canvasElement:e})=>{let t=g(e);await h.click(await t.findByRole(`button`,{name:`Edit`})),await t.findByRole(`option`,{name:`Design system`})}},O={render:()=>(0,p.jsx)(u,{name:`web-app`,onFile:m(),onGone:m()})},k={render:()=>(0,p.jsx)(u,{name:`notes`,onFile:m(),onGone:m()})},A={render:()=>(0,p.jsx)(u,{name:`design-system`,onFile:m(),onGone:m()})},j={...O,play:async({canvasElement:e})=>{let t=g(e);await h.click(await t.findByRole(`button`,{name:`Edit`})),await t.findByRole(`option`,{name:`careful-build`})}},M=(e,t)=>({render:()=>(0,p.jsx)(l,{onOpen:m(),onFile:m()}),parameters:{demo:{storage:{"docket.settings.section":e},state:t}}}),N=M(`sources`),P=M(`workspaces`),F=M(`agents`),I=M(`plugins`),L=M(`tools`),R={...M(`workspaces`),play:async({canvasElement:e})=>{let t=g(e);await h.click(await t.findByRole(`button`,{name:`Add workspace`})),await h.click(await t.findByRole(`button`,{name:`Choose…`})),await t.findByDisplayValue(`mobile-app`)}},z={...M(`workspaces`),play:async({canvasElement:e})=>{let t=g(e),n=(await t.findByRole(`button`,{name:`web-app`})).closest(`tr`);await h.click(g(n).getByRole(`button`,{name:`Remove`})),await t.findByText(/web-app is in use by source web-app\/web-app/)}},B={render:()=>(0,p.jsx)(l,{onOpen:m(),onFile:m()}),parameters:{demo:{storage:{"docket.settings.section":`tools`},state:e=>{let t=t=>e.tools.find(e=>e.name===t);Object.assign(t(`hc`),{path:null,version:null,problem:`Not found on PATH`}),Object.assign(t(`gh`),{problem:"Not logged in to GitHub: run `gh auth login` in a terminal"}),Object.assign(t(`git`),{configured:`/opt/homebrew/bin/git`,path:`/opt/homebrew/Cellar/git/2.52.0/bin/git`,version:`git version 2.52.0`}),e.toolSettings={tools:{git:`/opt/homebrew/bin/git`},extraPath:[`~/.local/bin`]}}}}},V={render:()=>(0,p.jsx)(l,{onOpen:m(),onFile:m()}),parameters:{demo:{storage:{"docket.settings.section":`tools`},state:e=>void(e.toolsPending=[`gh`])}}},H=[`Docket`,`DocketSyncError`,`DocketRename`,`NewDocket`,`Source`,`SourceSyncError`,`NewSource`,`NewSourceNamed`,`SourceEdit`,`Workspace`,`WorkspacePlainFolder`,`WorkspaceProblem`,`WorkspaceEdit`,`SettingsSources`,`SettingsWorkspaces`,`SettingsAgents`,`SettingsPlugins`,`SettingsTools`,`SettingsNewWorkspace`,`SettingsWorkspaceInUse`,`SettingsToolProblems`,`SettingsToolsChecking`],y.parameters={...y.parameters,docs:{...y.parameters?.docs,source:{originalSource:`{
  render: () => <DocketPage name="web-app" items={items} onOpen={fn()} onGone={fn()} />
}`,...y.parameters?.docs?.source}}},b.parameters={...b.parameters,docs:{...b.parameters?.docs,source:{originalSource:`{
  render: () => <DocketPage name="api" items={items} onOpen={fn()} onGone={fn()} />
}`,...b.parameters?.docs?.source},description:{story:`Its source failed to sync.`,...b.parameters?.docs?.description}}},x.parameters={...x.parameters,docs:{...x.parameters?.docs,source:{originalSource:`{
  render: () => <DocketPage name="web-app" items={items} onOpen={fn()} onGone={fn()} />,
  parameters: {
    demo: {
      state: (s: State) => void (s.dockets.find(d => d.name === "web-app")!.title = "Web app & design")
    }
  },
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("button", {
      name: "Rename"
    }));
  }
}`,...x.parameters?.docs?.source},description:{story:`A docket shown by the name you typed, being renamed.`,...x.parameters?.docs?.description}}},S.parameters={...S.parameters,docs:{...S.parameters?.docs,source:{originalSource:`{
  render: () => <NewDocketPage onCreated={fn()} onCancel={fn()} />
}`,...S.parameters?.docs?.source}}},C.parameters={...C.parameters,docs:{...C.parameters?.docs,source:{originalSource:`{
  render: () => <SourcePage docket="web-app" name="web-app" onOpen={fn()} onDocket={fn()} onGone={fn()} />
}`,...C.parameters?.docs?.source}}},w.parameters={...w.parameters,docs:{...w.parameters?.docs,source:{originalSource:`{
  render: () => <SourcePage docket="api" name="api" onOpen={fn()} onDocket={fn()} onGone={fn()} />
}`,...w.parameters?.docs?.source}}},T.parameters={...T.parameters,docs:{...T.parameters?.docs,source:{originalSource:`{
  render: () => <SourcePage docket="web-app" name={null} onOpen={fn()} onDocket={fn()} onGone={fn()} />
}`,...T.parameters?.docs?.source}}},E.parameters={...E.parameters,docs:{...E.parameters?.docs,source:{originalSource:`{
  ...NewSource,
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.type(await c.findByLabelText("Name"), "Design PRs & issues");
  }
}`,...E.parameters?.docs?.source},description:{story:`Any name will do: the id comes from it.`,...E.parameters?.docs?.description}}},D.parameters={...D.parameters,docs:{...D.parameters?.docs,source:{originalSource:`{
  render: () => <SourcePage docket="web-app" name="web-app" onOpen={fn()} onDocket={fn()} onGone={fn()} />,
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("button", {
      name: "Edit"
    }));
    await c.findByRole("option", {
      name: "Design system"
    });
  }
}`,...D.parameters?.docs?.source},description:{story:`Editing a source, with the workspace its items are worked in.`,...D.parameters?.docs?.description}}},O.parameters={...O.parameters,docs:{...O.parameters?.docs,source:{originalSource:`{
  render: () => <WorkspacePage name="web-app" onFile={fn()} onGone={fn()} />
}`,...O.parameters?.docs?.source}}},k.parameters={...k.parameters,docs:{...k.parameters?.docs,source:{originalSource:`{
  render: () => <WorkspacePage name="notes" onFile={fn()} onGone={fn()} />
}`,...k.parameters?.docs?.source},description:{story:`Its folder isn't a git repo, so items share it.`,...k.parameters?.docs?.description}}},A.parameters={...A.parameters,docs:{...A.parameters?.docs,source:{originalSource:`{
  render: () => <WorkspacePage name="design-system" onFile={fn()} onGone={fn()} />
}`,...A.parameters?.docs?.source},description:{story:`Its folder is gone.`,...A.parameters?.docs?.description}}},j.parameters={...j.parameters,docs:{...j.parameters?.docs,source:{originalSource:`{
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
}`,...j.parameters?.docs?.source}}},N.parameters={...N.parameters,docs:{...N.parameters?.docs,source:{originalSource:`settings("sources")`,...N.parameters?.docs?.source}}},P.parameters={...P.parameters,docs:{...P.parameters?.docs,source:{originalSource:`settings("workspaces")`,...P.parameters?.docs?.source}}},F.parameters={...F.parameters,docs:{...F.parameters?.docs,source:{originalSource:`settings("agents")`,...F.parameters?.docs?.source}}},I.parameters={...I.parameters,docs:{...I.parameters?.docs,source:{originalSource:`settings("plugins")`,...I.parameters?.docs?.source}}},L.parameters={...L.parameters,docs:{...L.parameters?.docs,source:{originalSource:`settings("tools")`,...L.parameters?.docs?.source}}},R.parameters={...R.parameters,docs:{...R.parameters?.docs,source:{originalSource:`{
  ...settings("workspaces"),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("button", {
      name: "Add workspace"
    }));
    await userEvent.click(await c.findByRole("button", {
      name: "Choose…"
    }));
    await c.findByDisplayValue("mobile-app");
  }
}`,...R.parameters?.docs?.source},description:{story:`Adding a workspace: pick its folder, and it's called what the folder is.`,...R.parameters?.docs?.description}}},z.parameters={...z.parameters,docs:{...z.parameters?.docs,source:{originalSource:`{
  ...settings("workspaces"),
  play: async ({
    canvasElement
  }) => {
    const c = within(canvasElement);
    const row = (await c.findByRole("button", {
      name: "web-app"
    })).closest("tr") as HTMLElement;
    await userEvent.click(within(row).getByRole("button", {
      name: "Remove"
    }));
    await c.findByText(/web-app is in use by source web-app\\/web-app/);
  }
}`,...z.parameters?.docs?.source},description:{story:`Removing a workspace that a source uses is refused, and says which.`,...z.parameters?.docs?.description}}},B.parameters={...B.parameters,docs:{...B.parameters?.docs,source:{originalSource:`{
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
}`,...B.parameters?.docs?.source},description:{story:`Settings → Tools on a Mac that isn't set up: hc missing, gh not logged in, git and an extra
PATH folder set by hand.`,...B.parameters?.docs?.description}}},V.parameters={...V.parameters,docs:{...V.parameters?.docs,source:{originalSource:`{
  render: () => <SettingsPage onOpen={fn()} onFile={fn()} />,
  parameters: {
    demo: {
      storage: {
        "docket.settings.section": "tools"
      },
      state: (s: State) => void (s.toolsPending = ["gh"])
    }
  }
}`,...V.parameters?.docs?.source},description:{story:`Settings → Tools mid-check: every row is listed, and gh's GitHub login check (a network call) is
still running.`,...V.parameters?.docs?.description}}}})))()}U();export{y as Docket,x as DocketRename,b as DocketSyncError,S as NewDocket,T as NewSource,E as NewSourceNamed,F as SettingsAgents,R as SettingsNewWorkspace,I as SettingsPlugins,N as SettingsSources,B as SettingsToolProblems,L as SettingsTools,V as SettingsToolsChecking,z as SettingsWorkspaceInUse,P as SettingsWorkspaces,C as Source,D as SourceEdit,w as SourceSyncError,O as Workspace,j as WorkspaceEdit,k as WorkspacePlainFolder,A as WorkspaceProblem,H as __namedExportsOrder,_ as default};