// The skeleton tool: runs the Python program in the browser (Pyodide) and
// shows its results. The Python files are in /assets/py/.
(function () {
  "use strict";

  var PYODIDE_HOME = "/home/pyodide/";
  var PY_FILES = ["skeletons_rehash.py", "inversions.py", "web_api.py"];
  var OPTIONAL_FILES = ["tonal_inversion_2_0.py"]; // used when it is on the site
  var FIELD_IDS = ["fret", "grouping", "length"];
  var OPEN_STRING_PITCH = 40; // the low E string, for the start notes
  var SHARP_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
  var FLAT_NAMES = ["C", "Db", "D", "Eb", "E", "F", "Gb", "G", "Ab", "A", "Bb", "B"];

  var app = document.getElementById("skeletons-app");
  var api = null; // the Python bridge (web_api.py)
  var kinds = [];
  var revealed = false; // true once the hidden natures have been revealed (until reload)
  var current = null; // {state, mode} of the skeleton on show
  var keepNature = false; // true while a change of nature runs Generate
  var family = "triads"; // the chords on show: "triads" or "sevenths"

  window.skeletons = {
    get api() { return api; },
    get current() { return current; },
    get revealed() { return revealed; },
    // What the chord list on show was asked for: state, mode and the menu choices.
    chordParams: function () { return chordParams(family); },
    runTriads: function () { runChords(family); },
    show: function (result) { render(result); },
  };

  function $(id) {
    return document.getElementById(id);
  }

  function clear(element) {
    while (element.firstChild) {
      element.removeChild(element.firstChild);
    }
  }

  function make(tag, text, className) {
    var element = document.createElement(tag);
    if (text !== undefined) {
      element.textContent = text;
    }
    if (className) {
      element.className = className;
    }
    return element;
  }

  function setStatus(message, isError) {
    $("sk-status").textContent = message;
    $("sk-status").className = isError ? "sk-error" : "";
    $("sk-status").hidden = !message;
  }

  function setMessage(message) {
    $("sk-message").textContent = message || "";
    $("sk-message").hidden = !message;
  }

  // ---- Python ---------------------------------------------------------------

  async function loadPython() {
    setStatus("Loading Python (about 10 MB the first time, then cached)...");
    var pyodide = await loadPyodide();
    var base = app.dataset.py;
    for (var name of PY_FILES) {
      var response = await fetch(base + name);
      if (!response.ok) {
        throw new Error("Could not load " + name);
      }
      pyodide.FS.writeFile(PYODIDE_HOME + name, await response.text());
    }
    for (var optional of OPTIONAL_FILES) {
      var extra = await fetch(base + optional);
      if (extra.ok) {
        pyodide.FS.writeFile(PYODIDE_HOME + optional, await extra.text());
      }
    }
    pyodide.runPython(
      "import sys\nsys.path.insert(0, '" + PYODIDE_HOME + "')\nimport web_api"
    );
    return pyodide.pyimport("web_api");
  }

  function call(name, payload) {
    return JSON.parse(api[name](JSON.stringify(payload)));
  }

  // ---- Controls -------------------------------------------------------------

  function fill(select, options) {
    options.forEach(function (option) {
      var element = make("option", option[1]);
      element.value = option[0];
      select.appendChild(element);
    });
  }

  function selectedKind() {
    var id = $("sk-kind").value;
    return kinds.filter(function (kind) {
      return kind.id === id;
    })[0];
  }

  // The Length menu offers only the lengths that can exist for the nature, the
  // grouping and the start note chosen (random choices count as any of them).
  function possibleLengths() {
    var kind = selectedKind();
    var table = kind.lengths || {};
    var grouping = $("sk-grouping").value;
    var keys = table[grouping] ? [grouping] : Object.keys(table);
    var fret = $("sk-fret").value;
    var found = {};
    keys.forEach(function (key) {
      table[key].forEach(function (pair, index) {
        if (fret !== "" && Number(fret) !== index) {
          return;
        }
        for (var n = pair[0]; n <= pair[1]; n++) {
          found[n] = true;
        }
      });
    });
    return Object.keys(found).map(Number).sort(function (a, b) { return a - b; });
  }

  function fillLengths() {
    var select = $("sk-length");
    var keep = select.value;
    clear(select);
    var options = [["", "random"]];
    possibleLengths().forEach(function (n) {
      options.push([String(n), String(n)]);
    });
    fill(select, options);
    if (options.some(function (option) { return option[0] === keep; })) {
      select.value = keep;
    }
  }

  function isShown(kind) {
    return !kind.hidden || revealed;
  }

  // Shows the hidden natures in the Nature list (until the page is reloaded).
  function reveal() {
    if (revealed) {
      return;
    }
    revealed = true;
    Array.prototype.forEach.call($("sk-kind-list").children, function (item) {
      item.hidden = false;
    });
    var mark = $("sk-kind-list").querySelector(".sk-secret");
    if (mark) {
      mark.remove();
    }
  }

  function kindLabel(id) {
    return id.charAt(0).toUpperCase() + id.slice(1);
  }

  // Choosing another nature runs Generate with that nature.
  function chooseNature(id) {
    $("sk-kind").value = id;
    updateFields();
    keepNature = true;
    $("sk-generate").click();
    keepNature = false;
  }

  // Makes a menu in the page float: its list is placed under its button on a
  // phone, it closes on a click elsewhere, and onOpen runs each time it opens.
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

  function updateFields() {
    var kind = selectedKind();
    Array.prototype.forEach.call(
      $("sk-kind-name").querySelectorAll(".sk-sizer > span"),
      function (name) { name.classList.toggle("sk-now", name.dataset.kind === kind.id); }
    );
    Array.prototype.forEach.call($("sk-kind-list").children, function (item) {
      item.classList.toggle("sk-on", item.dataset.kind === kind.id);
    });
    FIELD_IDS.forEach(function (id) {
      $("sk-row-" + id).hidden = kind.fields.indexOf(id) === -1;
    });
    fillLengths();
  }

  // The start notes: from the open low E (fret 0) up to fret 17, named by the
  // Symbols choice. Nothing below the open string.
  function startNoteLabel(fret) {
    var pitch = OPEN_STRING_PITCH + fret;
    var names = $("sk-shflat").value === "b" ? FLAT_NAMES : SHARP_NAMES;
    return names[pitch % 12] + (Math.floor(pitch / 12) - 1);
  }

  function fillStartNotes() {
    var select = $("sk-fret");
    var keep = select.value;
    clear(select);
    var notes = [["", "random"]];
    for (var fret = 0; fret <= 17; fret++) {
      notes.push([String(fret), startNoteLabel(fret)]);
    }
    fill(select, notes);
    select.value = keep;
  }

  function buildControls() {
    fill($("sk-grouping"), [["", "random"], ["1", "1"], ["2", "2"], ["3", "3"]]);
    fill($("sk-shflat"), [["#", "sharps"], ["b", "flats"]]);
    fill($("sk-triad-reach"), [["closed", "Closed"], ["open", "Open"], ["both", "Both"]]);
    fill($("sk-triad-kinds"), [["all", "All"], ["plain", "Simple"]]);
    fill($("sk-seventh-voicing"), [
      ["closed", "Closed"], ["open", "Open"], ["drop", "Drop"], ["all", "All"],
      ["closed+open", "Closed + Open"], ["closed+drop", "Closed + Drop"], ["open+drop", "Open + Drop"],
    ]);
    fill($("sk-seventh-kinds"), [["all", "All"], ["plain", "Simple"]]);
    fillStartNotes();
    $("sk-shflat").addEventListener("change", fillStartNotes);
    $("sk-grouping").addEventListener("change", fillLengths);
    $("sk-fret").addEventListener("change", fillLengths);
    fill(
      $("sk-kind"),
      kinds.map(function (kind) {
        return [kind.id, kind.id.charAt(0).toUpperCase() + kind.id.slice(1)];
      })
    );
    $("sk-kind").value = "reprobate";
    // The Nature button holds every nature's name, stacked, and shows only the
    // current one, so the button never changes size.
    var sizer = make("span", "", "sk-sizer");
    kinds.forEach(function (kind) {
      var name = make("span", kindLabel(kind.id));
      name.dataset.kind = kind.id;
      sizer.appendChild(name);
    });
    $("sk-kind-name").appendChild(sizer);
    // The nature menu: its button names the nature on show; its list picks one.
    // (The hidden select underneath holds the value; the page changes it too,
    // when a seed or a conversion opens another nature.)
    kinds.forEach(function (kind) {
      var item = make("button", kindLabel(kind.id));
      item.type = "button";
      item.dataset.kind = kind.id;
      item.hidden = !isShown(kind);
      item.addEventListener("click", function () {
        $("sk-nature").querySelector(".sk-pop").hidden = true;
        chooseNature(kind.id);
      });
      $("sk-kind-list").appendChild(item);
    });
    // A small, unlabelled mark at the end of the list reveals the hidden natures.
    if (kinds.some(function (kind) { return kind.hidden; })) {
      var secret = make("button", "\u00B7", "sk-secret");
      secret.type = "button";
      secret.setAttribute("aria-label", "More natures");
      secret.addEventListener("click", reveal);
      $("sk-kind-list").appendChild(secret);
    }
    // The Nature button opens its list under it; a click elsewhere closes it.
    var naturePop = $("sk-nature").querySelector(".sk-pop");
    $("sk-kind-name").addEventListener("click", function () {
      naturePop.hidden = !naturePop.hidden;
      if (!naturePop.hidden) {
        naturePop.style.top = window.innerWidth <= 800
          ? ($("sk-kind-name").getBoundingClientRect().bottom + 4) + "px"
          : "";
      }
    });
    document.addEventListener("click", function (event) {
      if (!$("sk-nature").contains(event.target)) {
        naturePop.hidden = true;
      }
    });
    $("sk-kind").addEventListener("change", updateFields);
    $("sk-generate").addEventListener("click", generate);
    updateFields();
    $("sk-controls").hidden = false;
  }

  function readParams() {
    return {
      kind: $("sk-kind").value,
      fret: $("sk-fret").value,
      grouping: $("sk-grouping").value,
      length: $("sk-length").value.trim(),
      shflat: $("sk-shflat").value,
    };
  }

  // ---- Showing a skeleton ---------------------------------------------------

  function generate() {
    setMessage("");
    if ($("sk-random-kind").checked && !keepNature) {
      var pool = kinds.filter(isShown);
      $("sk-kind").value = pool[Math.floor(Math.random() * pool.length)].id;
      updateFields();
    }
    var result = call("generate", readParams());
    if (result.error) {
      setMessage(result.error);
      return;
    }
    render(result);
  }

  function render(result) {
    current = { state: result.state, mode: result.mode };
    // A hidden nature opened by a seed, an address or Convert shows the rest too.
    var shown = kinds.filter(function (kind) { return kind.id === result.state.kind; })[0];
    if (shown && shown.hidden) {
      reveal();
    }
    $("sk-output").hidden = false;
    $("sk-tab").textContent = result.text;
    renderModes(result.modes);
    $("sk-triads-menu").hidden = !result.triads;
    $("sk-triads-menu").open = false;
    $("sk-triads-refresh").hidden = !result.triads;
    $("sk-sevenths-menu").hidden = !result.triads;
    $("sk-sevenths-menu").open = false;
    $("sk-sevenths-refresh").hidden = !result.triads;
    $("sk-compare").hidden = !result.compare;
    $("sk-compare").open = false;
    $("sk-chord-step").hidden = true;
    clear($("sk-triad-list"));
    $("sk-triad-text").textContent = "";
    $("sk-extra").textContent = "";
    $("sk-extra").hidden = true;
    if (result.triads) {
      runChords(family, true);   // the chords last chosen (triads or 7ths) show at once, for every skeleton and mode
    }
  }

  function renderModes(modes) {
    var box = $("sk-modes");
    clear(box);
    box.hidden = modes.length === 0;
    if (modes.length === 0) {
      return;
    }
    box.appendChild(make("span", "Modes: "));
    modes.forEach(function (mode) {
      var button = make("button", mode.roman, mode.n === current.mode ? "sk-on" : "");
      button.type = "button";
      button.title = mode.pattern;
      button.addEventListener("click", function () {
        var result = call("show", { state: current.state, mode: mode.n });
        if (result.error) {
          setMessage(result.error);
        } else {
          setMessage("");
          render(result);
        }
      });
      box.appendChild(button);
    });
  }

  
  // The chord list: triads or seventh chords, with the choices made in that
  // menu. The staff script hears "sk-triads-start" first, so it can reset its
  // voicing plan. With autoChoose: when the chosen view has no playable chord
  // but another one has, the first such one is chosen.
  var CHORD_VIEWS = {
    triads: { select: "sk-triad-reach", values: ["closed", "open", "both"], menu: "sk-triads-menu" },
    sevenths: {
      select: "sk-seventh-voicing",
      values: ["closed", "open", "drop", "all", "closed+open", "closed+drop", "open+drop"],
      menu: "sk-sevenths-menu",
    },
  };

  // What to ask the Python for: the skeleton, and the choices in the chord menu.
  function chordParams(fam) {
    var params = { state: current.state, mode: current.mode, family: fam, plain: false };
    if (fam === "sevenths") {
      var voicing = $("sk-seventh-voicing").value;
      params.classes = voicing === "all" ? ["closed", "open", "drop"] : voicing.split("+");
      params.plain = $("sk-seventh-kinds").value === "plain";
    } else {
      params.reach = $("sk-triad-reach").value;
      params.plain = $("sk-triad-kinds").value === "plain";
    }
    return params;
  }

  function runChords(fam, autoChoose) {
    var view = CHORD_VIEWS[fam];
    var chords = call("triads", chordParams(fam));
    if (autoChoose && chords.length === 0) {
      var choice = $(view.select);
      var chosen = choice.value;
      for (var k = 0; k < view.values.length && chords.length === 0; k++) {
        if (view.values[k] === chosen) {
          continue;
        }
        choice.value = view.values[k];
        chords = call("triads", chordParams(fam));
        if (chords.length === 0) {
          choice.value = chosen;
        }
      }
    }
    family = fam;
    Object.keys(CHORD_VIEWS).forEach(function (name) {
      $(CHORD_VIEWS[name].menu).classList.toggle("sk-active", name === fam);
    });
    var params = chordParams(fam);
    window.dispatchEvent(new CustomEvent("sk-triads-start", { detail: params }));
    showChords(params, chords);
  }

  function showChords(params, chords) {
    $("sk-extra").textContent = "";
    $("sk-extra").hidden = true;
    var list = $("sk-triad-list");
    clear(list);
    $("sk-triad-text").textContent = "";
    $("sk-chord-step").hidden = chords.length === 0;
    if (chords.length === 0) {
      list.appendChild(make("p", params.family === "sevenths"
        ? "No playable seventh chord in this skeleton with those choices."
        : "No playable triad in this skeleton with that display."));
      return;
    }
    chords.forEach(function (chord) {
      var button = make("button", chord.name);
      button.type = "button";
      button.addEventListener("click", function () {
        $("sk-triad-text").textContent = chord.text;
        window.dispatchEvent(new CustomEvent("sk-triad", {
          detail: { name: chord.name, params: params },
        }));
      });
      list.appendChild(button);
    });
  }

  function showCompare() {
    var result = call("compare", { state: current.state, mode: current.mode });
    clear($("sk-triad-list"));
    $("sk-triad-text").textContent = "";
    $("sk-extra").textContent = result.text;
    $("sk-extra").hidden = false;
  }

  // ---- Start ----------------------------------------------------------------

  async function start() {
    try {
      api = await loadPython();
      kinds = JSON.parse(api.kinds_info());
      buildControls();
      // The Triads button only opens its menu. The triads are listed at once for
      // every skeleton; they are redone when a choice in the menu changes, or
      // when the refresh button next to it is pressed (a new order).
      // The first press of a chord button shows those chords (in the display its menu
      // is set to, or the first one that has chords); the next press opens the menu.
      floatMenu($("sk-triads-menu"), function () {});
      floatMenu($("sk-sevenths-menu"), function () {});
      [["sk-triads-menu", "triads"], ["sk-sevenths-menu", "sevenths"]].forEach(function (pair) {
        $(pair[0]).querySelector("summary").addEventListener("click", function (event) {
          if (family !== pair[1]) {
            event.preventDefault();
            runChords(pair[1], true);
          }
        });
      });
      $("sk-triads-refresh").addEventListener("click", function () { runChords("triads"); });
      $("sk-sevenths-refresh").addEventListener("click", function () { runChords("sevenths", true); });
      // The play button before the first chord: each press goes on to the next chord.
      $("sk-chord-step").addEventListener("click", function () {
        var chords = Array.prototype.slice.call($("sk-triad-list").querySelectorAll("button"));
        if (!chords.length) {
          return;
        }
        var at = chords.findIndex(function (chord) { return chord.classList.contains("sk-on"); });
        chords[(at + 1) % chords.length].click();
      });
      ["sk-triad-reach", "sk-triad-kinds"].forEach(function (id) {
        $(id).addEventListener("change", function () { runChords("triads"); });
      });
      ["sk-seventh-voicing", "sk-seventh-kinds"].forEach(function (id) {
        $(id).addEventListener("change", function () { runChords("sevenths"); });
      });
      // The Options menu floats; it closes when you click elsewhere.
      document.addEventListener("click", function (event) {
        var options = document.querySelector("#skeletons-app .sk-options");
        if (options && options.open && !options.contains(event.target)) {
          options.open = false;
        }
      });
      setStatus("");
      window.dispatchEvent(new Event("sk-ready"));
    } catch (error) {
      setStatus("The tool could not start: " + error.message, true);
    }
  }

  start();
})();