import AppKit
import SwiftUI

private final class TaskTextView: NSTextView {
    var submit: (() -> Void)?
    var onDropURLs: (([URL]) -> Bool)?
    var paneFocusChanged: ((Bool) -> Void)?

    var widthChanged: ((NSTextView) -> Void)?

    override func setFrameSize(_ newSize: NSSize) {
        let previousWidth = frame.width
        super.setFrameSize(newSize)
        if frame.width > 0, abs(frame.width - previousWidth) > 0.5, !string.isEmpty {
            widthChanged?(self)
        }
    }

    // NSTextView's editing notifications come with the first keystroke.
    // In a split view, a click or Tab needs to select the destination earlier.
    override func becomeFirstResponder() -> Bool {
        let accepted = super.becomeFirstResponder()
        if accepted, paneFocusChanged != nil {
            DispatchQueue.main.async { [weak self] in
                guard let self, self.window?.firstResponder === self else { return }
                self.paneFocusChanged?(true)
            }
        }
        return accepted
    }

    override func resignFirstResponder() -> Bool {
        let accepted = super.resignFirstResponder()
        if accepted, paneFocusChanged != nil {
            DispatchQueue.main.async { [weak self] in
                guard let self, self.window?.firstResponder !== self else { return }
                self.paneFocusChanged?(false)
            }
        }
        return accepted
    }

    override func draggingEntered(_ sender: NSDraggingInfo) -> NSDragOperation {
        if let urls = sender.draggingPasteboard.readObjects(forClasses: [NSURL.self],
                                                            options: [.urlReadingFileURLsOnly: true]) as? [URL],
           !urls.isEmpty {
            return .copy
        }
        return super.draggingEntered(sender)
    }

    override func performDragOperation(_ sender: NSDraggingInfo) -> Bool {
        if let urls = sender.draggingPasteboard.readObjects(forClasses: [NSURL.self],
                                                            options: [.urlReadingFileURLsOnly: true]) as? [URL],
           !urls.isEmpty, let onDropURLs {
            return onDropURLs(urls)
        }
        return super.performDragOperation(sender)
    }

    override func keyDown(with event: NSEvent) {
        let isReturn = event.keyCode == 36 || event.keyCode == 76
        guard isReturn, !hasMarkedText() else { super.keyDown(with: event); return }
        if event.modifierFlags.contains(.shift) || event.modifierFlags.contains(.option) {
            insertNewline(nil)
        } else {
            submit?()
        }
    }
}

struct DraftEditor: NSViewRepresentable {
    @Binding var text: String
    @Binding var measuredHeight: CGFloat
    var destination: String
    var focusRequest: Int
    var focusChanged: (Bool) -> Void
    var onDropFiles: (([URL]) -> Bool)? = nil
    var paneIsActive: Bool? = nil
    var submit: () -> Void

    static let minHeight: CGFloat = 38
    static let maxHeight: CGFloat = 168

    final class Coordinator: NSObject, NSTextViewDelegate {
        var parent: DraftEditor
        var focusRequest: Int
        var lastPaneState: Bool?
        private let draftUndo = UndoManager()
        init(_ parent: DraftEditor) { self.parent = parent; focusRequest = parent.focusRequest }
        func undoManager(for view: NSTextView) -> UndoManager? { draftUndo }
        func textDidChange(_ notification: Notification) {
            if let view = notification.object as? NSTextView {
                if parent.text != view.string { parent.text = view.string }
                updateHeight(for: view)
            }
        }
        func textDidBeginEditing(_ notification: Notification) { parent.focusChanged(true) }
        func textDidEndEditing(_ notification: Notification) { parent.focusChanged(false) }

        func updateHeight(for view: NSTextView) {
            guard let layout = view.layoutManager, let container = view.textContainer else { return }
            layout.ensureLayout(for: container)
            let used = layout.usedRect(for: container).height + view.textContainerInset.height * 2 + 12
            let clamped = min(DraftEditor.maxHeight, max(DraftEditor.minHeight, ceil(used)))
            if abs(parent.measuredHeight - clamped) > 0.5 {
                DispatchQueue.main.async {
                    self.parent.measuredHeight = clamped
                }
            }
        }
    }

    func makeCoordinator() -> Coordinator { Coordinator(self) }
    func makeNSView(context: Context) -> NSScrollView {
        let scroll = NSScrollView()
        scroll.drawsBackground = false
        scroll.hasVerticalScroller = true
        scroll.autohidesScrollers = true
        scroll.scrollerStyle = .overlay
        let view = TaskTextView(frame: .zero)
        view.registerForDraggedTypes([.fileURL, .string])
        view.isRichText = false
        view.isAutomaticQuoteSubstitutionEnabled = false
        view.isAutomaticDashSubstitutionEnabled = false
        view.isAutomaticTextReplacementEnabled = false
        view.isAutomaticSpellingCorrectionEnabled = false
        view.allowsUndo = true
        view.drawsBackground = false
        view.isVerticallyResizable = true
        view.isHorizontallyResizable = false
        view.autoresizingMask = [.width]
        view.maxSize = NSSize(width: CGFloat.greatestFiniteMagnitude, height: CGFloat.greatestFiniteMagnitude)
        view.textContainer?.widthTracksTextView = true
        view.textContainerInset = NSSize(width: 5, height: 4)
        view.textContainer?.lineFragmentPadding = 0
        view.font = .systemFont(ofSize: 15)
        view.textColor = NSColor(Ink.text)
        view.insertionPointColor = NSColor(Ink.focus)
        view.selectedTextAttributes = [.backgroundColor: NSColor(Ink.tint), .foregroundColor: NSColor(Ink.text)]
        if paneIsActive == nil {
            // Existing drafts can reflow without edits when a sidebar opens or
            // the window resizes. Measure after AppKit has laid out the text.
            view.widthChanged = { [weak coordinator = context.coordinator] view in
                DispatchQueue.main.async { [weak view] in
                    guard let view, view.window != nil else { return }
                    coordinator?.updateHeight(for: view)
                }
            }
        }
        view.delegate = context.coordinator
        view.onDropURLs = onDropFiles
        view.setAccessibilityLabel("任务输入框")
        scroll.documentView = view
        return scroll
    }

    func updateNSView(_ scroll: NSScrollView, context: Context) {
        guard let view = scroll.documentView as? TaskTextView else { return }
        context.coordinator.parent = self
        view.submit = submit
        view.paneFocusChanged = paneIsActive == nil ? nil : focusChanged
        view.onDropURLs = onDropFiles
        view.setAccessibilityHelp(destination)
        if view.string != text && !view.hasMarkedText() {
            view.string = text
            view.setSelectedRange(NSRange(location: (text as NSString).length, length: 0))
            context.coordinator.updateHeight(for: view)
        } else if text.isEmpty && measuredHeight != Self.minHeight {
            DispatchQueue.main.async { self.measuredHeight = Self.minHeight }
        }
        if context.coordinator.focusRequest != focusRequest || context.coordinator.lastPaneState != paneIsActive {
            context.coordinator.focusRequest = focusRequest
            context.coordinator.lastPaneState = paneIsActive
            let coordinator = context.coordinator
            DispatchQueue.main.async { [weak view] in
                guard let view, let window = view.window,
                      coordinator.lastPaneState == paneIsActive, coordinator.focusRequest == focusRequest else { return }
                if paneIsActive == false {
                    if window.firstResponder === view { window.makeFirstResponder(nil) }
                    return
                }
                if window.firstResponder !== view { window.makeFirstResponder(view) }
                coordinator.updateHeight(for: view)
            }
        }
    }
}
