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
//               (#363) { type: "ready", id, name, mime, size } — the file stays here;
//               { action: "upload", id, uploadId, url, headers, offset } uploads it from
//               the file → "uploadProgress" / "uploaded" / "uploadFailed"; "release" deletes it.
final class MediaBridge: NSObject, PHPickerViewControllerDelegate, URLSessionDataDelegate {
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

    // #363: the prepared file stays HERE and is uploaded from here
    // (URLSession, straight from the file): the page never holds the clip.
    // Handing it to the page in pieces (#360) put the whole video in the web
    // page's memory and iOS killed the page — the white screen.
    private var readyFiles = [String: URL]()          // native id → prepared file
    private var uploads = [Int: UploadState]()        // task id → upload
    private lazy var session: URLSession = {
        let config = URLSessionConfiguration.default
        config.timeoutIntervalForRequest = 120
        config.timeoutIntervalForResource = 60 * 60 * 4
        config.waitsForConnectivity = false
        return URLSession(configuration: config, delegate: self, delegateQueue: nil)
    }()

    func handle(_ body: [String: Any]) {
        let action = (body["action"] as? String) ?? ""
        if action == "pickVideos" {
            let requestId = (body["requestId"] as? String) ?? UUID().uuidString
            let asked = (body["limit"] as? NSNumber)?.intValue ?? 1
            presentPicker(requestId: requestId, limit: max(1, min(MediaBridge.maxItems, asked)))
        } else if action == "cancel", let id = body["id"] as? String {
            markCancelled(id)
            if exportId == id { export?.cancelExport() }
            stopUploads(nativeId: id)
            release(id)
        } else if action == "upload" {
            startUpload(body)
        } else if action == "stopUpload", let uploadId = body["uploadId"] as? String {
            stopUpload(uploadId: uploadId)
        } else if action == "release", let id = body["id"] as? String {
            release(id)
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
        // #362: 720p H.264 at a set bitrate first (a 145 MB clip went out
        // almost whole with the preset alone); the preset, then the clip as
        // it is, only if that fails.
        transcode(id: id, asset: asset, source: source) { [weak self] compact in
            guard let self = self else { return }
            let send: (URL?) -> Void = { smaller in
                // The file that goes is kept until the page releases it.
                if smaller != nil { try? FileManager.default.removeItem(at: source) }
                self.announceReady(id: id, file: smaller ?? source)
                done()
            }
            if let compact = compact {
                send(compact)
            } else if self.isCancelled(id) {
                send(nil)
            } else {
                self.exportSmaller(id: id, asset: asset, source: source, done: send)
            }
        }
    }

    static let targetLongSide: CGFloat = 1280
    // #367 (owner: "as quick as WhatsApp and Instagram"): the bytes are the
    // upload time. WhatsApp-HD-like: 720p H.264 at 1.6 Mbps + 64 kbps AAC —
    // ~12 MB a minute (was ~19 MB at 2.5 Mbps / 96 kbps), sharp on a phone.
    static let videoBitrate = 1_600_000
    static let audioBitrate = 64_000

    private static func even(_ v: CGFloat) -> Int {
        return max(2, Int((v / 2).rounded()) * 2)
    }

    // Reads the clip and writes it again at 720p (long side), H.264 2.5 Mbps,
    // AAC stereo 96 kbps, index at the front — on the phone's video hardware.
    // Hands back nil if anything fails or the result isn't smaller.
    private func transcode(id: String, asset: AVAsset, source: URL, done: @escaping (URL?) -> Void) {
        guard let video = asset.tracks(withMediaType: .video).first else {
            done(nil)
            return
        }
        let out = FileManager.default.temporaryDirectory.appendingPathComponent("apex-send-\(id).mp4")
        try? FileManager.default.removeItem(at: out)
        let reader: AVAssetReader
        let writer: AVAssetWriter
        do {
            reader = try AVAssetReader(asset: asset)
            writer = try AVAssetWriter(outputURL: out, fileType: .mp4)
        } catch {
            done(nil)
            return
        }
        writer.shouldOptimizeForNetworkUse = true

        let natural = video.naturalSize
        let longSide = max(natural.width, natural.height)
        guard longSide > 0 else {
            done(nil)
            return
        }
        let scale = min(1, MediaBridge.targetLongSide / longSide)
        let width = MediaBridge.even(natural.width * scale)
        let height = MediaBridge.even(natural.height * scale)
        let fps = video.nominalFrameRate > 0 ? Int(video.nominalFrameRate.rounded()) : 30

        let videoOutput = AVAssetReaderTrackOutput(track: video, outputSettings: [
            kCVPixelBufferPixelFormatTypeKey as String: Int(kCVPixelFormatType_420YpCbCr8BiPlanarVideoRange),
        ])
        videoOutput.alwaysCopiesSampleData = false
        let compression: [String: Any] = [
            AVVideoAverageBitRateKey: MediaBridge.videoBitrate,
            AVVideoProfileLevelKey: AVVideoProfileLevelH264HighAutoLevel,
            AVVideoMaxKeyFrameIntervalKey: max(1, fps * 2),
        ]
        let videoInput = AVAssetWriterInput(mediaType: .video, outputSettings: [
            AVVideoCodecKey: AVVideoCodecType.h264,
            AVVideoWidthKey: width,
            AVVideoHeightKey: height,
            AVVideoScalingModeKey: AVVideoScalingModeResizeAspectFill,
            AVVideoCompressionPropertiesKey: compression,
        ])
        videoInput.expectsMediaDataInRealTime = false
        videoInput.transform = video.preferredTransform
        guard reader.canAdd(videoOutput), writer.canAdd(videoInput) else {
            done(nil)
            return
        }
        reader.add(videoOutput)
        writer.add(videoInput)

        var layout = AudioChannelLayout()
        layout.mChannelLayoutTag = kAudioChannelLayoutTag_Stereo
        let layoutData = Data(bytes: &layout, count: MemoryLayout<AudioChannelLayout>.size)
        var audioOutput: AVAssetReaderTrackOutput?
        var audioInput: AVAssetWriterInput?
        if let audio = asset.tracks(withMediaType: .audio).first {
            let readSettings: [String: Any] = [
                AVFormatIDKey: kAudioFormatLinearPCM,
                AVSampleRateKey: 44100,
                AVNumberOfChannelsKey: 2,
                AVChannelLayoutKey: layoutData,
                AVLinearPCMBitDepthKey: 16,
                AVLinearPCMIsFloatKey: false,
                AVLinearPCMIsBigEndianKey: false,
                AVLinearPCMIsNonInterleaved: false,
            ]
            let writeSettings: [String: Any] = [
                AVFormatIDKey: kAudioFormatMPEG4AAC,
                AVSampleRateKey: 44100,
                AVNumberOfChannelsKey: 2,
                AVChannelLayoutKey: layoutData,
                AVEncoderBitRateKey: MediaBridge.audioBitrate,
            ]
            let o = AVAssetReaderTrackOutput(track: audio, outputSettings: readSettings)
            let i = AVAssetWriterInput(mediaType: .audio, outputSettings: writeSettings)
            i.expectsMediaDataInRealTime = false
            if reader.canAdd(o) && writer.canAdd(i) {
                reader.add(o)
                writer.add(i)
                audioOutput = o
                audioInput = i
            }
        }

        guard reader.startReading(), writer.startWriting() else {
            reader.cancelReading()
            writer.cancelWriting()
            try? FileManager.default.removeItem(at: out)
            done(nil)
            return
        }
        writer.startSession(atSourceTime: .zero)

        let seconds = CMTimeGetSeconds(asset.duration)
        let group = DispatchGroup()
        let progress = PumpState()
        let pump: (AVAssetWriterInput, AVAssetReaderOutput, Bool) -> Void = { [weak self] input, output, isVideo in
            group.enter()
            let state = PumpState()
            let queue = DispatchQueue(label: isVideo ? "apex.media.video" : "apex.media.audio")
            input.requestMediaDataWhenReady(on: queue) {
                guard !state.finished else { return }
                while input.isReadyForMoreMediaData {
                    let stop = (self?.isCancelled(id) ?? true) || reader.status != .reading || writer.status != .writing
                    let buffer = stop ? nil : output.copyNextSampleBuffer()
                    guard let sample = buffer, input.append(sample) else {
                        state.finished = true
                        input.markAsFinished()
                        group.leave()
                        return
                    }
                    if isVideo, seconds > 0, Date().timeIntervalSince(progress.lastProgress) > 0.25 {
                        progress.lastProgress = Date()
                        let at = CMTimeGetSeconds(CMSampleBufferGetPresentationTimeStamp(sample))
                        self?.send(["type": "progress", "id": id, "fraction": max(0, min(1, at / seconds))])
                    }
                }
            }
        }
        pump(videoInput, videoOutput, true)
        if let i = audioInput, let o = audioOutput { pump(i, o, false) }

        group.notify(queue: work) { [weak self] in
            let cancelled = self?.isCancelled(id) ?? true
            if cancelled || reader.status == .failed || writer.status == .failed {
                reader.cancelReading()
                writer.cancelWriting()
                try? FileManager.default.removeItem(at: out)
                done(nil)
                return
            }
            writer.finishWriting {
                var keep = writer.status == .completed
                if keep, let outSize = MediaBridge.size(of: out), let sourceSize = MediaBridge.size(of: source), outSize >= sourceSize {
                    keep = false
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

    // MARK: Handing the file to the page (#363: by name, never its bytes)

    private func announceReady(id: String, file: URL) {
        if isCancelled(id) {
            try? FileManager.default.removeItem(at: file)
            return
        }
        guard let total = MediaBridge.size(of: file), total > 0 else {
            try? FileManager.default.removeItem(at: file)
            fail(id, "That video couldn't be prepared — please try again.")
            return
        }
        let ext = file.pathExtension.lowercased()
        let mime = ext == "mp4" ? "video/mp4" : (ext == "m4v" ? "video/x-m4v" : "video/quicktime")
        let name = "video-\(id).\(ext.isEmpty ? "mov" : ext)"
        lock.lock()
        readyFiles[id] = file
        lock.unlock()
        send(["type": "ready", "id": id, "name": name, "mime": mime, "size": NSNumber(value: total)])
    }

    private func release(_ id: String) {
        lock.lock()
        let file = readyFiles.removeValue(forKey: id)
        lock.unlock()
        if let file = file {
            work.async { try? FileManager.default.removeItem(at: file) }
        }
    }

    // MARK: Uploading from the file (#363)

    // Page → { action: "upload", id, uploadId, url, headers, offset }: one
    // request of the Firebase Storage resumable protocol (the page started
    // the session and sends the headers) — the file from `offset` to the end.
    private func startUpload(_ body: [String: Any]) {
        guard let id = body["id"] as? String, let uploadId = body["uploadId"] as? String else { return }
        lock.lock()
        let file = readyFiles[id]
        lock.unlock()
        guard let file = file, let total = MediaBridge.size(of: file),
              let urlString = body["url"] as? String, let url = URL(string: urlString)
        else {
            send(["type": "uploadFailed", "uploadId": uploadId, "gone": true, "message": "That video is no longer on the phone — please choose it again."])
            return
        }
        let offset = max(0, min(total, (body["offset"] as? NSNumber)?.int64Value ?? 0))
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        for (k, v) in (body["headers"] as? [String: Any]) ?? [:] {
            request.setValue("\(v)", forHTTPHeaderField: k)
        }
        work.async { [weak self] in
            guard let self = self else { return }
            var from = file
            var temp: URL?
            if offset > 0 {
                // The rest of the file, copied in small pieces (never all in memory).
                let rest = FileManager.default.temporaryDirectory.appendingPathComponent("apex-send-\(uploadId).bin")
                guard MediaBridge.copyTail(of: file, from: offset, to: rest) else {
                    self.send(["type": "uploadFailed", "uploadId": uploadId, "message": "Couldn't read the video."])
                    return
                }
                from = rest
                temp = rest
            }
            let task = self.session.uploadTask(with: request, fromFile: from)
            self.lock.lock()
            self.uploads[task.taskIdentifier] = UploadState(uploadId: uploadId, nativeId: id, temp: temp)
            self.lock.unlock()
            task.resume()
        }
    }

    private func stopUpload(uploadId: String) {
        session.getAllTasks { [weak self] tasks in
            guard let self = self else { return }
            self.lock.lock()
            let ids = self.uploads.filter { $0.value.uploadId == uploadId }.map { $0.key }
            self.lock.unlock()
            for t in tasks where ids.contains(t.taskIdentifier) { t.cancel() }
        }
    }

    private func stopUploads(nativeId: String) {
        session.getAllTasks { [weak self] tasks in
            guard let self = self else { return }
            self.lock.lock()
            let ids = self.uploads.filter { $0.value.nativeId == nativeId }.map { $0.key }
            self.lock.unlock()
            for t in tasks where ids.contains(t.taskIdentifier) { t.cancel() }
        }
    }

    private static func copyTail(of file: URL, from offset: Int64, to dest: URL) -> Bool {
        try? FileManager.default.removeItem(at: dest)
        guard FileManager.default.createFile(atPath: dest.path, contents: nil),
              let input = try? FileHandle(forReadingFrom: file),
              let output = try? FileHandle(forWritingTo: dest)
        else { return false }
        defer {
            input.closeFile()
            output.closeFile()
        }
        input.seek(toFileOffset: UInt64(offset))
        while true {
            let ok: Bool = autoreleasepool {
                let data = input.readData(ofLength: 4 * 1024 * 1024)
                if data.isEmpty { return false }
                output.write(data)
                return true
            }
            if !ok { break }
        }
        return true
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didSendBodyData bytesSent: Int64, totalBytesSent: Int64, totalBytesExpectedToSend: Int64) {
        lock.lock()
        guard let state = uploads[task.taskIdentifier] else {
            lock.unlock()
            return
        }
        let now = Date()
        let due = now.timeIntervalSince(state.lastProgress) > 0.25 || totalBytesSent >= totalBytesExpectedToSend
        if due { state.lastProgress = now }
        lock.unlock()
        if due {
            send(["type": "uploadProgress", "uploadId": state.uploadId, "sent": NSNumber(value: totalBytesSent)])
        }
    }

    func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
        lock.lock()
        uploads[dataTask.taskIdentifier]?.body.append(data)
        lock.unlock()
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        lock.lock()
        let state = uploads.removeValue(forKey: task.taskIdentifier)
        lock.unlock()
        guard let state = state else { return }
        if let temp = state.temp { try? FileManager.default.removeItem(at: temp) }
        if let error = error {
            let cancelled = (error as NSError).code == NSURLErrorCancelled
            send(["type": "uploadFailed", "uploadId": state.uploadId, "aborted": cancelled, "message": error.localizedDescription])
            return
        }
        let http = task.response as? HTTPURLResponse
        let status = http?.statusCode ?? 0
        let uploadStatus = (http?.value(forHTTPHeaderField: "X-Goog-Upload-Status")) ?? ""
        let text = String(data: state.body, encoding: .utf8) ?? ""
        send(["type": "uploaded", "uploadId": state.uploadId, "status": status, "uploadStatus": uploadStatus, "body": text])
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
            self.lock.lock()
            let keep = Set(self.readyFiles.values.map { $0.lastPathComponent })
            self.lock.unlock()
            for name in names where (name.hasPrefix("apex-pick-") || name.hasPrefix("apex-send-")) && !keep.contains(name) {
                try? FileManager.default.removeItem(at: dir.appendingPathComponent(name))
            }
        }
    }
}

// Flags shared with the reader / writer queues (a class, so the closures
// share one copy).
private final class UploadState {
    let uploadId: String
    let nativeId: String
    let temp: URL?
    var body = Data()
    var lastProgress = Date.distantPast
    init(uploadId: String, nativeId: String, temp: URL?) {
        self.uploadId = uploadId
        self.nativeId = nativeId
        self.temp = temp
    }
}

private final class PumpState {
    var finished = false
    var lastProgress = Date.distantPast
}
