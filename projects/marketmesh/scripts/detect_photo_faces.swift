#!/usr/bin/swift
// Local candidate detection only. Review boxes before redacting photos.
// https://developer.apple.com/documentation/vision/vndetectfacerectanglesrequest
import Foundation
import Vision
import ImageIO
import CryptoKit

struct Input: Decodable { let id: String; let path: String }
struct Box: Encodable { let x: Double; let y: Double; let width: Double; let height: Double; let confidence: Float }
struct Result: Encodable { let id: String; let path: String; let sha256: String; let faces: [Box] }

guard CommandLine.arguments.count == 3 else {
    fputs("Usage: detect_photo_faces.swift input-manifest.json output.json\n", stderr)
    exit(2)
}
do {
    let inputs = try JSONDecoder().decode([Input].self, from: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1])))
    var results: [Result] = []
    for input in inputs {
        try autoreleasepool {
            let url = URL(fileURLWithPath: input.path)
            let bytes = try Data(contentsOf: url)
            // Inputs are already EXIF-oriented, stripped public JPEGs.
            let request = VNDetectFaceRectanglesRequest()
            try VNImageRequestHandler(url: url, orientation: .up).perform([request])
            let faces = (request.results ?? []).map { face in
                let b = face.boundingBox
                return Box(x: b.minX, y: 1 - b.maxY, width: b.width, height: b.height, confidence: face.confidence)
            }
            results.append(Result(id: input.id, path: input.path, sha256: SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined(), faces: faces))
        }
    }
    let encoder = JSONEncoder(); encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
    try encoder.encode(results).write(to: URL(fileURLWithPath: CommandLine.arguments[2]), options: .atomic)
    print("Detected \(results.reduce(0) { $0 + $1.faces.count }) face candidates in \(results.count) photographs. Visual review required.")
} catch {
    fputs("Face detection failed: \(error)\n", stderr)
    exit(1)
}
