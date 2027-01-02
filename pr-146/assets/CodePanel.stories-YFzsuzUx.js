import{n as e}from"./rolldown-runtime-Dxh6kD9_.js";import{H as t,R as n,V as r}from"./iframe-D-nGUomB.js";import{t as i}from"./jsx-runtime-DclU3Yl9.js";import{n as a,t as o}from"./CodePanel-DIKFyndx.js";var s,c,l,u,d,f,p,m,h,g,_,v,y;function b(){return(b=e((()=>{a(),r(),s=i(),c={title:`Components/CodePanel`,component:o,decorators:[e=>(0,s.jsx)(`div`,{style:{width:760,border:`1px solid var(--line)`,background:`var(--panel)`},children:e()})],args:{slug:`web-app-00000000019c`,repo:`acme/web-app`},parameters:{docs:{description:{component:`The item's Code strip, under the tracker: its branch and pull requests as the background watcher
last read them. What needs you is red; what doesn't (CI pending, waiting on review, a little drift)
stays muted.`}}}},l=`acme/web-app`,u=(e={})=>t(l,431,`Keep the cart when the session expires`,e),d={args:{code:n(`checkout-keep-cart`,{upstream:void 0,uncommitted:1,behindBase:3})}},f={args:{code:n(`checkout-keep-cart`,{ahead:1,prs:[u({ci:{state:`failing`,failing:[{name:`test`,url:`https://github.com/acme/web-app/actions/runs/1`},{name:`lint`,url:`https://github.com/acme/web-app/actions/runs/2`}]}})]})}},p={args:{code:n(`checkout-keep-cart`,{behindBase:64,prs:[u({mergeable:`conflicts`,review:`changes_requested`,newComments:3,ci:{state:`passing`,failing:[]}})]})}},m={args:{code:n(`checkout-keep-cart`,{prs:[u({review:`approved`,ci:{state:`passing`,failing:[]}})]})}},h={args:{code:n(`checkout-keep-cart`,{prs:[u({ci:{state:`pending`,failing:[]}})]})}},g={args:{code:n(`checkout-keep-cart`,{worktree:!1,local:!1,prs:[u({state:`merged`,review:`approved`}),t(l,433,`Cart: tests`,{state:`draft`})]})}},_={args:{code:n(`checkout-keep-cart`,{prs:[t(`acme/ui`,88,`Cart: a session-safe store`,{state:`merged`,review:`approved`}),u({ci:{state:`pending`,failing:[]}})],reported:[{url:`https://github.com/acme/web-app/pull/432`,title:`Cart: restore it after login`,reportedAt:`2027-01-01T10:00:00Z`}]})}},v={args:{code:n(`checkout-keep-cart`,{stale:!0,prs:[u({ci:{state:`pending`,failing:[]}})]}),problem:"Not logged in to GitHub: run `gh auth login` in a terminal"}},y=[`Unpushed`,`FailingCi`,`Conflicted`,`ApprovedAndGreen`,`WaitingOnReview`,`Merged`,`ReportedStack`,`LoggedOut`],d.parameters={...d.parameters,docs:{...d.parameters?.docs,source:{originalSource:`{
  args: {
    code: codeState("checkout-keep-cart", {
      upstream: undefined,
      uncommitted: 1,
      behindBase: 3
    })
  }
}`,...d.parameters?.docs?.source},description:{story:`Built but never pushed: the branch is only in your repo, with a file not committed.`,...d.parameters?.docs?.description}}},f.parameters={...f.parameters,docs:{...f.parameters?.docs,source:{originalSource:`{
  args: {
    code: codeState("checkout-keep-cart", {
      ahead: 1,
      prs: [PR({
        ci: {
          state: "failing",
          failing: [{
            name: "test",
            url: "https://github.com/acme/web-app/actions/runs/1"
          }, {
            name: "lint",
            url: "https://github.com/acme/web-app/actions/runs/2"
          }]
        }
      })]
    })
  }
}`,...f.parameters?.docs?.source},description:{story:`Pushed with a commit more to push, and an open pull request whose CI failed: each failing check
links to its run.`,...f.parameters?.docs?.description}}},p.parameters={...p.parameters,docs:{...p.parameters?.docs,source:{originalSource:`{
  args: {
    code: codeState("checkout-keep-cart", {
      behindBase: 64,
      prs: [PR({
        mergeable: "conflicts",
        review: "changes_requested",
        newComments: 3,
        ci: {
          state: "passing",
          failing: []
        }
      })]
    })
  }
}`,...p.parameters?.docs?.source},description:{story:`The pull request conflicts with main, which moved 64 commits on, with changes requested and new
comments.`,...p.parameters?.docs?.description}}},m.parameters={...m.parameters,docs:{...m.parameters?.docs,source:{originalSource:`{
  args: {
    code: codeState("checkout-keep-cart", {
      prs: [PR({
        review: "approved",
        ci: {
          state: "passing",
          failing: []
        }
      })]
    })
  }
}`,...m.parameters?.docs?.source},description:{story:`Approved and green: ready to merge.`,...m.parameters?.docs?.description}}},h.parameters={...h.parameters,docs:{...h.parameters?.docs,source:{originalSource:`{
  args: {
    code: codeState("checkout-keep-cart", {
      prs: [PR({
        ci: {
          state: "pending",
          failing: []
        }
      })]
    })
  }
}`,...h.parameters?.docs?.source},description:{story:`Waiting on review with CI running: shown, but nothing needs you.`,...h.parameters?.docs?.description}}},g.parameters={...g.parameters,docs:{...g.parameters?.docs,source:{originalSource:`{
  args: {
    code: codeState("checkout-keep-cart", {
      worktree: false,
      local: false,
      prs: [PR({
        state: "merged",
        review: "approved"
      }), pullRequest(REPO, 433, "Cart: tests", {
        state: "draft"
      })]
    })
  }
}`,...g.parameters?.docs?.source},description:{story:`A stack: the item's branch merged, the next one still open as a draft.`,...g.parameters?.docs?.description}}},_.parameters={..._.parameters,docs:{..._.parameters?.docs,source:{originalSource:`{
  args: {
    code: codeState("checkout-keep-cart", {
      prs: [pullRequest("acme/ui", 88, "Cart: a session-safe store", {
        state: "merged",
        review: "approved"
      }), PR({
        ci: {
          state: "pending",
          failing: []
        }
      })],
      reported: [{
        url: "https://github.com/acme/web-app/pull/432",
        title: "Cart: restore it after login",
        reportedAt: "2027-01-01T10:00:00Z"
      }]
    })
  }
}`,..._.parameters?.docs?.source},description:{story:"A stack the item's session reported with `report_prs`: the base of the stack in a library repo\n(`acme/ui#88`, merged), the item's own pull request with CI running, and the top of the stack, just\nopened and not read from GitHub yet, as a link with its title.",..._.parameters?.docs?.description}}},v.parameters={...v.parameters,docs:{...v.parameters?.docs,source:{originalSource:`{
  args: {
    code: codeState("checkout-keep-cart", {
      stale: true,
      prs: [PR({
        ci: {
          state: "pending",
          failing: []
        }
      })]
    }),
    problem: "Not logged in to GitHub: run \`gh auth login\` in a terminal"
  }
}`,...v.parameters?.docs?.source},description:{story:`gh's login expired: one problem for the app, and the pull requests as last read.`,...v.parameters?.docs?.description}}}})))()}b();export{m as ApprovedAndGreen,p as Conflicted,f as FailingCi,v as LoggedOut,g as Merged,_ as ReportedStack,d as Unpushed,h as WaitingOnReview,y as __namedExportsOrder,c as default};