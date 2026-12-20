// Local-only extraction. The host sends a bounded snapshot, never an arbitrary URL.
import Foundation
import AppKit
import PDFKit
import Vision
import ImageIO

struct Line: Encodable {
    let label: String
    let text: String
    var rect: [Double]?
    var review: Bool = false
}
struct Receipt: Encodable {
    var lines = [Line]()
    var notes = [String]()
    var pages = 0
    var ocr = false
    var incomplete = false
    var error: String?
}
private struct Block {
    let text: String
    let box: CGRect
    let confidence: Float
}

@main struct DocumentReader {
    private static func recognize(_ image: CGImage, languages: [String]) throws -> [Block] {
        let request = VNRecognizeTextRequest()
        request.recognitionLanguages = languages
        request.recognitionLevel = .accurate
        request.usesLanguageCorrection = false
        try VNImageRequestHandler(cgImage: image).perform([request])
        return (request.results ?? []).compactMap { item in
            guard let value = item.topCandidates(1).first else { return nil }
            return Block(text: value.string, box: item.boundingBox, confidence: value.confidence)
        }
    }

    private static func scan(_ image: CGImage, prefix: String, receipt: inout Receipt) throws {
        receipt.ocr = true
        let blocks = try recognize(image, languages: ["zh-Hans","en-US"])
        let latin = try? recognize(image, languages: ["en-US"])
        var rows = [[Block]]()
        for block in blocks.sorted(by: { $0.box.midY > $1.box.midY }).prefix(2500) {
            if let first = rows.last?.first,
                abs(first.box.midY - block.box.midY) < max(first.box.height,block.box.height)*0.48 {
                rows[rows.count-1].append(block)
            } else { rows.append([block]) }
        }
        if rows.isEmpty {
            receipt.incomplete = true
            receipt.notes.append(prefix + "未识别到可读文字")
        }
        if blocks.count > 2500 { receipt.incomplete = true; receipt.notes.append(prefix + "超过识别行数上限") }
        for (index, row) in rows.enumerated() {
            var items = [String]()
            var rect = CGRect.null
            var uncertain = false
            for block in row.sorted(by: { $0.box.minX < $1.box.minX }) {
                var text = block.text
                rect = rect.union(block.box)
                if block.confidence < 0.45 { uncertain = true }
                if text.range(of: #"^[0-9,.¥￥%+\-]+$"#, options: .regularExpression) != nil,
                   let alt = latin?.first(where: {
                       $0.box.intersection(block.box).width > $0.box.width*0.63 &&
                       $0.box.intersection(block.box).height > $0.box.height*0.65 &&
                       $0.text.range(of: #"^[0-9,.¥￥%+\-]+$"#, options: .regularExpression) != nil
                   }), alt.text != text {
                    uncertain = true
                    if alt.confidence > block.confidence || text.range(of: #"^0\d+$"#,options: .regularExpression) != nil {
                        text = alt.text
                    }
                }
                items.append(text)
            }
            receipt.lines.append(Line(label:prefix + "图像第 \(index+1) 行", text:items.joined(separator:"\t"),
                rect:[rect.minX,1-rect.maxY,rect.width,rect.height],review:uncertain))
        }
    }

    private static func extract(_ bytes: Data, type: String, into result: inout Receipt) throws {
        if type == "pdf" {
            guard let doc = PDFDocument(data:bytes), !doc.isLocked, doc.pageCount > 0 else {
                result.error = "PDF 已加密或无法打开，请解锁后重新附加。"; return
            }
            result.pages = doc.pageCount
            if doc.pageCount > 400 { result.incomplete = true; result.notes.append("仅读取前 400 页，请拆分文档。") }
            var total = 0
            for n in 0..<min(doc.pageCount,400) {
                if total > 2_000_000 || result.lines.count > 20_000 {
                    result.incomplete = true; result.notes.append("文档过长，请拆分后继续。"); break
                }
                try autoreleasepool {
                    let label = "第 \(n+1) 页"
                    guard let page = doc.page(at:n) else {
                        result.incomplete = true; result.notes.append(label + "无法打开"); return
                    }
                    let text = page.string?.trimmingCharacters(in:.whitespacesAndNewlines) ?? ""
                    if !text.isEmpty {
                        result.lines.append(Line(label:label,text:text))
                        total += text.utf8.count
                    } else {
                        let image = page.thumbnail(of:NSSize(width:2300,height:2800),for:.cropBox)
                        if let cg = image.cgImage(forProposedRect:nil,context:nil,hints:nil) {
                            try scan(cg,prefix:label + " · ",receipt:&result)
                        } else { result.incomplete = true; result.notes.append(label + "未取得图像") }
                    }
                }
            }
        } else if type == "rtf" {
            let attr = try NSAttributedString(data:bytes,options:[.documentType:NSAttributedString.DocumentType.rtf],documentAttributes:nil)
            result.lines = [Line(label:"正文",text:attr.string)]
        } else {
            guard let source = CGImageSourceCreateWithData(bytes as CFData,nil),
                  let image = CGImageSourceCreateThumbnailAtIndex(source,0,[
                    kCGImageSourceCreateThumbnailFromImageAlways:true, kCGImageSourceCreateThumbnailWithTransform:true,
                    kCGImageSourceThumbnailMaxPixelSize:4096] as CFDictionary) else {
                result.error="图片无法解码，请导出为 PNG 或 JPEG。";return
            }
            if CGImageSourceGetCount(source)>1 { result.notes.append("仅识别第一帧"); result.incomplete = true }
            try scan(image,prefix:"",receipt:&result)
        }
    }
    static func main() {
        var result = Receipt()
        do {
            let data = FileHandle.standardInput.readDataToEndOfFile()
            try extract(data,type:CommandLine.arguments.dropFirst().first ?? "",into:&result)
        } catch { result.error = "本机文字识别失败，请改用清晰图片或文本版文档。" }
        FileHandle.standardOutput.write((try? JSONEncoder().encode(result)) ?? Data("{}".utf8))
    }
}
