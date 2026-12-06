// Staff notation, playback and the compare view for the skeleton tool.
// Needs VexFlow (skeletons.html) and window.skeletons (skeletons.js).
// Colours come from the CSS variables --sk-ink, --sk-sel and --sk-back (main.scss).
(function () {
  "use strict";

  var SOUNDS = {
    tone: { label: "Plain tone", shape: "triangle", partials: [[1, 1]], attack: 0.02, length: 1.6 },
    pluck: { label: "Plucked string" },
    sine: { label: "Pure sine", shape: "sine", partials: [[1, 1]], attack: 0.02, length: 1.6 },
    organ: { label: "Organ", shape: "sine", partials: [[1, 1], [2, 0.6], [3, 0.4], [4, 0.25]], attack: 0.03, length: 2 },
    bell: { label: "Bell", shape: "sine", partials: [[1, 1], [2.76, 0.5], [5.4, 0.3], [8.93, 0.15]], attack: 0.005, length: 3 },
  };

  var settings = load();
  var data = null;     // {notes, line} of the skeleton on show
  var selected = [];   // numbers of the notes picked by clicking
  var origin = null;   // where "Back" returns to after opening a comparison
  var plan = null;     // the voicing to use for each triad, once the list is ordered
  var audio = null;
  var host, status, watcher, playChordButton;
  var tabText = "";    // the tab as the program printed it

  function load() {
    var saved = {};
    try {
      saved = JSON.parse(localStorage.getItem("sk-staff") || "{}");
    } catch (error) {}
    return {
      layout: saved.layout || "guitar",
      sound: saved.sound || "tone",
      view: saved.view || "both",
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

  function button(label, action, title) {
    var element = make("button", label, { type: "button" });
    if (title) {
      element.title = title;
    }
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
      "#sk-staff svg .sk-sel * { fill: var(--sk-sel, #FFE9A6); stroke: var(--sk-sel, #FFE9A6); }",
      "#sk-staff svg .sk-hit { fill: transparent; stroke: none; cursor: pointer; pointer-events: all; }",
      "#sk-staff svg .sk-hit:hover { fill: rgba(170, 240, 190, 0.18); }",
      "#sk-play { display: flex; flex-wrap: wrap; align-items: center; }",
      "#sk-play .sk-field { display: inline-block; margin: 0 0 0.3rem 1rem; white-space: nowrap; }",
      "#sk-chord { display: flex; flex-wrap: wrap; align-items: center; gap: 0.8rem; margin: 0.3rem 0; min-height: 2.2rem; }",
      "#sk-chord button { margin: 0; }",
      "#sk-chord span { flex: 1; }",
    ].join("\n")));
    var play = $("sk-play");
    play.appendChild(button("Play line", playLine, "Play the skeleton note by note"));
    play.appendChild(button("Stop", stopAll, "Stop the sound"));
    playChordButton = button("Play chord", function () {
      if (!selected.length) {
        nudge();   // nothing to play yet: point at the instruction
        return;
      }
      playChord(selected);
    });
    play.appendChild(playChordButton);
    var display = make("details", "", { className: "sk-display" });
    display.appendChild(make("summary", "Display", { title: "Change the staff layout, the sound, and what is shown" }));
    var pop = make("div", "", { className: "sk-pop" });
    pop.appendChild(choice("layout", "Staff", [
      ["guitar", "Guitar (treble, 8vb)"], ["concert", "Grand staff"],
    ]));
    pop.appendChild(choice("sound", "Sound", Object.keys(SOUNDS).map(function (id) {
      return [id, SOUNDS[id].label];
    })));
    pop.appendChild(choice("view", "Show", [
      ["both", "Notation and tab"], ["staff", "Notation only"], ["tab", "Tab only"],
    ]));
    display.appendChild(pop);
    play.appendChild(display);
    display.addEventListener("toggle", function () {
      if (!display.open) {
        return;
      }
      if (window.innerWidth <= 800) {
        pop.style.top = (display.getBoundingClientRect().bottom + 4) + "px";
      } else {
        pop.style.top = "";
      }
    });
    document.addEventListener("click", function (event) {
      if (display.open && !display.contains(event.target)) {
        display.open = false;
      }
    });
    host = make("div", "", { id: "sk-staff" });
    $("sk-staff-box").appendChild(host);
    var chord = make("p", "", { id: "sk-chord" });
    status = make("span", "Click notes on staff or tab to make a chord.");
    chord.appendChild(status);
    chord.appendChild(button("Clear selection", function () { selected = []; update(); }, "Deselect every note"));
    chord.lastChild.id = "sk-clear";
    // The instruction sits right under the play buttons, where it is seen.
    $("sk-play").insertAdjacentElement("afterend", chord);
    showSelection();
  }

  // Flash the chord instruction (used when Play chord is pressed with no notes).
  function nudge() {
    var chord = $("sk-chord");
    chord.classList.remove("sk-nudge");
    void chord.offsetWidth;   // restart the animation
    chord.classList.add("sk-nudge");
    setTimeout(function () { chord.classList.remove("sk-nudge"); }, 1300);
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
      var tip = document.createElementNS("http://www.w3.org/2000/svg", "title");
      tip.textContent = "Click to add or remove this note from the chord";
      hit.appendChild(tip);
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
    var renderer = new VF.Renderer(host, VF.Renderer.Backends.SVG);
    renderer.resize(width, systems * step + 20);
    var ctx = renderer.getContext();
    for (var s = 0; s < systems; s++) {
      drawSystem(VF, ctx, data.line.slice(s * per, (s + 1) * per), s * step, width, concert);
    }
    host.style.minHeight = "";
  }

  // What the selection changes outside the notation: Clear selection, and Play
  // chord (dimmed while no note is picked).
  function showSelection() {
    $("sk-clear").style.visibility = selected.length ? "visible" : "hidden";
    playChordButton.classList.toggle("sk-idle", !selected.length);
    playChordButton.title = selected.length
      ? "Play the " + selected.length + " selected note" + (selected.length === 1 ? "" : "s") + " together"
      : "First click notes on the staff or the tab, then press this to hear them together";
  }

  function update() {
    showSelection();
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
    tabText.split("\n").forEach(function (line, n) {
      if (n) {
        fragment.appendChild(document.createTextNode("\n"));
      }
      var head = /^([EADgbe]) \|/.exec(line);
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
        var span = make("span", digits, {
          className: "sk-tabnum" + (on ? " sk-tabsel" : ""),
          title: "Click to add or remove this note from the chord",
        });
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

  function stopAll() {
    if (master) {
      master.disconnect();
      master = null;
    }
  }

  function sound(pitch, when, volume) {
    var ctx = context();
    var freq = 440 * Math.pow(2, (pitch - 69) / 12);
    var gain = ctx.createGain();
    var preset = SOUNDS[settings.sound] || SOUNDS.tone;
    gain.connect(output());
    if (!preset.partials) {
      // A plucked string: noise fed round a short loop that smooths it.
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
      return;
    }
    var total = preset.partials.reduce(function (sum, part) { return sum + part[1]; }, 0);
    gain.gain.setValueAtTime(0, when);
    gain.gain.linearRampToValueAtTime(volume, when + preset.attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + preset.length);
    preset.partials.forEach(function (part) {
      var osc = ctx.createOscillator();
      var level = ctx.createGain();
      osc.type = preset.shape;
      osc.frequency.value = freq * part[0];
      level.gain.value = part[1] / total;
      osc.connect(level);
      level.connect(gain);
      osc.start(when);
      osc.stop(when + preset.length + 0.1);
    });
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
    var slot = $("sk-open");
    clear(slot);
    var options = JSON.parse(page.api.compare_list(JSON.stringify({
      state: page.current.state,
      mode: page.current.mode,
    })));
    var row = make("p", "Convert to: ");
    options.forEach(function (option) {
      var label = option.kind + (option.grouping ? " (grouping " + option.grouping + ")" : "");
      var item = button(label + (option.current ? " - current" : ""), function () {
        origin = origin || { state: page.current.state, mode: page.current.mode };
        open(option.state, 1);
      });
      item.title = option.current
        ? "This skeleton is already shown as this nature"
        : "Show this same skeleton as a " + option.kind;
      item.disabled = option.current;
      row.appendChild(item);
    });
    slot.appendChild(row);
  }

  function goBack() {
    var target = origin;
    origin = null;
    open(target.state, target.mode);
  }

  // ---- Seeds: a short text code that brings a skeleton back ----------------------

  document.head.appendChild(make("style", [
    "#skeletons-app .sk-seed { display: flex; gap: 0.3rem; margin: 0.3rem 0 0.5rem 0; padding: 0 4px; }",
    "#skeletons-app .sk-seed input { flex: 1; min-width: 0; font-size: 0.85rem; }",
    "#skeletons-app .sk-seed button { margin: 0; }",
    "#sk-seed-copy { min-width: 4.4rem; }",
  ].join("\n")));

  // Show the seed of the skeleton on screen, and keep it in the page address
  // so the address itself can be bookmarked or shared.
  function showSeed() {
    var page = window.skeletons;
    var found = JSON.parse(page.api.seed(JSON.stringify({
      state: page.current.state,
      mode: page.current.mode,
    })));
    $("sk-seed").value = found.text;
    try {
      history.replaceState(null, "", "#" + found.text);
    } catch (error) {}
  }

  function openSeed(text) {
    var page = window.skeletons;
    if (!page || !page.api) {
      return;
    }
    var message = $("sk-message");
    message.hidden = true;
    var result = JSON.parse(page.api.grow(JSON.stringify({ text: text })));
    if (result.error) {
      message.textContent = result.error;
      message.hidden = false;
      return;
    }
    origin = null;
    page.show(result);
  }

  $("sk-seed-open").addEventListener("click", function () { openSeed($("sk-seed").value); });
  $("sk-seed").addEventListener("keydown", function (event) {
    if (event.key === "Enter") {
      openSeed($("sk-seed").value);
    }
  });
  $("sk-seed").addEventListener("focus", function () { $("sk-seed").select(); });
  $("sk-seed-copy").addEventListener("click", function () {
    var field = $("sk-seed");
    var copy = $("sk-seed-copy");
    function done() {
      copy.textContent = "Copied";
      setTimeout(function () { copy.textContent = "Copy"; }, 1200);
    }
    field.select();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(field.value).then(done, function () {
        document.execCommand("copy");
        done();
      });
    } else {
      document.execCommand("copy");
      done();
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
    back.hidden = false;
    var title = state.kind.charAt(0).toUpperCase() + state.kind.slice(1);
    back.appendChild(make("strong", title + " "));
    if (origin) {
      back.appendChild(button("\u2190 Back to " + origin.state.kind, goBack, "Return to the skeleton you converted from"));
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
  function defaultPlan(adjacent) {
    var page = window.skeletons;
    var first = $("sk-triad-list").firstChild;
    plan = null;
    if (!first || !page || !page.current) {
      return;
    }
    var request = {
      state: page.current.state,
      mode: page.current.mode,
      adjacent: adjacent,
      plain: page.plain,
    };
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
  $("sk-compare").addEventListener("click", function () {
    clear($("sk-triad-list"));   // triads and conversions are separate views
    showOptions();
  });
  $("sk-generate").addEventListener("click", function () { origin = null; });
  ["sk-triads-simple", "sk-triads-full", "sk-compare"].forEach(function (id) {
    $(id).addEventListener("click", function () {
      if (id !== "sk-compare") {
        plan = null;
        clear($("sk-open"));
        setTimeout(function () { defaultPlan(id === "sk-triads-simple"); }, 0);
      }
      var stale = $("sk-voicings");
      if (stale) {
        stale.remove();
      }
    });
  });

  // A triad was picked: offer its voicings, and play the planned (or first) one.
  window.addEventListener("sk-triad", function (event) {
    var page = window.skeletons;
    if (!data || !page || !page.current) {
      return;
    }
    var request = {
      state: page.current.state,
      mode: page.current.mode,
      adjacent: event.detail.adjacent,
      plain: page.plain,
    };
    var all = JSON.parse(page.api.voicings(JSON.stringify(request)));
    var found = all[event.detail.name] || [];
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
      var chain = JSON.parse(page.api.triad_order(JSON.stringify({
        state: request.state,
        mode: request.mode,
        adjacent: request.adjacent,
        plain: request.plain,
        name: head,
        voicing: all[head][0],
      })));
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
      var item = button(String(n + 1), function () { choose(n); },
        "Way " + (n + 1) + " of " + found.length + " to play this triad: click to select and hear it");
      numbers.push(item);
      row.appendChild(item);
    });
    if (found.length) {
      var reorder = button("Reorder from here", function () {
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
      }, "Reorder the triads, starting from this one and this way of playing it, so each moves smoothly to the next");
      row.appendChild(reorder);
      row.appendChild(button("Reset order", function () {
        $(event.detail.adjacent ? "sk-triads-simple" : "sk-triads-full").click();
      }, "Go back to the triads as first listed (the start triad is chosen again)"));
    }
    list.insertAdjacentElement("afterend", row);
    if (found.length) {
      choose(start);
    }
  });
})();