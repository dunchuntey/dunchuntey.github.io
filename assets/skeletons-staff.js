// Staff notation and playback for the skeleton tool.
// Needs VexFlow (loaded in skeletons.html) and window.skeletons (skeletons.js).
(function () {
  "use strict";

  var DEFAULTS = {
    ink: "#AAF0BE", selected: "#FFE9A6", back: "#00665A",
    layout: "guitar", sound: "pluck",
  };
  var settings = load();
  var data = null;     // {notes, line} of the skeleton on show
  var selected = [];   // numbers of the notes picked by clicking
  var audio = null;
  var box, host, count;

  function load() {
    var saved = {};
    try {
      saved = JSON.parse(localStorage.getItem("sk-staff") || "{}");
    } catch (error) {}
    return Object.assign({}, DEFAULTS, saved);
  }

  function save() {
    try {
      localStorage.setItem("sk-staff", JSON.stringify(settings));
    } catch (error) {}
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

  // ---- Controls ---------------------------------------------------------------

  function field(label, control) {
    var row = make("span", "", { className: "sk-field" });
    row.appendChild(make("span", label + " "));
    row.appendChild(control);
    return row;
  }

  function colour(key, label) {
    var input = make("input", "", { type: "color", value: settings[key] });
    input.addEventListener("input", function () {
      settings[key] = input.value;
      save();
      paint();
    });
    return field(label, input);
  }

  function choice(key, label, options) {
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
    return field(label, select);
  }

  function button(label, action) {
    var element = make("button", label, { type: "button" });
    element.addEventListener("click", action);
    return element;
  }

  function paint() {
    host.style.setProperty("--sk-ink", settings.ink);
    host.style.setProperty("--sk-sel", settings.selected);
    host.style.setProperty("--sk-back", settings.back);
  }

  function build() {
    document.head.appendChild(make("style", [
      "#sk-staff { padding: 0.5rem; border-radius: 4px; overflow-x: auto; background: var(--sk-back); }",
      "#sk-staff svg * { fill: var(--sk-ink); stroke: var(--sk-ink); }",
      "#sk-staff svg .sk-sel * { fill: var(--sk-sel); stroke: var(--sk-sel); }",
      "#sk-staff-box .sk-field { display: inline-block; margin: 0 1rem 0.4rem 0; white-space: nowrap; }",
    ].join("\n")));
    box = make("div", "", { id: "sk-staff-box" });
    var play = make("p");
    play.appendChild(button("Play line", playLine));
    play.appendChild(button("Play selected as chord", function () { playChord(selected); }));
    play.appendChild(button("Clear selection", function () { selected = []; update(); }));
    count = make("span", "", { className: "sk-hint" });
    play.appendChild(count);
    var options = make("p");
    options.appendChild(choice("layout", "Staff", [["guitar", "Guitar (treble, 8vb)"], ["concert", "Grand staff"]]));
    options.appendChild(choice("sound", "Sound", [["pluck", "Plucked string"], ["tone", "Plain tone"]]));
    options.appendChild(colour("ink", "Staff and notes"));
    options.appendChild(colour("selected", "Selected"));
    options.appendChild(colour("back", "Background"));
    host = make("div", "", { id: "sk-staff" });
    box.appendChild(play);
    box.appendChild(host);
    box.appendChild(options);
    document.getElementById("sk-tab").insertAdjacentElement("afterend", box);
    paint();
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
      element.style.cursor = "pointer";
      if (selected.indexOf(item.index) !== -1) {
        element.classList.add("sk-sel");
      }
      element.addEventListener("click", function () { toggle(item.index); });
    });
  }

  function draw() {
    if (!data) {
      return;
    }
    clear(host);
    if (typeof Vex === "undefined") {
      host.textContent = "The staff notation library could not load.";
      return;
    }
    var VF = Vex.Flow;
    var concert = settings.layout === "concert";
    var width = Math.max(320, host.clientWidth - 16);
    var per = Math.max(4, Math.floor((width - 100) / 34));
    var step = concert ? 200 : 110;
    var systems = Math.ceil(data.line.length / per);
    var renderer = new VF.Renderer(host, VF.Renderer.Backends.SVG);
    renderer.resize(width, systems * step + 20);
    var ctx = renderer.getContext();
    for (var s = 0; s < systems; s++) {
      drawSystem(VF, ctx, data.line.slice(s * per, (s + 1) * per), s * step, width, concert);
    }
  }

  function update() {
    count.textContent = selected.length
      ? " " + selected.length + " selected"
      : " Click notes on the staff to pick a chord.";
    draw();
  }

  function toggle(index) {
    var at = selected.indexOf(index);
    if (at === -1) {
      selected.push(index);
    } else {
      selected.splice(at, 1);
    }
    update();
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

  function sound(pitch, when, volume) {
    var ctx = context();
    var freq = 440 * Math.pow(2, (pitch - 69) / 12);
    var gain = ctx.createGain();
    gain.connect(ctx.destination);
    if (settings.sound === "tone") {
      var osc = ctx.createOscillator();
      osc.type = "triangle";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, when);
      gain.gain.linearRampToValueAtTime(volume, when + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 1.6);
      osc.connect(gain);
      osc.start(when);
      osc.stop(when + 1.7);
      return;
    }
    // A plucked string: a burst of noise fed round a short loop that smooths it.
    var rate = ctx.sampleRate;
    var size = Math.floor(rate * 2.5);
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
      ring[p] = 0.498 * (ring[p] + ring[next]);
      p = next;
    }
    var source = ctx.createBufferSource();
    source.buffer = buffer;
    gain.gain.value = volume;
    source.connect(gain);
    source.start(when);
  }

  function playLine() {
    var start = context().currentTime + 0.05;
    data.line.forEach(function (i, n) {
      sound(data.notes[i].pitch, start + n * 0.4, 0.5);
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

  // ---- Hooks ------------------------------------------------------------------

  function refresh() {
    var page = window.skeletons;
    if (!page || !page.current) {
      return;
    }
    if (!box) {
      build();
    }
    data = JSON.parse(page.api.staff(JSON.stringify({
      state: page.current.state,
      mode: page.current.mode,
    })));
    selected = [];
    update();
  }

  // A new skeleton or mode puts new text in the tab: that is the cue.
  new MutationObserver(refresh).observe(
    document.getElementById("sk-tab"),
    { childList: true }
  );

  // A triad was picked: offer its voicings, and play the first one.
  window.addEventListener("sk-triad", function (event) {
    var page = window.skeletons;
    if (!data || !page || !page.current) {
      return;
    }
    var all = JSON.parse(page.api.voicings(JSON.stringify({
      state: page.current.state,
      mode: page.current.mode,
      adjacent: event.detail.adjacent,
    })));
    var found = all[event.detail.name] || [];
    var list = document.getElementById("sk-triad-list");
    var old = document.getElementById("sk-voicings");
    if (old) {
      list.removeChild(old);
    }
    var row = make("p", "Play: ", { id: "sk-voicings" });
    found.forEach(function (voicing, n) {
      row.appendChild(button("Voicing " + (n + 1), function () {
        selected = voicing.slice();
        update();
        playChord(selected);
      }));
    });
    list.appendChild(row);
    if (found.length) {
      selected = found[0].slice();
      update();
      playChord(selected);
    }
  });
})();