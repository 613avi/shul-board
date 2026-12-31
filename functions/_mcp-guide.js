// ההסבר שהעוזר מקבל לפני שהוא עורך. באנגלית: המודלים מדייקים בה יותר, והתוכן עצמו בעברית.
import { CATALOG as P } from './_catalog.js';

const ids = (list) => list.map(x => `${x.id} (${x.name}${x.desc ? `: ${x.desc}` : ''})`).join('\n  ');

export const TOPICS = {
  overview: () => `ShulBoard shows prayer times, zmanim and notices on a screen in a synagogue. Times such as candle lighting, parasha and molad are computed by the display; never type them in by hand.

All content is JSON sections. Read one with get_board, change it with update_board, using JSON Pointer paths. Texts are normally in Hebrew. Changes go live within about 3 minutes, on a real screen in a real synagogue: change only what was asked, and keep everything else.

Sections:
- config: synagogueName, location, displayedZmanim, design (look), display (feature switches), contact {address, hotline, phone, email, funds:[{name, number}]}
- rooms: prayer times. See topic "times"
- shiurim: entries [{title, lecturer, days:[0-6], time, endTime, place}] (kollelim too)
- announcements: entries [{text, startDate, endDate}] running strip; dates YYYY-MM-DD or empty
- dedications: entries [{type, text, from, startDate, endDate}], type: ${P.DEDICATION_TYPES.map(t => `${t.id} (${t.name})`).join(', ')}
- memorial: entries [{name, hebrewDay, hebrewMonth, onlyOnDay}] hebrewMonth is the Hebrew name, e.g. "אלול"
- special-times: holiday events [{name, dateType:"hebrew"|"gregorian", hebrewDay, hebrewMonth, date, times:[{label, roomId, type, time}]}] under entries
- texts: entries [{title, body}] rotating texts
- shabbatot: {prefix, entries:{"YYYY-MM-DD of the Saturday":{note, speaker}}} note appears beside the parasha, speaker is who speaks on Friday night
- needs: entries [{title, amount, note}] donation requests
- members: entries [{name, joined:"YYYY-MM-DD"}] visible to anyone with the board link
- screens: layout. See topic "layout"
- graphics: free designs. See topic "graphics"
- media-playlist: {seconds, fit, entries:[{url, kind:"image"|"pdf"}]} images in the "media" block
- zmanim-calendar: per-date zmanim overrides

Topics: overview, times, layout, design, graphics.`,

  times: () => `rooms.rooms[] = {id, name, weekday:{shacharit, mincha, arvit}, shabbat:{minchaErevOffsets, kabbalat, arvitLeil, shacharit, mincha, arvitMotzashOffsets}, custom:[{id, name, entries}]}. Each list holds entries:
- fixed: {"type":"fixed","time":"06:30","days":[0,1,2,3,4],"note":""}
- relative: {"type":"relative","base":"sunset","offset":-20,"round":5,"show":"time","days":[],"note":""}
days: 0 Sunday to 6 Saturday, [] means every day. offset in minutes, negative is before. round: 0, 5, 10 or 15.
show: "time" shows the clock time, "text" only the words ("20 minutes before sunset"), "both" the time with the words in brackets. note is free text shown in brackets beside the time.
base: candle, havdalah, ${P.ZMANIM.map(([k]) => k).join(', ')}.
config.displayedZmanim = {zmanKey: true|false} chooses which zmanim are listed.
config.display switches: showUpcoming, headerLogo, todayLine, fastTimes, nextHighlight, hidePast, extendedMentions, parashaExtras, moladTime (on the Shabbos board and in the community email: the molad as announced, with the chalakim, and on a regular clock), moladShow "" (both) | "clock" (only the regular clock), moladTrue (beside it, the astronomical molad), time12 (booleans); moladMethod "" (by the zmanim method) | "tuk" (Tukachinsky) | "marz" (Marzbach) | "tash" (Tashbetz) | "rosh" (Rosh); kiddushLevana "" | "3" | "7" (days after the molad); lang "he" | "en"; textsSeconds; learning: [${P.LEARNING.map(l => l.id).join(', ')}].`,

  layout: () => `screens = {enabled, aspect, screens:[{id, name, seconds, blocks:[...]}]}. enabled must be true for the layout to be used; several screens rotate. Optional schedule per screen: days, from, to (dates), fromTime, toTime.
Grid: 24 columns by 18 rows. Block: {id, type, x, y, w, h}; x counts from the LEFT edge, also on a Hebrew board. Ids must be unique. Do not overlap blocks unless one has "floating": true.
Optional per block: title (own heading), scale (text size, 0.5 to 2), titleScale (heading size, 0.5 to 2, relative to design.titleScale; in a header block it is the synagogue name), opacity (0 to 1), scroll ("slower","slow","normal","fast","faster","off"), fonts {all, title, times} with font ids.
Type specific: clock {variant:"digital"|"analog", face, seconds, showDate}; media {fit, page}; header {showClock, showSub}; shabbat {fixedParasha, rows:""|"zmanim", next:""|"on"|"off"}; countdown {big:""|"time"} (what is large: the countdown, or the minyan's time); graphic {graphicId}.
Types marked single may appear once per screen:
  ${P.BLOCKS.map(b => `${b.type}${b.single ? ' [single]' : ''} (${b.name}: ${b.desc})`).join('\n  ')}`,

  design: () => `config.design = {theme, style, layout, font, fonts:{part: fontId}, accent:"#rrggbb", scale (all text, 0.7 to 1.5), titleScale (block headings, 0.5 to 2), headerScale (the synagogue name, 0.5 to 2), density:"auto"|"normal"|"compact"|"dense", scroll, tickerSpeed ("slower" to "faster"), backgroundImage:"/m/<id>", backgroundOverlay (0 to 0.9), backgroundFit, backgroundBlur, logo:{url}, customCss}.
themes:
  ${ids(P.THEMES)}
styles:
  ${ids(P.STYLES)}
layouts (used only when screens.enabled is false):
  ${ids(P.LAYOUTS)}
fonts (those marked digits have no Hebrew, use them for clocks and times only):
  ${P.FONTS.map(f => `${f.id} (${f.name}${f.digits ? ', digits' : ''})`).join(', ')}
font parts: ${P.FONT_PARTS.map(f => `${f.id} (${f.name})`).join(', ')}

For a look that no theme gives, set customCss (up to 30,000 characters, no @import). Colours are variables on body: --bg, --bg-card, --text, --text-dim, --accent, --accent-2, --border, e.g. "html body[data-theme]{--bg:#10241c;--accent:#e6c66a}". Each block sits in .screen-block[data-type="shabbat"]; cards are .card with h2; rows are .sh-row, .sr-row, .prayer-block, table rows. Text sizes use calc(var(--fs,1) * …): change scale rather than font-size. The board is read from across a hall: keep strong contrast and large text.`,

  graphics: () => `A graphic is a free design in HTML, CSS and inline SVG, shown in a block of any size. Save it with save_graphic, which can also place it on a screen.
It runs in a sealed frame: no JavaScript, no forms, no links. CSS animations work; keep them slow and calm. Images: "/m/<id>" from upload_image, data: or https. Fonts: Heebo and Frank Ruhl Libre are loaded; other Google Fonts via <link rel="stylesheet"> to fonts.googleapis.com.
The page is transparent, exactly as large as the block, with no scrolling and direction rtl on a Hebrew board. Size everything with vw, vh or vmin, which are relative to the block. Theme colours are available: var(--bg), var(--bg-card), var(--text), var(--text-dim), var(--accent), var(--accent-2), var(--border).
Live values, filled in by the board (empty when not relevant): {{shul_name}} {{hebrew_date}} {{gregorian_date}} {{weekday}} {{parasha}} {{parasha_extras}} {{candles}} {{havdalah}} {{havdalah_rt}} {{molad}} {{speaker}} {{omer}} {{next_prayer}} {{next_prayer_time}} {{address}} {{hotline}} {{phone}} {{email}} and {{zman_KEY}} for ${P.ZMANIM.map(([k]) => k).join(', ')}.
Never write a computed time as fixed text; use a live value. There is no live clock value: put a "clock" block with "floating": true over the graphic.
For a full background design use a block x:0 y:0 w:24 h:18 as the FIRST block of the screen and set the others "floating": true.`,
};
