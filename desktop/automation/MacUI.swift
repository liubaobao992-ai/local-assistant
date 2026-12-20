import Foundation
import AppKit

@main struct MacUICommand {
    static func main() {
        do {
            if CommandLine.arguments.dropFirst().first == "--selection" {
                guard let front = NSWorkspace.shared.frontmostApplication,
                      front.bundleIdentifier != "local.mac.LocalAgentStudio" else {
                    throw NSError(domain: "Studio", code: 1, userInfo: [NSLocalizedDescriptionKey:"请在其他应用中选中普通文字。"])
                }
                let selected = try MacControl.captureSelection(pid: front.processIdentifier)
                let data = try JSONSerialization.data(withJSONObject: ["text":String(selected.original.prefix(20000))])
                FileHandle.standardOutput.write(data)
                return
            }
            let request = try JSONDecoder().decode(MacUIRequest.self, from: FileHandle.standardInput.readDataToEndOfFile())
            let data = try JSONSerialization.data(withJSONObject: MacControl.response(request))
            FileHandle.standardOutput.write(data)
        } catch {
            let data = try? JSONSerialization.data(withJSONObject: ["error": error.localizedDescription])
            if let data { FileHandle.standardOutput.write(data) }
        }
    }
}
