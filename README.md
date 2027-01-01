# New Year streams

Pacific Time New Year live streams, side by side. Static page, served by GitHub Pages from `gh-pages` (kept equal to `main`).

- `streams.json` is the list. `p` place, `n` name, `t` note, `v` YouTube video id, or `u` for a page that opens in a tab.
  Open pages read it again every two minutes.
- `w` is the viewer count; `o` marks news and official channels. Those come first, then the rest, both sorted by viewers. A page takes that order when it loads. Open pages only gain streams.
- On load, the page takes off streams that YouTube reports as ended or not embeddable.
- TV view opens by itself on Fire TV and other TVs, or at `#tv`.
