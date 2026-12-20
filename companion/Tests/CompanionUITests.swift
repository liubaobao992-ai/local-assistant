import XCTest

@MainActor
final class CompanionUITests: XCTestCase {
    private let app = XCUIApplication()

    override func setUp() {
        super.setUp()
        continueAfterFailure = false
    }

    func testInvalidLinkCannotPair() {
        app.launch()
        app.open(URL(string: "localagent://pair?invalid=1")!)
        XCTAssertTrue(app.buttons["pair-confirm"].waitForExistence(timeout: 8))
        XCTAssertFalse(app.buttons["pair-confirm"].isEnabled)
        XCTAssertTrue(app.staticTexts["配对链接无效，请从 Mac 重新复制完整链接。"].exists)
    }

    #if targetEnvironment(simulator)
    // A separate loopback process opens the URL via simctl, keeping one-time
    // codes out of XCTest logs and attachments. No live Mac is used by default.
    func testPairLoopback() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["COMPANION_PAIR_TEST"] == "1")
        app.launch()
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let open = springboard.buttons.matching(NSPredicate(format: "label IN {'打开', 'Open'}")).firstMatch
        let connect = app.buttons["pair-confirm"]
        for _ in 0..<40 {
            if open.exists {
                open.tap()
                break
            }
            if connect.exists && connect.isEnabled { break }
            RunLoop.current.run(until: Date().addingTimeInterval(0.35))
        }
        let ready = NSPredicate(format: "exists == true AND enabled == true")
        let connected = XCTNSPredicateExpectation(predicate: ready, object: connect)
        XCTAssertEqual(XCTWaiter.wait(for: [connected], timeout: 45), .completed)
        XCTAssertTrue(app.staticTexts.containing(NSPredicate(format: "label BEGINSWITH '将连接到 127.0.0.1:'")).firstMatch.exists)
        connect.tap()
        XCTAssertTrue(app.buttons["compose"].waitForExistence(timeout: 15))
        XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: ready, object: app.buttons["compose"])], timeout: 10), .completed)
        app.terminate()
        app.launch()
        XCTAssertTrue(app.buttons["compose"].waitForExistence(timeout: 12))
        XCTAssertEqual(XCTWaiter.wait(for: [XCTNSPredicateExpectation(predicate: ready, object: app.buttons["compose"])], timeout: 10), .completed)
    }

    func testFixtureActions() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["COMPANION_FIXTURE_TEST"] == "1")
        app.launch()
        XCTAssertTrue(app.staticTexts["本地助手界面测试"].waitForExistence(timeout: 8))
        let review = app.buttons["review"]
        XCTAssertTrue(review.waitForExistence(timeout: 5))
        capture("会话列表")
        review.tap()
        XCTAssertTrue(app.staticTexts["command"].waitForExistence(timeout: 5))
        XCTAssertEqual(app.staticTexts["command"].label, "python3 -m unittest discover -v")
        capture("审批操作")
        app.buttons["deny"].tap()
        XCTAssertTrue(app.buttons["review"].waitForExistence(timeout: 12))
        let next = app.staticTexts.containing(NSPredicate(format: "label CONTAINS '查看测试目录'")).firstMatch
        XCTAssertTrue(next.waitForExistence(timeout: 10))
        app.buttons["review"].tap()
        XCTAssertTrue(app.staticTexts["command"].waitForExistence(timeout: 5))
        XCTAssertEqual(app.staticTexts["command"].label, "ls -la Tests")
        app.buttons["allow-once"].tap()
        XCTAssertTrue(app.buttons["review"].waitForNonExistence(timeout: 8))
        app.buttons["chat-11111111-1111-4111-8111-111111111111"].tap()
        XCTAssertTrue(app.staticTexts["交给小林 · 检查测试结果"].waitForExistence(timeout: 8))
        capture("群聊交接")
        app.buttons["focus-mac"].tap()
        XCTAssertTrue(app.staticTexts["focus-result"].waitForExistence(timeout: 6))
        let draft = app.descendants(matching: .any)["draft"]
        XCTAssertTrue(draft.waitForExistence(timeout: 8))
        draft.tap()
        draft.typeText("Check results")
        app.buttons["send"].tap()
        XCTAssertTrue(app.staticTexts["Check results"].waitForExistence(timeout: 10))
        app.navigationBars.buttons.firstMatch.tap()
        app.buttons["compose"].tap()
        let member = app.buttons["recipient-group/member"]
        XCTAssertTrue(member.waitForExistence(timeout: 5))
        capture("选择私聊成员")
        app.buttons["resume-group/member"].tap()
        XCTAssertTrue(app.buttons["停止任务"].waitForExistence(timeout: 8))
        XCTAssertFalse(app.buttons["send"].exists)
        app.navigationBars.buttons.firstMatch.tap()
        app.buttons["compose"].tap()
        member.tap()
        XCTAssertTrue(draft.waitForExistence(timeout: 5))
        draft.tap()
        draft.typeText("New task")
        app.buttons["send"].tap()
        XCTAssertTrue(app.staticTexts["New task"].waitForExistence(timeout: 10))
    }

    func testRevokedWhileReading() throws {
        try XCTSkipUnless(ProcessInfo.processInfo.environment["COMPANION_FIXTURE_TEST"] == "1")
        app.launch()
        XCTAssertTrue(app.staticTexts["本地助手界面测试"].waitForExistence(timeout: 8))
        app.buttons["chat-11111111-1111-4111-8111-111111111111"].tap()
        let handoff = app.staticTexts["交给小林 · 检查测试结果"]
        XCTAssertTrue(handoff.waitForExistence(timeout: 8))
        let connect = app.buttons["pair-confirm"]
        XCTAssertTrue(connect.waitForExistence(timeout: 20))
        XCTAssertFalse(handoff.exists)
        XCTAssertTrue(app.staticTexts["Mac 已取消授权，请重新配对。"].exists)
        app.terminate()
        app.launch()
        XCTAssertTrue(connect.waitForExistence(timeout: 8))
        XCTAssertFalse(app.buttons["compose"].exists)
    }

    private func capture(_ title: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = title
        image.lifetime = .keepAlways
        add(image)
    }
    #endif
}
