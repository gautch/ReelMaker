import type { FaqEntry, HelpTopic } from './types';

// Help and FAQ text: plain ASCII strings, no markup. The Help drawer renders the blocks; FAQ is exported on its own so
// the home page can reuse it. tests/helpContent.test.ts checks the structure and tests/helpAccuracy.test.ts checks that
// every control is named exactly as the UI names it.

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: 'start', title: 'Getting started',
    blocks: [
      { kind: 'p', text: 'Reel Maker turns a finished track into a short promo video in 9:16 (vertical) or 16:9 (wide). Everything happens in this browser tab: your audio, pictures and videos are never uploaded.' },
      { kind: 'steps', items: [
        'Audio tab: click Choose audio file, or drop your final mix on the box. The app then finds the tempo, the drum hits and the song sections. Watch the Analysis section of the Audio tab: Reading audio, Finding tempo, Finding drum hits, Finding sections, then Done in N s. Until it is done, the Direct tab is off, Export waits, and the KICK, SNARE, HATS and SECTIONS lanes are empty.',
        'Above the preview, pick 9:16 or 16:9 and a clip length: 15s, 30s, 60s or Full (lengths longer than the track are hidden). On the timeline, drag the blue CLIP bar to choose which part of the song you use (there is no bar for Full). The pale blue area is the clip; the red line is the playhead.',
        'Layout tab: pick a layout and a waveform. Text tab: type the title and the artist.',
        'Background tab: add your own images or video clips. Turn on Cut with clips to switch between them on the beat.',
        'Direct tab: the picture moves with the music from the start (the Subtle reaction). Pick Punchy or Heavy for more, or Off for none.',
        'Press Play, or Space, to watch it. Then open the Export tab, pick 9:16, 16:9 or both, click Export and choose a folder. The MP4 files are written to that folder.',
      ] },
      { kind: 'note', text: 'Use Chrome or Edge on a desktop or laptop. Click Save in the header to keep your work as a project file. The project file remembers your files by name and size, so leave them where they are.' },
      { kind: 'p', text: 'The header, from left to right:' },
      { kind: 'bullets', items: [
        'Project name: click it to rename the project (up to 100 characters). The square next to it turns yellow when there are unsaved changes.',
        'Open opens a project file (it asks first if you have unsaved changes). Save writes your project file, the first time to a file you choose, then to the same file. Save as writes it to a new file.',
        'Undo and Redo, with the number of steps you can go back or forward. Point at one to see what it will undo or redo.',
        'The track name and length, then the status: OFFLINE until a track is loaded, then NOMINAL.',
        'Help opens and closes this Help.',
      ] },
      { kind: 'p', text: 'Press ? to open or close this Help (not while you are typing in a field), or click Help in the header. The ? button at the end of the tab row opens the help for the tab you are on.' },
    ],
  },
  {
    id: 'audio', tab: 'audio', title: 'Audio tab',
    blocks: [
      { kind: 'p', text: 'Load your song here. The beat grid, the drum lanes, the sections and the reactions all come from it. The tempo controls appear once a track is loaded.' },
      { kind: 'bullets', items: [
        'Final mix: click Choose audio file or drop a file on the box. WAV, MP3, M4A and FLAC work well. Replace audio swaps the song and keeps your design, your markers and any loaded stems (a notice reminds you to clear stems from another song); the tempo is detected again and the undo history starts over.',
        'Tempo: the big number is the BPM. CONFIDENCE shows how sure the detection is. CHECK THE TEMPO means it is unsure: check that the bar lines on the timeline sit on the kicks. After you change the tempo it reads SET BY YOU.',
        'Half and Double fix a tempo that was found at half or twice the real speed. Set BPM: type a tempo from 40 to 300 and click Apply.',
        'Grid offset: Earlier and Later slide the beat grid in 10 ms steps (hold Shift for 1 ms) until the bar lines sit on the downbeats.',
        'Analysis shows the progress and how long it took. Re-analyze runs the detection again; if you set the tempo yourself it asks before replacing it.',
        'Stems (optional): load the Drums, Bass, Vocals and Other parts of the same mix with Choose, or drop them on their rows. A drums stem with a clear beat is used for the tempo and the drum lanes. Each stem adds a level source on the Direct tab and a Waveform source on the Style tab. Remove takes one out, Clear stems takes them all out.',
      ] },
      { kind: 'note', text: 'The tempo is one steady BPM in 4/4 for the whole song. A song that speeds up or slows down drifts away from the grid.' },
    ],
  },
  {
    id: 'layout', tab: 'layout', title: 'Layout tab',
    blocks: [
      { kind: 'p', text: 'Choose how the text and the waveform sit on the picture.' },
      { kind: 'bullets', items: [
        'Layout: Poster, Headline, Minimal, Vinyl, Editorial, Spec sheet, Caption box, Plain caption, Letterbox or Waveform card. Picking one also sets Position (Style tab) to that layout\'s default.',
        'Waveform: None, Bars, Mirror, Oscilloscope, Dots or Radial. Vinyl always draws its waveform as a ring, and Plain caption has no waveform.',
      ] },
      { kind: 'p', text: 'Every layout works in both shapes. Switch between 9:16 and 16:9 above the preview to check each one.' },
    ],
  },
  {
    id: 'text', tab: 'text', title: 'Text tab',
    blocks: [
      { kind: 'p', text: 'The words on the video. Each layout places them in its own way.' },
      { kind: 'bullets', items: [
        'Small caps line, Track title, Artist, Tempo and Key fill the layout\'s text. The title follows the audio file name until you type your own.',
        'Tempo is filled in from the detected BPM until you type in it. Show tempo and key turns the tempo and key on or off.',
        'Alternate lines: two optional extra titles. Text swap on the Direct tab and Next line markers switch the title to them and back.',
        'Typeface: Grotesk, Condensed, Serif, Mono, Clean or TikTok.',
      ] },
    ],
  },
  {
    id: 'lyrics', tab: 'lyrics', title: 'Lyrics tab',
    blocks: [
      { kind: 'p', text: 'This tab only appears after you click Lyrics next to the project name. A Lyrics project shows the lyrics line by line, with the title and artist in a small block.' },
      { kind: 'bullets', items: [
        'Import LRC reads a standard .lrc file (enhanced word times are kept). It replaces the current lines and asks first if there are any. Export LRC saves the lines back to a .lrc file.',
        'Each row is one line: its start time, its text, and Split (at the cursor), Merge (with the next line) and Delete. Add line at playhead puts an empty line where the playhead is.',
        'Drag a block on the Lyrics lane of the timeline to move a line, or drag its edges to change when it starts and ends. Lines that touch move their shared edge together: hold Alt while you start the drag to pull one away and leave a blank gap.',
        'Glint on a row runs one band of light across that line, once, as soon as it has arrived. It is brighter where the Intensity lane is higher. A line with Glint on has a star on its block in the Lyrics lane.',
        'Title and artist places that block bottom left, bottom centre, at the top, or hides it.',
        'The Intensity lane under the Lyrics lane marks where the lyrics get more intense. Drag on the lane to add a range; its edges snap to lyric lines (hold Alt to place freely). Select a range to set its Level, Fade in, Fade out and Curve, or press Delete. The look follows the curve of the lane while a line is on screen, so a fade eases in or out inside a line, and a bar on each block in the Lyrics lane shows the highest intensity the line reaches. A range cannot go below the Base intensity (the dashed line). To give one phrase its own intensity, split the line and put a range over it.',
        'Drive from drops raises the lines under a drop marker range to the strongest look. It is off until you tick it.',
        'Every change is one undo step.',
      ] },
    ],
  },
  {
    id: 'textstyle', tab: 'textstyle', title: 'Text style tab',
    blocks: [
      { kind: 'p', text: 'This tab only appears in a Lyrics project. It sets how the lyrics look: 3D text in one of seven looks, or flat 2D text (plain or Stamp), each with a Simple state and an Extreme state.' },
      { kind: 'bullets', items: [
        '2D is flat text for captions or as the main event. Choose its font (Inter, Oswald, Merriweather, Montserrat Black, Anton, Lobster, Stardos Stencil or Saira Stencil One) and the Text, Outline, Box and Glow colours. Outline width sets the edge; Box behind text puts a rounded box behind each row, with its own opacity. Glow puts a halo around the lyrics, Light shades the letters from top to bottom and Gloss adds a reflection line. From Simple to Extreme the letters thicken and slant; the heavy fonts mostly slant. The glint of a line sweeps in the Glow colour. Position, Base intensity, transitions and sway work as for 3D. Base extrusion, Camera and Advanced belong to the 3D looks and are hidden. Picking the 3D look you came from gives it back as you left it; picking another starts that one fresh. Either way the 2D settings are dropped. There are no sparkles or light streak.',
        'Stamp is 2D text that starts as worn black stencil ink; every 2D setting still applies. Wear adds speckles, scratches and patches, Overspray a sprayed halo in the Text colour, and both are there in plain 2D too. Flicker makes the worn pattern jump like stop-motion, about eight times a second, in the fine specks and grain while the larger patches hold still, so it does not flash; switched off, each line keeps its own still pattern. Higher intensity wears and sprays more. Choose a Text colour that stands out from your video or stills. Reset look returns to the Stamp start.',
        'Look picks Gold Award, Candy, Fire, Chrome, Dash, Violet or Active. Changing the look starts that look fresh and drops your colour and Advanced changes.',
        'Base intensity blends from the Simple look (0%) to the Extreme look (100%) and is the level every lyric line starts from. Towards Extreme the looks also add sparkles, a light streak (Gold, Chrome and Violet) and a stronger flame (Fire). Dash and Active add depth and glow instead of sparkles. Dash, Violet and Active also have a reflection line across the front of the letters, which follows the Face colour. The Intensity lane on the timeline raises it for the lines it covers.',
        'Base extrusion sets how deep the letters are, from 50% to 250%. It stretches the whole stack of layers, and the Intensity lane still adds depth on top. A new look or Reset look returns it to 100%.',
        'Position places the lyrics in one of nine spots: top, middle or bottom, by left, centre or right. At an edge the front of the letters sits 8% in, and wrapped rows line up on that side; depth and glow can reach into the margin. Size shrinks the text from 100% down to 25%, which makes left, centre and right differ on long lines. Nudge across and Nudge up move it by up to 50% of the frame, and Reset position returns it to middle centre at full size. The light streak follows the text; sparkles stay spread over the frame. It is one setting for the project and both video shapes, and stays when you change looks. The title and artist do not move out of the way, so at the bottom left nudge the lyrics up or change the title placement.',
        'Camera turns the lyrics up to 30 degrees and starts at X -15, a little from below. Drag the cube, type degrees into X (up / down) and Y (left / right), or use the arrow keys on the cube. The cube follows your pointer: drag up to see more of the underside and its stacked layers, or down to see the top. At 0, 0 the text is straight on with no depth showing up or down; the round arrow goes there. It is one setting for the project and stays when you change looks. With the camera turned, a very deep line is drawn a little smaller so it stays inside the frame.',
        'Font changes the typeface of the look. Preset default uses the one the look was made with.',
        'Face, Rim and Body are colour swatches; each recolours every layer of that part, in both Simple and Extreme. Glow recolours the sparkles and the light streak. Reset look returns to the shipped colours and settings.',
        'Show advanced reveals Bevel, Glow, Light and Gloss. Each scales that setting between 50% and 150% of the look.',
        'Long lines wrap onto two or three rows. Every change is one undo step.',
        'Glow only shows over a dark or transparent background for now.',
      ] },
    ],
  },
  {
    id: 'motion', tab: 'motion', title: 'Motion tab',
    blocks: [
      { kind: 'p', text: 'This tab only appears in a Lyrics project. It sets how a lyric line comes in and goes out, and how much the text wobbles. The whole project uses one setting.' },
      { kind: 'bullets', items: [
        'Transition picks a motion for the way in and the way out together: Instant (no motion), Dissolve (fade), Move in (flies in from off screen, the old line just goes), Slide in (a short drift with a fade, in and out), Push (the new line pushes the old one out), Zoom through (grows past you), Rise (floats up with a fade), Pop (springs up) and Flip (turns over). It reads Custom when Show advanced has set a different Enter and Exit.',
        'When one line leaves as the next one comes in, both are on screen for a moment, each at its own intensity.',
        'Show advanced lets you pick Enter and Exit separately, and set Duration (how long a motion takes), Overlap (the exit starts that much before the line ends), Lead-in (the line comes in that much before it starts), Easing (how the motion speeds up and slows down) and Direction (the side Move in, Slide in and Push come from).',
        'Sway sets how much the text gently wobbles: 100% is the look it always had, 0% holds it still.',
        'If you set Lead-in, pair it with Overlap: with Lead-in alone, the next line arrives on top of the one still showing.',
        'Reset puts every motion setting back to its default (Dissolve, half a second). Every change is one undo step.',
      ] },
    ],
  },
  {
    id: 'background', tab: 'background', title: 'Background tab',
    blocks: [
      { kind: 'p', text: 'Your own pictures and video clips behind the text. They stay on this computer.' },
      { kind: 'bullets', items: [
        'Backgrounds: click Choose files, or drop files or a whole folder. Images (PNG, JPEG, WebP, GIF, BMP, AVIF) and videos (MP4, MOV, M4V, WebM, MKV) work if this browser can open them. Click a tile to show it.',
        'Drag on the preview to choose which part of the picture stays in view. There is one framing per shape (9:16 and 16:9), shared by every background and every cut clip. After a drag, Reset focus 9:16 (or 16:9) puts it back.',
        'Selected: Tags (comma separated) let you filter the tiles with the tag chips. For a video, In (s) and Out (s) set the part of the clip that is used. Remove from bin takes the file out of the project.',
        'Cuts: turn on Cut with clips to switch between clips (with an empty pool it adds every file). The + in the corner of a tile adds it to the pool and the minus takes it out (the number shows its place); Add all clips adds every file and Clear pool empties it.',
        'Cut every: Beat, 2 beats, Bar, 2 bars, 4 bars, Kick, Snare or Markers (only at the Cut markers on the timeline; Cut markers also cut with the other choices). Minimum gap keeps cuts apart.',
        'Order: Sequence or Shuffle (Re-shuffle deals a new order). Playback: Keep running (clips follow the song clock) or Restart at each cut (each clip starts from its beginning).',
        'Direction (shown once the bin has a video): Flip direction plays the video backwards and forwards, flipping at the moments set by Flip every, with its own Minimum gap. The FLIPS lane on the timeline shows the reversed stretches.',
      ] },
      { kind: 'note', text: 'Cuts and flips on the beat grid need a tempo; on Kick or Snare they need the analysis. Reversed video can look steppy in the preview, but the export is exact.' },
    ],
  },
  {
    id: 'style', tab: 'style', title: 'Style tab',
    blocks: [
      { kind: 'bullets', items: [
        'Accent: the highlight colour of the layout and the played part of the waveform. Pick a swatch or a custom colour.',
        'Text colour: the colour of the text and of the unplayed part of the waveform. Dark colours suit light footage; layouts with a panel behind the text then make the panel light.',
        'Waveform height: Rest sets the height of the quietest bars and Peak the loudest. Reset puts both back.',
        'Waveform source: draw the waveform from the Mix or from one loaded stem.',
        'Adjust: Darken (a dark layer over the background), Text size and Position (top, center or bottom).',
      ] },
      { kind: 'p', text: 'Adjust settings are shared by both shapes. Override for 9:16 (or 16:9) gives the shape on screen its own value, marked OVERRIDE; Reset 9:16 goes back to the shared value.' },
    ],
  },
  {
    id: 'direct', tab: 'direct', title: 'Direct tab',
    blocks: [
      { kind: 'p', text: 'Reactions make the picture move with the music. They need the analysis, so load a track first.' },
      { kind: 'bullets', items: [
        'Reaction: Off, Subtle, Punchy or Heavy. Changing anything below makes it CUSTOM; picking a preset then asks before replacing your edits.',
        'Each card is one dial: Overlay darkness, Flash, Zoom punch, Text scale, Waveform response and Text nudge. The bar next to the name shows how much it moves right now. BASE on Overlay darkness is the Darken value from the Style tab that the reaction adds to.',
        'Source picks what drives the dial: Kick, Snare, Hat, Low energy, Mid energy, High energy, Beat phase, Bar phase or Marker (a pulse on every point marker in the clip). Drums level, Bass level, Vocals level and Other level appear when that stem is loaded. Off removes the source.',
        'Amount sets how strong it is and Release how long it takes to settle back. Advanced adds Curve (Linear, Ease or Exponential), Attack, Threshold and Invert.',
        '+ Add source stacks another source on the same dial; Remove takes one away.',
        'Text swap: Off, Every bar, Every 2 bars or Each kick switches the title between your alternate lines. It shows once you have typed an alternate line on the Text tab.',
      ] },
    ],
  },
  {
    id: 'export', tab: 'export', title: 'Export tab',
    blocks: [
      { kind: 'p', text: 'Render the clip to MP4 files on your computer.' },
      { kind: 'bullets', items: [
        'Clip shows what will be rendered. Change it with the clip length above the preview and the CLIP bar on the timeline.',
        'Shapes: 9:16 (1080 x 1920) and 16:9 (1920 x 1080); pick one or both. Each shape is its own file. File name is filled in from the title, the shape and the length, and you can change it.',
        'Quality: 30 fps or 60 fps. Fade out (on at first) fades the sound out over the last half second.',
        'Export asks for a folder and writes the files there. The bar shows the frame count, the size so far, the time spent and about how long is left. Cancel stops it: the file being written is not kept, but with both shapes a shape that already finished stays in the folder, and the notice names it.',
        'Export waits until the analysis has finished.',
      ] },
      { kind: 'note', text: 'Keep this tab visible and the computer awake during a long render (the app asks the browser to keep the screen on). With video backgrounds a line says Fast video decode: N of M clips; the FAQ explains it.' },
    ],
  },
  {
    id: 'timeline', title: 'Timeline and markers',
    blocks: [
      { kind: 'p', text: 'The timeline under the preview shows the whole song. The blue area is the clip that will be exported; the red line is the playhead.' },
      { kind: 'bullets', items: [
        'MIX: the waveform. Click or drag on it to move the playhead. Ctrl + mouse wheel zooms, the wheel scrolls, and Zoom in, Zoom out and Fit change the view. When zoomed in, the strip at the bottom shows the whole song.',
        'GRID: None, Bars or Beats lines from the tempo. The CLIP bar moves the clip; with a tempo it snaps to whole bars.',
        'SECTIONS: the parts the analysis found (intro, verse, build, drop, chorus, break, outro). CUTS and FLIPS appear when cuts or direction flips are on.',
        'KICK, SNARE and HATS: the detected drum hits. Mute only hides a lane; the video does not change.',
        'Stems: this button in the timeline header shows or hides the waveforms of loaded stems.',
        'Markers: this button in the timeline header shows or hides the Markers rows. A Lyrics project starts with them hidden, a Reel project with them shown. Hiding them does not remove markers: they keep working, but you cannot add or edit them (or use the M and bracket keys) until you show the rows again.',
        'Player: Play or Pause, Section start (back to the start of this section; within a second of a section start it goes to the one before), Previous marker and Next marker. The time on the right counts from the start of the clip, which sits on a bar line, so it can differ a little from the marker times below the lane, which count from the start of the song.',
      ] },
      { kind: 'p', text: 'Markers are your own cues on the MARKERS lane. Choose a Type in the bar above the lane, then:' },
      { kind: 'bullets', items: [
        'Click the lane to place a marker. It snaps to the nearest beat when there is a tempo; hold Alt to place it exactly where you click.',
        'Drag on an empty part of the lane to draw a range. A drag always makes a Range, whatever Type is chosen, with the State last picked for Range (Breakdown at first). Drag a marker to move it, or the ends of a range to resize it.',
        'M drops a marker of the chosen type at the playhead. [ and ] jump to the previous and next marker in the clip.',
        'Click a marker to select it. Below the lane you can change its action, state or label, type its time in seconds, or Delete it (the Delete key works too). Escape deselects.',
        'Use detected sections copies the SECTIONS lane into section markers. It asks before replacing your own.',
      ] },
      { kind: 'p', text: 'What the colours on the timeline mean:' },
      { kind: 'table', columns: ['Colour', 'Meaning'], rows: [
        ['Red line', 'The playhead.'],
        ['Pale blue area, blue bar', 'The clip that is exported, and the CLIP bar that moves it.'],
        ['Black and grey waveform', 'Black inside the clip, grey outside it. Grey lines are bars (darker) and beats (lighter).'],
        ['SECTIONS', 'Light grey: intro, verse, outro. Mid grey: build, break. Yellow: drop, chorus.'],
        ['Drum lanes', 'Red ticks are kicks, blue ticks snares, grey ticks hats. Stronger hits are drawn more solid.'],
        ['CUTS and FLIPS', 'Blue ticks at each cut or flip; on FLIPS the pale blue stretches play backwards.'],
        ['Point markers', 'A line with a flag: yellow Flash, red Cut, black Punch, blue Next line, grey Blank.'],
        ['Range markers', 'Blue bands with the state name; Fade to white, Fade from white and Hold white are grey.'],
        ['Section markers', 'Light grey bands with a black start line and the name. Faint black lines are the detected section starts.'],
        ['Faded markers', 'Outside the clip: they have no effect.'],
      ] },
      { kind: 'table', columns: ['Type', 'What it does'], rows: [
        ['Flash', 'A quick brightening that fades out.'],
        ['Cut', 'A hard cut to the next clip when Cut with clips is on.'],
        ['Punch', 'A quick zoom that eases back.'],
        ['Next line', 'Switches the title to the next alternate line from the Text tab, and back to the title after the last one.'],
        ['Blank', 'Hides the text, waveform and layout shapes for a moment, then fades them back.'],
        ['Section', 'Names a part of the song. Section start jumps between them.'],
        ['Range', 'Changes the look for a stretch of time. Pick its State next to Type, or change it later below the lane.'],
      ] },
      { kind: 'table', columns: ['Range state', 'Look'], rows: [
        ['Breakdown', 'Darker, a quieter waveform and slightly smaller text.'],
        ['Drop', 'Brighter, a little zoom and bigger text.'],
        ['Blackout', 'The background goes fully black.'],
        ['Freeze', 'Stops the reactions and the Flash, Punch and Blank markers for the stretch.'],
        ['Spotlight', 'Darker, with a bigger waveform and bigger text.'],
        ['Fade to black', 'Fades to black across the whole range.'],
        ['Fade from black', 'Starts black and fades in across the range.'],
        ['Fade to white', 'Fades to white across the whole range.'],
        ['Fade from white', 'Starts white and fades in across the range.'],
        ['Hold black', 'Fully black for the whole range.'],
        ['Hold white', 'Fully white for the whole range.'],
      ] },
      { kind: 'note', text: 'Markers outside the clip are greyed out and have no effect. Ranges ease in and out over a quarter of a beat; fades and holds have no ramp. Where ranges overlap, the look of the one that starts later wins; the fades and holds only add black or white on top and keep the look of the range they sit in. Text and waveform stay on top of Blackout, the fades and the holds, so with white text, Fade to white and Hold white hide the text: use a dark Text colour or keep them short.' },
    ],
  },
  {
    id: 'shortcuts', title: 'Keyboard shortcuts',
    blocks: [
      { kind: 'table', columns: ['Key', 'What it does'], rows: [
        ['Space', 'Play or pause'],
        ['Left / Right arrow', 'Move the playhead 0.5 s back or forward'],
        ['Shift + Left / Right arrow', 'Move the playhead 5 s'],
        ['M', 'Drop a marker of the chosen type at the playhead'],
        ['[ and ]', 'Jump to the previous or next marker in the clip and select it'],
        ['Delete', 'Delete the selected marker'],
        ['Esc', 'Close Help; when Help is closed, deselect the marker'],
        ['Ctrl + Z', 'Undo'],
        ['Ctrl + Shift + Z or Ctrl + Y', 'Redo'],
        ['?', 'Open or close Help'],
        ['Alt + click or drag', 'Place or move a marker without snapping to the beat'],
        ['Shift + click', 'On Earlier or Later: move the grid by 1 ms instead of 10 ms'],
        ['Ctrl + mouse wheel', 'Zoom the timeline'],
      ] },
      { kind: 'note', text: 'While you type in a text field the keys type instead, and Ctrl + Z undoes your typing. Space and the arrow keys also wait while a button or slider has focus. During an export only Esc (to close Help) works. On a Mac, use Cmd instead of Ctrl for undo and redo.' },
      { kind: 'note', text: 'On keyboard layouts where ? needs AltGr, the ? key may not open Help: use the Help button in the header instead.' },
    ],
  },
  {
    id: 'faq', title: 'FAQ',
    blocks: [{ kind: 'p', text: 'Short answers to common questions.' }],
  },
];

export const FAQ: FaqEntry[] = [
  {
    id: 'export-time', question: 'Why does an export take a while?',
    answer: [
      { kind: 'p', text: 'Every frame is drawn at full size (1080 x 1920 or 1920 x 1080) and encoded in your browser, 30 or 60 times for each second of video. Image backgrounds are quick. Video backgrounds take longer because each frame of the clip has to be read.' },
      { kind: 'p', text: 'With video backgrounds, the line Fast video decode: N of M clips says how many clips were read the fast way. Clips on the slower seek path are listed after Seek path with the reason; they still export correctly. Keep the tab visible: a hidden tab can slow the render down.' },
    ],
  },
  {
    id: 'slow-path', question: 'Why does a video clip use the slow path?',
    answer: [
      { kind: 'p', text: 'The fast path reads H.264 video in MP4, M4V or MOV files. A clip uses the seek path instead when it is another format (such as WebM or MKV), another codec (such as HEVC from a phone set to high efficiency), a rotated phone video, a file with an unusual edit list (more than one edit, or a speed change; the usual single edit from a phone or editor stays fast), a fragmented MP4, or when the browser cannot decode it this way.' },
      { kind: 'note', text: 'For the fastest export, save your clips from your editor or converter as H.264 MP4.' },
    ],
  },
  {
    id: 'files-browsers', question: 'Which files and browsers work?',
    answer: [{ kind: 'bullets', items: [
      'Browser: Chrome or Edge on a desktop or laptop. Opera opens the app but cannot open the export folder. Other browsers miss the folder picker or the video encoder the app needs and show an Unsupported browser page.',
      'Audio: WAV, MP3, M4A and FLAC work well. AAC, OGG, Opus, AIFF and WebM audio work when the browser can decode them.',
      'Images: PNG, JPEG, WebP, GIF, BMP and AVIF.',
      'Video: MP4, MOV, M4V, WebM and MKV, when the browser can play them. H.264 MP4 exports fastest.',
      'Exports are MP4 files with H.264 video and AAC sound.',
    ] }],
  },
  {
    id: 'where-files', question: 'Where do my exported files go?',
    answer: [{ kind: 'p', text: 'Into the folder you pick after clicking Export, with the names shown under File name (for example your-track_9x16_30s.mp4). A file with the same name in that folder is replaced. Save writes your project file (.mvproj.json) wherever you choose.' }],
  },
  {
    id: 'uploads', question: 'Is anything uploaded?',
    answer: [{ kind: 'p', text: 'No. The app runs entirely in your browser. Your audio, stems, pictures, videos, projects and exports stay on this computer, and there is no account. The browser\'s own storage keeps a draft of your session and where the files you opened are.' }],
  },
  {
    id: 'tempo-off', question: 'Why is the tempo a little off, and how do I fix it?',
    answer: [
      { kind: 'p', text: 'The detector finds one steady tempo for the whole song. It can land on half or double the real speed, or slightly off (146.8 instead of 148, for example), and a song that changes speed cannot follow one grid. Check that the bar lines sit on the kicks across the song, then on the Audio tab:' },
      { kind: 'steps', items: [
        'Half or Double when the tempo is about half or twice what it should be.',
        'Set BPM: type the real tempo and click Apply.',
        'Grid offset: Earlier or Later until the bar lines sit on the downbeats (hold Shift for 1 ms steps).',
      ] },
      { kind: 'p', text: 'Re-analyze asks before it replaces a tempo you set.' },
    ],
  },
  {
    id: 'markers-ranges', question: 'What do the markers and range states do?',
    answer: [{ kind: 'p', text: 'Point markers fire at one moment: Flash, Cut, Punch, Next line and Blank. Range markers change the look for a stretch: Breakdown, Drop, Blackout, Freeze, Spotlight, the four fades and the two holds. Section markers name parts of the song. Timeline and markers in this Help lists what each one does.' }],
  },
  {
    id: 'undo', question: 'What does undo cover?',
    answer: [
      { kind: 'p', text: 'Undo and Redo (in the header and above the markers, or Ctrl + Z and Ctrl + Shift + Z) step through your last 100 changes to the project: layout, text, colours, Adjust settings, reactions, cuts, the clip, tempo changes you make, markers, the chosen background and its framing.' },
      { kind: 'p', text: 'It does not cover loading audio or stems, adding or removing files in the background bin (removing a file also takes it out of the cut pool and the background, and that cannot be undone), tags and In and Out points, the 9:16 or 16:9 view, the grid, the project name or the export settings. Opening a project or loading new audio starts a fresh history, and undo is off during an export.' },
    ],
  },
  {
    id: 'restore', question: 'What is the Restore prompt?',
    answer: [
      { kind: 'p', text: 'While you work, the app keeps a draft of your unsaved session in this browser, a couple of seconds after each change. If the tab closes before you save, the next start shows Restore your last session? with the draft\'s name and time.' },
      { kind: 'bullets', items: [
        'Restore brings the draft back. The browser may ask you to allow access to your files again, or the Relink files window may ask you to find them.',
        'Discard deletes the drafts.',
      ] },
      { kind: 'p', text: 'Drafts are kept for 14 days (the newest 10). Saving a project file is still the safe copy.' },
    ],
  },
  {
    id: 'moved-files', question: 'What happens when I move or rename my files?',
    answer: [
      { kind: 'p', text: 'A project file lists your audio, stems and background files by name and size; it does not contain them. When you open it, the app looks for the files it remembers. If some cannot be found, the Relink files window lists them:' },
      { kind: 'bullets', items: [
        'Locate folder picks a folder and searches it, and the folders inside it, for the missing files.',
        'Allow access lets the browser read the files it remembers again.',
        'Pick file chooses one file by hand; Skip leaves a clip or stem out. A file with the right name but another size asks first: Use it or No.',
        'If the track is missing, locate it, or click Use a different track to keep the look and start fresh with a new song.',
        'Open project opens it once the track is found. Cancel closes the window without opening.',
      ] },
    ],
  },
  {
    id: 'lyrics-start', question: 'How do I get lyrics into a video?',
    answer: [{ kind: 'steps', items: [
      'Click Lyrics next to the project name. The Lyrics tab appears.',
      'Load your song on the Audio tab.',
      'On the Lyrics tab, click Import LRC and pick a .lrc file, or click Add line at playhead and type each line yourself.',
      'Play the song and fix any timing on the Lyrics lane of the timeline.',
    ] }],
  },
  {
    id: 'lyrics-timing', question: 'How do I fix the timing of a line?',
    answer: [{ kind: 'bullets', items: [
      'Drag its block on the Lyrics lane to move it, or drag an edge to change when it starts or ends.',
      'Lines that touch move their shared edge together. Hold Alt while you start the drag to pull them apart and leave a gap.',
      'Split cuts a row in two at the text cursor. Merge joins it with the next row.',
      'Ctrl + Z undoes a change.',
    ] }],
  },
  {
    id: 'export-fails', question: 'Why does Export do nothing or fail?',
    answer: [
      { kind: 'p', text: 'Use Chrome or Edge on a desktop or laptop. Opera does not work: it can look as if you picked a folder, but nothing is written.' },
      { kind: 'p', text: 'Export needs a folder it may save into. If you see Nothing was exported, click Export again, pick an ordinary folder you made yourself and allow the browser to save changes to it. Browsers refuse some folders, such as system folders.' },
    ],
  },
  {
    id: 'lyrics-slow', question: 'Why is a lyric preview or export slow?',
    answer: [
      { kind: 'p', text: 'Lyrics are drawn as lit 3D letters, frame by frame. The preview can stutter on a slower graphics card. The export draws every frame, so preview stutter does not end up in the file.' },
      { kind: 'p', text: 'For a long song, keep the tab visible and the computer awake. Exporting both 9:16 and 16:9 renders the video twice; pick one shape if you only need one.' },
    ],
  },
  {
    id: 'green-screen', question: 'Can I key the lyrics over another video?',
    answer: [{ kind: 'bullets', items: [
      'Green screen: add a plain pure green image on the Background tab. Set Darken on the Style tab to 0, pick Off under Reaction on the Direct tab, and leave out Flash, Breakdown, Spotlight, Blackout and fade markers, so the green stays pure. Key out the green in your video editor.',
      'The glow around the letters does not key cleanly out of green.',
      'To keep the glow, use a plain black image instead and put the video over your footage with the Screen or Add blend mode.',
    ] }],
  },
  {
    id: 'website-storage', question: 'Where are my drafts and projects kept?',
    answer: [
      { kind: 'p', text: 'Session drafts are kept in the storage of the browser you are using, for this web address only. Clearing the browser data removes them, and they do not follow you to another computer, browser or address.' },
      { kind: 'p', text: 'Click Save to write a project file you keep yourself. Keep your audio and background files too: the project file does not contain them.' },
    ],
  },
];
