# 本地助手 · iPhone 与 Apple Watch

工程使用 SwiftUI，支持 iOS 17 和 watchOS 10 起的系统。用 Xcode 打开 `LocalAgent.xcodeproj`，选择共享方案 `LocalAgent` 构建手机应用。它会把手表应用放入 `Watch/LocalAgentWatch.app`。单独运行手表应用时选 `LocalAgentWatch`。两端共用 `Shared/`，手机标志引用仓库内的 `../desktop/ChatBadge.swift`。

## 连接与使用

1. 在 Mac 上打开「本地助手」，按 ⇧⌘J 打开「任务面板」。在「远程」中开启 iPhone 和 Apple Watch 连接，选择手机能访问的 Mac 地址。
2. 用 iPhone 相机扫码打开链接，或点 Mac 上的「复制配对链接」并粘贴到手机应用。核对地址和证书指纹后点「连接 Mac」。链接 5 分钟内有效，使用一次后失效。
3. 首次同步时在配对的 iPhone 和 Apple Watch 上打开应用。手表可点「从 iPhone 同步」，手机左上角的连接设置也可请求同步。
4. 点会话查看成员回复、交接和总结。「新建私聊」可直接选群成员。相同成员和来源群会继续原来的私聊。选择「本地助手」时使用 Mac 当前工作目录。手表点输入框即可使用系统支持的键盘或听写，核对后再点「发送」。
5. 在会话中点「在 Mac 打开」可将对应聊天带到桌面前台。只有这个操作会主动切换桌面会话。
6. 点「查看待审批操作」核对项目、请求人和完整命令，再选择「拒绝」或「允许一次」。Mac 端已处理的请求会过期。要撤销设备访问，在 Mac 的「远程」页选择「撤销全部配对」。

Mac 须保持唤醒并运行本地助手。列表与会话在前台定期刷新。手表优先使用可达的 iPhone 转发，也可使用自身网络访问配对的 Mac。登录凭据保存在两端各自的设备钥匙串。每条 HTTPS 连接都会核对配对时的证书指纹，拒绝 HTTP 重定向。手机与手表的持久同步上下文只传递配对版本和时间，手表通过即时消息获取凭据。

## 回归检查

在仓库根目录执行。第一组检查链接校验、新建私聊的请求格式、撤销授权和重试策略。

```sh
xcrun swiftc -parse-as-library companion/Shared/Protocol.swift companion/QA/TransportChecks.swift -o /tmp/local-agent-transport-checks
/tmp/local-agent-transport-checks
```

界面测试会替换所选模拟器中本地助手的配对，并在最后撤销测试授权。选用一台已启动的专用 iPhone 模拟器，把下方的 UDID 换成它的编号。脚本使用项目的 HTTPS 服务器、临时钥匙和仅监听回环地址的测试会话。测试覆盖无效链接、一次性配对、重启、两次独立审批、群聊交接、在 Mac 打开、回复、新建私聊和阅读期间撤销授权。

```sh
xcrun simctl list devices booted
qa_device='UDID'
qa_build='/tmp/local-agent-companion-test'
xcodebuild -project companion/LocalAgent.xcodeproj -scheme LocalAgent -destination "platform=iOS Simulator,id=$qa_device" -derivedDataPath "$qa_build" build-for-testing
python3 companion/QA/simulator.py "$qa_device" "$qa_build"
```

手表界面测试在 `LocalAgentWatch` 方案下。默认只检查启动。联调测试限定在专用模拟器中，需将已配对的 iPhone 连接到隔离的 Mac 测试实例。设置测试环境变量 `COMPANION_WATCH_CHAT` 为测试群 UUID，可验证读取「收到」和选择 ID 为 `host` 的成员。仅在隔离测试任务需要审批 `/usr/bin/printf WATCH_TEST_721` 时设置 `COMPANION_WATCH_APPROVAL=1`，测试会核对完整命令后点击「允许一次」。

要在同一轮验证手机和手表的多会话入口，先用 `LocalAgentWatch` 方案对已配对的专用手表模拟器执行 `build-for-testing`，再给上述 Python 命令追加 `--watch-device "$qa_watch" --watch-derived "$qa_watch_build"`。测试让一段私聊持续运行，核对手机可以向空闲会话回复并发送新话题，也核对手表能继续运行中的会话、打开独立的新会话输入框。
