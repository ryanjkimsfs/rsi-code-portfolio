#!/usr/bin/swift
// Local OCR evidence only: never interpret products/prices or publish results.
// Apple API references (no network access is performed by this script):
// https://developer.apple.com/documentation/vision/vnrecognizetextrequest
// https://developer.apple.com/documentation/vision/vnrecognizetextrequest/useslanguagecorrection
// https://developer.apple.com/documentation/vision/vndetectedobjectobservation/boundingbox

import Foundation
import Vision
import ImageIO
import CryptoKit

let usage = """
Local Korean + English photo OCR using Apple Vision (macOS 13+, installed Swift).

Usage:
  /usr/bin/swift extract_stall_text.swift --list-languages
  /usr/bin/swift extract_stall_text.swift --output-dir DIR [--skip-processed] [--top-candidates N] FILE_OR_FOLDER ...

Options:
  --output-dir, -o DIR   Required for OCR. Creates DIR and writes one JSON per image
                        plus summary.json. Use '-' to stream JSON Lines to stdout
                        (image records followed by the summary), without file writes.
  --top-candidates N    Keep up to N candidates per observation (1...10; default 3).
  --skip-processed      Reuse successful JSON only if the source SHA-256, settings,
                        OS, and Vision revision match. Requires a real output DIR.
  --list-languages     Print accurate-mode capabilities as JSON; no images required.
  --help, -h           Show this help.
  --                   End options, allowing input paths starting with '-'.

Folders are recursive, sorted, and deduplicated by absolute path. Hidden entries,
symlinks, and non-image extensions in folders are skipped and counted. Explicit
files must have a supported photo extension. URL inputs are rejected. Originals
are read at full resolution; no thumbnails, resizing, or rewritten images.
Multi-image containers use their primary image only (recorded in image metadata).

Output names are SHA-256(absolute source path).json; reruns atomically replace that
image's record and summary.json. Failed images also get JSON, and processing
continues. summary.json lists source paths, result filenames, and any failures.
An empty folder completes immediately with status 'empty'.

raw_text is the top candidates joined with '\\n' in Vision's observation order;
each candidate string is preserved verbatim, with language correction disabled.
Observation order is not a guaranteed reading order. Confidence is Vision's score
in [0,1], not verification. No confidence filtering or product/price inference.

bounding_box contains x/y/width/height normalized to the full EXIF-oriented image,
including mirroring, with origin BOTTOM LEFT, x rightward, and y upward.
The image spans [0,1] on each axis. Vision's unmodified boxes can extend slightly
outside those bounds; clip only for display, without changing the saved evidence.
For a top-left pixel overlay on that oriented image of dimensions W/H:
  left = x*W; top = (1-y-height)*H; width_px = width*W; height_px = height*H.
All candidates share their observation's box. Missing EXIF orientation assumes 1
(upright) with a warning; invalid orientation is a per-file failure.

Exit codes: 0 success/empty; 1 per-file/discovery/output failures; 2 invalid CLI,
unavailable Korean/English support, or a fatal setup error.
All processing is local. No network calls, credentials, or external dependencies.
"""

struct ToolError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
    init(_ message: String) { self.message = message }
}

struct Options {
    var inputs: [String] = []
    var output: String?
    var candidates = 3
    var listLanguages = false
    var skipProcessed = false
    var help = false

    init(_ arguments: [String]) throws {
        var index = 0
        var positionalOnly = false
        while index < arguments.count {
            let argument = arguments[index]
            if positionalOnly {
                inputs.append(argument)
            } else {
                switch argument {
                case "--": positionalOnly = true
                case "--help", "-h": help = true
                case "--list-languages": listLanguages = true
                case "--skip-processed": skipProcessed = true
                case "--output-dir", "-o", "--top-candidates":
                    index += 1
                    guard index < arguments.count else { throw ToolError("Missing value for \(argument)") }
                    if argument == "--top-candidates" {
                        guard let number = Int(arguments[index]), (1...10).contains(number) else {
                            throw ToolError("--top-candidates must be an integer from 1 to 10")
                        }
                        candidates = number
                    } else {
                        guard output == nil else { throw ToolError("Specify --output-dir only once") }
                        output = arguments[index]
                    }
                default:
                    guard !argument.hasPrefix("-") else { throw ToolError("Unknown option: \(argument)") }
                    inputs.append(argument)
                }
            }
            index += 1
        }
        if help { return }
        if listLanguages {
            guard inputs.isEmpty, output == nil, !skipProcessed else {
                throw ToolError("--list-languages cannot be combined with inputs or --output-dir")
            }
        } else if inputs.isEmpty || output == nil {
            throw ToolError("OCR requires --output-dir and at least one file or folder; see --help")
        }
        if skipProcessed && output == "-" {
            throw ToolError("--skip-processed requires a real output directory")
        }
    }
}

let fileManager = FileManager.default
let photoExtensions: Set<String> = ["jpg", "jpeg", "jpe", "png", "heic", "heif", "tif", "tiff",
                                    "bmp", "gif", "webp", "avif", "dng"]
let requestedLanguages = ["ko-KR", "en-US"]
let coordinateConvention: [String: Any] = [
    "units": "fraction_of_oriented_image_dimensions", "origin": "bottom_left", "x_direction": "right", "y_direction": "up",
    "reference_image": "full EXIF-oriented image, including mirroring",
    "image_extent": "[0,1] on each axis",
    "bounds_policy": "unmodified Vision boxes; may extend outside image bounds; clip only for display",
    "box_fields": ["x", "y", "width", "height"],
    "top_left_pixel_conversion": "left=x*W; top=(1-y-height)*H; width_px=width*W; height_px=height*H; W/H are oriented dimensions"
]

func log(_ message: String) {
    FileHandle.standardError.write(Data((message + "\n").utf8))
}

func jsonData(_ value: [String: Any], pretty: Bool = true) throws -> Data {
    var formatting: JSONSerialization.WritingOptions = [.sortedKeys, .withoutEscapingSlashes]
    if pretty { formatting.insert(.prettyPrinted) }
    var data = try JSONSerialization.data(withJSONObject: value, options: formatting)
    data.append(0x0A)
    return data
}

func emit(_ value: [String: Any], pretty: Bool = true) throws {
    try FileHandle.standardOutput.write(contentsOf: jsonData(value, pretty: pretty))
}

func localURL(_ path: String) throws -> URL {
    guard !path.isEmpty, !path.contains("://") else { throw ToolError("Expected a local filesystem path") }
    return URL(fileURLWithPath: (path as NSString).expandingTildeInPath).standardizedFileURL
}

func sha256(_ data: Data) -> String {
    SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
}

func errorJSON(_ error: Error) -> [String: Any] {
    let nsError = error as NSError
    return ["message": error.localizedDescription, "domain": nsError.domain, "code": nsError.code]
}

func makeRequest() -> VNRecognizeTextRequest {
    let request = VNRecognizeTextRequest()
    request.revision = VNRecognizeTextRequest.currentRevision
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    request.automaticallyDetectsLanguage = false
    request.minimumTextHeight = 0
    return request
}

func languageCapability() -> (report: [String: Any], available: Bool) {
    let request = makeRequest()
    var report: [String: Any] = [
        "kind": "language_capability", "engine": "Apple Vision VNRecognizeTextRequest",
        "os_version": ProcessInfo.processInfo.operatingSystemVersionString,
        "request_revision": request.revision, "supported_revisions": Array(VNRecognizeTextRequest.supportedRevisions),
        "recognition_level": "accurate", "requested_languages": requestedLanguages,
        "uses_language_correction": false, "automatically_detects_language": false, "minimum_text_height": 0
    ]
    do {
        let supported = try request.supportedRecognitionLanguages().sorted()
        let missing = requestedLanguages.filter { !supported.contains($0) }
        report["supported_languages"] = supported
        report["missing_languages"] = missing
        report["available"] = missing.isEmpty
        return (report, missing.isEmpty)
    } catch {
        report["available"] = false
        report["error"] = errorJSON(error)
        return (report, false)
    }
}

struct Discovery {
    var files: [URL] = []
    var errors: [[String: Any]] = []
    var skippedEntries = 0
}

func discover(_ inputs: [String], excluding output: URL?) -> Discovery {
    var result = Discovery()
    var seen = Set<String>()
    let keys: Set<URLResourceKey> = [.isRegularFileKey, .isDirectoryKey, .isSymbolicLinkKey, .isHiddenKey]
    func collect(_ url: URL) throws {
        let values = try url.resourceValues(forKeys: keys)
        guard values.isSymbolicLink != true, values.isRegularFile == true else {
            throw ToolError("Input must be a regular image file; symlinks are not followed")
        }
        guard photoExtensions.contains(url.pathExtension.lowercased()) else {
            throw ToolError("Unsupported photo extension: \(url.pathExtension)")
        }
        let canonical = url.resolvingSymlinksInPath()
        if seen.insert(canonical.path).inserted { result.files.append(canonical) }
    }
    for input in inputs {
        do {
            let root = try localURL(input)
            let values = try root.resourceValues(forKeys: keys)
            guard values.isSymbolicLink != true else { throw ToolError("Input symlinks are not followed") }
            if values.isDirectory != true {
                try collect(root)
                continue
            }
            guard let enumerator = fileManager.enumerator(at: root, includingPropertiesForKeys: Array(keys),
                options: [.skipsPackageDescendants], errorHandler: { url, error in
                    result.errors.append(["source_path": url.path, "error": errorJSON(error)])
                    return true
                }) else { throw ToolError("Cannot enumerate input folder: \(root.path)") }
            for case let url as URL in enumerator {
                do {
                    let values = try url.resourceValues(forKeys: keys)
                    if values.isHidden == true || values.isSymbolicLink == true
                        || url.resolvingSymlinksInPath() == output {
                        enumerator.skipDescendants()
                        result.skippedEntries += 1
                    } else if values.isDirectory != true {
                        if photoExtensions.contains(url.pathExtension.lowercased()) {
                            try collect(url)
                        } else { result.skippedEntries += 1 }
                    }
                } catch {
                    result.errors.append(["source_path": url.path, "error": errorJSON(error)])
                }
            }
        } catch { result.errors.append(["source_path": input, "error": errorJSON(error)]) }
    }
    result.files.sort { $0.path < $1.path }
    return result
}

func recognize(_ url: URL, options: Options, capability: [String: Any]) -> [String: Any] {
    var report: [String: Any] = [
        "schema_version": 1, "kind": "image", "source_path": url.path, "status": "error",
        "capability": capability, "top_candidates_requested": options.candidates,
        "coordinate_convention": coordinateConvention, "raw_text": NSNull(), "observations": [],
        "text_order": "Vision observation order; raw_text joins top candidates with newline"
    ]
    do {
        // Read a single snapshot so metadata and pixels come from the same original.
        let data = try Data(contentsOf: url)
        report["source_sha256"] = sha256(data)
        report["source_bytes"] = data.count
        guard let source = CGImageSourceCreateWithData(data as CFData, nil), CGImageSourceGetCount(source) > 0,
              CGImageSourceGetStatus(source) == .statusComplete else {
            throw ToolError("Image is unsupported, incomplete, or corrupt; retry after the download finishes")
        }
        let imageIndex = CGImageSourceGetPrimaryImageIndex(source)
        let properties = CGImageSourceCopyPropertiesAtIndex(source, imageIndex, nil) as? [CFString: Any] ?? [:]
        let containerProperties = CGImageSourceCopyProperties(source, nil) as? [CFString: Any] ?? [:]
        let orientationValue = (properties[kCGImagePropertyOrientation]
            ?? containerProperties[kCGImagePropertyOrientation]) as? NSNumber
        let orientationNumber = orientationValue?.intValue ?? 1
        guard (1...8).contains(orientationNumber),
              let orientation = CGImagePropertyOrientation(rawValue: UInt32(orientationNumber)) else {
            throw ToolError("Invalid EXIF orientation: \(orientationNumber)")
        }
        guard let image = CGImageSourceCreateImageAtIndex(source, imageIndex, nil),
              CGImageSourceGetStatusAtIndex(source, imageIndex) == .statusComplete else {
            throw ToolError("Cannot decode the primary image at full resolution")
        }
        let swapsAxes = (5...8).contains(orientationNumber)
        report["image"] = [
            "pixel_width": image.width, "pixel_height": image.height,
            "oriented_pixel_width": swapsAxes ? image.height : image.width,
            "oriented_pixel_height": swapsAxes ? image.width : image.height,
            "exif_orientation": orientationValue as Any? ?? NSNull(), "applied_orientation": orientationNumber,
            "image_index": imageIndex, "image_count": CGImageSourceGetCount(source)
        ]
        var warnings: [String] = []
        if orientationValue == nil { warnings.append("EXIF orientation missing; assumed upright (1)") }
        if CGImageSourceGetCount(source) > 1 { warnings.append("Only the primary image was processed") }
        report["warnings"] = warnings

        let request = makeRequest()
        request.recognitionLanguages = requestedLanguages
        // CGImage does not apply EXIF rotation/mirroring. Pass it exactly once here.
        try VNImageRequestHandler(cgImage: image, orientation: orientation, options: [:]).perform([request])
        guard let observations = request.results else { throw ToolError("Vision completed without a results array") }
        var rawLines: [String] = []
        report["observations"] = observations.enumerated().map { index, observation -> [String: Any] in
            let candidates = observation.topCandidates(options.candidates)
            if let first = candidates.first { rawLines.append(first.string) }
            let box = observation.boundingBox
            return [
                "index": index, "raw_text": candidates.first?.string as Any? ?? NSNull(),
                "confidence": candidates.first?.confidence as Any? ?? NSNull(),
                "bounding_box": ["x": box.origin.x, "y": box.origin.y, "width": box.width, "height": box.height],
                "candidates": candidates.enumerated().map { rank, candidate in
                    ["rank": rank + 1, "text": candidate.string, "confidence": candidate.confidence] as [String: Any]
                }
            ]
        }
        report["raw_text"] = rawLines.joined(separator: "\n")
        report["observation_count"] = observations.count
        report["status"] = "ok"
    } catch { report["error"] = errorJSON(error) }
    return report
}

func checkpoint(_ url: URL, at destination: URL, options: Options, capability: [String: Any]) -> [String: Any]? {
    // Never trust just a filename or mtime: an interrupted download may have changed.
    guard let saved = try? Data(contentsOf: destination),
          let record = (try? JSONSerialization.jsonObject(with: saved)) as? [String: Any],
          record["schema_version"] as? Int == 1, record["kind"] as? String == "image",
          record["status"] as? String == "ok", record["source_path"] as? String == url.path,
          record["top_candidates_requested"] as? Int == options.candidates,
          record["raw_text"] is String, record["observations"] is [[String: Any]],
          let savedCoordinates = record["coordinate_convention"] as? [String: Any],
          NSDictionary(dictionary: savedCoordinates).isEqual(to: coordinateConvention),
          let savedCapability = record["capability"] as? [String: Any],
          NSDictionary(dictionary: savedCapability).isEqual(to: capability),
          let original = try? Data(contentsOf: url),
          record["source_sha256"] as? String == sha256(original) else { return nil }
    return record
}

func run() throws -> Int32 {
    let options = try Options(Array(CommandLine.arguments.dropFirst()))
    if options.help { print(usage); return 0 }
    let capability = languageCapability()
    if options.listLanguages {
        try emit(capability.report)
        return capability.available ? 0 : 2
    }
    guard capability.available else {
        try emit(capability.report)
        log("Accurate Korean + English recognition is unavailable; see capability JSON. No images processed.")
        return 2
    }
    log("Vision revision \(capability.report["request_revision"]!), accurate: ko-KR and en-US verified")
    let output = options.output == "-" ? nil : try localURL(options.output!).resolvingSymlinksInPath()
    let discovery = discover(options.inputs, excluding: output)
    if let output { try fileManager.createDirectory(at: output, withIntermediateDirectories: true) }
    var entries: [[String: Any]] = []
    var failures = discovery.errors.count
    var succeeded = 0
    var reused = 0
    for error in discovery.errors { log("Input failure: \(error["source_path"] ?? "") — \(error["error"] ?? "")") }
    for url in discovery.files {
        autoreleasepool {
            let filename = sha256(Data(url.path.utf8)) + ".json"
            let cached = options.skipProcessed ? output.flatMap {
                checkpoint(url, at: $0.appendingPathComponent(filename), options: options, capability: capability.report)
            } : nil
            let record = cached ?? recognize(url, options: options, capability: capability.report)
            var entry: [String: Any] = ["source_path": url.path, "status": record["status"]!,
                                        "reused_checkpoint": cached != nil,
                                        "json_file": output == nil ? NSNull() : filename as Any]
            if let error = record["error"] { entry["error"] = error }
            do {
                if cached != nil {
                    reused += 1
                } else if let output {
                    try jsonData(record).write(to: output.appendingPathComponent(filename), options: .atomic)
                } else { try emit(record, pretty: false) }
            } catch {
                // Continue on individual output failures and retain them in the summary.
                entry["status"] = "error"
                entry["output_error"] = errorJSON(error)
                log("Output failure for \(url.lastPathComponent): \(error.localizedDescription)")
            }
            if entry["status"] as? String == "ok" { succeeded += 1 } else { failures += 1 }
            entries.append(entry)
            log("\(cached != nil ? "reused" : String(describing: entry["status"]!)): \(url.lastPathComponent)")
        }
    }
    let summary: [String: Any] = [
        "schema_version": 1, "kind": "batch_summary", "capability": capability.report,
        "completed_at": ISO8601DateFormatter().string(from: Date()),
        "status": failures > 0 ? "error" : (discovery.files.isEmpty ? "empty" : "ok"),
        "input_file_count": discovery.files.count, "succeeded": succeeded, "failure_count": failures,
        "processed_count": discovery.files.count - reused, "reused_checkpoint_count": reused,
        "skipped_entry_count": discovery.skippedEntries, "discovery_errors": discovery.errors, "files": entries
    ]
    if let output { try jsonData(summary).write(to: output.appendingPathComponent("summary.json"), options: .atomic) }
    try emit(summary, pretty: output != nil)
    log("Finished: \(succeeded) succeeded, \(failures) failures, \(discovery.skippedEntries) skipped entries")
    return failures == 0 ? 0 : 1
}

do {
    exit(try run())
} catch {
    log("Error: \(error.localizedDescription)")
    exit(2)
}
