// The loading screen's race clip (public/video): crops, scales and squeezes a
// screen recording with the Mac's own encoder (there's no ffmpeg here).
// Keeps every 2nd frame (60 -> 30 fps; FPS=60 keeps all), drops the sound,
// index at the front so it starts playing before it has all downloaded.
// DataRateLimits is what holds the size: without it the encoder took 900 kbps
// as a suggestion and wrote 1.5 Mbps. PEAK=2 lets a busy second (an explosion)
// spend twice the average; a flat cap turned the flips into blocks.
//
//   swiftc -O scripts/squeeze-video.swift -o /tmp/squeeze
//   [CODEC=hevc] [PEAK=2] [FPS=60] squeeze <in> <out> <cropX> <cropY> <cropW> <cropH> <outW> <outH> <kbps> [startS] [endS]
//
// What made the files in public/video, from GameVideo/intro2.mp4 (3680x2220,
// 60 fps), all PEAK=2, 0 to 17.9 s (at 18.0 s the camera swings into a wall):
//   intro2-wide.mp4        55 0 3570 2220  1280 796 2500   5.6 MB
//   intro2-wide.hevc.mp4   (CODEC=hevc)     1280 796 1400   3.2 MB
//   intro2-tall.mp4      1216 0 1248 2220   540 960 1500   3.4 MB
//   intro2-tall.hevc.mp4   (CODEC=hevc)      540 960 1000   2.3 MB
// The tall cut is the middle 9:16, where the auto is. 55 px come off each
// side of the wide cut because the mouse pointer sat at the edge.
// The first try (960x598 and 432x768, 1.4/0.6 Mbps flat) looked cheap: too
// few pixels for a phone at 3x, and blocks in every explosion.
import AVFoundation
import CoreImage
import Foundation

let a = CommandLine.arguments
let inURL = URL(fileURLWithPath: a[1]), outURL = URL(fileURLWithPath: a[2])
let cx = Double(a[3])!, cy = Double(a[4])!, cw = Double(a[5])!, ch = Double(a[6])!
let ow = Int(a[7])!, oh = Int(a[8])!, kbps = Int(a[9])!
let startS = a.count > 10 ? Double(a[10])! : 0, endS = a.count > 11 ? Double(a[11])! : 1e9
try? FileManager.default.removeItem(at: outURL)

let asset = AVURLAsset(url: inURL)
let sem = DispatchSemaphore(value: 0)
var track: AVAssetTrack!
Task { track = try! await asset.loadTracks(withMediaType: .video).first!; sem.signal() }
sem.wait()
let srcH = Double(track.naturalSize.height)

let reader = try! AVAssetReader(asset: asset)
reader.timeRange = CMTimeRange(start: CMTime(seconds: startS, preferredTimescale: 600),
                               end: CMTime(seconds: min(endS, 1e6), preferredTimescale: 600))
let rout = AVAssetReaderTrackOutput(track: track, outputSettings: [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA])
rout.alwaysCopiesSampleData = false
reader.add(rout)

let writer = try! AVAssetWriter(outputURL: outURL, fileType: .mp4)
writer.shouldOptimizeForNetworkUse = true
// CODEC=hevc for the HEVC copy ('hvc1', which Safari needs); PEAK lets a busy
// second (an explosion) spend that many times the average; FPS=60 keeps every frame.
let env = ProcessInfo.processInfo.environment
let hevc = env["CODEC"] == "hevc"
let peak = Double(env["PEAK"] ?? "1")!
let every = env["FPS"] == "60" ? 1 : 2
var props: [String: Any] = [AVVideoAverageBitRateKey: kbps * 1000,
                            AVVideoMaxKeyFrameIntervalKey: 60 / every,
                            AVVideoExpectedSourceFrameRateKey: 60 / every,
                            AVVideoAllowFrameReorderingKey: true,
                            "DataRateLimits": [Int(Double(kbps * 1000 / 8) * peak), 1] as [Int]]
if !hevc { props[AVVideoProfileLevelKey] = AVVideoProfileLevelH264HighAutoLevel }
let win = AVAssetWriterInput(mediaType: .video, outputSettings: [
  AVVideoCodecKey: hevc ? AVVideoCodecType.hevc : AVVideoCodecType.h264, AVVideoWidthKey: ow, AVVideoHeightKey: oh,
  AVVideoColorPropertiesKey: [AVVideoColorPrimariesKey: AVVideoColorPrimaries_ITU_R_709_2,
                              AVVideoTransferFunctionKey: AVVideoTransferFunction_ITU_R_709_2,
                              AVVideoYCbCrMatrixKey: AVVideoYCbCrMatrix_ITU_R_709_2],
  AVVideoCompressionPropertiesKey: props])
win.expectsMediaDataInRealTime = false
let ad = AVAssetWriterInputPixelBufferAdaptor(assetWriterInput: win, sourcePixelBufferAttributes: [
  kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_32BGRA,
  kCVPixelBufferWidthKey as String: ow, kCVPixelBufferHeightKey as String: oh])
writer.add(win)
reader.startReading(); writer.startWriting(); writer.startSession(atSourceTime: .zero)

let ctx = CIContext(options: [.workingColorSpace: CGColorSpace(name: CGColorSpace.sRGB)!])
let sx = Double(ow) / cw, sy = Double(oh) / ch
var i = 0, kept = 0
let t0 = CMTime(seconds: startS, preferredTimescale: 600)
while let sb = rout.copyNextSampleBuffer() {
  defer { i += 1 }
  if i % every != 0 { continue }
  guard let pb = CMSampleBufferGetImageBuffer(sb) else { continue }
  let pts = CMTimeSubtract(CMSampleBufferGetPresentationTimeStamp(sb), t0)
  // CoreImage is bottom-left origin: flip the crop's y.
  let img = CIImage(cvPixelBuffer: pb)
    .cropped(to: CGRect(x: cx, y: srcH - cy - ch, width: cw, height: ch))
    .transformed(by: CGAffineTransform(translationX: -cx, y: -(srcH - cy - ch)))
    .applyingFilter("CILanczosScaleTransform", parameters: [kCIInputScaleKey: sy, kCIInputAspectRatioKey: sx / sy])
  while !win.isReadyForMoreMediaData { usleep(2000) }
  var out: CVPixelBuffer?
  CVPixelBufferPoolCreatePixelBuffer(nil, ad.pixelBufferPool!, &out)
  ctx.render(img, to: out!, bounds: CGRect(x: 0, y: 0, width: ow, height: oh), colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)
  ad.append(out!, withPresentationTime: pts)
  kept += 1
}
win.markAsFinished()
writer.finishWriting { sem.signal() }
sem.wait()
if writer.status != .completed { print("FAILED", writer.error as Any); exit(1) }
let sz = (try! FileManager.default.attributesOfItem(atPath: outURL.path)[.size] as! NSNumber).intValue
print(String(format: "%@  %dx%d  %d frames  %.2f MB", outURL.lastPathComponent, ow, oh, kept, Double(sz) / 1e6))
