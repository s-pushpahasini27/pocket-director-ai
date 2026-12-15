# PocketDirector AI

Run `npm ci` and `npm run dev`. Open the local address in Chrome or Edge. Use HTTPS for non-loopback hosting. Build with `npm run build` and serve `dist` at the origin root. Run `npm test` with Chrome installed for a local integration test.

Choose **Continue as Guest** or sign in with a browser-local demo profile. Open **Projects** using the folder in the header or editor. Imports and changes autosave to **Drafts**. Wait for **Draft saved** before closing the tab. Selecting a draft restores source video, cuts, alignment, analysis, crop settings, aspect ratio and audio mute state. Undo history lasts for the editing session.

**Edited** shows the last successful export of each project. Watch it, download it again or edit a copy. Changes made after export create a draft while retaining the previous render. Search by title, sort, or use the three-dot menu to rename, duplicate or delete a project.

Projects are stored in IndexedDB on this browser and origin. Use the same browser, address and port to return. Demo profiles filter the library but do not encrypt videos or enforce security. Guest projects are shared by guest sessions in the browser profile. Storage quotas, private browsing, clearing site data and browser eviction can affect retention. Keep original media and download important exports.

Import browser-decodable video clips of the same event. The first clip is the sync reference. Audio matching uses the first 90 seconds of recordings up to 100 MiB and searches ±30 seconds in 20 ms increments. A weak or unavailable match defaults to zero. Enter an offset in seconds to adjust a camera's start relative to the reference. Changing sync, importing in Multi-camera mode or rebuilding the cut regenerates the timeline.

The director samples up to 24 frames per clip. Local BlazeFace and CenterNet models from @vladmandic/human guide subject position and scoring. Other measurements use brightness, spatial detail and frame displacement. The cut favors stable choices and compares cameras at three-second intervals and source boundaries. Cameras with similar scores may yield one long shot. If detection fails, the inspector identifies contrast-only framing.

Select a segment in the top timeline row. Lower rows show available cameras for each segment. Select an angle that covers the segment, or split it first. In and Out are source seconds. Deleting closes the gap. Zoom before panning if no crop margin is available. Rescue applies simple translation smoothing, exposure adjustment and a sharpening filter where supported. It cannot restore missing detail.

Choose an aspect ratio under the monitor, then open **Export**. Pick 720p or 1080p (short edge) and a format. MP4 is preferred when supported. WebM is available on compatible browsers. The size estimate uses the target bitrate. The actual file can be smaller or larger. **Start export** renders locally in real time with the current audio mix. Keep the tab visible. Switching apps cancels the render. Review the result, download it, or share it through the device share sheet when supported. **Projects → Edited** keeps the last successful render. Switching sources can introduce brief pauses. This demo has no cloud storage, background export or cross-device recovery.

After building, run `node export.test.mjs` to check touch controls, cancellation, saved playhead position, H.264 and VP8 decoding, sound and simulated file sharing in Chrome.

In **Adjust → Compare angles**, scrub through overlapping footage to compare source frames, sampled detail, exposure, stability and overall scores. Each score uses 30 points for detail, 30 for exposure, 20 for stability and up to 20 for subject confidence. Auto cut adds four points to the previous camera when deciding whether to switch. Check offsets in Media when audio sync is unverified. If an angle only covers part of a cut, switching keeps the original camera outside the overlap. Undo restores the original cut in one step.

After building, run `node compare.test.mjs` to check local imports, synchronized scrubbing, switching, draft recovery and undo with existing clips. The test blocks off-site requests. Devices without a working WebGL 2 backend use the smaller face detector on the CPU.

## Hackathon walkthrough

Drag the yellow edges of the selected cut to change its In and Out points. Drag the center to reorder it. The blue waveform follows source audio through cuts, trims and speed changes. The green waveform shows looping music. Source files above the 100 MiB audio-analysis limit, silent tracks and unsupported codecs may have no waveform.

Use **+ Text** or **+ Video / image** in Timeline for independent overlays. Drag a layer to move it, select it to trim its edges, and use Size, Opacity, X and Y to place it. Raise and Lower change stacking order. Video overlays are muted. Layers stay at their project times when you trim or reorder the main edit. A layer that falls past the end can be moved back to the playhead. Drafts include layer files and settings. Run `node timeline.test.mjs` after building to test desktop and mobile editing and verify exported layers.

Choose **Watch demo** on the opening screen to play [the 53-second walkthrough](public/showcase.mp4). The chapter menu jumps straight to a tool. Choose **Edit sample project** to open an independent draft. The empty editor also offers **Try sample project**. Three short Pexels clips are bundled from the sources below. First wave includes original narration synthesized with Windows speech for caption testing. The sample library uses precomputed frame analysis, with the normal local analysis path as a fallback. No connection to a stock media site is required.

In **Media**, choose **Multi-camera** to align several recordings of one event, or **Sequence** to append independent clips in order. After the first import the default changes to Sequence. The top timeline row accepts mouse or touch dragging. Focus a clip and use Alt plus the left or right arrow as a keyboard alternative. Lower rows switch the camera for that time range.

- **Text** adds one title per cut. Use Split to isolate its start and end. **Filters** and **Speed** apply to the selected cut. Speed ranges from 0.25× to 4×. Older browsers without canvas filters use an approximate color adjustment.
- **Music** imports one audio file or adds Coastline, an original instrumental generated by `node score.mjs`. Music loops under the entire edit. The video sound switch controls the original audio. The speaker icon mutes both tracks.
- **Captions** transcribes the full selected source in English. Pick First wave for a quick test. Tap a time to preview, or edit a line to correct it. Captions are burned into the exported frames. The local [Vosk US English 0.15 small model](https://alphacephei.com/vosk/models) is repacked as `public/english.tar.gz` and loaded by [vosk-browser](https://github.com/ccoreilly/vosk-browser) on demand. Both use [Apache 2.0](public/Apache-2.0.txt). Allow roughly 40 MB for the model and extra memory for decoded audio. Use short clips on memory-constrained devices. Speech recognition can make errors.
- **Testing** uses `npm run build` followed by `node creative.test.mjs` for a Chrome touch-emulation test of the sample project, transcript, effects, music, drag, saved draft and export. `node record.mjs` captures a desktop walkthrough of the built app. On Windows, `node render-tour.mjs` encodes the MP4 with chapter labels and music. Processing waits are shortened. Rebuild to include the new MP4 and chapter times.

## Scroll previews

The three silent demonstrations are local video assets. The first is an illustrative edit of two surfing clips and a closer crop. The second compares the same frame with and without a brightness and contrast adjustment. The third uses measured skateboarding keyframes to show a moving portrait guide. The examples illustrate the tools without running the editor's analysis on page load. No footage is sent to Pexels.

The source footage is used under the [Pexels license](https://www.pexels.com/license/).

- Auto director uses [Jess Loiterton's surfboard shot](https://www.pexels.com/video/man-on-a-surfboard-waiting-for-wave-4611886/) and [Evgenia Kirpichnikova's wave shot](https://www.pexels.com/video/surfer-riding-the-big-waves-of-a-sea-2873484/).
- Footage rescue uses [George Morina's nighttime street scene](https://www.pexels.com/video/people-traffic-at-a-city-square-at-nighttime-2376876/).
- Smart reframe uses [Budgeron Bach's skateboarding shot](https://www.pexels.com/video/crossing-a-street-riding-on-a-skateboard-5156725/).

Run `npm run build` followed by `node journey.test.mjs` for the desktop and mobile scroll tests in Chrome.
