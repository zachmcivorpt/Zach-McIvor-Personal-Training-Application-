import UIKit
import WebKit
import PhotosUI
import AVFoundation
import UniformTypeIdentifiers

// #360 (owner 2026-12-09: "Ours must be like [Trainerize]. Quick and
// efficient. And make sure the white screen is fixed"): chat videos are
// picked and prepared natively, never through WebKit's own file input.
//
// WebKit's <input type="file"> picker had the page re-encode / read the whole
// clip itself, and the page was left undrawn (white) when the library closed.
// Here the photo library is Apple's PHPicker presented by ViewController (so
// #353 / #358 wake WebKit when it closes), the clip is shrunk on the phone's
// video hardware to 960x540 MP4 with the index at the front, and handed to
// the page in small pieces. The page shows the bubble with its thumbnail at
// once and uploads it through the normal upload manager (#354).
//
// Page → here:  window.webkit.messageHandlers.apexMedia.postMessage({ action: "pickVideos", requestId, limit })
//               window.webkit.messageHandlers.apexMedia.postMessage({ action: "cancel", id })
// Here → page:  window.__apexNativeMedia.event({ type: "picked" | "meta" | "progress" | "failed" | "cancelled", ... })
//               window.__apexNativeMedia.chunk(id, index, count, data, name, type, size)  (returns true to carry on)
final class MediaBridge: NSObject, PHPickerViewControllerDelegate {
    static let shared = MediaBridge()
    static let chunkBytes = 768 * 1024
    static let maxItems = 5

    weak var webView: WKWebView?
    weak var presenter: UIViewController?

    private let work = DispatchQueue(label: "apex.media", qos: .userInitiated)
    private let lock = NSLock()
    private var cancelledIds = Set<String>()
    private var currentRequest: String?
    private var export: AVAssetExportSession?
    private var exportId: String?
    private var sweptTemp = false

    func handle(_ body: [String: Any]) {
        let action = (body["action"] as? String) ?? ""
        if action == "pickVideos" {
            let requestId = (body["requestId"] as? String) ?? UUID().uuidString
            let asked = (body["limit"] as? NSNumber)?.intValue ?? 1
            presentPicker(requestId: requestId, limit: max(1, min(MediaBridge.maxItems, asked)))
        } else if action == "cancel", let id = body["id"] as? String {
            markCancelled(id)
            if exportId == id { export?.cancelExport() }
        }
    }

    // MARK: Picking

    private func presentPicker(requestId: String, limit: Int) {
        guard let presenter = presenter, presenter.presentedViewController == nil else {
            send(["type": "cancelled", "requestId": requestId])
            return
        }
        sweepOldFiles()
        var config = PHPickerConfiguration()
        config.filter = .videos
        config.selectionLimit = limit
        // The clip as it is on the phone: no extra conversion by the picker
        // (that was the long "preparing" circle); it's shrunk below instead.
        config.preferredAssetRepresentationMode = .current
        let picker = PHPickerViewController(configuration: config)
        picker.delegate = self
        currentRequest = requestId
        presenter.present(picker, animated: true, completion: nil)
    }

    func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
        let requestId = currentRequest ?? ""
        currentRequest = nil
        // Closed through ViewController.dismiss, so WebKit is woken (#353).
        if let presenter = presenter, presenter.presentedViewController === picker {
            presenter.dismiss(animated: true, completion: nil)
        } else {
            picker.dismiss(animated: true, completion: nil)
        }
        let movie = UTType.movie.identifier
        let providers = results.map { $0.itemProvider }.filter { $0.hasItemConformingToTypeIdentifier(movie) }
        if providers.isEmpty {
            send(["type": "cancelled", "requestId": requestId])
            return
        }
        let ids: [String] = providers.map { _ in
            "nv" + String(UUID().uuidString.replacingOccurrences(of: "-", with: "").prefix(12)).lowercased()
        }
        // The bubbles go up straight away, before anything is read.
        send(["type": "picked", "requestId": requestId, "ids": ids])
        process(Array(zip(ids, providers)), at: 0)
    }

    // One clip at a time: one clip's work in memory, never several.
    private func process(_ items: [(String, NSItemProvider)], at index: Int) {
        guard index < items.count else { return }
        let id = items[index].0
        let provider = items[index].1
        let next: () -> Void = { [weak self] in
            DispatchQueue.main.async { self?.process(items, at: index + 1) }
        }
        if isCancelled(id) {
            next()
            return
        }
        provider.loadFileRepresentation(forTypeIdentifier: UTType.movie.identifier) { [weak self] url, _ in
            guard let self = self else { return }
            // iOS deletes `url` when this block returns: keep a copy first.
            guard let url = url else {
                self.fail(id, "That video couldn't be opened — please try again.")
                next()
                return
            }
            let ext = url.pathExtension.isEmpty ? "mov" : url.pathExtension.lowercased()
            let copy = FileManager.default.temporaryDirectory.appendingPathComponent("apex-pick-\(id).\(ext)")
            try? FileManager.default.removeItem(at: copy)
            do {
                try FileManager.default.copyItem(at: url, to: copy)
            } catch {
                self.fail(id, "That video couldn't be opened — please try again.")
                next()
                return
            }
            self.work.async {
                self.prepare(id: id, source: copy, done: next)
            }
        }
    }

    // MARK: Preparing

    private func prepare(id: String, source: URL, done: @escaping () -> Void) {
        let asset = AVURLAsset(url: source)
        var meta: [String: Any] = ["type": "meta", "id": id]
        let seconds = CMTimeGetSeconds(asset.duration)
        if seconds.isFinite && seconds > 0 { meta["durationSec"] = seconds }
        if let thumb = MediaBridge.thumbnail(asset) { meta["thumb"] = thumb }
        send(meta)
        if isCancelled(id) {
            try? FileManager.default.removeItem(at: source)
            done()
            return
        }
        exportSmaller(id: id, asset: asset, source: source) { [weak self] smaller in
            guard let self = self else { return }
            self.deliver(id: id, file: smaller ?? source) {
                try? FileManager.default.removeItem(at: source)
                if let smaller = smaller { try? FileManager.default.removeItem(at: smaller) }
                done()
            }
        }
    }

    private static func thumbnail(_ asset: AVAsset) -> String? {
        let generator = AVAssetImageGenerator(asset: asset)
        generator.appliesPreferredTrackTransform = true
        generator.maximumSize = CGSize(width: 360, height: 360)
        guard let image = try? generator.copyCGImage(at: CMTime(seconds: 0.1, preferredTimescale: 600), actualTime: nil),
              let data = UIImage(cgImage: image).jpegData(compressionQuality: 0.7)
        else { return nil }
        return "data:image/jpeg;base64," + data.base64EncodedString()
    }

    // Shrinks the clip on the phone's video hardware (what Trainerize's
    // "Preparing video for sending" does). Hands back nil — send the clip as
    // it is — if that fails or wouldn't make it smaller.
    private func exportSmaller(id: String, asset: AVAsset, source: URL, done: @escaping (URL?) -> Void) {
        guard let session = AVAssetExportSession(asset: asset, presetName: AVAssetExportPreset960x540) else {
            done(nil)
            return
        }
        let useMp4 = session.supportedFileTypes.contains(.mp4)
        let out = FileManager.default.temporaryDirectory.appendingPathComponent("apex-send-\(id).\(useMp4 ? "mp4" : "mov")")
        try? FileManager.default.removeItem(at: out)
        session.outputURL = out
        session.outputFileType = useMp4 ? .mp4 : .mov
        // The index at the front: plays before it has fully downloaded.
        session.shouldOptimizeForNetworkUse = true
        DispatchQueue.main.async {
            self.export = session
            self.exportId = id
            if self.isCancelled(id) { session.cancelExport() }
        }
        let timer = DispatchSource.makeTimerSource(queue: work)
        timer.schedule(deadline: .now() + 0.25, repeating: 0.25)
        timer.setEventHandler { [weak self, weak session] in
            guard let self = self, let session = session else { return }
            self.send(["type": "progress", "id": id, "fraction": Double(session.progress)])
        }
        timer.resume()
        session.exportAsynchronously { [weak self] in
            timer.cancel()
            guard let self = self else { return }
            DispatchQueue.main.async {
                if self.exportId == id {
                    self.export = nil
                    self.exportId = nil
                }
            }
            self.work.async {
                var keep = false
                if session.status == .completed, let outSize = MediaBridge.size(of: out), outSize > 0 {
                    keep = true
                    if let sourceSize = MediaBridge.size(of: source), outSize >= sourceSize { keep = false }
                }
                if keep {
                    done(out)
                } else {
                    try? FileManager.default.removeItem(at: out)
                    done(nil)
                }
            }
        }
    }

    // MARK: Handing the file to the page

    private func deliver(id: String, file: URL, done: @escaping () -> Void) {
        if isCancelled(id) {
            done()
            return
        }
        guard let handle = try? FileHandle(forReadingFrom: file), let total = MediaBridge.size(of: file), total > 0 else {
            fail(id, "That video couldn't be prepared — please try again.")
            done()
            return
        }
        let chunk = Int64(MediaBridge.chunkBytes)
        let count = Int((total + chunk - 1) / chunk)
        let ext = file.pathExtension.lowercased()
        let mime = ext == "mp4" ? "video/mp4" : (ext == "m4v" ? "video/x-m4v" : "video/quicktime")
        let name = "video-\(id).\(ext.isEmpty ? "mov" : ext)"
        sendChunk(handle: handle, id: id, index: 0, count: count, name: name, mime: mime, total: total) {
            handle.closeFile()
            done()
        }
    }

    private func sendChunk(handle: FileHandle, id: String, index: Int, count: Int, name: String, mime: String, total: Int64, done: @escaping () -> Void) {
        work.async { [weak self] in
            guard let self = self, !self.isCancelled(id) else {
                done()
                return
            }
            let data = handle.readData(ofLength: MediaBridge.chunkBytes).base64EncodedString()
            DispatchQueue.main.async {
                guard let wv = self.webView else {
                    done()
                    return
                }
                let args: [String: Any] = [
                    "id": id, "index": index, "count": count, "data": data,
                    "name": name, "type": mime, "size": NSNumber(value: total),
                ]
                wv.callAsyncJavaScript(
                    "return window.__apexNativeMedia ? window.__apexNativeMedia.chunk(id, index, count, data, name, type, size) : false",
                    arguments: args, in: nil, in: .page
                ) { result in
                    var accepted = false
                    if case .success(let value) = result {
                        accepted = (value as? Bool) ?? ((value as? NSNumber)?.boolValue ?? false)
                    }
                    // Not taken (cancelled, or a new page): stop here.
                    if accepted && index + 1 < count {
                        self.sendChunk(handle: handle, id: id, index: index + 1, count: count, name: name, mime: mime, total: total, done: done)
                    } else {
                        done()
                    }
                }
            }
        }
    }

    // MARK: Helpers

    private func send(_ event: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: event),
              let json = String(data: data, encoding: .utf8)
        else { return }
        DispatchQueue.main.async { [weak self] in
            self?.webView?.evaluateJavaScript("window.__apexNativeMedia && window.__apexNativeMedia.event(\(json));true", completionHandler: nil)
        }
    }

    private func fail(_ id: String, _ message: String) {
        send(["type": "failed", "id": id, "message": message])
    }

    private func isCancelled(_ id: String) -> Bool {
        lock.lock()
        defer { lock.unlock() }
        return cancelledIds.contains(id)
    }

    private func markCancelled(_ id: String) {
        lock.lock()
        cancelledIds.insert(id)
        lock.unlock()
    }

    private static func size(of url: URL) -> Int64? {
        guard let attrs = try? FileManager.default.attributesOfItem(atPath: url.path),
              let n = attrs[.size] as? NSNumber
        else { return nil }
        return n.int64Value
    }

    // Copies left behind by a closed app are removed on the next pick.
    private func sweepOldFiles() {
        guard !sweptTemp else { return }
        sweptTemp = true
        work.async {
            let dir = FileManager.default.temporaryDirectory
            let names = (try? FileManager.default.contentsOfDirectory(atPath: dir.path)) ?? []
            for name in names where name.hasPrefix("apex-pick-") || name.hasPrefix("apex-send-") {
                try? FileManager.default.removeItem(at: dir.appendingPathComponent(name))
            }
        }
    }
}
