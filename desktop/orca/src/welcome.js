// Welcome.jsx
var manualRuns = /* @__PURE__ */ new WeakSet();
function manualSetup(state) {
  manualRuns.add(state);
  return state;
}
function localHost(state) {
  return state.activeWorkspaceExecutionHostId === "local" || state.activeWorkspaceExecutionHostId === null && !state.activeWorktreeId && !state.activeWorkspaceKey;
}
function cycleTab(event) {
  if (event.key !== "Tab" || event.defaultPrevented || !event.currentTarget.contains(event.target)) return;
  const items = event.currentTarget.querySelectorAll("button:enabled");
  const first = items[0], last = items[items.length - 1];
  if (!first || event.target !== (event.shiftKey ? first : last)) return;
  event.preventDefault();
  const destination = event.shiftKey ? last : first;
  destination.focus();
}
function createWelcome(React, useStore, isMainWindow) {
  function useEntry(state, flow, locale) {
    const [custom, setCustom] = React.useState(false);
    const local = useStore(localHost);
    const eligible = local && typeof window !== "undefined" && !!window.studio && isMainWindow() && /^zh(?:$|-(?:CN|Hans)(?:-|$))/i.test(locale) && state.closedAt === null && state.outcome === null && state.lastCompletedStep === -1 && !state.checklist?.ranFirstAgent && !manualRuns.has(state) && flow.stepIndex === 0 && flow.currentStep.id === "agent_surface";
    return {
      active: eligible && !custom,
      back: eligible && custom,
      customize: () => setCustom(true),
      returnHome: () => setCustom(false)
    };
  }
  function Back({ entry, disabled }) {
    return /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "studio-welcome-back",
        disabled,
        onClick: entry.returnHome,
        autoFocus: true
      },
      /* @__PURE__ */ React.createElement(
        "svg",
        {
          "aria-hidden": "true",
          width: "16",
          height: "16",
          viewBox: "0 0 16 16",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: "1.6",
          strokeLinecap: "round",
          strokeLinejoin: "round"
        },
        /* @__PURE__ */ React.createElement("path", { d: "M10 3 5 8l5 5" })
      ),
      "返回欢迎页"
    );
  }
  function Page({ flow, entry, icon, language, modifier, blocked }) {
    const busy = Boolean(flow.busyLabel);
    const terminal = flow.agentSurface === "terminal";
    const start = React.useRef(null);
    const panel = React.useRef(null);
    React.useLayoutEffect(() => {
      const button = start.current;
      if (!busy && !blocked && button && !panel.current?.contains(document.activeElement)) {
        button.focus({ preventScroll: true });
      }
    }, [busy, blocked]);
    return /* @__PURE__ */ React.createElement("div", { ref: panel, className: "studio-welcome scrollbar-sleek", onKeyDown: blocked ? void 0 : cycleTab }, /* @__PURE__ */ React.createElement("div", { className: "studio-welcome-language" }, language), /* @__PURE__ */ React.createElement("div", { className: "folio-welcome-copy" }, /* @__PURE__ */ React.createElement("img", { src: icon, alt: "", width: "96", height: "96", draggable: false }), /* @__PURE__ */ React.createElement("h1", null, "欢迎使用本地助手"), /* @__PURE__ */ React.createElement("p", null, terminal ? "已选择终端。你可以在自定义设置里改回聊天界面。" : /* @__PURE__ */ React.createElement(React.Fragment, null, "想做什么，直接说。简单问题直接答。", /* @__PURE__ */ React.createElement("br", null), "复杂任务先看分工，确认后才开始。")), /* @__PURE__ */ React.createElement("div", { className: "studio-welcome-actions" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        ref: start,
        className: "studio-welcome-start",
        disabled: busy || blocked,
        "aria-busy": busy,
        "aria-keyshortcuts": modifier === "Ctrl" ? "Control+Enter" : "Meta+Enter",
        onClick: () => void flow.setUpLater()
      },
      /* @__PURE__ */ React.createElement("span", { "aria-live": "polite" }, busy ? "正在准备…" : terminal ? "使用终端" : "进入任务首页"),
      /* @__PURE__ */ React.createElement("kbd", { "aria-hidden": "true" }, modifier, /* @__PURE__ */ React.createElement(
        "svg",
        {
          width: "14",
          height: "14",
          viewBox: "0 0 16 16",
          fill: "none",
          stroke: "currentColor",
          strokeWidth: "1.5",
          strokeLinecap: "round",
          strokeLinejoin: "round"
        },
        /* @__PURE__ */ React.createElement("path", { d: "M13.5 3v5a2 2 0 0 1-2 2h-9m3-3-3 3 3 3" })
      ))
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "studio-welcome-custom",
        disabled: busy || blocked,
        onClick: entry.customize
      },
      "自定义设置"
    ))), !terminal && /* @__PURE__ */ React.createElement("section", { className: "folio-welcome-preview", "aria-label": "分工示例" }, /* @__PURE__ */ React.createElement("strong", null, "比如，你可以这样说"), /* @__PURE__ */ React.createElement("p", null, "“想给家人办一场小型音乐会。帮我排流程、列器材清单，再写一封邀请函。”"), /* @__PURE__ */ React.createElement("span", null, "先给你一份能修改的分工"), /* @__PURE__ */ React.createElement("ol", null, /* @__PURE__ */ React.createElement("li", null, /* @__PURE__ */ React.createElement("i", null, "1"), "排好演出顺序和时长"), /* @__PURE__ */ React.createElement("li", null, /* @__PURE__ */ React.createElement("i", null, "2"), "按节目整理所需器材"), /* @__PURE__ */ React.createElement("li", null, /* @__PURE__ */ React.createElement("i", null, "3"), "起草邀请函，汇总三项成果")), /* @__PURE__ */ React.createElement("small", null, "预览不需要加载模型。由你确认何时开始。")));
  }
  return { useEntry, Page, Back };
}
export {
  createWelcome,
  manualSetup
};
