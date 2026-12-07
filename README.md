# Go Movers 2018 Student Reader

[Open the web app](https://youngstunners88.github.io/go-movers-reader/)

Read the Go Movers 2018 book, tap the highlighted exercises to reveal answers, and use **Download** to save the ebook or install the web app. The [standalone ebook](https://youngstunners88.github.io/go-movers-reader/download/Go-Movers-2018.html) opens offline in a browser.

Open a listening page and press Play on the player labelled for that unit exercise or test part. Each player runs the instructions, example where supplied, first listen, and repeat in CD order. Use the audio controls to pause or seek, and **Replay** to start the exercise over. Listening audio streams online. Both the offline app and the standalone download support reading and answer reveals without audio.

See [Listening track inventory](LISTENING.md) for ebook pages, CD track numbers, and classroom timings.

GitHub Pages serves the static app from `docs/`. To preview it locally, run `python3 -m http.server 8000 --bind 127.0.0.1 --directory docs` from this repository. Run `node tests/audit.mjs` to check the page images, answer data, standalone download, and listening inventory. With Playwright and Chromium installed, run `node tests/browser.cjs` and `node tests/browser.cjs mobile` for the desktop and phone checks.
