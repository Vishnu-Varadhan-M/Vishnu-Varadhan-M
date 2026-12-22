package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"image"
	"image/color"
	"image/draw"
	"image/gif"
	"math"
	"os"
	"sort"
	"strings"
	"time"
)

type Calendar struct {
	TotalContributions int    `json:"totalContributions"`
	Weeks              []Week `json:"weeks"`
}

type Week struct {
	ContributionDays []ContributionDay `json:"contributionDays"`
}

type ContributionDay struct {
	ContributionCount int    `json:"contributionCount"`
	Date              string `json:"date"`
}

type Day struct {
	Date  time.Time
	Count int
}

const (
	width  = 720
	height = 440
	frames = 28
	scale  = 2
)

var (
	navy    = color.RGBA{R: 5, G: 9, B: 27, A: 255}
	deep    = color.RGBA{R: 10, G: 16, B: 43, A: 255}
	cyan    = color.RGBA{R: 34, G: 229, B: 255, A: 255}
	blue    = color.RGBA{R: 59, G: 130, B: 246, A: 255}
	purple  = color.RGBA{R: 167, G: 91, B: 255, A: 255}
	magenta = color.RGBA{R: 245, G: 74, B: 208, A: 255}
	emerald = color.RGBA{R: 52, G: 245, B: 174, A: 255}
	yellow  = color.RGBA{R: 255, G: 218, B: 95, A: 255}
	white   = color.RGBA{R: 230, G: 247, B: 255, A: 255}
	dim     = color.RGBA{R: 100, G: 147, B: 191, A: 255}
)

func main() {
	calendarPath := flag.String("calendar", "", "GitHub contribution calendar JSON")
	outputDir := flag.String("out", "dist", "Output directory")
	flag.Parse()
	if *calendarPath == "" {
		fatalf("missing -calendar path")
	}

	raw, err := os.ReadFile(*calendarPath)
	if err != nil {
		fatalf("read calendar: %v", err)
	}
	var calendar Calendar
	if err := json.Unmarshal(raw, &calendar); err != nil {
		fatalf("decode calendar: %v", err)
	}
	days, err := flatten(calendar)
	if err != nil {
		fatalf("invalid contribution calendar: %v", err)
	}
	if len(days) == 0 {
		fatalf("contribution calendar contained no days")
	}
	if sumCounts(days) != calendar.TotalContributions {
		fatalf("calendar total (%d) does not match daily contribution sum (%d)", calendar.TotalContributions, sumCounts(days))
	}
	if calendar.TotalContributions < 0 {
		fatalf("contribution total cannot be negative")
	}
	if err := os.MkdirAll(*outputDir, 0755); err != nil {
		fatalf("create output directory: %v", err)
	}
	if err := renderGIF(days, *outputDir+"/activity-run.gif"); err != nil {
		fatalf("render activity run: %v", err)
	}
	if err := renderHUD(calendar, days, *outputDir+"/activity-hud.svg"); err != nil {
		fatalf("render activity HUD: %v", err)
	}
	fmt.Printf("Generated activity runner for %s through %s: %d contributions across %d active days.\n",
		days[0].Date.Format("2006-01-02"), days[len(days)-1].Date.Format("2006-01-02"),
		sumCounts(days), activeDays(days))
}

func fatalf(format string, args ...any) {
	fmt.Fprintf(os.Stderr, format+"\n", args...)
	os.Exit(1)
}

func flatten(calendar Calendar) ([]Day, error) {
	var days []Day
	for _, week := range calendar.Weeks {
		for _, rawDay := range week.ContributionDays {
			date, err := time.Parse("2006-01-02", rawDay.Date)
			if err != nil {
				return nil, fmt.Errorf("parse date %q: %w", rawDay.Date, err)
			}
			if rawDay.ContributionCount < 0 {
				return nil, fmt.Errorf("negative contribution count for %s", rawDay.Date)
			}
			days = append(days, Day{Date: date, Count: rawDay.ContributionCount})
		}
	}
	sort.Slice(days, func(i, j int) bool { return days[i].Date.Before(days[j].Date) })
	for i := 1; i < len(days); i++ {
		if !days[i].Date.After(days[i-1].Date) {
			return nil, fmt.Errorf("duplicate or unordered calendar date %s", days[i].Date.Format("2006-01-02"))
		}
	}
	return days, nil
}

func sumCounts(days []Day) int {
	total := 0
	for _, day := range days {
		total += day.Count
	}
	return total
}

func activeDays(days []Day) int {
	total := 0
	for _, day := range days {
		if day.Count > 0 {
			total++
		}
	}
	return total
}

func renderGIF(days []Day, path string) error {
	anim := &gif.GIF{LoopCount: 0}
	for frame := 0; frame < frames; frame++ {
		hi := image.NewRGBA(image.Rect(0, 0, width*scale, height*scale))
		drawScene(hi, frame, days)
		anim.Image = append(anim.Image, quantize(hi))
		anim.Delay = append(anim.Delay, 6)
	}
	file, err := os.Create(path)
	if err != nil {
		return err
	}
	defer file.Close()
	return gif.EncodeAll(file, anim)
}

func renderHUD(calendar Calendar, days []Day, path string) error {
	active := activeDays(days)
	period := days[0].Date.Format("Jan 02, 2006") + " — " + days[len(days)-1].Date.Format("Jan 02, 2006")
	var rows strings.Builder
	for i := 0; i < 22 && i < len(days); i++ {
		day := days[len(days)-1-i]
		heat := day.Count
		fill := "#14213d"
		switch {
		case heat >= 8:
			fill = "#f472b6"
		case heat >= 4:
			fill = "#a855f7"
		case heat >= 2:
			fill = "#0ea5e9"
		case heat >= 1:
			fill = "#22d3ee"
		}
		x := 1440 - i*25
		fmt.Fprintf(&rows, `<rect x="%d" y="130" width="15" height="15" rx="4" fill="%s"><title>%s: %d contributions</title></rect>`, x, fill, day.Date.Format("2006-01-02"), heat)
	}
	svg := fmt.Sprintf(`<svg xmlns="http://www.w3.org/2000/svg" width="1500" height="190" viewBox="0 0 1500 190" role="img" aria-labelledby="title description">
<title id="title">GitHub Activity Run — live contribution data</title>
<desc id="description">%d contributions across %d active days, from %s. The adjacent runner animation maps daily contribution intensity to data lights and objects; the futuristic city, drone, challenges, and power-ups are visual simulations.</desc>
<defs>
  <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#081127"/><stop offset="1" stop-color="#180d35"/></linearGradient>
  <linearGradient id="line" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#22d3ee"/><stop offset=".52" stop-color="#a855f7"/><stop offset="1" stop-color="#f472b6"/></linearGradient>
  <filter id="glow"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
</defs>
<rect x="2" y="2" width="1496" height="186" rx="22" fill="url(#bg)" stroke="#31446f" stroke-width="2"/>
<path d="M25 67H1475" stroke="url(#line)" stroke-width="2" opacity=".8" filter="url(#glow)"/>
<text x="34" y="44" fill="#67e8f9" font-family="monospace" font-size="16" letter-spacing="3">GITHUB ACTIVITY RUN / LIVE PUBLIC CALENDAR</text>
<text x="34" y="112" fill="#a5b4fc" font-family="monospace" font-size="13" letter-spacing="2">CONTRIBUTIONS</text>
<text x="34" y="154" fill="#f8fafc" font-family="monospace" font-size="32" font-weight="700">%d</text>
<text x="255" y="112" fill="#c4b5fd" font-family="monospace" font-size="13" letter-spacing="2">ACTIVE DAYS</text>
<text x="255" y="154" fill="#f8fafc" font-family="monospace" font-size="32" font-weight="700">%d</text>
<text x="460" y="112" fill="#c4b5fd" font-family="monospace" font-size="13" letter-spacing="2">CALENDAR PERIOD</text>
<text x="460" y="151" fill="#f8fafc" font-family="monospace" font-size="18">%s</text>
<text x="1045" y="105" fill="#67e8f9" font-family="monospace" font-size="12" letter-spacing="2">DAILY CONTRIBUTION PULSES →</text>
%s
<text x="1045" y="167" fill="#94a3b8" font-family="monospace" font-size="11">ACTIVITY INTENSITY · NOT A LIVE GAME SCORE</text>
</svg>`, calendar.TotalContributions, active, period, calendar.TotalContributions, active, period, rows.String())
	return os.WriteFile(path, []byte(svg), 0644)
}

func drawScene(img *image.RGBA, frame int, days []Day) {
	fillRect(img, 0, 0, width*scale, height*scale, navy)
	drawBackground(img, frame)
	drawCity(img, frame)
	drawCore(img, frame)
	drawRoad(img, frame)
	drawActivityObjects(img, frame, days)
	drawChallenges(img, frame)
	drawRunnerBot(img, frame)
	drawHUD(img, frame, days)
	drawFrame(img)
}

func drawBackground(img *image.RGBA, frame int) {
	for i := 0; i < 72; i++ {
		x := (i*97 + frame*(i%3+1)*2) % (width * scale)
		y := (i*53 + (i*17)%90) % (180 * scale)
		size := 1 + (i % 3)
		c := cyan
		if i%4 == 0 {
			c = purple
		}
		alpha := uint8(100 + (i*23+frame*7)%150)
		fillRect(img, x, y, size, size, rgba(c, alpha))
	}
	for i := 0; i < 6; i++ {
		x := ((i*157 + frame*3) % (width*scale + 100)) - 80
		line(img, x, 0, x+110, 150*scale, 1, rgba(blue, 48))
	}
}

func drawCity(img *image.RGBA, frame int) {
	horizon := 166 * scale
	for side := 0; side < 2; side++ {
		for i := 0; i < 10; i++ {
			w := (24 + (i*13)%26) * scale
			h := (52 + (i*37)%120) * scale
			gap := (i*9 + frame/3) % 18
			x := (i*45 + gap) * scale
			if side == 1 {
				x = width*scale - x - w
			}
			y := horizon - h
			base := rgba(purple, 110)
			if i%3 == 0 {
				base = rgba(cyan, 105)
			}
			polygon(img, []image.Point{{x, horizon}, {x + w/2, y}, {x + w, horizon}}, rgba(deep, 245))
			line(img, x+w/2, y, x+w/2, horizon, 2, base)
			line(img, x, horizon-2, x+w, horizon-2, 2, rgba(base, 160))
			for wy := y + 9*scale; wy < horizon-8*scale; wy += 15 * scale {
				for wx := x + 7*scale; wx < x+w-4*scale; wx += 11 * scale {
					if (wx+wy+i*7)%(3*scale) < 2*scale {
						windowColor := cyan
						if (wx+wy)%5 < 2 {
							windowColor = magenta
						}
						fillRect(img, wx, wy, 3*scale, 5*scale, rgba(windowColor, 190))
					}
				}
			}
			if i%3 == 1 {
				line(img, x+w/2, y-11*scale, x+w/2, y, 2, rgba(yellow, 180))
				circle(img, x+w/2, y-12*scale, 3*scale, yellow)
			}
		}
	}
	line(img, 0, horizon, width*scale, horizon, 1, rgba(cyan, 130))
}

func drawCore(img *image.RGBA, frame int) {
	cx, cy := 360*scale, 125*scale
	r := (27 + frame%5) * scale
	circle(img, cx, cy, r+12*scale, rgba(purple, 25))
	circle(img, cx, cy, r, rgba(deep, 245))
	circleOutline(img, cx, cy, r, 2, cyan)
	circleOutline(img, cx, cy, r-7*scale, 1, rgba(magenta, 220))
	for i := 0; i < 6; i++ {
		a := float64(i)*math.Pi/3 + float64(frame)*.045
		x := cx + int(math.Cos(a)*float64(r-7*scale))
		y := cy + int(math.Sin(a)*float64(r-7*scale))
		line(img, cx, cy, x, y, 1, rgba(cyan, 170))
		circle(img, x, y, 3*scale, magenta)
	}
	for i, label := range []string{"ML", "AI", "CV", "DATA", "API", "CLOUD"} {
		a := float64(i)*math.Pi/3 - float64(frame)*.025
		x := cx + int(math.Cos(a)*float64(r+25*scale))
		y := cy + int(math.Sin(a)*float64(r+25*scale))
		circle(img, x, y, 3*scale, yellow)
		drawText(img, x-10*scale, y-2*scale, label, white, 1)
	}
}

func drawRoad(img *image.RGBA, frame int) {
	horizon := 164 * scale
	polygon(img, []image.Point{
		{width / 2 * scale, horizon},
		{width*scale - 115*scale, height * scale},
		{115 * scale, height * scale},
	}, rgba(color.RGBA{R: 11, G: 20, B: 48, A: 255}, 255))
	for side := -1; side <= 1; side += 2 {
		line(img, width/2*scale, horizon, width/2*scale+side*245*scale, height*scale, 3, rgba(cyan, 215))
		line(img, width/2*scale, horizon, width/2*scale+side*253*scale, height*scale, 1, rgba(magenta, 170))
	}
	for lane := -1; lane <= 1; lane++ {
		xBottom := width/2*scale + lane*82*scale
		line(img, width/2*scale, horizon, xBottom, height*scale, 2, rgba(purple, 175))
	}
	for i := 0; i < 15; i++ {
		t := math.Mod(float64(i)/15+float64(frame)/frames, 1)
		p := t * t
		y := horizon + int(p*float64(height*scale-horizon))
		for lane := -1; lane <= 1; lane++ {
			x := width/2*scale + int(float64(lane)*float64(82*scale)*p)
			markW := int((1 + p*4) * float64(scale))
			markH := int((2 + p*13) * float64(scale))
			c := cyan
			if i%4 == 0 {
				c = purple
			}
			fillRect(img, x-markW/2, y-markH/2, markW, markH, rgba(c, uint8(70+p*185)))
		}
	}
	for i := 0; i < 10; i++ {
		t := float64(i) / 10
		y := horizon + int(t*t*float64(height*scale-horizon))
		w := int((24 + t*245) * float64(scale))
		line(img, width/2*scale-w, y, width/2*scale+w, y, 1, rgba(blue, uint8(35+t*110)))
	}
}

func drawActivityObjects(img *image.RGBA, frame int, days []Day) {
	if len(days) == 0 {
		return
	}
	start := len(days) - 42
	if start < 0 {
		start = 0
	}
	recent := days[start:]
	horizon := 166 * scale
	for i, day := range recent {
		if day.Count == 0 {
			continue
		}
		phase := math.Mod(float64(i)/float64(len(recent))+float64(frame)/frames, 1)
		t := phase * phase
		y := horizon + int(t*float64(height*scale-horizon-44*scale))
		lane := (i%3 - 1)
		laneOffset := int(float64(lane*82*scale) * t)
		x := width/2*scale + laneOffset
		radius := int((2 + math.Min(float64(day.Count), 8)*.48 + t*4) * float64(scale))
		glowColor := cyan
		if day.Count >= 4 {
			glowColor = magenta
		} else if day.Count >= 2 {
			glowColor = purple
		}
		circle(img, x, y, radius*3, rgba(glowColor, 26))
		if i%2 == 0 {
			diamond(img, x, y, radius, glowColor)
		} else {
			circle(img, x, y, radius, glowColor)
		}
		line(img, x, y-radius*3, x, y-radius, 1, rgba(white, 160))
	}
	for i := 0; i < 16; i++ {
		t := math.Mod(float64(i)/16+float64(frame)/frames, 1)
		y := horizon + int(t*t*float64(height*scale-horizon))
		x := (i*53 + frame*7) % (width * scale)
		size := int((1 + t*2) * float64(scale))
		c := cyan
		if i%3 == 0 {
			c = purple
		}
		circle(img, x, y, size, rgba(c, 150))
	}
}

func drawChallenges(img *image.RGBA, frame int) {
	type marker struct {
		lane  int
		phase float64
		c     color.RGBA
		label string
	}
	markers := []marker{
		{-1, .28, magenta, "BUG"},
		{1, .48, yellow, "BUILD"},
		{0, .68, blue, "TEST"},
		{-1, .88, emerald, "MERGE"},
	}
	for i, m := range markers {
		t := math.Mod(m.phase+float64(frame)/frames, 1)
		p := t * t
		y := 166*scale + int(p*float64(height*scale-166*scale))
		x := width/2*scale + int(float64(m.lane*82*scale)*p)
		w := int((5 + p*25) * float64(scale))
		h := int((8 + p*32) * float64(scale))
		polygon(img, []image.Point{{x, y - h}, {x + w, y}, {x, y + h}, {x - w, y}}, rgba(m.c, 65))
		line(img, x, y-h, x+w, y, 2, rgba(m.c, 225))
		line(img, x+w, y, x, y+h, 2, rgba(m.c, 180))
		line(img, x, y+h, x-w, y, 2, rgba(m.c, 180))
		line(img, x-w, y, x, y-h, 2, rgba(m.c, 180))
		circle(img, x, y, int((2+i)*scale), white)
		drawText(img, x-10*scale, y-h-12*scale, m.label, white, 1)
	}
}

func drawRunnerBot(img *image.RGBA, frame int) {
	bob := int(math.Sin(float64(frame)*math.Pi*2/frames*2) * 3 * scale)
	cx, cy := width/2*scale, 349*scale+bob
	circle(img, cx, cy+30*scale, 38*scale, rgba(cyan, 24))
	// Original compact drone silhouette; it is decorative, not a game character.
	polygon(img, []image.Point{{cx - 18*scale, cy}, {cx - 12*scale, cy - 20*scale}, {cx + 12*scale, cy - 20*scale}, {cx + 19*scale, cy}, {cx + 14*scale, cy + 14*scale}, {cx - 14*scale, cy + 14*scale}}, rgba(deep, 255))
	line(img, cx-18*scale, cy, cx+19*scale, cy, 2, cyan)
	circle(img, cx, cy-28*scale, 12*scale, rgba(purple, 240))
	circleOutline(img, cx, cy-28*scale, 12*scale, 2, cyan)
	line(img, cx-7*scale, cy-29*scale, cx+7*scale, cy-29*scale, 3, white)
	line(img, cx-22*scale, cy+10*scale, cx-37*scale, cy+26*scale, 3, magenta)
	line(img, cx+22*scale, cy+10*scale, cx+37*scale, cy+26*scale, 3, cyan)
	line(img, cx-12*scale, cy+17*scale, cx-22*scale, cy+34*scale, 3, blue)
	line(img, cx+12*scale, cy+17*scale, cx+22*scale, cy+34*scale, 3, purple)
	circle(img, cx, cy+1*scale, 3*scale, yellow)
	for i := 0; i < 4; i++ {
		x := cx + (i-2)*9*scale + (frame%3-1)*scale
		y := cy + 47*scale + i%2*4*scale
		circle(img, x, y, (2+i%2)*scale, rgba(cyan, uint8(200-i*30)))
	}
}

func drawHUD(img *image.RGBA, frame int, days []Day) {
	panel(img, 15*scale, 14*scale, 180*scale, 47*scale, rgba(deep, 235), cyan)
	panel(img, 525*scale, 14*scale, 180*scale, 47*scale, rgba(deep, 235), purple)
	// Text labels use tiny vector glyphs so the GIF needs no external fonts.
	drawText(img, 24*scale, 22*scale, "AI WORLD // LIVE", cyan, 1)
	drawText(img, 24*scale, 42*scale, "ACTIVITY RUN", white, 1)
	drawText(img, 534*scale, 22*scale, "DATA STREAM", purple, 1)
	drawText(img, 534*scale, 42*scale, fmt.Sprintf("DAYS %03d", activeDays(days)), white, 1)
	labels := []string{"DATA", "MODEL", "PREDICT", "TEST", "DEPLOY"}
	for i, label := range labels {
		x := (207 + i*63) * scale
		y := (20 + int(math.Sin(float64(frame)/4+float64(i))*2)) * scale
		drawText(img, x, y, label, []color.RGBA{cyan, purple, magenta, yellow, emerald}[i], 1)
		if i < len(labels)-1 {
			line(img, x+39*scale, y+5*scale, x+56*scale, y+5*scale, 1, rgba(white, 150))
		}
	}
}

func drawFrame(img *image.RGBA) {
	line(img, 5, 5, width*scale-5, 5, 2, rgba(cyan, 150))
	line(img, 5, height*scale-5, width*scale-5, height*scale-5, 2, rgba(purple, 130))
	line(img, 5, 5, 5, height*scale-5, 2, rgba(cyan, 120))
	line(img, width*scale-5, 5, width*scale-5, height*scale-5, 2, rgba(magenta, 120))
}

func panel(img *image.RGBA, x, y, w, h int, fill, edge color.RGBA) {
	fillRect(img, x+2*scale, y+2*scale, w-4*scale, h-4*scale, fill)
	line(img, x, y, x+w, y, 2, edge)
	line(img, x, y+h, x+w, y+h, 2, edge)
	line(img, x, y, x, y+h, 2, edge)
	line(img, x+w, y, x+w, y+h, 2, edge)
}

func drawText(img *image.RGBA, x, y int, text string, c color.RGBA, s int) {
	for _, char := range text {
		glyph, ok := font[char]
		if !ok {
			x += 4 * s * scale
			continue
		}
		for row, bits := range glyph {
			for col := 0; col < 3; col++ {
				if bits&(1<<uint(2-col)) != 0 {
					fillRect(img, x+col*s*scale, y+row*s*scale, s*scale, s*scale, c)
				}
			}
		}
		x += 4 * s * scale
	}
}

var font = map[rune][5]uint8{
	'A': {2, 5, 7, 5, 5}, 'B': {6, 5, 6, 5, 6}, 'C': {3, 4, 4, 4, 3},
	'D': {6, 5, 5, 5, 6}, 'E': {7, 4, 6, 4, 7}, 'F': {7, 4, 6, 4, 4},
	'G': {3, 4, 5, 5, 3}, 'H': {5, 5, 7, 5, 5}, 'I': {7, 2, 2, 2, 7},
	'J': {1, 1, 1, 5, 2}, 'K': {5, 5, 6, 5, 5}, 'L': {4, 4, 4, 4, 7},
	'M': {5, 7, 7, 5, 5}, 'N': {5, 7, 7, 7, 5}, 'O': {2, 5, 5, 5, 2},
	'P': {6, 5, 6, 4, 4}, 'Q': {2, 5, 5, 3, 1}, 'R': {6, 5, 6, 5, 5},
	'S': {3, 4, 2, 1, 6}, 'T': {7, 2, 2, 2, 2}, 'U': {5, 5, 5, 5, 7},
	'V': {5, 5, 5, 5, 2}, 'W': {5, 5, 7, 7, 5}, 'X': {5, 5, 2, 5, 5},
	'Y': {5, 5, 2, 2, 2}, 'Z': {7, 1, 2, 4, 7}, '0': {7, 5, 5, 5, 7},
	'1': {2, 6, 2, 2, 7}, '2': {6, 1, 2, 4, 7}, '3': {6, 1, 2, 1, 6},
	'4': {5, 5, 7, 1, 1}, '5': {7, 4, 6, 1, 6}, '6': {3, 4, 7, 5, 7},
	'7': {7, 1, 2, 2, 2}, '8': {7, 5, 7, 5, 7}, '9': {7, 5, 7, 1, 6},
	'/': {1, 1, 2, 4, 4}, '-': {0, 0, 7, 0, 0},
}

func fillRect(img *image.RGBA, x, y, w, h int, c color.RGBA) {
	if w <= 0 || h <= 0 {
		return
	}
	draw.Draw(img, image.Rect(x, y, x+w, y+h).Intersect(img.Bounds()), &image.Uniform{C: c}, image.Point{}, draw.Over)
}

func line(img *image.RGBA, x0, y0, x1, y1, thickness int, c color.RGBA) {
	dx, dy := x1-x0, y1-y0
	steps := int(math.Max(math.Abs(float64(dx)), math.Abs(float64(dy))))
	if steps < 1 {
		steps = 1
	}
	r := thickness / 2
	for i := 0; i <= steps; i++ {
		t := float64(i) / float64(steps)
		x := x0 + int(float64(dx)*t)
		y := y0 + int(float64(dy)*t)
		fillRect(img, x-r, y-r, thickness, thickness, c)
	}
}

func circle(img *image.RGBA, cx, cy, r int, c color.RGBA) {
	if r <= 0 {
		return
	}
	for y := -r; y <= r; y++ {
		span := int(math.Sqrt(float64(r*r - y*y)))
		fillRect(img, cx-span, cy+y, span*2+1, 1, c)
	}
}

func circleOutline(img *image.RGBA, cx, cy, r, thickness int, c color.RGBA) {
	if r <= 0 {
		return
	}
	segments := r * 5
	for i := 0; i < segments; i++ {
		a := 2 * math.Pi * float64(i) / float64(segments)
		x := cx + int(math.Cos(a)*float64(r))
		y := cy + int(math.Sin(a)*float64(r))
		fillRect(img, x-thickness/2, y-thickness/2, thickness, thickness, c)
	}
}

func diamond(img *image.RGBA, cx, cy, r int, c color.RGBA) {
	polygon(img, []image.Point{{cx, cy - r}, {cx + r, cy}, {cx, cy + r}, {cx - r, cy}}, rgba(c, 95))
	line(img, cx, cy-r, cx+r, cy, 2, c)
	line(img, cx+r, cy, cx, cy+r, 2, c)
	line(img, cx, cy+r, cx-r, cy, 2, c)
	line(img, cx-r, cy, cx, cy-r, 2, c)
}

func polygon(img *image.RGBA, points []image.Point, c color.RGBA) {
	if len(points) < 3 {
		return
	}
	minY, maxY := points[0].Y, points[0].Y
	for _, p := range points[1:] {
		minY = min(minY, p.Y)
		maxY = max(maxY, p.Y)
	}
	for y := minY; y <= maxY; y++ {
		var xs []int
		for i, a := range points {
			b := points[(i+1)%len(points)]
			if (a.Y <= y && b.Y > y) || (b.Y <= y && a.Y > y) {
				x := a.X + (y-a.Y)*(b.X-a.X)/(b.Y-a.Y)
				xs = append(xs, x)
			}
		}
		sort.Ints(xs)
		for i := 0; i+1 < len(xs); i += 2 {
			fillRect(img, xs[i], y, xs[i+1]-xs[i]+1, 1, c)
		}
	}
}

func rgba(c color.RGBA, alpha uint8) color.RGBA {
	c.R = uint8(uint16(c.R) * uint16(alpha) / 255)
	c.G = uint8(uint16(c.G) * uint16(alpha) / 255)
	c.B = uint8(uint16(c.B) * uint16(alpha) / 255)
	c.A = alpha
	return c
}

func quantize(src *image.RGBA) *image.Paletted {
	palette := make(color.Palette, 256)
	redGreen := [...]uint8{0, 8, 20, 42, 72, 112, 166, 255}
	blueLevels := [...]uint8{0, 24, 80, 255}
	for i := 0; i < 256; i++ {
		palette[i] = color.RGBA{R: redGreen[(i>>5)&7], G: redGreen[(i>>2)&7], B: blueLevels[i&3], A: 255}
	}
	dst := image.NewPaletted(image.Rect(0, 0, width, height), palette)
	for y := 0; y < height; y++ {
		for x := 0; x < width; x++ {
			var r, g, b uint32
			for sy := 0; sy < scale; sy++ {
				for sx := 0; sx < scale; sx++ {
					cr, cg, cb, _ := src.At(x*scale+sx, y*scale+sy).RGBA()
					r += cr
					g += cg
					b += cb
				}
			}
			r /= scale * scale
			g /= scale * scale
			b /= scale * scale
			ri := nearestLevel(r*255/65535, redGreen[:])
			gi := nearestLevel(g*255/65535, redGreen[:])
			bi := nearestLevel(b*255/65535, blueLevels[:])
			idx := uint8(ri<<5 | gi<<2 | bi)
			dst.SetColorIndex(x, y, idx)
		}
	}
	return dst
}

func nearestLevel(value uint32, levels []uint8) uint32 {
	best, distance := 0, uint32(math.MaxUint32)
	for i, level := range levels {
		d := uint32(math.Abs(float64(value) - float64(level)))
		if d < distance {
			best, distance = i, d
		}
	}
	return uint32(best)
}
