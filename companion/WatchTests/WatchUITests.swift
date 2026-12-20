import XCTest

@MainActor
final class WatchUITests: XCTestCase {
    private let app = XCUIApplication()

    override func setUp() {
        super.setUp()
        continueAfterFailure = false
    }

    func testLaunch() {
        app.launch()
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 12))
        let pairing = app.buttons["从 iPhone 同步"]
        let dashboard = app.buttons["新建私聊"]
        let loading = app.staticTexts["正在连接 Mac…"]
        let retry = app.buttons["重试"]
        let ready = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            pairing.exists || dashboard.exists || loading.exists || retry.exists
        }, object: nil)
        XCTAssertEqual(XCTWaiter.wait(for: [ready], timeout: 15), .completed)
    }

    #if targetEnvironment(simulator)
    // Only enable on a dedicated simulator pair linked to an isolated Mac test profile.
    func testPairedConversation() throws {
        let chat = try testChat()
        app.launch()
        let row = app.descendants(matching: .any)["chat-" + chat]
        XCTAssertTrue(app.buttons["新建私聊"].waitForExistence(timeout: 35))
        // The watch list only exposes visible rows. Newer tasks may sit above this chat.
        for _ in 0..<8 {
            if row.exists && row.isHittable { break }
            let start = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.80))
            let end = app.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.38))
            start.press(forDuration: 0.1, thenDragTo: end, withVelocity: .slow, thenHoldForDuration: 0.25)
        }
        XCTAssertTrue(row.waitForExistence(timeout: 5))
        capture("手表会话")
        row.tap()
        XCTAssertTrue(app.staticTexts["收到"].waitForExistence(timeout: 20))
        capture("手表群聊")
    }

    func testRecipientPicker() throws {
        let chat = try testChat()
        app.launch()
        let compose = app.buttons["新建私聊"]
        XCTAssertTrue(compose.waitForExistence(timeout: 30))
        compose.tap()
        // An existing private chat has a saved chat ID. Pick a member without a DM
        // when this test follows a trip into the host's private conversation.
        let participant = ProcessInfo.processInfo.environment["COMPANION_WATCH_MEMBER"] ?? "host"
        let member = app.buttons["recipient-" + chat + "/" + participant]
        XCTAssertTrue(member.waitForExistence(timeout: 10))
        capture("手表私聊成员")
        member.tap()
        XCTAssertTrue(app.textFields.firstMatch.waitForExistence(timeout: 8))
    }

    func testMultiSessionRecipient() throws {
        guard let person = ProcessInfo.processInfo.environment["COMPANION_WATCH_RECIPIENT"] else {
            throw XCTSkip("Requires the multi-session fixture")
        }
        let compose = app.buttons["新建私聊"]
        app.launch()
        XCTAssertTrue(compose.waitForExistence(timeout: 40))
        compose.tap()
        let resume = app.buttons["resume-" + person]
        if !resume.isHittable { app.swipeUp() }
        XCTAssertTrue(resume.waitForExistence(timeout: 8))
        capture("手表新开或续聊")
        resume.tap()
        let stop = app.buttons["停止任务"]
        if !stop.isHittable { app.swipeUp() }
        XCTAssertTrue(stop.waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["send"].exists)
        app.terminate()
        app.launch()
        XCTAssertTrue(compose.waitForExistence(timeout: 30))
        compose.tap()
        let row = app.buttons["recipient-" + person]
        if !row.isHittable { app.swipeUp() }
        row.tap()
        XCTAssertTrue(app.textFields.firstMatch.waitForExistence(timeout: 8))
        XCTAssertTrue(app.buttons["send"].exists)
        capture("手表新会话输入框")
    }

    func testSingleApproval() throws {
        let environment = ProcessInfo.processInfo.environment
        try XCTSkipUnless(environment["COMPANION_WATCH_APPROVAL"] == "1")
        app.launch()
        let review = app.buttons["review"]
        XCTAssertTrue(review.waitForExistence(timeout: 35))
        capture("手表待审批")
        review.tap()
        let command = app.staticTexts["command"]
        XCTAssertTrue(command.waitForExistence(timeout: 10))
        guard command.label == "/usr/bin/printf WATCH_TEST_721" else {
            XCTFail("Unexpected command in isolated watch fixture")
            return
        }
        capture("手表审批请求")
        let allow = app.buttons["allow-once"]
        if !allow.isHittable { app.swipeUp() }
        capture("手表审批详情")
        allow.tap()
        XCTAssertTrue(allow.waitForNonExistence(timeout: 15))
    }

    private func testChat() throws -> String {
        let value = ProcessInfo.processInfo.environment["COMPANION_WATCH_CHAT"]
        try XCTSkipUnless(value.flatMap(UUID.init(uuidString:)) != nil)
        return try XCTUnwrap(value)
    }

    private func capture(_ name: String) {
        let image = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }
    #endif
}
