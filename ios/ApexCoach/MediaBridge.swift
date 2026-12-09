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
    // #368: upload WHILE shrinking (Instagram-style). The page sends the
    // Firebase resumable start for each picked clip ("stream"); the clip is
    // written as fragmented MP4 (index first, so it still plays at once) and
    // every finished piece goes up while the rest is still being encoded.
    private var streamParams = [String: [String: Any]]()
    private var streamers = [String: StreamUploader]()
    private var preparing = 0
    private var pageUploads = 0
    // #370: a fresh page (the app replaced a white one) picks every clip up
    // again. Clips still being prepared, and the last word on each finished
    // one ("ready" / "streamed" / "failed"), are kept here and replayed when
    // the new page asks ("resync") — events sent while no page listened
    // were lost, and the video sat on "Preparing" or vanished.
    private var activeIds = Set<String>()
    private var outcomes = [String: [String: Any]]()

    // #369: a chat video is being prepared, uploaded or waiting to be sent.
    // While it is, the app never replaces the page (a new web view throws the
    // page's upload away — the video vanished from the thread): it only wakes
    // WebKit.
    var busy: Bool {
        lock.lock()
        defer { lock.unlock() }
        return preparing > 0 || pageUploads > 0 || !uploads.isEmpty || !streamers.isEmpty || !readyFiles.isEmpty
    }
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
            lock.lock()
            let streamer = streamers.removeValue(forKey: id)
            lock.unlock()
            streamer?.abort()
            release(id)
            lock.lock()
            outcomes.removeValue(forKey: id)
            lock.unlock()
        } else if action == "upload" {
            startUpload(body)
        } else if action == "stopUpload", let uploadId = body["uploadId"] as? String {
            stopUpload(uploadId: uploadId)
        } else if action == "release", let id = body["id"] as? String {
            release(id)
        } else if action == "pageUploads" {
            lock.lock()
            pageUploads = max(0, (body["active"] as? NSNumber)?.intValue ?? 0)
            lock.unlock()
        } else if action == "resync" {
            resync()
        } else if action == "stream", let id = body["id"] as? String {
            lock.lock()
            streamParams[id] = body
            lock.unlock()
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
        lock.lock()
        preparing += ids.count
        ids.forEach { activeIds.insert($0) }
        lock.unlock()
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
            guard let self = self else { return }
            self.lock.lock()
            self.preparing = max(0, self.preparing - 1)
            self.lock.unlock()
            DispatchQueue.main.async { self.process(items, at: index + 1) }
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
                let file = smaller ?? source
                self.lock.lock()
                let streamer = self.streamers.removeValue(forKey: id)
                self.lock.unlock()
                // #368: the clip went up while it was being shrunk: finish it.
                if let streamer = streamer, smaller != nil, let total = MediaBridge.size(of: file) {
                    streamer.finish(total: total) { body in
                        if let body = body {
                            self.settle([
                                "type": "streamed", "id": id, "name": "video-\(id).mp4", "mime": "video/mp4",
                                "size": NSNumber(value: total), "path": streamer.path, "body": body,
                            ], file: file)
                        } else {
                            self.announceReady(id: id, file: file) // the normal upload instead
                        }
                        done()
                    }
                    return
                }
                streamer?.abort()
                self.announceReady(id: id, file: file)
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
        lock.lock()
        let params = streamParams.removeValue(forKey: id)
        lock.unlock()
        var sink: SegmentSink?
        do {
            reader = try AVAssetReader(asset: asset)
            if let params = params, let streamer = StreamUploader(id: id, file: out, params: params),
               let fileSink = SegmentSink(file: out, durationSeconds: CMTimeGetSeconds(asset.duration), uploader: streamer) {
                // #368: fragmented MP4, delivered piece by piece as it's encoded.
                writer = AVAssetWriter(contentType: UTType.mpeg4Movie)
                writer.outputFileTypeProfile = .mpeg4AppleHLS
                writer.preferredOutputSegmentInterval = CMTime(seconds: 2, preferredTimescale: 600)
                writer.initialSegmentStartTime = .zero
                writer.delegate = fileSink
                sink = fileSink
                lock.lock()
                streamers[id] = streamer
                lock.unlock()
                streamer.begin()
            } else {
                writer = try AVAssetWriter(outputURL: out, fileType: .mp4)
                writer.shouldOptimizeForNetworkUse = true
            }
        } catch {
            done(nil)
            return
        }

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

        // #368: fragmented writing must keep the sound; if this phone can't
        // add it that way, the clip is shrunk the normal way instead.
        if sink != nil, !asset.tracks(withMediaType: .audio).isEmpty, audioInput == nil {
            sink?.close()
            lock.lock()
            let streamer = streamers.removeValue(forKey: id)
            lock.unlock()
            streamer?.abort()
            try? FileManager.default.removeItem(at: out)
            transcode(id: id, asset: asset, source: source, done: done)
            return
        }

        guard reader.startReading(), writer.startWriting() else {
            reader.cancelReading()
            writer.cancelWriting()
            sink?.close()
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
                sink?.close()
                try? FileManager.default.removeItem(at: out)
                done(nil)
                return
            }
            writer.finishWriting {
                sink?.close()
                var keep = writer.status == .completed && !(sink?.failed ?? false)
                // Streamed pieces are already on their way: keep it whatever its size.
                if keep, sink == nil, let outSize = MediaBridge.size(of: out), let sourceSize = MediaBridge.size(of: source), outSize >= sourceSize {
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
        settle(["type": "ready", "id": id, "name": name, "mime": mime, "size": NSNumber(value: total)], file: file)
    }

    private func release(_ id: String) {
        lock.lock()
        let file = readyFiles.removeValue(forKey: id)
        outcomes.removeValue(forKey: id)
        activeIds.remove(id)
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
        settle(["type": "failed", "id": id, "message": message], file: nil)
    }

    // #370: the clip's last word, kept for a fresh page, then sent.
    private func settle(_ event: [String: Any], file: URL?) {
        guard let id = event["id"] as? String else { return }
        lock.lock()
        if let file = file { readyFiles[id] = file }
        outcomes[id] = event
        lock.unlock()
        send(event)
    }

    // #370: a new page asks what the phone still has: every clip it knows
    // ("known": the page fails any of its own the phone has lost), then each
    // finished clip's last word again. Upload requests made by the old page
    // are stopped — the new page carries each upload on from what the
    // server has (it asks first), never two at once into one session.
    private func resync() {
        lock.lock()
        let known = Array(activeIds.union(readyFiles.keys).union(outcomes.keys))
        let replay = Array(outcomes.values)
        // Only the old page's requests: the new page's come after this message.
        let oldTasks = Set(uploads.keys)
        lock.unlock()
        if !oldTasks.isEmpty {
            session.getAllTasks { tasks in
                for t in tasks where oldTasks.contains(t.taskIdentifier) { t.cancel() }
            }
        }
        send(["type": "known", "ids": known])
        replay.forEach { send($0) }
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
// #368: receives the fragmented MP4 as AVAssetWriter makes it: appends each
// piece to the file and tells the uploader how much there is. The first
// piece (the index) gets the clip's length written in (a `mehd` box and the
// movie header's duration), so players show the right length and can seek.
private final class SegmentSink: NSObject, AVAssetWriterDelegate {
    private let handle: FileHandle
    private let durationSeconds: Double
    private let uploader: StreamUploader
    private var total: Int64 = 0
    private(set) var failed = false
    private let lock = NSLock()

    init?(file: URL, durationSeconds: Double, uploader: StreamUploader) {
        FileManager.default.createFile(atPath: file.path, contents: nil)
        guard let h = try? FileHandle(forWritingTo: file) else { return nil }
        handle = h
        self.durationSeconds = durationSeconds
        self.uploader = uploader
    }

    func assetWriter(_ writer: AVAssetWriter, didOutputSegmentData segmentData: Data, segmentType: AVAssetSegmentType, segmentReport: AVAssetSegmentReport?) {
        lock.lock()
        defer { lock.unlock() }
        guard !failed else { return }
        var data = segmentData
        if segmentType == .initialization {
            data = SegmentSink.withDuration(segmentData, seconds: durationSeconds)
        }
        handle.write(data)
        total += Int64(data.count)
        uploader.appended(total: total)
    }

    func close() {
        lock.lock()
        handle.closeFile()
        lock.unlock()
    }

    // MARK: MP4 boxes

    private static func u32(_ d: [UInt8], _ o: Int) -> UInt32 {
        return UInt32(d[o]) << 24 | UInt32(d[o + 1]) << 16 | UInt32(d[o + 2]) << 8 | UInt32(d[o + 3])
    }

    private static func put32(_ d: inout [UInt8], _ o: Int, _ v: UInt32) {
        d[o] = UInt8(v >> 24 & 0xff); d[o + 1] = UInt8(v >> 16 & 0xff); d[o + 2] = UInt8(v >> 8 & 0xff); d[o + 3] = UInt8(v & 0xff)
    }

    private static func type(_ d: [UInt8], _ o: Int) -> String {
        return String(bytes: d[(o + 4)..<(o + 8)], encoding: .ascii) ?? ""
    }

    // Children of the box at `start` (header 8 bytes): [(type, offset, size)].
    private static func children(_ d: [UInt8], from: Int, to: Int) -> [(String, Int, Int)] {
        var out = [(String, Int, Int)]()
        var o = from
        while o + 8 <= to {
            let size = Int(u32(d, o))
            guard size >= 8, o + size <= to else { break }
            out.append((type(d, o), o, size))
            o += size
        }
        return out
    }

    static func withDuration(_ data: Data, seconds: Double) -> Data {
        guard seconds.isFinite, seconds > 0 else { return data }
        var d = [UInt8](data)
        guard let moov = children(d, from: 0, to: d.count).first(where: { $0.0 == "moov" }) else { return data }
        let kids = children(d, from: moov.1 + 8, to: moov.1 + moov.2)
        guard let mvhd = kids.first(where: { $0.0 == "mvhd" }), let mvex = kids.first(where: { $0.0 == "mvex" }),
              !children(d, from: mvex.1 + 8, to: mvex.1 + mvex.2).contains(where: { $0.0 == "mehd" })
        else { return data }
        let version = d[mvhd.1 + 8]
        let timescaleAt = mvhd.1 + (version == 1 ? 28 : 20)
        guard timescaleAt + 12 <= mvhd.1 + mvhd.2 else { return data }
        let timescale = Double(u32(d, timescaleAt))
        guard timescale > 0 else { return data }
        let units = UInt64((seconds * timescale).rounded())
        if version == 1 {
            put32(&d, timescaleAt + 4, UInt32(units >> 32))
            put32(&d, timescaleAt + 8, UInt32(units & 0xffff_ffff))
        } else if units <= UInt64(UInt32.max) {
            put32(&d, timescaleAt + 4, UInt32(units))
        }
        // mehd, version 1: size 20, "mehd", version/flags, 64-bit duration.
        var mehd = [UInt8](repeating: 0, count: 20)
        put32(&mehd, 0, 20)
        mehd[4] = 0x6d; mehd[5] = 0x65; mehd[6] = 0x68; mehd[7] = 0x64
        mehd[8] = 1
        put32(&mehd, 12, UInt32(units >> 32))
        put32(&mehd, 16, UInt32(units & 0xffff_ffff))
        d.insert(contentsOf: mehd, at: mvex.1 + 8)
        put32(&d, mvex.1, UInt32(mvex.2 + 20))
        put32(&d, moov.1, UInt32(moov.2 + 20))
        return Data(d)
    }
}

// #368: one Firebase Storage resumable upload fed while the clip is still
// being encoded — the same protocol and headers the page uses (#354): start
// (no total length yet), "upload" pieces of whole 256 KB units at the
// server's offset, then "upload, finalize" with the rest. A failed request is
// retried after asking the server what it has ("query"); anything it can't
// recover → nil, and the clip goes up the normal way once it's ready.
final class StreamUploader {
    static let unit: Int64 = 256 * 1024
    static let piece: Int64 = 2 * 1024 * 1024
    static let maxPiece: Int64 = 8 * 1024 * 1024

    let id: String
    let file: URL
    let path: String
    private let startURL: URL
    private let headers: [String: String]
    private let metadata: Data
    private let q = DispatchQueue(label: "apex.media.stream")
    private let session = URLSession(configuration: .default)
    private var uploadURL: URL?
    private var written: Int64 = 0
    private var sent: Int64 = 0
    private var inFlight = false
    private var failed = false
    private var finalTotal: Int64?
    private var completion: ((String?) -> Void)?

    init?(id: String, file: URL, params: [String: Any]) {
        guard let start = (params["startUrl"] as? String).flatMap(URL.init(string:)),
              let path = params["path"] as? String,
              let body = (params["metadata"] as? String)?.data(using: .utf8)
        else { return nil }
        var h = [String: String]()
        for (k, v) in (params["headers"] as? [String: Any]) ?? [:] { h[k] = "\(v)" }
        self.id = id
        self.file = file
        self.path = path
        startURL = start
        headers = h
        metadata = body
    }

    func begin() {
        var request = URLRequest(url: startURL)
        request.httpMethod = "POST"
        headers.forEach { request.setValue($0.value, forHTTPHeaderField: $0.key) }
        request.setValue("resumable", forHTTPHeaderField: "X-Goog-Upload-Protocol")
        request.setValue("start", forHTTPHeaderField: "X-Goog-Upload-Command")
        request.setValue("video/mp4", forHTTPHeaderField: "X-Goog-Upload-Header-Content-Type")
        request.setValue("application/json; charset=utf-8", forHTTPHeaderField: "Content-Type")
        request.httpBody = metadata
        session.dataTask(with: request) { [weak self] _, response, _ in
            guard let self = self else { return }
            self.q.async {
                let http = response as? HTTPURLResponse
                if let http = http, http.statusCode == 200 || http.statusCode == 201,
                   let url = http.value(forHTTPHeaderField: "X-Goog-Upload-URL").flatMap(URL.init(string:)) {
                    self.uploadURL = url
                    self.pump()
                } else {
                    self.fail()
                }
            }
        }.resume()
    }

    func appended(total: Int64) {
        q.async {
            self.written = total
            self.pump()
        }
    }

    func finish(total: Int64, completion: @escaping (String?) -> Void) {
        q.async {
            self.written = total
            self.finalTotal = total
            self.completion = completion
            if self.failed {
                self.complete(nil)
            } else {
                self.pump()
            }
        }
    }

    func abort() {
        q.async {
            self.failed = true
            self.complete(nil)
            if let url = self.uploadURL {
                var request = URLRequest(url: url)
                request.httpMethod = "POST"
                self.headers.forEach { request.setValue($0.value, forHTTPHeaderField: $0.key) }
                request.setValue("cancel", forHTTPHeaderField: "X-Goog-Upload-Command")
                self.session.dataTask(with: request).resume()
            }
        }
    }

    private func fail() {
        failed = true
        complete(nil)
    }

    private func complete(_ body: String?) {
        guard let done = completion else { return }
        completion = nil
        done(body)
    }

    private func pump() {
        guard !failed, !inFlight, let url = uploadURL else { return }
        if let total = finalTotal {
            send(url: url, offset: sent, length: total - sent, finalize: true, attempt: 0)
            return
        }
        let ready = (written - sent) / StreamUploader.unit * StreamUploader.unit
        guard ready >= StreamUploader.piece else { return }
        send(url: url, offset: sent, length: min(ready, StreamUploader.maxPiece), finalize: false, attempt: 0)
    }

    private func read(_ offset: Int64, _ length: Int64) -> Data? {
        guard length > 0 else { return Data() }
        guard let h = try? FileHandle(forReadingFrom: file) else { return nil }
        defer { h.closeFile() }
        h.seek(toFileOffset: UInt64(offset))
        let data = h.readData(ofLength: Int(length))
        return data.count == Int(length) ? data : nil
    }

    private func send(url: URL, offset: Int64, length: Int64, finalize: Bool, attempt: Int) {
        guard let data = read(offset, length) else { return fail() }
        inFlight = true
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        headers.forEach { request.setValue($0.value, forHTTPHeaderField: $0.key) }
        request.setValue(finalize ? (length > 0 ? "upload, finalize" : "finalize") : "upload", forHTTPHeaderField: "X-Goog-Upload-Command")
        request.setValue(String(offset), forHTTPHeaderField: "X-Goog-Upload-Offset")
        session.uploadTask(with: request, from: data) { [weak self] body, response, error in
            guard let self = self else { return }
            self.q.async {
                self.inFlight = false
                guard !self.failed else { return }
                let http = response as? HTTPURLResponse
                let status = http?.statusCode ?? 0
                let state = http?.value(forHTTPHeaderField: "X-Goog-Upload-Status") ?? ""
                if error == nil, status == 200 || status == 201 {
                    if finalize || state == "final" {
                        self.complete(String(data: body ?? Data(), encoding: .utf8) ?? "")
                        return
                    }
                    self.sent = offset + length
                    self.pump()
                    return
                }
                // 4xx other than timeouts / rate limits can't succeed by retrying.
                let retryable = error != nil || status == 0 || status == 408 || status == 429 || status >= 500
                guard retryable, attempt < 5 else { return self.fail() }
                // Held "in flight" through the wait, so no second request starts.
                self.inFlight = true
                self.q.asyncAfter(deadline: .now() + pow(2, Double(attempt))) {
                    self.query(url: url) { received in
                        self.inFlight = false
                        guard !self.failed else { return }
                        guard let received = received else { return self.fail() }
                        self.sent = received
                        if let total = self.finalTotal {
                            self.send(url: url, offset: received, length: total - received, finalize: true, attempt: attempt + 1)
                        } else {
                            let ready = (self.written - received) / StreamUploader.unit * StreamUploader.unit
                            if ready >= StreamUploader.unit {
                                self.send(url: url, offset: received, length: min(ready, StreamUploader.maxPiece), finalize: false, attempt: attempt + 1)
                            } else {
                                self.pump()
                            }
                        }
                    }
                }
            }
        }.resume()
    }

    private func query(url: URL, _ done: @escaping (Int64?) -> Void) {
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        headers.forEach { request.setValue($0.value, forHTTPHeaderField: $0.key) }
        request.setValue("query", forHTTPHeaderField: "X-Goog-Upload-Command")
        session.dataTask(with: request) { [weak self] _, response, _ in
            self?.q.async {
                let http = response as? HTTPURLResponse
                let received = http?.value(forHTTPHeaderField: "X-Goog-Upload-Size-Received").flatMap { Int64($0) }
                done(http?.statusCode == 200 ? received : nil)
            }
        }.resume()
    }
}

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
