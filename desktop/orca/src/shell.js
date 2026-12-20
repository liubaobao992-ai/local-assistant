// Workspace.js
function folderLabel(label, path) {
  const value = label?.trim() || path?.split("/").filter(Boolean).at(-1);
  return value === "~" ? "个人目录" : value || "当前项目";
}
function projectLabel(state, id) {
  if (!id) return "";
  const w = state.getKnownWorktreeById(id);
  if (!w) return "";
  const repo = state.repos?.find((r) => r.id === w.repoId);
  const location = folderLabel(w.displayName, w.path);
  const name = repo?.displayName?.trim();
  if (!name || name === "~" || location === name) return location;
  if (w.isMainWorktree && w.displayNameMode !== "fixed") return name;
  if (repo.kind === "git") return name + " · " + location;
  return location;
}
function projectBranch(state, id) {
  const work = id && state.getKnownWorktreeById(id);
  return work?.isMainWorktree && work.branch?.startsWith("refs/heads/") ? work.branch.slice(11) : "";
}
var kinds = {
  "agent-session": ["chat", "对话", "问答 聊天 助手 会话 chat"],
  editor: ["file", "文件", "文稿 编辑 内容 file"],
  terminal: ["terminal", "终端", "命令行 控制台 shell"],
  browser: ["globe", "网页", "浏览器 页面 web"],
  "conflict-review": ["change", "冲突处理", "合并 冲突 merge"],
  "check-details": ["list", "检查", "状态 checks"],
  "git-graph": ["change", "提交历史", "git 版本"],
  "pull-request": ["change", "合并请求", "拉取请求 git pr"],
  simulator: ["mobile", "模拟器", "模拟器 simulator"],
  room: ["chat", "群聊", "小组 群组 群聊 group"],
  diff: ["change", "对比", "差异 更改 版本 diff"]
};
var generic = ["tabs", "页面", "标签页"];
function pageCaption(tab) {
  const title = tab.customLabel?.trim() || tab.label?.trim();
  if (!tab.customLabel?.trim()) {
    if (tab.contentType === "agent-session" && tab.agentSessionAgent === "studio-local" && (!title || title === "本地助手 Chat")) return "新对话";
    if (tab.contentType === "browser" && (!title || title === "New Tab")) return "新标签";
    if (tab.contentType === "terminal" && /^Terminal \d+$/i.test(title)) {
      const root = tab.worktreeId?.split("::").at(-1);
      const folder = root?.startsWith("/") && root.split("/").filter(Boolean).at(-1);
      return folder || title.replace(/^Terminal/i, "终端");
    }
  }
  return title || (kinds[tab.contentType] || generic)[1];
}
var normalize = (value) => value.toString().normalize("NFKC").toLowerCase().replace(/[\s·/・－—_-]+/g, "");
function matchesQuery(query, ...parts) {
  const haystack = normalize(parts.filter(Boolean).join(" "));
  return query.trim().split(/\s+/).every((token) => haystack.includes(normalize(token)));
}
function pageRows(tabs, files, worktree, states, query = "") {
  const rows = [], names = /* @__PURE__ */ new Map(), dirty = /* @__PURE__ */ new Set();
  for (const file of files || []) if (file.worktreeId === worktree && file.isDirty) dirty.add(file.id);
  const progress = /* @__PURE__ */ new Map();
  for (const row of states?.values?.() || []) {
    if (row.worktreeId === worktree && row.state !== "done") progress.set(row.tabId, row.state);
  }
  for (const tab of tabs || []) {
    if (!worktree || tab.worktreeId !== worktree || !tab.id) continue;
    const title = pageCaption(tab);
    const [icon, kind, tags] = kinds[tab.contentType] || generic;
    const status = { working: "进行中", blocked: "需确认", waiting: "待回复" }[progress.get(tab.id)] || (tab.contentType === "editor" && dirty.has(tab.entityId) ? "未保存" : "");
    const key = kind + " " + title;
    const sequence = (names.get(key) || 0) + 1;
    names.set(key, sequence);
    rows.push({ id: tab.id, key, title, icon, kind, status, tags, sequence });
  }
  return rows.flatMap(({ key, sequence, tags, ...item }) => {
    const suffix = names.get(key) > 1 ? " " + sequence : "";
    const caption = item.title + suffix;
    if (!matchesQuery(query, caption, item.kind, item.status, tags)) return [];
    return [{ ...item, caption }];
  });
}
var pageDestinations = [
  ["tasks", "list", "项目任务", "跟进外部项目的议题和合并请求", "任务管理 看板 待办 issue jira linear"],
  ["automations", "clock", "自动化", "安排定时或重复执行的任务", "提醒 自动 定时 计划 schedule"],
  ["artifacts", "file", "共享成果", "管理已上传的内容和分享链接", "制品 产物 artifacts 结果"],
  ["skills", "book", "技能", "管理助手能用的操作方法", "skills 指令 能力"],
  ["plugins", "plugin", "插件", "查看已安装的插件和扩展", "plugins 扩展"],
  ["mobile", "mobile", "移动设备", "查看手机连接与配对选项", "手机 配对 ipad iphone 安卓 远程 移动端"]
];
var projectCommands = [
  ["directory", "folders", "项目与助手", "切换项目、添加文件夹或管理专属助手", "打开 选择 目录 工作区 聊天 机器人 群组 添加项目 克隆 git 信任 远程 仓库"],
  ["new", "chat", "新建对话", "在当前项目打开一段本机对话", "任务 咨询 提问 分工 协作 聊天 助手"],
  ["files", "folder", "项目文件", "浏览目录，打开或编辑文件", "找文件 打开文件 找资料 文件树 资源管理器 文件夹 资料 explorer 查看 文档"],
  ["search", "search", "搜索内容", "在当前项目的文件里查找文字", "搜索文件 找文字 搜索文字 搜全文 全文 检索 查询 关键字 查找内容"],
  ["history", "history", "对话记录", "找回当前项目里最近的本机对话", "查历史 历史记录 以前的对话 聊天记录 会话历史 找对话 找回会话"],
  ["changes", "change", "版本更改", "查看代码差异与提交选项", "git 暂存 提交 历史 修改 版本控制 比较 对比 diff"],
  ["terminal", "terminal", "新建终端", "打开命令行，等待你输入命令", "terminal 控制台 脚本 shell 运行"],
  ["browser", "globe", "新建网页", "在工作区打开浏览器标签页", "浏览器 上网 网址 web 页面"]
];
function currentScope(state, id, host) {
  return !!id && state.activeView === "terminal" && !state.activePendingCreationId && state.activeWorktreeId === id && state.activeWorkspaceExecutionHostId === host;
}
function selectPage(state, id, host, tabId) {
  if (!currentScope(state, id, host)) return false;
  const tab = state.unifiedTabsByWorktree[id]?.find((t) => t.id === tabId && t.worktreeId === id);
  if (!tab) return false;
  state.activateTab(tab.id, { worktreeId: id });
  return true;
}
function inspectorKey(state, expanded = false) {
  if (!state.rightSidebarOpen) return "";
  const tab = state.rightSidebarTab;
  if (tab === "explorer") return expanded || state.rightSidebarExplorerView === "search" ? "search" : "files";
  if (tab === "source-control") return "changes";
  if (tab === "vault") return "vault";
  return "";
}
function supportsChanges(state) {
  const id = state.activeWorktreeId;
  if (!id || id.startsWith("folder:")) return false;
  const w = state.getKnownWorktreeById(id);
  if (!w) return false;
  const repo = state.repos?.find((r) => r.id === w.repoId);
  return !!repo && (repo.kind !== "folder" || !!(w.taskFolderRoot && w.taskFolderMembers?.some((m) => m.kind === "git")));
}
function showInspector(state, key, toggle, expanded = false) {
  if (toggle && key === inspectorKey(state, expanded)) return state.setRightSidebarOpen(false);
  if (key === "files") return state.showRightSidebarFiles();
  if (key === "search") return state.showRightSidebarSearch();
  if (key === "vault") {
    state.setRightSidebarTab("vault", { focusVaultSearch: true });
    state.setRightSidebarOpen(true);
  }
  if (key === "changes" && supportsChanges(state)) {
    state.setRightSidebarTab("source-control");
    state.setRightSidebarOpen(true);
  }
}
var textFile = /\.(?:txt|md|mdx|markdown|csv|tsv|jsonl?|ya?ml|toml|html?|css|jsx?|tsx?|[mc]js|py|rs|go|java|c|cpp|h|swift|xml|log|sh|sql)$/i;
function localEditorFile(state, tree, tabId) {
  if (!tree || !tabId || !currentScope(state, tree, "local") || state.activeWorkspaceKey?.startsWith("person:")) return null;
  const tab = state.unifiedTabsByWorktree[tree]?.find((t) => t.id === tabId && t.worktreeId === tree);
  if (tree.startsWith("folder:") || tree.startsWith("person:") || tab?.contentType !== "editor" || tab.executionHostId !== "local") return null;
  const f = state.openFiles.find((file) => file.worktreeId === tree && file.id === tab.entityId);
  if (!f || f.mode !== "edit" || f.isUntitled || f.runtimeEnvironmentId || f.externalSshTargetId || f.terminalArtifactGrantId || !f.lastKnownDiskSignature) return null;
  const route = f.operationProvenance?.generation?.route;
  if (route?.executionHostId !== "local" || route.runtimeEnvironmentId) return null;
  const path = f.relativePath;
  const root = state.getKnownWorktreeById(tree)?.path;
  if (!root?.startsWith("/") || root === "/" || !path || !textFile.test(path) || f.filePath !== root + "/" + path || /[\\":\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(path) || path.split("/").some((part) => !part || part === ".." || part === "." || part.trim() !== part)) return null;
  return f;
}
function projectReference(state, tree, tabId) {
  const file = localEditorFile(state, tree, tabId);
  return file && !file.isDirty ? file.relativePath : null;
}
function currentFileForQuestion(state) {
  const tree = state.activeWorktreeId;
  const tab = tree && state.getActiveTab(tree);
  if (tab?.contentType !== "editor") return null;
  const file = localEditorFile(state, tree, tab.id);
  return !file ? null : file.isDirty ? false : file.relativePath;
}
function exactNewChat(state, tree, tabId, previous) {
  if (!tabId || !currentScope(state, tree, "local")) return false;
  const tab = state.getActiveTab(tree);
  return tab?.id === tabId && tab.worktreeId === tree && tab.contentType === "agent-session" && tab.agentSessionAgent === "studio-local" && tab.executionHostId === "local" && !!tab.entityId && !previous.some((old) => old.id === tab.id || old.entityId === tab.entityId);
}

// SceneText.js
var quotePrompt = "请逐项指出草稿里不符合原文的说法，并附上修订稿。";
var weeklyPrompt = "请对照原文核实数字和单位，整理一份简短周报。只发更正后的周报正文，不生成文件。";
var quoteSample = quotePrompt + "\n原文：样品 12 套，每套 80 元。运费另计，周五寄出，到达时间未定。\n草稿：您订购的 12 套样品共 980 元包邮，周五保证送到。";
var weeklySample = weeklyPrompt + "\n原文：内部试用 12 人，其中 8 人给出建议，已修复 3 个问题。下周回访尚未提交建议的试用者。\n草稿：收集到 8 条建议，已修复 5 个问题。";
var titles = [["/协作 " + quotePrompt, "核对草稿"], [weeklyPrompt, "周报"]];
function sceneTitle(title) {
  if (!title) return title;
  if (title.endsWith("…")) {
    const clipped = title.replace(/(?:^|\s)@(?:"\/[^"]*|'\/[^']*|\/[^\s]*)…$/u, "").trim();
    if (clipped !== title) return clipped || "所选资料";
  }
  for (const [prompt, task] of titles) {
    if (!title.startsWith(prompt)) continue;
    const rest = title.slice(prompt.length).trim();
    if (!rest.startsWith("原文：")) break;
    const subject = rest.slice(3).split(/\s+草稿：/u, 1)[0].trim();
    return subject && subject !== "…" ? task + " · " + subject : task;
  }
  return title;
}

// Activity.jsx
function activityRows(sessions, tabs, status) {
  const live = new Map((tabs || []).filter((t) => t.contentType === "agent-session" && t.agentSessionAgent === "studio-local" && t.executionHostId === "local").map((t) => [t.entityId, t]));
  return (sessions || []).flatMap((row) => {
    const tab = live.get(row.sessionId);
    const run = row.run?.status === "completed" ? null : row.run;
    if (!row.tasks && !row.drafts && !run) return [];
    const state = status[tab?.id];
    const working = state === "working" || state === "waiting" || state === "blocked";
    const step = run && (run.published ? "核对导出" : working ? "进行中" : { paused: "已暂停", interrupted: "已中断", failed: "未完成" }[run.status] || "进度待确认");
    return [{ ...row, run, step, title: tab?.customLabel?.trim() || row.customLabel?.trim() || sceneTitle(row.title) }];
  });
}
var sections = [["all", "全部"], ["tasks", "待办"], ["drafts", "草稿"], ["run", "工作流"]];
function createActivity(React, { Glyph, timeLabel: timeLabel2 }) {
  const { useState, useLayoutEffect, useRef } = React;
  return function Activity({ name, rows, error, loading, refresh, open, close, opening, notes }) {
    const [filter, setFilter] = useState("all");
    const dialog = useRef(null);
    const list = useRef(null);
    useLayoutEffect(() => {
      const last = document.activeElement;
      const node = dialog.current;
      node.showModal();
      node.querySelector("[aria-pressed=true]")?.focus({ preventScroll: true });
      return () => {
        node.close();
        if (last?.isConnected) last.focus({ preventScroll: true });
      };
    }, []);
    const matches = rows.filter((row) => filter === "all" || row[filter]);
    const active = !!opening;
    return /* @__PURE__ */ React.createElement(
      "dialog",
      {
        className: "sd-window sd-activity",
        ref: dialog,
        "aria-label": "接着做",
        onKeyDown: (e) => {
          e.stopPropagation();
          if (e.nativeEvent.isComposing && e.key === "Escape") e.preventDefault();
        },
        onCancel: (e) => {
          e.preventDefault();
          close();
        },
        onPointerDown: (e) => {
          if (e.target !== dialog.current || e.button !== 0) return;
          const r = dialog.current.getBoundingClientRect();
          if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
        }
      },
      /* @__PURE__ */ React.createElement("div", { className: "sd-heading" }, /* @__PURE__ */ React.createElement(Glyph, { name: "resume" }), /* @__PURE__ */ React.createElement("h2", null, "接着做"), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), /* @__PURE__ */ React.createElement("button", { className: "sd-icon", title: "刷新", "aria-label": "刷新列表", onClick: refresh, disabled: active || loading }, /* @__PURE__ */ React.createElement(Glyph, { name: "refresh" })), /* @__PURE__ */ React.createElement("button", { className: "sd-icon", "aria-label": "关闭接着做", onClick: close }, /* @__PURE__ */ React.createElement(Glyph, { name: "close" }))),
      /* @__PURE__ */ React.createElement("div", { className: "sa-nav", role: "group", "aria-label": "筛选未完成的对话" }, sections.map(([key, title]) => /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          key,
          "aria-pressed": filter === key,
          disabled: active,
          onClick: () => {
            setFilter(key);
            if (list.current) list.current.scrollTop = 0;
          }
        },
        title,
        key === "all" && !!rows.length && /* @__PURE__ */ React.createElement("small", null, rows.length)
      ))),
      /* @__PURE__ */ React.createElement("div", { className: "sa-rows scrollbar-sleek", ref: list, "aria-busy": loading || active }, matches.length > 0 && !error && /* @__PURE__ */ React.createElement("p", { className: "sa-instruction" }, "点下方的待办、草稿或进度，回到原对话。"), error ? /* @__PURE__ */ React.createElement("div", { className: "sa-empty" }, /* @__PURE__ */ React.createElement(Glyph, { name: "refresh" }), /* @__PURE__ */ React.createElement("h3", null, "暂时无法读取当前项目"), /* @__PURE__ */ React.createElement("p", null, "请检查项目目录和本机配置，再刷新列表。"), /* @__PURE__ */ React.createElement("button", { className: "sd-secondary", onClick: refresh, disabled: loading }, "重新读取")) : !matches.length ? /* @__PURE__ */ React.createElement("div", { className: "sa-empty", role: "status" }, /* @__PURE__ */ React.createElement(Glyph, { name: "resume" }), loading ? /* @__PURE__ */ React.createElement("p", null, "正在查看当前项目…") : rows.length ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("h3", null, "这里暂时没有", sections.find(([k]) => k === filter)?.[1]), /* @__PURE__ */ React.createElement("button", { className: "sd-link", onClick: () => setFilter("all") }, "查看全部")) : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("h3", null, "这里暂时没有未完成的事"), /* @__PURE__ */ React.createElement("p", null, "下次回来，可以从这里找回待办、暂存的草稿和工作流。"), /* @__PURE__ */ React.createElement("button", { className: "sd-secondary", onClick: notes }, /* @__PURE__ */ React.createElement(Glyph, { name: "list" }), "试试随手整理"))) : matches.map((row) => {
        const choices = [];
        if (row.tasks) choices.push(["tasks", "list", row.tasks + " 项待办"]);
        if (row.drafts) choices.push(["drafts", "edit", row.drafts + " 份草稿"]);
        if (row.run) choices.push(["run", "progress", row.step + " " + row.run.done + "/" + row.run.total]);
        const primary = filter === "all" ? choices[0][0] : filter;
        const time = timeLabel2(row.updatedAt);
        return /* @__PURE__ */ React.createElement("section", { className: "sa-item", key: row.sessionId }, /* @__PURE__ */ React.createElement("button", { disabled: active, type: "button", className: "sa-name", title: row.title, onClick: () => open(row.sessionId, primary) }, /* @__PURE__ */ React.createElement("strong", null, row.title), opening === row.sessionId ? /* @__PURE__ */ React.createElement("small", { role: "status" }, "打开中…") : /* @__PURE__ */ React.createElement("time", { title: "对话时间 · " + new Date(row.updatedAt).toLocaleString("zh-CN") }, time), /* @__PURE__ */ React.createElement(Glyph, { name: "forward" })), /* @__PURE__ */ React.createElement("div", { className: "sa-options" }, choices.map(([key, icon, title]) => /* @__PURE__ */ React.createElement(
          "button",
          {
            key,
            disabled: active,
            className: key === filter ? "sd-link" : "",
            "aria-label": "查看" + row.title + "的" + title,
            "data-resume": key,
            type: "button",
            onClick: () => open(row.sessionId, key)
          },
          /* @__PURE__ */ React.createElement(Glyph, { name: icon }),
          title
        ))));
      })),
      /* @__PURE__ */ React.createElement("footer", { className: "sd-footer" }, /* @__PURE__ */ React.createElement("small", { title: name }, /* @__PURE__ */ React.createElement(Glyph, { name: "folder" }), name), /* @__PURE__ */ React.createElement("span", { className: "sd-gap" }), /* @__PURE__ */ React.createElement("small", null, "最近 60 个对话 · 仅查看，不自动执行"))
    );
  };
}

// ProjectDesk.jsx
var pages = Object.fromEntries(pageDestinations.map((item) => [item[0], item[2]]));
var revealEvent = "orca-scroll-to-current-workspace-reveal-request";
var listEvent = "studio-workspace-list";
var locateEvent = "studio-open-directory";
var related = {
  tasks: ["项目任务", "先选择来源和项目，再查看议题与合并请求。", "连接任务来源", "integrations"],
  automations: ["自动化", "把重复工作设为定时任务，在「运行」里看结果。", "自动化设置", "automations"],
  skills: ["技能", "查看助手可用的方法，或从分享链接安装。", "技能分享设置", "share-skills"],
  plugins: ["插件", "按用途浏览扩展，切到「已安装」管理现有插件。", "插件设置", "plugins"],
  artifacts: ["共享成果", "管理已上传的成果和分享链接。", "成果设置", "artifacts"],
  mobile: ["移动设备", "连接手机，远程查看桌面任务。", "连接设置", "mobile"],
  settings: ["设置", "用搜索框找选项，也可以直接打开常用设置。", "快捷键", "shortcuts"],
  activity: ["活动", "查看工作动态和需要你确认的请求。", "通知设置", "notifications"]
};
var rowTargets = ["files", "search", "changes", "vault"];
var recordsEvent = "studio-project-records";
var vaultEntry = ["vault", "history", "助手会话索引", "按工作区、项目或全部范围搜索已索引的会话", "其他助手 历史记录 AI vault 会话查询"];
var referenceCommand = ["reference", "chat", "用这份文件提问", "把当前文件引用到新对话，由你写好问题后发送", "分析文档 带入文件 引用附件"];
var lookupCommand = ["lookup", "search", "查原文", "用关键词找到当前文件中的原文和行号，无需等待模型", "查看出处 证据 原句 原话 查找日期 数字"];
var fileAction = (key) => key === "reference" || key === "lookup";
var searchSelector = "[data-right-sidebar-open] [data-explorer-search-toggle]";
var searching = () => document.querySelector(searchSelector)?.getAttribute("aria-expanded") === "true";
var compact = () => window.matchMedia("(max-width:920px)").matches;
function subscribeToSearch(update) {
  const panel = document.querySelector("[data-right-sidebar-open]");
  if (!panel) return () => {
  };
  let previous = searching();
  const observer = new MutationObserver(() => {
    const next = searching();
    if (previous !== next) {
      previous = next;
      update();
    }
  });
  observer.observe(panel, { attributes: true, attributeFilter: ["aria-expanded"], childList: true, subtree: true });
  return () => observer.disconnect();
}
var galleryEntry = ["find", "search", "查找项目或助手", "按名称搜索工作区、助手和浏览器标签页", "切换 快速跳转 命令面板 搜索对话 历史"];
var botsEntry = ["bots", "chat", "专属助手设置", "启用或隐藏助手，管理已有的助手", "机器人 聊天 助手恢复 显示助手 隐藏助手 我的助手 bot"];
var prefsEntry = ["settings", "prefs", "完整设置", "外观、快捷键、模型服务和权限", "偏好设置 主题 字体 键盘 本机 连接 配置"];
function commands({ changes, pathToAsk }) {
  return [...pathToAsk ? [referenceCommand, lookupCommand] : [], ...projectCommands.slice(1).filter(([key]) => key !== "changes" || changes)];
}
var pageActions = new Set(Object.keys(pages));
var globalPages = /* @__PURE__ */ new Set([...pageActions, "bots", "settings"]);
function imagePath() {
  return new URL("./icon-DcVXyfru.png", import.meta.url).href;
}
function createProjectDesk(React, useStore, tools, nav) {
  const { useState, useMemo, useRef, useEffect, useLayoutEffect } = React;
  const {
    Glyph,
    useShellState,
    startChat,
    setMode: setMode2,
    canFocus: canFocus2,
    localProject: localProject2,
    chatRows: chatRows2,
    workspaceOf,
    reveal,
    recentRows: recentRows2,
    timeLabel: timeLabel2
  } = tools;
  const { AddProjectMenu } = nav || {};
  const state = () => useStore.getState();
  function useContext() {
    const tree = useStore((s) => s.activeWorktreeId);
    const host = useStore((s) => s.activeWorkspaceExecutionHostId);
    const view = useStore((s) => s.activeView);
    const tabs = useStore((s) => tree ? s.unifiedTabsByWorktree[tree] : null);
    const project = useStore((s) => projectLabel(s, tree));
    const branch = useStore((s) => projectBranch(s, tree));
    const path = useStore((s) => tree ? s.getKnownWorktreeById(tree)?.path : null);
    const { allowed } = useShellState();
    const changes = useStore((s) => allowed && supportsChanges(s));
    const pathToAsk = useStore((s) => allowed ? currentFileForQuestion(s) : null);
    const scope = useStore((s) => s.activeWorkspaceKey);
    const valid = () => currentScope(state(), tree, host) && state().activeWorkspaceKey === scope;
    return { tree, host, view, tabs, project, branch, path, scope, allowed, valid, changes, pathToAsk };
  }
  function useRows(ctx, search) {
    const { tree, tabs } = ctx;
    const current = useStore((s) => tree ? s.getActiveTab(tree)?.id : null);
    const files = useStore((s) => s.openFiles);
    const progress = useStore((s) => s.agentStatusByPaneKey);
    const rows = useMemo(() => pageRows(tabs, files, tree, progress, search), [tabs, files, tree, progress, search]);
    return { current, rows };
  }
  function useCommands(ctx) {
    const { tree, host, valid, view, allowed } = ctx;
    const [busy, setBusy] = useState("");
    const pending = useRef(false);
    const [error, setError] = useState("");
    useEffect(() => {
      setError("");
    }, [tree, host, view]);
    const select = (tab) => {
      if (!valid() || !selectPage(state(), tree, host, tab)) {
        setError("这个页面已关闭或移到了别处，请从列表重新选择。");
        return;
      }
      setError("");
    };
    function openList() {
      const next = state();
      if (compact() && next.rightSidebarOpen) next.setRightSidebarOpen(false);
      requested = next.activeWorktreeId;
      next.setSidebarBody("workspaces");
      next.setSidebarOpen(true);
      window.dispatchEvent(new Event(listEvent));
    }
    async function run(key, toggle = false) {
      if (pending.current || view !== state().activeView) return;
      setError("");
      if (pageActions.has(key)) {
        nav.open(key);
        return;
      }
      if (key === "settings") {
        state().openSettingsPage();
        return;
      }
      if (key === "bots") {
        if (view !== "settings") state().openSettingsPage();
        state().openSettingsTarget({ pane: "bots", repoId: null });
        return;
      }
      if (key === "workbench" || key === "directory" || key === "find") {
        nav.leave(() => {
          nav.restore(useStore);
          if (key === "workbench" && state().sidebarBody === "agents") state().setSidebarBody("workspaces");
          if (key === "directory") openList();
          if (key === "find") state().openModal("worktree-palette");
        });
        return;
      }
      if (!allowed || !valid() || !localProject2(state())) return;
      if (key === "history") {
        window.dispatchEvent(new CustomEvent(recordsEvent, { detail: { tree, host } }));
        return;
      }
      if (rowTargets.includes(key)) {
        if (key === "files" && state().rightSidebarOpen && state().rightSidebarTab === "explorer" && searching()) {
          document.querySelector(searchSelector)?.click();
          return;
        }
        showInspector(state(), key, toggle, searching());
        return;
      }
      const now = state();
      const group = now.activeGroupIdByWorktree[tree];
      pending.current = true;
      setBusy(key);
      try {
        if (fileAction(key)) {
          const fileTabId = now.getActiveTab(tree)?.id;
          const path = projectReference(now, tree, fileTabId);
          if (!path || path !== ctx.pathToAsk) throw Error();
          const before = now.unifiedTabsByWorktree[tree] || [];
          const { surface } = await startChat(now, tree);
          if (surface?.kind !== "local-chat") throw Error();
          const { tabId } = surface;
          for (let i = 0; i < 42; i++) {
            await new Promise((resolve) => setTimeout(resolve, i ? 75 : 20));
            const live = state();
            if (!valid() || !canFocus2(live) || !exactNewChat(live, tree, tabId, before) || !document.querySelector("[data-project-desk]")) return;
            if (projectReference(live, tree, fileTabId) !== path) throw Error();
            const sessionId = live.getActiveTab(tree).entityId;
            if (!window.dispatchEvent(new CustomEvent("studio-project-reference", {
              cancelable: true,
              detail: { tree, tabId, sessionId, fileTabId, path, lookup: key === "lookup" }
            }))) return;
          }
          throw Error();
        } else if (key === "new" || key === "daily") {
          const existing = key === "daily" && chatRows2(now.unifiedTabsByWorktree[tree], "")[0];
          if (!existing) await startChat(now, tree);
          else if (!canFocus2(now)) select(existing.id);
          if (key === "daily" && valid() && canFocus2(state())) setMode2(true);
        } else if (key === "terminal" || key === "browser") {
          if (!group) throw Error();
          if (key === "terminal") await now.openNewTerminalTabInActiveWorkspace(group);
          else await now.openNewBrowserTabInActiveWorkspace(group);
        }
      } catch {
        if (valid()) setError(fileAction(key) ? "未带入文件。可以在对话输入框里用 @ 选择这份文件。" : key === "terminal" ? "终端暂未打开，请从标签栏的加号重试。" : key === "browser" ? "浏览器暂不可用，请检查当前项目的浏览器设置。" : "未能打开对话，请检查本机助手并重试。");
      } finally {
        pending.current = false;
        setBusy("");
      }
    }
    return { busy, run, select, openList, error, clear: () => setError("") };
  }
  function FileActions({ ctx, actions, band = false }) {
    const { pathToAsk: path } = ctx;
    const { run, busy } = actions;
    const style = band ? "pw-file-ask" : "pw-reference";
    if (path === false) return /* @__PURE__ */ React.createElement("span", { className: style + " pw-unsaved", role: "status", title: "请先保存，再查原文或提问" }, band ? "请先保存" : "保存后可用这份文件提问或查原文");
    if (!path) return null;
    return /* @__PURE__ */ React.createElement("div", { className: "pw-file-actions", role: "group", "aria-label": "使用当前文件" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: style,
        disabled: !!busy,
        title: "在新对话中引用「" + path + "」，不会自动发送",
        "aria-label": "用这份文件提问",
        onClick: () => run("reference")
      },
      !band && /* @__PURE__ */ React.createElement(Glyph, { name: "chat" }),
      busy === "reference" ? "带入中…" : band ? "用文件提问" : "用这份文件提问"
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "pw-lookup",
        disabled: !!busy,
        title: "在「" + path + "」中按关键词找原文和行号。确认读取后在本机查找，无需等待模型。",
        onClick: () => run("lookup")
      },
      !band && /* @__PURE__ */ React.createElement(Glyph, { name: "search" }),
      busy === "lookup" ? "带入中…" : "查原文"
    ));
  }
  function Way() {
    const view = useStore((s) => s.activeView);
    if (!Object.hasOwn(related, view)) return null;
    const [label, description, action, pane] = related[view];
    const go = () => {
      const now = state();
      if (now.activeView !== view) return;
      if (view !== "settings") now.openSettingsPage();
      state().openSettingsTarget({ pane, repoId: null });
    };
    return /* @__PURE__ */ React.createElement("div", { className: "pw-way", "aria-label": label }, /* @__PURE__ */ React.createElement("strong", null, label), /* @__PURE__ */ React.createElement("span", { title: description }, description), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: go }, action, /* @__PURE__ */ React.createElement(Glyph, { name: "forward" })));
  }
  function RowIcon({ row }) {
    return /* @__PURE__ */ React.createElement("span", { className: "pw-glyph", title: row.kind }, /* @__PURE__ */ React.createElement(Glyph, { name: row.icon }));
  }
  function Finder({ ctx, actions, section, close }) {
    const [category, setCategory] = useState(section);
    const records = category === "history";
    const all = category === "all";
    const [history, setHistory] = useState(null);
    const [fetchId, setFetchId] = useState(0);
    const [opening, setOpening] = useState("");
    const [problem, setProblem] = useState("");
    const ticket = useRef(0);
    const { tree, tabs, scope } = ctx;
    const workspaceId = records && tree && ctx.allowed ? workspaceOf(scope, tree) : null;
    useEffect(() => {
      if (!workspaceId) return;
      const job = ++ticket.current;
      setHistory(null);
      setProblem("");
      const valid = () => ticket.current === job && ctx.valid();
      window.studio.chat(null, "history", { workspaceId }).then((result) => {
        if (valid()) setHistory({ ...result, workspaceId, error: !result?.profileKey });
      }).catch(() => {
        if (valid()) setHistory({ workspaceId, error: true });
      });
      return () => {
        ticket.current++;
      };
    }, [workspaceId, fetchId]);
    async function reopen(sessionId) {
      if (!ctx.valid() || !workspaceId || history?.workspaceId !== workspaceId || !history?.profileKey || opening) return;
      const job = ++ticket.current;
      const valid = () => ticket.current === job && ctx.valid() && node.current?.open;
      setProblem("");
      setOpening(sessionId);
      try {
        const check = await window.studio.chat(null, "history", { workspaceId, sessionId, profileKey: history.profileKey });
        if (!valid()) return;
        if (check.profileKey !== history.profileKey || check.sessions[0]?.sessionId !== sessionId) throw Error();
        const existing = chatRows2(state().unifiedTabsByWorktree[tree], "").find((t) => t.entityId === sessionId);
        if (existing) actions.select(existing.id);
        else if (!await reveal(
          { structuredSession: { workspaceId, sessionId }, agent: "studio-local", executionHostId: "local" },
          void 0,
          { kind: "local" }
        )) throw Error();
        if (valid()) close();
      } catch {
        if (valid()) setProblem("未能打开这段对话，记录可能已有变化。请刷新后重试。");
      } finally {
        if (ticket.current === job) setOpening("");
      }
    }
    const node = useRef(null), input = useRef(null);
    const [query, setQuery] = useState("");
    const { rows } = useRows(ctx, query);
    const { allowed, view } = ctx;
    const matches = (list) => list.filter((item) => matchesQuery(query, ...item.slice(2)));
    const recent = records && history?.workspaceId === workspaceId ? recentRows2(tabs, history?.sessions, query) : [];
    const groups = allowed ? [["all", "全部"], ["pages", "已打开"], ["history", "对话记录"], ["tools", "工作区功能"]] : [];
    const entries = [
      ...allowed ? [projectCommands[0], galleryEntry, ...commands(ctx), vaultEntry] : [projectCommands[0], galleryEntry],
      ...pageDestinations,
      botsEntry,
      ...view === "settings" ? [] : [prefsEntry]
    ];
    const results = records || category === "pages" ? [] : matches(all ? entries : entries.filter(([key]) => globalPages.has(key)));
    function changeGroup(key, retainQuery = false) {
      setCategory(key);
      setOpening("");
      setProblem("");
      if (!retainQuery) setQuery("");
      node.current.querySelector(".pw-results").scrollTop = 0;
      input.current.focus();
    }
    useLayoutEffect(() => {
      const dialog = node.current;
      const last = document.activeElement;
      dialog.showModal();
      input.current.focus();
      return () => {
        dialog.close();
        if (last?.isConnected) last.focus({ preventScroll: true });
      };
    }, []);
    function choose(key, isPage) {
      if (!isPage && key === "history") {
        changeGroup("history");
        return;
      }
      node.current.close();
      close();
      if (isPage) actions.select(key);
      else actions.run(key);
    }
    function keys(e) {
      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
      if (e.key === "Escape" && query) {
        e.preventDefault();
        e.stopPropagation();
        setQuery("");
        input.current.focus();
        return;
      }
      if (!["ArrowDown", "ArrowUp", "Enter"].includes(e.key) || opening) return;
      const items = [input.current, ...node.current.querySelectorAll("[data-pick]")];
      const i = items.indexOf(e.target);
      if (i < 0) return;
      if (e.key === "Enter" && i !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Enter") {
        if (items.length === 2) items[1].click();
        else items[1]?.focus();
      } else items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
    }
    const local = records ? new Set(chatRows2(tabs, "").map((t) => t.id)) : null;
    const listed = local ? rows.filter((row) => local.has(row.id)) : rows;
    const visible = allowed && (records || category === "pages" || all && query.trim()) && listed.length > 0;
    const empty = !visible && !recent.length && !results.length && !problem;
    const widen = !all && !!query.trim();
    return /* @__PURE__ */ React.createElement(
      "dialog",
      {
        ref: node,
        className: "pw-find",
        "aria-label": "查找工作区功能",
        "data-paints-over-native-views": "",
        onCancel: close,
        onKeyDown: keys,
        onClick: (e) => {
          if (e.target === node.current) close();
        }
      },
      /* @__PURE__ */ React.createElement("div", { className: "pw-find-inner" }, /* @__PURE__ */ React.createElement("div", { className: "pw-find-title" }, /* @__PURE__ */ React.createElement(Glyph, { name: "search" }), /* @__PURE__ */ React.createElement(
        "input",
        {
          autoComplete: "off",
          ref: input,
          type: "text",
          "aria-label": "按用途、功能或页面名称查找",
          placeholder: records ? "按标题查找对话" : category === "pages" ? "查找已打开的页面" : allowed && all ? "输入用途、功能或已打开的页面" : "查找工作区功能",
          value: query,
          onChange: (e) => {
            setQuery(e.target.value);
            node.current.querySelector(".pw-results").scrollTop = 0;
          }
        }
      ), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: close, "aria-label": "关闭查找" }, /* @__PURE__ */ React.createElement(Glyph, { name: "close" }))), !!groups.length && /* @__PURE__ */ React.createElement("div", { className: "pw-filters", role: "group", "aria-label": "查找范围" }, groups.map(([key, label]) => /* @__PURE__ */ React.createElement(
        "button",
        {
          key,
          "aria-pressed": category === key,
          type: "button",
          disabled: !!opening,
          onClick: () => changeGroup(key)
        },
        label
      ))), /* @__PURE__ */ React.createElement("div", { className: "pw-results scrollbar-sleek", "aria-busy": !!opening || records && !history }, records && /* @__PURE__ */ React.createElement("div", { className: "pw-record-heading" }, /* @__PURE__ */ React.createElement("span", { title: ctx.project }, ctx.project), /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          "aria-label": "刷新对话记录",
          title: "刷新对话记录",
          disabled: !!opening,
          onClick: () => setFetchId((v) => v + 1)
        },
        /* @__PURE__ */ React.createElement(Glyph, { name: "refresh" })
      )), visible && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("h3", null, records ? "已打开的对话" : "当前项目 · 已打开"), listed.map((row) => /* @__PURE__ */ React.createElement("button", { key: row.id, type: "button", "data-pick": "page", disabled: !!opening, onClick: () => choose(row.id, true) }, /* @__PURE__ */ React.createElement(RowIcon, { row }), /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("strong", null, row.caption), /* @__PURE__ */ React.createElement("small", null, row.kind, row.status && " · " + row.status))))), records && visible && !problem && !history?.error && history?.sessions?.length === 0 && !query.trim() && /* @__PURE__ */ React.createElement("p", { className: "pw-no-match", role: "status" }, "发出第一条消息后，关闭标签也能在这里找回对话。"), records && recent.length > 0 && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("h3", null, "最近的对话"), recent.map((row) => /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          key: row.sessionId,
          "data-pick": "recent",
          disabled: !!opening,
          title: row.title,
          onClick: () => reopen(row.sessionId)
        },
        /* @__PURE__ */ React.createElement(Glyph, { name: "history" }),
        /* @__PURE__ */ React.createElement("span", null, row.title),
        /* @__PURE__ */ React.createElement("small", null, opening === row.sessionId ? "正在打开…" : timeLabel2(row.updatedAt))
      ))), records && (problem || !history || history.error) ? /* @__PURE__ */ React.createElement("p", { className: "pw-no-match", role: "status" }, problem || (!history ? "正在查看最近的对话…" : "暂时无法读取记录，请刷新后重试。")) : empty && /* @__PURE__ */ React.createElement("div", { className: "pw-no-match", role: "status" }, query.trim() ? "没找到匹配项。" : records ? "这个项目还没有本机对话。" : "这里暂时没有打开的页面。", /* @__PURE__ */ React.createElement("button", { type: "button", onClick: () => changeGroup("all", widen) }, widen ? "在全部中查找" : "查看全部")), records && /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          className: "pw-index-link",
          disabled: !!opening,
          onClick: () => choose("vault")
        },
        "搜索其他助手的会话索引",
        /* @__PURE__ */ React.createElement(Glyph, { name: "forward" })
      ), results.map(([key, icon, title, description], index) => {
        const global = globalPages.has(key);
        return /* @__PURE__ */ React.createElement(React.Fragment, { key }, (index === 0 || global && !globalPages.has(results[index - 1][0])) && /* @__PURE__ */ React.createElement("h3", null, global ? "工作区页面" : "项目与工具"), /* @__PURE__ */ React.createElement("button", { type: "button", "data-pick": key, onClick: () => choose(key) }, /* @__PURE__ */ React.createElement(Glyph, { name: icon }), /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("strong", null, title), /* @__PURE__ */ React.createElement("small", null, description)), global && view === key ? /* @__PURE__ */ React.createElement("small", null, "当前") : /* @__PURE__ */ React.createElement(Glyph, { name: "forward" })));
      })))
    );
  }
  function Message({ actions }) {
    if (fileAction(actions.busy)) return /* @__PURE__ */ React.createElement("div", { className: "pw-problem", role: "status" }, "正在把文件引用带到新对话…");
    if (!actions.error) return null;
    return /* @__PURE__ */ React.createElement("div", { className: "pw-problem", role: "alert" }, /* @__PURE__ */ React.createElement("span", null, actions.error), /* @__PURE__ */ React.createElement("button", { type: "button", "aria-label": "关闭提示", onClick: actions.clear }, /* @__PURE__ */ React.createElement(Glyph, { name: "close" })));
  }
  function Band({ children, fullScreen }) {
    const ctx = useContext();
    const { allowed, tabs, view } = ctx;
    const actions = useCommands(ctx);
    const [finding, setFinding] = useState(false);
    const sideRail = useStore((s) => s.settings?.appRailAutoHide === true);
    const right = useStore((s) => s.rightSidebarOpen);
    const hasChat = useMemo(() => chatRows2(tabs, "").length > 0, [tabs]);
    const back = view !== "terminal";
    useLayoutEffect(() => {
      setFinding(false);
    }, [view, ctx.tree, ctx.host, ctx.scope, allowed]);
    function returnFromPanel(e) {
      if (!right || !compact() || view !== "terminal" || e.target.closest("[data-app-rail-hide-handle]")) return;
      const target = e.target.closest("[data-app-rail-item]")?.dataset.appRailItem;
      if (!["workspaces", "activity", "revealCurrent"].includes(target)) return;
      state().setRightSidebarOpen(false);
      if (target === "workspaces") {
        e.preventDefault();
        e.stopPropagation();
        state().setSidebarOpen(true);
        state().setSidebarBody("workspaces");
      }
    }
    useLayoutEffect(() => {
      if (!allowed) return;
      const locate = (e) => {
        if (e.defaultPrevented || !ctx.valid() || !e.detail?.sessionId || state().getActiveTab(ctx.tree)?.entityId !== e.detail.sessionId) return;
        e.preventDefault();
        actions.openList();
        requestAnimationFrame(() => {
          if (ctx.valid()) document.querySelector(".pw-library:not([inert]) .pw-add")?.focus({ preventScroll: true });
        });
      };
      window.addEventListener(locateEvent, locate);
      return () => window.removeEventListener(locateEvent, locate);
    }, [allowed, ctx.tree, ctx.host, ctx.scope]);
    useEffect(() => {
      const open = (e) => {
        if (allowed && ctx.valid() && ctx.tree === e.detail?.tree && ctx.host === e.detail.host) setFinding("history");
      };
      window.addEventListener(recordsEvent, open);
      return () => window.removeEventListener(recordsEvent, open);
    }, [allowed, ctx.tree, ctx.host, ctx.scope]);
    const verb = back ? "返回项目" : hasChat ? "回到任务视图" : "新建本机任务";
    return /* @__PURE__ */ React.createElement("header", { className: "pw-band", "data-full": fullScreen || void 0, "aria-label": "本地助手工作区" }, allowed || back ? /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "pw-brand studio-back-chat",
        disabled: !!actions.busy,
        title: back ? "回到工作区，保留已打开的项目" : hasChat ? "回到任务视图，保留项目和标签页" : "在任务视图打开一段新的本机对话",
        "aria-label": verb,
        onClick: () => actions.run(back ? "workbench" : "daily")
      },
      /* @__PURE__ */ React.createElement("img", { src: imagePath(), alt: "", draggable: "false", width: "34", height: "34" }),
      /* @__PURE__ */ React.createElement("span", null, actions.busy ? "正在打开…" : back ? "返回项目" : hasChat ? "返回任务" : "本机任务")
    ) : /* @__PURE__ */ React.createElement("div", { className: "pw-brand" }, /* @__PURE__ */ React.createElement("img", { src: imagePath(), alt: "", draggable: "false", width: "34", height: "34" }), /* @__PURE__ */ React.createElement("span", null, "本地助手")), /* @__PURE__ */ React.createElement("div", { className: "pw-deck", onClickCapture: returnFromPanel, "data-fly": sideRail && !!children || void 0 }, children), (sideRail || !children) && /* @__PURE__ */ React.createElement("strong", { className: "pw-page" }, pages[view] || { settings: "设置", activity: "活动", space: "空间管理" }[view] || "工作区"), sideRail && !!children && /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "pw-dock",
        title: "将导航固定在窗口顶部",
        onClick: () => state().updateSettings({ appRailAutoHide: false })
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: "collapse" }),
      /* @__PURE__ */ React.createElement("span", null, "固定导航")
    ), /* @__PURE__ */ React.createElement("div", { className: "pw-band-actions" }, /* @__PURE__ */ React.createElement(FileActions, { ctx, actions, band: true }), right && view === "terminal" && /* @__PURE__ */ React.createElement("button", { type: "button", className: "pw-hide-inspector", title: "收起右侧面板", "aria-label": "收起右侧面板", onClick: () => state().setRightSidebarOpen(false) }, /* @__PURE__ */ React.createElement(Glyph, { name: "collapse" }), /* @__PURE__ */ React.createElement("span", null, "收起面板")), !children && view !== "settings" && /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "pw-standalone-settings",
        onClick: () => actions.run("settings")
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: "prefs" }),
      "设置"
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "pw-find-button",
        type: "button",
        title: "按用途查找功能或已打开的页面",
        "aria-label": "查找功能",
        "aria-haspopup": "dialog",
        onClick: () => setFinding("all")
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: "search" }),
      /* @__PURE__ */ React.createElement("span", null, "查找功能")
    )), /* @__PURE__ */ React.createElement(Message, { actions }), finding && /* @__PURE__ */ React.createElement(Finder, { section: finding, ctx, actions, close: () => setFinding(false) }));
  }
  function ProjectMenu({ ctx }) {
    if (!AddProjectMenu) return null;
    return /* @__PURE__ */ React.createElement(AddProjectMenu, { side: "bottom", align: "start", onOpenEntryRequest: (entryRequest) => {
      if (ctx.valid()) state().openModal("add-repo", { entryRequest });
    } }, /* @__PURE__ */ React.createElement("button", { type: "button", className: "pw-add", title: "选择文件夹、新建项目或克隆仓库" }, /* @__PURE__ */ React.createElement(Glyph, { name: "folderPlus" }), /* @__PURE__ */ React.createElement("span", null, "添加项目")));
  }
  function OpenItems({ ctx, actions }) {
    const [search, setSearch] = useState("");
    const [filter, setFilter] = useState(false);
    const finder = useRef(null), toggle = useRef(null);
    const { current, rows } = useRows(ctx, search);
    const list = useRef(null);
    function clear() {
      setSearch("");
      setFilter(false);
      toggle.current?.focus({ preventScroll: true });
    }
    useLayoutEffect(() => {
      if (filter) finder.current?.focus();
    }, [filter]);
    useLayoutEffect(() => {
      const node = list.current;
      if (!node || filter) return;
      const reveal2 = () => {
        if (node.clientHeight > 0 && node.scrollHeight > node.clientHeight) {
          node.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest", container: "nearest" });
        }
      };
      reveal2();
      if (typeof ResizeObserver === "undefined") return;
      const observer = new ResizeObserver(reveal2);
      observer.observe(node);
      return () => observer.disconnect();
    }, [current, filter, rows.length]);
    return /* @__PURE__ */ React.createElement("section", { className: "pw-open", "aria-label": "已打开的页面" }, /* @__PURE__ */ React.createElement("div", { className: "pw-open-title" }, /* @__PURE__ */ React.createElement("h3", null, "已打开 ", /* @__PURE__ */ React.createElement("span", null, rows.length)), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        ref: toggle,
        "aria-expanded": filter,
        title: "筛选已打开的页面",
        "aria-label": "筛选已打开的页面",
        onClick: () => filter ? clear() : setFilter(true)
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: filter ? "close" : "search" })
    )), filter && /* @__PURE__ */ React.createElement(
      "input",
      {
        type: "text",
        autoComplete: "off",
        ref: finder,
        "aria-label": "筛选页面",
        placeholder: "名称或类型",
        value: search,
        onChange: (e) => setSearch(e.target.value),
        onKeyDown: (e) => {
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            clear();
          }
          if (e.key === "Enter" && rows.length) {
            e.preventDefault();
            e.stopPropagation();
            actions.select(rows[0].id);
            clear();
          }
        }
      }
    ), /* @__PURE__ */ React.createElement("div", { className: "pw-open-list", ref: list }, rows.map((row) => /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        key: row.id,
        "data-pw-page": row.id,
        "aria-current": current === row.id ? "page" : void 0,
        title: row.kind + " · " + row.caption,
        "aria-label": [row.kind, row.caption, row.status].filter(Boolean).join("，"),
        onClick: () => actions.select(row.id)
      },
      /* @__PURE__ */ React.createElement(RowIcon, { row }),
      /* @__PURE__ */ React.createElement("span", { className: "pw-caption" }, row.caption),
      row.status && /* @__PURE__ */ React.createElement("small", null, row.status)
    )), !rows.length && (search ? /* @__PURE__ */ React.createElement("p", { role: "status" }, "没有匹配的页面。", /* @__PURE__ */ React.createElement("button", { type: "button", onClick: clear }, "重置筛选")) : /* @__PURE__ */ React.createElement("p", null, "打开文件或新建对话后，可以在这里切换。"))));
  }
  const idle = () => () => {
  };
  function Project({ ctx }) {
    const actions = useCommands(ctx);
    const panel = useStore((s) => inspectorKey(s));
    const expanded = React.useSyncExternalStore(panel === "files" ? subscribeToSearch : idle, searching);
    const active = panel === "files" && expanded ? "search" : panel;
    const { run, busy } = actions;
    return /* @__PURE__ */ React.createElement("div", { className: "pw-content scrollbar-sleek" }, /* @__PURE__ */ React.createElement("div", { className: "pw-current" }, /* @__PURE__ */ React.createElement("h2", { title: ctx.project }, ctx.project), ctx.branch && /* @__PURE__ */ React.createElement("span", { className: "pw-branch", title: ctx.branch }, "分支　", /* @__PURE__ */ React.createElement("bdi", null, ctx.branch)), ctx.path && /* @__PURE__ */ React.createElement(
      "textarea",
      {
        className: "pw-location",
        "aria-label": "项目完整路径",
        title: "选中后可复制项目路径",
        value: ctx.path,
        rows: 1,
        dir: "ltr",
        readOnly: true,
        spellCheck: false
      }
    )), /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "pw-new",
        type: "button",
        "aria-label": "在当前项目新建对话",
        disabled: !!busy,
        onClick: () => run("new")
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: "plus" }),
      busy === "new" ? "正在打开…" : "新建对话"
    ), /* @__PURE__ */ React.createElement(FileActions, { ctx, actions }), /* @__PURE__ */ React.createElement(Message, { actions }), /* @__PURE__ */ React.createElement("nav", { className: "pw-commands", "aria-label": "当前项目工具" }, commands(ctx).filter(([key]) => key !== "new" && !fileAction(key)).map(([key, icon, title, tip]) => /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        key,
        "data-command": key,
        title: tip,
        "aria-pressed": rowTargets.includes(key) ? active === key : void 0,
        "aria-haspopup": key === "history" ? "dialog" : void 0,
        disabled: !!busy,
        onClick: () => run(key, true)
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: icon }),
      /* @__PURE__ */ React.createElement("span", null, busy === key ? "正在打开…" : title),
      /* @__PURE__ */ React.createElement(Glyph, { name: active === key ? "close" : rowTargets.includes(key) || key === "history" ? "forward" : "plus" })
    ))), /* @__PURE__ */ React.createElement(OpenItems, { ctx, actions }));
  }
  function Index({ children }) {
    const ctx = useContext();
    const activity = useStore((s) => s.sidebarBody === "agents");
    const [shown, setShown] = useState(() => requested === ctx.tree && !!ctx.tree);
    const [forTree, setTree] = useState(ctx.tree);
    const local = useStore((s) => !s.settings?.activeRuntimeEnvironmentId?.trim());
    const canBrowse = ctx.allowed && !activity;
    const list = !canBrowse || shown && ctx.tree === forTree;
    function change(toDirectory) {
      requested = toDirectory ? state().activeWorktreeId : null;
      setTree(requested);
      setShown(toDirectory);
    }
    useLayoutEffect(() => {
      if (ctx.tree !== forTree) change(requested === ctx.tree && !!ctx.tree);
    }, [ctx.tree]);
    useLayoutEffect(() => {
      const reveal2 = (e) => {
        if (e.type === revealEvent && e.detail?.highlight === false) return;
        change(true);
      };
      window.addEventListener(revealEvent, reveal2, true);
      window.addEventListener(listEvent, reveal2);
      return () => {
        window.removeEventListener(revealEvent, reveal2, true);
        window.removeEventListener(listEvent, reveal2);
      };
    }, []);
    const nodes = children?.type === React.Fragment ? children.props.children : children;
    const [tree, ...footer] = React.Children.toArray(nodes);
    return /* @__PURE__ */ React.createElement(React.Fragment, null, canBrowse && /* @__PURE__ */ React.createElement("div", { className: "pw-switch", role: "group", "aria-label": "项目导航" }, /* @__PURE__ */ React.createElement("button", { type: "button", "data-area": "current", "aria-pressed": !list, onClick: () => change(false) }, "当前项目"), /* @__PURE__ */ React.createElement("button", { type: "button", "data-area": "directory", "aria-pressed": list, onClick: () => change(true) }, "项目与助手")), /* @__PURE__ */ React.createElement("div", { className: "pw-stage", "data-list": list || void 0 }, canBrowse && !list && /* @__PURE__ */ React.createElement(Project, { ctx, key: ctx.tree }), /* @__PURE__ */ React.createElement("div", { key: "tree", className: "pw-library", "aria-hidden": list ? void 0 : true, inert: list ? void 0 : true }, canBrowse && /* @__PURE__ */ React.createElement("div", { className: "pw-manage" }, /* @__PURE__ */ React.createElement("button", { type: "button", className: "pw-go", title: "搜索并切换项目或助手", onClick: () => state().openModal("worktree-palette") }, /* @__PURE__ */ React.createElement(Glyph, { name: "search" }), "查找"), /* @__PURE__ */ React.createElement(ProjectMenu, { ctx })), canBrowse && local && /* @__PURE__ */ React.createElement("p", { className: "pw-drop-tip" }, "也可以把文件夹拖到这里。"), tree)), footer);
  }
  let requested = null;
  function showProject() {
    const now = state();
    if (!canFocus2(now)) return;
    requested = null;
    if (now.sidebarBody === "agents") now.setSidebarBody("workspaces");
    setMode2(false);
  }
  return { Band, Index, Way, showProject };
}

// FolderScope.jsx
function createFolderScope(React, { Dialog, DialogContent, DialogTitle, DialogDescription }) {
  function Review({ path, parent, onFolder, onParent, onCancel }) {
    const [whole, setWhole] = React.useState(false);
    const name = React.useId();
    const sent = React.useRef(false);
    function submit(event) {
      event.preventDefault();
      if (sent.current) return;
      sent.current = true;
      if (whole) onParent();
      else onFolder();
    }
    return /* @__PURE__ */ React.createElement(Dialog, { open: true, onOpenChange: (open) => {
      if (!open) onCancel();
    } }, /* @__PURE__ */ React.createElement(DialogContent, { className: "pw-scope", showCloseButton: false }, /* @__PURE__ */ React.createElement(DialogTitle, null, "要打开哪一部分？"), /* @__PURE__ */ React.createElement(DialogDescription, null, "这个文件夹属于一个更大的 Git 项目。选好范围后再打开。"), /* @__PURE__ */ React.createElement("form", { onSubmit: submit }, /* @__PURE__ */ React.createElement("fieldset", null, /* @__PURE__ */ React.createElement("legend", { className: "sr-only" }, "项目范围"), /* @__PURE__ */ React.createElement("label", null, /* @__PURE__ */ React.createElement("input", { type: "radio", name, value: "folder", checked: !whole, onChange: () => setWhole(false) }), /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("strong", null, "只打开所选文件夹"), /* @__PURE__ */ React.createElement("span", { className: "pw-scope-path", dir: "auto" }, path), /* @__PURE__ */ React.createElement("span", null, "在这个文件夹里查看、编辑和搜索文件。"))), /* @__PURE__ */ React.createElement("label", null, /* @__PURE__ */ React.createElement("input", { type: "radio", name, value: "parent", checked: whole, onChange: () => setWhole(true) }), /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("strong", null, "打开整个项目"), /* @__PURE__ */ React.createElement("span", { className: "pw-scope-path", dir: "auto" }, parent), /* @__PURE__ */ React.createElement("span", null, "包含项目里的其他文件夹，支持 Git 版本管理。")))), /* @__PURE__ */ React.createElement("div", { className: "pw-scope-actions" }, /* @__PURE__ */ React.createElement("button", { type: "button", className: "pw-scope-cancel", onClick: onCancel }, "取消"), /* @__PURE__ */ React.createElement("button", { type: "submit" }, whole ? "打开整个项目" : "只打开文件夹")))));
  }
  return (props) => /* @__PURE__ */ React.createElement(Review, { key: JSON.stringify([props.path, props.parent]), ...props });
}

// Shell.jsx
function chatStatus(tab, state, plan) {
  return { working: "进行中", blocked: "需确认", waiting: "待回复" }[state] || (plan && tab.entityId === plan.id ? plan.label : void 0);
}
var modeKey = "studio.sidebar.v1";
var modeEvent = "studio-sidebar-mode";
function subscribeMode(fn) {
  window.addEventListener(modeEvent, fn);
  window.addEventListener("storage", fn);
  return () => {
    window.removeEventListener(modeEvent, fn);
    window.removeEventListener("storage", fn);
  };
}
function getMode() {
  return window.localStorage.getItem(modeKey) !== "workspace";
}
function setMode(chat) {
  window.localStorage.setItem(modeKey, chat ? "chat" : "workspace");
  window.dispatchEvent(new Event(modeEvent));
}
function localProject(s) {
  return s.activeView === "terminal" && !!s.activeWorktreeId && !s.activePendingCreationId && !s.activeWorkspaceKey?.startsWith("person:") && !s.activeWorktreeId.startsWith("person:") && s.activeWorkspaceExecutionHostId === "local";
}
function canFocus(s) {
  if (!localProject(s)) return false;
  const tab = s.getActiveTab(s.activeWorktreeId);
  return tab?.contentType === "agent-session" && tab.agentSessionAgent === "studio-local" && tab.executionHostId === "local";
}
var icons = {
  folders: "M3 6h6l2 2h10v11H3zM4 3h6l2 2h8",
  folderPlus: "M3 6h6l2 2h10v11H3zM9 14h6m-3-3v6",
  file: "M6 3h8l4 4v14H6ZM14 3v5h4M9 12h6M9 16h4",
  terminal: "M3 5h18v14H3zM7 9l3 3-3 3m6 0h4",
  change: "M6 4a2 2 0 1 0 .1 0ZM6 16a2 2 0 1 0 .1 0ZM18 4a2 2 0 1 0 .1 0ZM6 8v8m12-8v1q0 4-6 4t-6 3",
  globe: "M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0m0 0h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18Z",
  clock: "M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0m9-5v5l3 2",
  book: "M5 3h14v17H7a2 2 0 0 1-2-2Zm0 15q0-2 2-2h12M9 7h6",
  plugin: "M4 4h6v2a2 2 0 1 0 4 0V4h6v6h-2a2 2 0 1 0 0 4h2v6h-6v-2a2 2 0 1 0-4 0v2H4Z",
  mobile: "M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1ZM10 18h4",
  plus: "M5 12h14M12 5v14",
  collapse: "M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1ZM9 4v16",
  drafts: "M4 4h16v16H4zM4 13h5l1 2h4l1-2h5M9 9h6",
  gallery: "M3 3h8v8H3zM14 3h7v5h-7zM3 14h8v7H3zM14 11h7v10h-7z",
  journal: "M6 4h14v16H6zM3 8h5M3 12h5M3 16h5M11 8h6M11 12h4",
  resume: "M4 12a8 8 0 1 1 2.3 5.7M4 6v6h6m2-5v5l3 2",
  list: "M10 6h11M10 12h11M10 18h11M2 6l1.8 1.8L7 4m-5 8 1.8 1.8L7 10M3 18h2",
  edit: "M4 20l4-1L20 7l-4-4L4 15l-1 5h1ZM13 6l4 4M11 20h9",
  refresh: "M4 12a8 8 0 0 1 13-6l3 3M20 4v5h-5M20 12a8 8 0 0 1-13 6l-3-3m0 5v-5h5",
  progress: "M4 4h6v6H4zM14 14h6v6h-6zM10 7h7v7",
  guide: "M12 6Q7 3 3 5v14q4-2 9 1 5-3 9-1V5q-4-2-9 1v14",
  new: "M14 5H5a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8M16 4l4 4m-11 7 1-4 8-8a1.4 1.4 0 0 1 2 0l1 1a1.4 1.4 0 0 1 0 2l-8 8z",
  search: "M18 10a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0ZM16 16l5 5",
  folder: "M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 10h18",
  chat: "M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 3v-4q-1 0-1-2V6a2 2 0 0 1 2-2Z",
  history: "M3 11a9 9 0 1 1 2 7M3 5v6h6m3-5v6l4 2",
  close: "m6 6 12 12m0-12L6 18",
  prefs: "M3 6h3m4 0h11M3 18h11m4 0h3M6 4h4v4H6zM14 16h4v4h-4zM3 12h18",
  forward: "m9 6 6 6-6 6",
  left: "m15 6-6 6 6 6",
  tabs: "M3 5h18v14H3zM3 10h18M9 5v5M15 5v5"
};
function tabTitle(tab) {
  if (tab.customLabel?.trim()) return tab.customLabel.trim();
  const label = (tab.label || "").trim();
  return label === "本地助手 Chat" || label === "新任务" || label === "新对话" || !label ? "未命名对话" : sceneTitle(label);
}
function chatRows(tabs, query) {
  const filter = query.trim().toLowerCase();
  return (tabs || []).filter((t) => t.contentType === "agent-session" && t.executionHostId === "local" && t.agentSessionAgent === "studio-local" && (tabTitle(t).toLowerCase().includes(filter) || !t.customLabel && t.label?.toLowerCase().includes(filter))).sort((a, b) => (b.lastFocusedAt || b.createdAt || 0) - (a.lastFocusedAt || a.createdAt || 0));
}
function recentRows(tabs, items, query) {
  const seen = new Set((tabs || []).map((t) => t.entityId));
  const filter = query.trim().toLocaleLowerCase();
  return (items || []).flatMap((item) => {
    if (!item.sessionId || seen.has(item.sessionId) || !item.title) return [];
    const title = item.customLabel?.trim() || sceneTitle(item.title);
    if (!title.toLocaleLowerCase().includes(filter) && (item.customLabel || !item.title.toLocaleLowerCase().includes(filter))) return [];
    seen.add(item.sessionId);
    return [title === item.title ? item : { ...item, title }];
  });
}
function timeLabel(ts) {
  const when = new Date(ts);
  if (!Number.isFinite(when.getTime())) return "";
  const today = when.toDateString() === (/* @__PURE__ */ new Date()).toDateString();
  return today ? when.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }) : when.toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" });
}
function dedicatedHome(worktree, bots, tabs) {
  if (!worktree?.startsWith("folder:")) return false;
  return bots.some((b) => b.hostId === "local" && b.folderWorkspaceId && "folder:" + b.folderWorkspaceId === worktree) || !!tabs?.some((t) => t.contentType === "agent-session" && t.isPinned && t.label === "Home");
}
function createStudioShell(React, useStore, launch, workspaceOf, reveal, useBots, nav) {
  const { useState, useRef, useMemo, useEffect } = React;
  const scope = (s) => canFocus(s) ? workspaceOf(s.activeWorkspaceKey, s.activeWorktreeId) : null;
  async function startChat(state, w) {
    const result = await launch({
      requestId: crypto.randomUUID(),
      requestedSurface: "chat",
      selectedExecutionHostId: "local",
      agent: "studio-local",
      worktreeId: w,
      groupId: state.activeGroupIdByWorktree[w]
    });
    if (!result || result.refused) throw Error();
    return result;
  }
  function useShellState() {
    const project = useStore(localProject);
    const w = useStore((s) => project ? s.activeWorktreeId : null);
    const bots = useBots(!!w?.startsWith("folder:"));
    const dedicated = useStore((s) => dedicatedHome(w, bots, s.unifiedTabsByWorktree[w]));
    const active = useStore(canFocus);
    const chat = React.useSyncExternalStore(subscribeMode, getMode);
    return { allowed: project && !dedicated, focus: active && chat && !dedicated };
  }
  function useMode() {
    return useShellState().focus;
  }
  function Glyph({ name }) {
    return /* @__PURE__ */ React.createElement("svg", { width: "17", height: "17", viewBox: "0 0 24 24", "aria-hidden": "true", fill: "none", stroke: "currentColor", strokeWidth: "1.65", strokeLinecap: "round", strokeLinejoin: "round" }, /* @__PURE__ */ React.createElement("path", { d: icons[name] }));
  }
  const Activity = createActivity(React, { Glyph, timeLabel });
  function OpenChats() {
    const w = useStore((s) => s.activeWorktreeId);
    const workspaceId = useStore(scope);
    const tabs = useStore((s) => s.unifiedTabsByWorktree[w]);
    const current = useStore((s) => s.getActiveTab(w)?.id);
    const name = useStore((s) => projectLabel(s, w));
    const path = useStore((s) => s.getKnownWorktreeById(w)?.path);
    const [query, setQuery] = useState("");
    const [launching, setLaunching] = useState(false);
    const [problem, setProblem] = useState("");
    const [history, setHistory] = useState(null);
    const [opening, setOpening] = useState(null);
    const [resume, setResume] = useState(false);
    const [summary, setSummary] = useState(null);
    const [loading, setLoading] = useState(false);
    const [version, setVersion] = useState(0);
    const [plan, setPlan] = useState(null);
    const drawer = useRef(null), recall = useRef(null);
    const [browsing, setBrowsing] = useState(false);
    const drawerId = React.useId();
    function hideHistory() {
      if (drawer.current?.matches(":popover-open")) drawer.current.hidePopover();
    }
    function toggleHistory() {
      if (drawer.current.matches(":popover-open")) {
        hideHistory();
        return;
      }
      setProblem("");
      drawer.current.showPopover();
      drawer.current.querySelector("input")?.focus({ preventScroll: true });
    }
    useEffect(() => {
      const change = ({ detail }) => {
        if (!detail?.id) return;
        setPlan((previous) => detail.label ? detail : previous?.id === detail.id ? null : previous);
      };
      window.addEventListener("studio-plan-state", change);
      window.dispatchEvent(new Event("studio-check-plan"));
      return () => window.removeEventListener("studio-plan-state", change);
    }, [workspaceId]);
    const request = useRef(0);
    const rows = useMemo(() => chatRows(tabs, query), [tabs, query]);
    const recent = useMemo(() => recentRows(tabs, history?.workspaceId === workspaceId ? history?.sessions : [], query), [tabs, history, workspaceId, query]);
    const activity = useStore((s) => s.agentStatusByPaneKey);
    const status = useMemo(() => {
      const statuses = {};
      for (const row of activity?.values?.() || []) {
        if (row.worktreeId === w && row.state !== "done") statuses[row.tabId] = row.state;
      }
      return statuses;
    }, [activity, w]);
    const memberKey = (tabs || []).map((t) => t.entityId).join("|");
    const highlights = useMemo(() => activityRows(summary?.workspaceId === workspaceId ? summary.sessions : [], tabs, status), [summary, workspaceId, tabs, status]);
    useEffect(() => {
      hideHistory();
      setQuery("");
      setProblem("");
      setHistory(null);
      setOpening(null);
      setResume(false);
      setSummary(null);
      return () => {
        request.current++;
      };
    }, [workspaceId]);
    useEffect(() => {
      if (!workspaceId || !window.studio) return;
      let timer, sequence = 0;
      const schedule = (ms = 250) => {
        clearTimeout(timer);
        const revision = ++sequence;
        timer = setTimeout(async () => {
          setLoading(true);
          let result;
          try {
            result = await window.studio.chat(null, "activity", { workspaceId });
          } catch {
          }
          if (sequence !== revision || scope(useStore.getState()) !== workspaceId) return;
          setSummary({ ...result, workspaceId, error: !result?.profileKey });
          setLoading(false);
        }, ms);
      };
      const changed = () => schedule();
      schedule(resume ? 0 : 350);
      window.addEventListener("focus", changed);
      window.addEventListener("studio-activity-changed", changed);
      return () => {
        sequence++;
        clearTimeout(timer);
        window.removeEventListener("focus", changed);
        window.removeEventListener("studio-activity-changed", changed);
      };
    }, [workspaceId, memberKey, version, resume]);
    useEffect(() => {
      if (!workspaceId || !window.studio) return;
      let sequence = 0;
      const refresh = async () => {
        const revision = ++sequence;
        try {
          const result = await window.studio.chat(null, "history", { workspaceId });
          if (revision === sequence && scope(useStore.getState()) === workspaceId)
            setHistory({ ...result, workspaceId, error: !result.profileKey });
        } catch {
          if (revision === sequence) setHistory({ workspaceId, sessions: [], error: true });
        }
      };
      void refresh();
      window.addEventListener("focus", refresh);
      return () => {
        sequence++;
        window.removeEventListener("focus", refresh);
      };
    }, [workspaceId, memberKey]);
    async function reopen(sessionId) {
      if (opening || !history?.profileKey || scope(useStore.getState()) !== workspaceId) return;
      const ticket = ++request.current;
      const valid = () => ticket === request.current && scope(useStore.getState()) === workspaceId;
      setOpening(sessionId);
      setProblem("");
      try {
        const check = await window.studio.chat(null, "history", { workspaceId, sessionId, profileKey: history.profileKey });
        if (!valid()) return;
        if (check.profileKey !== history.profileKey || check.sessions[0]?.sessionId !== sessionId) {
          setHistory(null);
          throw Error();
        }
        if (!await reveal(
          { structuredSession: { workspaceId, sessionId }, agent: "studio-local", executionHostId: "local" },
          void 0,
          { kind: "local" }
        )) throw Error();
        if (valid()) {
          setQuery("");
          hideHistory();
        }
      } catch {
        if (valid()) setProblem("未能打开这段对话，请检查当前项目和本机配置。");
      } finally {
        if (ticket === request.current) setOpening(null);
      }
    }
    async function newChat() {
      const state = useStore.getState();
      if (launching || !canFocus(state) || state.activeWorktreeId !== w) return;
      request.current++;
      setOpening(null);
      setLaunching(true);
      setProblem("");
      try {
        await startChat(state, w);
        setQuery("");
      } catch {
        setProblem("未能新建对话。请在工作区检查模型服务。");
      } finally {
        setLaunching(false);
      }
    }
    function closeChat(tab) {
      const state = useStore.getState();
      if (w !== state.activeWorktreeId || scope(state) !== workspaceId || status[tab.id]) return;
      const target = document.querySelector('[data-shell-top-strip] [data-tab-id="' + CSS.escape(tab.id) + '"] [data-tab-close-button]');
      if (!target || target.disabled) {
        setProblem("请在完整工作区关闭这个标签页。");
        return;
      }
      setProblem("");
      target.click();
    }
    function activate(id) {
      const state = useStore.getState();
      if (scope(state) !== workspaceId || w !== state.activeWorktreeId || !state.unifiedTabsByWorktree[w]?.some((t) => t.id === id)) return;
      request.current++;
      setOpening(null);
      setProblem("");
      state.activateTab(id, { worktreeId: w });
      setQuery("");
      hideHistory();
    }
    function openSettings() {
      const state = useStore.getState();
      if (!window.dispatchEvent(new Event("studio-open-preferences", { cancelable: true }))) return;
      state.setSettingsSearchQuery("");
      state.openSettingsTarget({ pane: "chat", repoId: null, hostScope: { kind: "local" }, sectionId: "studio-maintenance" });
      state.openSettingsPage();
    }
    function dismiss() {
      request.current++;
      setOpening(null);
      setResume(false);
    }
    async function showWork(sessionId, key) {
      if (opening || !sessionId || scope(useStore.getState()) !== workspaceId) return;
      const ticket = ++request.current;
      const valid = () => ticket === request.current && scope(useStore.getState()) === workspaceId;
      const page = key === "run" ? "tasks" : key;
      const profileKey = summary?.profileKey;
      setProblem("");
      setOpening(sessionId);
      try {
        if (!["notes", "guide", "gallery", "tools"].includes(key)) {
          if (!profileKey) throw Error();
          const checked = await window.studio.chat(null, "activity", { workspaceId, sessionId, profileKey });
          if (!valid()) return;
          const item = checked.sessions[0];
          if (checked.profileKey !== profileKey || item?.sessionId !== sessionId || !item[key] || key === "run" && item.run.status === "completed") throw Error();
          const state = useStore.getState();
          const existing = chatRows(state.unifiedTabsByWorktree[w], "").find((t) => t.entityId === sessionId);
          if (existing) state.activateTab(existing.id, { worktreeId: w });
          else if (!await reveal(
            { structuredSession: { workspaceId, sessionId }, agent: "studio-local", executionHostId: "local" },
            void 0,
            { kind: "local" }
          )) throw Error();
        }
        if (!valid()) return;
        setResume(false);
        setQuery("");
        for (let n = 0; n < 42; n++) {
          await new Promise((resolve) => setTimeout(resolve, n ? 80 : 25));
          if (!valid()) return;
          if (useStore.getState().getActiveTab(w)?.entityId !== sessionId) continue;
          if (!window.dispatchEvent(new CustomEvent("studio-open-desk", {
            cancelable: true,
            detail: { page, sessionId, profileKey }
          }))) return;
        }
        throw Error();
      } catch {
        if (valid()) {
          setResume(false);
          setVersion((n) => n + 1);
          setProblem("暂时无法打开这项内容，请在原对话中查看。");
        }
      } finally {
        if (ticket === request.current) setOpening(null);
      }
    }
    const openDesk = (key) => showWork(useStore.getState().getActiveTab(w)?.entityId, key);
    const running = Object.values(status).filter((s) => s === "working").length;
    const alert = Object.values(status).some((s) => s === "blocked" || s === "waiting") || ["待补充", "等你确认"].includes(plan?.label);
    const currentTab = tabs?.find((tab) => tab.id === current);
    const inChat = !!currentTab && (tabTitle(currentTab) !== "未命名对话" || plan?.id === currentTab.entityId || ["working", "blocked", "waiting"].includes(status[current]));
    const inbox = highlights.length;
    return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("nav", { className: "studio-sidebar", "aria-label": "任务导航" }, /* @__PURE__ */ React.createElement("div", { className: "folio-rail scrollbar-sleek" }, /* @__PURE__ */ React.createElement("div", { className: "folio-brand", title: "本地助手" }, /* @__PURE__ */ React.createElement("img", { src: new URL("./icon-DcVXyfru.png", import.meta.url).href, width: "56", height: "56", alt: "本地助手", draggable: false })), /* @__PURE__ */ React.createElement("button", { className: "studio-new", type: "button", "data-start": !inChat || void 0, onClick: newChat, disabled: launching, title: "新建一段对话" }, /* @__PURE__ */ React.createElement(Glyph, { name: "plus" }), "新任务"), /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "studio-recall",
        ref: recall,
        type: "button",
        onClick: toggleHistory,
        "aria-current": inChat ? "location" : void 0,
        "aria-expanded": browsing,
        "aria-controls": drawerId,
        "aria-haspopup": "dialog",
        title: "搜索对话或切换任务"
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: "journal" }),
      "对话",
      (alert || running > 0) && /* @__PURE__ */ React.createElement("small", { "data-attention": alert || void 0, "aria-label": alert ? "有对话待处理" : running + " 项进行中" }, alert ? "!" : running)
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "sa-resume",
        type: "button",
        "aria-haspopup": "dialog",
        disabled: !!opening,
        title: "继续草稿、待办和未完成的工作",
        onClick: () => {
          setProblem("");
          setResume(true);
          setLoading(true);
        }
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: "resume" }),
      "接着做",
      inbox > 0 && /* @__PURE__ */ React.createElement("small", { "aria-label": inbox + " 个未完成的对话" }, inbox)
    ), /* @__PURE__ */ React.createElement("button", { type: "button", "data-desk": "gallery", disabled: !!opening, "aria-haspopup": "dialog", onClick: () => openDesk("gallery") }, /* @__PURE__ */ React.createElement(Glyph, { name: "gallery" }), "模板"), /* @__PURE__ */ React.createElement("button", { type: "button", "data-desk": "tools", disabled: !!opening, "aria-haspopup": "dialog", onClick: () => openDesk("tools") }, /* @__PURE__ */ React.createElement(Glyph, { name: "list" }), "工具"), /* @__PURE__ */ React.createElement("div", { className: "folio-flex" }), /* @__PURE__ */ React.createElement("button", { type: "button", "data-desk": "guide", "aria-haspopup": "dialog", disabled: !!opening, onClick: () => openDesk("guide"), title: "使用指南" }, /* @__PURE__ */ React.createElement(Glyph, { name: "guide" }), "指南"), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: openSettings, title: "系统设置" }, /* @__PURE__ */ React.createElement(Glyph, { name: "prefs" }), "设置"), /* @__PURE__ */ React.createElement("button", { type: "button", className: "folio-expand", onClick: showProject, title: "完整工作区 · 项目、文件、终端和自动化" }, /* @__PURE__ */ React.createElement(Glyph, { name: "folder" }), "工作区")), problem && !browsing && /* @__PURE__ */ React.createElement("button", { className: "folio-problem", type: "button", role: "alert", onClick: () => setProblem("") }, problem, "　关闭"), /* @__PURE__ */ React.createElement(
      "div",
      {
        className: "folio-history",
        popover: "auto",
        ref: drawer,
        id: drawerId,
        role: "dialog",
        "aria-label": "对话记录",
        onToggle: (e) => setBrowsing(e.newState === "open"),
        onKeyDown: (e) => {
          if (e.key === "Escape" && !e.nativeEvent.isComposing && !query) {
            e.preventDefault();
            e.stopPropagation();
            hideHistory();
            recall.current?.focus();
          }
        }
      },
      /* @__PURE__ */ React.createElement("div", { className: "folio-history-title" }, /* @__PURE__ */ React.createElement("strong", null, "对话记录"), /* @__PURE__ */ React.createElement("button", { type: "button", "aria-label": "收起对话记录", onClick: () => {
        hideHistory();
        recall.current?.focus();
      } }, /* @__PURE__ */ React.createElement(Glyph, { name: "close" }))),
      /* @__PURE__ */ React.createElement("div", { className: "studio-sidebar-head" }, /* @__PURE__ */ React.createElement("label", { className: "studio-filter" }, /* @__PURE__ */ React.createElement(Glyph, { name: "search" }), /* @__PURE__ */ React.createElement(
        "input",
        {
          type: "search",
          placeholder: "搜索最近对话标题",
          "aria-label": "搜索最近对话标题",
          title: "搜索本项目已打开的对话和最近 60 条可用记录",
          value: query,
          onChange: (e) => setQuery(e.target.value),
          onKeyDown: (e) => {
            if (e.nativeEvent.isComposing || e.keyCode === 229) return;
            if (e.key === "Enter" && rows.length) {
              e.preventDefault();
              activate(rows[0].id);
            } else if (e.key === "Enter" && recent.length) {
              e.preventDefault();
              void reopen(recent[0].sessionId);
            }
            if (e.key === "Escape" && query) {
              e.preventDefault();
              e.stopPropagation();
              setQuery("");
            }
          }
        }
      )), problem && /* @__PURE__ */ React.createElement("p", { role: "alert" }, problem)),
      /* @__PURE__ */ React.createElement("div", { className: "studio-current-project", title: path }, /* @__PURE__ */ React.createElement(Glyph, { name: "folder" }), /* @__PURE__ */ React.createElement("span", null, name === "~" ? "个人目录" : name || "当前项目")),
      /* @__PURE__ */ React.createElement("div", { className: "studio-threads scrollbar-sleek" }, rows.map((tab) => {
        const title = tabTitle(tab);
        const info = chatStatus(tab, status[tab.id], plan);
        const when = new Date(tab.createdAt);
        const time = timeLabel(tab.createdAt);
        return /* @__PURE__ */ React.createElement("div", { className: "studio-thread", key: tab.id }, /* @__PURE__ */ React.createElement(
          "button",
          {
            type: "button",
            "aria-current": tab.id === current ? "page" : void 0,
            onClick: () => activate(tab.id),
            title: title + " · " + when.toLocaleString("zh-CN")
          },
          /* @__PURE__ */ React.createElement(Glyph, { name: "chat" }),
          /* @__PURE__ */ React.createElement("span", null, title),
          info ? /* @__PURE__ */ React.createElement("small", { "data-state": status[tab.id] || "plan" }, info) : title === "未命名对话" ? /* @__PURE__ */ React.createElement("small", null, time) : null
        ), !status[tab.id] && info !== "进行中" && /* @__PURE__ */ React.createElement(
          "button",
          {
            type: "button",
            className: "studio-close-thread",
            title: "关闭标签页",
            "aria-label": "关闭标签页，" + title,
            onClick: () => closeChat(tab)
          },
          /* @__PURE__ */ React.createElement(Glyph, { name: "close" })
        ));
      }), !!recent.length && /* @__PURE__ */ React.createElement("p", { className: "studio-recent-label" }, "最近对话"), recent.map((row) => /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          className: "studio-recent",
          key: row.sessionId,
          disabled: !!opening,
          onClick: () => reopen(row.sessionId),
          title: row.title + " · " + new Date(row.updatedAt).toLocaleString("zh-CN")
        },
        /* @__PURE__ */ React.createElement(Glyph, { name: "history" }),
        /* @__PURE__ */ React.createElement("span", null, row.title),
        /* @__PURE__ */ React.createElement("small", null, opening === row.sessionId ? "打开中" : timeLabel(row.updatedAt))
      )), !!query.trim() && history?.error && /* @__PURE__ */ React.createElement("p", { role: "status" }, "暂时只能搜索已打开的对话"), !rows.length && !recent.length && !history?.error && /* @__PURE__ */ React.createElement("p", { role: "status" }, !history ? "正在查找最近对话…" : "没有匹配的对话标题"))
    )), resume && /* @__PURE__ */ React.createElement(
      Activity,
      {
        name: name === "~" ? "个人目录" : name || "当前项目",
        rows: highlights,
        error: summary?.error,
        loading,
        refresh: () => setVersion((n) => n + 1),
        open: showWork,
        close: dismiss,
        opening,
        notes: () => showWork(useStore.getState().getActiveTab(w)?.entityId, "notes")
      }
    ));
  }
  const { Band, Index, Way, showProject } = createProjectDesk(React, useStore, {
    Glyph,
    useShellState,
    startChat,
    setMode,
    canFocus,
    localProject,
    chatRows,
    workspaceOf,
    reveal,
    recentRows,
    timeLabel
  }, nav);
  function Sidebar({ children }) {
    const { focus } = useShellState();
    return focus ? /* @__PURE__ */ React.createElement(OpenChats, null) : /* @__PURE__ */ React.createElement(Index, null, children);
  }
  function Title() {
    const active = useStore((s) => s.activeWorktreeId ? s.getActiveTab(s.activeWorktreeId) : null);
    const [editing, setEditing] = useState(null);
    const expanded = useStore((s) => s.sidebarOpen);
    const [unavailable, setUnavailable] = useState("");
    useEffect(() => {
      if (!unavailable) return;
      const timer = setTimeout(() => setUnavailable(""), 2600);
      return () => clearTimeout(timer);
    }, [unavailable, active?.id]);
    const canceled = useRef(false);
    if (!active || active.agentSessionAgent !== "studio-local") return null;
    const title = tabTitle(active);
    function save() {
      if (!canceled.current && editing?.id === active.id && editing.value.trim() !== title) {
        useStore.getState().setTabCustomLabel(active.id, editing.value.trim() || null);
      }
      setEditing(null);
    }
    function panel(event, page) {
      const state = useStore.getState();
      const current = state.activeWorktreeId && state.getActiveTab(state.activeWorktreeId);
      if (!canFocus(state) || current?.id !== active.id || !current.entityId) return;
      const missed = event.currentTarget.dispatchEvent(new CustomEvent("studio-open-desk", {
        bubbles: true,
        cancelable: true,
        detail: { page, sessionId: current.entityId }
      }));
      setUnavailable(missed ? "请等对话连接后再试。" : "");
    }
    return /* @__PURE__ */ React.createElement("div", { className: "studio-chat-title" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "folio-fold",
        onClick: () => useStore.getState().toggleSidebar(),
        title: expanded ? "收起任务导航" : "显示任务导航",
        "aria-label": expanded ? "收起任务导航" : "显示任务导航",
        "aria-expanded": !!expanded
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: "collapse" })
    ), /* @__PURE__ */ React.createElement("span", { className: "folio-wordmark" }, "本地助手"), /* @__PURE__ */ React.createElement("span", { className: "folio-separator", "aria-hidden": "true" }, "/"), editing?.id === active.id ? /* @__PURE__ */ React.createElement(
      "input",
      {
        autoFocus: true,
        "aria-label": "对话名称",
        value: editing.value,
        maxLength: 100,
        onFocus: (e) => e.target.select(),
        onChange: (e) => setEditing({ ...editing, value: e.target.value }),
        onKeyDown: (e) => {
          e.stopPropagation();
          if (e.nativeEvent.isComposing || e.keyCode === 229) return;
          if (e.key === "Enter") {
            e.preventDefault();
            e.currentTarget.blur();
          }
          if (e.key === "Escape") {
            e.preventDefault();
            canceled.current = true;
            e.currentTarget.blur();
          }
        },
        onBlur: save
      }
    ) : /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "folio-rename",
        title: "重命名对话",
        "aria-label": "重命名对话，当前为" + title,
        onClick: () => {
          canceled.current = false;
          setEditing({ id: active.id, value: title === "未命名对话" ? "" : title });
        }
      },
      title === "未命名对话" ? "新任务" : title
    ), /* @__PURE__ */ React.createElement("div", { className: "folio-title-actions" }, unavailable && /* @__PURE__ */ React.createElement("span", { role: "status" }, unavailable), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        "data-page": "drafts",
        "aria-label": "草稿箱",
        title: "草稿箱 · ⌘S 暂存",
        "aria-haspopup": "dialog",
        onClick: (e) => panel(e, "drafts")
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: "drafts" }),
      /* @__PURE__ */ React.createElement("span", null, "草稿箱")
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        "data-page": "tasks",
        "aria-label": "待办",
        title: "查看当前对话的待办",
        "aria-haspopup": "dialog",
        onClick: (e) => panel(e, "tasks")
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: "list" }),
      /* @__PURE__ */ React.createElement("span", null, "待办")
    ), !expanded && /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        "aria-label": "在完整工作区显示标签页",
        title: "显示所有标签页、文件和终端",
        onClick: showProject
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: "tabs" })
    )));
  }
  return { useMode, Sidebar, Title, Band, Way };
}
export {
  canFocus,
  chatRows,
  chatStatus,
  createFolderScope,
  createStudioShell,
  dedicatedHome,
  localProject,
  recentRows,
  tabTitle
};
