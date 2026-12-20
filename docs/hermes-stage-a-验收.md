# Hermes Stage A 本机验收

2026 年 12 月 12 日在当前 Mac 上构建了项目内的 [本地助手.app](../build/本地助手.app)。本轮保留个人「应用程序」中的既有安装、原会话和两份移动端 IPA。使用方法见[桌面端指南](mac-desktop-2.5.md)。

## 复验命令

```sh
/usr/bin/python3 -B -m unittest discover -p 'test_*.py'
bash desktop/tests/run.sh
bash desktop/build.sh
codesign --verify --strict build/本地助手.app
codesign --verify --deep --strict build/本地助手.app
DESKTOP_TEST_ENGINE="$PWD/build/本地助手.app/Contents/Resources/engine/bridge.py" bash desktop/tests/run.sh
```

| 检查 | 本次结果 |
| --- | --- |
| Python | 317 项通过，用时 48.549 秒。原有 295 项，另有 [22 项 Stage A 测试](../test_hermes_stage_a.py)。 |
| 原生桌面 | [ActivityTests](../desktop/tests/ActivityTests.swift) 覆盖单文件夹及混合拖放、草稿恢复、显式切换目录、表格预检和私聊与群聊的压缩历史。工作流、并行实时输出、Git 隔离、模型用量和桌面流程检查通过。 |
| 伴侣端 | 消息编解码和手表中继测试通过。iOS 17 和 watchOS 10 目标使用模拟器 SDK 且将警告视为错误，类型检查通过。未部署到实体设备。 |
| 构建 | 本地签名通过严格及深度校验。对比包内 28 个顶层 Python 模块，内容与项目源码一致。两份原有 IPA 的 SHA-256 均保持不变。 |

## 包内引擎实验

指定包内引擎后再次运行完整 Swift 脚本，退出码为 0。桌面测试期间 macOS 打印了一条 `sandbox_extension_consume failed: 1 (Operation not permitted)` 提示。真实 WKWebView 的填入与回读、桥接、会诊、伴侣通信及后续检查都通过。

在独立临时目录中以隔离模式启动包内 `bridge.py`，使用虚构文件、8 轮历史和只监听回环地址的 HTTP 测试服务。服务按脚本返回工具调用和文字，实际的文件访问、拒写、上下文压缩和回执判断均由包内代码执行。

1. 预检只生成一条目录记录。按预检摘要确认后发送，第一条请求遇到 HTTP 400 及 `context_length_exceeded`。重试时 JSON 请求体由 44,162 字节缩为 20,392 字节，5 次模型请求的系统消息和工具定义逐字节相同。
2. 模型按别名读取外部子目录里的文件。嵌套规则正文首次出现在工具回执中，后续请求未重复附加。向同一外部目录写入时工具拒绝，磁盘上没有新文件。
3. 测试服务随后声称文件已修改。引擎提示缺少成功回执，收到如实说明未修改的回复。另有测试覆盖重复虚报、流式分片、拒绝授权以及超限后凭 `spill_id` 取回中间输出，实测带副作用的命令仅运行一次。

## 适用范围

- 使用隔离会话和原生 SwiftUI 视图检查了[混合附件](../.impeccable/review/mac-stage-a-folders.png)、[摘要和历史分界](../.impeccable/review/mac-stage-a-context.png)及[窄窗口](../.impeccable/review/mac-stage-a-narrow.png)。拖放通过原生 `NSItemProvider` 测试，未用鼠标逐项手动操作菜单。
- 本机 `http://127.0.0.1:8086/v1/models` 返回连接被拒绝。探测顺序、模型列表为空时继续探测及超限自愈有测试覆盖，实际 Hermes 推理和 KV 缓存命中率尚无实测数据。
- 证据门禁按操作类别检查成功回执。它能排除失败操作、测试空跑和拒绝授权，仍需按任务核查改动的业务效果。
