# Organon, aphorisms 1 to 10

A narrated 3D journey through the first ten aphorisms of Samuel Hahnemann's *Organon of Medicine*.

**Live site:** https://sohamm10.github.io/organon/

One human figure made of particles changes through ten scenes while a voice reads and the words light up.

## Controls

| Action | How |
|---|---|
| Play or pause | Play button or space |
| Previous or next | Arrow keys, or the numbers |
| Voice on or off | V |
| Music on or off | M |
| Turn the figure | Drag |

Voice, music, speed and the eight themes are in the two option panels. Choices are remembered in the browser.

## Files

| Path | What it holds |
|---|---|
| `index.html`, `css/style.css` | Page and styles |
| `js/app.js` | Text, narration player, generated music, 3D scenes |
| `js/themes.js` | Colours of the eight themes |
| `js/backdrop.js`, `js/backdrops-a.js`, `js/backdrops-b.js` | The animated world behind the figure in each theme |
| `js/narration-data.js` | Text, the time of every spoken word, and voice loudness |
| `voice/` | One recording per chapter: 00 opening, 01 to 10 aphorisms, 11 close |

It is a static site with no build step: open `index.html`, or host the folder anywhere.

## Notes

Quotations are from the 6th edition, translated by William Boericke; other passages are paraphrased.
This is an artistic interpretation of a historical text, not medical advice.
Built with [three.js](https://threejs.org) r159 (MIT licence).
