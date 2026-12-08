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
  var current = null; // {state, mode} of the skeleton on show
  var keepNature = false; // true while a change of nature runs Generate

  window.skeletons = {
    get api() { return api; },
    get current() { return current; },
    get plain() { return $("sk-triad-kinds").value === "plain"; },
    runTriads: function () { runTriads(); },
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
    $("sk-kind-name").textContent = kindLabel(kind.id);
    Array.prototype.forEach.call($("sk-kind-list").children, function (item) {
      item.classList.toggle("sk-on", item.dataset.kind === kind.id);
    });
    $("sk-description").textContent = kind.description;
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
    fill($("sk-triad-reach"), [["adjacent", "Closed"], ["anywhere", "Open"]]);
    fill($("sk-triad-kinds"), [["all", "All"], ["plain", "Simple"]]);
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
    // The nature menu: its button names the nature on show; its list picks one.
    // (The hidden select underneath holds the value; the page changes it too,
    // when a seed or a conversion opens another nature.)
    kinds.forEach(function (kind) {
      var item = make("button", kindLabel(kind.id));
      item.type = "button";
      item.dataset.kind = kind.id;
      item.addEventListener("click", function () {
        $("sk-kind-menu").open = false;
        chooseNature(kind.id);
      });
      $("sk-kind-list").appendChild(item);
    });
    floatMenu($("sk-kind-menu"), function () {});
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
      $("sk-kind").selectedIndex = Math.floor(Math.random() * kinds.length);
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
    $("sk-output").hidden = false;
    $("sk-tab").textContent = result.text;
    renderModes(result.modes);
    $("sk-triads-menu").hidden = !result.triads;
    $("sk-triads-menu").open = false;
    $("sk-compare").hidden = !result.compare;
    $("sk-compare").open = false;
    clear($("sk-triad-list"));
    $("sk-triad-text").textContent = "";
    $("sk-extra").textContent = "";
    $("sk-extra").hidden = true;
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

  
  // Show the triads with the choices made in the Triads menu. The staff script
  // hears "sk-triads-start" first, so it can reset its voicing plan.
  // With autoChoose (pressing the Triads button): when the chosen view has no
  // playable triad but the other one has, the other one is chosen.
  function hasTriads(adjacent) {
    return call("triads", {
      state: current.state,
      mode: current.mode,
      adjacent: adjacent,
      plain: window.skeletons.plain,
    }).length > 0;
  }

  function runTriads(autoChoose) {
    var reach = $("sk-triad-reach");
    var adjacent = reach.value === "adjacent";
    if (autoChoose && !hasTriads(adjacent) && hasTriads(!adjacent)) {
      adjacent = !adjacent;
      reach.value = adjacent ? "adjacent" : "anywhere";
    }
    window.dispatchEvent(new Event("sk-triads-start"));
    showTriads(adjacent);
  }

  function showTriads(adjacent) {
    var triads = call("triads", {
      state: current.state,
      mode: current.mode,
      adjacent: adjacent,
      plain: window.skeletons.plain,
    });
    $("sk-extra").textContent = "";
    $("sk-extra").hidden = true;
    var list = $("sk-triad-list");
    clear(list);
    $("sk-triad-text").textContent = "";
    if (triads.length === 0) {
      list.appendChild(make("p", "No playable triad in this skeleton with that display."));
      return;
    }
    triads.forEach(function (triad) {
      var button = make("button", triad.name);
      button.type = "button";
      button.addEventListener("click", function () {
        $("sk-triad-text").textContent = triad.text;
        window.dispatchEvent(new CustomEvent("sk-triad", {
          detail: { name: triad.name, adjacent: adjacent },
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
      // The Triads button opens a menu (Strings, Type) and shows the triads with
      // those choices; changing a choice shows them again.
      var menu = $("sk-triads-menu");
      menu.addEventListener("toggle", function () {
        if (!menu.open) {
          return;
        }
        var pop = menu.querySelector(".sk-pop");
        pop.style.top = window.innerWidth <= 800
          ? (menu.getBoundingClientRect().bottom + 4) + "px"
          : "";
        runTriads(true);
      });
      ["sk-triad-reach", "sk-triad-kinds"].forEach(function (id) {
        $(id).addEventListener("change", runTriads);
      });
      // The Options and Triads menus float; they close when you click elsewhere.
      document.addEventListener("click", function (event) {
        ["#skeletons-app .sk-options", "#sk-triads-menu"].forEach(function (selector) {
          var floating = document.querySelector(selector);
          if (floating && floating.open && !floating.contains(event.target)) {
            floating.open = false;
          }
        });
      });
      setStatus("");
      window.dispatchEvent(new Event("sk-ready"));
    } catch (error) {
      setStatus("The tool could not start: " + error.message, true);
    }
  }

  start();
})();