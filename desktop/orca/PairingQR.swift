import Foundation
import CoreImage
import ImageIO
import UniformTypeIdentifiers

// Receive the single-use link on stdin so it never appears in process listings.
func render(_ payload: Data) -> Data? {
    guard (1...1024).contains(payload.count), let filter = CIFilter(name: "CIQRCodeGenerator") else { return nil }
    filter.setValue(payload, forKey: "inputMessage")
    filter.setValue("M", forKey: "inputCorrectionLevel")
    guard let code = filter.outputImage else { return nil }
    let canvas = code.extent.insetBy(dx: -4, dy: -4)
    let image = code.composited(over: CIImage(color: .white).cropped(to: canvas))
        .transformed(by: CGAffineTransform(scaleX: 5, y: 5))
    let context = CIContext(options: [.useSoftwareRenderer: true])
    return context.pngRepresentation(of: image, format: .RGBA8, colorSpace: CGColorSpaceCreateDeviceRGB())
}
guard let png = render(FileHandle.standardInput.readDataToEndOfFile()) else { exit(1) }
FileHandle.standardOutput.write(png)
