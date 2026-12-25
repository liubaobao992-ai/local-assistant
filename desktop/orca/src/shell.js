// TaskSymbols.jsx
function createSymbols(React) {
  const shapes = {
    list: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "m3 6 1.8 1.8L8 4M3 13l1.8 1.8L8 11M12 6h9m-9 7h9M3 20h18" })),
    message: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M8 18.5H5a2.5 2.5 0 0 1-2.5-2.6V6A2.5 2.5 0 0 1 5 3.5h14A2.5 2.5 0 0 1 21.5 6v9.9a2.5 2.5 0 0 1-2.5 2.6h-6l-5 3zM7 9h10M7 13h6" })),
    folder: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M2 6.2A2.2 2.2 0 0 1 4.2 4H9l2.6 2.8h8.2A2.2 2.2 0 0 1 22 9v8.8a2.2 2.2 0 0 1-2.2 2.2H4.2A2.2 2.2 0 0 1 2 17.8Z", fill: "currentColor", fillOpacity: ".09" }), /* @__PURE__ */ React.createElement("path", { d: "M2 10h20" })),
    bolt: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M13.5 2 4 14h7l-.5 8L20 9.5h-7z" })),
    find: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("circle", { cx: "10.5", cy: "10.5", r: "7.5" }), /* @__PURE__ */ React.createElement("path", { d: "m16 16 5.5 5.5" })),
    plus: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M4 12h16M12 4v16" })),
    gear: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M9.8 2h4.4l.7 2.6 2.2 1.2 2.6-.7 2.2 3.8-1.9 1.9v2.4l1.9 1.9-2.2 3.8-2.6-.7-2.2 1.2-.7 2.6H9.8l-.7-2.6-2.2-1.2-2.6.7-2.2-3.8L4 13.2v-2.4L2.1 8.9l2.2-3.8 2.6.7 2.2-1.2z" }), /* @__PURE__ */ React.createElement("circle", { cx: "12", cy: "12", r: "3.7" })),
    down: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "m6 9 6 6 6-6" })),
    sort: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M12 4v16m-6-6 6 6 6-6" })),
    filter: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M3 7h5m4 0h9M3 17h10m4 0h4" }), /* @__PURE__ */ React.createElement("circle", { cx: "10", cy: "7", r: "2.2" }), /* @__PURE__ */ React.createElement("circle", { cx: "15", cy: "17", r: "2.2" })),
    clock: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("circle", { cx: "12", cy: "12", r: "9.25" }), /* @__PURE__ */ React.createElement("path", { d: "M12 6.5V12l3.5 2" })),
    loader: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M18.8 5.7A9.3 9.3 0 1 0 21.3 12M19 2v4h-4" }), /* @__PURE__ */ React.createElement("path", { d: "m10 8.5 5.5 3.5-5.5 3.5z", fill: "currentColor", strokeWidth: "1" })),
    alert: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "m10.2 4.2-8 14a2 2 0 0 0 1.8 3h16a2 2 0 0 0 1.8-3l-8-14a2.1 2.1 0 0 0-3.6 0ZM12 9v5m0 3v.1" })),
    checkCircle: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("circle", { cx: "12", cy: "12", r: "9.25" }), /* @__PURE__ */ React.createElement("path", { d: "m7.5 12 3.2 3.2 5.8-6.4" })),
    fileSearch: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M12 21H5a1.8 1.8 0 0 1-1.8-1.8V4A1.8 1.8 0 0 1 5 2.2h8l5.5 5.5V10M13 2.2v5.5h5.5M7 9h3M7 13h2" }), /* @__PURE__ */ React.createElement("circle", { cx: "16.4", cy: "15.6", r: "4" }), /* @__PURE__ */ React.createElement("path", { d: "m19.3 18.5 3.1 3.1" })),
    fileUp: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M13 21H5a1.8 1.8 0 0 1-1.8-1.8V4A1.8 1.8 0 0 1 5 2.2h8l5.5 5.5V11M13 2.2v5.5h5.5M7 9h3m-3 4h5m6.5 8v-6m-3 3 3-3 3 3" })),
    terminal: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("rect", { x: "2", y: "4", width: "20", height: "16", rx: "2.6" }), /* @__PURE__ */ React.createElement("path", { d: "M6 12h2m4 0h6M6 16h6m4 0h2" })),
    workflow: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("rect", { x: "9", y: "2", width: "6", height: "6", rx: "1.5" }), /* @__PURE__ */ React.createElement("rect", { x: "2", y: "16", width: "6", height: "6", rx: "1.5" }), /* @__PURE__ */ React.createElement("rect", { x: "16", y: "16", width: "6", height: "6", rx: "1.5" }), /* @__PURE__ */ React.createElement("path", { d: "M12 8v4m-7 4v-4h14v4" })),
    open: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M6 18 18 6M7 6h11v11" })),
    file: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "M6 2h8l5.5 5.5V20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z", fill: "#eff5ff" }), /* @__PURE__ */ React.createElement("path", { d: "M14 2v5.5h5.5M8 12h8m-8 4h6" })),
    safe: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("path", { d: "m3.8 5 8.2-3 8.2 3v6c0 5.5-4.6 9.2-8.2 11-3.6-1.8-8.2-5.5-8.2-11Z" }), /* @__PURE__ */ React.createElement("path", { d: "m8.4 11.8 2.5 2.6 5-5.2" })),
    mac: /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("rect", { x: "2", y: "3", width: "20", height: "14", rx: "2" }), /* @__PURE__ */ React.createElement("path", { d: "M12 17v4m-5 0h10" })),
    previous: /* @__PURE__ */ React.createElement("path", { d: "m15 6-6 6 6 6" }),
    next: /* @__PURE__ */ React.createElement("path", { d: "m9 6 6 6-6 6" }),
    close: /* @__PURE__ */ React.createElement("path", { d: "m6 6 12 12M6 18 18 6" }),
    tick: /* @__PURE__ */ React.createElement("path", { d: "m4 12 5 5 11-11" }),
    refresh: /* @__PURE__ */ React.createElement("path", { d: "M20 11a8 8 0 1 0-1 6M20 4v7h-7" }),
    more: /* @__PURE__ */ React.createElement("path", { d: "M4 6h16M4 12h16M4 18h16" }),
    stop: /* @__PURE__ */ React.createElement("rect", { x: "5", y: "5", width: "14", height: "14", rx: "2" })
  };
  function Icon({ name, ...props }) {
    return /* @__PURE__ */ React.createElement("svg", { className: "tb-glyph", "aria-hidden": "true", viewBox: "0 0 24 24", ...props }, shapes[name] || shapes.file);
  }
  function Brand() {
    return /* @__PURE__ */ React.createElement("svg", { viewBox: "0 0 36 36", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("path", { fill: "#85c4ff", d: "M3 7a3 3 0 0 1 3-3h16l-6 6H9v15l-6 6z" }), /* @__PURE__ */ React.createElement("path", { fill: "#fff", d: "M33 29a3 3 0 0 1-3 3H13l6-6h8V11l6-6z" }), /* @__PURE__ */ React.createElement("path", { fill: "#fff", d: "m10 18 3.5-3.5 3.3 3.3L29 5.6l3.5 3.5-15.7 15.7Z" }));
  }
  return { Icon, Brand };
}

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
function liveLabel(state) {
  switch (state) {
    case "working":
      return "进行中";
    case "blocked":
      return "需确认";
    case "waiting":
      return "待回复";
  }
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
    const status = liveLabel(progress.get(tab.id)) || (tab.contentType === "editor" && dirty.has(tab.entityId) ? "未保存" : "");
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

// TaskRuntime.js
var local = { kind: "local" };
var call = (env, name, params, timeoutMs = 5500) => env.rpc(local, name, params, { timeoutMs });
var stale = () => Error("请求已变化或已过期，请回到原对话核对。");
var uncertain = () => Error("暂时没有收到明确回执，请回到原对话核对结果。");
var scopeOf = ({ workspaceId, sessionId, profileKey }) => ({ workspaceId, sessionId, profileKey });
var scopeKey = (scope) => JSON.stringify(scopeOf(scope));
var changed = (a, b) => JSON.stringify(a) !== JSON.stringify(b);
async function recheck(env, scope) {
  const data = scopeOf(scope);
  if (!data.profileKey || !data.workspaceId || !data.sessionId) throw stale();
  const result = await env.chat(null, "taskPage", data);
  if (result?.profileKey !== data.profileKey || result.sessions?.length !== 1 || result.sessions[0]?.sessionId !== data.sessionId) throw stale();
  return result.sessions[0];
}
async function pool(items, run, size = 3) {
  let n = 0;
  async function next() {
    while (n < items.length) await run(items[n++]);
  }
  await Promise.all(Array.from({ length: Math.min(items.length, size) }, next));
}
async function readProjects(env, projects, signal) {
  const sessions = [], errors = [], healthy = [];
  let profileKey;
  async function load(project) {
    const workspaceId = project.id;
    const seen = /* @__PURE__ */ new Set(), pages2 = /* @__PURE__ */ new Set();
    let cursor, partial = false;
    try {
      do {
        if (signal?.aborted) return;
        const page = await env.chat(null, "taskPage", { workspaceId, profileKey, cursor });
        if (!page?.profileKey || profileKey && page.profileKey !== profileKey) throw stale();
        profileKey = page.profileKey;
        partial = partial || !!page.partial;
        for (const item of page.sessions) {
          if (seen.has(item.sessionId)) continue;
          seen.add(item.sessionId);
          sessions.push({ ...item, workspaceId, profileKey, project });
        }
        cursor = page.cursor;
        if (cursor) {
          const mark = JSON.stringify(cursor);
          if (pages2.has(mark)) throw stale();
          pages2.add(mark);
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      } while (cursor);
      if (partial) errors.push(project);
      else healthy.push(project.id);
    } catch {
      errors.push(project);
    }
  }
  let first = 0;
  while (!profileKey && first < projects.length && !signal?.aborted) await load(projects[first++]);
  if (!signal?.aborted) await pool(projects.slice(first), load);
  return { sessions, errors, healthy, profileKey };
}
var visible = (row) => row && !row.archived && !row.archivedAt && !row.privateSession && !row.memoryOnly && !row.connectionId && (!row.executionHostId || row.executionHostId === "local") && (!row.runContext?.hostId || row.runContext.hostId === "local");
async function readAutomations(env, signal) {
  let error = false;
  const runs = [];
  try {
    const { automations } = await call(env, "automation.list", void 0);
    await pool(automations.filter(visible), async (plan) => {
      if (signal?.aborted) return;
      try {
        let cursor;
        const visited = /* @__PURE__ */ new Set();
        do {
          if (signal?.aborted) return;
          const batch = await call(env, "automation.runs", { automationId: plan.id, preview: true, limit: 25, ...cursor ? { cursor } : {} });
          for (const run of batch.runs) {
            if (!visible(run) || run.automationId !== plan.id || !run.id) continue;
            const { id, automationId, title, workspaceId, status, chatSessionId, sessionKind, trigger, occurrenceCount } = run;
            runs.push({
              id,
              automationId,
              title: title || plan.name,
              workspaceId,
              status,
              chatSessionId,
              sessionKind,
              trigger,
              occurrenceCount,
              waiting: run.waiting?.on,
              startedAt: run.startedAt || run.createdAt,
              updatedAt: run.lastOccurrenceAt || run.completedAt || run.waiting?.since || run.dispatchedAt || run.startedAt || run.createdAt || run.scheduledFor
            });
          }
          cursor = batch.nextCursor;
          if (cursor && (typeof cursor !== "string" || visited.has(cursor))) throw stale();
          if (cursor) visited.add(cursor);
        } while (cursor);
      } catch {
        error = true;
      }
    });
  } catch {
    error = true;
  }
  return { runs, error };
}
function approvalInfo(body) {
  const raw = [body.title, body.detail].filter(Boolean).join("\n");
  const [head, ...files] = String(body.title || "").split("\n");
  if ((head === "本轮只读以下项目附件？" || head === "允许本轮在本机读取以下资料？") && files.length && files.every(Boolean) && !body.detail)
    return { kind: "read", files, raw, head };
  const creation = head.match(/^将以上结果新建为 (Word|Excel) 文件？$/u);
  if (creation && !body.detail && files.length === 2 && files[1] === "仅创建这一个文件，不覆盖已有文件。" && files[0].startsWith("/") && !/[\p{Cc}\p{Bidi_Control}]/u.test(files[0]) && files[0].slice(1).split("/").every((p) => p && p !== "." && p !== "..") && files[0].endsWith(creation[1] === "Word" ? ".docx" : ".xlsx"))
    return { kind: "write", files: [], raw, head, format: creation[1], destination: files[0] };
  const write = /^(允许本轮直接修改项目文件|确认恢复|确认写入|允许写入|确认导出|在当前项目新建|新建以下|确认新建|将以上结果新建为|允许本次新建)/.test(head);
  return { kind: write ? "write" : "command", files: [], head, raw };
}
async function wholeItem(env, sessionId, itemId) {
  const { item } = await call(env, "agentSession.item", { sessionId, itemId });
  if (!item || item.itemId !== itemId || item.truncated || item.headOnly || item.shortened) throw stale();
  return item;
}
async function readOrigin(env, scope, itemId) {
  if (!itemId) return "";
  await recheck(env, scope);
  const { body } = await wholeItem(env, scope.sessionId, itemId);
  if (body?.kind !== "message" || body.role !== "user") throw stale();
  const lines = body.blocks.filter((b) => b.type === "text" && typeof b.text === "string");
  return lines.map((b) => b.text).join("\n").trim();
}
async function readResult(env, scope) {
  const id = scope.job?.resultItemId;
  const status = scope.job?.status;
  if (!id || (scope.group === "done" ? status !== "completed" : scope.group !== "attention" || !["failed", "denied", "expired"].includes(status))) return "";
  const match = await recheck(env, scope);
  if (!match.jobs?.some((j) => j.id === scope.job.id && j.resultItemId === id && j.status === status)) throw stale();
  const { body, turnScope } = await wholeItem(env, scope.sessionId, id);
  if (turnScope?.turnItemId !== scope.job.id) throw stale();
  if (status === "failed") {
    if (body?.kind !== "status" || body.tone !== "error" || typeof body.text !== "string") throw stale();
    return body.text.trim().slice(0, 500);
  }
  if (body?.kind !== "message" || body.role !== "assistant") throw stale();
  const content = body.blocks?.filter((b) => b.type === "text" && typeof b.text === "string").map((b) => b.text).join("\n").replace(/^\s*#{1,6}\s+/gm, "").replaceAll("**", "").replace(/\[([^\]\n]+)\]\((?:file:|orca-|\.?\/)[^)\n]*\)/gu, "$1").replace(/`(\/检查点)`/gu, "$1").trim() || "";
  return content.length <= 210 ? content : content.slice(0, 210) + "…";
}
function expiresAt(prompt) {
  return prompt?.body.kind === "approval" && Number.isSafeInteger(prompt.observedAt) ? prompt.observedAt + 3e5 : 0;
}
function editable(prompt) {
  const b = prompt?.body;
  if (b?.resolution?.state !== "pending" || prompt.truncated || prompt.shortened || prompt.headOnly) return false;
  if (b.kind === "question") return !!b.freeTextQuestionId && !b.questions?.length && !b.freeTextInput?.sensitive;
  const options = b.options || [];
  return b.kind === "approval" && !!b.title && !!expiresAt(prompt) && options.length === 2 && options.some((o) => o.id === "once" && o.intent === "allow_once") && options.some((o) => o.id === "deny" && o.intent === "reject_once");
}
async function readWork(env, scope) {
  await recheck(env, scope);
  const { sessionId } = scope;
  const result = await call(env, "agentSession.history", { sessionId, direction: "tail", limit: 16 });
  const page = result?.page;
  if (!result?.ok || page?.sessionId !== sessionId || !page.epoch || !Number.isSafeInteger(page.fence)) throw stale();
  const prompts = [], latest = page.latestTurn;
  const ended = latest?.turn?.state && latest.turn.state !== "running";
  for (const id of new Set(ended ? [] : page.actionablePromptIds || [])) {
    const cached = page.items.find((item2) => item2.itemId === id);
    const item = cached || await wholeItem(env, sessionId, id);
    if (item.turnScope?.turnItemId && latest?.itemId && item.turnScope.turnItemId !== latest.itemId) continue;
    if (["approval", "question"].includes(item.body?.kind) && item.body.resolution?.state === "pending" && Number.isSafeInteger(item.revision)) prompts.push(item);
  }
  const plan = latest?.itemId && page.items.findLast((item) => item.body?.kind === "status" && item.body.presentation === "plan-document" && item.turnScope?.turnItemId === latest.itemId);
  const steps = String(plan?.body?.text || "").split("\n").slice(0, 32).flatMap((line) => {
    const match = line.match(/^- \[([x~ ])\] (.+)$/);
    if (!match) return [];
    const content = match[2].replace(/^第 \d+ 步，共 \d+ 步(?:（本步已写 \d+ 字）)? · /u, "");
    return [{ content, status: { "x": "completed", "~": "in_progress", " ": "pending" }[match[1]] }];
  });
  return {
    scope: scopeKey(scope),
    epoch: page.epoch,
    fence: page.fence,
    working: !ended && page.working === true,
    turnId: latest?.turn?.turnId,
    turnItemId: latest?.itemId,
    userItemId: latest?.turn?.userItemId,
    steps,
    prompts
  };
}
function canonical(value) {
  if (!value || typeof value !== "object") return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  return "{" + Object.keys(value).sort().filter((k) => value[k] !== void 0).map((k) => JSON.stringify(k) + ":" + canonical(value[k])).join(",") + "}";
}
async function envelope(method, sessionId, fields, fence) {
  const bytes = new TextEncoder().encode(canonical({ method, sessionId, fields }));
  const sum = await crypto.subtle.digest("SHA-256", bytes);
  const payloadFingerprint = Array.from(new Uint8Array(sum), (n) => n.toString(16).padStart(2, "0")).join("");
  return {
    sessionId,
    clientOperationId: Date.now() + "-" + crypto.randomUUID().replaceAll("-", ""),
    expectedRuntimeFence: fence,
    payloadFingerprint
  };
}
function decisionGate(env) {
  const sent = /* @__PURE__ */ new Set();
  let busy = false;
  return async function decide(scope, pressed, action, text = "", valid = () => true) {
    if (busy || !pressed || pressed.scope !== scopeKey(scope) || !valid()) throw stale();
    const prompt = pressed.prompts[0], stop = action === "stop";
    const token = JSON.stringify([pressed.scope, pressed.epoch, stop ? pressed.turnId : prompt?.itemId]);
    if (sent.has(token)) throw uncertain();
    busy = true;
    try {
      const current = await readWork(env, scope);
      if (current.epoch !== pressed.epoch || current.fence !== pressed.fence || !valid()) throw stale();
      let method, fingerprint, fields;
      if (stop) {
        if (!pressed.working || !current.working || !pressed.turnId || pressed.turnId !== current.turnId || current.turnItemId !== pressed.turnItemId || pressed.prompts.length || current.prompts.length) throw stale();
        method = fingerprint = "agentSession.cancel";
        fields = { turnId: pressed.turnId };
      } else {
        const item = current.prompts.find((x) => x.itemId === prompt?.itemId);
        if (!editable(item) || changed(prompt, item)) throw stale();
        fields = { itemId: prompt.itemId, expectedRevision: prompt.revision };
        fingerprint = "agentSession.respondTo:" + item.body.kind;
        if (item.body.kind === "approval") {
          if (!["once", "deny"].includes(action)) throw stale();
          method = "agentSession.respondToApproval";
          fields.optionId = action;
        } else {
          if (action !== "reply" || !text.trim() || text.length > 8e3) throw stale();
          method = "agentSession.respondToQuestion";
          fields.answers = [{ questionId: item.body.freeTextQuestionId, optionIds: [], other: text }];
        }
      }
      const metadata = await envelope(fingerprint, scope.sessionId, fields, pressed.fence);
      await recheck(env, scope);
      if (!valid() || !stop && expiresAt(prompt) && Date.now() >= expiresAt(prompt)) throw stale();
      sent.add(token);
      let reply;
      try {
        reply = await call(env, method, { envelope: metadata, ...fields }, 15e3);
      } catch {
        throw uncertain();
      }
      if (reply?.ok === false) throw stale();
      if (reply?.ok !== true) throw uncertain();
      const value = reply.value;
      if (stop) {
        if (value?.cancelled !== true || value.turnId !== pressed.turnId) throw uncertain();
      } else {
        if (value?.itemId !== prompt.itemId || !Number.isSafeInteger(value.revision) || value.revision <= prompt.revision || value.resolution?.state !== "resolved") throw uncertain();
        const matches = fields.answers ? canonical(value.resolution.answers) === canonical(fields.answers) : value.resolution.selectedOptionId === fields.optionId;
        if (!matches) throw uncertain();
      }
      return value;
    } finally {
      busy = false;
    }
  };
}

// TaskBoard.js
var groups = {
  pending: ["等我确认", "clock"],
  running: ["进行中", "loader"],
  attention: ["需处理", "alert"],
  done: ["已完成", "checkCircle"],
  history: ["对话记录", "message"]
};
var typeNames = { team: "分工", automation: "自动化", todo: "待办", task: "执行任务", history: "对话" };
var kinds2 = {
  read: "读取项目",
  source: "核对原文",
  write: "修改文件",
  export: "生成文稿",
  team: "分工协作",
  flow: "工作流",
  resume: "继续工作流",
  repeat: "重跑步骤",
  command: "运行命令",
  permission: "操作确认"
};
var local2 = (row) => row && !row.archived && !row.isArchived && !row.archivedAt && !row.archivedCheckout && !row.memoryOnly && !row.privateSession && !row.connectionId && !row.orcadRetained && !row.botOwner && (!row.hostId || row.hostId === "local") && (!row.executionHostId || row.executionHostId === "local");
function catalog(state) {
  const seen = /* @__PURE__ */ new Map();
  function add(id, path, name) {
    if (id && path && !seen.has(id)) seen.set(id, { id, name, path });
  }
  for (const folder of state.folderWorkspaces || []) {
    if (!local2(folder)) continue;
    const id = "folder:" + folder.id;
    add(id, folder.folderPath, folderLabel(folder.displayName || folder.name || folder.label, folder.folderPath));
  }
  for (const repo of state.repos || []) {
    if (!local2(repo)) continue;
    const discovered = state.worktreesByRepo?.[repo.id];
    if (!discovered?.length && repo.kind !== "folder" && repo.path)
      add(repo.id + "::" + repo.path, repo.path, folderLabel(repo.displayName, repo.path));
    for (const tree of discovered || []) {
      if (!local2(tree) || !tree.id?.startsWith(repo.id + "::")) continue;
      add(tree.id, tree.path, projectLabel(state, tree.id) || folderLabel(tree.displayName || repo.displayName, tree.path));
    }
  }
  for (const id of Object.keys(state.unifiedTabsByWorktree || {})) {
    if (seen.has(id) || !id.includes("::") || id.startsWith("person:")) continue;
    const tree = state.getKnownWorktreeById?.(id);
    if (local2(tree) && state.repos?.some((r) => r.id === tree.repoId && local2(r))) add(id, tree.path, projectLabel(state, id));
  }
  return [...seen.values()];
}
function admittedTabs(sessions, state) {
  const tabs = /* @__PURE__ */ new Map();
  for (const s of sessions) {
    const tab = state.unifiedTabsByWorktree?.[s.workspaceId]?.find((t) => t.worktreeId === s.workspaceId && t.entityId === s.sessionId && t.contentType === "agent-session" && t.agentSessionAgent === "studio-local" && t.executionHostId === "local" && local2(t));
    if (tab) tabs.set(s.sessionId, tab);
  }
  return tabs;
}
function liveTargets(sessions, state) {
  const tabs = admittedTabs(sessions, state), status = /* @__PURE__ */ new Set();
  for (const row of state.agentStatusByPaneKey?.values?.() || []) {
    if (["blocked", "waiting", "working"].includes(row.state)) status.add(JSON.stringify([row.worktreeId, row.tabId]));
  }
  return sessions.filter((s) => status.has(JSON.stringify([s.workspaceId, tabs.get(s.sessionId)?.id])) || s.jobs?.some((x) => ["unverified", "pending"].includes(x.status)) || s.run?.status === "running");
}
function showPrompt(prompt, now, count) {
  const { body } = prompt;
  if (body.kind === "question") return ["attention", "等你回复", "message"];
  if (expiresAt(prompt) && expiresAt(prompt) <= now) return ["attention", "请求已过期", "clock"];
  const info = approvalInfo(body);
  return [
    "pending",
    count > 1 ? count + " 项待确认" : info.kind === "read" ? "读取 " + info.files.length + " 项资料" : info.kind === "write" ? "确认写入" : "确认操作",
    { read: "fileSearch", write: "fileUp", command: "terminal" }[info.kind]
  ];
}
var stopped = { expired: "请求已过期", failed: "未完成", interrupted: "已中断", paused: "已暂停", denied: "已拒绝", stopped: "已停止" };
function stateOf(job, run, live, now) {
  const current = live?.prompts[0];
  if (current) return showPrompt(current, now, live.prompts.length);
  const state = run?.status || job.status;
  if (state === "completed") return ["done", "已完成"];
  if (run?.published && state !== "running") return ["attention", "核对导出"];
  if (stopped[state]) return ["attention", stopped[state]];
  if (job.status === "pending") {
    return ["attention", job.request === "approval" && now - job.updatedAt >= 3e5 ? "请求已过期" : "请求待核实"];
  }
  if (!live?.working) return ["attention", "进度待核实"];
  const count = run?.total || live.steps?.length;
  const done = run?.done ?? live.steps?.filter((s) => s.status === "completed").length;
  return ["running", count && done < count ? "第 " + (done + 1) + " 步，共 " + count + " 步" : { source: "正在核对原文", read: "正在读取", write: "正在处理文件", team: "正在协作", export: "正在生成文稿" }[job.kind] || "正在执行"];
}
var jobIcons = {
  read: "fileSearch",
  write: "fileUp",
  team: "workflow",
  source: "fileSearch",
  command: "terminal",
  export: "fileUp",
  flow: "workflow",
  resume: "workflow",
  repeat: "workflow"
};
var runStatuses = {
  pending: "等待启动",
  dispatching: "正在启动",
  dispatched: "已启动",
  completed: "已完成",
  skipped_precheck: "检查未通过",
  skipped_missed: "已错过",
  skipped_unavailable: "项目不可用",
  skipped_needs_interactive_auth: "需要登录",
  dispatch_failed: "启动失败"
};
function assignmentTitle(text) {
  const first = text?.split(/[。，！？；\n]/u, 1)[0].trim();
  return first?.length >= 5 && first.length <= 28 ? first : text;
}
function jobTitle(base, job, count, index) {
  const title = base.title;
  if (base.renamed) return count > 1 ? title + " · " + (kinds2[job.kind] || "任务") + " " + index : title;
  if (count > 1) return (kinds2[job.kind] || "任务") + " · 第 " + index + " 次执行";
  const lookup = title.match(/^\/出处\s+@(?:["“]([^"”]+)["”]|(\S+))\s*(.*)$/);
  if (lookup && job.kind === "source") {
    const name = (lookup[1] || lookup[2]).split("/").at(-1).replace(/\.[a-z0-9]+$/i, "");
    return (/核对/.test(name) ? name : "核对" + name) + (lookup[3] ? " · " + lookup[3] : "");
  }
  const command = title.match(/^\/(\S+)\s+(.+)$/);
  if (command && kinds2[job.kind]) {
    const short = command[2].split(/[。！？；\n]/u, 1)[0].trim();
    return kinds2[job.kind] + " · " + (short.length >= 3 && short.length <= 28 ? short : command[2]);
  }
  return job.kind === "team" ? assignmentTitle(title) : title;
}
function executionRows(s, base, snapshot, now) {
  const rows = [], jobs = [...s.jobs || []];
  const run = s.run;
  let lastFlow = jobs.findIndex((job) => job.kind === "flow");
  const owner = run ? jobs.findIndex((j, i) => j.kind === "resume" && (lastFlow < 0 || i < lastFlow) || j.kind === "flow") : -1;
  if (run && owner === -1) jobs.push({ id: run.id, kind: "flow", status: run.status, updatedAt: run.updatedAt });
  const liveIds = /* @__PURE__ */ new Map();
  for (const p of snapshot?.prompts || []) {
    const key = p.turnScope?.turnItemId || snapshot.turnItemId || p.itemId;
    if (!liveIds.has(key)) liveIds.set(key, []);
    liveIds.get(key).push(p);
    if (!jobs.some((j) => j.id === key)) jobs.unshift({
      id: key,
      kind: "permission",
      updatedAt: p.observedAt,
      userItemId: key === snapshot.turnItemId ? snapshot.userItemId : null
    });
  }
  let attached = false;
  for (const job of jobs) {
    const flow = run && !attached && (job === s.jobs?.[owner] || job.id === run.id) ? run : null;
    if (flow) attached = true;
    else if (run && owner >= 0 && lastFlow >= 0 && s.jobs.indexOf(job) > owner && s.jobs.indexOf(job) <= lastFlow && ["flow", "resume"].includes(job.kind) && !liveIds.has(job.id)) continue;
    const matching = snapshot && (job.id === snapshot.turnItemId || liveIds.has(job.id));
    const live = matching ? { ...snapshot, prompts: liveIds.get(job.id) || [], working: !!snapshot.working && job.id === snapshot.turnItemId } : null;
    const [group, progress, icon] = stateOf(job, flow, live, now);
    const type = flow || ["team", "flow", "repeat", "resume"].includes(job.kind) ? "team" : "task";
    rows.push({
      ...base,
      job,
      run: flow,
      group,
      progress,
      type,
      live,
      title: jobTitle(base, job, jobs.length, jobs.length - jobs.indexOf(job)),
      key: base.key + "|" + (flow ? "workflow:" + flow.id : "job:" + job.id),
      subject: kinds2[job.kind] || "执行任务",
      icon: icon || jobIcons[job.kind] || "file",
      userItemId: job.userItemId || live?.userItemId,
      updatedAt: Math.max(job.updatedAt || 0, flow?.updatedAt || 0, live?.prompts[0]?.observedAt || 0) || s.updatedAt
    });
  }
  return rows;
}
function projectRows({ projects, sessions, runs, live, tabs = /* @__PURE__ */ new Map(), plan, profileKey: account, now = Date.now() }) {
  const tasks = [], history = [], byChat = /* @__PURE__ */ new Map(), seen = /* @__PURE__ */ new Set();
  const byId = new Map(projects.map((p) => [p.id, p]));
  for (const s of sessions) {
    const { profileKey, workspaceId, sessionId, updatedAt } = s;
    const project = byId.get(workspaceId);
    if (!project) continue;
    const tab = tabs.get(sessionId);
    const title = tab?.customLabel?.trim() || sceneTitle(s.title) || "未命名对话";
    const base = { profileKey, workspaceId, project, sessionId, updatedAt, title, renamed: !!tab?.customLabel?.trim(), chatTitle: title, key: JSON.stringify([profileKey, workspaceId, sessionId]) };
    history.push({ ...base, group: "history", type: "history", progress: "查看原对话", icon: "message" });
    const items = executionRows(s, base, live.get(sessionId), now);
    byChat.set(sessionId, { base, items });
    tasks.push(...items);
    for (const todo of s.todos || []) {
      tasks.push({
        ...base,
        key: base.key + "|todo:" + todo.id,
        title: todo.title,
        subject: "待办",
        type: "todo",
        icon: "list",
        todo,
        group: todo.done ? "done" : "attention",
        progress: todo.done ? "已完成" : "待办未完成"
      });
    }
  }
  if (plan?.verified && plan.profileKey === account && byId.has(plan.workspaceId) && ["等你确认", "待补充", "准备分工"].includes(plan.label)) {
    const { profileKey, workspaceId, id: sessionId } = plan;
    tasks.push({
      profileKey,
      workspaceId,
      project: byId.get(workspaceId),
      sessionId,
      key: JSON.stringify([profileKey, workspaceId, sessionId, "preview"]),
      plan,
      type: "team",
      subject: "任务分工",
      icon: "workflow",
      updatedAt: plan.updatedAt,
      title: plan.title && plan.title.length <= 16 ? plan.title : assignmentTitle(plan.intent) || plan.title || "确认分工",
      chatTitle: plan.intent || plan.title,
      group: { "等你确认": "pending", "待补充": "attention", "准备分工": "running" }[plan.label],
      progress: plan.label
    });
  }
  for (const run of runs) {
    const project = byId.get(run.workspaceId);
    if (!project || seen.has(run.id) || !runStatuses[run.status]) continue;
    seen.add(run.id);
    const chat = byChat.get(run.chatSessionId);
    if (run.chatSessionId && (!chat || chat.base.workspaceId !== project.id)) continue;
    const related2 = chat?.items.find((row2) => !row2.automation && run.startedAt && row2.job.startedAt >= run.startedAt && (run.status !== "completed" || row2.job.startedAt <= run.updatedAt));
    const done = run.status === "completed", pending = run.waiting === "permission", reply = run.waiting === "question";
    const row = related2 || {
      ...chat?.base,
      key: "automation:" + run.id,
      workspaceId: project.id,
      project,
      group: done ? "done" : pending ? "pending" : reply ? "attention" : ["pending", "dispatching", "dispatched"].includes(run.status) ? "running" : "attention",
      progress: pending ? "等待授权" : reply ? "等你回复" : runStatuses[run.status],
      updatedAt: run.updatedAt,
      icon: "bolt"
    };
    Object.assign(row, { title: run.title || "自动化运行", type: "automation", subject: "自动化", automation: run });
    if (!related2) tasks.push(row);
  }
  return { tasks, history };
}
function groupRows(rows, { query = "", workspace = "", type = "", ascending = false } = {}) {
  const picked = rows.filter((row) => (!workspace || row.workspaceId === workspace) && (!type || row.type === type) && matchesQuery(query, row.title, row.chatTitle, row.project.name, row.progress, row.subject, typeNames[row.type]));
  const order = picked.some((x) => x.group === "pending") ? ["pending", "running", "attention", "done"] : ["attention", "running", "done", "history"];
  return order.flatMap((key) => {
    const items = picked.filter((r) => r.group === key).sort((a, b) => (ascending ? 1 : -1) * (a.updatedAt - b.updatedAt) || a.key.localeCompare(b.key));
    return items.length ? [{ key, rows: items }] : [];
  });
}
function nextPending(key, queue, available) {
  const next = new Set(available);
  const index = queue.indexOf(key);
  return [...queue.slice(index + 1), ...queue.slice(0, Math.max(0, index)), ...available].find((k) => k !== key && next.has(k)) || null;
}

// TaskFeed.js
function initial() {
  return { projects: [], sessions: [], runs: [], errors: [], healthy: [], live: /* @__PURE__ */ new Map(), tabs: /* @__PURE__ */ new Map(), last: /* @__PURE__ */ new Map(), loading: true };
}
function createTaskFeed(React, useStore, env) {
  const { useEffect, useLayoutEffect, useState, useRef, useCallback } = React;
  return function useFeed(visible2) {
    const [feed, setFeed] = useState(initial);
    const [plan, setPlan] = useState(null);
    const run = useRef(null);
    const refresh = useCallback(() => run.current?.(true), []);
    useLayoutEffect(() => {
      if (!visible2) setFeed(initial());
    }, [visible2]);
    const folders = useStore((s) => s.folderWorkspaces);
    const trees = useStore((s) => s.worktreesByRepo);
    const repos = useStore((s) => s.repos);
    const signals = useStore((s) => s.agentStatusByPaneKey);
    const status = [...signals?.values?.() || []].map((s) => [s.worktreeId, s.tabId, s.state].join(":")).join("|");
    useEffect(() => {
      if (!visible2) return;
      let revision = 0;
      const change = async ({ detail }) => {
        if (!detail?.id) return;
        const ticket = ++revision;
        setPlan((prev) => prev?.id === detail.id ? null : prev);
        const { id: sessionId, profileKey, workspaceId, label } = detail;
        if (!profileKey || !workspaceId || !["准备分工", "等你确认", "待补充"].includes(label)) return;
        const current = () => {
          const state = useStore.getState();
          const tab = state.getActiveTab(workspaceId);
          return state.activeWorktreeId === workspaceId && state.activeWorkspaceExecutionHostId === "local" && tab?.entityId === sessionId && tab.agentSessionAgent === "studio-local" && tab.executionHostId === "local" && !tab.privateSession && !tab.memoryOnly && !tab.archived;
        };
        if (!current()) return;
        try {
          const page = await env.chat(null, "taskPage", { workspaceId, sessionId, profileKey, preview: true });
          if (ticket === revision && page.preview && page.profileKey === profileKey && current())
            setPlan({ ...detail, verified: true, unsent: true, updatedAt: Date.now() });
        } catch {
        }
      };
      window.addEventListener("studio-plan-state", change);
      window.dispatchEvent(new Event("studio-check-plan"));
      return () => {
        revision++;
        window.removeEventListener("studio-plan-state", change);
        setPlan(null);
      };
    }, [visible2]);
    useEffect(() => {
      if (!visible2) return;
      let timer, active = false, again = false, unreadySince = null, autoAt = 0, autoRevision = 0, automation = { runs: [], error: false };
      const openedAt = Date.now();
      const controller = new AbortController(), { signal } = controller;
      async function load(force = false) {
        if (signal.aborted) return;
        clearTimeout(timer);
        if (force) autoAt = 0;
        if (active) {
          again = true;
          return;
        }
        active = true;
        let busy = false;
        try {
          const projects = catalog(useStore.getState());
          const autoPending = Date.now() - autoAt >= 3e4;
          if (autoPending) {
            autoAt = Date.now();
            const request = ++autoRevision;
            readAutomations(env, signal).then((result) => {
              if (signal.aborted || request !== autoRevision) return;
              automation = result;
              setFeed((old) => ({ ...old, runs: result.runs, autoError: result.error }));
            });
          }
          const data = await readProjects(env, projects, signal);
          if (signal.aborted) return;
          const firstFailure = unreadySince === null;
          if (!data.errors.length) unreadySince = null;
          else if (firstFailure) unreadySince = Date.now();
          const settling = unreadySince !== null && Date.now() - unreadySince < 2400;
          if (settling && (firstFailure || !data.healthy.length)) again = "settling";
          if (settling && !data.healthy.length && !data.sessions.length) {
            setFeed((old) => ({ ...initial(), projects, last: old.last, profileKey: old.profileKey }));
            return;
          }
          const state = useStore.getState();
          const tabs = admittedTabs(data.sessions, state);
          const sessions = liveTargets(data.sessions, state);
          const live = /* @__PURE__ */ new Map();
          for (let n = 0; n < sessions.length && !signal.aborted; n += 4) {
            await Promise.all(sessions.slice(n, n + 4).map(async (scope) => {
              try {
                live.set(scope.sessionId, await readWork(env, scope));
              } catch {
              }
            }));
          }
          if (signal.aborted) return;
          const updated = Date.now();
          busy = [...live.values()].some((w) => w.working || w.prompts.length > 0);
          setFeed((previous) => {
            const last = previous.profileKey === data.profileKey ? new Map(previous.last) : /* @__PURE__ */ new Map();
            for (const id of data.healthy) last.set(id, updated);
            return { ...data, projects, live, tabs, updated, last, loading: false, runs: automation.runs, autoError: automation.error };
          });
        } catch {
          if (!signal.aborted) setFeed({ ...initial(), failed: true, loading: false });
        } finally {
          active = false;
          if (!signal.aborted) {
            const changing = [...useStore.getState().agentStatusByPaneKey?.values?.() || []].some((s) => ["blocked", "working", "waiting"].includes(s.state));
            const timely = Date.now() - openedAt < 3500;
            timer = setTimeout(load, again === "settling" ? 400 : again ? 20 : document.hidden ? 3e4 : timely ? 750 : busy || changing ? 2200 : 13e3);
            again = false;
          }
        }
      }
      run.current = load;
      const focus2 = () => {
        if (!document.hidden) load();
      };
      load();
      window.addEventListener("focus", focus2);
      document.addEventListener("visibilitychange", focus2);
      return () => {
        controller.abort();
        clearTimeout(timer);
        run.current = null;
        window.removeEventListener("focus", focus2);
        document.removeEventListener("visibilitychange", focus2);
      };
    }, [visible2, folders, trees, repos]);
    useEffect(() => {
      if (!visible2) return;
      const timer = setTimeout(() => run.current?.(), 140);
      return () => clearTimeout(timer);
    }, [status]);
    return { feed, plan, refresh };
  };
}

// Theme.jsx
var ACCENT_KEY = "studio.ui.accent";
var CUSTOM_KEY = "studio.ui.custom";
var THEME_EVENT = "studio-ui-theme";
var DEFAULT_CUSTOM = "#6d3be0";
var UI_MODES = [
  ["light", "浅色", "冰晶晨雾亮色液态毛玻璃"],
  ["dark", "深色", "黑曜极光暗色折射毛玻璃"],
  ["system", "跟随系统", "自动匹配 macOS 系统明暗外观"]
];
var UI_ACCENTS = [
  {
    id: "cobalt",
    name: "星云蓝靛",
    swatch: "#1459cf",
    swatchEnd: "#3544bd",
    lightPrimary: "#1459cf",
    lightDeep: "#0f449c",
    lightActive: "#0c387f",
    partner: "#3544bd",
    partnerHover: "#273499",
    darkAccent: "#80b4ff",
    darkMark: "#b8d6ff",
    darkPartner: "#96a8ff",
    lightTint: "#e6f0ff",
    darkTint: "#1c3661",
    lightHover: "#eef5ff",
    darkHover: "#233d69",
    lightStroke: "#c8dcfa",
    darkStroke: "#3a5a87"
  },
  {
    id: "teal",
    name: "冰川青翠",
    swatch: "#0b7560",
    swatchEnd: "#0277bd",
    lightPrimary: "#0b7560",
    lightDeep: "#085c4b",
    lightActive: "#06483b",
    partner: "#0277bd",
    partnerHover: "#075985",
    darkAccent: "#34eab0",
    darkMark: "#8ef5d1",
    darkPartner: "#5cc8ff",
    lightTint: "#e2f7f1",
    darkTint: "#123b36",
    lightHover: "#ebfbf6",
    darkHover: "#184741",
    lightStroke: "#baeae0",
    darkStroke: "#2b6e63"
  },
  {
    id: "rose",
    name: "落日粉金",
    swatch: "#be184b",
    swatchEnd: "#c2410c",
    lightPrimary: "#be184b",
    lightDeep: "#9b113c",
    lightActive: "#7d0d30",
    partner: "#c2410c",
    partnerHover: "#9a3412",
    darkAccent: "#fb7185",
    darkMark: "#fecdd3",
    darkPartner: "#fdba74",
    lightTint: "#fde8ef",
    darkTint: "#451b2c",
    lightHover: "#fef1f5",
    darkHover: "#522135",
    lightStroke: "#f9c6d6",
    darkStroke: "#7d3450"
  },
  {
    id: "cyan",
    name: "极昼天青",
    swatch: "#0369a1",
    swatchEnd: "#0f766e",
    lightPrimary: "#0369a1",
    lightDeep: "#075280",
    lightActive: "#064066",
    partner: "#0f766e",
    partnerHover: "#115e59",
    darkAccent: "#38bdf8",
    darkMark: "#9be1ff",
    darkPartner: "#5eead4",
    lightTint: "#e3f3fc",
    darkTint: "#133854",
    lightHover: "#edf7fd",
    darkHover: "#194363",
    lightStroke: "#bee3f8",
    darkStroke: "#2c638a"
  },
  {
    id: "violet",
    name: "霓虹紫玫",
    swatch: "#5b37d6",
    swatchEnd: "#be185d",
    lightPrimary: "#5b37d6",
    lightDeep: "#4626b5",
    lightActive: "#371c96",
    partner: "#be185d",
    partnerHover: "#9d174d",
    darkAccent: "#b79eff",
    darkMark: "#d8cbff",
    darkPartner: "#f472b6",
    lightTint: "#efeaff",
    darkTint: "#2b2056",
    lightHover: "#f4f0ff",
    darkHover: "#342865",
    lightStroke: "#d8ccff",
    darkStroke: "#544296"
  },
  {
    id: "amber",
    name: "琥珀暖阳",
    swatch: "#9a4706",
    swatchEnd: "#b91c1c",
    lightPrimary: "#9a4706",
    lightDeep: "#7c3704",
    lightActive: "#632b03",
    partner: "#b91c1c",
    partnerHover: "#991b1b",
    darkAccent: "#fbbf24",
    darkMark: "#fde68a",
    darkPartner: "#fca5a5",
    lightTint: "#fef1e3",
    darkTint: "#422814",
    lightHover: "#fff6ed",
    darkHover: "#4f3018",
    lightStroke: "#f7d6b5",
    darkStroke: "#7a4c25"
  },
  {
    id: "indigo",
    name: "深空靛青",
    swatch: "#3544bd",
    swatchEnd: "#0369a1",
    lightPrimary: "#3544bd",
    lightDeep: "#273499",
    lightActive: "#1d2778",
    partner: "#0369a1",
    partnerHover: "#075280",
    darkAccent: "#96a8ff",
    darkMark: "#c7d2fe",
    darkPartner: "#67e8f9",
    lightTint: "#e9ecff",
    darkTint: "#202959",
    lightHover: "#f1f3ff",
    darkHover: "#28336b",
    lightStroke: "#cbd2fc",
    darkStroke: "#46549c"
  },
  {
    id: "slate",
    name: "曜石银光",
    swatch: "#334155",
    swatchEnd: "#4338ca",
    lightPrimary: "#334155",
    lightDeep: "#1e293b",
    lightActive: "#0f172a",
    partner: "#4338ca",
    partnerHover: "#3730a3",
    darkAccent: "#cbd5e1",
    darkMark: "#f1f5f9",
    darkPartner: "#a5b4fc",
    lightTint: "#eaf0f6",
    darkTint: "#222d3d",
    lightHover: "#f1f5f9",
    darkHover: "#2a374a",
    lightStroke: "#cbd5e1",
    darkStroke: "#475569"
  }
];
var clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
var revealRadius = (x, y, w, h) => Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
function springStep({ x, v }, target, dt, k = 230, damping = 27) {
  const step = Math.min(dt, 1 / 30);
  const nextV = v + (k * (target - x) - damping * v) * step;
  return { x: x + nextV * step, v: nextV };
}
function normalizeHex(input) {
  if (typeof input !== "string") return null;
  const clean = input.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(clean)) return clean;
  if (/^#[0-9a-f]{3}$/.test(clean)) return "#" + clean[1] + clean[1] + clean[2] + clean[2] + clean[3] + clean[3];
  return null;
}
function hexToRgb(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [v >> 16 & 255, v >> 8 & 255, v & 255];
}
function rgbToHex(r, g, b) {
  const c = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return "#" + c(r) + c(g) + c(b);
}
function rgbToHsl(r, g, b) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToHex(h, s, l) {
  const hue = (h % 360 + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(hue / 60 % 2 - 1));
  const m = l - c / 2;
  const [r, g, b] = hue < 60 ? [c, x, 0] : hue < 120 ? [x, c, 0] : hue < 180 ? [0, c, x] : hue < 240 ? [0, x, c] : hue < 300 ? [x, 0, c] : [c, 0, x];
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}
function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrastRatio(a, b) {
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
function clampDarkenForLight(h, s, startL, bgHex, minRatio) {
  let l = Math.min(0.52, Math.max(0.18, startL));
  for (let i = 0; i < 36; i++) {
    const hex = hslToHex(h, s, l);
    if (contrastRatio(hex, bgHex) >= minRatio) return { hex, l };
    l = Math.max(0.12, l - 0.018);
  }
  return { hex: hslToHex(h, s, l), l };
}
function clampLightenForDark(h, s, startL, bgHex, minRatio) {
  let l = Math.max(0.62, Math.min(0.88, startL));
  for (let i = 0; i < 36; i++) {
    const hex = hslToHex(h, s, l);
    if (contrastRatio(hex, bgHex) >= minRatio) return { hex, l };
    l = Math.min(0.93, l + 0.018);
  }
  return { hex: hslToHex(h, s, l), l };
}
function deriveCustomPalette(rawHex) {
  const base = normalizeHex(rawHex) || DEFAULT_CUSTOM;
  const [r, g, b] = hexToRgb(base);
  const [h, rawS, rawL] = rgbToHsl(r, g, b);
  const s = Math.max(0.38, Math.min(0.88, rawS || 0.62));
  const primary = clampDarkenForLight(h, s, rawL, "#f4f7fc", 4.8);
  const deep = clampDarkenForLight(h, Math.min(0.9, s + 0.04), primary.l - 0.07, "#eaf0fa", 6.4);
  const active = hslToHex(h, Math.min(0.92, s + 0.05), Math.max(0.11, deep.l - 0.06));
  const partnerH = (h + 28) % 360;
  const partner = clampDarkenForLight(partnerH, Math.min(0.88, s + 0.03), primary.l + 0.01, "#ffffff", 4.7);
  const partnerHover = hslToHex(partnerH, Math.min(0.9, s + 0.04), Math.max(0.14, partner.l - 0.06));
  const darkAcc = clampLightenForDark(h, Math.min(0.92, Math.max(0.55, s)), 0.72, "#162235", 5.4);
  const darkMark = clampLightenForDark(h, Math.min(0.9, Math.max(0.48, s - 0.06)), Math.min(0.9, darkAcc.l + 0.09), "#1c2b45", 7.2);
  const darkPartner = clampLightenForDark(partnerH, Math.min(0.9, Math.max(0.5, s)), 0.74, "#162235", 5.2);
  return {
    id: "custom",
    name: "自定义",
    swatch: base,
    swatchEnd: partner.hex,
    lightPrimary: primary.hex,
    lightDeep: deep.hex,
    lightActive: active,
    partner: partner.hex,
    partnerHover,
    darkAccent: darkAcc.hex,
    darkMark: darkMark.hex,
    darkPartner: darkPartner.hex,
    lightTint: hslToHex(h, Math.min(0.78, s), 0.95),
    darkTint: hslToHex(h, Math.min(0.56, s), 0.22),
    lightHover: hslToHex(h, Math.min(0.74, s), 0.97),
    darkHover: hslToHex(h, Math.min(0.52, s), 0.26),
    lightStroke: hslToHex(h, Math.min(0.68, s), 0.87),
    darkStroke: hslToHex(h, Math.min(0.48, s), 0.38)
  };
}
function resolveUiPalette(accentId, customHex) {
  if (accentId === "custom") return deriveCustomPalette(customHex);
  return UI_ACCENTS.find((item) => item.id === accentId) || UI_ACCENTS[0];
}
function readStorage(key) {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage?.getItem(key) || null;
  } catch {
    return null;
  }
}
function writeStorage(key, value) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage?.setItem(key, value);
  } catch {
  }
}
function readUiTheme() {
  const rawAccent = readStorage(ACCENT_KEY) || "cobalt";
  const custom = normalizeHex(readStorage(CUSTOM_KEY)) || DEFAULT_CUSTOM;
  const accent = rawAccent === "custom" || UI_ACCENTS.some((x) => x.id === rawAccent) ? rawAccent : "cobalt";
  return { accent, custom, palette: resolveUiPalette(accent, custom) };
}
var USER_VARS = [
  "--user-jade",
  "--user-ivy",
  "--user-partner",
  "--user-action-primary",
  "--user-action-hover",
  "--user-action-active",
  "--user-focus-ring",
  "--user-action-gradient",
  "--user-action-gradient-hover",
  "--user-tb-mark",
  "--user-tb-current",
  "--user-tb-hover",
  "--user-tb-stroke"
];
function syncUiThemeDom() {
  if (typeof document === "undefined" || !document.documentElement) return readUiTheme();
  const current = readUiTheme();
  const { palette: p } = current;
  const root = document.documentElement;
  root.dataset.studioAccent = p.id;
  root.style.setProperty("--studio-swatch", p.swatch);
  root.style.setProperty("--studio-swatch-end", p.swatchEnd || p.partner);
  root.style.setProperty("--user-partner", `light-dark(${p.partner},${p.darkPartner || p.darkAccent})`);
  if (p.id === "cobalt") {
    for (const key of USER_VARS) {
      if (key !== "--user-partner") root.style.removeProperty(key);
    }
  } else {
    root.style.setProperty("--user-jade", `light-dark(${p.lightPrimary},${p.darkAccent})`);
    root.style.setProperty("--user-ivy", `light-dark(${p.lightDeep},${p.darkMark})`);
    root.style.setProperty("--user-action-primary", p.lightPrimary);
    root.style.setProperty("--user-action-hover", p.lightDeep);
    root.style.setProperty("--user-action-active", p.lightActive);
    root.style.setProperty("--user-focus-ring", p.darkAccent);
    root.style.setProperty("--user-action-gradient", `linear-gradient(135deg,${p.lightPrimary} 0%,${p.partner} 100%)`);
    root.style.setProperty("--user-action-gradient-hover", `linear-gradient(135deg,${p.lightDeep} 0%,${p.partnerHover} 100%)`);
    root.style.setProperty("--user-tb-mark", `light-dark(${p.lightDeep},${p.darkMark})`);
    root.style.setProperty("--user-tb-current", `light-dark(${p.lightTint},${p.darkTint})`);
    root.style.setProperty("--user-tb-hover", `light-dark(${p.lightHover},${p.darkHover})`);
    root.style.setProperty("--user-tb-stroke", `light-dark(${p.lightStroke},${p.darkStroke})`);
  }
  return current;
}
function prefersReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  try {
    return !!window.matchMedia("(prefers-reduced-motion: reduce)")?.matches;
  } catch {
    return false;
  }
}
function resolveOrigin(event) {
  if (typeof window === "undefined") return { x: 0, y: 0 };
  const w = window.innerWidth || 1200, h = window.innerHeight || 800;
  if (event && Number.isFinite(event.clientX) && Number.isFinite(event.clientY) && (event.clientX !== 0 || event.clientY !== 0)) {
    return { x: event.clientX, y: event.clientY };
  }
  const el = event?.currentTarget || event?.target;
  if (el?.getBoundingClientRect) {
    const r = el.getBoundingClientRect();
    if (r.width || r.height) return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }
  return { x: w / 2, y: h / 2 };
}
var activeTransition = null;
var transitionGeneration = 0;
function runThemeReveal(event, mutate) {
  if (typeof document === "undefined" || typeof window === "undefined" || typeof document.startViewTransition !== "function" || prefersReducedMotion()) {
    return mutate();
  }
  const gen = ++transitionGeneration;
  if (activeTransition) {
    try {
      activeTransition.skipTransition();
    } catch {
    }
    activeTransition = null;
  }
  const w = window.innerWidth || 1200, h = window.innerHeight || 800;
  const { x, y } = resolveOrigin(event);
  const radius = Math.ceil(revealRadius(x, y, w, h) + 8);
  const root = document.documentElement;
  root.style.setProperty("--vt-x", `${Math.round(x)}px`);
  root.style.setProperty("--vt-y", `${Math.round(y)}px`);
  root.style.setProperty("--vt-r", `${radius}px`);
  root.dataset.vtReveal = "1";
  let result;
  try {
    const vt = document.startViewTransition(async () => {
      result = await mutate();
    });
    activeTransition = vt;
    Promise.resolve(vt?.finished).catch(() => {
    }).finally(() => {
      if (transitionGeneration === gen) {
        activeTransition = null;
        delete root.dataset.vtReveal;
      }
    });
  } catch {
    delete root.dataset.vtReveal;
    return mutate();
  }
  return result;
}
var motionInstalled = false;
var cardSprings = /* @__PURE__ */ new WeakMap();
var sliderAnims = /* @__PURE__ */ new WeakMap();
var SLIDER_GROUPS = ".pw-switch,.studio-mode-grid,.tb-header > nav,.folio-pref-tabs,.folio-live-threads,.sa-nav,[data-tab-group-strip-id]";
var ACTIVE_ITEM = '[aria-pressed="true"],[aria-current],[aria-selected="true"],[data-active="true"]';
function ensureStudioMotion() {
  if (motionInstalled || typeof window === "undefined" || typeof document === "undefined") return;
  motionInstalled = true;
  const syncHidden = () => {
    if (!document.documentElement) return;
    if (document.hidden) document.documentElement.dataset.docHidden = "1";
    else delete document.documentElement.dataset.docHidden;
  };
  syncHidden();
  document.addEventListener("visibilitychange", syncHidden);
  let pendingFlip = null;
  const captureFlip = (e) => {
    if (prefersReducedMotion()) return;
    const group = e.target?.closest?.(SLIDER_GROUPS);
    if (!group) return;
    const current = group.querySelector(ACTIVE_ITEM);
    if (!current || typeof current.animate !== "function") return;
    const rect = current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pendingFlip = { group, prevEl: current, rect, ts: performance.now() };
  };
  const playFlip = () => {
    const snap = pendingFlip;
    if (!snap) return;
    pendingFlip = null;
    if (performance.now() - snap.ts > 600) return;
    requestAnimationFrame(() => {
      const next = snap.group.querySelector(ACTIVE_ITEM);
      if (!next || next === snap.prevEl || typeof next.animate !== "function") return;
      const nr = next.getBoundingClientRect();
      if (!nr.width || !nr.height) return;
      const dx = snap.rect.left - nr.left;
      const dy = snap.rect.top - nr.top;
      if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;
      try {
        sliderAnims.get(next)?.cancel();
      } catch {
      }
      try {
        const anim = next.animate([
          { transform: `translate(${dx.toFixed(1)}px,${dy.toFixed(1)}px) scale(${clamp(snap.rect.width / nr.width, 0.86, 1.16).toFixed(3)},${clamp(snap.rect.height / nr.height, 0.88, 1.14).toFixed(3)})` },
          { transform: "none" }
        ], { duration: 260, easing: "cubic-bezier(0.16, 1, 0.3, 1)" });
        sliderAnims.set(next, anim);
      } catch {
      }
    });
  };
  window.addEventListener("pointerdown", captureFlip, true);
  window.addEventListener("keydown", (e) => {
    if (["Enter", " ", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) captureFlip(e);
  }, true);
  window.addEventListener("click", playFlip, true);
  window.addEventListener("keyup", (e) => {
    if (["Enter", " ", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) playFlip();
  }, true);
  const selector = ".folio-try-body,.folio-welcome-preview,.studio-bento-card";
  let activeCard = null;
  function releaseCard(card) {
    if (!card) return;
    const prev = cardSprings.get(card);
    if (prev?.raf) cancelAnimationFrame(prev.raf);
    card.style.setProperty("--glare-alpha", "0");
    if (prefersReducedMotion()) {
      card.style.removeProperty("--tilt-rx");
      card.style.removeProperty("--tilt-ry");
      delete card.dataset.tilting;
      return;
    }
    let rx = { x: prev?.rx ?? 0, v: prev?.vx ?? 0 };
    let ry = { x: prev?.ry ?? 0, v: prev?.vy ?? 0 };
    let last = performance.now();
    const state = { rx: rx.x, ry: ry.x, vx: rx.v, vy: ry.v, raf: 0 };
    cardSprings.set(card, state);
    const tick = (now) => {
      const dt = Math.min((now - last) / 1e3, 1 / 30);
      last = now;
      rx = springStep(rx, 0, dt);
      ry = springStep(ry, 0, dt);
      state.rx = rx.x;
      state.ry = ry.x;
      state.vx = rx.v;
      state.vy = ry.v;
      if (Math.abs(rx.x) < 0.08 && Math.abs(ry.x) < 0.08 && Math.abs(rx.v) < 0.08 && Math.abs(ry.v) < 0.08) {
        card.style.removeProperty("--tilt-rx");
        card.style.removeProperty("--tilt-ry");
        delete card.dataset.tilting;
        state.raf = 0;
        return;
      }
      card.style.setProperty("--tilt-rx", `${rx.x.toFixed(2)}deg`);
      card.style.setProperty("--tilt-ry", `${ry.x.toFixed(2)}deg`);
      state.raf = requestAnimationFrame(tick);
    };
    state.raf = requestAnimationFrame(tick);
  }
  window.addEventListener("pointermove", (e) => {
    if (prefersReducedMotion()) return;
    const card = e.target?.closest?.(selector) || null;
    if (activeCard && activeCard !== card) releaseCard(activeCard);
    activeCard = card;
    if (!card) return;
    const prev = cardSprings.get(card);
    if (prev?.raf) {
      cancelAnimationFrame(prev.raf);
      prev.raf = 0;
    }
    const r = card.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const nx = clamp((e.clientX - r.left) / r.width, 0, 1);
    const ny = clamp((e.clientY - r.top) / r.height, 0, 1);
    const targetRx = clamp((0.5 - ny) * 7, -4.5, 4.5);
    const targetRy = clamp((nx - 0.5) * 7, -4.5, 4.5);
    card.dataset.tilting = "1";
    card.style.setProperty("--tilt-rx", `${targetRx.toFixed(2)}deg`);
    card.style.setProperty("--tilt-ry", `${targetRy.toFixed(2)}deg`);
    card.style.setProperty("--glare-x", `${(nx * 100).toFixed(1)}%`);
    card.style.setProperty("--glare-y", `${(ny * 100).toFixed(1)}%`);
    card.style.setProperty("--glare-alpha", "1");
    cardSprings.set(card, { rx: targetRx, ry: targetRy, vx: 0, vy: 0, raf: 0 });
  }, { passive: true });
  window.addEventListener("pointerout", (e) => {
    if (!activeCard) return;
    if (!e.relatedTarget || !activeCard.contains(e.relatedTarget)) {
      releaseCard(activeCard);
      activeCard = null;
    }
  }, { passive: true });
  const clearAll = () => {
    if (activeCard) {
      releaseCard(activeCard);
      activeCard = null;
    }
  };
  window.addEventListener("pointercancel", clearAll, { passive: true });
  window.addEventListener("blur", clearAll);
}
function broadcastTheme() {
  syncUiThemeDom();
  if (typeof window !== "undefined") {
    const Ev = window.Event || Event;
    window.dispatchEvent(new Ev(THEME_EVENT));
  }
}
function setUiAccent(id, event) {
  const next = id === "custom" || UI_ACCENTS.some((x) => x.id === id) ? id : "cobalt";
  const apply = () => {
    writeStorage(ACCENT_KEY, next);
    broadcastTheme();
  };
  if (event) runThemeReveal(event, apply);
  else apply();
}
function setUiCustomColor(hex) {
  const clean = normalizeHex(hex);
  if (!clean) return;
  writeStorage(CUSTOM_KEY, clean);
  writeStorage(ACCENT_KEY, "custom");
  broadcastTheme();
}
function isEffectiveDark(mode) {
  if (mode === "dark") return true;
  if (mode === "light") return false;
  if (typeof document !== "undefined" && document.documentElement?.classList.contains("dark")) return true;
  if (typeof document !== "undefined" && document.documentElement?.classList.contains("light")) return false;
  if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
    try {
      return !!window.matchMedia("(prefers-color-scheme: dark)")?.matches;
    } catch {
    }
  }
  return false;
}
function setHostThemeMode(useStore, nextMode, event) {
  if (!useStore?.getState) return;
  const state = useStore.getState();
  if (!state) return;
  const apply = async () => {
    if (typeof document !== "undefined" && document.documentElement && (nextMode === "dark" || nextMode === "light")) {
      document.documentElement.classList.toggle("dark", nextMode === "dark");
      document.documentElement.classList.toggle("light", nextMode === "light");
    }
    if (typeof state.updateSettingsOrThrow === "function") {
      try {
        await state.updateSettingsOrThrow({ theme: nextMode });
      } catch {
      }
    } else if (typeof state.updateSettings === "function") {
      state.updateSettings({ theme: nextMode });
    }
  };
  if (event) return runThemeReveal(event, apply);
  return void apply();
}
var modePaths = {
  light: "M12 3v2.2M12 18.8V21M4.2 12H2M22 12h-2.2M6.3 6.3 4.8 4.8M19.2 19.2l-1.5-1.5M17.7 6.3l1.5-1.5M4.8 19.2l1.5-1.5M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
  dark: "M20.4 14.8A8.5 8.5 0 0 1 9.2 3.6a8.5 8.5 0 1 0 11.2 11.2Z",
  system: "M4 5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Zm4 15h8m-4-4v4",
  palette: "M12 3a9 9 0 0 0 0 18h1.4a2.1 2.1 0 0 0 1.5-3.6 1.7 1.7 0 0 1 1.2-2.9H17a4 4 0 0 0 4-4c0-4.2-4-7.5-9-7.5ZM7.5 11.5a1 1 0 1 0 .1 0Zm2.5-3.5a1 1 0 1 0 .1 0Zm4.5 0a1 1 0 1 0 .1 0Z"
};
function useUiTheme(React) {
  const [snapshot, setSnapshot] = React.useState(() => readUiTheme());
  React.useLayoutEffect(() => {
    ensureStudioMotion();
    setSnapshot(syncUiThemeDom());
    const refresh = () => setSnapshot(syncUiThemeDom());
    window.addEventListener(THEME_EVENT, refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener(THEME_EVENT, refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);
  return snapshot;
}
function createThemeWidgets(React, useStore) {
  const { useState, useRef, useEffect } = React;
  function ThemeIcon({ name }) {
    return /* @__PURE__ */ React.createElement(
      "svg",
      {
        width: "16",
        height: "16",
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        strokeWidth: "1.75",
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "aria-hidden": "true"
      },
      /* @__PURE__ */ React.createElement("path", { d: modePaths[name] || modePaths.palette })
    );
  }
  function ThemePanel({ mode, onMode, disabled }) {
    const { accent, custom, palette } = useUiTheme(React);
    const activeMode = mode || "system";
    return /* @__PURE__ */ React.createElement("div", { className: "studio-theme-panel", "data-theme-panel": "" }, /* @__PURE__ */ React.createElement("div", { className: "studio-theme-block" }, /* @__PURE__ */ React.createElement("div", { className: "studio-theme-head" }, /* @__PURE__ */ React.createElement("strong", null, "明暗材质"), /* @__PURE__ */ React.createElement("span", null, UI_MODES.find((m) => m[0] === activeMode)?.[1] || "跟随系统")), /* @__PURE__ */ React.createElement("div", { className: "studio-mode-grid", role: "group", "aria-label": "明暗模式" }, UI_MODES.map(([key, label, tip]) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key,
        type: "button",
        className: "studio-mode-pill",
        "data-theme-mode": key,
        "aria-pressed": activeMode === key,
        disabled,
        title: tip,
        onClick: (e) => runThemeReveal(e, () => {
          if (typeof document !== "undefined" && typeof document.startViewTransition === "function" && (key === "dark" || key === "light")) {
            document.documentElement.classList.toggle("dark", key === "dark");
            document.documentElement.classList.toggle("light", key === "light");
          }
          return onMode(key);
        })
      },
      /* @__PURE__ */ React.createElement(ThemeIcon, { name: key }),
      /* @__PURE__ */ React.createElement("span", null, label)
    )))), /* @__PURE__ */ React.createElement("div", { className: "studio-theme-block" }, /* @__PURE__ */ React.createElement("div", { className: "studio-theme-head" }, /* @__PURE__ */ React.createElement("strong", null, "双色极光主题"), /* @__PURE__ */ React.createElement("span", null, palette.name, accent === "custom" ? " · " + custom.toUpperCase() : "")), /* @__PURE__ */ React.createElement("div", { className: "studio-swatch-grid", role: "group", "aria-label": "界面主题色" }, UI_ACCENTS.map((item) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key: item.id,
        type: "button",
        className: "studio-swatch-chip",
        "data-accent-choice": item.id,
        "aria-pressed": accent === item.id,
        title: item.name,
        onClick: (e) => setUiAccent(item.id, e)
      },
      /* @__PURE__ */ React.createElement(
        "i",
        {
          className: "studio-swatch-orb",
          "aria-hidden": "true",
          style: { "--orb-a": item.swatch, "--orb-b": item.swatchEnd }
        }
      ),
      /* @__PURE__ */ React.createElement("span", null, item.name)
    )), /* @__PURE__ */ React.createElement(
      "label",
      {
        className: "studio-swatch-chip studio-swatch-custom",
        "data-accent-choice": "custom",
        "data-active": accent === "custom" || void 0,
        title: "自选任意界面颜色"
      },
      /* @__PURE__ */ React.createElement(
        "i",
        {
          className: "studio-swatch-orb studio-swatch-rainbow",
          "aria-hidden": "true",
          style: { "--orb-a": custom, "--orb-b": deriveCustomPalette(custom).partner }
        }
      ),
      /* @__PURE__ */ React.createElement("span", null, "自定义"),
      /* @__PURE__ */ React.createElement(
        "input",
        {
          type: "color",
          "aria-label": "自定义界面主题色",
          value: custom,
          onClick: (e) => {
            if (accent !== "custom") setUiAccent("custom", e);
          },
          onChange: (e) => setUiCustomColor(e.target.value)
        }
      )
    ))));
  }
  function ThemeQuickButton({ className, compact: compact2, placement = "side" }) {
    const mode = useStore((s) => s.settings?.theme || "system");
    const { palette } = useUiTheme(React);
    const [open, setOpen] = useState(false);
    const [coords, setCoords] = useState(null);
    const wrap = useRef(null), btn = useRef(null), pop = useRef(null);
    React.useLayoutEffect(() => {
      if (!open) return;
      const updatePos = () => {
        const r = wrap.current?.getBoundingClientRect?.();
        if (!r || typeof window === "undefined") return;
        const vw = window.innerWidth || 1200, vh = window.innerHeight || 800;
        if (placement === "side") {
          setCoords({ left: Math.round(r.right + 12) + "px", bottom: Math.max(12, Math.round(vh - r.bottom - 6)) + "px" });
        } else {
          setCoords({ top: Math.round(r.bottom + 8) + "px", right: Math.max(12, Math.round(vw - r.right)) + "px" });
        }
      };
      updatePos();
      try {
        pop.current?.showPopover?.();
      } catch {
      }
      window.addEventListener("resize", updatePos);
      return () => {
        window.removeEventListener("resize", updatePos);
        try {
          if (pop.current?.matches?.(":popover-open")) pop.current.hidePopover();
        } catch {
        }
      };
    }, [open, placement]);
    useEffect(() => {
      if (!open) return;
      const onPointer = (e) => {
        if (wrap.current?.contains(e.target) || pop.current?.contains(e.target)) return;
        setOpen(false);
      };
      const onKey = (e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
          btn.current?.focus({ preventScroll: true });
        }
      };
      document.addEventListener("pointerdown", onPointer);
      window.addEventListener("keydown", onKey, true);
      return () => {
        document.removeEventListener("pointerdown", onPointer);
        window.removeEventListener("keydown", onKey, true);
      };
    }, [open]);
    const darkNow = isEffectiveDark(mode);
    const nextMode = darkNow ? "light" : "dark";
    const currentModeText = darkNow ? "深色" : "浅色";
    const nextModeText = darkNow ? "切换为浅色模式" : "切换为深色模式";
    return /* @__PURE__ */ React.createElement("div", { className: "studio-theme-anchor " + (className || ""), ref: wrap, "data-placement": placement }, /* @__PURE__ */ React.createElement("div", { className: "studio-theme-capsule", role: "group", "aria-label": "明暗与主题配色" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "studio-mode-quick",
        "data-quick-mode": nextMode,
        "aria-label": nextModeText + "（当前" + currentModeText + "）",
        title: nextModeText + " · 点击触发圆形转场",
        onClick: (e) => setHostThemeMode(useStore, nextMode, e)
      },
      /* @__PURE__ */ React.createElement(ThemeIcon, { name: darkNow ? "dark" : "light" }),
      !compact2 && /* @__PURE__ */ React.createElement("span", null, currentModeText)
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        ref: btn,
        type: "button",
        className: "studio-theme-trigger",
        "aria-expanded": open,
        "aria-haspopup": "dialog",
        "aria-label": "主题色面板，当前" + palette.name,
        title: "选择双色极光主题与明暗材质（当前：" + palette.name + "）",
        onClick: () => setOpen((v) => !v)
      },
      /* @__PURE__ */ React.createElement("i", { className: "studio-theme-dot", "aria-hidden": "true" }),
      !compact2 && /* @__PURE__ */ React.createElement("span", null, "配色")
    )), open && /* @__PURE__ */ React.createElement(
      "div",
      {
        ref: pop,
        popover: "manual",
        className: "studio-theme-popover",
        style: coords || void 0,
        role: "dialog",
        "aria-label": "外观与主题色"
      },
      /* @__PURE__ */ React.createElement(ThemePanel, { mode, onMode: (next) => setHostThemeMode(useStore, next) })
    ));
  }
  return { ThemePanel, ThemeQuickButton, ThemeIcon };
}

// TaskList.jsx
function createTaskList(React, { Icon, Brand, timeLabel: timeLabel2, useStore }) {
  const { useRef, useEffect, useLayoutEffect } = React;
  const ThemeQuickButton = useStore ? createThemeWidgets(React, useStore).ThemeQuickButton : null;
  function Pick({ label, icon, value, onChange, items }) {
    const current = items.find((x) => x.id === value)?.name || label;
    return /* @__PURE__ */ React.createElement("label", { className: "tb-picker", "data-filtered": !!value || void 0, title: current }, /* @__PURE__ */ React.createElement(Icon, { name: icon }), /* @__PURE__ */ React.createElement("span", null, current), /* @__PURE__ */ React.createElement(Icon, { name: "down" }), /* @__PURE__ */ React.createElement("select", { "aria-label": label, value, onChange: (e) => onChange(e.target.value) }, /* @__PURE__ */ React.createElement("option", { value: "" }, label), items.map((p) => /* @__PURE__ */ React.createElement("option", { key: p.id, value: p.id }, p.name, items.some((i) => i.id !== p.id && i.name === p.name) && p.path ? " · " + p.path : ""))));
  }
  function Header({ fullScreen, mode, query, patch, search, go, create, busy, canReturn, onReturn }) {
    const nav = [["tasks", "list", "所有任务"], ["history", "message", "对话历史"], ["project", "folder", "项目"], ["automations", "bolt", "自动化"]];
    const more = useRef(null);
    useLayoutEffect(() => {
      syncUiThemeDom();
    }, []);
    useEffect(() => {
      const close = (e) => {
        if (more.current && !more.current.contains(e.target)) more.current.open = false;
      };
      document.addEventListener("pointerdown", close);
      return () => document.removeEventListener("pointerdown", close);
    }, []);
    const links = nav.map(([key, name, title]) => /* @__PURE__ */ React.createElement(
      "button",
      {
        key,
        "data-tab": key,
        "aria-current": mode === key ? "page" : void 0,
        disabled: busy,
        onClick: () => {
          if (more.current) more.current.open = false;
          go(key);
        }
      },
      /* @__PURE__ */ React.createElement(Icon, { name }),
      title
    ));
    return /* @__PURE__ */ React.createElement("header", { className: "tb-header", "data-full": fullScreen || void 0 }, /* @__PURE__ */ React.createElement("div", { className: "tb-brand" }, /* @__PURE__ */ React.createElement(Brand, null), /* @__PURE__ */ React.createElement("span", null, "本地助手")), /* @__PURE__ */ React.createElement("nav", { "aria-label": "主导航" }, links), /* @__PURE__ */ React.createElement("details", { className: "tb-more", ref: more }, /* @__PURE__ */ React.createElement("summary", { "aria-label": "展开导航" }, /* @__PURE__ */ React.createElement(Icon, { name: "more" }), /* @__PURE__ */ React.createElement("span", null, mode === "tasks" ? "所有任务" : "对话历史")), /* @__PURE__ */ React.createElement("nav", { "aria-label": "紧凑导航" }, links)), /* @__PURE__ */ React.createElement("label", { className: "tb-search" }, /* @__PURE__ */ React.createElement(Icon, { name: "find" }), /* @__PURE__ */ React.createElement(
      "input",
      {
        ref: search,
        value: query,
        "aria-label": mode === "tasks" ? "搜索任务或项目" : "搜索对话或项目",
        placeholder: mode === "tasks" ? "搜索任务或项目" : "搜索对话或项目",
        onChange: (e) => patch({ query: e.target.value })
      }
    ), query ? /* @__PURE__ */ React.createElement("button", { "aria-label": "清空搜索", onClick: () => {
      patch({ query: "" });
      search.current?.focus();
    } }, /* @__PURE__ */ React.createElement(Icon, { name: "close" })) : /* @__PURE__ */ React.createElement("kbd", null, "⌘ K")), canReturn && /* @__PURE__ */ React.createElement("button", { className: "tb-back-session", "data-return-chat": "", disabled: busy, onClick: onReturn, title: "返回当前对话 ⇧⌘0", "aria-label": "返回当前对话" }, /* @__PURE__ */ React.createElement(Icon, { name: "previous" }), /* @__PURE__ */ React.createElement("span", null, "返回对话")), /* @__PURE__ */ React.createElement("button", { className: "tb-create", "data-create": "", disabled: busy, onClick: create, "aria-label": "新建任务" }, /* @__PURE__ */ React.createElement(Icon, { name: "plus" }), /* @__PURE__ */ React.createElement("span", null, "新建任务")), ThemeQuickButton && /* @__PURE__ */ React.createElement(ThemeQuickButton, { className: "tb-head-theme", compact: true, placement: "bottom" }), /* @__PURE__ */ React.createElement("button", { className: "tb-gear", title: "设置", "aria-label": "设置", disabled: busy, onClick: () => go("settings") }, /* @__PURE__ */ React.createElement(Icon, { name: "gear" })));
  }
  function Entry({ row, selected, select, onKeyDown }) {
    const team = row.type === "team", auto = row.type === "automation";
    const stamp = row.updatedAt ? timeLabel2(row.updatedAt) : "";
    const meta = row.project.name + " · " + stamp;
    return /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "tb-row",
        "data-row": row.key,
        "aria-pressed": selected,
        tabIndex: selected ? 0 : -1,
        title: [row.title, row.project.name, row.progress, stamp].join(" · "),
        "aria-label": [row.title, row.project.name, row.progress, stamp].join("，"),
        onClick: () => select(row.key),
        onKeyDown
      },
      /* @__PURE__ */ React.createElement("span", { className: "tb-name" }, /* @__PURE__ */ React.createElement(Icon, { name: row.icon }), /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("strong", null, row.title), /* @__PURE__ */ React.createElement("small", null, meta))),
      /* @__PURE__ */ React.createElement("span", { className: "tb-project", title: row.project.path }, /* @__PURE__ */ React.createElement(Icon, { name: "folder", "data-folder": row.project.tone }), /* @__PURE__ */ React.createElement("span", null, row.project.name)),
      /* @__PURE__ */ React.createElement("span", { className: "tb-progress", "data-alert": row.group === "attention" && row.progress !== "待办未完成" || void 0 }, (team || auto) && /* @__PURE__ */ React.createElement("span", { className: "tb-kind" }, /* @__PURE__ */ React.createElement(Icon, { name: team ? "workflow" : "bolt" }), typeNames[row.type], /* @__PURE__ */ React.createElement("i", null)), /* @__PURE__ */ React.createElement("span", null, row.progress)),
      /* @__PURE__ */ React.createElement("time", { title: row.updatedAt ? new Date(row.updatedAt).toLocaleString("zh-CN") : "" }, stamp)
    );
  }
  function Warning({ feed, refresh }) {
    if (!feed.errors.length && !feed.failed && !feed.autoError) return null;
    const errors = feed.errors.map((p) => p.name + (feed.last.get(p.id) ? "（上次成功 " + timeLabel2(feed.last.get(p.id)) + "）" : ""));
    if (feed.autoError) errors.push("自动化");
    return /* @__PURE__ */ React.createElement("div", { className: "tb-warning", role: "status" }, /* @__PURE__ */ React.createElement(Icon, { name: "alert" }), /* @__PURE__ */ React.createElement("span", { title: errors.join("、") }, feed.failed ? "暂时无法读取任务" : "部分记录不可用 · " + errors.join("、")), /* @__PURE__ */ React.createElement("button", { onClick: refresh }, /* @__PURE__ */ React.createElement(Icon, { name: "refresh" }), "重试"));
  }
  function List({
    feed,
    mode,
    options,
    patch,
    grouped,
    total,
    selected,
    select,
    onKeyDown,
    refresh,
    create,
    scroll,
    collapsed,
    toggle,
    limit,
    more,
    error
  }) {
    const { query, workspace, type, ascending } = options;
    const history = mode === "history";
    const filtered = !!(query || workspace || type);
    const clear = () => patch({ query: "", type: "", workspace: "" });
    const issue = feed.errors.length || feed.failed || feed.autoError;
    const projects = feed.projects;
    return /* @__PURE__ */ React.createElement("section", { className: "tb-list", "aria-label": history ? "对话历史" : "所有任务" }, /* @__PURE__ */ React.createElement("div", { className: "tb-tools" }, /* @__PURE__ */ React.createElement("h1", null, history ? "对话历史" : "所有任务"), /* @__PURE__ */ React.createElement("span", { className: "tb-total" }, feed.loading ? "" : (issue ? "已载入 " : "") + total + (history ? " 段" : " 项")), /* @__PURE__ */ React.createElement("div", { className: "tb-push" }), /* @__PURE__ */ React.createElement(Pick, { label: "全部项目", icon: "folder", value: workspace, onChange: (workspace2) => patch({ workspace: workspace2 }), items: projects }), !history && /* @__PURE__ */ React.createElement(
      Pick,
      {
        label: "筛选",
        icon: "filter",
        value: type,
        onChange: (type2) => patch({ type: type2 }),
        items: Object.entries(typeNames).filter(([key]) => key !== "history").map(([id, name]) => ({ id, name }))
      }
    )), /* @__PURE__ */ React.createElement(Warning, { feed, refresh }), error && /* @__PURE__ */ React.createElement("div", { className: "tb-warning", role: "alert" }, /* @__PURE__ */ React.createElement(Icon, { name: "alert" }), error), /* @__PURE__ */ React.createElement("div", { className: "tb-labels", "aria-label": "列表列名" }, /* @__PURE__ */ React.createElement("span", null, history ? "对话标题" : "任务名称"), /* @__PURE__ */ React.createElement("span", null, "所属项目"), /* @__PURE__ */ React.createElement("span", null, history ? "操作" : "当前进展"), /* @__PURE__ */ React.createElement("button", { "aria-label": ascending ? "按更新时间从新到旧" : "按更新时间从旧到新", onClick: () => patch({ ascending: !ascending }) }, "更新时间", /* @__PURE__ */ React.createElement(Icon, { name: "sort", "data-up": ascending || void 0 }))), /* @__PURE__ */ React.createElement("div", { className: "tb-scroll scrollbar-sleek", ref: scroll, "aria-busy": feed.loading }, grouped.map(({ key, rows }) => {
      const [label, icon] = groups[key];
      const closed = collapsed.includes(key);
      const paged = key === "done" || key === "history";
      return /* @__PURE__ */ React.createElement("section", { key, className: "tb-group", "aria-label": label }, /* @__PURE__ */ React.createElement("button", { className: "tb-section", "aria-expanded": !closed, onClick: () => toggle(key) }, /* @__PURE__ */ React.createElement(Icon, { name: "down" }), /* @__PURE__ */ React.createElement(Icon, { name: icon, "data-tone": key }), label, /* @__PURE__ */ React.createElement("small", null, rows.length)), !closed && /* @__PURE__ */ React.createElement(React.Fragment, null, (paged ? rows.slice(0, limit) : rows).map((row) => /* @__PURE__ */ React.createElement(
        Entry,
        {
          key: row.key,
          row,
          selected: row.key === selected,
          select,
          onKeyDown
        }
      )), paged && rows.length > limit && /* @__PURE__ */ React.createElement("button", { className: "tb-more-rows", onClick: more }, "加载更多", key === "done" ? "已完成的任务" : "对话", " · 还剩 ", rows.length - limit, " 项", /* @__PURE__ */ React.createElement(Icon, { name: "down" }))));
    }), !total && /* @__PURE__ */ React.createElement("div", { className: "tb-empty", role: "status" }, /* @__PURE__ */ React.createElement(Icon, { name: feed.loading ? "loader" : filtered ? "find" : history ? "message" : "list" }), /* @__PURE__ */ React.createElement("h2", null, feed.loading ? "正在同步项目…" : filtered ? "没有匹配的记录" : issue ? "可用项目中暂无记录" : history ? "还没有对话" : "还没有任务"), !feed.loading && (filtered ? /* @__PURE__ */ React.createElement("button", { className: "tb-secondary", "data-clear-filter": "", onClick: clear }, "清除筛选") : /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("p", null, history ? "开始对话后，可以在这里查找原文。" : "开始一项任务，就能在这里查看进度和待确认的操作。"), /* @__PURE__ */ React.createElement("button", { className: "tb-primary", onClick: create }, /* @__PURE__ */ React.createElement(Icon, { name: "plus" }), "新建任务"))))), /* @__PURE__ */ React.createElement("footer", { className: "tb-footer" }, /* @__PURE__ */ React.createElement("button", { title: "刷新任务与对话", "aria-label": "刷新任务与对话", onClick: refresh }, /* @__PURE__ */ React.createElement(Icon, { name: "refresh" }), /* @__PURE__ */ React.createElement("span", null, feed.updated ? "更新于 " + timeLabel2(feed.updated) : "刷新")), filtered && /* @__PURE__ */ React.createElement("button", { className: "tb-clear", onClick: clear }, "清除筛选"), /* @__PURE__ */ React.createElement("span", { className: "tb-push" }), /* @__PURE__ */ React.createElement("span", null, feed.healthy.length, " 个项目 · ", total, history ? " 段对话" : " 项任务")));
  }
  return { Header, List };
}

// TaskInspector.jsx
var fullTime = (t) => new Date(t).toLocaleString("zh-CN", { hour12: false });
var when = (t) => new Date(t).toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
function summary(row, prompt, info) {
  if (row.progress === "请求已过期") return ["请求已过期", "这次请求已超过有效期。请回到原对话核对结果。", "核对原操作", "回到原对话", "确认最新状态后再决定是否需要重试。"];
  if (prompt?.body.kind === "question") return ["需要你补充信息", prompt.body.question, "你的回复", "继续当前任务", "回复只会发给这条请求。"];
  if (info) {
    const reason = prompt.body.decisionReason || prompt.body.description;
    if (info.kind === "read") return [
      info.files.length === 1 ? "允许读取" + info.files[0].split("/").at(-1) + "？" : "允许读取这 " + info.files.length + " 项资料？",
      reason || "本轮需要读取你选中的资料，才能按要求核对内容。",
      "确认本次读取范围",
      row.job?.kind === "source" ? "查找原文" : "继续核对资料",
      row.job?.kind === "source" ? "查找匹配的原文和位置。拒绝后停止本次查找，原对话保留。" : "拒绝后停止这次读取，原对话保留。后续操作需要单独确认。"
    ];
    if (info.destination) return [
      "允许新建 " + info.format + " 文件吗？",
      reason || "内容已生成，确认后将在下方位置创建文件。",
      "确认新建位置",
      "核对保存结果",
      "新建后会回读文件并报告结果。拒绝后仍可在原对话查看内容。"
    ];
    if (info.kind === "write") return [
      info.head,
      reason || "请核对目标位置和写入范围。",
      "确认本次写入范围",
      "核对写入结果",
      "允许只代表已授权。请在原对话核对执行结果和文件位置。"
    ];
    return [
      "允许执行这项操作吗？",
      reason || "请核对请求原文和工作目录，决定是否允许本次操作。",
      "本次操作",
      "查看执行结果",
      "只答复当前请求。后续权限需要单独确认。"
    ];
  }
  if (row.group === "history") return [row.title, "在原对话中继续提问或查看答复。", "所属项目", "继续对话", "已打开的标签和未发送的内容会保留。"];
  if (row.todo) return [row.title, "这条待办保存在原对话中。", "待办状态", "查看待办", "打开原对话的待办面板，查看或更新进度。"];
  if (row.plan?.label === "待补充") return ["需要你补充信息", row.plan.question || "请补充本次任务的要求。", "当前进度", "补充要求", "回到原对话补充要求。原来的内容还在输入框中。"];
  if (row.plan?.label === "准备分工") return ["正在准备分工", "分工建议生成后，你可以先核对再决定是否开始。", "当前进度", "查看分工", "在原对话查看或取消这次分工。"];
  if (row.plan) return ["确认任务分工", "可在原对话调整每一步的分工。", "执行顺序", "确认后开始", "分工和文件权限分别确认。"];
  if (row.automation && !row.live) return [row.title, "自动化的实际运行记录。", "本次运行", "查看运行记录", "打开自动化查看本次运行的详情和输出。"];
  if (row.group === "done") return [row.title, "原会话已经结束这次执行。", "执行结果", "查看成果", "在原对话核对完整答复、原文依据和相关文件。"];
  if (row.group === "running") return [row.title, "本机助手正在处理这项任务。", "当前进度", "接下来", "可以回到原对话查看详细进度。需要你决定时，请求会出现在清单中。"];
  const text = {
    已拒绝: "本次请求已拒绝，其他请求不受影响。",
    已暂停: "原进度已经保留，可以先查看已完成的步骤。",
    已中断: "执行中断，建议先核对最后完成的步骤。",
    已停止: "任务已停止，原对话仍然保留。",
    未完成: "这次任务未完成，请核对原因后再试。",
    核对导出: "已授权导出，保存结果待核对。请先查看项目文件和检查点。"
  }[row.progress] || "还没有确认当前执行状态，请回到原对话核对。";
  if (!row.run && row.job?.kind === "source" && row.progress === "未完成")
    return [row.title, text, "失败原因", "补全查找条件", "回到原对话，用 @ 选择一个项目文件，再输入想查找的关键词。"];
  return [
    row.title,
    text,
    "最近进度",
    row.run && !row.run.published ? "查看工作流" : "检查原对话",
    row.run && !row.run.published ? "核对进度后，可在原对话发送 /继续 从未完成的步骤接着做。" : "如果涉及写入，请先核实结果，避免重复操作。"
  ];
}
function scopeSummary(info) {
  if (info.destination) return "新建 · " + info.destination.split("/").at(-1);
  if (info.kind !== "read") return info.head || "本次操作";
  if (info.files.length === 1) return "读取 · " + info.files[0];
  return "读取 " + info.files.length + " 项 · " + info.files[0] + " 等";
}
function createInspector(React, { Icon, env }) {
  const { useState, useEffect } = React;
  function Node({ step, title, extra, children, anchor, id }) {
    return /* @__PURE__ */ React.createElement("section", { className: "tb-node tb-" + step, ref: anchor, id, tabIndex: anchor ? -1 : void 0 }, /* @__PURE__ */ React.createElement("span", { className: "tb-spot", "aria-hidden": "true" }, step === "first" && /* @__PURE__ */ React.createElement(Icon, { name: "tick" })), /* @__PURE__ */ React.createElement("div", { className: "tb-line" }, /* @__PURE__ */ React.createElement("h3", null, title), extra), children);
  }
  function Scope({ row, info }) {
    if (info.destination) {
      const path = info.destination;
      const prefix = row.project.path.replace(/\/$/, "") + "/";
      const local3 = path.startsWith(prefix);
      return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("div", { className: "tb-path" }, /* @__PURE__ */ React.createElement(Icon, { name: "fileUp" }), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("strong", { dir: "ltr" }, path.split("/").at(-1)), /* @__PURE__ */ React.createElement("small", { dir: "ltr" }, local3 ? row.project.name + "/" + path.slice(prefix.length) : path))), /* @__PURE__ */ React.createElement("p", { className: "tb-note" }, /* @__PURE__ */ React.createElement(Icon, { name: "safe" }), "仅创建这一个文件，不覆盖已有文件。"), /* @__PURE__ */ React.createElement("details", { className: "tb-raw" }, /* @__PURE__ */ React.createElement("summary", null, "完整请求与绝对路径"), /* @__PURE__ */ React.createElement("pre", { dir: "ltr" }, info.raw)));
    }
    return /* @__PURE__ */ React.createElement(React.Fragment, null, info.kind === "read" ? /* @__PURE__ */ React.createElement(React.Fragment, null, info.files.map((path, n) => /* @__PURE__ */ React.createElement("div", { className: "tb-path", key: n }, /* @__PURE__ */ React.createElement(Icon, { name: "file" }), /* @__PURE__ */ React.createElement("div", null, /* @__PURE__ */ React.createElement("strong", null, path.split("/").at(-1)), /* @__PURE__ */ React.createElement("small", null, path.startsWith("粘贴的文本 ") ? path : row.project.name + "/" + path)))), /* @__PURE__ */ React.createElement("p", { className: "tb-note" }, /* @__PURE__ */ React.createElement(Icon, { name: "safe" }), "仅限本轮读取，文件修改和命令另行确认。")) : /* @__PURE__ */ React.createElement("pre", { className: "tb-command", dir: "ltr" }, info.raw), info.kind !== "read" && /* @__PURE__ */ React.createElement("p", { className: "tb-note" }, /* @__PURE__ */ React.createElement(Icon, { name: "folder" }), "工作目录　", row.project.path), info.kind === "read" && /* @__PURE__ */ React.createElement("details", { className: "tb-raw" }, /* @__PURE__ */ React.createElement("summary", null, "完整请求与工作目录"), /* @__PURE__ */ React.createElement("pre", { dir: "ltr" }, info.raw), /* @__PURE__ */ React.createElement("p", null, row.project.path)));
  }
  function Result({ row }) {
    const [result, setResult] = useState("");
    useEffect(() => {
      let live = true;
      readResult(env, row).then((text) => {
        if (live) setResult(text);
      }, () => {
      });
      return () => {
        live = false;
      };
    }, [row.key, row.group, row.job.status, row.job.resultItemId]);
    return result ? /* @__PURE__ */ React.createElement("p", { className: "tb-quote tb-excerpt" }, result) : null;
  }
  function Status({ row }) {
    const steps = row.plan?.steps || row.live?.steps;
    return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("p", null, row.group === "history" ? row.project.path : row.progress, row.run && " · 已完成 " + row.run.done + " / " + row.run.total + " 步"), row.job?.resultItemId && /* @__PURE__ */ React.createElement(Result, { key: row.job.resultItemId, row }), steps?.length > 0 && /* @__PURE__ */ React.createElement("ol", { className: "tb-steps" }, steps.map((s, n) => /* @__PURE__ */ React.createElement("li", { key: n }, /* @__PURE__ */ React.createElement("span", null, s.status === "completed" ? "已完成" : s.status === "in_progress" ? "进行中" : n + 1), /* @__PURE__ */ React.createElement("span", null, s.content || s.name, s.role ? " · " + s.role : "")))), row.automation && /* @__PURE__ */ React.createElement("p", { className: "tb-note" }, { manual: "手动运行", scheduled: "定时运行", event: "事件触发" }[row.automation.trigger] || "自动化记录", row.automation.occurrenceCount > 1 ? " · 合并 " + row.automation.occurrenceCount + " 次" : ""), row.updatedAt > 0 && /* @__PURE__ */ React.createElement("p", { className: "tb-note" }, /* @__PURE__ */ React.createElement(Icon, { name: "clock" }), fullTime(row.updatedAt), " 更新"));
  }
  function Original({ row }) {
    const [text, setText] = useState(null);
    useEffect(() => {
      if (!row.userItemId) return;
      let mounted = true;
      readOrigin(env, row, row.userItemId).then((value) => {
        if (mounted) setText(value);
      }, () => {
        if (mounted) setText("");
      });
      return () => {
        mounted = false;
      };
    }, [row.profileKey, row.workspaceId, row.sessionId, row.userItemId]);
    if (row.plan?.intent) return /* @__PURE__ */ React.createElement("p", { className: "tb-quote" }, row.plan.intent);
    if (!row.userItemId) return /* @__PURE__ */ React.createElement("p", null, row.subject || row.title);
    if (text === null) return /* @__PURE__ */ React.createElement("p", null, "正在查看原始要求…");
    if (!text) return /* @__PURE__ */ React.createElement("p", null, "请在原对话查看完整要求。");
    return text.length > 220 ? /* @__PURE__ */ React.createElement("details", { className: "tb-raw" }, /* @__PURE__ */ React.createElement("summary", null, text.slice(0, 110), "…　展开原话"), /* @__PURE__ */ React.createElement("p", null, text)) : /* @__PURE__ */ React.createElement("p", { className: "tb-quote" }, text);
  }
  return function Inspector({
    row,
    previous,
    next,
    index,
    total,
    nextTask,
    select,
    back,
    open,
    decide,
    disabled,
    heading,
    draft,
    setDraft,
    error,
    now,
    stale: stale2
  }) {
    const [stopping, setStopping] = useState(false);
    const scope = React.useRef(null), scopeId = React.useId();
    const prompt = row.live?.prompts[0];
    const info = prompt?.body.kind === "approval" ? approvalInfo(prompt.body) : null;
    const question = prompt?.body.kind === "question";
    const [headline, reason, middle, last, detail] = summary(row, prompt, info);
    const expiry = expiresAt(prompt);
    const expired = expiry > 0 && expiry <= now;
    const choose = !expired && !stale2 && editable(prompt) && row.progress !== "请求已过期";
    const canStop = row.group === "running" && row.live?.working && !!row.live.turnId && !prompt && !stale2;
    const scopeLabel = info?.kind === "read" ? "允许读取一次" : info?.destination ? "允许新建一次" : info?.kind === "write" ? "允许本次写入" : "允许本次操作";
    const primary = row.plan?.label === "待补充" ? "回到原对话补充" : row.plan ? "查看并调整分工" : row.todo ? "打开待办" : row.automation && !row.sessionId ? "查看自动化" : row.group === "done" ? "查看成果" : row.group === "history" ? "继续对话" : row.run ? "查看工作流" : "回到原对话";
    const [label, icon] = groups[row.group];
    return /* @__PURE__ */ React.createElement("aside", { className: "tb-inspector", "aria-label": "任务详情" }, /* @__PURE__ */ React.createElement("div", { className: "tb-bar" }, /* @__PURE__ */ React.createElement("button", { className: "tb-return", onClick: back, "aria-label": "返回清单" }, /* @__PURE__ */ React.createElement(Icon, { name: "previous" }), "清单"), /* @__PURE__ */ React.createElement(Icon, { name: icon, "data-tone": row.group }), /* @__PURE__ */ React.createElement("strong", null, row.group === "attention" && question ? "等你回复" : label), total > 0 && /* @__PURE__ */ React.createElement("div", { className: "tb-cycle" }, /* @__PURE__ */ React.createElement("button", { "aria-label": "上一项", disabled: !previous || disabled, onClick: () => select(previous) }, /* @__PURE__ */ React.createElement(Icon, { name: "previous" })), "第 ", index + 1, " / ", total, " 条", /* @__PURE__ */ React.createElement("button", { "aria-label": "下一项", disabled: !next || disabled, onClick: () => select(next) }, /* @__PURE__ */ React.createElement(Icon, { name: "next" })))), /* @__PURE__ */ React.createElement("div", { className: "tb-review scrollbar-sleek" }, /* @__PURE__ */ React.createElement("div", { className: "tb-meta" }, /* @__PURE__ */ React.createElement(Icon, { name: "folder", "data-folder": row.project.tone }), /* @__PURE__ */ React.createElement("span", { title: row.project.path }, row.project.name), /* @__PURE__ */ React.createElement("i", null, "·"), /* @__PURE__ */ React.createElement("span", null, prompt ? row.title : row.subject || "对话历史")), /* @__PURE__ */ React.createElement("h2", { ref: heading, tabIndex: "-1" }, headline), /* @__PURE__ */ React.createElement("p", { className: "tb-intro" }, reason), /* @__PURE__ */ React.createElement("div", { className: "tb-nodes" }, /* @__PURE__ */ React.createElement(
      Node,
      {
        step: "first",
        title: row.userItemId || row.plan?.intent ? "你的要求" : row.group === "history" ? "对话标题" : "任务来源",
        extra: row.sessionId && /* @__PURE__ */ React.createElement("button", { "data-open-original": "", disabled, onClick: () => open(row) }, "查看原对话", /* @__PURE__ */ React.createElement(Icon, { name: "open" }))
      },
      /* @__PURE__ */ React.createElement(Original, { row })
    ), /* @__PURE__ */ React.createElement(
      Node,
      {
        step: "focus",
        title: middle,
        anchor: info ? scope : void 0,
        id: scopeId,
        extra: expiry > 0 && /* @__PURE__ */ React.createElement("span", { className: "tb-deadline", title: fullTime(expiry) }, expired ? "已过期" : when(expiry) + " 前有效")
      },
      info ? /* @__PURE__ */ React.createElement(Scope, { row, info }) : question && choose ? /* @__PURE__ */ React.createElement(
        "textarea",
        {
          className: "tb-answer",
          rows: 4,
          value: draft,
          maxLength: 8e3,
          "aria-label": "你的回复",
          placeholder: prompt.body.freeTextInput?.placeholder || "补充这项任务需要的信息",
          onChange: (e) => setDraft(e.target.value),
          disabled,
          onKeyDown: (e) => e.stopPropagation()
        }
      ) : /* @__PURE__ */ React.createElement(Status, { row }),
      prompt && !choose && !expired && /* @__PURE__ */ React.createElement("p", { className: "tb-note" }, "请回到原对话核对完整请求。")
    ), /* @__PURE__ */ React.createElement(Node, { step: "last", title: last }, /* @__PURE__ */ React.createElement("p", null, detail)))), /* @__PURE__ */ React.createElement("div", { className: "tb-decision" }, choose && info && !error && /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "tb-scope-jump",
        "aria-controls": scopeId,
        disabled,
        onClick: () => {
          scope.current?.focus({ preventScroll: true });
          scope.current?.scrollIntoView({ block: "start" });
        }
      },
      /* @__PURE__ */ React.createElement("span", null, scopeSummary(info)),
      /* @__PURE__ */ React.createElement("b", null, "查看范围"),
      /* @__PURE__ */ React.createElement(Icon, { name: "down" })
    ), error ? /* @__PURE__ */ React.createElement("p", { className: "tb-fault", role: "alert" }, error) : choose && info ? /* @__PURE__ */ React.createElement("p", { className: "tb-next" }, nextTask ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("span", null, "下一项"), /* @__PURE__ */ React.createElement("b", null, nextTask.title), /* @__PURE__ */ React.createElement("small", null, "需单独确认")) : row.live.prompts.length > 1 ? "同一任务还有其他请求，请逐项确认。" : "本次决定只适用于这条请求。") : canStop && stopping ? /* @__PURE__ */ React.createElement("p", null, "停止当前执行？已完成的操作会保留。") : null, /* @__PURE__ */ React.createElement("div", { className: "tb-actions" }, choose && /* @__PURE__ */ React.createElement("button", { className: "tb-later", "data-choice": "later", onClick: () => decide("later"), disabled }, /* @__PURE__ */ React.createElement(Icon, { name: "clock" }), question ? "保留草稿" : "稍后处理"), choose && info ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "tb-secondary",
        "data-choice": "deny",
        disabled,
        onClick: (e) => decide("deny", e)
      },
      "拒绝"
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "tb-primary",
        "data-choice": "once",
        disabled,
        onClick: (e) => decide("once", e)
      },
      /* @__PURE__ */ React.createElement(Icon, { name: "safe" }),
      disabled ? "处理中…" : scopeLabel
    )) : choose && question ? /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "tb-primary",
        disabled: !draft.trim() || disabled,
        "data-choice": "reply",
        onClick: (e) => decide("reply", e)
      },
      "发送回复"
    ) : canStop && stopping ? /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("button", { className: "tb-secondary", onClick: () => setStopping(false) }, "继续执行"), /* @__PURE__ */ React.createElement("button", { className: "tb-primary tb-danger", disabled, onClick: (e) => decide("stop", e) }, "确认停止")) : /* @__PURE__ */ React.createElement(React.Fragment, null, canStop && /* @__PURE__ */ React.createElement("button", { className: "tb-later", onClick: () => setStopping(true) }, /* @__PURE__ */ React.createElement(Icon, { name: "stop" }), "停止任务"), /* @__PURE__ */ React.createElement("button", { className: "tb-primary", disabled, onClick: () => open(row, true) }, primary, /* @__PURE__ */ React.createElement(Icon, { name: "open" }))))));
  };
}

// TaskWindow.jsx
var defaults = () => ({ workspace: "", type: "", query: "", ascending: false, selected: null, collapsed: [], limit: 60 });
var focus = (node) => node?.focus({ preventScroll: true });
var wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
var composing = (e) => e.isComposing || e.keyCode === 229 || e.nativeEvent?.isComposing;
function localChat(state) {
  return !state.activeWorkspaceKey?.startsWith("person:") && (!state.activeWorkspaceExecutionHostId || state.activeWorkspaceExecutionHostId === "local");
}
function createTaskBoard(React, useStore, tools, nav) {
  const { useState, useEffect, useLayoutEffect, useRef, useMemo } = React;
  const { Icon, Brand } = createSymbols(React);
  const { timeLabel: timeLabel2, setMode: setMode2, startChat, reveal } = tools;
  const env = { chat: (...args) => window.studio.chat(...args), rpc: (...args) => nav.rpc(...args) };
  const useFeed = createTaskFeed(React, useStore, env);
  const { Header, List } = createTaskList(React, { Icon, Brand, timeLabel: timeLabel2, useStore });
  const Inspector = createInspector(React, { Icon, env });
  const state = () => useStore.getState();
  function Divider({ width, setWidth }) {
    const drag = useRef(null), bar = useRef(null);
    const minimum = 336;
    const [range, setRange] = useState({ now: minimum, max: minimum });
    useLayoutEffect(() => {
      const frame = bar.current.parentElement;
      function measure() {
        const space = frame.getBoundingClientRect().width || window.innerWidth;
        const max = Math.max(minimum, Math.round(Math.min(space - 423, space * 0.59)));
        const actual = frame.querySelector(".tb-inspector")?.getBoundingClientRect().width;
        const now = Math.max(minimum, Math.min(max, Math.round(actual || width || minimum)));
        setRange((last) => last.now === now && last.max === max ? last : { now, max });
      }
      measure();
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }, [width]);
    function clamp2(value) {
      setWidth(Math.max(minimum, Math.min(range.max, Math.round(value))));
    }
    return /* @__PURE__ */ React.createElement(
      "div",
      {
        ref: bar,
        className: "tb-divider",
        role: "separator",
        "aria-orientation": "vertical",
        "aria-label": "调整详情宽度",
        tabIndex: 0,
        "aria-valuemin": minimum,
        "aria-valuemax": range.max,
        "aria-valuenow": range.now,
        "aria-valuetext": range.now + " 像素",
        onDoubleClick: () => setWidth(0),
        onPointerDown: (e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          drag.current = e.pointerId;
        },
        onPointerMove: (e) => {
          if (drag.current === e.pointerId) clamp2(window.innerWidth - e.clientX);
        },
        onLostPointerCapture: () => {
          drag.current = null;
        },
        onKeyDown: (e) => {
          if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
            e.preventDefault();
            clamp2(range.now + (e.key === "ArrowLeft" ? 24 : -24));
          }
          if (e.key === "Home") {
            e.preventDefault();
            setWidth(0);
          }
        }
      }
    );
  }
  function TaskPicker({ projects, active, choose, close, busy, problem }) {
    const dialog = useRef(null), locationId = React.useId();
    const [id, setId] = useState(projects.some((p) => p.id === active) ? active : projects[0]?.id || "");
    useLayoutEffect(() => {
      const panel = dialog.current;
      panel.showModal();
      return () => panel.close();
    }, []);
    return /* @__PURE__ */ React.createElement(
      "dialog",
      {
        ref: dialog,
        className: "tb-picker-dialog",
        "aria-label": "新建任务",
        "data-paints-over-native-views": "",
        onCancel: (e) => {
          e.preventDefault();
          if (!busy) close();
        },
        onKeyDown: (e) => e.stopPropagation()
      },
      /* @__PURE__ */ React.createElement("h2", null, "新建任务", /* @__PURE__ */ React.createElement("button", { "aria-label": "关闭", onClick: close, disabled: busy }, /* @__PURE__ */ React.createElement(Icon, { name: "close" }))),
      /* @__PURE__ */ React.createElement("label", null, "所属项目", /* @__PURE__ */ React.createElement("select", { "aria-describedby": locationId, value: id, disabled: busy, onChange: (e) => setId(e.target.value) }, projects.map((p) => /* @__PURE__ */ React.createElement("option", { key: p.id, value: p.id }, p.name, projects.some((other) => other.name === p.name && other.id !== p.id) ? " · " + p.path : "")))),
      /* @__PURE__ */ React.createElement("p", { id: locationId, className: "tb-picker-location", dir: "ltr" }, projects.find((p) => p.id === id)?.path),
      /* @__PURE__ */ React.createElement("p", null, "在新对话里输入任务，用 @ 添加这个项目中的材料。需要分工时，先查看建议再确认。"),
      problem && /* @__PURE__ */ React.createElement("p", { role: "alert", className: "tb-fault" }, problem),
      /* @__PURE__ */ React.createElement("div", { className: "tb-actions" }, /* @__PURE__ */ React.createElement("button", { className: "tb-later", onClick: () => choose(""), disabled: busy }, "添加项目"), /* @__PURE__ */ React.createElement("button", { className: "tb-secondary", type: "button", onClick: close, disabled: busy }, "取消"), /* @__PURE__ */ React.createElement("button", { className: "tb-primary", onClick: () => choose(id), disabled: !projects.some((p) => p.id === id) || busy }, busy ? "正在打开…" : "开始输入", /* @__PURE__ */ React.createElement(Icon, { name: "next" })))
    );
  }
  return function Board({ fullScreen }) {
    const [visible2, setVisible] = useState(() => localChat(state()));
    const [entered, setEntered] = useState(() => !localChat(state()));
    const [mode, setModePage] = useState("tasks");
    const [views, setViews] = useState(() => ({ tasks: defaults(), history: defaults() }));
    const [panel, setPanel] = useState(false);
    const [picker, setPicker] = useState(false);
    const [width, setWidth] = useState(0);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [busy, setBusy] = useState(false);
    const [now, setNow] = useState(Date.now);
    const [drafts, setDrafts] = useState({});
    const [refused, setRefused] = useState({});
    const gate = useMemo(() => decisionGate(env), []);
    const root = useRef(null), scroll = useRef(null), heading = useRef(null), search = useRef(null);
    const positions = useRef({ tasks: 0, history: 0 }), restore = useRef(true), lock = useRef(false), cooldown = useRef(0);
    const intent = useRef(null), sequence = useRef([]), latest = useRef(null), account = useRef(null);
    const { feed, plan, refresh } = useFeed(visible2);
    const options = views[mode];
    const { selected, collapsed, limit } = options;
    const data = useMemo(() => {
      const projects = feed.projects.map((p, n) => ({ ...p, tone: n % 4 }));
      return projectRows({ ...feed, projects, plan, now: Math.max(now, feed.updated || 0) });
    }, [feed, plan, now]);
    const grouped = useMemo(() => groupRows(data[mode], options), [data, mode, options]);
    const shown = grouped.flatMap((g) => collapsed.includes(g.key) ? [] : g.key === "done" || g.key === "history" ? g.rows.slice(0, limit) : g.rows);
    const total = grouped.reduce((n, g) => n + g.rows.length, 0);
    const row = shown.find((r) => r.key === selected) || shown[0];
    const peers = shown.filter((r) => r.group === row?.group);
    const index = peers.findIndex((r) => r.key === row?.key);
    const pending = shown.filter((r) => r.group === "pending");
    const pendingKeys = pending.map((r) => r.key);
    const queue = [.../* @__PURE__ */ new Set([...sequence.current, ...pendingKeys])].filter((key) => pendingKeys.includes(key));
    useLayoutEffect(() => {
      sequence.current = queue;
    });
    const prompt = row?.live?.prompts[0];
    const stamp = row && JSON.stringify([row.key, prompt?.itemId, prompt?.revision, row.live?.epoch]);
    const seed = prompt?.body.kind === "question" ? prompt.body.freeTextInput?.initialValue : null;
    const draft = drafts[stamp] ?? (typeof seed === "string" && seed.length <= 8e3 ? seed : "");
    const activeKey = row?.key;
    latest.current = { activeKey, stamp, visible: visible2 };
    const patch = (change, reset = true) => {
      if (reset) {
        sequence.current = [];
        positions.current[mode] = 0;
        if (scroll.current) scroll.current.scrollTop = 0;
        setPanel(false);
        setError("");
      }
      setViews((current) => ({ ...current, [mode]: { ...current[mode], ...reset ? { collapsed: [], limit: 60, selected: null } : {}, ...change } }));
    };
    const showRow = (key, target = "heading") => {
      if (!key) return;
      setError("");
      intent.current = target;
      setPanel(target === "heading");
      patch({ selected: key }, false);
    };
    function listFocus() {
      const button = root.current?.querySelector(".tb-row[aria-pressed=true]");
      focus(button || search.current);
      button?.scrollIntoView({ block: "nearest" });
    }
    function back() {
      setPanel(false);
      requestAnimationFrame(listFocus);
    }
    function remember() {
      if (scroll.current) positions.current[mode] = scroll.current.scrollTop;
      restore.current = true;
    }
    function close() {
      remember();
      setEntered(true);
      setVisible(false);
      setPanel(false);
      setPicker(false);
      setError("");
      setMessage("");
    }
    function navigate(destination) {
      if (lock.current) return;
      if (destination === "tasks" || destination === "history") {
        remember();
        setPanel(false);
        setError("");
        setMessage("");
        setModePage(destination);
        if (destination === mode) back();
        return;
      }
      if (destination === "settings") {
        const hasSession = !!(state().activeWorktreeId && state().getActiveTab?.(state().activeWorktreeId) && localChat(state()));
        close();
        if (hasSession && !window.dispatchEvent(new Event("studio-open-preferences", { cancelable: true }))) return;
        setMode2(false);
        state().openSettingsPage();
        return;
      }
      close();
      setMode2(false);
      if (destination === "automations") nav.open("automations");
      else nav.leave(() => {
        nav.restore(useStore);
        state().setSidebarBody("workspaces");
        state().setSidebarOpen(true);
        if (destination === "add") state().openModal("add-repo");
      });
    }
    function create() {
      setError("");
      if (!feed.projects.length) return navigate("add");
      setPicker(true);
    }
    async function enter(project) {
      if (!project) {
        navigate("add");
        return;
      }
      if (lock.current) return;
      lock.current = true;
      setBusy(true);
      setError("");
      try {
        const current = catalog(state()).find((p) => p.id === project);
        if (!current || current.path !== feed.projects.find((p) => p.id === project)?.path) throw Error();
        if (state().activeView !== "terminal") nav.restore(useStore);
        if (state().activeWorktreeId !== project || state().activeWorkspaceExecutionHostId !== "local") {
          const accepted = project.startsWith("folder:") ? state().setActiveFolderWorkspace(project.slice(7), "local") : state().setActiveWorktree(project, "local");
          if (accepted === false) throw Error();
        }
        if (state().activeWorktreeId !== project || !localChat(state())) throw Error();
        await startChat(state(), project);
        if (state().activeWorktreeId !== project) throw Error();
        setMode2(true);
        close();
      } catch {
        setError("无法在此项目中开启新对话。请在「项目」中确认目录是否可用。");
      } finally {
        lock.current = false;
        setBusy(false);
      }
    }
    async function goTo(raw, desk = false) {
      if (lock.current) return;
      if (!raw.sessionId) return navigate("automations");
      const { workspaceId, sessionId, profileKey } = raw;
      lock.current = true;
      setBusy(true);
      setError("");
      try {
        if (!raw.plan?.unsent) await recheck(env, raw);
        if (latest.current.activeKey !== raw.key || !latest.current.visible) throw Error();
        const tab = state().unifiedTabsByWorktree?.[workspaceId]?.find((t) => t.entityId === sessionId && t.agentSessionAgent === "studio-local" && t.executionHostId === "local");
        if (tab && state().activeWorktreeId === workspaceId && localChat(state())) {
          if (state().activeView !== "terminal") nav.restore(useStore);
          state().activateTab(tab.id, { worktreeId: workspaceId });
        } else if (raw.plan?.unsent || !await reveal({
          structuredSession: { workspaceId, sessionId },
          agent: "studio-local",
          executionHostId: "local"
        }, void 0, { kind: "local" })) throw Error();
        const target = state();
        if (target.activeWorktreeId === workspaceId && target.activeWorkspaceExecutionHostId === null && target.getActiveTab(workspaceId)?.entityId === sessionId && localChat(target)) {
          if (workspaceId.startsWith("folder:")) target.setActiveFolderWorkspace(workspaceId.slice(7), "local");
          else target.setActiveWorktree(workspaceId, "local", { skipActivationSpawn: true });
        }
        if (!raw.plan) setMode2(true);
        close();
      } catch {
        setError("原对话暂时无法打开，请刷新项目后再试。");
        return;
      } finally {
        lock.current = false;
        setBusy(false);
      }
      for (let n = 0; n < 32 && (raw.userItemId || desk && (raw.run || raw.todo)); n++) {
        await wait(n ? 70 : 24);
        const current = state();
        if (latest.current.visible || current.activeWorktreeId !== workspaceId || current.getActiveTab(workspaceId)?.entityId !== sessionId) break;
        if (desk && (raw.run || raw.todo)) {
          if (!window.dispatchEvent(new CustomEvent("studio-open-desk", {
            cancelable: true,
            detail: { page: "tasks", sessionId, profileKey }
          }))) break;
        } else {
          const original = [...document.querySelectorAll("[data-native-chat-message-id]")].find((n2) => n2.dataset.nativeChatMessageId === raw.userItemId && n2.getClientRects().length);
          if (original) {
            original.scrollIntoView({ block: "center" });
            break;
          }
        }
      }
    }
    function protectNext(e) {
      if (!e.target?.closest?.(".tb-decision button")) return;
      if (e.detail > 1 || Date.now() < cooldown.current) {
        e.preventDefault();
        e.stopPropagation();
        focus(heading.current);
      }
    }
    async function decide(action, event) {
      if (!row || lock.current || event?.detail > 1 || event?.nativeEvent?.isComposing) return;
      const other = shown.find((r) => r.key !== row.key);
      if (action === "later") {
        const next = nextPending(activeKey, queue, queue);
        if (next || other) showRow(next || other.key);
        else back();
        setMessage(prompt?.body.kind === "question" ? "已保留回复草稿" : "请求仍在等待，时限不变");
        return;
      }
      if (Date.now() < cooldown.current || !row.live || refused[stamp]) return;
      lock.current = true;
      setBusy(true);
      setError("");
      setMessage("");
      const valid = () => latest.current.visible && latest.current.stamp === stamp;
      try {
        await gate(row, row.live, action, draft, valid);
        cooldown.current = Date.now() + 800;
        setRefused((s) => ({ ...s, [stamp]: true }));
        setDrafts((s) => {
          const copy = { ...s };
          delete copy[stamp];
          return copy;
        });
        if (!valid()) return;
        const scope = action === "once" ? approvalInfo(prompt.body) : null;
        const granted = scope?.kind === "read" ? "已允许读取一次" : scope?.destination ? "已允许新建文件" : "已允许本次操作";
        setMessage({ once: granted, deny: "已拒绝本次请求", reply: "已发送回复", stop: "已提交停止请求" }[action]);
        const next = action !== "stop" && nextPending(activeKey, queue, queue);
        showRow(next || activeKey);
      } catch (err) {
        setRefused((s) => ({ ...s, [stamp]: true }));
        if (valid()) setError(action === "once" && approvalInfo(prompt.body).kind === "write" && err.message.includes("回执") ? "保存结果待核对。请先查看原对话和目标文件，避免重复写入。" : err.message);
      } finally {
        lock.current = false;
        setBusy(false);
        refresh();
      }
    }
    function rowKeys(e) {
      if (composing(e) || e.altKey || e.metaKey || e.ctrlKey) return;
      if (e.key === "Tab" && !e.shiftKey && heading.current && heading.current.getClientRects().length) {
        e.preventDefault();
        focus(heading.current);
        return;
      }
      const pos = shown.findIndex((r) => r.key === e.currentTarget.dataset.row);
      const n = { ArrowDown: pos + 1, ArrowUp: pos - 1, Home: 0, End: shown.length - 1 }[e.key];
      if (n !== void 0) {
        e.preventDefault();
        if (shown[n] && !lock.current) showRow(shown[n].key, "list");
      }
    }
    useLayoutEffect(() => {
      if (!visible2 || !root.current) return;
      const host = root.current, previous = document.activeElement;
      const disabled = [];
      function hide() {
        for (const sibling of host.parentElement?.children || []) {
          if (sibling !== host && !sibling.hasAttribute("inert")) {
            sibling.setAttribute("inert", "");
            disabled.push(sibling);
          }
        }
      }
      hide();
      const observer = new MutationObserver(hide);
      observer.observe(host.parentElement, { childList: true });
      if (!document.querySelector("[data-onboarding-overlay],dialog[open]")) focus(host);
      return () => {
        observer.disconnect();
        for (const el of disabled) el.removeAttribute("inert");
        if (previous?.isConnected && previous !== document.body) focus(previous);
      };
    }, [visible2]);
    useLayoutEffect(() => {
      if (!visible2 || feed.loading) return;
      if (account.current && feed.profileKey && account.current !== feed.profileKey) {
        setViews({ tasks: defaults(), history: defaults() });
        setModePage("tasks");
        setDrafts({});
        setRefused({});
        setPanel(false);
        setError("");
        positions.current = { tasks: 0, history: 0 };
      }
      if (feed.profileKey) account.current = feed.profileKey;
      if (restore.current && scroll.current) {
        scroll.current.scrollTop = positions.current[mode];
        restore.current = false;
      }
      if (activeKey && !selected) patch({ selected: activeKey }, false);
      const dest = intent.current;
      intent.current = null;
      if (dest === "list") listFocus();
      else if (dest === "heading") {
        focus(heading.current);
        root.current?.querySelector(".tb-row[aria-pressed=true]")?.scrollIntoView({ block: "nearest" });
      }
    });
    useEffect(() => {
      if (!visible2) return;
      const earliest = Math.min(...[...feed.live.values()].flatMap((w) => w.prompts.filter((p) => p.body.kind === "approval").map((p) => p.observedAt + 3e5)).filter((t) => t > now));
      if (!Number.isFinite(earliest)) return;
      const timer = setTimeout(() => setNow(Date.now()), Math.max(0, earliest - Date.now()));
      return () => clearTimeout(timer);
    }, [visible2, feed.live, now]);
    useEffect(() => {
      if (!message) return;
      const timer = setTimeout(() => setMessage(""), 3400);
      return () => clearTimeout(timer);
    }, [message]);
    const hasLiveSession = useStore((s) => !!(s.activeWorktreeId && s.getActiveTab?.(s.activeWorktreeId) && localChat(s)));
    const canReturn = entered && hasLiveSession;
    useEffect(() => {
      const open = () => {
        if (lock.current || document.querySelector("dialog[open],[data-onboarding-overlay]")) return;
        if (hasLiveSession) setEntered(true);
        setVisible(true);
        setNow(Date.now());
        setPanel(false);
      };
      const keyboard = (e) => {
        if (composing(e) || e.defaultPrevented) return;
        const shortcut = e.metaKey || e.ctrlKey;
        if (shortcut && e.shiftKey && (e.code === "Digit0" || e.key === "0")) {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (visible2 && !picker && !lock.current && canReturn) close();
          else open();
          return;
        }
        if (!visible2 || picker || document.querySelector("dialog[open],[data-onboarding-overlay],.studio-theme-popover:popover-open")) return;
        if (shortcut && !e.shiftKey && e.key.toLowerCase() === "k") {
          e.preventDefault();
          e.stopImmediatePropagation();
          focus(search.current);
          search.current?.select();
        } else if (e.key === "Escape" && !lock.current) {
          const menu = root.current?.querySelector(".tb-more[open]");
          if (menu) menu.open = false;
          else if (e.target === search.current && options.query) patch({ query: "" });
          else back();
          e.preventDefault();
          e.stopImmediatePropagation();
        } else if (e.repeat && (e.key === "Enter" || e.key === " ") && root.current?.contains(e.target) && e.target?.closest?.("button")) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
      };
      window.addEventListener("studio-open-board", open);
      window.addEventListener("keydown", keyboard, true);
      return () => {
        window.removeEventListener("studio-open-board", open);
        window.removeEventListener("keydown", keyboard, true);
      };
    }, [visible2, picker, options.query, canReturn, hasLiveSession]);
    if (!visible2) return null;
    const follow = nextPending(activeKey, queue, queue);
    const inspectorKey2 = stamp || "none";
    return /* @__PURE__ */ React.createElement(
      "div",
      {
        ref: root,
        className: "tb-root",
        tabIndex: "-1",
        role: "region",
        "aria-label": "本地助手任务首页",
        "data-detail": panel && !!row || void 0,
        "data-paints-over-native-views": "",
        style: width ? { "--tb-width": width + "px" } : void 0,
        onMouseDownCapture: protectNext,
        onClickCapture: protectNext,
        onKeyDown: (e) => {
          if (!e.metaKey && !e.ctrlKey) e.stopPropagation();
        }
      },
      /* @__PURE__ */ React.createElement(Header, { ...{ fullScreen, mode, query: options.query, patch, search, go: navigate, create, busy, canReturn, onReturn: close } }),
      /* @__PURE__ */ React.createElement("div", { className: "tb-main" }, /* @__PURE__ */ React.createElement(
        List,
        {
          ...{
            feed,
            mode,
            options,
            patch,
            grouped,
            total,
            selected: activeKey,
            select: showRow,
            onKeyDown: rowKeys,
            refresh,
            create,
            scroll,
            collapsed,
            limit,
            error: !row && !picker ? error : ""
          },
          toggle: (key) => patch({ collapsed: collapsed.includes(key) ? collapsed.filter((x) => x !== key) : [...collapsed, key] }, false),
          more: () => patch({ limit: limit + 60 }, false)
        }
      ), /* @__PURE__ */ React.createElement(Divider, { width, setWidth }), row ? /* @__PURE__ */ React.createElement(Inspector, { key: inspectorKey2, ...{
        row,
        index,
        heading,
        total: peers.length,
        previous: peers[index - 1]?.key,
        next: peers[index + 1]?.key,
        nextTask: pending.find((r) => r.key === follow),
        select: showRow,
        back,
        open: goTo,
        decide,
        disabled: busy,
        draft,
        setDraft: (text) => setDrafts((s) => ({ ...s, [stamp]: text })),
        error: picker ? "" : error,
        now,
        stale: refused[stamp]
      } }) : /* @__PURE__ */ React.createElement("aside", { className: "tb-inspector tb-idle" }, /* @__PURE__ */ React.createElement(Icon, { name: mode === "history" ? "message" : "list" }), /* @__PURE__ */ React.createElement("p", null, mode === "history" ? "选择一段对话" : "选择任务查看详情"), /* @__PURE__ */ React.createElement("small", null, mode === "history" ? "回到原对话，继续上次的内容。" : "核对要求、操作范围和下一步。"))),
      message && /* @__PURE__ */ React.createElement("div", { role: "status", className: "tb-notice" }, message),
      picker && /* @__PURE__ */ React.createElement(
        TaskPicker,
        {
          projects: feed.projects,
          active: options.workspace || state().activeWorktreeId,
          choose: enter,
          close: () => {
            setPicker(false);
            setError("");
          },
          busy,
          problem: error
        }
      )
    );
  };
}

// Activity.jsx
function activityRows(sessions, tabs, status) {
  const live = new Map((tabs || []).filter((t) => t.contentType === "agent-session" && t.agentSessionAgent === "studio-local" && t.executionHostId === "local").map((t) => [t.entityId, t]));
  return (sessions || []).flatMap((row) => {
    const tab = live.get(row.sessionId);
    const run = row.run?.status === "completed" ? null : row.run;
    if (!row.tasks && !row.drafts && !run) return [];
    const state = tab && status?.[tab.id];
    const step = run && (run.published ? "核对导出" : { paused: "已暂停", interrupted: "已中断", failed: "未完成" }[run.status] || liveLabel(state) || "进度待确认");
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
      /* @__PURE__ */ React.createElement("div", { className: "sa-nav", role: "group", "aria-label": "筛选未完成的对话", onKeyDown: (e) => {
        if (active || e.altKey || e.metaKey || e.ctrlKey || e.nativeEvent.isComposing) return;
        const idx = sections.findIndex(([k]) => k === filter);
        const next = e.key === "Home" ? 0 : e.key === "End" ? sections.length - 1 : e.key === "ArrowLeft" ? (idx + sections.length - 1) % sections.length : e.key === "ArrowRight" ? (idx + 1) % sections.length : null;
        if (next === null) return;
        e.preventDefault();
        setFilter(sections[next][0]);
        if (list.current) list.current.scrollTop = 0;
        e.currentTarget.children[next]?.focus();
      } }, sections.map(([key, title]) => /* @__PURE__ */ React.createElement(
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
var newBotEntry = ["newbot", "chat", "新建助手（Bot）", "打开「项目与助手」并新建本机机器人助手", "新建机器人 新建bot 创建机器人 创建助手 多bot agent 助手"];
var prefsEntry = ["settings", "prefs", "完整设置", "外观、快捷键、模型服务和权限", "偏好设置 主题 字体 键盘 本机 连接 配置"];
function commands({ changes, pathToAsk }) {
  return [...pathToAsk ? [referenceCommand, lookupCommand] : [], ...projectCommands.slice(1).filter(([key]) => key !== "changes" || changes)];
}
var pageActions = new Set(Object.keys(pages));
var globalPages = /* @__PURE__ */ new Set([...pageActions, "bots", "newbot", "settings"]);
function createProjectDesk(React, useStore, tools, nav) {
  function BrandMark() {
    return /* @__PURE__ */ React.createElement("span", { className: "pw-brand-badge", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("svg", { className: "pw-brand-mark", viewBox: "0 0 36 36", width: "20", height: "20", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("path", { fill: "#9bd0ff", d: "M3 7a3 3 0 0 1 3-3h16l-6 6H9v15l-6 6z" }), /* @__PURE__ */ React.createElement("path", { fill: "#fff", d: "M33 29a3 3 0 0 1-3 3H13l6-6h8V11l6-6z" }), /* @__PURE__ */ React.createElement("path", { fill: "#fff", d: "m10 18 3.5-3.5 3.3 3.3L29 5.6l3.5 3.5-15.7 15.7Z" })));
  }
  const { useState, useMemo, useRef, useEffect, useLayoutEffect } = React;
  const { ThemeQuickButton } = createThemeWidgets(React, useStore);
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
      if (key === "newbot") {
        nav.leave(() => {
          nav.restore(useStore);
          const next = state();
          if (compact() && next.rightSidebarOpen) next.setRightSidebarOpen(false);
          if (next.sidebarBody === "agents") next.setSidebarBody("workspaces");
          next.setSidebarOpen(true);
          const clickLabel = (root, label) => root && Array.from(root.querySelectorAll('button,[role="tab"]')).find((b) => (b.getAttribute("aria-label") || b.textContent || "").trim() === label);
          setTimeout(() => {
            clickLabel(document, "项目与助手")?.click();
            setTimeout(() => {
              const shell = document.querySelector("[data-sidebar-content-shell]") || document;
              clickLabel(shell, "新建助手")?.click();
            }, 90);
          }, 70);
        });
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
    const groups2 = allowed ? [["all", "全部"], ["pages", "已打开"], ["history", "对话记录"], ["tools", "工作区功能"]] : [];
    const entries = [
      ...allowed ? [projectCommands[0], galleryEntry, ...commands(ctx), vaultEntry] : [projectCommands[0], galleryEntry],
      ...pageDestinations,
      newBotEntry,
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
        if (items.length === 2 || query.trim() && items.length >= 2) items[1].click();
        else items[1]?.focus();
      } else items[(i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length]?.focus();
    }
    const local3 = records ? new Set(chatRows2(tabs, "").map((t) => t.id)) : null;
    const listed = local3 ? rows.filter((row) => local3.has(row.id)) : rows;
    const visible2 = allowed && (records || category === "pages" || all && query.trim()) && listed.length > 0;
    const empty = !visible2 && !recent.length && !results.length && !problem;
    const widen = !all && !!query.trim();
    return /* @__PURE__ */ React.createElement(
      "dialog",
      {
        ref: node,
        className: "pw-find",
        "aria-label": "查找工作区功能",
        "data-query": query.trim() ? true : void 0,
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
      ), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: close, "aria-label": "关闭查找" }, /* @__PURE__ */ React.createElement(Glyph, { name: "close" }))), !!groups2.length && /* @__PURE__ */ React.createElement("div", { className: "pw-filters", role: "group", "aria-label": "查找范围" }, groups2.map(([key, label]) => /* @__PURE__ */ React.createElement(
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
      )), visible2 && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("h3", null, records ? "已打开的对话" : "当前项目 · 已打开"), listed.map((row) => /* @__PURE__ */ React.createElement("button", { key: row.id, type: "button", "data-pick": "page", disabled: !!opening, onClick: () => choose(row.id, true) }, /* @__PURE__ */ React.createElement(RowIcon, { row }), /* @__PURE__ */ React.createElement("span", null, /* @__PURE__ */ React.createElement("strong", null, row.caption), /* @__PURE__ */ React.createElement("small", null, row.kind, row.status && " · " + row.status))))), records && visible2 && !problem && !history?.error && history?.sessions?.length === 0 && !query.trim() && /* @__PURE__ */ React.createElement("p", { className: "pw-no-match", role: "status" }, "发出第一条消息后，关闭标签也能在这里找回对话。"), records && recent.length > 0 && /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("h3", null, "最近的对话"), recent.map((row) => /* @__PURE__ */ React.createElement(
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
    useEffect(() => {
      const shortcut = (e) => {
        if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
        if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
          if (document.querySelector("dialog[open],.tb-root,[data-onboarding-overlay]")) return;
          e.preventDefault();
          e.stopPropagation();
          setFinding("all");
        }
      };
      window.addEventListener("keydown", shortcut, true);
      return () => window.removeEventListener("keydown", shortcut, true);
    }, []);
    useLayoutEffect(() => {
      syncUiThemeDom();
    }, []);
    const verb = back ? "返回项目" : hasChat ? "回到日常对话" : "新建本机对话";
    return /* @__PURE__ */ React.createElement("header", { className: "pw-band", "data-full": fullScreen || void 0, "aria-label": "本地助手工作区" }, allowed || back ? /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "pw-brand studio-back-chat",
        disabled: !!actions.busy,
        title: back ? "回到工作区，保留已打开的项目" : hasChat ? "回到日常对话，保留项目和标签页" : "打开一段新的本机对话",
        "aria-label": verb,
        onClick: () => actions.run(back ? "workbench" : "daily")
      },
      /* @__PURE__ */ React.createElement(BrandMark, null),
      /* @__PURE__ */ React.createElement("span", null, actions.busy ? "正在打开…" : back ? "返回项目" : hasChat ? "日常对话" : "新建对话")
    ) : /* @__PURE__ */ React.createElement("div", { className: "pw-brand" }, /* @__PURE__ */ React.createElement(BrandMark, null), /* @__PURE__ */ React.createElement("span", null, "本地助手")), /* @__PURE__ */ React.createElement("div", { className: "pw-deck", onClickCapture: returnFromPanel, "data-fly": sideRail && !!children || void 0 }, children), (sideRail || !children) && /* @__PURE__ */ React.createElement("strong", { className: "pw-page" }, pages[view] || { settings: "设置", activity: "活动", space: "空间管理" }[view] || "工作区"), sideRail && !!children && /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "pw-dock",
        title: "将导航固定在窗口顶部",
        onClick: () => state().updateSettings({ appRailAutoHide: false })
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: "collapse" }),
      /* @__PURE__ */ React.createElement("span", null, "固定导航")
    ), /* @__PURE__ */ React.createElement("div", { className: "pw-band-actions" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "tb-workspace-home",
        type: "button",
        "aria-label": "所有任务",
        title: "所有任务 ⇧⌘0",
        onClick: () => window.dispatchEvent(new Event("studio-open-board"))
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: "list" }),
      /* @__PURE__ */ React.createElement("span", null, "所有任务")
    ), /* @__PURE__ */ React.createElement(FileActions, { ctx, actions, band: true }), right && view === "terminal" && /* @__PURE__ */ React.createElement("button", { type: "button", className: "pw-hide-inspector", title: "收起右侧面板", "aria-label": "收起右侧面板", onClick: () => state().setRightSidebarOpen(false) }, /* @__PURE__ */ React.createElement(Glyph, { name: "collapse" }), /* @__PURE__ */ React.createElement("span", null, "收起面板")), !children && view !== "settings" && /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "pw-standalone-settings",
        onClick: () => actions.run("settings")
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: "prefs" }),
      "设置"
    ), /* @__PURE__ */ React.createElement(ThemeQuickButton, { className: "pw-band-theme", placement: "bottom" }), /* @__PURE__ */ React.createElement(
      "button",
      {
        className: "pw-find-button",
        type: "button",
        title: "按用途查找功能或已打开的页面 (⌘K)",
        "aria-label": "查找功能",
        "aria-keyshortcuts": "Meta+K",
        "aria-haspopup": "dialog",
        onClick: () => setFinding("all")
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: "search" }),
      /* @__PURE__ */ React.createElement("span", null, "查找功能"),
      /* @__PURE__ */ React.createElement("kbd", { className: "pw-find-kbd", "aria-hidden": "true" }, "⌘K")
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
    const local3 = useStore((s) => !s.settings?.activeRuntimeEnvironmentId?.trim());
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
    return /* @__PURE__ */ React.createElement(React.Fragment, null, canBrowse && /* @__PURE__ */ React.createElement("div", { className: "pw-switch", role: "group", "aria-label": "项目导航" }, /* @__PURE__ */ React.createElement("button", { type: "button", "data-area": "current", "aria-pressed": !list, onClick: () => change(false) }, "当前项目"), /* @__PURE__ */ React.createElement("button", { type: "button", "data-area": "directory", "aria-pressed": list, onClick: () => change(true) }, "项目与助手")), /* @__PURE__ */ React.createElement("div", { className: "pw-stage", "data-list": list || void 0 }, canBrowse && !list && /* @__PURE__ */ React.createElement(Project, { ctx, key: ctx.tree }), /* @__PURE__ */ React.createElement("div", { key: "tree", className: "pw-library", "aria-hidden": list ? void 0 : true, inert: list ? void 0 : true }, canBrowse && /* @__PURE__ */ React.createElement("div", { className: "pw-manage" }, /* @__PURE__ */ React.createElement("button", { type: "button", className: "pw-go", title: "搜索并切换项目或助手", onClick: () => state().openModal("worktree-palette") }, /* @__PURE__ */ React.createElement(Glyph, { name: "search" }), "查找"), /* @__PURE__ */ React.createElement(ProjectMenu, { ctx })), canBrowse && local3 && /* @__PURE__ */ React.createElement("p", { className: "pw-drop-tip" }, "也可以把文件夹拖到这里。"), tree)), footer);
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
  return liveLabel(state) || (plan && tab.entityId === plan.id ? plan.label : void 0);
}
var modeKey = "studio.sidebar.v1";
var modeEvent = "studio-sidebar-mode";
var railCollapsedKey = "studio.rail.collapsed";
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
  const when2 = new Date(ts);
  if (!Number.isFinite(when2.getTime())) return "";
  const today = when2.toDateString() === (/* @__PURE__ */ new Date()).toDateString();
  return today ? when2.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" }) : when2.toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" });
}
function dedicatedHome(worktree, bots, tabs) {
  if (!worktree?.startsWith("folder:")) return false;
  return bots.some((b) => b.hostId === "local" && b.folderWorkspaceId && "folder:" + b.folderWorkspaceId === worktree) || !!tabs?.some((t) => t.contentType === "agent-session" && t.isPinned && t.label === "Home");
}
function createStudioShell(React, useStore, launch, workspaceOf, reveal, useBots, nav) {
  const { useState, useRef, useMemo, useEffect, useLayoutEffect } = React;
  const { ThemeQuickButton } = createThemeWidgets(React, useStore);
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
    const [summary2, setSummary] = useState(null);
    const [loading, setLoading] = useState(false);
    const [version, setVersion] = useState(0);
    const [plan, setPlan] = useState(null);
    const drawer = useRef(null), recall = useRef(null);
    const [browsing, setBrowsing] = useState(false);
    const [collapsed, setCollapsed] = useState(() => {
      try {
        return window.localStorage.getItem(railCollapsedKey) === "1";
      } catch {
        return false;
      }
    });
    const drawerId = React.useId();
    const rawBots = useBots ? useBots(true) : [];
    const localBots = useMemo(() => (Array.isArray(rawBots) ? rawBots : []).filter((b) => b?.hostId === "local" && !b.paused), [rawBots]);
    function toggleCollapsed() {
      setCollapsed((prev) => {
        const next = !prev;
        try {
          window.localStorage.setItem(railCollapsedKey, next ? "1" : "0");
        } catch {
        }
        return next;
      });
    }
    function triggerNewBot() {
      if (!window.dispatchEvent(new CustomEvent("studio-create-bot", { cancelable: true }))) return;
      showProject();
      requestAnimationFrame(() => {
        document.querySelector('.pw-switch [data-area="directory"]')?.click();
        requestAnimationFrame(() => document.querySelector('[data-sidebar-header-actions] button[aria-label="新建助手"]')?.click());
      });
    }
    function triggerCrew() {
      if (!window.dispatchEvent(new CustomEvent("studio-open-crew", { cancelable: true }))) return;
      openDesk("tools");
    }
    function openBotSeat(bot) {
      if (bot?.folderWorkspaceId) {
        const state = useStore.getState();
        const target = "folder:" + bot.folderWorkspaceId;
        if (typeof state.activateWorktree === "function") {
          state.activateWorktree(target);
          return;
        }
        if (typeof state.setActiveWorktreeId === "function") {
          state.setActiveWorktreeId(target);
          return;
        }
      }
      triggerCrew();
    }
    useLayoutEffect(() => {
      syncUiThemeDom();
    }, []);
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
    const highlights = useMemo(() => activityRows(summary2?.workspaceId === workspaceId ? summary2.sessions : [], tabs, status), [summary2, workspaceId, tabs, status]);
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
      const changed2 = () => schedule();
      schedule(resume ? 0 : 350);
      window.addEventListener("focus", changed2);
      window.addEventListener("studio-activity-changed", changed2);
      return () => {
        sequence++;
        clearTimeout(timer);
        window.removeEventListener("focus", changed2);
        window.removeEventListener("studio-activity-changed", changed2);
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
      const profileKey = summary2?.profileKey;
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
    const currentTab = tabs?.find((tab) => tab.id === current);
    const alert = Object.entries(status).some(([id, s]) => id !== current && (s === "blocked" || s === "waiting")) || ["待补充", "等你确认"].includes(plan?.label) && plan?.id !== currentTab?.entityId;
    const inChat = !!currentTab && (tabTitle(currentTab) !== "未命名对话" || plan?.id === currentTab.entityId || ["working", "blocked", "waiting"].includes(status[current]));
    const inbox = highlights.length;
    const openPreview = useMemo(() => chatRows(tabs, "").slice(0, 4), [tabs]);
    const recentPreview = useMemo(() => openPreview.length >= 4 ? [] : recentRows(tabs, history?.workspaceId === workspaceId ? history?.sessions : [], "").slice(0, 4 - openPreview.length), [tabs, history, workspaceId, openPreview.length]);
    return /* @__PURE__ */ React.createElement(React.Fragment, null, /* @__PURE__ */ React.createElement("nav", { className: "studio-sidebar", "aria-label": "任务导航", "data-collapsed": collapsed || void 0 }, /* @__PURE__ */ React.createElement("div", { className: "folio-rail scrollbar-sleek" }, /* @__PURE__ */ React.createElement("div", { className: "folio-brand-row" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "folio-brand tb-daily-home",
        title: "所有任务 ⇧⌘0",
        "aria-label": "所有任务",
        onClick: () => window.dispatchEvent(new Event("studio-open-board"))
      },
      /* @__PURE__ */ React.createElement("span", { className: "folio-brand-badge", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("svg", { className: "folio-brand-mark", viewBox: "0 0 36 36", width: "24", height: "24", "aria-hidden": "true" }, /* @__PURE__ */ React.createElement("path", { fill: "#9bd0ff", d: "M3 7a3 3 0 0 1 3-3h16l-6 6H9v15l-6 6z" }), /* @__PURE__ */ React.createElement("path", { fill: "#fff", d: "M33 29a3 3 0 0 1-3 3H13l6-6h8V11l6-6z" }), /* @__PURE__ */ React.createElement("path", { fill: "#fff", d: "m10 18 3.5-3.5 3.3 3.3L29 5.6l3.5 3.5-15.7 15.7Z" }))),
      /* @__PURE__ */ React.createElement("span", { className: "folio-brand-copy" }, /* @__PURE__ */ React.createElement("strong", null, "所有任务"), /* @__PURE__ */ React.createElement("kbd", { className: "folio-brand-kbd", "aria-hidden": "true" }, "⇧⌘0"))
    ), /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "folio-collapse-btn",
        "aria-pressed": collapsed,
        "aria-label": collapsed ? "展开侧边栏" : "收起侧边栏",
        title: collapsed ? "展开液态工作台侧栏" : "折叠为灵动窄岛",
        onClick: toggleCollapsed
      },
      /* @__PURE__ */ React.createElement(Glyph, { name: "collapse" })
    )), /* @__PURE__ */ React.createElement("button", { className: "studio-new", type: "button", "data-start": !inChat || void 0, onClick: newChat, disabled: launching, title: "新建一段对话" }, /* @__PURE__ */ React.createElement(Glyph, { name: "plus" }), /* @__PURE__ */ React.createElement("span", null, "新任务")), /* @__PURE__ */ React.createElement("span", { className: "folio-rail-label", "aria-hidden": "true" }, "工作台"), /* @__PURE__ */ React.createElement(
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
      /* @__PURE__ */ React.createElement("span", null, "对话"),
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
      /* @__PURE__ */ React.createElement("span", null, "接着做"),
      inbox > 0 && /* @__PURE__ */ React.createElement("small", { "aria-label": inbox + " 个未完成的对话" }, inbox)
    ), /* @__PURE__ */ React.createElement("div", { className: "folio-quick-duo" }, /* @__PURE__ */ React.createElement("button", { type: "button", "data-desk": "gallery", disabled: !!opening, "aria-haspopup": "dialog", onClick: () => openDesk("gallery"), title: "场景与文档模板" }, /* @__PURE__ */ React.createElement(Glyph, { name: "gallery" }), /* @__PURE__ */ React.createElement("span", null, "模板")), /* @__PURE__ */ React.createElement("button", { type: "button", "data-desk": "tools", disabled: !!opening, "aria-haspopup": "dialog", onClick: () => openDesk("tools"), title: "全部本机工具与配置" }, /* @__PURE__ */ React.createElement(Glyph, { name: "list" }), /* @__PURE__ */ React.createElement("span", null, "工具"))), /* @__PURE__ */ React.createElement("div", { className: "folio-live-zone scrollbar-sleek" }, (openPreview.length > 0 || recentPreview.length > 0) && /* @__PURE__ */ React.createElement("div", { className: "folio-live-section" }, /* @__PURE__ */ React.createElement("div", { className: "folio-section-bar" }, /* @__PURE__ */ React.createElement("span", null, "最近对话"), /* @__PURE__ */ React.createElement("button", { type: "button", className: "folio-section-more", onClick: toggleHistory, title: "搜索全部对话记录" }, "全部")), /* @__PURE__ */ React.createElement("div", { className: "folio-live-threads", role: "group", "aria-label": "会话快捷切换" }, openPreview.map((tab) => {
      const tTitle = tabTitle(tab);
      const tInfo = chatStatus(tab, status[tab.id], plan);
      return /* @__PURE__ */ React.createElement(
        "button",
        {
          type: "button",
          key: tab.id,
          className: "folio-live-thread",
          "aria-current": tab.id === current ? "true" : void 0,
          onClick: () => activate(tab.id),
          title: tTitle
        },
        /* @__PURE__ */ React.createElement("i", { className: "folio-live-dot", "data-state": status[tab.id] || (tab.id === current ? "active" : "idle"), "aria-hidden": "true" }),
        /* @__PURE__ */ React.createElement("span", null, tTitle),
        tInfo && /* @__PURE__ */ React.createElement("small", { "data-state": status[tab.id] || "plan" }, tInfo)
      );
    }), recentPreview.map((row) => /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        key: row.sessionId,
        className: "folio-live-thread folio-live-recent",
        disabled: !!opening,
        onClick: () => reopen(row.sessionId),
        title: row.title
      },
      /* @__PURE__ */ React.createElement("i", { className: "folio-live-dot", "data-state": "recent", "aria-hidden": "true" }),
      /* @__PURE__ */ React.createElement("span", null, row.title)
    )))), /* @__PURE__ */ React.createElement("div", { className: "folio-live-section" }, /* @__PURE__ */ React.createElement("div", { className: "folio-section-bar" }, /* @__PURE__ */ React.createElement("span", null, "多 Bot 席位"), /* @__PURE__ */ React.createElement("button", { type: "button", className: "folio-section-more folio-newbot-btn", onClick: triggerNewBot, title: "新建本地机器人助手" }, "+ 新建")), /* @__PURE__ */ React.createElement("div", { className: "folio-bot-seats", role: "group", "aria-label": "多 Bot 快捷席位" }, /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "folio-bot-seat",
        "data-seat": "crew",
        onClick: triggerCrew,
        title: "查看或编排多 Bot 协作团队"
      },
      /* @__PURE__ */ React.createElement("i", { className: "folio-bot-orb", "data-tone": "0", "aria-hidden": "true" }, "协"),
      /* @__PURE__ */ React.createElement("span", null, "主笔 · 复核组"),
      /* @__PURE__ */ React.createElement("small", null, "团队")
    ), localBots.slice(0, 3).map((b, idx) => /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        key: b.id || idx,
        className: "folio-bot-seat",
        onClick: () => openBotSeat(b),
        title: (b.name || "助手") + (b.purpose ? " · " + b.purpose : "")
      },
      /* @__PURE__ */ React.createElement("i", { className: "folio-bot-orb", "data-tone": String(idx % 3 + 1), "aria-hidden": "true" }, (b.name || "B").trim().slice(0, 1)),
      /* @__PURE__ */ React.createElement("span", null, b.name || "本地助手"),
      /* @__PURE__ */ React.createElement("small", null, "就绪")
    )), localBots.length === 0 && /* @__PURE__ */ React.createElement(
      "button",
      {
        type: "button",
        className: "folio-bot-seat folio-bot-create",
        onClick: triggerNewBot,
        title: "创建一个拥有独立角色指令的本机机器人"
      },
      /* @__PURE__ */ React.createElement("i", { className: "folio-bot-orb", "data-tone": "add", "aria-hidden": "true" }, "+"),
      /* @__PURE__ */ React.createElement("span", null, "创建新机器人 Bot")
    )))), /* @__PURE__ */ React.createElement("div", { className: "folio-flex" }), /* @__PURE__ */ React.createElement("span", { className: "folio-rail-label", "aria-hidden": "true" }, "外观与系统"), /* @__PURE__ */ React.createElement(ThemeQuickButton, { className: "folio-rail-theme", placement: "side", compact: collapsed }), /* @__PURE__ */ React.createElement("div", { className: "folio-footer-row" }, /* @__PURE__ */ React.createElement("button", { type: "button", "data-desk": "guide", "aria-haspopup": "dialog", disabled: !!opening, onClick: () => openDesk("guide"), title: "使用指南" }, /* @__PURE__ */ React.createElement(Glyph, { name: "guide" }), /* @__PURE__ */ React.createElement("span", null, "指南")), /* @__PURE__ */ React.createElement("button", { type: "button", onClick: openSettings, title: "系统设置" }, /* @__PURE__ */ React.createElement(Glyph, { name: "prefs" }), /* @__PURE__ */ React.createElement("span", null, "设置"))), /* @__PURE__ */ React.createElement("button", { type: "button", className: "folio-expand", onClick: showProject, title: "完整工作区 · 项目、文件、终端和自动化" }, /* @__PURE__ */ React.createElement(Glyph, { name: "folder" }), /* @__PURE__ */ React.createElement("span", null, "工作区"))), problem && !browsing && /* @__PURE__ */ React.createElement("button", { className: "folio-problem", type: "button", role: "alert", onClick: () => setProblem("") }, /* @__PURE__ */ React.createElement("span", null, problem), /* @__PURE__ */ React.createElement("span", { className: "folio-problem-close", "aria-hidden": "true" }, "关闭")), /* @__PURE__ */ React.createElement(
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
            if (e.key === "ArrowDown") {
              e.preventDefault();
              drawer.current?.querySelector(".studio-threads .studio-thread>button:first-child,.studio-threads .studio-recent")?.focus();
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
      /* @__PURE__ */ React.createElement("div", { className: "studio-threads scrollbar-sleek", onKeyDown: (e) => {
        if (!["ArrowUp", "ArrowDown"].includes(e.key) || e.nativeEvent.isComposing) return;
        const items = [...e.currentTarget.querySelectorAll(".studio-thread>button:first-child,.studio-recent")];
        const idx = items.indexOf(e.target);
        if (idx < 0) return;
        e.preventDefault();
        if (e.key === "ArrowUp" && idx === 0) drawer.current?.querySelector(".studio-filter input")?.focus();
        else items[Math.max(0, Math.min(items.length - 1, idx + (e.key === "ArrowDown" ? 1 : -1)))]?.focus();
      } }, rows.map((tab) => {
        const title = tabTitle(tab);
        const info = chatStatus(tab, status[tab.id], plan);
        const when2 = new Date(tab.createdAt);
        const time = timeLabel(tab.createdAt);
        return /* @__PURE__ */ React.createElement("div", { className: "studio-thread", key: tab.id }, /* @__PURE__ */ React.createElement(
          "button",
          {
            type: "button",
            "aria-current": tab.id === current ? "page" : void 0,
            onClick: () => activate(tab.id),
            title: title + " · " + when2.toLocaleString("zh-CN")
          },
          /* @__PURE__ */ React.createElement(Glyph, { name: "chat" }),
          /* @__PURE__ */ React.createElement("span", null, title),
          info ? /* @__PURE__ */ React.createElement("small", { "data-state": status[tab.id] || "plan" }, info) : title === "未命名对话" ? /* @__PURE__ */ React.createElement("small", null, time) : null
        ), !status[tab.id] && info !== "进行中" && /* @__PURE__ */ React.createElement(
          "button",
          {
            type: "button",
            tabIndex: -1,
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
        error: summary2?.error,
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
    const { focus: focus2 } = useShellState();
    return focus2 ? /* @__PURE__ */ React.createElement(OpenChats, null) : /* @__PURE__ */ React.createElement(Index, null, children);
  }
  function Title() {
    const active = useStore((s) => s.activeWorktreeId ? s.getActiveTab(s.activeWorktreeId) : null);
    const projectName = useStore((s) => {
      if (!s.activeWorktreeId) return "本地助手";
      const label = projectLabel(s, s.activeWorktreeId);
      return label === "~" ? "个人目录" : label || "本地助手";
    });
    const projectPath = useStore((s) => s.activeWorktreeId ? s.getKnownWorktreeById?.(s.activeWorktreeId)?.path : "");
    const [editing, setEditing] = useState(null);
    const expanded = useStore((s) => s.sidebarOpen);
    const [unavailable, setUnavailable] = useState("");
    useEffect(() => {
      if (!unavailable) return;
      const timer = setTimeout(() => setUnavailable(""), 3600);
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
    ), /* @__PURE__ */ React.createElement("span", { className: "folio-wordmark", title: projectPath || void 0 }, projectName), /* @__PURE__ */ React.createElement("span", { className: "folio-separator", "aria-hidden": "true" }, "/"), editing?.id === active.id ? /* @__PURE__ */ React.createElement(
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
  const Board = createTaskBoard(React, useStore, { setMode, startChat, reveal, timeLabel }, nav);
  return { useMode, Sidebar, Title, Band, Way, Board };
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
