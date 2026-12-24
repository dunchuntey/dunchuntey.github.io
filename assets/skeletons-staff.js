// Staff notation, playback and the compare view for the skeleton tool.
// Needs VexFlow (skeletons.html) and window.skeletons (skeletons.js).
// Colours come from the CSS variables --sk-ink (staff lines), --sk-note (notes),
// --sk-sel (selected notes, on the staff and the tab) and --sk-back (main.scss).
(function () {
  "use strict";

  var SOUNDS = {
    // Each sound is a mix of partials: [pitch ratio, level, decay, detune in cents].
    // decay (optional) is how much of the note's length that partial lasts (1 = all);
    // detune is optional. attack and length are in seconds. release (optional) makes
    // the note hold its level and fade only at the end. filter (optional) is a low-pass
    // in Hz, and level scales the loudness.
    muted: { label: "Muted pluck", damping: 0.494, length: 1.2, level: 1 },
    // A muted plucked string: damping is how fast the string loses its tone (lower is
    // shorter), length is how long the note is rendered, level is its loudness.
    tone: { label: "Plain tone", shape: "triangle", partials: [[1, 1]], attack: 0.02, length: 1.6 },
    marimba: {
      label: "Marimba", shape: "sine", attack: 0.003, length: 1.1, level: 1.6,
      partials: [[1, 1, 1], [4, 0.5, 0.25], [9.9, 0.12, 0.1]],
    },
    epiano: {
      label: "E. piano", shape: "sine", attack: 0.004, length: 2.2,
      partials: [[1, 1, 1], [2, 0.35, 0.6], [3, 0.12, 0.4], [7.1, 0.25, 0.1]],
    },
    organ: { label: "Organ", shape: "sine", partials: [[1, 1], [2, 0.6], [3, 0.4], [4, 0.25]], attack: 0.03, length: 2 },
    strings: {
      label: "Sustained strings", shape: "sawtooth", attack: 0.25, length: 2.4, release: 0.5,
      filter: 2200, level: 0.8,
      partials: [[1, 1, 1, -7], [1, 1, 1, 0], [1, 1, 1, 7]],
    },
  };

  var OCTAVES = 2;     // how far the sound can be moved up or down, in octaves

  var settings = load();
  var data = null;     // {notes, line} of the skeleton on show
  var selected = [];   // numbers of the notes picked by clicking
  var origin = null;   // where "Back" returns to after opening a comparison
  var plan = null;     // the voicing to use for each triad, once the list is ordered
  var audio = null;
  var host, status, watcher, playChordButton;
  var tabText = "";    // the tab as the program printed it.

  function load() {
    var saved = {};
    try {
      saved = JSON.parse(localStorage.getItem("sk-staff") || "{}");
    } catch (error) {}
    return {
      layout: saved.layout || "concert",
      sound: SOUNDS.hasOwnProperty(saved.sound) ? saved.sound : "tone",
      view: saved.view || "both",
      octave: Math.max(-OCTAVES, Math.min(OCTAVES, Math.round(Number(saved.octave) || 0))),
    };
  }

  function save() {
    try {
      localStorage.setItem("sk-staff", JSON.stringify(settings));
    } catch (error) {}
  }

  function $(id) {
    return document.getElementById(id);
  }

  function make(tag, text, props) {
    var element = document.createElement(tag);
    if (text) {
      element.textContent = text;
    }
    return Object.assign(element, props || {});
  }

  function clear(element) {
    while (element.firstChild) {
      element.removeChild(element.firstChild);
    }
  }

  function button(label, action) {
    var element = make("button", label, { type: "button" });
    element.addEventListener("click", action);
    return element;
  }

  // ---- Keep the scroll position ------------------------------------------------

  function keepScroll() {
    var x = window.scrollX, y = window.scrollY;
    requestAnimationFrame(function () { window.scrollTo(x, y); });
  }
  document.addEventListener("click", keepScroll, true);
  document.addEventListener("change", keepScroll, true);

  // ---- Controls ---------------------------------------------------------------

  // A button that opens a floating menu; it closes when you click elsewhere.
  // appendChild puts a choice into the menu.
  function dropdown(title) {
    var details = make("details", "", { className: "sk-display" });
    details.appendChild(make("summary", title));
    var pop = make("div", "", { className: "sk-pop" });
    details.appendChild(pop);
    details.addEventListener("toggle", function () {
      if (!details.open) {
        return;
      }
      if (window.innerWidth <= 800) {
        pop.style.top = (details.getBoundingClientRect().bottom + 4) + "px";
      } else {
        pop.style.top = "";
      }
    });
    document.addEventListener("click", function (event) {
      if (details.open && !details.contains(event.target)) {
        details.open = false;
      }
    });
    return {
      details: details,
      appendChild: function (element) { pop.appendChild(element); },
    };
  }

  // A menu that is just a list of choices (no further dropdown inside): pressing
  // one picks it and puts the menu away. closeMenu puts the menu away.
  function listChoice(key, options, closeMenu) {
    var list = make("span", "", { className: "sk-list" });
    var items = options.map(function (option) {
      var item = button(option[1], function () {
        settings[key] = option[0];
        save();
        mark();
        closeMenu();
      });
      list.appendChild(item);
      return { value: option[0], element: item };
    });
    function mark() {
      items.forEach(function (item) {
        item.element.classList.toggle("sk-on", settings[key] === item.value);
      });
    }
    mark();
    return list;
  }

  // Small -1 and +1 buttons that move the sound up or down by an octave.
  function octaveRow() {
    var row = make("span", "", { className: "sk-octave" });
    var label = make("span", "");
    var down = button("-1", function () { shift(-1); });
    var up = button("+1", function () { shift(1); });
    function show() {
      label.textContent = "Octave " + (settings.octave > 0 ? "+" : "") + settings.octave;
      down.disabled = settings.octave <= -OCTAVES;
      up.disabled = settings.octave >= OCTAVES;
    }
    function shift(by) {
      settings.octave = Math.max(-OCTAVES, Math.min(OCTAVES, settings.octave + by));
      save();
      show();
    }
    row.appendChild(down);
    row.appendChild(label);
    row.appendChild(up);
    show();
    return row;
  }

  // Makes a menu in the page (a details element with a .sk-pop in it) float:
  // it closes on a click elsewhere, and onOpen runs each time it opens.
  function floatMenu(details, onOpen) {
    details.addEventListener("toggle", function () {
      if (!details.open) {
        return;
      }
      var pop = details.querySelector(".sk-pop");
      pop.style.top = window.innerWidth <= 800
        ? (details.getBoundingClientRect().bottom + 4) + "px"
        : "";
      onOpen();
    });
    document.addEventListener("click", function (event) {
      if (details.open && !details.contains(event.target)) {
        details.open = false;
      }
    });
  }

  function choice(key, label, options) {
    var row = make("span", "", { className: "sk-field" });
    var select = make("select");
    options.forEach(function (option) {
      var item = make("option", option[1]);
      item.value = option[0];
      select.appendChild(item);
    });
    select.value = settings[key];
    select.addEventListener("change", function () {
      settings[key] = select.value;
      save();
      draw();
    });
    row.appendChild(make("span", label + " "));
    row.appendChild(select);
    return row;
  }

  function build() {
    document.head.appendChild(make("style", [
      "#sk-staff { padding: 0.5rem; border-radius: 4px; overflow-x: auto; background: var(--sk-back, #00665A); }",
      "#sk-staff svg * { fill: var(--sk-ink, #AAF0BE); stroke: var(--sk-ink, #AAF0BE); }",
      "#sk-staff svg .vf-stavenote * { fill: var(--sk-note, #E1AAF0); stroke: var(--sk-note, #E1AAF0); }",
      "#sk-staff svg .sk-sel * { fill: var(--sk-sel, #FFE9A6); stroke: var(--sk-sel, #FFE9A6); }",
      "#sk-staff svg .sk-blink * { fill: var(--sk-sel, #FFE9A6); stroke: var(--sk-sel, #FFE9A6); }",
      "#sk-staff svg .sk-sel.sk-blink * { fill: var(--sk-note, #E1AAF0); stroke: var(--sk-note, #E1AAF0); }",
      "#skeletons-app #sk-tab .sk-blink { color: var(--sk-sel, #FFE9A6); font-weight: bold; }",
      "#skeletons-app #sk-tab .sk-tabsel.sk-blink { color: inherit; }",
      "#sk-staff svg .sk-hit { fill: transparent; stroke: none; cursor: pointer; pointer-events: all; }",
      "#sk-staff svg .sk-hit:hover { fill: rgba(170, 240, 190, 0.18); }",
      "#sk-play { display: flex; flex-wrap: wrap; align-items: center; position: relative; }",
      // The chord prompt floats just under the play buttons: it takes no room.
      "#sk-chord-hint { position: absolute; left: 0; top: 100%; margin-top: 0.15rem; z-index: 5;",
      "  max-width: calc(100vw - 2rem); padding: 0.2rem 0.6rem; border-radius: 3px; font-size: 0.9rem;",
      "  background: #003933; color: #E1AAF0; border: 1px solid #E1AAF0;",
      "  pointer-events: none; opacity: 0; transform: translateY(-4px);",
      "  transition: opacity 0.25s ease, transform 0.25s ease; }",
      "#sk-chord-hint.sk-hint-on { opacity: 1; transform: none; }",
      "@media (prefers-reduced-motion: reduce) { #sk-chord-hint { transition: none; transform: none; } }",
      "#sk-play .sk-field { display: inline-block; margin: 0 0 0.3rem 1rem; white-space: nowrap; }",
      "#sk-chord { display: flex; flex-wrap: wrap; align-items: center; gap: 0.8rem; margin: 0.3rem 0; min-height: 2.2rem; }",
      "#sk-chord button { margin: 0; }",
      "#sk-chord span { flex: 1; }",
      "#skeletons-app .sk-octave { display: flex; align-items: center; justify-content: space-between; gap: 0.4rem; color: #003933; }",
      "#skeletons-app .sk-octave button { font-size: 0.8rem; padding: 0.1rem 0.45rem; }",
    ].join("\n")));
    var play = $("sk-play");
    // Three groups with a separator between them: Play, Play chord and Stop; then
    // the Nature button (already in the page); then Sound and Options.
    var transport = make("span", "", { className: "sk-group" });
    play.insertBefore(transport, $("sk-nature"));
    var playButton = button("Play", playLine);
    playButton.innerHTML = '<svg viewBox="0 0 10 10" width="0.7em" height="0.7em" aria-hidden="true" focusable="false" style="margin-right: 0.3em;"><path d="M1 0.5L9 5L1 9.5Z" fill="currentColor"/></svg>Play';
    transport.appendChild(playButton);
    // Greyed out until notes are chosen; pressed then, it shows the prompt.
    playChordButton = button("Play chord", function () {
      if (!selected.length) {
        hint.classList.add("sk-hint-on");
        return;
      }
      hint.classList.remove("sk-hint-on");
      playChord(selected);
    });
    playChordButton.classList.add("sk-idle");
    playChordButton.setAttribute("aria-disabled", "true");
    transport.appendChild(playChordButton);
    var hint = make("span", "Click notes on staff or tab to make a chord.", { id: "sk-chord-hint" });
    hint.setAttribute("role", "status");
    play.appendChild(hint);
    // Anything else pressed puts the prompt away.
    function hideHint(event) {
      if (!event || !playChordButton.contains(event.target)) {
        hint.classList.remove("sk-hint-on");
      }
    }
    document.addEventListener("click", hideHint);
    document.addEventListener("keydown", function () { hideHint(); });
    transport.appendChild(button("Stop", stopAll));
    // Two floating menus on the play row: Sound, then Display.
    var sound = dropdown("");
    // The button names the sound in use. Every name sits in the button, stacked,
    // and only the current one shows, so the button never changes size.
    var sizer = make("span", "", { className: "sk-sizer" });
    var names = {};
    Object.keys(SOUNDS).forEach(function (id) {
      names[id] = make("span", SOUNDS[id].label);
      sizer.appendChild(names[id]);
    });
    function showSound() {
      Object.keys(names).forEach(function (id) {
        names[id].classList.toggle("sk-now", settings.sound === id);
      });
    }
    showSound();
    var soundButton = sound.details.querySelector("summary");
    soundButton.textContent = "";
    soundButton.appendChild(sizer);
    sound.appendChild(listChoice("sound", Object.keys(SOUNDS).map(function (id) {
      return [id, SOUNDS[id].label];
    }), function () {
      showSound();
      sound.details.open = false;
    }));
    sound.appendChild(octaveRow());
    var menus = make("span", "", { className: "sk-group" });
    play.appendChild(menus);
    menus.appendChild(sound.details);
    var display = dropdown("Options");
    display.appendChild(choice("layout", "Staff", [
      ["guitar", "Treble clef 8vb"], ["concert", "Grand staff"],
    ]));
    display.appendChild(choice("view", "Show", [
      ["both", "Notation and tab"], ["staff", "Notation only"], ["tab", "Tab only"],
    ]));
    // The start note, length, grouping and symbols choices live in this menu too.
    var rows = $("sk-option-rows");
    rows.hidden = false;
    display.appendChild(rows);
    menus.appendChild(display.details);
    host = make("div", "", { id: "sk-staff" });
    $("sk-staff-box").appendChild(host);
    var chord = make("p", "", { id: "sk-chord" });
    status = make("span", "");   // keeps "Clear selection" at the right
    chord.appendChild(status);
    chord.appendChild(button("Clear selection", function () { selected = []; update(); }));
    chord.lastChild.id = "sk-clear";
    var dock = document.querySelector(".sk-dock");
    dock.insertBefore(chord, dock.firstChild);
  }

  // ---- Staff ------------------------------------------------------------------

  function keyOf(note, shift) {
    var octave = Math.floor(note.pitch / 12) - 1 + shift;
    return note.name.charAt(0).toLowerCase() + note.name.slice(1) + "/" + octave;
  }

  function drawSystem(VF, ctx, indices, y, width, concert) {
    var treble = new VF.Stave(10, y + 10, width - 20);
    treble.addClef("treble", "default", concert ? undefined : "8vb");
    treble.setContext(ctx).draw();
    var bass = null;
    if (concert) {
      bass = new VF.Stave(10, y + 100, width - 20);
      bass.addClef("bass");
      bass.setContext(ctx).draw();
      new VF.StaveConnector(treble, bass).setType("brace").setContext(ctx).draw();
      new VF.StaveConnector(treble, bass).setType("singleLeft").setContext(ctx).draw();
    }
    var upper = [], lower = [], placed = [];
    indices.forEach(function (i) {
      var note = data.notes[i];
      var low = concert && note.pitch < 60;
      var shown = new VF.StaveNote({
        clef: low ? "bass" : "treble",
        keys: [keyOf(note, concert ? 0 : 1)],
        duration: "q",
        auto_stem: true,
        autoStem: true,
      });
      if (note.name.length > 1) {
        shown.addModifier(new VF.Accidental(note.name.slice(1)), 0);
      }
      placed.push({ shown: shown, index: i });
      upper.push(low ? new VF.GhostNote({ duration: "q" }) : shown);
      if (concert) {
        lower.push(low ? shown : new VF.GhostNote({ duration: "q" }));
      }
    });
    function voice(notes) {
      return new VF.Voice({ num_beats: notes.length, beat_value: 4 })
        .setStrict(false)
        .addTickables(notes);
    }
    var voices = [voice(upper)].concat(concert ? [voice(lower)] : []);
    var formatter = new VF.Formatter();
    voices.forEach(function (item) { formatter.joinVoices([item]); });
    formatter.format(voices, width - 110);
    voices[0].draw(ctx, treble);
    if (concert) {
      voices[1].draw(ctx, bass);
    }
    placed.forEach(function (item) {
      var element = item.shown.getSVGElement();
      if (!element) {
        return;
      }
      element.setAttribute("data-note", item.index);
      if (selected.indexOf(item.index) !== -1) {
        element.classList.add("sk-sel");
      }
      // An invisible, larger box over the note is what gets clicked.
      var box = element.getBBox();
      if (!box.width) {
        return;
      }
      var hit = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      hit.setAttribute("class", "sk-hit");
      hit.setAttribute("x", box.x - 7);
      hit.setAttribute("y", box.y - 9);
      hit.setAttribute("width", box.width + 14);
      hit.setAttribute("height", box.height + 18);
      hit.addEventListener("click", function () { toggle(item.index); });
      element.ownerSVGElement.appendChild(hit);
    });
  }

  function draw() {
    if (!data) {
      return;
    }
    $("sk-output").dataset.view = settings.view;
    host.style.minHeight = host.offsetHeight + "px";  // the page must not shrink
    clear(host);
    if (typeof Vex === "undefined") {
      host.textContent = "The staff notation library could not load.";
      host.style.minHeight = "";
      return;
    }
    var VF = Vex.Flow;
    var concert = settings.layout === "concert";
    var width = Math.max(320, host.clientWidth - 16);
    var per = Math.max(4, Math.floor((width - 100) / 34));
    if (window.innerWidth < 700) {
      per = Math.max(4, Math.floor((width - 90) / 27));
    }
    var step = concert ? (window.innerWidth < 700 ? 175 : 200) : 110;
    var systems = Math.ceil(data.line.length / per);
    // Extra room above the staff when a note sits far above the top line (F5).
    var letters = { c: 0, d: 1, e: 2, f: 3, g: 4, a: 5, b: 6 };
    var extra = 0;
    data.line.forEach(function (i) {
      var note = data.notes[i];
      if (concert && note.pitch < 60) {
        return;
      }
      var key = keyOf(note, concert ? 0 : 1);
      var place = Number(key.split("/")[1]) * 7 + letters[key.charAt(0)];
      extra = Math.max(extra, (place - 38) * 5 + 10 - 50);
    });
    extra = Math.max(0, Math.ceil(extra));
    var renderer = new VF.Renderer(host, VF.Renderer.Backends.SVG);
    renderer.resize(width, systems * step + 20 + extra);
    var ctx = renderer.getContext();
    for (var s = 0; s < systems; s++) {
      drawSystem(VF, ctx, data.line.slice(s * per, (s + 1) * per), s * step + extra, width, concert);
    }
    host.style.minHeight = "";
    // Side by side, the tab box starts level with the top line of the staff.
    var stave = host.querySelector(".vf-stave");
    if (stave) {
      var offset = Math.round(
        stave.getBoundingClientRect().top - $("sk-staff-box").getBoundingClientRect().top
      );
      if (offset > 0) {
        document.querySelector(".sk-stage").style.setProperty("--sk-staff-top", offset + "px");
      }
    }
  }

  function update() {
    $("sk-clear").style.visibility = selected.length ? "visible" : "hidden";
    playChordButton.classList.toggle("sk-idle", !selected.length);
    playChordButton.setAttribute("aria-disabled", String(!selected.length));
    draw();
    paintTab();
  }

  // Clicking a note on the staff adds or removes it. Clicking one on the tab
  // does the same, but also drops any other selected note on that string.
  function toggle(index, onePerString) {
    var at = selected.indexOf(index);
    if (at === -1) {
      if (onePerString) {
        var string = data.notes[index].string;
        selected = selected.filter(function (i) {
          return data.notes[i].string !== string;
        });
      }
      selected.push(index);
      sound(data.notes[index].pitch, context().currentTime + 0.02, 0.5);
    } else {
      selected.splice(at, 1);
    }
    update();
  }

  // The tab, with every fret number clickable and the selected ones picked out.
  function paintTab() {
    var tab = $("sk-tab");
    if (!tabText || !data) {
      return;
    }
    var byPlace = {};
    data.notes.forEach(function (note, i) {
      byPlace[note.string + ":" + note.fret] = i;
    });
    var fragment = document.createDocumentFragment();
    var lines = tabText.split("\n");
    // The "Notes:" list names the notes in the same order as the notes on the
    // staff. When the two agree name for name, the names are highlighted too.
    var notesAt = lines.indexOf("Notes:");
    var listed = [];
    if (notesAt !== -1) {
      lines.slice(notesAt + 1).forEach(function (line) {
        listed = listed.concat(line.match(/[A-G][#b]?/g) || []);
      });
    }
    var namesMatch = notesAt !== -1 && listed.length === data.notes.length &&
      listed.every(function (name, i) { return name === data.notes[i].name; });
    var nameIndex = 0;
    lines.forEach(function (line, n) {
      if (n) {
        fragment.appendChild(document.createTextNode("\n"));
      }
      var head = /^([EADgbe]) \|/.exec(line);
      if (!head && namesMatch && n > notesAt) {
        var from = 0;
        line.replace(/[A-G][#b]?/g, function (name, at) {
          fragment.appendChild(document.createTextNode(line.slice(from, at)));
          var picked = selected.indexOf(nameIndex) !== -1;
          fragment.appendChild(make("span", name, { className: picked ? "sk-tabsel" : "" }));
          nameIndex++;
          from = at + name.length;
          return name;
        });
        fragment.appendChild(document.createTextNode(line.slice(from)));
        return;
      }
      if (!head) {
        fragment.appendChild(document.createTextNode(line));
        return;
      }
      var string = "EADgbe".indexOf(head[1]);
      var last = 0;
      line.replace(/\d+/g, function (digits, at) {
        var index = byPlace[string + ":" + digits];
        if (at < head[0].length || index === undefined) {
          return digits;
        }
        fragment.appendChild(document.createTextNode(line.slice(last, at)));
        var on = selected.indexOf(index) !== -1;
        var span = make("span", digits, { className: "sk-tabnum" + (on ? " sk-tabsel" : "") });
        span.dataset.note = index;
        fragment.appendChild(span);
        last = at + digits.length;
        return digits;
      });
      fragment.appendChild(document.createTextNode(line.slice(last)));
    });
    clear(tab);
    tab.appendChild(fragment);
    watcher.takeRecords();   // our own change must not look like a new skeleton
  }

  // ---- Sound ------------------------------------------------------------------

  function context() {
    if (!audio) {
      audio = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audio.state === "suspended") {
      audio.resume();
    }
    return audio;
  }

  // Everything plays through one output, so Stop can cut it all at once.
  var master = null;

  function output() {
    var ctx = context();
    if (!master) {
      master = ctx.createGain();
      master.connect(ctx.destination);
    }
    return master;
  }

  // Notes blink (staff and tab) as the skeleton plays.
  var blinkTimers = [];

  function setBlink(index, on) {
    var found = document.querySelectorAll("#sk-staff [data-note=\"" + index + "\"], #sk-tab [data-note=\"" + index + "\"]");
    Array.prototype.forEach.call(found, function (element) {
      element.classList.toggle("sk-blink", on);
    });
  }

  function clearBlinks() {
    blinkTimers.forEach(clearTimeout);
    blinkTimers = [];
    Array.prototype.forEach.call(document.querySelectorAll(".sk-blink"), function (element) {
      element.classList.remove("sk-blink");
    });
  }

  function stopAll() {
    clearBlinks();
    if (master) {
      master.disconnect();
      master = null;
    }
  }

  function sound(pitch, when, volume) {
    var ctx = context();
    var freq = 440 * Math.pow(2, (pitch + 12 * settings.octave - 69) / 12);
    var gain = ctx.createGain();
    var preset = SOUNDS[settings.sound] || SOUNDS.tone;
    gain.connect(output());
    if (!preset.partials) {
      // A plucked string: noise fed round a short loop that smooths it.
      var rate = ctx.sampleRate;
      var seconds = preset.length || 2.5;
      var damping = preset.damping || 0.498;
      var level = volume * (preset.level || 1);
      var size = Math.floor(rate * seconds);
      var period = Math.max(2, Math.round(rate / freq));
      var buffer = ctx.createBuffer(1, size, rate);
      var out = buffer.getChannelData(0);
      var ring = new Float32Array(period);
      for (var k = 0; k < period; k++) {
        ring[k] = Math.random() * 2 - 1;
      }
      for (var j = 0, p = 0; j < size; j++) {
        var next = (p + 1) % period;
        out[j] = ring[p];
        ring[p] = damping * (ring[p] + ring[next]);
        p = next;
      }
      var source = ctx.createBufferSource();
      source.buffer = buffer;
      gain.gain.value = level;
      // A short fade at the end, so a note cut off while still sounding does not click.
      gain.gain.setValueAtTime(level, when + seconds - 0.15);
      gain.gain.linearRampToValueAtTime(0, when + seconds);
      source.connect(gain);
      source.start(when);
      return;
    }
    var total = preset.partials.reduce(function (sum, part) { return sum + part[1]; }, 0);
    var peak = volume * (preset.level || 1);
    var bus = gain;   // where the partials go: through the filter, if there is one
    if (preset.filter) {
      bus = ctx.createBiquadFilter();
      bus.type = "lowpass";
      bus.frequency.value = preset.filter;
      bus.connect(gain);
    }
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(peak, when + preset.attack);
    if (preset.release) {
      gain.gain.setValueAtTime(peak, when + preset.length - preset.release);
      gain.gain.linearRampToValueAtTime(0.0001, when + preset.length);
    } else {
      gain.gain.exponentialRampToValueAtTime(0.0001, when + preset.length);
    }
    preset.partials.forEach(function (part) {
      var osc = ctx.createOscillator();
      var level = ctx.createGain();
      osc.type = preset.shape;
      osc.frequency.value = freq * part[0];
      if (part[3]) {
        osc.detune.value = part[3];
      }
      level.gain.setValueAtTime(part[1] / total, when);
      if (part[2] && part[2] < 1) {
        // This partial dies away sooner than the note as a whole.
        level.gain.exponentialRampToValueAtTime(0.0001, when + preset.length * part[2]);
      }
      osc.connect(level);
      level.connect(bus);
      osc.start(when);
      osc.stop(when + preset.length + 0.1);
    });
  }

  function playLine() {
    clearBlinks();
    var start = context().currentTime + 0.05;
    data.line.forEach(function (i, n) {
      sound(data.notes[i].pitch, start + n * 0.4, 0.5);
      blinkTimers.push(setTimeout(function () { setBlink(i, true); }, 50 + n * 400));
      blinkTimers.push(setTimeout(function () { setBlink(i, false); }, 50 + n * 400 + 300));
    });
  }

  function playChord(indices) {
    if (!indices.length) {
      return;
    }
    var start = context().currentTime + 0.05;
    var ordered = indices.slice().sort(function (a, b) {
      return data.notes[a].pitch - data.notes[b].pitch;
    });
    ordered.forEach(function (i, n) {
      sound(data.notes[i].pitch, start + n * 0.03, 0.5 / Math.sqrt(ordered.length));
    });
  }

  // ---- Opening a comparison, and coming back ------------------------------------

  function open(state, mode) {
    var page = window.skeletons;
    var result = JSON.parse(page.api.show(JSON.stringify({ state: state, mode: mode })));
    if (!result.error) {
      page.show(result);
    }
  }

  function showOptions() {
    var page = window.skeletons;
    var slot = $("sk-compare").querySelector(".sk-pop");
    clear(slot);
    var options = JSON.parse(page.api.compare_list(JSON.stringify({
      state: page.current.state,
      mode: page.current.mode,
    })));
    var list = make("span", "", { className: "sk-list" });
    options.forEach(function (option) {
      var label = option.kind + (option.grouping ? " (grouping " + option.grouping + ")" : "");
      var item = button(label + (option.current ? " - current" : ""), function () {
        $("sk-compare").open = false;
        origin = origin || { state: page.current.state, mode: page.current.mode };
        open(option.state, 1);
      });
      item.disabled = option.current;
      list.appendChild(item);
    });
    slot.appendChild(list);
  }

  function goBack() {
    var target = origin;
    origin = null;
    open(target.state, target.mode);
  }

  // ---- Seeds: a short text code that brings a skeleton back ----------------------

  document.head.appendChild(make("style", [
    "#skeletons-app .sk-seed { display: flex; flex-wrap: wrap; gap: 0.3rem; margin: 0.3rem 0 0.5rem 0; padding: 0 4px; }",
    "#skeletons-app .sk-seed input { flex: 1 1 100%; min-width: 0; font-size: 0.85rem; }",
    "#skeletons-app .sk-seed button { margin: 0; }",
    "#sk-seed-copy { min-width: 4.4rem; }",
  ].join("\n")));

  // Show the seed of the skeleton on screen, and keep it in the page address
  // so the address itself can be bookmarked or shared.
  var currentSeed = "";   // the seed of the skeleton on show (what Copy copies)

  function showSeed() {
    var page = window.skeletons;
    var found = JSON.parse(page.api.seed(JSON.stringify({
      state: page.current.state,
      mode: page.current.mode,
    })));
    currentSeed = found.text;
    try {
      history.replaceState(null, "", "#" + found.text);
    } catch (error) {}
  }

  // Opens the skeleton of a seed. Returns true when it opened.
  function openSeed(text) {
    var page = window.skeletons;
    if (!page || !page.api) {
      return false;
    }
    var message = $("sk-message");
    message.hidden = true;
    var result = JSON.parse(page.api.grow(JSON.stringify({ text: text })));
    if (result.error) {
      message.textContent = result.error;
      message.hidden = false;
      return false;
    }
    origin = null;
    page.show(result);
    return true;
  }

  // The paste box is hidden until Open is pressed. Open then shows it, empty;
  // pressing Open again (or Enter) with a seed in it opens that skeleton, and
  // with nothing in it puts the box away again. Escape puts it away too.
  function hideSeedBox() {
    $("sk-seed").hidden = true;
    $("sk-seed").value = "";
  }

  function submitSeed() {
    var box = $("sk-seed");
    if (box.hidden) {
      box.hidden = false;
      box.value = "";
      box.focus();
    } else if (!box.value.trim()) {
      hideSeedBox();
    } else if (openSeed(box.value)) {
      hideSeedBox();
    }
  }

  $("sk-seed-open").addEventListener("click", submitSeed);
  $("sk-seed").addEventListener("keydown", function (event) {
    if (event.key === "Enter") {
      submitSeed();
    } else if (event.key === "Escape") {
      hideSeedBox();
    }
  });
  $("sk-seed-copy").addEventListener("click", function () {
    var copy = $("sk-seed-copy");
    function flash(label) {
      copy.textContent = label;
      setTimeout(function () { copy.textContent = "Copy"; }, 1200);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(currentSeed).then(
        function () { flash("Copied"); },
        function () { flash("Not copied"); }
      );
    } else {
      flash("Not copied");
    }
  });

  // When the page has finished starting, open the skeleton named in its address.
  window.addEventListener("sk-ready", function () {
    var wanted = "";
    try {
      wanted = decodeURIComponent(location.hash.slice(1));
    } catch (error) {}
    if (wanted.indexOf("_") > 0) {
      openSeed(wanted);
    }
  });

  // ---- Hooks ------------------------------------------------------------------

  function refresh() {
    var page = window.skeletons;
    if (!page || !page.current) {
      return;
    }
    if (!host) {
      build();
    }
    var kindBox = $("sk-kind");
    if (kindBox.value !== page.current.state.kind) {
      kindBox.value = page.current.state.kind;
      kindBox.dispatchEvent(new Event("change"));
    }
    var state = page.current.state;
    var back = $("sk-back");
    clear(back);
    back.hidden = !origin;   // only there to offer the way back after a conversion
    if (origin) {
      back.appendChild(button("\u2190 Back to " + origin.state.kind, goBack));
    }
    clear($("sk-open"));
    tabText = $("sk-tab").textContent;
    var stale = $("sk-voicings");
    if (stale) {
      stale.remove();
    }
    data = JSON.parse(page.api.staff(JSON.stringify({
      state: page.current.state,
      mode: page.current.mode,
    })));
    plan = null;
    selected = [];
    update();
    showSeed();
  }

  // A new skeleton or mode puts new text in the tab: that is the cue.
  watcher = new MutationObserver(refresh);
  watcher.observe($("sk-tab"), { childList: true });

  // A click on a fret number in the tab picks that note (one per string).
  $("sk-tab").addEventListener("click", function (event) {
    var index = event.target.dataset ? event.target.dataset.note : undefined;
    if (index !== undefined) {
      toggle(Number(index), true);
    }
  });

  // When the triad list first appears it is already a voice-led chain from its
  // first triad. Work out which voicing each triad has in that chain.
  function defaultPlan(asked) {
    var page = window.skeletons;
    var first = $("sk-triad-list").firstChild;
    plan = null;
    if (!first || !page || !page.current) {
      return;
    }
    var request = Object.assign({}, asked);   // what the chord list was asked for
    var found = JSON.parse(page.api.voicings(JSON.stringify(request)))[first.textContent];
    if (!found) {
      return;
    }
    request.name = first.textContent;
    request.voicing = found[0];
    plan = {};
    JSON.parse(page.api.triad_order(JSON.stringify(request))).forEach(function (item) {
      plan[item.name] = item.voicing;
    });
  }

  // Our handlers are added first, so they wait for the page's own to finish.
  $("sk-generate").addEventListener("click", function () { origin = null; });
  function dropVoicings() {
    var stale = $("sk-voicings");
    if (stale) {
      stale.remove();
    }
  }
  // The Convert menu lists the natures that can make this skeleton.
  floatMenu($("sk-compare"), showOptions);
  window.addEventListener("sk-triads-start", function (event) {
    plan = null;
    clear($("sk-open"));
    setTimeout(function () { defaultPlan(event.detail); }, 0);
    dropVoicings();
  });

  // A triad was picked: offer its voicings, and play the planned (or first) one.
  window.addEventListener("sk-triad", function (event) {
    var page = window.skeletons;
    if (!data || !page || !page.current) {
      return;
    }
    var request = Object.assign({}, event.detail.params);   // what the chord list was asked for
    var all = JSON.parse(page.api.voicings(JSON.stringify(request)));
    var found = all[event.detail.name] || [];
    // The name of each voicing: its inversion ("root position", "1st inversion" ...).
    var labels = JSON.parse(page.api.voicing_labels(JSON.stringify(request)))[event.detail.name] || [];
    var list = $("sk-triad-list");
    var old = $("sk-voicings");
    if (old) {
      old.remove();
    }
    Array.prototype.forEach.call(list.children, function (item) {
      item.classList.toggle("sk-on", item.textContent === event.detail.name);
    });
    // The list on screen is a voice-leading chain from its first triad: use the
    // voicings that chain was built with, until "Reorder from here" replaces it.
    var head = list.children.length ? list.children[0].textContent : "";
    if (!plan && all[head]) {
      var chain = JSON.parse(page.api.triad_order(JSON.stringify(
        Object.assign({}, request, { name: head, voicing: all[head][0] })
      )));
      plan = {};
      chain.forEach(function (item) {
        plan[item.name] = item.voicing;
      });
    }
    var start = plan && plan[event.detail.name] < found.length ? plan[event.detail.name] : 0;
    var chosen = found.length ? found[start] : null;
    var numbers = [];
    var row = make("p", "Voicing: ", { id: "sk-voicings" });

    function choose(n) {
      chosen = found[n];
      selected = chosen.slice();
      numbers.forEach(function (item, k) {
        item.classList.toggle("sk-on", k === n);
      });
      update();
      playChord(selected);
    }

    found.forEach(function (voicing, n) {
      var item = button(labels[n] || String(n + 1), function () { choose(n); });
      numbers.push(item);
      row.appendChild(item);
    });
    if (found.length) {
      row.appendChild(button("Reorder from here", function () {
        request.name = event.detail.name;
        request.voicing = chosen;
        var order = JSON.parse(page.api.triad_order(JSON.stringify(request)));
        plan = {};
        order.forEach(function (item) {
          plan[item.name] = item.voicing;
        });
        var byName = {};
        Array.prototype.forEach.call(list.children, function (item) {
          byName[item.textContent] = item;
        });
        order.forEach(function (item) {
          if (byName[item.name]) {
            list.appendChild(byName[item.name]);
          }
        });
      }));
    }
    list.parentNode.insertAdjacentElement("afterend", row);   // under the chord row, as before
    if (found.length) {
      choose(start);
    }
  });
})();