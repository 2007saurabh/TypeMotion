# TypeMotion

TypeMotion is a browser-based kinetic typography and text video editor. Build timed text scenes, customize their appearance and motion, preview the result on a canvas, and export it as a video.

## Features

- **Timed text scenes** with draggable start times and durations
- **Kinetic animations**, including fades, slides, zooms, typewriter, blur, wipe, tracking, glitch, and bounce effects
- **Word, line, character, or block animation granularity**
- **Paragraph splitting** by sentence, line, or fixed chunk
- **Typography controls** for font, weight, size, spacing, alignment, uppercase text, and text backdrops
- **Background options** with solid colors, gradients, images, chroma key, vignette, glow, and film grain
- **Starter templates** for cinematic, social, presentation, and title styles
- **Canvas presets** for 16:9, 9:16, 1:1, and 4:5 formats at 720p or 1080p
- **24, 30, or 60 fps playback and export**
- **Draggable timeline**, zoom controls, auto-fit, undo/redo, looping, and safe guides
- **Browser local drafts** with project saving and loading
- **Direct video export** with MP4 preferred and WebM fallback when supported

## Tech Stack

- React 19
- TypeScript
- Vite 8
- Tailwind CSS 4
- Canvas 2D API
- WebCodecs and `mp4-muxer`
- MediaRecorder API fallback
- Lucide React

## Getting Started

### Prerequisites

- Node.js 20 or newer
- npm or Bun

### Installation

```bash
git clone https://github.com/2007saurabh/TypeMotion.git
cd TypeMotion
npm install
```

### Development

```bash
npm run dev
```

Vite serves the app at `http://localhost:3000`.

### Production Build

```bash
npm run build
npm run preview
```

The build output is written to `dist/`.

## Usage

1. Start with a template or reset the workspace to the default project.
2. Add text scenes and use the timeline to position and resize them.
3. Switch between **Script**, **Animate**, and **Style** to edit text, motion, typography, and backgrounds.
4. Use the canvas controls to preview playback and move frame by frame.
5. Open **Export**, choose the duration, and download the rendered video.

Projects are stored in browser `localStorage`. Clearing browser storage removes saved drafts.

## Export Support

TypeMotion first attempts browser-native H.264 export through WebCodecs and `mp4-muxer`. If H.264/WebCodecs is unavailable, it falls back to a browser MediaRecorder export:

- MP4 when the browser provides a supported MP4 encoder
- WebM as the final fallback

Available formats and 1080p export depend on the browser and operating system.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite development server on port 3000 |
| `npm run build` | Create the production build |
| `npm run preview` | Preview the production build |
| `npm run lint` | Run the TypeScript type checker |

## Keyboard Shortcuts

| Shortcut | Action |
| --- | --- |
| `Space` | Play or pause |
| `R` | Restart playback |
| `Left Arrow` | Step back 0.1 seconds |
| `Right Arrow` | Step forward 0.1 seconds |
| `Ctrl/Cmd + Z` | Undo |
| `Ctrl/Cmd + Shift + Z` | Redo |

## License

No license has been specified for this repository.
